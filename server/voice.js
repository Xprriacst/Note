// Note vocale : 1) transcription de l'audio, 2) Claude décide où ranger le contenu
// (ajout à une liste existante, nouvelle liste, nouvelle note), 3) application sur le store.
import Anthropic from '@anthropic-ai/sdk';

const TRANSCRIBE_URL = process.env.TRANSCRIBE_URL ?? 'https://api.openai.com/v1/audio/transcriptions';
const TRANSCRIBE_MODEL = process.env.TRANSCRIBE_MODEL ?? 'gpt-4o-mini-transcribe';
const TRANSCRIBE_KEY = () => process.env.TRANSCRIBE_API_KEY ?? process.env.OPENAI_API_KEY;
const CLAUDE_MODEL = process.env.ANTHROPIC_MODEL ?? 'claude-opus-5-5';

const EXTENSIONS = { 'audio/webm': 'webm', 'audio/mp4': 'mp4', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac' };

export const voiceConfigured = () => Boolean(TRANSCRIBE_KEY() && process.env.ANTHROPIC_API_KEY);

/** Étape 1 : audio → texte (API compatible « audio/transcriptions » : OpenAI, Groq, Mistral…). */
export async function transcribe(buffer, mimeType) {
  const key = TRANSCRIBE_KEY();
  if (!key) throw Object.assign(new Error('Transcription non configurée (TRANSCRIBE_API_KEY).'), { status: 503 });
  const type = (mimeType ?? 'audio/webm').split(';')[0].trim();
  const form = new FormData();
  form.append('file', new Blob([buffer], { type }), `note.${EXTENSIONS[type] ?? 'webm'}`);
  form.append('model', TRANSCRIBE_MODEL);
  form.append('language', 'fr');
  const res = await fetch(TRANSCRIBE_URL, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw Object.assign(new Error(`Transcription refusée (${res.status}). ${detail.slice(0, 200)}`), { status: 502 });
  }
  const { text } = await res.json();
  return (text ?? '').trim();
}

// --- Étape 2 : classement par Claude ----------------------------------------

const SYSTEM = `Tu ranges les notes vocales de l'utilisateur dans son carnet de notes (notes texte et listes à cocher), en français.

Tu reçois la transcription d'un vocal et la liste de ses notes actuelles. Décide quoi en faire :

1. Tâches, choses à faire, achats → ce sont des éléments de liste à cocher.
   - Ajoute-les à la liste existante la plus pertinente (« add_to_list » avec son note_id) : courses dans une liste de courses, tâches dans la to-do, etc.
   - Si aucune liste ne convient, crée une liste (« create_note », kind « list ») : « To do » pour des tâches, « Courses » pour des achats.
2. Idée, réflexion, information à garder → une nouvelle note texte à part (« create_note », kind « text ») avec un titre court et le libellé « Idées » (ou un libellé existant plus précis).
3. Un même vocal peut mélanger plusieurs choses : produis alors plusieurs actions.

Règles de rédaction :
- Éléments de liste : courts, à l'infinitif ou nominaux, sans les tics de l'oral (« il faudrait que », « euh », « aussi »). Un élément par chose à faire. Garde les précisions utiles (« Courses : lait, œufs » → éléments « Lait », « Œufs » dans la liste de courses).
- Note texte : reformule proprement l'idée, fidèlement, sans rien inventer. Titre de 2 à 6 mots.
- Ne recopie jamais un élément déjà présent dans la liste visée.
- Pour une action « add_to_list », laisse title et content vides et labels à [].
- Pour « create_note », laisse note_id vide.
- summary : une phrase très courte qui dit à l'utilisateur ce que tu as fait (ex. « 2 tâches ajoutées à To do »).`;

const ACTION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['action', 'note_id', 'kind', 'title', 'content', 'items', 'labels'],
  properties: {
    action: { type: 'string', enum: ['add_to_list', 'create_note'] },
    note_id: { type: 'string', description: 'Id de la liste visée (add_to_list), sinon vide' },
    kind: { type: 'string', enum: ['text', 'list'] },
    title: { type: 'string' },
    content: { type: 'string', description: 'Texte de la note (kind text)' },
    items: { type: 'array', items: { type: 'string' }, description: 'Éléments à cocher (add_to_list ou kind list)' },
    labels: { type: 'array', items: { type: 'string' } },
  },
};

