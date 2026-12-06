// Note — PWA. Les notes vivent d'abord en local (localStorage), puis sont
// synchronisées avec le serveur : la version la plus récente gagne.

const COLORS = [
  ['default', 'Par défaut'],
  ['coral', 'Corail'],
  ['amber', 'Ambre'],
  ['lime', 'Citron vert'],
  ['mint', 'Menthe'],
  ['sky', 'Ciel'],
  ['lilac', 'Lilas'],
  ['rose', 'Rose'],
  ['sand', 'Sable'],
];

const SORTS = [
  ['updated', 'Dernière modification'],
  ['created', 'Date de création'],
  ['title', 'Titre (A → Z)'],
];

const ICONS = {
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  grid: '<rect x="4" y="4" width="16" height="6" rx="1.5"/><rect x="4" y="14" width="16" height="6" rx="1.5"/>',
  columns: '<rect x="4" y="4" width="6.5" height="16" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="16" rx="1.5"/>',
  sort: '<path d="M8 20V5M8 5 4.5 8.5M8 5l3.5 3.5M16 4v15M16 19l-3.5-3.5M16 19l3.5-3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  checklist: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8.5 12.5 2.5 2.5 4.5-5.5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  pin: '<path d="M9 4h6l-1 6 3 3v2H7v-2l3-3-1-6ZM12 15v6"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16ZM10 20.5a2.2 2.2 0 0 0 4 0"/>',
  archive: '<rect x="4" y="4" width="16" height="5" rx="1.5"/><path d="M5.5 9v9.5A1.5 1.5 0 0 0 7 20h10a1.5 1.5 0 0 0 1.5-1.5V9M12 12v5M12 17l-2.5-2.5M12 17l2.5-2.5"/>',
  unarchive: '<rect x="4" y="4" width="16" height="5" rx="1.5"/><path d="M5.5 9v9.5A1.5 1.5 0 0 0 7 20h10a1.5 1.5 0 0 0 1.5-1.5V9M12 17v-5M12 12l-2.5 2.5M12 12l2.5 2.5"/>',
  palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 2-.9 2-1.8 0-1.7-1-2.2.3-3.2 1.3-1 6.2.6 6.2-3.9 0-4.5-3.8-8.1-8.5-8.1Z"/><circle cx="8" cy="11" r="1"/><circle cx="11" cy="7.5" r="1"/><circle cx="15.5" cy="8.5" r="1"/>',
  more: '<circle cx="12" cy="5.5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="18.5" r="1.2"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  note: '<path d="M6 3.5h9l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19V5a1.5 1.5 0 0 1 1-1.5ZM9 11h6M9 15h4"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h5.4a1.5 1.5 0 0 0 1.5-1.4L17 7"/>',
  label: '<path d="M4 7.5A1.5 1.5 0 0 1 5.5 6H14l5.5 6-5.5 6H5.5A1.5 1.5 0 0 1 4 16.5v-9Z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
  restore: '<path d="M4 12a8 8 0 1 0 2.5-5.8M4 4.5v4h4"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  logout: '<path d="M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14M10 8l-4 4 4 4M6 12h9"/>',
};

const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
const $ = (selector) => document.querySelector(selector);

// --- Mouvement ----------------------------------------------------------------

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const closeTimers = new WeakMap();

/** Affiche un élément masqué ; son entrée est animée en CSS (@starting-style). */
function show(el) {
  clearTimeout(closeTimers.get(el));
  el.classList.remove('closing');
  el.style.transform = '';
  el.hidden = false;
}

/** Masque un élément après sa courte animation de sortie (classe .closing). */
function hide(el, after) {
  if (el.hidden || el.classList.contains('closing')) return;
  el.classList.add('closing');
  closeTimers.set(
    el,
    setTimeout(() => {
      el.hidden = true;
      el.classList.remove('closing');
      el.style.transform = '';
      after?.();
    }, reduceMotion.matches ? 120 : 210),
  );
}

/** Petite vibration de confirmation (Android ; ignoré ailleurs). */
const tick = () => navigator.vibrate?.(8);

/**
 * Glisser pour fermer : vers le bas pour la feuille, vers la gauche pour le menu.
 * Un geste rapide suffit, même court.
 */
function dragToDismiss(el, axis, close) {
  const sign = axis === 'y' ? 1 : -1;
  let start = null;
  let dragging = false;
  let delta = 0;

  el.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length > 1 || (axis === 'y' && el.scrollTop > 0)) return (start = null);
      const t = e.touches[0];
      start = { x: t.clientX, y: t.clientY, time: performance.now() };
      dragging = false;
      delta = 0;
    },
    { passive: true },
  );

  el.addEventListener(
    'touchmove',
    (e) => {
      if (!start || e.touches.length > 1) return;
      const t = e.touches[0];
      const main = (axis === 'y' ? t.clientY - start.y : t.clientX - start.x) * sign;
      const cross = axis === 'y' ? t.clientX - start.x : t.clientY - start.y;
      if (!dragging) {
        if (Math.abs(main) < 8 && Math.abs(cross) < 8) return;
        // Geste dans le mauvais sens ou perpendiculaire : on laisse défiler.
        if (main <= 0 || Math.abs(cross) > Math.abs(main) || (el.contains(document.activeElement) && document.activeElement.matches('input, textarea'))) {
          start = null;
          return;
        }
        dragging = true;
        el.classList.add('dragging');
      }
      e.preventDefault();
      // Au-delà du bord, ça résiste au lieu de bloquer net.
      delta = main > 0 ? main : -Math.sqrt(-main) * 2;
      el.style.transform = axis === 'y' ? `translateY(${delta}px)` : `translateX(${-delta}px)`;
    },
    { passive: false },
  );

  const end = () => {
    if (!start) return;
    const elapsed = performance.now() - start.time;
    start = null;
    if (!dragging) return;
    dragging = false;
    el.classList.remove('dragging');
    const size = axis === 'y' ? el.offsetHeight : el.offsetWidth;
    const velocity = delta / elapsed; // px/ms
    if (delta > size * 0.3 || (delta > 20 && velocity > 0.45)) close();
    else el.style.transform = '';
  };
  el.addEventListener('touchend', end);
  el.addEventListener('touchcancel', end);
}

