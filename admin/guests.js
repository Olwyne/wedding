import './ui-menu.js?v=2';
import { confirmDialog } from './ui-confirm.js?v=2';
import { showToast } from './ui-toast.js?v=2';
import { db } from '../firebase-init.js';
import { collection, getDocs, getDoc, doc } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { setDoc, updateDoc, deleteDoc } from './audit.js?v=2';
import { loadEvents } from './events.js?v=8';
import { canWrite } from './permissions.js?v=2';
import { loadChildrenAllowed } from './settings.js?v=2';
import { sendEmailWithConfirm } from './email.js?v=4';
import { mountPanel } from './ui-panel.js';
import { escapeHtml } from './ui-escape.js?v=1';

const guestsCol = collection(db, 'guests');

let statusFilters = new Set();
let sideFilters = new Set();
let eventFilters = new Set();
let sortCol = 'name';
let sortDir = 'asc';

const STATUS_OPTIONS = [['confirmed', 'Confirmé'], ['pending', 'En attente'], ['declined', 'Décliné']];

export const SIDE_LABELS = { marie: 'Marié', mariee: 'Mariée', deux: 'Les deux' };
export const SIDE_BADGE  = { marie: 'badge-marie', mariee: 'badge-mariee', deux: 'badge-deux' };

const LINK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
const CHECK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';

function generateToken(length = 12) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let token = '';
  for (let i = 0; i < length; i++) token += chars[bytes[i] % chars.length];
  return token;
}

function expectedGuestsOf(guest) {
  return guest?.expectedGuests || [{ name: guest?.name || '', type: 'adult' }];
}

function computeMaxCounts(expectedGuests) {
  const maxAdults = expectedGuests.filter(p => p.type === 'adult').length;
  const maxChildren = expectedGuests.filter(p => p.type === 'child').length;
  return { maxAdults, maxChildren };
}

function formatMax(g) {
  const maxAdults = g.maxAdults ?? 1;
  const maxChildren = g.maxChildren ?? 0;
  return `${maxAdults}A / ${maxChildren}E`;
}

export async function loadGuests() {
  const snap = await getDocs(guestsCol);
  return snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(g => !g.isPreview);
}

function guestStatus(g) {
  return g.rsvp?.status === 'confirmed' || g.rsvp?.status === 'declined' ? g.rsvp.status : 'pending';
}

function passesFilters(g) {
  if (statusFilters.size > 0 && !statusFilters.has(guestStatus(g))) return false;
  if (sideFilters.size > 0 && !sideFilters.has(g.side || 'deux')) return false;
  if (eventFilters.size > 0) {
    // Invité à l'événement ET qui peut encore venir : en attente = oui, confirmé = seulement si
    // l'événement est confirmé, décliné = seulement si le filtre « Décliné » est coché.
    const status = guestStatus(g);
    const comes = id => status === 'pending' || (status === 'confirmed' && g.rsvp?.confirmedEvents?.[id]) || (status === 'declined' && statusFilters.has('declined'));
    if (!(g.assignedEvents || []).some(id => eventFilters.has(id) && comes(id))) return false;
  }
  return true;
}

const REMINDER_TARGET = { relance: 'pending', rappel: 'confirmed' };
const RECENT_REMINDER_DAYS = 7;

// Always independent of the list filters: « relance » = not answered yet, « rappel » = confirmed.
function reminderRecipients(type, allGuests) {
  return allGuests.filter(g => guestStatus(g) === REMINDER_TARGET[type] && g.email);
}

function renderEmailBulkButton(type, allGuests) {
  const count = reminderRecipients(type, allGuests).length;
  const mailIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="13" height="13" style="vertical-align:-2px;margin-right:5px"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m2 7 10 7 10-7"/></svg>';
  const label = type === 'relance' ? `Relancer les sans réponse (${count})` : `Rappel avant le mariage (${count})`;
  const title = type === 'relance'
    ? 'Email aux invités qui n’ont pas répondu, avec la date limite'
    : 'Email aux invités confirmés, avec le compte à rebours';
  return `<button class="btn-secondary" data-bulk-email="${type}" title="${title}"${count ? '' : ' disabled'}>${mailIcon}${label}</button>`;
}

// Warnings shown in the confirmation pop-up: closed form, guests mailed too recently.
function reminderNote(type, recipients, guestsById, rsvpDeadline) {
  const notes = [];
  if (type === 'relance' && rsvpDeadline && new Date(rsvpDeadline) < new Date()) {
    notes.push('La date limite RSVP est dépassée : le formulaire est fermé, les invités ne pourront plus répondre.');
  }
  const since = Date.now() - RECENT_REMINDER_DAYS * 86400000;
  const recent = recipients.filter(r => {
    const at = guestsById[r.token]?.lastReminder?.at;
    return at && new Date(at).getTime() > since;
  });
  if (recent.length) notes.push(`${recent.length} invité(s) ont déjà reçu une relance il y a moins de ${RECENT_REMINDER_DAYS} jours.`);
  return notes;
}

const SIDE_OPTIONS = [['marie', 'Marié'], ['mariee', 'Mariée'], ['deux', 'Les deux']];

