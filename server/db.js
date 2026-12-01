import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const COLORS = ['default', 'coral', 'amber', 'lime', 'mint', 'sky', 'lilac', 'rose', 'sand'];

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v, fallback) => (Number.isFinite(v) ? Math.trunc(v) : fallback);

/** Valide et nettoie une note reçue du client ou du MCP. Lève une erreur si l'id est invalide. */
export function normalizeNote(input, now = Date.now()) {
  if (!input || typeof input !== 'object') throw new Error('Note invalide');
  if (!ID_RE.test(input.id ?? '')) throw new Error('Identifiant de note invalide');

  const items = Array.isArray(input.items) ? input.items.slice(0, 1000) : [];
  const labels = Array.isArray(input.labels) ? input.labels : [];
  let reminder = null;
  if (typeof input.reminder === 'string' && !Number.isNaN(Date.parse(input.reminder))) {
    reminder = new Date(input.reminder).toISOString();
  }

  return {
    id: input.id,
    type: input.type === 'list' ? 'list' : 'text',
    title: str(input.title, 500),
    content: str(input.content, 200_000),
    items: items
      .filter((it) => it && typeof it === 'object')
      .map((it) => ({
        id: ID_RE.test(it.id ?? '') ? it.id : randomUUID(),
        text: str(it.text, 2000),
        checked: Boolean(it.checked),
      })),
    color: COLORS.includes(input.color) ? input.color : 'default',
    pinned: Boolean(input.pinned),
    archived: Boolean(input.archived),
    trashed: Boolean(input.trashed),
    labels: [...new Set(labels.map((l) => str(l, 50).trim()).filter(Boolean))].slice(0, 30),
    reminder,
    createdAt: num(input.createdAt, now),
    updatedAt: num(input.updatedAt, now),
  };
}

export function openStore(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, created_at INTEGER NOT NULL);
  `);

  const q = {
    all: db.prepare('SELECT data FROM notes ORDER BY updated_at DESC'),
    get: db.prepare('SELECT data FROM notes WHERE id = ?'),
    put: db.prepare(
      'INSERT INTO notes (id, data, updated_at) VALUES (?, ?, ?) ' +
        'ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at',
    ),
    del: db.prepare('DELETE FROM notes WHERE id = ?'),
    getSetting: db.prepare('SELECT value FROM settings WHERE key = ?'),
    setSetting: db.prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    ),
    addSession: db.prepare('INSERT INTO sessions (token, created_at) VALUES (?, ?)'),
    hasSession: db.prepare('SELECT 1 AS ok FROM sessions WHERE token = ?'),
    delSession: db.prepare('DELETE FROM sessions WHERE token = ?'),
    clearSessions: db.prepare('DELETE FROM sessions'),
  };

  const getNote = (id) => {
    const row = q.get.get(id);
    return row ? JSON.parse(row.data) : null;
  };

  const save = (note) => {
    q.put.run(note.id, JSON.stringify(note), note.updatedAt);
    return note;
  };

  const getSetting = (key) => q.getSetting.get(key)?.value ?? null;
  const setSetting = (key, value) => q.setSetting.run(key, value);

  return {
    listNotes: () => q.all.all().map((r) => JSON.parse(r.data)),
    getNote,

    /**
     * Synchronisation depuis la PWA : la version la plus récente gagne.
     * Retourne la note qui fait foi côté serveur.
     */
    syncNote(input) {
      const note = normalizeNote(input);
      const existing = getNote(note.id);
      if (existing && existing.updatedAt > note.updatedAt) return existing;
      if (existing) note.createdAt = existing.createdAt;
      return save(note);
    },

    /** Création côté serveur (MCP). */
    createNote(fields) {
      const now = Date.now();
      return save(normalizeNote({ ...fields, id: randomUUID(), createdAt: now, updatedAt: now }, now));
    },

    /** Modification côté serveur (MCP) : `mutate` reçoit la note et la modifie en place. */
    updateNote(id, mutate) {
      const existing = getNote(id);
      if (!existing) return null;
      mutate(existing);
      const now = Date.now();
      return save(normalizeNote({ ...existing, id, createdAt: existing.createdAt, updatedAt: now }, now));
    },

    deleteNote: (id) => q.del.run(id).changes > 0,

    getSetting,
    setSetting,
    mcpToken() {
      let token = getSetting('mcp_token');
      if (!token) {
        token = randomBytes(24).toString('base64url');
        setSetting('mcp_token', token);
      }
      return token;
    },
    rotateMcpToken() {
      const token = randomBytes(24).toString('base64url');
      setSetting('mcp_token', token);
      return token;
    },

    createSession() {
      const token = randomBytes(32).toString('base64url');
      q.addSession.run(token, Date.now());
      return token;
    },
    hasSession: (token) => Boolean(token && q.hasSession.get(token)),
    deleteSession: (token) => q.delSession.run(token),
    clearSessions: () => q.clearSessions.run(),

    close: () => db.close(),
  };
}