/** Petit constructeur de DOM : h('button', { class: 'x', onclick }, 'texte', noeud…) */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'icon') el.innerHTML = icon(value);
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key in el && key !== 'list') el[key] = value;
    else el.setAttribute(key, value);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}

const uuid = () =>
  crypto.randomUUID?.() ??
  '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
    (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16),
  );

// --- État -------------------------------------------------------------------

const load = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};

const state = {
  notes: new Map(load('note.notes', []).map((n) => [n.id, n])),
  dirty: load('note.dirty', {}), // id -> updatedAt envoyé, ou 'delete'
  prefs: { layout: 'grid', sort: 'updated', ...load('note.prefs', {}) },
  view: { kind: 'notes', label: null },
  query: '',
  openId: null,
};

function persist() {
  try {
    localStorage.setItem('note.notes', JSON.stringify([...state.notes.values()]));
    localStorage.setItem('note.dirty', JSON.stringify(state.dirty));
    localStorage.setItem('note.prefs', JSON.stringify(state.prefs));
  } catch {
    toast('Stockage local plein : les dernières modifications ne sont pas gardées hors ligne.');
  }
}

/** Marque une note comme modifiée et planifie son envoi. */
function touch(note) {
  note.updatedAt = Date.now();
  state.notes.set(note.id, note); // la version modifiée à l'écran fait foi
  state.dirty[note.id] = note.updatedAt;
  persist();
  scheduleSync();
}

function removeNote(id) {
  state.notes.delete(id);
  state.dirty[id] = 'delete';
  persist();
  scheduleSync();
}

/**
 * Les notes gardées sur l'appareil appartiennent à un compte : si un autre compte se connecte,
 * on repart de zéro. Sans compte mémorisé (ancienne version), les notes locales sont gardées
 * et envoyées au compte qui se connecte.
 */
function adoptUser(user) {
  if (!user?.id) return;
  const previous = localStorage.getItem('note.user');
  if (previous && previous !== user.id) {
    state.notes.clear();
    state.dirty = {};
    state.openId = null;
    persist();
  }
  localStorage.setItem('note.user', user.id);
  localStorage.setItem('note.email', user.email ?? '');
}

const isEmpty = (note) =>
  !note.title.trim() && !note.content.trim() && !note.items.some((it) => it.text.trim());

// --- Réseau et synchronisation ----------------------------------------------

async function api(path, options = {}) {
  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? `Erreur ${res.status}`), { status: res.status });
  return data;
}

let syncing = false;
let syncQueued = false;
let syncTimer = null;

function scheduleSync(delay = 600) {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(sync, delay);
}

async function sync() {
  if (syncing) {
    syncQueued = true;
    return;
  }
  syncing = true;
  const before = snapshot();
  try {
    // 1. Envoi des modifications locales
    for (const [id, stamp] of Object.entries(state.dirty)) {
      if (stamp === 'delete') {
        await api(`/api/notes/${id}`, { method: 'DELETE' });
        if (state.dirty[id] === 'delete') delete state.dirty[id];
        continue;
      }
      const note = state.notes.get(id);
      if (!note) {
        delete state.dirty[id];
        continue;
      }
      const sent = { ...note };
      const { note: server } = await api(`/api/notes/${id}`, { method: 'PUT', body: sent });
      // Si la note a encore changé pendant l'envoi, elle reste à envoyer.
      if (state.dirty[id] === stamp) {
        delete state.dirty[id];
        if (server.updatedAt !== sent.updatedAt) state.notes.set(id, server);
      }
    }

    // 2. Réception de l'état du serveur (dont les changements faits via MCP)
    const { notes, user } = await api('/api/notes');
    adoptUser(user);
    const serverIds = new Set(notes.map((n) => n.id));
    for (const note of notes) {
      if (note.id in state.dirty) continue;
      if (state.notes.get(note.id)?.updatedAt !== note.updatedAt) state.notes.set(note.id, note);
    }
    for (const id of [...state.notes.keys()]) {
      if (!serverIds.has(id) && !(id in state.dirty)) state.notes.delete(id);
    }
    persist();
    setOffline(false);
    if (snapshot() !== before) {
      renderList();
      if (state.openId) refreshEditorFromServer();
    }
  } catch (err) {
    persist();
    if (err.status === 401) showLogin();
    else setOffline(true);
  } finally {
    syncing = false;
    if (syncQueued) {
      syncQueued = false;
      scheduleSync(0);
    }
  }
}

const snapshot = () =>
  [...state.notes.values()]
    .map((n) => `${n.id}:${n.updatedAt}`)
    .sort()
    .join('|');

function setOffline(offline) {
  $('#offline').hidden = !offline;
}

// --- Liste ------------------------------------------------------------------

const formatReminder = (iso) =>
  new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function visibleNotes() {
  const { kind, label } = state.view;
  const needle = state.query.trim().toLowerCase();
  const notes = [...state.notes.values()].filter((n) => {
    if (kind === 'trash') return n.trashed;
    if (n.trashed) return false;
    if (needle) {
      const haystack = [n.title, n.content, ...n.items.map((it) => it.text), ...n.labels].join('\n').toLowerCase();
      return haystack.includes(needle); // la recherche couvre aussi les archives
    }
    if (kind === 'archive') return n.archived;
    if (kind === 'label') return n.labels.includes(label);
    return !n.archived;
  });
  const { sort } = state.prefs;
  return notes.sort((a, b) => {
    if (sort === 'title') return (a.title || a.content).localeCompare(b.title || b.content, 'fr');
    if (sort === 'created') return b.createdAt - a.createdAt;
    return b.updatedAt - a.updatedAt;
  });
}

function allLabels() {
  const labels = new Set();
  for (const n of state.notes.values()) if (!n.trashed) n.labels.forEach((l) => labels.add(l));
  return [...labels].sort((a, b) => a.localeCompare(b, 'fr'));
}