const CHEVRON_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12" class="filter-dropdown-chevron"><path d="m6 9 6 6 6-6"/></svg>`;
const SORT_BOTH = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" width="10" height="10"><path d="M5 10l3 3 3-3" opacity=".4"/><path d="M5 6l3-3 3 3" opacity=".4"/></svg>`;
const SORT_UP   = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" width="10" height="10"><path d="M5 10l3 3 3-3" opacity=".25"/><path d="M5 6l3-3 3 3"/></svg>`;
const SORT_DOWN = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" width="10" height="10"><path d="M5 10l3 3 3-3"/><path d="M5 6l3-3 3 3" opacity=".25"/></svg>`;

function sortIcon(col) {
  if (sortCol !== col) return `<span class="sort-icon">${SORT_BOTH}</span>`;
  return `<span class="sort-icon sort-active">${sortDir === 'asc' ? SORT_UP : SORT_DOWN}</span>`;
}

const SORT_FNS = {
  name:     g => (g.name || '').toLowerCase(),
  side:     g => g.side || 'deux',
  status:   g => guestStatus(g),
  adults:   g => g.rsvp?.adults ?? -1,
  children: g => g.rsvp?.children ?? -1,
};

function sortGuests(list) {
  const fn = SORT_FNS[sortCol] || SORT_FNS.name;
  return [...list].sort((a, b) => {
    const va = fn(a), vb = fn(b);
    const cmp = typeof va === 'string' ? va.localeCompare(vb, 'fr', { sensitivity: 'base' }) : va - vb;
    return sortDir === 'asc' ? cmp : -cmp;
  });
}

function renderDropdown(id, label, options, selectedSet) {
  const hasActive = selectedSet.size > 0;
  const summary = hasActive
    ? (selectedSet.size === 1 ? (options.find(([v]) => selectedSet.has(v))?.[1] ?? '') : `${selectedSet.size} sélectionnés`)
    : 'Tous';
  return `
    <div class="filter-dropdown" data-dropdown="${id}">
      <button type="button" class="filter-dropdown-trigger${hasActive ? ' has-active' : ''}">
        ${label} · ${summary} ${CHEVRON_SVG}
      </button>
      <div class="filter-dropdown-panel" hidden>
        <label class="filter-dropdown-item">
          <input type="checkbox" class="filter-dropdown-check" data-dropdown="${id}" value="__all__"${selectedSet.size === 0 ? ' checked' : ''}> Tous
        </label>
        ${options.map(([val, lbl]) => `<label class="filter-dropdown-item">
          <input type="checkbox" class="filter-dropdown-check" data-dropdown="${id}" value="${val}"${selectedSet.has(val) ? ' checked' : ''}> ${escapeHtml(lbl)}
        </label>`).join('')}
      </div>
    </div>`;
}

function renderFilterBar(events, allGuests) {
  return `
    <div class="filter-bar">
      ${renderDropdown('events', 'Événement', events.map(e => [e.id, e.title_fr]), eventFilters)}
      ${renderDropdown('side', 'Côté', SIDE_OPTIONS, sideFilters)}
      ${renderDropdown('status', 'Statut', STATUS_OPTIONS, statusFilters)}
      <div class="filter-bar-actions">${renderEmailBulkButton('relance', allGuests)}${renderEmailBulkButton('rappel', allGuests)}</div>
    </div>`;
}

let menuCloseListenerAttached = false;
function ensureMenuCloseListener() {
  if (menuCloseListenerAttached) return;
  document.addEventListener('click', () => {
    document.querySelectorAll('.filter-dropdown.is-open').forEach(dd => {
      dd.querySelector('.filter-dropdown-panel').hidden = true;
      dd.classList.remove('is-open');
    });
  });
  menuCloseListenerAttached = true;
}

function renderActionsCell(g, editable) {
  const status = guestStatus(g);
  const mailIconSm = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="12" height="12" style="vertical-align:-1px;margin-right:5px"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m2 7 10 7 10-7"/></svg>';
  const emailActions = g.email && (status === 'pending' || status === 'confirmed')
    ? [{ action: 'send-email', label: `${mailIconSm}${status === 'pending' ? 'Relancer' : 'Rappel J'}` }]
    : [];
  const items = editable
    ? [
        ...emailActions,
        { action: 'edit-guest', label: 'Modifier' },
        { action: 'delete-guest', label: 'Supprimer', danger: true },
      ]
    : [
        { action: 'view-rsvp', label: 'Réponse' },
        ...emailActions,
      ];
  return `
    <div class="action-menu-wrap">
      <button type="button" class="btn-icon action-menu-btn" data-id="${escapeHtml(g.id)}" aria-label="Actions"><svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14" aria-hidden="true"><circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/></svg></button>
      <div class="action-menu" hidden>
        ${items.map(it => `<button type="button" class="action-menu-item ${it.danger ? 'action-menu-item-danger' : ''}" data-action="${it.action}" data-id="${escapeHtml(g.id)}">${it.label}</button>`).join('')}
      </div>
    </div>`;
}