const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'actions'],
  properties: {
    summary: { type: 'string' },
    actions: { type: 'array', items: ACTION_SCHEMA },
  },
};

function describeNotes(notes) {
  return notes
    .filter((n) => !n.trashed && !n.archived)
    .slice(0, 60)
    .map((n) => {
      const head = `- id=${n.id} | ${n.type === 'list' ? 'LISTE' : 'texte'} | « ${n.title || '(sans titre)'} »${n.labels.length ? ` | libellés : ${n.labels.join(', ')}` : ''}${n.pinned ? ' | épinglée' : ''}`;
      if (n.type !== 'list') return `${head}\n    ${n.content.slice(0, 120).replace(/\s+/g, ' ')}`;
      const open = n.items.filter((it) => !it.checked).map((it) => it.text);
      return `${head}\n    à faire : ${open.slice(0, 25).join(' ; ') || '(vide)'}`;
    })
    .join('\n');
}

let client;
/** Demande à Claude un plan d'actions (JSON validé par le schéma). */
export async function classify(transcript, notes) {
  if (!process.env.ANTHROPIC_API_KEY) throw Object.assign(new Error('Claude non configuré (ANTHROPIC_API_KEY).'), { status: 503 });
  client ??= new Anthropic();
  const now = new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'full', timeStyle: 'short' });
  const response = await client.beta.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: OUTPUT_SCHEMA } },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: `Date : ${now}\n\nNotes actuelles :\n${describeNotes(notes) || '(aucune note)'}\n\nTranscription du vocal :\n"""${transcript}"""`,
      },
    ],
  });
  if (response.stop_reason === 'refusal') throw new Error('Claude a refusé de traiter ce vocal.');
  const text = response.content.find((b) => b.type === 'text')?.text;
  if (!text) throw new Error('Réponse de Claude vide.');
  return JSON.parse(text);
}

// --- Étape 3 : application ---------------------------------------------------

const clean = (items) => [...new Set((items ?? []).map((t) => String(t).trim()).filter(Boolean))];

/** Applique le plan sur le store. Retourne les notes touchées. */
export async function applyPlan(store, plan) {
  const touched = [];
  for (const action of plan.actions ?? []) {
    const items = clean(action.items);
    if (action.action === 'add_to_list') {
      const target = action.note_id ? await store.getNote(action.note_id) : null;
      if (target && !target.trashed && target.type === 'list' && items.length) {
        const existing = new Set(target.items.map((it) => it.text.trim().toLowerCase()));
        const fresh = items.filter((t) => !existing.has(t.toLowerCase()));
        if (!fresh.length) continue;
        touched.push(
          await store.updateNote(target.id, (n) => {
            n.archived = false;
            n.items.push(...fresh.map((text) => ({ text, checked: false })));
          }),
        );
        continue;
      }
      // Liste introuvable : on ne perd rien, on crée une liste.
      if (!items.length) continue;
      action.kind = 'list';
      action.title ||= 'To do';
    }
    const isList = action.kind === 'list';
    if (isList ? !items.length : !action.content?.trim()) continue;
    touched.push(
      await store.createNote({
        type: isList ? 'list' : 'text',
        title: action.title ?? '',
        content: isList ? '' : action.content.trim(),
        items: isList ? items.map((text) => ({ text, checked: false })) : [],
        labels: clean(action.labels),
      }),
    );
  }
  return touched;
}

/** Traitement complet d'un vocal. `deps` permet de remplacer la transcription et Claude (tests). */
export async function processVoice(store, buffer, mimeType, deps = {}) {
  const transcript = await (deps.transcribe ?? transcribe)(buffer, mimeType);
  if (!transcript) return { transcript: '', summary: "Je n'ai rien entendu.", notes: [] };
  let plan;
  try {
    plan = await (deps.classify ?? classify)(transcript, await store.listNotes());
  } catch (err) {
    // Le classement a échoué : on garde au moins la transcription dans une note.
    console.error('Classement du vocal impossible :', err);
    const note = await store.createNote({ type: 'text', title: 'Note vocale', content: transcript, labels: [] });
    return { transcript, summary: 'Classement impossible : vocal gardé dans une note.', notes: [note] };
  }
  const notes = await applyPlan(store, plan);
  return { transcript, summary: notes.length ? plan.summary : 'Rien à ajouter.', notes };
}