function card(note) {
  const body = [];
  if (note.title) body.push(h('h2', {}, note.title));

  if (note.type === 'list') {
    const open = note.items.filter((it) => !it.checked);
    const done = note.items.length - open.length;
    body.push(
      h(
        'ul',
        { class: 'card-items' },
        open.slice(0, 8).map((it) =>
          h(
            'li',
            {},
            h('span', {
              class: 'box',
              icon: 'check',
              role: 'checkbox',
              'aria-checked': 'false',
              'aria-label': `Cocher « ${it.text} »`,
              onclick: (e) => {
                if (note.trashed) return;
                e.stopPropagation();
                if (it.checked) return;
                it.checked = true;
                touch(note);
                tick();
                // La coche se dessine, puis l'élément quitte la carte.
                e.currentTarget.classList.add('checked');
                e.currentTarget.parentElement.classList.add('leaving-item');
                setTimeout(renderList, reduceMotion.matches ? 0 : 320);
              },
            }),
            h('span', {}, it.text),
          ),
        ),
      ),
    );
    if (open.length > 8) body.push(h('p', { class: 'more-count' }, '…'));
    if (done) body.push(h('p', { class: 'more-count' }, `+ ${done} élément${done > 1 ? 's' : ''} coché${done > 1 ? 's' : ''}`));
  } else if (note.content) {
    const big = !note.title && note.content.length < 40;
    body.push(h('p', { class: `card-text${big ? ' big' : ''}` }, note.content));
  }

  const chips = [];
  if (note.reminder) {
    const overdue = Date.parse(note.reminder) < Date.now();
    const chip = h('span', { class: `chip${overdue ? ' overdue' : ''}` });
    chip.innerHTML = icon('bell');
    chip.append(formatReminder(note.reminder));
    chips.push(chip);
  }
  note.labels.forEach((l) => chips.push(h('span', { class: 'chip' }, l)));
  if (chips.length) body.push(h('div', { class: 'chips' }, chips));

  return h(
    'article',
    {
      class: 'card',
      tabIndex: 0,
      role: 'button',
      dataset: { color: note.color },
      onclick: () => openEditor(note.id),
      onkeydown: (e) => e.key === 'Enter' && openEditor(note.id),
    },
    body,
  );
}

function renderList() {
  const list = $('#list');
  const notes = visibleNotes();
  const { kind, label } = state.view;
  list.className = `list layout-${state.prefs.layout}`;
  list.replaceChildren();

  if (kind === 'trash' && notes.length) {
    list.append(
      h(
        'div',
        { class: 'trash-note' },
        h('span', {}, 'Les notes de la corbeille ne sont pas supprimées automatiquement.'),
        h('button', { class: 'btn danger', onclick: emptyTrash }, 'Vider'),
      ),
    );
  }

  if (!notes.length) {
    const message = state.query
      ? 'Aucune note ne correspond à cette recherche.'
      : { notes: 'Vos notes apparaîtront ici.', archive: 'Aucune note archivée.', trash: 'La corbeille est vide.', label: `Aucune note avec le libellé « ${label} ».` }[kind];
    const empty = h('div', { class: 'empty' });
    empty.innerHTML = icon(kind === 'trash' ? 'trash' : kind === 'archive' ? 'archive' : 'note');
    empty.append(h('p', {}, message));
    list.append(empty);
    return;
  }

  const pinned = notes.filter((n) => n.pinned);
  const others = notes.filter((n) => !n.pinned);
  const heading = { archive: 'Archives', trash: 'Corbeille', label }[kind];
  if (heading && !state.query) list.append(h('h2', { class: 'section-title' }, heading));
  if (pinned.length) {
    list.append(h('h2', { class: 'section-title' }, 'Épinglées'), h('div', { class: 'grid' }, pinned.map(card)));
    if (others.length) list.append(h('h2', { class: 'section-title' }, 'Autres'));
  }
  if (others.length) list.append(h('div', { class: 'grid' }, others.map(card)));
}

function emptyTrash() {
  if (!confirm('Supprimer définitivement toutes les notes de la corbeille ?')) return;
  for (const n of [...state.notes.values()]) if (n.trashed) removeNote(n.id);
  renderList();
}

// --- Menu latéral -----------------------------------------------------------

function menuItem(iconName, text, onclick, current = false) {
  const btn = h('button', { class: `menu-item${current ? ' current' : ''}`, onclick });
  btn.innerHTML = icon(iconName);
  btn.append(h('span', {}, text));
  return btn;
}

function openDrawer() {
  const go = (view) => () => {
    state.view = view;
    state.query = '';
    $('#search').value = '';
    closeDrawer();
    renderList();
    window.scrollTo(0, 0);
  };
  const { kind, label } = state.view;
  $('#drawer').replaceChildren(
    h('h1', {}, 'Note'),
    menuItem('note', 'Notes', go({ kind: 'notes' }), kind === 'notes'),
    ...allLabels().map((l) => menuItem('label', l, go({ kind: 'label', label: l }), kind === 'label' && label === l)),
    h('hr'),
    menuItem('archive', 'Archives', go({ kind: 'archive' }), kind === 'archive'),
    menuItem('trash', 'Corbeille', go({ kind: 'trash' }), kind === 'trash'),
    h('hr'),
    menuItem('settings', 'Réglages et connexion MCP', () => {
      closeDrawer();
      openSettings();
    }),
  );
  show($('#drawer'));
  showScrim(closeDrawer);
}

function closeDrawer() {
  hide($('#drawer'));
  hideScrim();
}

let scrimAction = null;
function showScrim(onclick) {
  scrimAction = onclick;
  show($('#scrim'));
}
function hideScrim() {
  scrimAction = null;
  hide($('#scrim'));
}

// --- Feuille du bas ---------------------------------------------------------

function openSheet(title, ...content) {
  $('#sheet').replaceChildren(h('h2', {}, title), ...content);
  $('#sheet').scrollTop = 0;
  show($('#sheet'));
  showScrim(closeSheet);
}