function renderGuestRow(g, editable) {
  const side = g.side || 'deux';
  const rsvp = g.rsvp || {};
  const STATUS_LABELS = { confirmed: 'Confirmé', declined: 'Décliné', pending: 'En attente' };
  const STATUS_BADGE = { confirmed: 'badge-confirmed', declined: 'badge-declined', pending: 'badge-pending' };
  const status = rsvp.status || 'pending';
  const statusLabel = STATUS_LABELS[status] || STATUS_LABELS.pending;
  const statusClass = STATUS_BADGE[status] || STATUS_BADGE.pending;
  return `
    <tr class="guest-row" data-id="${escapeHtml(g.id)}">
      <td>${escapeHtml(g.name)}</td>
      <td><span class="badge ${SIDE_BADGE[side]}">${SIDE_LABELS[side]}</span></td>
      <td>${formatMax(g)}</td>
      <td><span class="badge ${statusClass}">${statusLabel}</span></td>
      <td>${rsvp.adults ?? ''}</td>
      <td>${rsvp.children ?? ''}</td>
      <td>
        <button class="btn-icon btn-copy-link" data-token="${escapeHtml(g.id)}" title="Copier le lien" aria-label="Copier le lien">${LINK_ICON}</button>
      </td>
      <td>${renderActionsCell(g, editable)}</td>
    </tr>`;
}

export function computeStats(guests) {
  const bySide = {
    marie: { confirmed: 0, pending: 0, declined: 0 },
    mariee: { confirmed: 0, pending: 0, declined: 0 },
    deux: { confirmed: 0, pending: 0, declined: 0 },
  };
  const totals = {
    confirmed: { adults: 0, children: 0 },
    pending:   { adults: 0, children: 0 },
    declined:  { adults: 0, children: 0 },
  };

  guests.forEach(g => {
    const status = g.rsvp?.status === 'confirmed' || g.rsvp?.status === 'declined' ? g.rsvp.status : 'pending';
    const side = bySide[g.side] ? g.side : 'deux';
    if (status === 'confirmed') {
      const a = g.rsvp.adults ?? 0;
      const c = g.rsvp.children ?? 0;
      totals.confirmed.adults += a;
      totals.confirmed.children += c;
      bySide[side].confirmed += a + c;
    } else if (status === 'declined') {
      const a = g.maxAdults ?? 1;
      const c = g.maxChildren ?? 0;
      totals.declined.adults += a;
      totals.declined.children += c;
      bySide[side].declined += a + c;
    } else {
      const a = g.maxAdults ?? 1;
      const c = g.maxChildren ?? 0;
      totals.pending.adults += a;
      totals.pending.children += c;
      bySide[side].pending += a + c;
    }
  });

  // +2 for the couple (mariés)
  totals.confirmed.adults += COUPLE;

  const adults = totals.confirmed.adults + totals.pending.adults + totals.declined.adults;
  const children = totals.confirmed.children + totals.pending.children + totals.declined.children;
  const total = adults + children;
  const confirmed = totals.confirmed.adults + totals.confirmed.children;
  const pending = totals.pending.adults + totals.pending.children;
  const declined = totals.declined.adults + totals.declined.children;

  return { total, confirmed, pending, declined, adults, children, totals, bySide };
}

export const COUPLE = 2;


function statSub(t, couple = 0) {
  const detail = couple ? ` (${t.adults - couple} + ${couple} mariés)` : '';
  return `<div class="stat-sub"><span>${t.adults} adulte${t.adults > 1 ? 's' : ''}${detail}</span><span>${t.children} enfant${t.children > 1 ? 's' : ''}</span></div>`;
}

export function renderStatsBar(stats) {
  return `
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-value">${stats.total}</div>
        <div class="stat-label">Invités</div>
        ${statSub({ adults: stats.adults, children: stats.children })}
      </div>
      <div class="stat-card stat-confirmed">
        <div class="stat-value">${stats.confirmed}</div>
        <div class="stat-label">Confirmés</div>
        ${statSub(stats.totals.confirmed, COUPLE)}
      </div>
      <div class="stat-card stat-pending">
        <div class="stat-value">${stats.pending}</div>
        <div class="stat-label">En attente</div>
        ${statSub(stats.totals.pending)}
      </div>
      <div class="stat-card stat-declined">
        <div class="stat-value">${stats.declined}</div>
        <div class="stat-label">Refusés</div>
        ${statSub(stats.totals.declined)}
      </div>
    </div>
    <div class="stats-side-grid">
      ${['marie', 'mariee', 'deux'].map(side => `
        <div class="stats-side-card">
          <h4>${SIDE_LABELS[side]}</h4>
          <div class="stats-side-row"><span>Confirmés</span><span>${stats.bySide[side].confirmed}</span></div>
          <div class="stats-side-row"><span>En attente</span><span>${stats.bySide[side].pending}</span></div>
          <div class="stats-side-row"><span>Refusés</span><span>${stats.bySide[side].declined}</span></div>
        </div>`).join('')}
    </div>`;
}

