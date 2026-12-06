// Comptes utilisateurs : Supabase Auth, appelé par son API REST (pas de SDK côté navigateur).
// Supabase vérifie les identifiants, envoie les e-mails (confirmation, invitation, mot de passe oublié) ;
// le serveur Note ouvre ensuite sa propre session (cookie) pour l'utilisateur.

const MESSAGES = {
  invalid_credentials: 'E-mail ou mot de passe incorrect.',
  email_not_confirmed: "Confirmez d'abord votre adresse avec le lien reçu par e-mail.",
  user_already_exists: 'Un compte existe déjà avec cette adresse.',
  email_exists: 'Un compte existe déjà avec cette adresse.',
  signup_disabled: 'Les inscriptions sont fermées : demandez une invitation.',
  weak_password: 'Mot de passe trop faible : 8 caractères minimum, mélangez lettres et chiffres.',
  same_password: "Choisissez un mot de passe différent de l'ancien.",
  over_email_send_rate_limit: "Trop d'e-mails envoyés. Réessayez dans quelques minutes.",
  over_request_rate_limit: 'Trop de tentatives. Réessayez dans quelques minutes.',
  email_address_invalid: 'Adresse e-mail invalide.',
  validation_failed: 'Adresse e-mail ou mot de passe invalide.',
  bad_jwt: 'Lien expiré ou déjà utilisé. Recommencez.',
  session_not_found: 'Lien expiré ou déjà utilisé. Recommencez.',
  user_not_found: 'Lien expiré ou déjà utilisé. Recommencez.',
};

export class AuthError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function supabaseAuth({ url, anonKey }) {
  if (!url || !anonKey) throw new Error('SUPABASE_URL et SUPABASE_ANON_KEY sont obligatoires.');
  const base = `${url.replace(/\/$/, '')}/auth/v1`;

  async function call(path, { method = 'POST', body, token, query } = {}) {
    const qs = query ? `?${new URLSearchParams(query)}` : '';
    let res;
    try {
      res = await fetch(base + path + qs, {
        method,
        headers: {
          apikey: anonKey,
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new AuthError("Service d'authentification injoignable.", 503);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const code = data.error_code ?? data.code;
      const fallback = res.status >= 500 ? "Service d'authentification indisponible." : 'Demande refusée.';
      if (!MESSAGES[code]) console.warn('Supabase Auth :', res.status, code, data.msg ?? data.error_description ?? data.message);
      throw new AuthError(MESSAGES[code] ?? fallback, res.status === 429 ? 429 : res.status >= 500 ? 503 : 400);
    }
    return data;
  }

  const toUser = (u) => (u?.id ? { id: u.id, email: u.email ?? '' } : null);

  return {
    /** Vérifie e-mail + mot de passe. */
    async signIn(email, password) {
      const data = await call('/token', { query: { grant_type: 'password' }, body: { email, password } });
      return toUser(data.user);
    },

    /** Crée un compte. Renvoie l'utilisateur s'il est connecté tout de suite, null s'il doit confirmer son e-mail. */
    async signUp(email, password, redirectTo) {
      const data = await call('/signup', { query: { redirect_to: redirectTo }, body: { email, password } });
      return data.access_token ? toUser(data.user) : null;
    },

    /** Envoie l'e-mail « mot de passe oublié ». */
    async recover(email, redirectTo) {
      await call('/recover', { query: { redirect_to: redirectTo }, body: { email } });
    },

    /** Utilisateur correspondant au jeton d'accès reçu par un lien e-mail (confirmation, invitation, récupération). */
    async getUser(accessToken) {
      return toUser(await call('/user', { method: 'GET', token: accessToken }));
    },

    /** Change le mot de passe (après un lien d'invitation ou de récupération). */
    async updatePassword(accessToken, password) {
      return toUser(await call('/user', { method: 'PUT', token: accessToken, body: { password } }));
    },
  };
}