function closeSheet() {
  hide($('#sheet'));
  hideScrim();
}

let toastTimer = null;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  show(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => hide(el), 3200);
}

// --- Éditeur ----------------------------------------------------------------

function newNote(type) {
  const now = Date.now();
  const { kind, label } = state.view;
  const note = {
    id: uuid(),
    type,
    title: '',
    content: '',
    items: type === 'list' ? [{ id: uuid(), text: '', checked: false }] : [],
    color: 'default',
    pinned: false,
    archived: false,
    trashed: false,
    labels: kind === 'label' ? [label] : [],
    reminder: null,
    createdAt: now,
    updatedAt: now,
  };
  state.notes.set(note.id, note);
  openEditor(note.id, true);
}

function autoGrow(el) {
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
}

function openEditor(id, focus = false) {
  if (!state.notes.has(id)) return;
  state.openId = id;
  history.pushState({ note: id }, '');
  renderEditor(focus ? 'start' : null);
}

/** Ferme l'éditeur (appelé par le bouton retour du navigateur ou de l'appareil). */
function closeEditor() {
  const note = state.notes.get(state.openId);
  state.openId = null;
  hide($('#editor'));
  if (note && isEmpty(note) && !note.trashed) {
    // Une note vide n'est pas conservée.
    if (note.id in state.dirty) removeNote(note.id);
    else state.notes.delete(note.id);
  }
  renderList();
}

function refreshEditorFromServer() {
  const note = state.notes.get(state.openId);
  if (!note) return history.back();
  if (!(note.id in state.dirty) && !$('#editor').contains(document.activeElement)) renderEditor();
}

function editedLabel(note) {
  const date = new Date(note.updatedAt);
  const sameDay = date.toDateString() === new Date().toDateString();
  const when = sameDay
    ? date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  return `Modifiée ${sameDay ? 'à' : 'le'} ${when}`;
}

function renderEditor(focusTarget = null) {
  const note = state.notes.get(state.openId);
  const editor = $('#editor');
  const readonly = note.trashed;
  editor.dataset.color = note.color;

  const edited = h('span', { class: 'edited' }, editedLabel(note));
  const changed = () => {
    touch(note);
    edited.textContent = editedLabel(note);
  };

  const iconBtn = (name, label, onclick, active = false) =>
    h('button', { class: `icon-btn${active ? ' active' : ''}`, icon: name, 'aria-label': label, title: label, onclick });

  const top = h(
    'div',
    { class: 'editor-top' },
    iconBtn('back', 'Retour', () => history.back()),
    h('span', { class: 'spacer' }),
    !readonly && [
      iconBtn(
        'pin',
        note.pinned ? 'Désépingler' : 'Épingler',
        () => {
          note.pinned = !note.pinned;
          changed();
          renderEditor();
        },
        note.pinned,
      ),
      iconBtn('bell', 'Rappel', () => openReminder(note, changed), Boolean(note.reminder)),
      iconBtn(note.archived ? 'unarchive' : 'archive', note.archived ? 'Désarchiver' : 'Archiver', () => {
        note.archived = !note.archived;
        if (note.archived) note.pinned = false;
        changed();
        toast(note.archived ? 'Note archivée' : 'Note désarchivée');
        history.back();
      }),
    ],
  );

  const title = h('textarea', {
    class: 'title-input',
    rows: 1,
    placeholder: 'Titre',
    value: note.title,
    readOnly: readonly,
    'aria-label': 'Titre',
    oninput: (e) => {
      note.title = e.target.value.replace(/\n/g, ' ');
      autoGrow(e.target);
      changed();
    },
    onkeydown: (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      body.querySelector('textarea:not(.title-input)')?.focus();
    },
  });

  const body = h('div', { class: 'editor-body' });
  if (readonly) body.append(h('p', { class: 'readonly-banner' }, 'Cette note est dans la corbeille. Restaurez-la pour la modifier.'));
  body.append(title);

  let focusEl = focusTarget === 'start' && note.type === 'text' ? null : undefined;

  if (note.type === 'list') {
    const itemRow = (item) => {
      const input = h('textarea', {
        rows: 1,
        value: item.text,
        readOnly: readonly,
        placeholder: 'Élément de liste',
        'aria-label': 'Élément de liste',
        oninput: (e) => {
          // Coller plusieurs lignes crée plusieurs éléments.
          const lines = e.target.value.split('\n');
          item.text = lines[0];
          if (lines.length > 1) {
            const extra = lines.slice(1).map((text) => ({ id: uuid(), text, checked: item.checked }));
            note.items.splice(note.items.indexOf(item) + 1, 0, ...extra);
            changed();
            return renderEditor(extra.at(-1).id);
          }
          autoGrow(e.target);
          changed();
        },
        onkeydown: (e) => {
          if (readonly) return;
          const index = note.items.indexOf(item);
          if (e.key === 'Enter') {
            e.preventDefault();
            const created = { id: uuid(), text: '', checked: item.checked };
            note.items.splice(index + 1, 0, created);
            changed();
            renderEditor(created.id);
          } else if (e.key === 'Backspace' && item.text === '' && note.items.length > 1) {
            e.preventDefault();
            note.items.splice(index, 1);
            changed();
            renderEditor(note.items[Math.max(0, index - 1)].id);
          }
        },
      });
      if (focusTarget === item.id) focusEl = input;
      return h(
        'div',
        { class: `item-row${item.checked ? ' done' : ''}` },
        h('span', {
          class: `box${item.checked ? ' checked' : ''}`,
          icon: 'check',
          role: 'checkbox',
          tabIndex: 0,
          'aria-checked': String(item.checked),
          'aria-label': item.checked ? 'Décocher' : 'Cocher',
          onclick: (e) => {
            if (readonly) return;
            item.checked = !item.checked;
            changed();
            tick();
            // La coche se dessine (ou s'efface), puis l'élément change de section.
            e.currentTarget.classList.toggle('checked', item.checked);
            e.currentTarget.setAttribute('aria-checked', String(item.checked));
            e.currentTarget.parentElement.classList.add('leaving-item');
            const id = note.id;
            setTimeout(() => state.openId === id && renderEditor(), reduceMotion.matches ? 0 : 320);
          },
        }),
        input,
        !readonly &&
          h('button', {
            class: 'icon-btn',
            icon: 'close',
            'aria-label': 'Supprimer cet élément',
            onclick: () => {
              note.items.splice(note.items.indexOf(item), 1);
              changed();
              renderEditor();
            },
          }),
      );
    };

    const open = note.items.filter((it) => !it.checked);
    const done = note.items.filter((it) => it.checked);
    body.append(...open.map(itemRow));
    if (!readonly) {
      const add = h('button', {
        class: 'add-item',
        onclick: () => {
          const created = { id: uuid(), text: '', checked: false };
          // Inséré après le dernier élément non coché
          const lastOpen = note.items.findLastIndex((it) => !it.checked);
          note.items.splice(lastOpen + 1, 0, created);
          renderEditor(created.id);
        },
      });
      add.innerHTML = icon('plus');
      add.append('Élément de liste');
      body.append(add);
    }
    if (done.length) {
      body.append(
        h('p', { class: 'done-title' }, `${done.length} élément${done.length > 1 ? 's' : ''} coché${done.length > 1 ? 's' : ''}`),
        ...done.map(itemRow),
      );
    }
    if (focusTarget === 'start') focusEl = body.querySelector('.item-row textarea');
  } else {
    const content = h('textarea', {
      class: 'content-input',
      placeholder: 'Note',
      value: note.content,
      readOnly: readonly,
      'aria-label': 'Contenu de la note',
      oninput: (e) => {
        note.content = e.target.value;
        autoGrow(e.target);
        changed();
      },
    });
    body.append(content);
    if (focusTarget === 'start') focusEl = content;
  }

  if (note.reminder || note.labels.length) {
    const chips = h('div', { class: 'chips' });
    if (note.reminder) {
      const chip = h('button', {
        class: `chip${Date.parse(note.reminder) < Date.now() ? ' overdue' : ''}`,
        onclick: () => !readonly && openReminder(note, changed),
      });
      chip.innerHTML = icon('bell');
      chip.append(formatReminder(note.reminder));
      chips.append(chip);
    }
    note.labels.forEach((l) => chips.append(h('button', { class: 'chip', onclick: () => !readonly && openLabels(note, changed) }, l)));
    body.append(chips);
  }

  const bottom = h(
    'div',
    { class: 'editor-bottom' },
    readonly
      ? [
          iconBtn('restore', 'Restaurer', () => {
            note.trashed = false;
            changed();
            toast('Note restaurée');
            history.back();
          }),
          edited,
          iconBtn('trash', 'Supprimer définitivement', () => {
            if (!confirm('Supprimer définitivement cette note ?')) return;
            removeNote(note.id);
            history.back();
          }),
        ]
      : [
          iconBtn(
            'checklist',
            note.type === 'list' ? 'Convertir en texte' : 'Convertir en liste à cocher',
            () => {
              toggleType(note);
              changed();
              renderEditor();
            },
            note.type === 'list',
          ),
          iconBtn('palette', 'Couleur', () => openColors(note, changed)),
          edited,
          iconBtn('more', "Plus d'actions", () => openNoteMenu(note, changed)),
        ],
  );

  editor.replaceChildren(top, body, bottom);
  if (editor.hidden || editor.classList.contains('closing')) show(editor);
  editor.querySelectorAll('textarea').forEach(autoGrow);
  if (focusEl) {
    focusEl.focus();
    focusEl.setSelectionRange(focusEl.value.length, focusEl.value.length);
  }
}