export async function renderGuestsTab() {
  const panel = document.getElementById('tab-guests');
  panel.innerHTML = '<p style="padding:20px;color:var(--muted)">Chargement…</p>';

  const editable = canWrite('guests');
  document.getElementById('section-action').innerHTML = editable
    ? '<button id="add-guest-btn" class="btn-primary">+ Ajouter un invité</button>'
    : '';

  let guests, events, childrenAllowed;
  try {
    [guests, events, childrenAllowed] = await Promise.all([loadGuests(), loadEvents(), loadChildrenAllowed()]);
  } catch (err) {
    panel.innerHTML = `<p style="padding:20px;color:var(--danger)">Erreur : ${escapeHtml(err.message)}</p>`;
    return;
  }
  const eventById = Object.fromEntries(events.map(e => [e.id, e]));
  const validEventIds = new Set(events.map(e => e.id));
  Array.from(eventFilters).forEach(id => { if (!validEventIds.has(id)) eventFilters.delete(id); });
  const filteredGuests = sortGuests(guests.filter(passesFilters));

  panel.innerHTML = `
    ${renderFilterBar(events, guests)}
    <p class="table-count">${filteredGuests.length} invité(s)${guests.length !== filteredGuests.length ? ` sur ${guests.length}` : ''}</p>
    <div class="table-scroll"><table class="admin-table">
      <thead>
        <tr>
          <th class="sortable" data-sort="name">Nom ${sortIcon('name')}</th>
          <th class="sortable" data-sort="side">Côté ${sortIcon('side')}</th>
          <th>Max</th>
          <th class="sortable" data-sort="status">RSVP ${sortIcon('status')}</th>
          <th class="sortable" data-sort="adults">Adultes ${sortIcon('adults')}</th>
          <th class="sortable" data-sort="children">Enfants ${sortIcon('children')}</th>
          <th>Lien</th><th></th>
        </tr>
      </thead>
      <tbody>
        ${filteredGuests.length
          ? filteredGuests.map(g => renderGuestRow(g, editable)).join('')
          : `<tr><td colspan="8" class="empty-cell"><strong>${guests.length > 0 ? 'Aucun invité ne correspond aux filtres.' : 'Aucun invité pour l\'instant.'}</strong>${guests.length > 0 ? '<br>Retirez un filtre pour revoir la liste.' : (editable ? '<br>Ajoutez le premier avec « + Ajouter un invité » : un lien d\'invitation personnel est créé pour lui.' : '')}</td></tr>`}
      </tbody>
      ${filteredGuests.length ? `<tfoot><tr>
        <td colspan="2">Total</td>
        <td>${filteredGuests.reduce((n, g) => n + (g.maxAdults ?? 1), 0)}A / ${filteredGuests.reduce((n, g) => n + (g.maxChildren ?? 0), 0)}E</td>
        <td></td>
        <td>${filteredGuests.reduce((n, g) => n + (g.rsvp?.adults ?? 0), 0)}</td>
        <td>${filteredGuests.reduce((n, g) => n + (g.rsvp?.children ?? 0), 0)}</td>
        <td colspan="2"></td>
      </tr></tfoot>` : ''}
    </table></div>`;

  panel.querySelectorAll('.filter-dropdown-trigger').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const dd = btn.closest('.filter-dropdown');
      const ddPanel = dd.querySelector('.filter-dropdown-panel');
      const wasOpen = !ddPanel.hidden;
      document.querySelectorAll('.filter-dropdown.is-open').forEach(d => {
        d.querySelector('.filter-dropdown-panel').hidden = true;
        d.classList.remove('is-open');
      });
      if (!wasOpen) { ddPanel.hidden = false; dd.classList.add('is-open'); }
    });
  });
  panel.querySelectorAll('.filter-dropdown-check').forEach(chk => {
    chk.addEventListener('change', () => {
      const ddId = chk.dataset.dropdown;
      const set = ddId === 'events' ? eventFilters : ddId === 'side' ? sideFilters : statusFilters;
      if (chk.value === '__all__') set.clear();
      else if (chk.checked) set.add(chk.value);
      else set.delete(chk.value);
      renderGuestsTab();
    });
  });
  panel.querySelectorAll('th.sortable').forEach(th => {
    th.addEventListener('click', () => {
      const col = th.dataset.sort;
      if (sortCol === col) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
      else { sortCol = col; sortDir = 'asc'; }
      renderGuestsTab();
    });
  });

  ensureMenuCloseListener();
  panel.querySelectorAll('.action-menu-item').forEach(btn => {
    btn.addEventListener('click', async () => {
      const action = btn.dataset.action;
      const guestId = btn.dataset.id;
      btn.closest('.action-menu').hidden = true;
      if (action === 'view-rsvp') {
        openGuestPanel(guestId, guests, events, childrenAllowed);
      } else if (action === 'edit-guest') {
        openGuestPanel(guestId, guests, events, childrenAllowed);
      } else if (action === 'delete-guest') {
        const g = guests.find(g => g.id === guestId);
        const ok = await confirmDialog({
          title: 'Supprimer cet invité ?',
          message: g ? `${g.name} sera retiré(e) de la liste. Vous aurez quelques secondes pour annuler.` : 'Cette action est définitive.',
          confirmLabel: 'Supprimer',
          danger: true,
        });
        if (!ok) return;
        const row = btn.closest('tr');
        if (row) row.style.display = 'none';
        showToast({
          message: g ? `${g.name} supprimé(e).` : 'Invité supprimé.',
          tone: 'default',
          onUndo: () => { if (row) row.style.display = ''; },
          commit: async () => {
            await deleteDoc(doc(db, 'guests', guestId));
            deleteDoc(doc(db, 'guestNotes', guestId)).catch(() => { /* no note, or no access */ });
            renderGuestsTab();
          },
        });
      } else if (action === 'send-email') {
        const g = guests.find(g => g.id === guestId);
        if (!g?.email) return;
        const status = guestStatus(g);
        if (status !== 'pending' && status !== 'confirmed') return;
        const type = status === 'pending' ? 'relance' : 'rappel';
        const recipient = {
          name: g.name,
          email: g.email,
          token: g.id,
          lang: g.lang || 'fr',
          events: Object.keys(g.rsvp?.confirmedEvents || {})
            .filter(id => g.rsvp.confirmedEvents[id])
            .map(id => eventById[id]?.title_fr || id),
        };
        try {
          await sendEmailWithConfirm(type, [recipient]);
        } catch { /* cancelled */ }
      }
    });
  });
  panel.querySelectorAll('[data-bulk-email]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const type = btn.dataset.bulkEmail;
      const recipients = reminderRecipients(type, guests).map(g => ({
        name: g.name,
        email: g.email,
        token: g.id,
        lang: g.lang || 'fr',
        events: Object.keys(g.rsvp?.confirmedEvents || {})
          .filter(id => g.rsvp.confirmedEvents[id])
          .map(id => eventById[id]?.title_fr || id),
      }));
      if (!recipients.length) return;
      let rsvpDeadline = null;
      try { rsvpDeadline = (await getDoc(doc(db, 'settings', 'general'))).data()?.rsvpDeadline ?? null; } catch { /* note only */ }
      const guestsById = Object.fromEntries(guests.map(g => [g.id, g]));
      try {
        const result = await sendEmailWithConfirm(type, recipients, { notes: reminderNote(type, recipients, guestsById, rsvpDeadline), rsvpDeadline });
        if (result?.sent) renderGuestsTab();
      } catch { /* cancelled */ }
    });
  });
  if (editable) {
    document.getElementById('add-guest-btn').addEventListener('click', () =>
      openGuestPanel(null, guests, events, childrenAllowed)
    );
  }
  panel.querySelectorAll('.btn-copy-link').forEach(btn => {
    btn.addEventListener('click', async () => {
      const url = `${location.origin}/?invite=${btn.dataset.token}`;
      await navigator.clipboard.writeText(url);
      const orig = btn.innerHTML;
      btn.innerHTML = CHECK_ICON;
      setTimeout(() => { btn.innerHTML = orig; }, 1500);
    });
  });
}

