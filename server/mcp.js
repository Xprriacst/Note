import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { COLORS } from './db.js';

const ok = (data) => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] });
const fail = (message) => ({ content: [{ type: 'text', text: message }], isError: true });
const notFound = (id) => fail(`Aucune note avec l'identifiant « ${id} ». Utilise list_notes pour retrouver le bon id.`);

/** Vue allégée pour les listes : pas de contenu complet, juste de quoi choisir une note. */
function summarize(note) {
  const preview =
    note.type === 'list'
      ? note.items
          .slice(0, 8)
          .map((it) => `${it.checked ? '[x]' : '[ ]'} ${it.text}`)
          .join('\n')
      : note.content.slice(0, 280);
  return {
    id: note.id,
    type: note.type,
    title: note.title,
    preview,
    itemCount: note.type === 'list' ? note.items.length : undefined,
    uncheckedCount: note.type === 'list' ? note.items.filter((it) => !it.checked).length : undefined,
    labels: note.labels,
    color: note.color,
    pinned: note.pinned,
    archived: note.archived,
    trashed: note.trashed,
    reminder: note.reminder,
    updatedAt: new Date(note.updatedAt).toISOString(),
  };
}

function full(note) {
  return {
    ...note,
    createdAt: new Date(note.createdAt).toISOString(),
    updatedAt: new Date(note.updatedAt).toISOString(),
  };
}

function searchable(note) {
  return [note.title, note.content, ...note.items.map((it) => it.text), ...note.labels].join('\n').toLowerCase();
}

const noteFields = {
  title: z.string().max(500).optional().describe('Titre de la note'),
  content: z.string().optional().describe('Texte de la note (note de type texte)'),
  items: z
    .array(z.union([z.string(), z.object({ text: z.string(), checked: z.boolean().optional() })]))
    .optional()
    .describe('Éléments de la liste à cocher. Si fourni, la note devient une liste.'),
  color: z.enum(COLORS).optional().describe('Couleur de fond de la note'),
  labels: z.array(z.string()).optional().describe('Libellés de la note (remplace les libellés existants)'),
  pinned: z.boolean().optional().describe('Épingler la note en haut'),
  archived: z.boolean().optional().describe('Archiver la note'),
  reminder: z
    .string()
    .nullable()
    .optional()
    .describe('Rappel au format ISO 8601 (ex. 2026-12-05T09:00:00+01:00), ou null pour le retirer'),
};

const toItems = (items) =>
  items.map((it) => (typeof it === 'string' ? { text: it, checked: false } : { text: it.text, checked: Boolean(it.checked) }));