function toggleType(note) {
  if (note.type === 'list') {
    note.content = note.items
      .map((it) => it.text)
      .filter((t) => t.trim())
      .join('\n');
    note.items = [];
    note.type = 'text';
  } else {
    const lines = note.content.split('\n').filter((l) => l.trim());
    note.items = (lines.length ? lines : ['']).map((text) => ({ id: uuid(), text, checked: false }));
    note.content = '';
    note.type = 'list';
  }
}

function openColors(note, changed) {
  openSheet(
    'Couleur',
    h(
      'div',
      { class: 'swatches' },
      COLORS.map(([value, label]) =>
        h('button', {
          class: `swatch${note.color === value ? ' selected' : ''}`,
          dataset: { color: value },
          'aria-label': label,
          title: label,
          icon: note.color === value ? 'check' : undefined,
          onclick: () => {
            note.color = value;
            changed();
            closeSheet();
            renderEditor();
          },
        }),
      ),
    ),
  );
}

function openReminder(note, changed) {
  // datetime-local attend une heure locale « AAAA-MM-JJTHH:MM »
  const toLocal = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  const input = h('input', {
    class: 'field',
    type: 'datetime-local',
    'aria-label': 'Date et heure du rappel',
    value: toLocal(note.reminder ? new Date(note.reminder) : tomorrow),
  });
  const set = (value) => {
    note.reminder = value;
    changed();
    closeSheet();
    renderEditor();
  };
  openSheet(
    'Rappel',
    h('p', {}, "La date s'affiche sur la note et reste lisible par vos agents via MCP. Aucune notification n'est envoyée sur l'appareil."),
    input,
    h(
      'div',
      { class: 'actions' },
      note.reminder && h('button', { class: 'btn danger', onclick: () => set(null) }, 'Retirer'),
      h('button', { class: 'btn primary', onclick: () => input.value && set(new Date(input.value).toISOString()) }, 'Enregistrer'),
    ),
  );
}

