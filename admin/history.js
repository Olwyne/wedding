import { db } from '../firebase-init.js';
import { collection, getDocs, query, orderBy, limit } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';

const COLLECTION_LABELS = {
  blocks: 'Blocs', vendors: 'Prestations', guests: 'Invités', tables: 'Tables', events: 'Événements',
  runOfShow: 'Déroulé jour-J', timelineLanes: 'Voies du déroulé', tasks: 'Tâches', admins: 'Utilisateurs',
  roles: 'Rôles', settings: 'Paramètres',
};
const ACTION_LABELS = { create: 'Création', update: 'Modification', delete: 'Suppression' };
const ACTION_BADGE = { create: 'badge-confirmed', update: 'badge-booked', delete: 'badge-declined' };

let filterCollection = '';
let filterWho = '';

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const fmtDate = (iso) => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });

function detail(entry) {
  if (entry.action === 'delete') return '—';
  const pairs = Object.entries(entry.changes || {});
  if (!pairs.length) return '—';
  return pairs.map(([k, v]) => `<span class="pill">${escapeHtml(k)}${v === '[…]' ? '' : ` : ${escapeHtml(v)}`}</span>`).join(' ');
}

export async function renderHistoryTab() {
  const panel = document.getElementById('tab-history');
  document.getElementById('section-action').innerHTML = '';
  panel.innerHTML = '<p style="padding:20px;color:var(--muted)">Chargement…</p>';

  let entries;
  try {
    const snap = await getDocs(query(collection(db, 'auditLog'), orderBy('at', 'desc'), limit(500)));
    entries = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch (err) {
    panel.innerHTML = `<p style="padding:20px;color:var(--danger)">Erreur : ${escapeHtml(err.message)}</p>`;
    return;
  }

  const collections = [...new Set(entries.map(e => e.collection))].sort();
  const people = [...new Set(entries.map(e => e.who || e.email))].sort();
  const shown = entries.filter(e => (!filterCollection || e.collection === filterCollection) && (!filterWho || (e.who || e.email) === filterWho));
  const opt = (value, label, current) => `<option value="${escapeHtml(value)}" ${value === current ? 'selected' : ''}>${escapeHtml(label)}</option>`;

  panel.innerHTML = `
    <div class="filter-bar">
      <select id="hist-collection" class="field-select">${opt('', 'Toutes les sections', filterCollection)}${collections.map(c => opt(c, COLLECTION_LABELS[c] || c, filterCollection)).join('')}</select>
      <select id="hist-who" class="field-select">${opt('', 'Tout le monde', filterWho)}${people.map(w => opt(w, w, filterWho)).join('')}</select>
    </div>
    <p class="table-count">${shown.length} entrée(s) · 500 dernières actions</p>
    <div class="table-scroll"><table class="admin-table">
      <thead><tr><th>Date</th><th>Qui</th><th>Action</th><th>Section</th><th>Élément</th><th>Détail</th></tr></thead>
      <tbody>
        ${shown.length ? shown.map(e => `
          <tr>
            <td>${fmtDate(e.at)}</td>
            <td>${escapeHtml(e.who || e.email)}</td>
            <td><span class="badge ${ACTION_BADGE[e.action] || ''}">${ACTION_LABELS[e.action] || escapeHtml(e.action)}</span></td>
            <td>${escapeHtml(COLLECTION_LABELS[e.collection] || e.collection)}</td>
            <td>${escapeHtml(e.label)}</td>
            <td><div class="pills">${detail(e)}</div></td>
          </tr>`).join('')
          : '<tr><td colspan="6" class="empty-cell"><strong>Aucune action enregistrée.</strong><br>Les créations, modifications et suppressions faites ici apparaîtront dans cette liste.</td></tr>'}
      </tbody>
    </table></div>`;

  panel.querySelector('#hist-collection').addEventListener('change', e => { filterCollection = e.target.value; renderHistoryTab(); });
  panel.querySelector('#hist-who').addEventListener('change', e => { filterWho = e.target.value; renderHistoryTab(); });
}