function buildServer(store) {
  const server = new McpServer(
    { name: 'note', version: '1.0.0' },
    {
      instructions:
        "Carnet de notes personnel de l'utilisateur connecté (notes texte et listes à cocher). " +
        'Commence par list_notes pour trouver une note, puis get_note pour la lire en entier. ' +
        'Les suppressions passent par la corbeille et restent récupérables.',
    },
  );

  server.registerTool(
    'list_notes',
    {
      title: 'Lister les notes',
      description:
        "Liste les notes (résumé : id, titre, aperçu, libellés, état). Par défaut, renvoie les notes actives, épinglées d'abord. " +
        'Utilise `query` pour une recherche plein texte et `label` pour filtrer par libellé.',
      inputSchema: {
        query: z.string().optional().describe('Recherche dans le titre, le texte, les éléments et les libellés'),
        label: z.string().optional().describe('Ne garder que les notes portant ce libellé'),
        scope: z
          .enum(['active', 'archived', 'trash', 'all'])
          .optional()
          .describe('active (défaut), archived, trash, ou all (actives + archivées)'),
        pinned: z.boolean().optional().describe('Ne garder que les notes épinglées (true) ou non épinglées (false)'),
        has_reminder: z.boolean().optional().describe('Ne garder que les notes avec un rappel'),
        limit: z.number().int().min(1).max(200).optional().describe('Nombre maximum de notes (défaut 50)'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ query, label, scope = 'active', pinned, has_reminder, limit = 50 }) => {
      const needle = query?.trim().toLowerCase();
      const wanted = label?.trim().toLowerCase();
      const notes = (await store.listNotes())
        .filter((n) => {
          if (scope === 'trash') return n.trashed;
          if (n.trashed) return false;
          if (scope === 'active') return !n.archived;
          if (scope === 'archived') return n.archived;
          return true;
        })
        .filter((n) => pinned === undefined || n.pinned === pinned)
        .filter((n) => has_reminder === undefined || Boolean(n.reminder) === has_reminder)
        .filter((n) => !wanted || n.labels.some((l) => l.toLowerCase() === wanted))
        .filter((n) => !needle || searchable(n).includes(needle))
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
      return ok({ total: notes.length, notes: notes.slice(0, limit).map(summarize) });
    },
  );

  server.registerTool(
    'get_note',
    {
      title: 'Lire une note',
      description: 'Renvoie une note complète : texte intégral ou tous les éléments de la liste avec leur id.',
      inputSchema: { id: z.string().describe('Identifiant de la note') },
      annotations: { readOnlyHint: true },
    },
    async ({ id }) => {
      const note = await store.getNote(id);
      return note ? ok(full(note)) : notFound(id);
    },
  );

  server.registerTool(
    'create_note',
    {
      title: 'Créer une note',
      description:
        'Crée une note. Fournis `content` pour une note texte, ou `items` pour une liste à cocher (courses, to-do).',
      inputSchema: noteFields,
    },
    async ({ items, ...fields }) => {
      const note = await store.createNote({
        ...fields,
        type: items ? 'list' : 'text',
        items: items ? toItems(items) : [],
      });
      return ok(full(note));
    },
  );

  server.registerTool(
    'update_note',
    {
      title: 'Modifier une note',
      description:
        'Modifie une note existante. Seuls les champs fournis changent. Attention : `content` et `items` remplacent ' +
        "l'existant en entier — pour ajouter ou cocher des éléments d'une liste, préfère add_list_items et set_list_item.",
      inputSchema: { id: z.string().describe('Identifiant de la note'), ...noteFields },
    },
    async ({ id, items, ...fields }) => {
      const note = await store.updateNote(id, (n) => {
        for (const [key, value] of Object.entries(fields)) if (value !== undefined) n[key] = value;
        if (items) {
          n.type = 'list';
          n.items = toItems(items);
        } else if (fields.content !== undefined && n.type === 'list' && n.items.length === 0) {
          n.type = 'text';
        }
      });
      return note ? ok(full(note)) : notFound(id);
    },
  );

  server.registerTool(
    'add_list_items',
    {
      title: 'Ajouter des éléments à une liste',
      description:
        "Ajoute des éléments non cochés à la fin d'une liste à cocher. Une note texte est convertie en liste (une ligne = un élément).",
      inputSchema: {
        id: z.string().describe('Identifiant de la note'),
        items: z.array(z.string().min(1)).min(1).describe('Textes des éléments à ajouter'),
      },
    },
    async ({ id, items }) => {
      const note = await store.updateNote(id, (n) => {
        if (n.type !== 'list') {
          n.items = n.content
            .split('\n')
            .filter((line) => line.trim())
            .map((text) => ({ text, checked: false }));
          n.content = '';
          n.type = 'list';
        }
        n.items.push(...items.map((text) => ({ text, checked: false })));
      });
      return note ? ok(full(note)) : notFound(id);
    },
  );

  server.registerTool(
    'set_list_item',
    {
      title: "Cocher, modifier ou retirer un élément d'une liste",
      description:
        "Agit sur un élément d'une liste, désigné par `item_id` (voir get_note) ou, à défaut, par son texte exact via `item_text`.",
      inputSchema: {
        id: z.string().describe('Identifiant de la note'),
        item_id: z.string().optional().describe("Identifiant de l'élément"),
        item_text: z.string().optional().describe("Texte de l'élément (insensible à la casse), si item_id est inconnu"),
        checked: z.boolean().optional().describe('Cocher (true) ou décocher (false)'),
        text: z.string().optional().describe("Nouveau texte de l'élément"),
        remove: z.boolean().optional().describe("Retirer l'élément de la liste"),
      },
    },
    async ({ id, item_id, item_text, checked, text, remove }) => {
      let found = false;
      const note = await store.updateNote(id, (n) => {
        const wanted = item_text?.trim().toLowerCase();
        const index = n.items.findIndex((it) =>
          item_id ? it.id === item_id : wanted !== undefined && it.text.trim().toLowerCase() === wanted,
        );
        if (index === -1) return;
        found = true;
        if (remove) n.items.splice(index, 1);
        else {
          if (checked !== undefined) n.items[index].checked = checked;
          if (text !== undefined) n.items[index].text = text;
        }
      });
      if (!note) return notFound(id);
      if (!found) return fail("Élément introuvable dans cette liste. Vérifie l'id ou le texte avec get_note.");
      return ok(full(note));
    },
  );

  server.registerTool(
    'trash_note',
    {
      title: 'Mettre une note à la corbeille',
      description:
        'Déplace une note vers la corbeille (récupérable avec restore_note). ' +
        'Avec `permanent: true`, supprime définitivement une note déjà à la corbeille.',
      inputSchema: {
        id: z.string().describe('Identifiant de la note'),
        permanent: z.boolean().optional().describe('Suppression définitive (la note doit déjà être à la corbeille)'),
      },
      annotations: { destructiveHint: true },
    },
    async ({ id, permanent }) => {
      const existing = await store.getNote(id);
      if (!existing) return notFound(id);
      if (permanent) {
        if (!existing.trashed) return fail("Cette note n'est pas à la corbeille : mets-la d'abord à la corbeille.");
        await store.deleteNote(id);
        return ok({ deleted: id });
      }
      const note = await store.updateNote(id, (n) => {
        n.trashed = true;
        n.pinned = false;
      });
      return ok(summarize(note));
    },
  );

  server.registerTool(
    'restore_note',
    {
      title: 'Restaurer une note',
      description: 'Sort une note de la corbeille ou des archives et la remet dans les notes actives.',
      inputSchema: { id: z.string().describe('Identifiant de la note') },
    },
    async ({ id }) => {
      const note = await store.updateNote(id, (n) => {
        n.trashed = false;
        n.archived = false;
      });
      return note ? ok(summarize(note)) : notFound(id);
    },
  );

  server.registerTool(
    'list_labels',
    {
      title: 'Lister les libellés',
      description: 'Renvoie tous les libellés utilisés, avec le nombre de notes pour chacun.',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const counts = new Map();
      for (const n of await store.listNotes()) {
        if (n.trashed) continue;
        for (const l of n.labels) counts.set(l, (counts.get(l) ?? 0) + 1);
      }
      return ok([...counts].map(([label, count]) => ({ label, count })).sort((a, b) => a.label.localeCompare(b.label)));
    },
  );

  return server;
}

/** Traite une requête MCP (Streamable HTTP, sans état, réponses JSON : compatible serverless). */
export async function handleMcp(store, req, res) {
  const server = buildServer(store);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on('close', () => {
    transport.close();
    server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}