function openLabels(note, changed) {
  const selected = new Set(note.labels);
  const options = h('div');
  const draw = (labels) =>
    options.replaceChildren(
      ...labels.map((l) =>
        h(
          'label',
          { class: 'check-row' },
          h('input', {
            type: 'checkbox',
            checked: selected.has(l),
            onchange: (e) => (e.target.checked ? selected.add(l) : selected.delete(l)),
          }),
          l,
        ),
      ),
    );
  const known = new Set([...allLabels(), ...note.labels]);
  draw([...known]);

  const input = h('input', { class: 'field', type: 'text', placeholder: 'Nouveau libellé', maxLength: 50, 'aria-label': 'Nouveau libellé' });
  const add = () => {
    const value = input.value.trim();
    if (!value) return;
    known.add(value);
    selected.add(value);
    input.value = '';
    draw([...known]);
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && add());

  openSheet(
    'Libellés',
    h('div', { class: 'row' }, input, h('button', { class: 'btn', onclick: add }, 'Ajouter')),
    options,
    h(
      'div',
      { class: 'actions' },
      h(
        'button',
        {
          class: 'btn primary',
          onclick: () => {
            add();
            note.labels = [...selected];
            changed();
            closeSheet();
            renderEditor();
          },
        },
        'Enregistrer',
      ),
    ),
  );
}

function openNoteMenu(note, changed) {
  openSheet(
    'Actions',
    menuItem('label', 'Libellés', () => openLabels(note, changed)),
    menuItem('copy', 'Dupliquer', () => {
      const now = Date.now();
      const copy = {
        ...structuredClone(note),
        id: uuid(),
        pinned: false,
        createdAt: now,
        items: note.items.map((it) => ({ ...it, id: uuid() })),
      };
      state.notes.set(copy.id, copy);
      touch(copy);
      closeSheet();
      toast('Note dupliquée');
      history.back();
    }),
    Object.assign(
      menuItem('trash', 'Mettre à la corbeille', () => {
        note.trashed = true;
        note.pinned = false;
        changed();
        closeSheet();
        toast('Note déplacée dans la corbeille');
        history.back();
      }),
      { className: 'menu-item danger' },
    ),
  );
}

// --- Réglages ---------------------------------------------------------------

async function openSettings() {
  const copyBtn = (text) =>
    h(
      'button',
      {
        class: 'btn',
        onclick: async () => {
          await navigator.clipboard.writeText(text);
          toast('Copié');
        },
      },
      'Copier',
    );

  const logout = h(
    'button',
    {
      class: 'btn danger',
      onclick: async () => {
        await api('/api/logout', { method: 'POST' }).catch(() => {});
        localStorage.clear();
        location.reload();
      },
    },
    'Se déconnecter',
  );

  let mcp, user;
  try {
    ({ mcp, user } = await api('/api/settings'));
  } catch {
    return openSheet('Réglages', h('p', {}, 'Connexion au serveur impossible pour le moment.'), h('div', { class: 'actions' }, logout));
  }

  const account = h('p', { class: 'muted' }, `Compte : ${user?.email || localStorage.getItem('note.email') || '—'}`);
  const command = `claude mcp add --transport http note ${mcp.url} --header "Authorization: Bearer ${mcp.token}"`;
  openSheet(
    'Réglages',
    account,
    h('p', {}, 'Connexion MCP — Claude (connecteur personnalisé), n8n ou tout client MCP : collez cette adresse. Elle donne accès à vos notes seulement ; gardez-la secrète.'),
    h('code', { class: 'block' }, mcp.urlWithToken),
    h('div', { class: 'actions' }, copyBtn(mcp.urlWithToken)),
    h('p', {}, 'Claude Code :'),
    h('code', { class: 'block' }, command),
    h('div', { class: 'actions' }, copyBtn(command)),
    h(
      'div',
      { class: 'actions' },
      h(
        'button',
        {
          class: 'btn',
          onclick: async () => {
            if (!confirm('Générer un nouveau jeton ? Les clients MCP déjà connectés devront être reconfigurés.')) return;
            await api('/api/settings/rotate-token', { method: 'POST' });
            openSettings();
          },
        },
        'Régénérer le jeton',
      ),
      logout,
    ),
  );
}

// --- Connexion --------------------------------------------------------------

const LOGIN_MODES = {
  login: { title: 'Note', submit: 'Se connecter', autocomplete: 'current-password' },
  signup: { title: 'Créer un compte', submit: 'Créer mon compte', autocomplete: 'new-password', intro: 'Mot de passe : 8 caractères minimum.' },
  forgot: { title: 'Mot de passe oublié', submit: 'Envoyer le lien', intro: 'Nous vous envoyons par e-mail un lien pour en choisir un nouveau.' },
  reset: { title: 'Choisir un mot de passe', submit: 'Enregistrer', autocomplete: 'new-password', intro: '8 caractères minimum.' },
};
let linkToken = null; // jeton reçu par un lien e-mail (invitation, mot de passe oublié)

function setLoginMode(mode, { intro, error = '' } = {}) {
  const form = $('#login');
  const conf = LOGIN_MODES[mode];
  form.dataset.mode = mode;
  $('#login-title').textContent = conf.title;
  $('#login-intro').textContent = intro ?? conf.intro ?? '';
  $('#login-submit').textContent = conf.submit;
  $('#login-error').textContent = error;
  $('#password').autocomplete = conf.autocomplete ?? 'off';
  for (const el of form.querySelectorAll('[data-for]')) {
    const visible = el.dataset.for.split(' ').includes(mode);
    el.hidden = !visible || (el.id === 'signup-link' && !signupOpen);
  }
}

let signupOpen = false;
api('/api/config')
  .then((config) => {
    signupOpen = Boolean(config.signup);
    if (!$('#login').hidden) setLoginMode($('#login').dataset.mode, { intro: $('#login-intro').textContent, error: $('#login-error').textContent });
  })
  .catch(() => {});

function showLogin(mode = 'login', options) {
  $('#app').hidden = true;
  $('#editor').hidden = true;
  $('#login').hidden = false;
  setLoginMode(mode, options);
}

function loggedIn(user) {
  adoptUser(user);
  linkToken = null;
  $('#password').value = '';
  $('#login').hidden = true;
  start();
}

