import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { SCHEMA } from './schema.js';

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

export { SCHEMA };

const hash = (token) => createHash('sha256').update(token).digest('hex');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Connexion à Postgres (Supabase) via DATABASE_URL. */
export async function connectPostgres(url) {
  const { default: pg } = await import('pg');
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  const pool = new pg.Pool({
    connectionString: url,
    max: Number(process.env.DATABASE_POOL_SIZE ?? (process.env.NETLIFY ? 1 : 5)),
    // Supabase signe ses certificats avec sa propre autorité : chiffré, sans vérification de la chaîne.
    ssl: local || process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
  });
  pool.on('error', (err) => console.error('Postgres :', err.message));
  return { query: (text, params) => pool.query(text, params), exec: (sql) => pool.query(sql), close: () => pool.end() };
}

/**
 * Accès aux données. `db` expose query(text, params) → { rows } et exec(sql).
 * Toutes les notes sont rangées par utilisateur : on passe par forUser(userId).
 */
export async function openStore(db) {
  // N'applique le schéma que s'il manque : évite des verrous à chaque démarrage (fonctions serverless).
  const ready = (await db.query("SELECT to_regclass('public.mcp_tokens') IS NOT NULL AS ok")).rows[0]?.ok;
  if (!ready) await db.exec(SCHEMA);
  const one = async (text, params) => (await db.query(text, params)).rows[0] ?? null;

  function forUser(userId) {
    if (!UUID_RE.test(userId ?? '')) throw new Error('Utilisateur invalide');

    const getNote = async (id) => (await one('SELECT data FROM notes WHERE user_id = $1 AND id = $2', [userId, id]))?.data ?? null;

    const save = async (note) => {
      await db.query(
        'INSERT INTO notes (user_id, id, data, updated_at) VALUES ($1, $2, $3, $4) ' +
          'ON CONFLICT (user_id, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at',
        [userId, note.id, JSON.stringify(note), note.updatedAt],
      );
      return note;
    };

    const newToken = async () => {
      const token = randomBytes(24).toString('base64url');
      await db.query(
        'INSERT INTO mcp_tokens (user_id, token) VALUES ($1, $2) ' +
          'ON CONFLICT (user_id) DO UPDATE SET token = excluded.token, created_at = now()',
        [userId, token],
      );
      return token;
    };

    return {
      userId,
      async listNotes() {
        const { rows } = await db.query('SELECT data FROM notes WHERE user_id = $1 ORDER BY updated_at DESC', [userId]);
        return rows.map((r) => r.data);
      },
      getNote,

      /**
       * Synchronisation depuis la PWA : la version la plus récente gagne (en une requête, sans course).
       * Retourne la note qui fait foi côté serveur.
       */
      async syncNote(input) {
        const note = normalizeNote(input);
        const row = await one(
          'INSERT INTO notes (user_id, id, data, updated_at) VALUES ($1, $2, $3, $4) ' +
            'ON CONFLICT (user_id, id) DO UPDATE ' +
            "SET data = jsonb_set(excluded.data, '{createdAt}', notes.data->'createdAt'), updated_at = excluded.updated_at " +
            'WHERE notes.updated_at <= excluded.updated_at RETURNING data',
          [userId, note.id, JSON.stringify(note), note.updatedAt],
        );
        return row?.data ?? getNote(note.id);
      },

      /** Création côté serveur (MCP). */
      createNote(fields) {
        const now = Date.now();
        return save(normalizeNote({ ...fields, id: randomUUID(), createdAt: now, updatedAt: now }, now));
      },

      /** Modification côté serveur (MCP) : `mutate` reçoit la note et la modifie en place. */
      async updateNote(id, mutate) {
        const existing = await getNote(id);
        if (!existing) return null;
        mutate(existing);
        const now = Math.max(Date.now(), existing.updatedAt + 1);
        return save(normalizeNote({ ...existing, id, createdAt: existing.createdAt, updatedAt: now }, now));
      },

      async deleteNote(id) {
        return (await db.query('DELETE FROM notes WHERE user_id = $1 AND id = $2', [userId, id])).rowCount > 0;
      },

      async mcpToken() {
        return (await one('SELECT token FROM mcp_tokens WHERE user_id = $1', [userId]))?.token ?? newToken();
      },
      rotateMcpToken: newToken,
    };
  }

  return {
    forUser,

    /** Session de la PWA : seul le hash du jeton est gardé en base. */
    async createSession(user) {
      const token = randomBytes(32).toString('base64url');
      await db.query('INSERT INTO app_sessions (token_hash, user_id, email) VALUES ($1, $2, $3)', [
        hash(token),
        user.id,
        user.email ?? '',
      ]);
      return token;
    },
    async getSession(token) {
      if (!token) return null;
      const row = await one('SELECT user_id, email FROM app_sessions WHERE token_hash = $1', [hash(token)]);
      return row ? { id: row.user_id, email: row.email } : null;
    },
    async deleteSession(token) {
      if (token) await db.query('DELETE FROM app_sessions WHERE token_hash = $1', [hash(token)]);
    },
    async deleteUserSessions(userId) {
      await db.query('DELETE FROM app_sessions WHERE user_id = $1', [userId]);
    },

    async userForMcpToken(token) {
      if (!token) return null;
      return (await one('SELECT user_id FROM mcp_tokens WHERE token = $1', [token]))?.user_id ?? null;
    },

    close: () => db.close?.(),
  };
}
