import express from 'express';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { connectPostgres, openStore } from './db.js';
import { AuthError, supabaseAuth } from './auth.js';
import { handleMcp } from './mcp.js';
import { processVoice, voiceConfigured } from './voice.js';

// import.meta.url est vide une fois empaqueté en CommonJS (fonction Netlify) : on s'en passe alors.
const HERE = typeof import.meta.url === 'string' ? fileURLToPath(import.meta.url) : '';
const ROOT = HERE ? join(dirname(HERE), '..') : process.cwd();
const YEAR = 365 * 24 * 3600;

function readCookie(req, name) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

/**
 * Crée l'application. Options (toutes facultatives, pour les tests) :
 * - db : connexion { query, exec } (sinon DATABASE_URL)
 * - auth : fournisseur de comptes (sinon Supabase Auth via SUPABASE_URL / SUPABASE_ANON_KEY)
 * - allowSignup : inscriptions ouvertes depuis l'app (sinon ALLOW_SIGNUP, ouvert par défaut)
 * - voice : { transcribe, classify } pour remplacer la transcription et Claude (notes vocales)
 */
export async function createApp({ db, auth, allowSignup, voice } = {}) {
  if (!db) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL est obligatoire (chaîne de connexion Postgres de Supabase).');
    db = await connectPostgres(process.env.DATABASE_URL);
  }
  auth ??= supabaseAuth({ url: process.env.SUPABASE_URL, anonKey: process.env.SUPABASE_ANON_KEY });
  allowSignup ??= process.env.ALLOW_SIGNUP !== 'false';
  const store = await openStore(db);

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  // Sur Netlify, les requêtes arrivent réécrites vers /.netlify/functions/api/… : on retrouve le chemin d'origine.
  app.use((req, res, next) => {
    if (req.url.startsWith('/.netlify/functions/api')) req.url = req.url.slice('/.netlify/functions/api'.length) || '/';
    // serverless-http ne remplit pas rawHeaders, que lit la couche HTTP du SDK MCP.
    if (!req.rawHeaders?.length) {
      req.rawHeaders = Object.entries(req.headers).flatMap(([k, v]) =>
        Array.isArray(v) ? v.flatMap((x) => [k, String(x)]) : [k, String(v)],
      );
    }
    next();
  });
  app.use(express.json({ limit: '2mb' }));
  // Sur Netlify (serverless-http), le corps arrive déjà lu, sous forme de Buffer : on le décode ici.
  app.use((req, res, next) => {
    if (req.path === '/api/voice') return next(); // l'audio reste binaire
    if (!Buffer.isBuffer(req.body) && typeof req.body !== 'string') return next();
    const text = req.body.toString('utf8');
    try {
      req.body = text ? JSON.parse(text) : {};
    } catch {
      return res.status(400).json({ error: 'Requête invalide.' });
    }
    next();
  });

  const publicUrl = (req) => process.env.PUBLIC_URL?.replace(/\/$/, '') ?? `${req.protocol}://${req.get('host')}`;

  // Les routes asynchrones renvoient leurs erreurs proprement.
  const route = (fn) => async (req, res, next) => {
    try {
      await fn(req, res, next);
    } catch (err) {
      if (err instanceof AuthError) return res.status(err.status).json({ error: err.message });
      console.error(err);
      if (!res.headersSent) res.status(500).json({ error: 'Erreur du serveur.' });
    }
  };

  // --- Comptes et session de la PWA (cookie) -------------------------------
  const attempts = new Map(); // ip -> { count, until }
  const limited = (req, res) => {
    const entry = attempts.get(req.ip);
    if (entry?.until > Date.now()) {
      res.status(429).json({ error: 'Trop de tentatives. Réessayez dans une minute.' });
      return true;
    }
    return false;
  };
  const failed = (req) => {
    const entry = attempts.get(req.ip) ?? { count: 0, until: 0 };
    entry.count += 1;
    if (entry.count >= 5) Object.assign(entry, { count: 0, until: Date.now() + 60_000 });
    attempts.set(req.ip, entry);
  };

  const openSession = async (req, res, user) => {
    attempts.delete(req.ip);
    const secure = req.secure ? '; Secure' : '';
    const token = await store.createSession(user);
    res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${YEAR}${secure}`);
    res.json({ user });
  };

  const credentials = (body) => {
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!email || !password) throw new AuthError('E-mail et mot de passe requis.');
    return { email, password };
  };
  const accessToken = (body) => {
    if (typeof body?.access_token !== 'string' || !body.access_token) throw new AuthError('Lien invalide.');
    return body.access_token;
  };

  app.get('/api/config', (req, res) => res.json({ signup: allowSignup }));

  app.post('/api/login', route(async (req, res) => {
    if (limited(req, res)) return;
    const { email, password } = credentials(req.body);
    let user;
    try {
      user = await auth.signIn(email, password);
    } catch (err) {
      if (err instanceof AuthError && err.status === 400) failed(req);
      throw err;
    }
    await openSession(req, res, user);
  }));

  app.post('/api/signup', route(async (req, res) => {
    if (!allowSignup) throw new AuthError('Les inscriptions sont fermées : demandez une invitation.', 403);
    if (limited(req, res)) return;
    const { email, password } = credentials(req.body);
    if (password.length < 8) throw new AuthError('Mot de passe trop court : 8 caractères minimum.');
    failed(req); // limite aussi les créations de comptes en rafale
    const user = await auth.signUp(email, password, `${publicUrl(req)}/`);
    if (user) return openSession(req, res, user);
    res.json({ confirm: true });
  }));

  app.post('/api/recover', route(async (req, res) => {
    if (limited(req, res)) return;
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!email) throw new AuthError('E-mail requis.');
    failed(req);
    await auth.recover(email, `${publicUrl(req)}/`);
    res.json({ ok: true });
  }));

  // Lien reçu par e-mail (confirmation d'inscription, connexion par lien) : ouvre une session.
  app.post('/api/session', route(async (req, res) => {
    const user = await auth.getUser(accessToken(req.body));
    if (!user) throw new AuthError('Lien expiré ou déjà utilisé. Recommencez.');
    await openSession(req, res, user);
  }));

  // Lien d'invitation ou de mot de passe oublié : fixe le mot de passe puis ouvre une session.
  app.post('/api/password', route(async (req, res) => {
    const token = accessToken(req.body);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 8) throw new AuthError('Mot de passe trop court : 8 caractères minimum.');
    const user = await auth.updatePassword(token, password);
    await store.deleteUserSessions(user.id); // déconnecte les autres appareils
    await openSession(req, res, user);
  }));

  const withSession = route(async (req, res, next) => {
    req.user = await store.getSession(readCookie(req, 'sid'));
    if (!req.user) return res.status(401).json({ error: 'Non connecté.' });
    req.notes = store.forUser(req.user.id);
    next();
  });

  app.post('/api/logout', route(async (req, res) => {
    await store.deleteSession(readCookie(req, 'sid'));
    res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
    res.json({ ok: true });
  }));

  // --- API des notes -------------------------------------------------------
  app.get('/api/notes', withSession, route(async (req, res) => {
    res.json({ user: req.user, notes: await req.notes.listNotes(), serverTime: Date.now() });
  }));

  app.put('/api/notes/:id', withSession, route(async (req, res) => {
    let note;
    try {
      note = await req.notes.syncNote({ ...req.body, id: req.params.id });
    } catch (err) {
      if (err.message?.startsWith('Identifiant') || err.message === 'Note invalide') {
        return res.status(400).json({ error: err.message });
      }
      throw err;
    }
    res.json({ note });
  }));

  app.delete('/api/notes/:id', withSession, route(async (req, res) => {
    await req.notes.deleteNote(req.params.id);
    res.json({ ok: true });
  }));

  // --- Réglages : compte et connexion MCP ---------------------------------
  const mcpInfo = async (req, token) => {
    token ??= await req.notes.mcpToken();
    const base = publicUrl(req);
    return { token, url: `${base}/mcp`, urlWithToken: `${base}/mcp/${token}` };
  };

  app.get('/api/settings', withSession, route(async (req, res) => res.json({ user: req.user, mcp: await mcpInfo(req), voice: Boolean(voice) || voiceConfigured() })));

  // --- Note vocale : transcription puis classement par Claude ---------------
  const readAudio = express.raw({ type: () => true, limit: '25mb' });
  app.post(
    '/api/voice',
    withSession,
    // Sur Netlify, le corps arrive déjà lu (Buffer) ; sinon on le lit ici.
    (req, res, next) => (Buffer.isBuffer(req.body) ? next() : readAudio(req, res, next)),
    async (req, res) => {
      if (!Buffer.isBuffer(req.body) || req.body.length < 500) {
        return res.status(400).json({ error: 'Enregistrement vide ou trop court.' });
      }
      try {
        res.json(await processVoice(req.notes, req.body, req.headers['content-type'], voice));
      } catch (err) {
        console.error('Note vocale :', err);
        res.status(err.status ?? 500).json({ error: err.message ?? 'Erreur pendant le traitement du vocal.' });
      }
    },
  );

  app.post('/api/settings/rotate-token', withSession, route(async (req, res) => {
    res.json({ user: req.user, mcp: await mcpInfo(req, await req.notes.rotateMcpToken()) });
  }));

  // --- Serveur MCP (Streamable HTTP) --------------------------------------
  // Jeton accepté en en-tête `Authorization: Bearer …` ou dans l'URL (/mcp/<jeton>)
  // pour les clients qui ne permettent pas d'ajouter un en-tête.
  const mcpRoute = async (req, res) => {
    const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? '')?.[1];
    const userId = await store.userForMcpToken(req.params.token ?? bearer).catch((err) => {
      console.error('Erreur MCP :', err);
      return null;
    });
    if (!userId) {
      return res.status(401).json({ jsonrpc: '2.0', error: { code: -32001, message: 'Jeton MCP invalide.' }, id: null });
    }
    if (req.method !== 'POST') {
      return res
        .status(405)
        .set('Allow', 'POST')
        .json({ jsonrpc: '2.0', error: { code: -32000, message: 'Méthode non autorisée.' }, id: null });
    }
    try {
      await handleMcp(store.forUser(userId), req, res);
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

if (HERE && process.argv[1] === HERE) {
  const port = Number(process.env.PORT ?? 3000);
  createApp()
    .then((app) => app.listen(port, () => console.log(`Note en écoute sur http://localhost:${port}`)))
    .catch((err) => {
      console.error(`Démarrage impossible : ${err.message}`);
      process.exit(1);
    });
}
