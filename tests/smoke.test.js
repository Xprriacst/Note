import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from '../server/index.js';
import { AuthError } from '../server/auth.js';

// Postgres en mémoire (PGlite) avec une table auth.users minimale, comme sur Supabase.
async function memoryDb() {
  const pg = new PGlite();
  await pg.exec('CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);');
  return { pg, db: { query: (text, params) => pg.query(text, params), exec: (sql) => pg.exec(sql), close: () => pg.close() } };
}

// Faux Supabase Auth : comptes en mémoire, insérés aussi dans auth.users.
function fakeAuth(pg) {
  const users = new Map(); // email -> { id, email, password, confirmed }
  const tokens = new Map(); // jeton de lien e-mail -> email
  const add = async (email, password, confirmed = true) => {
    const user = { id: randomUUID(), email, password, confirmed };
    users.set(email, user);
    await pg.query('INSERT INTO auth.users (id, email) VALUES ($1, $2)', [user.id, email]);
    return user;
  };
  const pub = (u) => ({ id: u.id, email: u.email });
  return {
    users,
    add,
    linkFor(email) {
      const token = randomUUID();
      tokens.set(token, email);
      return token;
    },
    async signIn(email, password) {
      const u = users.get(email);
      if (!u || u.password !== password) throw new AuthError('E-mail ou mot de passe incorrect.');
      if (!u.confirmed) throw new AuthError("Confirmez d'abord votre adresse.");
      return pub(u);
    },
    async signUp(email, password) {
      if (users.has(email)) throw new AuthError('Un compte existe déjà avec cette adresse.');
      await add(email, password, false);
      return null; // confirmation par e-mail requise
    },
    async recover() {},
    async getUser(token) {
      const email = tokens.get(token);
      if (!email) throw new AuthError('Lien expiré ou déjà utilisé. Recommencez.');
      users.get(email).confirmed = true;
      return pub(users.get(email));
    },
    async updatePassword(token, password) {
      const u = await this.getUser(token);
      users.get(u.email).password = password;
      return u;
    },
  };
}

let server, base, app, auth, pg;

before(async () => {
  const mem = await memoryDb();
  pg = mem.pg;
  auth = fakeAuth(pg);
  await auth.add('alice@example.com', 'motdepasse-alice');
  await auth.add('bob@example.com', 'motdepasse-bob');
  app = await createApp({ db: mem.db, auth, allowSignup: true });
  server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  base = `http://localhost:${server.address().port}`;
});

after(async () => {
  server.close();
  await app.store.close();
});

const api = (path, { cookie, ...options } = {}) =>
  fetch(base + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', Cookie: cookie ?? '', ...options.headers },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

const cookieOf = (res) => res.headers.get('set-cookie').split(';')[0];
const login = async (email, password) => {
  const res = await api('/api/login', { method: 'POST', body: { email, password } });
  assert.equal(res.status, 200);
  return cookieOf(res);
};

async function mcpClient(url, headers) {
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers } }));
  return client;
}

const call = async (client, name, args = {}) => {
  const result = await client.callTool({ name, arguments: args });
  return { ...result, data: result.isError ? null : JSON.parse(result.content[0].text) };
};

test("l'API refuse les requêtes sans session et les mauvais identifiants", async () => {
  assert.equal((await api('/api/notes')).status, 401);
  const bad = await api('/api/login', { method: 'POST', body: { email: 'alice@example.com', password: 'faux' } });
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).error, 'E-mail ou mot de passe incorrect.');
});

test('synchronisation : la version la plus récente gagne', async () => {
  const cookie = await login('alice@example.com', 'motdepasse-alice');
  const put = (body) => api('/api/notes/n1', { method: 'PUT', body, cookie }).then((r) => r.json());
  assert.equal((await put({ title: 'Courses', updatedAt: 2000, createdAt: 1500 })).note.title, 'Courses');
  assert.equal((await put({ title: 'Ancienne', updatedAt: 1000 })).note.title, 'Courses');
  const newer = (await put({ title: 'Nouvelle', updatedAt: 3000, createdAt: 9999 })).note;
  assert.equal(newer.title, 'Nouvelle');
  assert.equal(newer.createdAt, 1500, 'la date de création est conservée');

  const { notes, user } = await (await api('/api/notes', { cookie })).json();
  assert.equal(notes.length, 1);
  assert.equal(user.email, 'alice@example.com');
  assert.equal((await api('/api/notes/..%2Fx', { method: 'PUT', body: {}, cookie })).status, 400);
});

test('chaque utilisateur ne voit que ses notes, même avec le même identifiant de note', async () => {
  const alice = await login('alice@example.com', 'motdepasse-alice');
  const bob = await login('bob@example.com', 'motdepasse-bob');

  await api('/api/notes/n1', { method: 'PUT', body: { title: 'Note de Bob', updatedAt: 5000 }, cookie: bob });
  const aliceNotes = (await (await api('/api/notes', { cookie: alice })).json()).notes;
  const bobNotes = (await (await api('/api/notes', { cookie: bob })).json()).notes;
  assert.deepEqual(aliceNotes.map((n) => n.title), ['Nouvelle']);
  assert.deepEqual(bobNotes.map((n) => n.title), ['Note de Bob']);

  await api('/api/notes/n1', { method: 'DELETE', cookie: bob });
  assert.equal((await (await api('/api/notes', { cookie: alice })).json()).notes.length, 1);
});

