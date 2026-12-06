import express from 'express';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { openStore } from './db.js';
import { handleMcp } from './mcp.js';
import { processVoice, voiceConfigured } from './voice.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const YEAR = 365 * 24 * 3600;

const sha = (value) => createHash('sha256').update(String(value)).digest();
const safeEqual = (a, b) => timingSafeEqual(sha(a), sha(b));

function readCookie(req, name) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export function createApp({ dbPath, password, voice } = {}) {
  const store = openStore(dbPath ?? process.env.DB_PATH ?? join(ROOT, 'data', 'note.db'));

  // Mot de passe : variable d'environnement, sinon généré une fois et conservé en base.
  let appPassword = password ?? process.env.APP_PASSWORD;
  if (!appPassword) {
    appPassword = store.getSetting('generated_password');
    if (!appPassword) {
      appPassword = randomBytes(9).toString('base64url');
      store.setSetting('generated_password', appPassword);
    }
    console.log(`\n  Aucun APP_PASSWORD défini — mot de passe généré : ${appPassword}\n`);
  }

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  // --- Authentification de la PWA (cookie de session) ----------------------
  const attempts = new Map(); // ip -> { count, until }

  app.post('/api/login', (req, res) => {
    const now = Date.now();
    const entry = attempts.get(req.ip) ?? { count: 0, until: 0 };
    if (entry.until > now) {
      return res.status(429).json({ error: 'Trop de tentatives. Réessayez dans une minute.' });
    }
    if (!safeEqual(req.body?.password ?? '', appPassword)) {
      entry.count += 1;
      if (entry.count >= 5) Object.assign(entry, { count: 0, until: now + 60_000 });
      attempts.set(req.ip, entry);
      return res.status(401).json({ error: 'Mot de passe incorrect.' });
    }
    attempts.delete(req.ip);
    const secure = req.secure ? '; Secure' : '';
    res.setHeader('Set-Cookie', `sid=${store.createSession()}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${YEAR}${secure}`);
    res.json({ ok: true });
  });

  const requireSession = (req, res, next) => {
    if (store.hasSession(readCookie(req, 'sid'))) return next();
    res.status(401).json({ error: 'Non connecté.' });
  };

  app.post('/api/logout', (req, res) => {
    store.deleteSession(readCookie(req, 'sid'));
    res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
    res.json({ ok: true });
  });

  // --- API des notes -------------------------------------------------------
  app.get('/api/notes', requireSession, (req, res) => {
    res.json({ notes: store.listNotes(), serverTime: Date.now() });
  });

  app.put('/api/notes/:id', requireSession, (req, res) => {
    try {
      res.json({ note: store.syncNote({ ...req.body, id: req.params.id }) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/api/notes/:id', requireSession, (req, res) => {
    store.deleteNote(req.params.id);
    res.json({ ok: true });
  });

  // --- Réglages : connexion MCP -------------------------------------------
  const mcpInfo = (req) => {
    const token = store.mcpToken();
    const base = process.env.PUBLIC_URL?.replace(/\/$/, '') ?? `${req.protocol}://${req.get('host')}`;
    return { token, url: `${base}/mcp`, urlWithToken: `${base}/mcp/${token}` };
  };

  app.get('/api/settings', requireSession, (req, res) => res.json({ mcp: mcpInfo(req), voice: Boolean(voice) || voiceConfigured() }));

  // --- Note vocale : transcription puis classement par Claude ---------------
  app.post(
    '/api/voice',
    requireSession,
    express.raw({ type: ['audio/*', 'video/*', 'application/octet-stream'], limit: '25mb' }),
    async (req, res) => {
      if (!Buffer.isBuffer(req.body) || req.body.length < 500) {
        return res.status(400).json({ error: 'Enregistrement vide ou trop court.' });
      }
      try {
        res.json(await processVoice(store, req.body, req.headers['content-type'], voice));
      } catch (err) {
        console.error('Note vocale :', err);
        res.status(err.status ?? 500).json({ error: err.message ?? 'Erreur pendant le traitement du vocal.' });
      }
    },
  );

  app.post('/api/settings/rotate-token', requireSession, (req, res) => {
    store.rotateMcpToken();
    res.json({ mcp: mcpInfo(req) });
  });

  // --- Serveur MCP (Streamable HTTP) --------------------------------------
  // Jeton accepté en en-tête `Authorization: Bearer …` ou dans l'URL (/mcp/<jeton>)
  // pour les clients qui ne permettent pas d'ajouter un en-tête.
  const mcpRoute = async (req, res) => {
    const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? '')?.[1];
    const given = req.params.token ?? bearer ?? '';
    if (!safeEqual(given, store.mcpToken())) {
      return res.status(401).json({ jsonrpc: '2.0', error: { code: -32001, message: 'Jeton MCP invalide.' }, id: null });
    }
    if (req.method !== 'POST') {
      return res
        .status(405)
        .set('Allow', 'POST')
        .json({ jsonrpc: '2.0', error: { code: -32000, message: 'Méthode non autorisée.' }, id: null });
    }
    try {
      await handleMcp(store, req, res);
    } catch (err) {
      console.error('Erreur MCP :', err);
      if (!res.headersSent) {
        res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Erreur interne.' }, id: null });
      }
    }
  };
  app.all('/mcp', mcpRoute);
  app.all('/mcp/:token', mcpRoute);

  // --- PWA -----------------------------------------------------------------
  app.get('/healthz', (req, res) => res.json({ ok: true }));
  app.use(
    express.static(join(ROOT, 'public'), {
      setHeaders: (res, path) => {
        // Le service worker et la coquille doivent toujours être revalidés pour que les mises à jour passent.
        if (!path.includes(`${join('public', 'icons')}`)) res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );

  app.store = store;
  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  createApp().listen(port, () => console.log(`Note en écoute sur http://localhost:${port}`));
}
