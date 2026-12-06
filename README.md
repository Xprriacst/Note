# Note

Application de notes et de listes à cocher, installable (PWA), utilisable hors ligne, avec un serveur MCP intégré pour que Claude, n8n ou tout autre agent lise et modifie les notes.

Multi-utilisateur : chaque personne a son compte (Supabase Auth) et ne voit que ses notes, stockées dans Postgres sur Supabase. Hébergée sur Netlify (fichiers sur le CDN, serveur dans une fonction), ou sur n'importe quel serveur Node / Docker. Aucune étape de build.

En production : https://note-clareo.netlify.app (projet Supabase `note`, organisation Note, région Paris).

## Fonctions

- Comptes : inscription (ouvrable ou fermable), invitation par e-mail, mot de passe oublié
- Notes texte et listes à cocher, conversion de l'une à l'autre
- Épinglage, couleurs, libellés, archives, corbeille, rappel (date affichée, sans notification)
- Recherche, affichage grille ou liste, tri
- Hors ligne : les notes sont gardées sur l'appareil et renvoyées au retour du réseau (la version la plus récente gagne)
- **Notes vocales** : maintenir le bouton « + » pour dicter, relâcher pour envoyer (glisser le doigt pour annuler). Le vocal est transcrit, puis Claude le range : tâches et achats ajoutés à la liste existante la plus pertinente (ou dans une nouvelle liste « To do » / « Courses »), idées dans une nouvelle note avec le libellé « Idées ». Si le classement échoue, la transcription est gardée dans une note.
- Un jeton MCP par utilisateur : un agent n'accède qu'aux notes de son propriétaire ; les changements apparaissent dans l'app en 20 secondes au plus

## Mettre en place Supabase