// Bloc « Réponse » du panneau invité : statut (auto), nom déclaré, compteurs adultes/enfants.
function rsvpHeadHtml(rsvp) {
  return `
      <label class="field">
        <span>Statut</span>
        <select id="rsvp-status">
          <option value="pending"   ${rsvp.status === 'pending'   || !rsvp.status ? 'selected' : ''}>En attente</option>
          <option value="confirmed" ${rsvp.status === 'confirmed' ? 'selected' : ''}>Confirmé</option>
          <option value="declined"  ${rsvp.status === 'declined'  ? 'selected' : ''}>Décliné</option>
        </select>
      </label>
      <label class="field">
        <span>Nom déclaré</span>
        <input id="rsvp-name" type="text" value="${escapeHtml(rsvp.name || '')}">
      </label>
      <label class="field">
        <span>Adultes confirmés</span>
        <input id="rsvp-adults" type="number" min="0" value="${rsvp.adults ?? 0}">
      </label>
      <label class="field">
        <span>Enfants confirmés</span>
        <input id="rsvp-children" type="number" min="0" value="${rsvp.children ?? 0}">
      </label>`;
}

function rsvpTailHtml(rsvp) {
  return `
      <label class="field">
        <span>Allergies / régime</span>
        <textarea id="rsvp-diet">${escapeHtml(rsvp.diet || '')}</textarea>
      </label>
      <label class="field">
        <span>Message</span>
        <textarea id="rsvp-message">${escapeHtml(rsvp.message || '')}</textarea>
      </label>
      <div class="field">
        <span>Répondu le</span>
        <div>${rsvp.respondedAt ? new Date(rsvp.respondedAt).toLocaleString('fr-FR') : '—'}</div>
      </div>`;
}

function renderExpectedGuestRow(p, idx, childrenAllowed, showConfirm = false) {
  return `
    <div class="expected-guest-row" data-idx="${idx}">
      <input type="text" class="eg-name" placeholder="Nom (optionnel)" value="${escapeHtml(p.name || '')}">
      <select class="eg-type" ${childrenAllowed ? '' : 'disabled'}>
        <option value="adult" ${p.type === 'adult' ? 'selected' : ''}>Adulte</option>
        <option value="child" ${p.type === 'child' ? 'selected' : ''}>Enfant</option>
      </select>
      ${showConfirm ? `<label class="eg-come" style="display:flex;gap:4px;align-items:center;font-size:12px;white-space:nowrap"><input type="checkbox" class="eg-confirm"${p.confirmed ? ' checked' : ''}> Vient</label>` : ''}
      <button type="button" class="btn-icon eg-remove" data-idx="${idx}" aria-label="Retirer">✕</button>
    </div>`;
}

