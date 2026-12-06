# Note

Application de notes et de listes à cocher, installable (PWA), utilisable hors ligne, avec un serveur MCP intégré pour que Claude, n8n ou tout autre agent lise et modifie les notes.

Un seul service Node.js, une base SQLite, aucune étape de build.

## Fonctions

- Notes texte et listes à cocher, conversion de l'une à l'autre
- Épinglage, couleurs, libellés, archives, corbeille, rappel (date affichée, sans notification)
- Recherche, affichage grille ou liste, tri
- Hors ligne : les notes sont gardées sur l'appareil et renvoyées au retour du réseau (la version la plus récente gagne)
- Les changements faits via MCP apparaissent dans l'app en 20 secondes au plus
- **Notes vocales** : maintenir le bouton « + » pour dicter, relâcher pour envoyer (glisser le doigt pour annuler). Le vocal est transcrit, puis Claude le range : tâches et achats ajoutés à la liste existante la plus pertinente (ou dans une nouvelle liste « To do » / « Courses »), idées dans une nouvelle note avec le libellé « Idées ». Si le classement échoue, la transcription est gardée dans une note.

## Lancer en local

```bash
npm install
APP_PASSWORD=monmotdepasse npm start   # http://localhost:3000
npm test
```

Sans `APP_PASSWORD`, un mot de passe est généré au premier démarrage et affiché dans les logs.

## Déployer (VPS + Docker)

```bash
cp .env.example .env    # renseigner APP_PASSWORD et PUBLIC_URL
docker compose up -d --build
```

Le service écoute sur `127.0.0.1:3000` ; placez-le derrière un reverse proxy HTTPS. **HTTPS est indispensable** : sans lui, ni l'installation de la PWA ni le mode hors ligne ne fonctionnent. Les données sont dans le volume `note-data` (`/data/note.db`) — c'est le seul fichier à sauvegarder.

| Variable | Rôle |
| --- | --- |
| `APP_PASSWORD` | Mot de passe de l'application |
| `PUBLIC_URL` | Adresse publique (affichage de l'URL MCP) |
| `PORT` | Port d'écoute (3000 par défaut) |
| `DB_PATH` | Chemin de la base SQLite (`data/note.db` par défaut) |
| `ANTHROPIC_API_KEY` | Clé de l'API Claude (classement des notes vocales) |
| `ANTHROPIC_MODEL` | Modèle Claude (`claude-opus-5-5` par défaut) |
| `TRANSCRIBE_API_KEY` | Clé de transcription audio : Groq (gratuit, voir `.env.example`) ou OpenAI (à défaut, `OPENAI_API_KEY`) |
| `TRANSCRIBE_URL` | Point d'accès compatible OpenAI (`https://api.openai.com/v1/audio/transcriptions` par défaut ; Groq ou Mistral possibles) |
| `TRANSCRIBE_MODEL` | Modèle de transcription (`gpt-4o-mini-transcribe` par défaut) |

## Installer sur le téléphone

- **iPhone** : ouvrir l'adresse dans Safari → Partager → « Sur l'écran d'accueil ».
- **Android** : ouvrir dans Chrome → menu → « Installer l'application ».

## Connexion MCP

Le jeton et les adresses prêtes à copier sont dans l'app : menu → **Réglages et connexion MCP**. Le jeton peut y être régénéré.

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
server/index.js   API HTTP, sessions, routes MCP, fichiers statiques
server/db.js      SQLite (node:sqlite), validation des notes
server/mcp.js     Outils MCP
server/voice.js   Notes vocales : transcription, classement par Claude, application
public/           PWA (HTML, CSS, JS sans framework, service worker)
tests/            Tests de l'API et du MCP
```
