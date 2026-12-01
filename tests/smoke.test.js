import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from '../server/index.js';

let server, base, cookie, app;

before(async () => {
  app = createApp({ dbPath: ':memory:', password: 'secret' });
  server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  base = `http://localhost:${server.address().port}`;
});

after(() => {
  server.close();
  app.store.close();
});

const api = (path, options = {}) =>
  fetch(base + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', Cookie: cookie ?? '', ...options.headers },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

async function mcpClient(url, headers) {
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers } }));
  return client;
}

const call = async (client, name, args = {}) => {
  const result = await client.callTool({ name, arguments: args });
  return { ...result, data: result.isError ? null : JSON.parse(result.content[0].text) };
};

test("l'API refuse les requêtes sans session", async () => {
  assert.equal((await api('/api/notes')).status, 401);
  assert.equal((await api('/api/login', { method: 'POST', body: { password: 'faux' } })).status, 401);
});

test('connexion puis synchronisation : la version la plus récente gagne', async () => {
  const login = await api('/api/login', { method: 'POST', body: { password: 'secret' } });
  assert.equal(login.status, 200);
  cookie = login.headers.get('set-cookie').split(';')[0];

  const put = (body) => api('/api/notes/n1', { method: 'PUT', body }).then((r) => r.json());
  assert.equal((await put({ title: 'Courses', updatedAt: 2000 })).note.title, 'Courses');
  assert.equal((await put({ title: 'Ancienne', updatedAt: 1000 })).note.title, 'Courses');
  assert.equal((await put({ title: 'Nouvelle', updatedAt: 3000 })).note.title, 'Nouvelle');

  const { notes } = await (await api('/api/notes')).json();
  assert.equal(notes.length, 1);
  assert.equal((await api('/api/notes/..%2Fx', { method: 'PUT', body: {} })).status, 400);
});

test('le MCP exige le bon jeton', async () => {
  const res = await fetch(`${base}/mcp/mauvais-jeton`, { method: 'POST' });
  assert.equal(res.status, 401);
  await assert.rejects(mcpClient(`${base}/mcp`, { Authorization: 'Bearer nope' }));
});

test('le MCP crée, modifie, retrouve et supprime des notes', async () => {
  const { mcp } = await (await api('/api/settings')).json();
  const client = await mcpClient(`${base}/mcp`, { Authorization: `Bearer ${mcp.token}` });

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

  await call(client, 'update_note', { id, pinned: true, color: 'mint' });
  const viaApi = (await (await api('/api/notes')).json()).notes.find((n) => n.id === id);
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
  await client.close();
  await viaUrl.close();
});