test('inscription avec confirmation par e-mail, puis mot de passe oublié', async () => {
  const signup = await api('/api/signup', { method: 'POST', body: { email: 'Carol@Example.com', password: 'carol-123456' } });
  assert.deepEqual(await signup.json(), { confirm: true });
  assert.equal((await api('/api/signup', { method: 'POST', body: { email: 'dave@example.com', password: 'court' } })).status, 400);

  // Le lien de confirmation ouvre une session.
  const session = await api('/api/session', { method: 'POST', body: { access_token: auth.linkFor('carol@example.com') } });
  assert.equal(session.status, 200);
  assert.equal((await api('/api/notes', { cookie: cookieOf(session) })).status, 200);
  assert.equal((await api('/api/session', { method: 'POST', body: { access_token: 'faux' } })).status, 400);

  // Mot de passe oublié : le lien permet d'en fixer un nouveau ; les anciennes sessions tombent.
  assert.equal((await api('/api/recover', { method: 'POST', body: { email: 'carol@example.com' } })).status, 200);
  const reset = await api('/api/password', {
    method: 'POST',
    body: { access_token: auth.linkFor('carol@example.com'), password: 'nouveau-mdp-1' },
  });
  assert.equal(reset.status, 200);
  assert.equal((await api('/api/notes', { cookie: cookieOf(session) })).status, 401);
  await login('carol@example.com', 'nouveau-mdp-1');
});

test('le MCP exige le bon jeton', async () => {
  const res = await fetch(`${base}/mcp/mauvais-jeton`, { method: 'POST' });
  assert.equal(res.status, 401);
  await assert.rejects(mcpClient(`${base}/mcp`, { Authorization: 'Bearer nope' }));
});

test('le MCP crée, modifie, retrouve et supprime les notes de son utilisateur seulement', async () => {
  const alice = await login('alice@example.com', 'motdepasse-alice');
  const bob = await login('bob@example.com', 'motdepasse-bob');
  const { mcp } = await (await api('/api/settings', { cookie: alice })).json();
  const { mcp: bobMcp } = await (await api('/api/settings', { cookie: bob })).json();
  assert.notEqual(mcp.token, bobMcp.token);
  const client = await mcpClient(`${base}/mcp`, { Authorization: `Bearer ${mcp.token}` });
  const bobClient = await mcpClient(`${base}/mcp`, { Authorization: `Bearer ${bobMcp.token}` });

  const tools = (await client.listTools()).tools.map((t) => t.name);
  for (const name of ['list_notes', 'get_note', 'create_note', 'update_note', 'add_list_items', 'set_list_item', 'trash_note']) {
    assert.ok(tools.includes(name), `outil manquant : ${name}`);
  }

  const created = await call(client, 'create_note', { title: 'To do', items: ['malt', 'Zernio'], labels: ['pro'] });
  const id = created.data.id;
  assert.equal(created.data.type, 'list');

  await call(client, 'add_list_items', { id, items: ['envoyer NDA'] });
  const checked = await call(client, 'set_list_item', { id, item_text: 'MALT', checked: true });
  assert.deepEqual(
    checked.data.items.map((it) => [it.text, it.checked]),
    [['malt', true], ['Zernio', false], ['envoyer NDA', false]],
  );

  const found = await call(client, 'list_notes', { query: 'zernio' });
  assert.equal(found.data.total, 1);
  assert.equal(found.data.notes[0].uncheckedCount, 2);
  assert.equal((await call(client, 'list_notes', { label: 'perso' })).data.total, 0);

  // Bob ne voit ni ne touche la note d'Alice.
  assert.equal((await call(bobClient, 'list_notes', { query: 'zernio' })).data.total, 0);
  assert.equal((await call(bobClient, 'get_note', { id })).isError, true);
  assert.equal((await call(bobClient, 'trash_note', { id })).isError, true);

  await call(client, 'update_note', { id, pinned: true, color: 'mint' });
  const viaApi = (await (await api('/api/notes', { cookie: alice })).json()).notes.find((n) => n.id === id);
  assert.equal(viaApi.pinned, true);
  assert.equal(viaApi.color, 'mint');
  assert.equal(viaApi.items.length, 3);

  assert.equal((await call(client, 'trash_note', { id: 'inconnu' })).isError, true);
  assert.equal((await call(client, 'trash_note', { id, permanent: true })).isError, true);
  await call(client, 'trash_note', { id });
  assert.equal((await call(client, 'list_notes', { query: 'zernio' })).data.total, 0);
  assert.equal((await call(client, 'list_notes', { scope: 'trash' })).data.total, 1);
  await call(client, 'trash_note', { id, permanent: true });
  assert.equal((await call(client, 'get_note', { id })).isError, true);

  // Le jeton dans l'URL fonctionne aussi (clients sans en-tête personnalisé).
  const viaUrl = await mcpClient(mcp.urlWithToken.replace(/^https?:\/\/[^/]+/, base));
  assert.ok((await viaUrl.listTools()).tools.length > 0);

  // Régénérer le jeton coupe l'ancien.
  await api('/api/settings/rotate-token', { method: 'POST', cookie: alice });
  assert.equal((await fetch(`${base}/mcp/${mcp.token}`, { method: 'POST' })).status, 401);

  await Promise.all([client.close(), bobClient.close(), viaUrl.close()]);
});

test('supprimer un utilisateur dans Supabase supprime ses données', async () => {
  const { id } = auth.users.get('bob@example.com');
  const bob = await login('bob@example.com', 'motdepasse-bob');
  await api('/api/notes/b1', { method: 'PUT', body: { title: 'x', updatedAt: 1 }, cookie: bob });
  await pg.query('DELETE FROM auth.users WHERE id = $1', [id]);
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM notes WHERE user_id = $1', [id])).rows[0].n, 0);
  assert.equal((await api('/api/notes', { cookie: bob })).status, 401);
});