1. Créer un projet sur [supabase.com](https://supabase.com) (région Europe, par exemple Paris).
2. **Authentication → URL Configuration** : *Site URL* = l'adresse publique de l'app (`https://note.example.com`), et l'ajouter aussi dans *Redirect URLs*.
3. **Authentication → Sign In / Providers → Email** : laisser *Confirm email* activé. Pour une app sur invitation seulement, désactiver *Allow new users to sign up* et mettre `ALLOW_SIGNUP=false`.
4. **Authentication → Emails → SMTP Settings** : brancher un vrai SMTP (Brevo, Resend, Postmark…). Le service d'e-mail intégré de Supabase est limité à quelques messages par heure et réservé aux tests.
5. Récupérer les valeurs pour `.env` :
   - `DATABASE_URL` : bouton **Connect** → *Session pooler* (port 5432, serveur classique) ou *Transaction pooler* (port 6543, Netlify), en remplaçant `[YOUR-PASSWORD]` par le mot de passe de la base ;
   - `SUPABASE_URL` et `SUPABASE_ANON_KEY` : **Project Settings → API** (clé *anon* / *publishable*, jamais la clé *service_role*).

Les tables sont créées automatiquement au premier démarrage si elles manquent (SQL dans `server/schema.js`, que vous pouvez aussi exécuter dans l'éditeur SQL). Elles ont RLS activé sans politique : l'API publique de Supabase n'y a pas accès, seul le serveur Note lit et écrit, en filtrant par utilisateur.

## Donner accès à d'autres personnes

- **Inscription libre** (`ALLOW_SIGNUP=true`) : la personne ouvre l'app → « Créer un compte » → confirme son e-mail.
- **Sur invitation** : Supabase → **Authentication → Users → Invite user**. La personne reçoit un e-mail, arrive sur l'app et choisit son mot de passe.
- **Retirer un accès** : supprimer l'utilisateur dans Supabase. Ses notes, sessions et jeton MCP sont supprimés avec lui.

## Lancer en local

```bash
npm install
cp .env.example .env   # renseigner les valeurs Supabase, PUBLIC_URL=http://localhost:3000
node --env-file=.env server/index.js
npm test               # tests sur un Postgres en mémoire (PGlite), sans Supabase
```

Ajouter `http://localhost:3000` aux *Redirect URLs* de Supabase pour tester les liens d'e-mail en local.

## Déployer sur Netlify (production actuelle)

`netlify.toml` publie `public/` sur le CDN et sert `/api/*`, `/mcp` et `/healthz` par la fonction `netlify/functions/api.mjs`.

```bash
netlify link --id <site-id>
netlify deploy --prod --no-build --dir public --functions netlify/functions
```

Variables à définir dans Netlify (Site configuration → Environment variables) : celles du tableau ci-dessous. Sur Netlify, `DATABASE_URL` doit viser le pooler en mode **transaction** (port `6543`), adapté aux fonctions serverless. Les fonctions tournent en `eu-west-2` (Londres), au plus près de la base à Paris.

## Déployer sur un VPS (Docker)

```bash
cp .env.example .env    # renseigner les valeurs
docker compose up -d --build
```

Le service écoute sur `127.0.0.1:3000` ; placez-le derrière un reverse proxy HTTPS. **HTTPS est indispensable** : sans lui, ni l'installation de la PWA ni le mode hors ligne ne fonctionnent. Plus aucune donnée n'est stockée sur le serveur : tout est chez Supabase (sauvegardes quotidiennes incluses dans les offres payantes).

| Variable | Rôle |
| --- | --- |
| `DATABASE_URL` | Chaîne de connexion Postgres de Supabase |
| `SUPABASE_URL` | URL du projet Supabase |
| `SUPABASE_ANON_KEY` | Clé publique du projet (anon / publishable) |
| `PUBLIC_URL` | Adresse publique (liens des e-mails, URL MCP affichée) |
| `ALLOW_SIGNUP` | `false` pour masquer et refuser l'inscription depuis l'app (`true` par défaut) |
| `PORT` | Port d'écoute (3000 par défaut) |
| `ANTHROPIC_API_KEY` | Clé de l'API Claude (classement des notes vocales) |
| `ANTHROPIC_MODEL` | Modèle Claude (`claude-opus-5-5` par défaut) |
| `TRANSCRIBE_API_KEY` | Clé de transcription audio : Groq (gratuit, voir `.env.example`) ou OpenAI (à défaut, `OPENAI_API_KEY`) |
| `TRANSCRIBE_URL` | Point d'accès compatible OpenAI (`https://api.openai.com/v1/audio/transcriptions` par défaut ; Groq ou Mistral possibles) |
| `TRANSCRIBE_MODEL` | Modèle de transcription (`gpt-4o-mini-transcribe` par défaut) |
| `DATABASE_SSL` | `false` pour un Postgres local sans TLS |

## Reprendre les notes de l'ancienne version (SQLite)

1. Créer son compte dans la nouvelle version (inscription ou invitation).
2. Importer l'ancienne base dans ce compte (le script peut être relancé sans créer de doublons) :

```bash
docker compose run --rm -v note_note-data:/data note node scripts/import-sqlite.js /data/note.db vous@exemple.fr
```

(Nom du volume visible avec `docker volume ls`.) Hors Docker : `node --env-file=.env scripts/import-sqlite.js data/note.db vous@exemple.fr`.

Les notes encore gardées hors ligne sur un appareil sont aussi envoyées au premier compte qui s'y connecte.

## Installer sur le téléphone

- **iPhone** : ouvrir l'adresse dans Safari → Partager → « Sur l'écran d'accueil ».
- **Android** : ouvrir dans Chrome → menu → « Installer l'application ».

## Connexion MCP

Chaque utilisateur a son propre jeton, qui ne donne accès qu'à ses notes. Le jeton et les adresses prêtes à copier sont dans l'app : menu → **Réglages et connexion MCP**. Le jeton peut y être régénéré.

Transport : Streamable HTTP. Deux façons de s'authentifier :

- en-tête `Authorization: Bearer <jeton>` sur `https://votre-domaine/mcp` ;
- jeton dans l'adresse, `https://votre-domaine/mcp/<jeton>`, pour les clients qui n'acceptent qu'une URL (connecteur personnalisé de Claude). Cette adresse vaut mot de passe : elle peut se retrouver dans les journaux d'un proxy, régénérez le jeton en cas de doute.

```bash
claude mcp add --transport http note https://votre-domaine/mcp --header "Authorization: Bearer <jeton>"
```

| Outil | Rôle |
| --- | --- |
| `list_notes` | Lister et rechercher (texte, libellé, archives, corbeille, rappels) |
| `get_note` | Lire une note complète |
| `create_note` | Créer une note texte ou une liste |
| `update_note` | Modifier titre, contenu, couleur, libellés, épinglage, archivage, rappel |
| `add_list_items` | Ajouter des éléments à une liste |
| `set_list_item` | Cocher, renommer ou retirer un élément |
| `trash_note` | Mettre à la corbeille, ou supprimer définitivement une note déjà à la corbeille |
| `restore_note` | Sortir de la corbeille ou des archives |
| `list_labels` | Lister les libellés |

## Organisation du code

```
server/index.js   API HTTP, comptes et sessions, routes MCP, fichiers statiques
server/auth.js    Supabase Auth (connexion, inscription, invitation, mot de passe)
server/db.js      Postgres (Supabase), notes rangées par utilisateur
server/schema.js  Schéma SQL
server/mcp.js     Outils MCP
server/voice.js   Notes vocales : transcription, classement par Claude, application
netlify/          Fonction Netlify (adaptateur serverless)
scripts/          Import de l'ancienne base SQLite
public/           PWA (HTML, CSS, JS sans framework, service worker)
tests/            Tests de l'API, de l'isolation entre comptes et du MCP
```
