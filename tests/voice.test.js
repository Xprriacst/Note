import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/index.js';
import { applyPlan } from '../server/voice.js';

let server, base, cookie, app;
let nextTranscript = '';
let nextPlan = null;

before(async () => {
  app = createApp({
    dbPath: ':memory:',
    password: 'secret',
    voice: {
      transcribe: async () => nextTranscript,
      classify: async (transcript, notes) => (typeof nextPlan === 'function' ? nextPlan(notes) : nextPlan),
    },
  });
  server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  base = `http://localhost:${server.address().port}`;
  const login = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'secret' }),
  });
  cookie = login.headers.get('set-cookie').split(';')[0];
});

after(() => {
  server.close();
  app.store.close();
});

const sendVoice = (headers = { Cookie: cookie }) =>
  fetch(`${base}/api/voice`, {
    method: 'POST',
    headers: { 'Content-Type': 'audio/webm;codecs=opus', ...headers },
    body: new Uint8Array(2000),
  });

test('le vocal exige une session et un enregistrement non vide', async () => {
  assert.equal((await sendVoice({})).status, 401);
  const res = await fetch(`${base}/api/voice`, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'audio/webm' }, body: new Uint8Array(10) });
  assert.equal(res.status, 400);
});

test('une tâche dictée est ajoutée à la to-do existante, une idée crée une note', async () => {
  const todo = app.store.createNote({ type: 'list', title: 'To do', items: [{ text: 'Envoyer NDA' }] });
  nextTranscript = "Il faudrait aussi que j'aille faire les courses. Et j'ai eu une idée : un webinaire pour les pharmaciens.";
  nextPlan = (notes) => {
    assert.ok(notes.some((n) => n.id === todo.id), 'Claude reçoit les notes existantes');
    return {
      summary: '1 tâche ajoutée à To do, 1 idée notée',
      actions: [
        { action: 'add_to_list', note_id: todo.id, kind: 'list', title: '', content: '', items: ['Faire les courses', 'Envoyer NDA'], labels: [] },
        { action: 'create_note', note_id: '', kind: 'text', title: 'Webinaire pharmaciens', content: 'Organiser un webinaire pour les pharmaciens.', items: [], labels: ['Idées'] },
      ],
    };
  };
  const data = await (await sendVoice()).json();
  assert.equal(data.summary, '1 tâche ajoutée à To do, 1 idée notée');
  assert.equal(data.notes.length, 2);

  const updated = app.store.getNote(todo.id);
  assert.deepEqual(updated.items.map((it) => it.text), ['Envoyer NDA', 'Faire les courses'], 'pas de doublon');
  const idea = data.notes.find((n) => n.type === 'text');
  assert.equal(idea.title, 'Webinaire pharmaciens');
  assert.deepEqual(idea.labels, ['Idées']);
});

test('si le classement échoue, la transcription est gardée dans une note', async () => {
  nextTranscript = 'Rappeler Vivien demain';
  nextPlan = () => {
    throw new Error('API indisponible');
  };
  const data = await (await sendVoice()).json();
  assert.equal(data.notes[0].content, 'Rappeler Vivien demain');
});

test("une liste visée introuvable devient une nouvelle liste", () => {
  const [note] = applyPlan(app.store, {
    actions: [{ action: 'add_to_list', note_id: 'inconnue', kind: 'list', title: '', content: '', items: ['Lait'], labels: [] }],
  });
  assert.equal(note.type, 'list');
  assert.equal(note.title, 'To do');
});