function openGuestPanel(id, guests, events, childrenAllowed) {
  const guest = id ? guests.find(g => g.id === id) : null;
  const isNew = !guest;

  const rsvp = guest?.rsvp || {};
  const assignedSet = new Set(guest?.assignedEvents || []);
  const expectedGuests = isNew
    ? [{ name: '', type: 'adult' }]
    : expectedGuestsOf(guest).map(({ name, type }) => ({ name, type }));
  if (!isNew) {
    // Qui vient : on retrouve les personnes confirmées d'après les noms de la réponse, puis par ordre.
    const answered = [...(rsvp.extraAdultNames || []), ...(rsvp.childNames || []), rsvp.name || '', guest.name || ''].map(n => n.toLowerCase()).filter(Boolean);
    expectedGuests.forEach(p => { p.confirmed = false; });
    // Noms encore vides : repris de la réponse.
    for (const [type, list] of [['adult', rsvp.extraAdultNames || []], ['child', rsvp.childNames || []]]) {
      const taken = new Set(expectedGuests.filter(p => p.type === type && p.name).map(p => p.name.toLowerCase()));
      const free = list.filter(n => !taken.has(n.toLowerCase()));
      expectedGuests.filter(p => p.type === type && !p.name).forEach(p => { p.name = free.shift() || ''; });
    }
    for (const [type, count] of [['adult', rsvp.adults || 0], ['child', rsvp.children || 0]]) {
      const rows = expectedGuests.filter(p => p.type === type);
      let left = count;
      rows.forEach(p => { if (left > 0 && p.name && answered.includes(p.name.toLowerCase())) { p.confirmed = true; left--; } });
      rows.forEach(p => { if (left > 0 && !p.confirmed) { p.confirmed = true; left--; } });
    }
  }

  const overlay = document.createElement('div');
  overlay.className = 'panel-overlay';
  const panelEl = document.createElement('div');
  panelEl.className = 'panel';

  panelEl.innerHTML = `
    <div class="panel-header">
      <h3>${isNew ? 'Nouvel invité' : 'Modifier l\'invité'}</h3>
      <button class="btn-icon" id="panel-close" aria-label="Fermer">✕</button>
    </div>
    <div class="panel-body">
      <label class="field">
        <span>Nom</span>
        <input id="guest-name" value="${escapeHtml(guest?.name || '')}" required>
      </label>
      <label class="field">
        <span>Email</span>
        <input id="guest-email" type="email" value="${escapeHtml(guest?.email || rsvp.email || '')}" placeholder="email@exemple.com">
      </label>
      ${isNew ? '' : `<label class="field">
        <span>Téléphone</span>
        <input id="rsvp-phone" type="text" value="${escapeHtml(rsvp.phone || '')}">
      </label>`}
      <div class="field">
        <span>Langue email</span>
        <div class="btn-group" id="lang-group">
          <button type="button" class="btn-group-item ${(guest?.lang || 'fr') === 'fr' ? 'active' : ''}" data-lang="fr" aria-pressed="${(guest?.lang || 'fr') === 'fr'}">FR</button>
          <button type="button" class="btn-group-item ${(guest?.lang || 'fr') === 'zh' ? 'active' : ''}" data-lang="zh" aria-pressed="${(guest?.lang || 'fr') === 'zh'}">ZH</button>
        </div>
      </div>
      <div class="field">
        <span>Côté</span>
        <div class="btn-group" id="side-group">
          ${['marie','mariee','deux'].map(s => `
            <button type="button" class="btn-group-item ${(guest?.side || 'deux') === s ? 'active' : ''}" data-side="${s}" aria-pressed="${(guest?.side || 'deux') === s}">
              ${SIDE_LABELS[s]}
            </button>`).join('')}
        </div>
      </div>
      <div class="field">
        <span>Personnes attendues</span>
        <div class="expected-guest-list" id="expected-guest-list"></div>
        <button type="button" class="btn-secondary" id="eg-add">+ Ajouter une personne</button>
        <p class="expected-guest-summary" id="expected-guest-summary"></p>
      </div>
      ${isNew ? '' : rsvpHeadHtml(rsvp)}
      <div class="field">
        <span>Événements</span>
        <div class="event-cards" id="event-cards">
          ${events.map(e => `
            <div class="event-card ${assignedSet.has(e.id) ? 'selected' : ''}" data-event-id="${escapeHtml(e.id)}" role="checkbox" tabindex="0" aria-checked="${assignedSet.has(e.id)}">
              <div class="event-card-check">${assignedSet.has(e.id) ? '✓' : ''}</div>
              <div class="event-card-info">
                <div class="event-card-title">${escapeHtml(e.title_fr)}</div>
                <div class="event-card-meta">${escapeHtml(e.time_fr)}</div>
              </div>
              ${isNew ? '' : `<label class="event-card-confirm" style="display:${assignedSet.has(e.id) ? 'flex' : 'none'};gap:4px;align-items:center;font-size:12px"><input type="checkbox" class="event-cb" data-event-id="${escapeHtml(e.id)}"${rsvp.confirmedEvents?.[e.id] ? ' checked' : ''}> Confirmé</label>`}
            </div>`).join('')}
        </div>
      </div>
      <label class="field">
        <span>Relation avec nous</span>
        <input id="guest-relation" placeholder="Ex. amie de fac de Sophie, cousin de Ruiyuan" disabled>
      </label>
      <label class="field">
        <span>Notes de placement</span>
        <textarea id="guest-placement" placeholder="Ex. à côté de Léa, surtout pas près de Marc" disabled></textarea>
        <small style="color:var(--muted)">Privé : jamais visible par l’invité.</small>
      </label>
      ${isNew ? '' : rsvpTailHtml(rsvp)}
      <p id="panel-error" class="login-error" hidden></p>
      <div id="invite-result" hidden></div>
    </div>
    <div class="panel-footer">
      <button class="btn-primary" id="panel-save">${isNew ? 'Créer' : 'Enregistrer'}</button>
      <button class="btn-secondary" id="panel-cancel">Annuler</button>
    </div>`;

  function close() { teardown(); overlay.remove(); panelEl.remove(); renderGuestsTab(); }
  const teardown = mountPanel(overlay, panelEl, close);
  panelEl.querySelector('#panel-close').addEventListener('click', close);
  panelEl.querySelector('#panel-cancel').addEventListener('click', close);
  overlay.addEventListener('click', close);

  panelEl.querySelectorAll('#side-group .btn-group-item').forEach(btn => {
    btn.addEventListener('click', () => {
      panelEl.querySelectorAll('#side-group .btn-group-item').forEach(b => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); });
      btn.classList.add('active');
      btn.setAttribute('aria-pressed', 'true');
    });
  });

  panelEl.querySelectorAll('#lang-group .btn-group-item').forEach(btn => {
    btn.addEventListener('click', () => {
      panelEl.querySelectorAll('#lang-group .btn-group-item').forEach(b => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); });
      btn.classList.add('active');
      btn.setAttribute('aria-pressed', 'true');
    });
  });

  function refreshExpectedGuestList() {
    const listEl = panelEl.querySelector('#expected-guest-list');
    listEl.innerHTML = expectedGuests.map((p, i) => renderExpectedGuestRow(p, i, childrenAllowed, !isNew)).join('');
    listEl.querySelectorAll('.eg-name').forEach(input =>
      input.addEventListener('input', e => {
        expectedGuests[Number(e.target.closest('.expected-guest-row').dataset.idx)].name = e.target.value;
      })
    );
    listEl.querySelectorAll('.eg-type').forEach(select =>
      select.addEventListener('change', e => {
        expectedGuests[Number(e.target.closest('.expected-guest-row').dataset.idx)].type = e.target.value;
        refreshSummary();
      })
    );
    listEl.querySelectorAll('.eg-confirm').forEach(cb =>
      cb.addEventListener('change', e => {
        expectedGuests[Number(e.target.closest('.expected-guest-row').dataset.idx)].confirmed = e.target.checked;
        pushCountsFromPersons();
      })
    );
    listEl.querySelectorAll('.eg-remove').forEach(btn =>
      btn.addEventListener('click', () => {
        if (expectedGuests.length <= 1) return;
        expectedGuests.splice(Number(btn.dataset.idx), 1);
        refreshExpectedGuestList();
      })
    );
    refreshSummary();
  }
  function refreshSummary() {
    const { maxAdults, maxChildren } = computeMaxCounts(expectedGuests);
    panelEl.querySelector('#expected-guest-summary').textContent = `Max actuel : ${maxAdults} adulte(s) / ${maxChildren} enfant(s)`;
  }
  refreshExpectedGuestList();

  // Personnes confirmées <-> compteurs adultes/enfants <-> statut : tout reste cohérent.
  function updateStatus() {
    if (isNew) return;
    const sel = panelEl.querySelector('#rsvp-status');
    const any = Number(panelEl.querySelector('#rsvp-adults').value) > 0 || Number(panelEl.querySelector('#rsvp-children').value) > 0
      || Array.from(panelEl.querySelectorAll('.event-cb')).some(cb => cb.checked);
    if (any) sel.value = 'confirmed';
    else if (sel.value === 'confirmed') sel.value = 'pending';
  }
  function pushCountsFromPersons() {
    if (isNew) return;
    panelEl.querySelector('#rsvp-adults').value = expectedGuests.filter(p => p.type === 'adult' && p.confirmed).length;
    panelEl.querySelector('#rsvp-children').value = expectedGuests.filter(p => p.type === 'child' && p.confirmed).length;
    updateStatus();
  }
  if (!isNew) {
    for (const [type, inputId] of [['adult', '#rsvp-adults'], ['child', '#rsvp-children']]) {
      panelEl.querySelector(inputId).addEventListener('input', e => {
        let left = Number(e.target.value) || 0;
        expectedGuests.filter(p => p.type === type).forEach(p => { p.confirmed = left > 0; left--; });
        refreshExpectedGuestList();
        updateStatus();
      });
    }
  }

  panelEl.querySelector('#eg-add').addEventListener('click', () => {
    expectedGuests.push({ name: '', type: 'adult' });
    refreshExpectedGuestList();
  });

  panelEl.querySelectorAll('.event-card').forEach(card => {
    const confirmLabel = card.querySelector('.event-card-confirm');
    const toggle = () => {
      card.classList.toggle('selected');
      const on = card.classList.contains('selected');
      card.setAttribute('aria-checked', String(on));
      card.querySelector('.event-card-check').textContent = on ? '✓' : '';
      if (confirmLabel) {
        confirmLabel.style.display = on ? 'flex' : 'none';
        if (!on) { confirmLabel.querySelector('input').checked = false; updateStatus(); }
      }
    };
    card.addEventListener('click', toggle);
    card.addEventListener('keydown', e => {
      if (e.target === card && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); toggle(); }
    });
    if (confirmLabel) {
      confirmLabel.addEventListener('click', e => e.stopPropagation());
      confirmLabel.querySelector('input').addEventListener('change', updateStatus);
    }
  });

  // Internal notes live in guestNotes/{guestId}, NOT on the guest doc: guest docs are readable by anyone holding the invite token.
  const relationEl = panelEl.querySelector('#guest-relation');
  const placementEl = panelEl.querySelector('#guest-placement');
  const enableNotes = () => { relationEl.disabled = false; placementEl.disabled = false; };
  if (isNew) enableNotes();
  else {
    getDoc(doc(db, 'guestNotes', id))
      .then(snap => { relationEl.value = snap.data()?.relation || ''; placementEl.value = snap.data()?.placementNotes || ''; enableNotes(); })
      .catch(() => { relationEl.placeholder = 'Notes indisponibles (accès ou règles Firestore)'; });
  }
  const saveNotes = (guestId, name) => (relationEl.disabled ? null : setDoc(doc(db, 'guestNotes', guestId), {
    name, relation: relationEl.value.trim(), placementNotes: placementEl.value.trim(),
  }));

  panelEl.querySelector('#panel-save').addEventListener('click', async () => {
    const saveBtn = panelEl.querySelector('#panel-save');
    saveBtn.disabled = true;
    saveBtn.textContent = isNew ? 'Création…' : 'Enregistrement…';

    const name = panelEl.querySelector('#guest-name').value.trim();
    if (!name) { saveBtn.disabled = false; saveBtn.textContent = isNew ? 'Créer' : 'Enregistrer'; return; }
    const email = panelEl.querySelector('#guest-email').value.trim();

    const side = panelEl.querySelector('#side-group .btn-group-item.active')?.dataset.side || 'deux';
    const lang = panelEl.querySelector('#lang-group .btn-group-item.active')?.dataset.lang || 'fr';
    const assignedEvents = Array.from(
      panelEl.querySelectorAll('.event-card.selected')
    ).map(c => c.dataset.eventId);
    const expectedToSave = expectedGuests.map(({ name, type }) => ({ name, type }));
    const { maxAdults, maxChildren } = computeMaxCounts(expectedToSave);
    if (maxAdults < 1) { saveBtn.disabled = false; saveBtn.textContent = isNew ? 'Créer' : 'Enregistrer'; return; }

    if (id) {
      try {
        const confirmedEvents = {};
        panelEl.querySelectorAll('.event-cb').forEach(cb => {
          confirmedEvents[cb.dataset.eventId] = cb.checked && assignedEvents.includes(cb.dataset.eventId);
        });
        const confAdults = expectedGuests.filter(p => p.type === 'adult' && p.confirmed);
        const mainIdx = confAdults.findIndex(p => p.name && p.name.toLowerCase() === name.toLowerCase());
        const extraAdultNames = confAdults.filter((p, i) => i !== (mainIdx >= 0 ? mainIdx : 0)).map(p => p.name).filter(Boolean);
        const childNames = expectedGuests.filter(p => p.type === 'child' && p.confirmed).map(p => p.name).filter(Boolean);
        await updateDoc(doc(db, 'guests', id), {
          name, email, side, lang, assignedEvents, expectedGuests: expectedToSave, maxAdults, maxChildren,
          rsvp: {
            ...rsvp,
            status: panelEl.querySelector('#rsvp-status').value,
            name: panelEl.querySelector('#rsvp-name').value.trim(),
            email,
            phone: panelEl.querySelector('#rsvp-phone').value.trim(),
            adults: parseInt(panelEl.querySelector('#rsvp-adults').value, 10) || 0,
            children: parseInt(panelEl.querySelector('#rsvp-children').value, 10) || 0,
            extraAdultNames,
            childNames,
            confirmedEvents,
            diet: panelEl.querySelector('#rsvp-diet').value.trim(),
            message: panelEl.querySelector('#rsvp-message').value.trim(),
          },
        });
        await saveNotes(id, name);
      } catch (e) {
        const errEl = panelEl.querySelector('#panel-error');
        errEl.textContent = e.message || 'Erreur lors de l\'enregistrement.';
        errEl.hidden = false;
        saveBtn.disabled = false;
        saveBtn.textContent = 'Enregistrer';
        return;
      }
      close();
    } else {
      const token = generateToken();
      await setDoc(doc(db, 'guests', token), {
        name, email, side, lang, assignedEvents, expectedGuests: expectedToSave, maxAdults, maxChildren,
        createdAt: new Date().toISOString(),
        rsvp: { status: 'pending', name: '', email: '', phone: '', adults: 0, children: 0, extraAdultNames: [], childNames: [], diet: '', message: '', confirmedEvents: {}, respondedAt: null },
      });
      await saveNotes(token, name)?.catch(err => console.error('guestNotes save failed', err));
      const inviteUrl = `${location.origin}/?invite=${token}`;
      const resultEl = panelEl.querySelector('#invite-result');
      resultEl.hidden = false;
      resultEl.innerHTML = `
        <div class="guest-invite-result">
          <span style="flex:1">${escapeHtml(inviteUrl)}</span>
          <button class="btn-secondary" id="copy-new-link">Copier</button>
        </div>`;
      resultEl.querySelector('#copy-new-link').addEventListener('click', async () => {
        await navigator.clipboard.writeText(inviteUrl);
        resultEl.querySelector('#copy-new-link').textContent = 'Copié !';
      });
      saveBtn.textContent = 'Créé ✓';
      panelEl.querySelector('#panel-cancel').textContent = 'Fermer';
    }
  });
}