for (const btn of $('#login').querySelectorAll('[data-goto]')) {
  btn.addEventListener('click', () => setLoginMode(btn.dataset.goto));
}

$('#login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = $('#login');
  const mode = form.dataset.mode;
  const email = $('#email').value.trim();
  const password = $('#password').value;
  $('#login-error').textContent = '';
  const submit = $('#login-submit');
  submit.disabled = true;
  try {
    if (mode !== 'reset' && !email) throw Object.assign(new Error('Indiquez votre e-mail.'), { status: 400 });
    if (mode !== 'forgot' && !password) throw Object.assign(new Error('Indiquez un mot de passe.'), { status: 400 });
    if ((mode === 'signup' || mode === 'reset') && password.length < 8) {
      throw Object.assign(new Error('Mot de passe trop court : 8 caractères minimum.'), { status: 400 });
    }

    if (mode === 'login') {
      loggedIn((await api('/api/login', { method: 'POST', body: { email, password } })).user);
    } else if (mode === 'signup') {
      const res = await api('/api/signup', { method: 'POST', body: { email, password } });
      if (res.user) return loggedIn(res.user);
      $('#password').value = '';
      setLoginMode('login', { intro: `Vérifiez votre boîte mail : un lien de confirmation a été envoyé à ${email}.` });
    } else if (mode === 'forgot') {
      await api('/api/recover', { method: 'POST', body: { email } });
      setLoginMode('login', { intro: `Si un compte existe pour ${email}, un lien vient de lui être envoyé.` });
    } else if (mode === 'reset') {
      loggedIn((await api('/api/password', { method: 'POST', body: { access_token: linkToken, password } })).user);
    }
  } catch (err) {
    $('#login-error').textContent = err.status ? err.message : 'Serveur injoignable.';
    form.classList.remove('shake');
    void form.offsetWidth; // relance l'animation
    form.classList.add('shake');
  } finally {
    submit.disabled = false;
  }
});

// --- Note vocale (appui long sur +) ------------------------------------------

const HOLD_MS = 380; // au-delà, l'appui devient un enregistrement
const MAX_RECORD_MS = 120_000;
const CANCEL_DISTANCE = 90; // glisser le doigt plus loin annule

const rec = {
  phase: 'idle', // idle | pressing | starting | recording | sending
  holdTimer: null,
  origin: null,
  recorder: null,
  stream: null,
  chunks: [],
  startedAt: 0,
  clock: null,
  cancelArmed: false,
  released: false,
  suppressClick: false,
};

const pickMime = () =>
  ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => window.MediaRecorder?.isTypeSupported?.(t)) ?? '';

function voicePanel(state, text) {
  const panel = $('#voice');
  panel.dataset.state = state;
  panel.querySelector('.voice-text').textContent = text;
  if (panel.hidden) show(panel);
}

function updateClock() {
  const s = Math.floor((Date.now() - rec.startedAt) / 1000);
  $('#voice .voice-time').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  if (Date.now() - rec.startedAt >= MAX_RECORD_MS) stopRecording(false);
}

function releaseMic() {
  rec.stream?.getTracks().forEach((t) => t.stop());
  rec.stream = null;
  clearInterval(rec.clock);
}

async function startRecording() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    rec.phase = 'idle';
    return toast("L'enregistrement audio n'est pas disponible sur cet appareil.");
  }
  rec.phase = 'starting';
  rec.suppressClick = true;
  try {
    rec.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch {
    rec.phase = 'idle';
    return toast("Accès au micro refusé. Autorisez-le dans les réglages du navigateur.");
  }
  // Le doigt a été levé pendant la demande d'autorisation : on n'enregistre pas.
  if (rec.released) {
    releaseMic();
    rec.phase = 'idle';
    return toast('Micro prêt : maintenez le + pour dicter.');
  }
  const mimeType = pickMime();
  rec.recorder = new MediaRecorder(rec.stream, mimeType ? { mimeType } : undefined);
  rec.chunks = [];
  rec.recorder.ondataavailable = (e) => e.data.size && rec.chunks.push(e.data);
  rec.recorder.start(250);
  rec.startedAt = Date.now();
  rec.phase = 'recording';
  rec.cancelArmed = false;
  $('#new-note-btn').classList.add('recording');
  tick();
  voicePanel('recording', 'Relâchez pour envoyer · glissez pour annuler');
  updateClock();
  rec.clock = setInterval(updateClock, 250);
}

function stopRecording(cancel) {
  if (rec.phase !== 'recording') return;
  const recorder = rec.recorder;
  const duration = Date.now() - rec.startedAt;
  $('#new-note-btn').classList.remove('recording');
  clearInterval(rec.clock);
  recorder.onstop = () => {
    releaseMic();
    const blob = new Blob(rec.chunks, { type: recorder.mimeType || 'audio/webm' });
    rec.chunks = [];
    if (cancel || duration < 700) {
      rec.phase = 'idle';
      hide($('#voice'));
      if (!cancel) toast('Trop court : maintenez le + pendant que vous parlez.');
      return;
    }
    sendVoice(blob);
  };
  recorder.stop();
}

async function sendVoice(blob) {
  rec.phase = 'sending';
  voicePanel('sending', 'Transcription et classement…');
  $('#voice .voice-time').textContent = '';
  try {
    const res = await fetch('/api/voice', {
      method: 'POST',
      headers: { 'Content-Type': blob.type || 'audio/webm' },
      body: blob,
      credentials: 'same-origin',
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) return showLogin();
    if (!res.ok) throw new Error(data.error ?? `Erreur ${res.status}`);
    // Les notes créées ou complétées arrivent tout de suite dans l'app.
    for (const note of data.notes ?? []) if (!(note.id in state.dirty)) state.notes.set(note.id, note);
    persist();
    renderList();
    toast(data.summary || 'Note vocale enregistrée');
    tick();
    sync();
  } catch (err) {
    toast(navigator.onLine ? `Vocal non traité : ${err.message}` : 'Hors ligne : le vocal n’a pas pu être envoyé.');
  } finally {
    rec.phase = 'idle';
    hide($('#voice'));
  }
}

function setupVoiceButton() {
  const fab = $('#new-note-btn');

  fab.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || rec.phase !== 'idle') return;
    rec.phase = 'pressing';
    rec.released = false;
    rec.suppressClick = false;
    rec.origin = { x: e.clientX, y: e.clientY };
    try {
      fab.setPointerCapture(e.pointerId);
    } catch {}
    rec.holdTimer = setTimeout(startRecording, HOLD_MS);
  });

  fab.addEventListener('pointermove', (e) => {
    if (rec.phase !== 'recording' || !rec.origin) return;
    const far = Math.hypot(e.clientX - rec.origin.x, e.clientY - rec.origin.y) > CANCEL_DISTANCE;
    if (far !== rec.cancelArmed) {
      rec.cancelArmed = far;
      voicePanel(far ? 'cancel' : 'recording', far ? 'Relâchez pour annuler' : 'Relâchez pour envoyer · glissez pour annuler');
      if (far) tick();
    }
  });

  const release = () => {
    rec.released = true;
    clearTimeout(rec.holdTimer);
    if (rec.phase === 'pressing') rec.phase = 'idle'; // simple tap : le clic ouvre une note
    else if (rec.phase === 'recording') stopRecording(rec.cancelArmed);
  };
  fab.addEventListener('pointerup', release);
  fab.addEventListener('pointercancel', () => {
    rec.cancelArmed = true;
    release();
  });

  fab.addEventListener('click', (e) => {
    if (rec.suppressClick || rec.phase !== 'idle') {
      e.preventDefault();
      rec.suppressClick = false;
      return;
    }
    newNote('text');
  });
  fab.addEventListener('contextmenu', (e) => e.preventDefault());
}

/**
 * Liens reçus par e-mail (Supabase) : ils reviennent sur l'app avec un jeton dans l'ancre (#access_token=…).
 * Renvoie true si le lien est pris en charge (l'écran suivant est alors affiché ici).
 */
function handleAuthLink() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (!params.has('access_token') && !params.has('error')) return false;
  history.replaceState(null, '', location.pathname + location.search);

  if (params.has('error')) {
    const expired = params.get('error_code') === 'otp_expired';
    showLogin('login', { error: expired ? 'Ce lien a expiré ou a déjà servi. Recommencez.' : 'Lien invalide. Recommencez.' });
    return true;
  }
  const token = params.get('access_token');
  const type = params.get('type');
  if (type === 'recovery' || type === 'invite') {
    linkToken = token;
    showLogin('reset', type === 'invite' ? { intro: 'Bienvenue ! Choisissez votre mot de passe (8 caractères minimum).' } : undefined);
    return true;
  }
  // Confirmation d'inscription, connexion par lien, changement d'e-mail
  showLogin('login', { intro: 'Connexion…' });
  api('/api/session', { method: 'POST', body: { access_token: token } })
    .then(({ user }) => loggedIn(user))
    .catch((err) => setLoginMode('login', { error: err.status ? err.message : 'Serveur injoignable.' }));
  return true;
}

// --- Démarrage --------------------------------------------------------------

function updateToolbar() {
  const grid = state.prefs.layout === 'grid';
  $('#layout-btn').innerHTML = icon(grid ? 'grid' : 'columns');
  $('#layout-btn').title = grid ? 'Afficher en liste' : 'Afficher en grille';
}

function start() {
  $('#app').hidden = false;
  updateToolbar();
  renderList();
  sync();
  // Raccourcis de l'icône d'app : /?new=text ou /?new=list
  const wanted = new URLSearchParams(location.search).get('new');
  if (wanted && !state.openId) {
    history.replaceState(null, '', '/');
    newNote(wanted === 'list' ? 'list' : 'text');
  }
}

$('#menu-btn').innerHTML = icon('menu');
$('#sort-btn').innerHTML = icon('sort');
$('#new-list-btn').innerHTML = icon('checklist');
$('#new-note-btn').innerHTML = icon('plus');

$('#menu-btn').addEventListener('click', openDrawer);
dragToDismiss($('#sheet'), 'y', closeSheet);
dragToDismiss($('#drawer'), 'x', closeDrawer);
$('#scrim').addEventListener('click', () => scrimAction?.());
setupVoiceButton();
$('#new-list-btn').addEventListener('click', () => newNote('list'));

$('#search').addEventListener('input', (e) => {
  state.query = e.target.value;
  renderList();
});

$('#layout-btn').addEventListener('click', () => {
  state.prefs.layout = state.prefs.layout === 'grid' ? 'list' : 'grid';
  persist();
  updateToolbar();
  renderList();
});

$('#sort-btn').addEventListener('click', () => {
  openSheet(
    'Trier par',
    ...SORTS.map(([value, label]) =>
      menuItem(
        state.prefs.sort === value ? 'check' : 'sort',
        label,
        () => {
          state.prefs.sort = value;
          persist();
          closeSheet();
          renderList();
        },
        state.prefs.sort === value,
      ),
    ),
  );
});

window.addEventListener('popstate', () => {
  if (!$('#sheet').hidden) closeSheet();
  if (state.openId) closeEditor();
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('#sheet').hidden) closeSheet();
  else if (!$('#drawer').hidden) closeDrawer();
  else if (state.openId) history.back();
});

// Resynchronise au retour sur l'app et régulièrement (changements faits via MCP).
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && sync());
window.addEventListener('online', sync);
window.addEventListener('pagehide', persist);
setInterval(() => document.visibilityState === 'visible' && !$('#app').hidden && sync(), 20_000);

// Sur mobile, garde la barre d'outils de l'éditeur au-dessus du clavier.
if (window.visualViewport) {
  const fit = () => document.documentElement.style.setProperty('--vvh', `${visualViewport.height}px`);
  visualViewport.addEventListener('resize', fit);
  fit();
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

window.addEventListener('hashchange', handleAuthLink);
if (!handleAuthLink()) start();
