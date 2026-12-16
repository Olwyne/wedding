import { showToast } from './ui-toast.js?v=1';
import { db } from '../firebase-init.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import { setDoc, updateDoc } from './audit.js?v=2';
import { confirmDialog } from './ui-confirm.js?v=1';
import { actionMenu } from './ui-menu.js?v=2';
import { mountPanel } from './ui-panel.js';
import { loadVendors, paidAmount, coveredAmount, loadCategories } from './vendors.js?v=19';
import { canWrite } from './permissions.js?v=2';

const budgetDocRef = doc(db, 'settings', 'budget');

const PENCIL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';

const ENGAGED_STATUSES = ['contacted', 'booked', 'paid'];

function escapeHtml(str) {
  if (typeof str !== 'string') return '';
  // Guillemets aussi : le texte est utilisé dans des attributs (value="…", data-cat="…").
  return str.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmtMoney(n) {
  return `${(Number(n) || 0).toFixed(2)} €`;
}

async function loadBudgetDoc() {
  try {
    const snap = await getDoc(budgetDocRef);
    const data = snap.exists() ? snap.data() : {};
    return { target: Number(data.target) || 0, categoryTargets: data.categoryTargets || {}, hidden: data.hiddenCategories || [] };
  } catch (err) {
    console.error('loadBudgetDoc failed', err);
    return { target: 0, categoryTargets: {}, hidden: [] };
  }
}

async function saveTarget(target) {
  await setDoc(budgetDocRef, { target }, { merge: true });
}

async function saveHidden(hidden) {
  await setDoc(budgetDocRef, { hiddenCategories: hidden }, { merge: true });
}

async function saveCategoryTarget(category, categoryTargets, value) {
  const next = { ...categoryTargets, [category]: value };
  await setDoc(budgetDocRef, { categoryTargets: next }, { merge: true });
}

function computeCategoryStats(vendors, categoryTargets, categoryList) {
  const byCategory = {};
  categoryList.forEach(cat => {
    byCategory[cat] = { category: cat, engaged: 0, paid: 0 };
  });
  vendors.forEach(v => {
    const cat = v.category || 'Autre';
    if (!byCategory[cat]) byCategory[cat] = { category: cat, engaged: 0, paid: 0 };
    if (!ENGAGED_STATUSES.includes(v.status || 'contacted')) return;
    byCategory[cat].engaged += (Number(v.total) || 0) - coveredAmount(v);
    byCategory[cat].paid += paidAmount(v);
  });
  Object.keys(categoryTargets).forEach(cat => {
    if (!byCategory[cat]) byCategory[cat] = { category: cat, engaged: 0, paid: 0 };
  });
  return Object.values(byCategory)
    .map(c => ({ ...c, target: Number(categoryTargets[c.category]) || 0 }))
    .sort((a, b) => a.category.localeCompare(b.category));
}

// `key` identifies this target in the editingKeys set ('global', or `category:<name>`).
// `dataKeyAttr` is the data-key="..." attribute repeated on the input/save button so
// their click/read handlers can be wired generically instead of per-target IDs.
function renderTargetCell(key, value, editable, editingKeys, pencil = true) {
  if (!editable) return fmtMoney(value);

  const isEditing = editingKeys.has(key);
  if (!isEditing && !pencil) return `<strong>${value ? fmtMoney(value) : '—'}</strong>`;
  if (!isEditing) {
    return `
      <div class="budget-target-view">
        <strong>${value ? fmtMoney(value) : '—'}</strong>
        <button type="button" class="btn-icon target-edit-btn" data-key="${escapeHtml(key)}" aria-label="Modifier l'objectif">${PENCIL_ICON}</button>
      </div>`;
  }
  return `
    <div class="budget-target-input">
      <input class="target-input" type="number" min="0" step="0.01" data-key="${escapeHtml(key)}" value="${value || ''}">
      <button class="btn-secondary target-save-btn" data-key="${escapeHtml(key)}"${value ? '' : ' hidden'}>Enregistrer</button>
    </div>`;
}

let catSort = { col: 'category', dir: 'asc' };
let catFilter = { q: '', mode: 'all' };
const CAT_SORT = {
  category: c => c.category.toLowerCase(),
  target: c => c.target,
  engaged: c => c.engaged,
  paid: c => c.paid,
  remaining: c => c.engaged - c.paid,
};
const CAT_FILTERS = [
  ['all', 'Toutes'],
  ['engaged', 'Avec dépenses'],
  ['notarget', 'Sans objectif'],
  ['over', 'Objectif dépassé'],
];
const sortIcon = col => `<span class="sort-icon${catSort.col === col ? ' sort-active' : ''}" aria-hidden="true">${catSort.col === col ? (catSort.dir === 'asc' ? '↑' : '↓') : '↕'}</span>`;

function filterAndSortCategories(list) {
  const q = catFilter.q.trim().toLowerCase();
  const keep = {
    all: () => true,
    engaged: c => c.engaged > 0,
    notarget: c => !c.target,
    over: c => c.target > 0 && c.engaged > c.target,
  }[catFilter.mode];
  const fn = CAT_SORT[catSort.col];
  return list.filter(c => keep(c) && c.category.toLowerCase().includes(q)).sort((a, b) => {
    const va = fn(a), vb = fn(b);
    const cmp = typeof va === 'string' ? va.localeCompare(vb, 'fr', { sensitivity: 'base' }) : va - vb;
    return catSort.dir === 'asc' ? cmp : -cmp;
  });
}

function renderCategoryTable(categoryStats, editable, editingKeys) {
  if (!categoryStats.length) return '<p class="table-count">Aucune catégorie ne correspond.</p>';
  return `
    <div class="table-scroll"><table class="admin-table">
      <thead>
        <tr>${[['category', 'Catégorie'], ['target', 'Cible'], ['engaged', 'Engagé'], ['paid', 'Versé'], ['remaining', 'Reste']].map(([k, l]) => `<th class="sortable" data-sort="${k}">${l} ${sortIcon(k)}</th>`).join('')}${editable ? '<th></th>' : ''}</tr>
      </thead>
      <tbody>
        ${categoryStats.map(c => `
          <tr>
            <td>${escapeHtml(c.category)}</td>
            <td>${renderTargetCell(`category:${c.category}`, c.target, editable, editingKeys, false)}</td>
            <td>${fmtMoney(c.engaged)}</td>
            <td>${fmtMoney(c.paid)}</td>
            <td>${fmtMoney(c.engaged - c.paid)}</td>
            ${editable ? `<td>${actionMenu([
              { cls: 'edit-cat-btn', label: 'Modifier', attrs: `data-cat="${escapeHtml(c.category)}"` },
              { cls: 'hide-cat-btn', label: 'Masquer', attrs: `data-cat="${escapeHtml(c.category)}"` },
              ...(c.category === 'Autre' ? [] : [{ cls: 'delete-cat-btn', label: 'Supprimer', danger: true, attrs: `data-cat="${escapeHtml(c.category)}"` }]),
            ])}</td>` : ''}
          </tr>`).join('')}
      </tbody>
    </table></div>`;
}

export async function renderBudgetTab() {
  const panel = document.getElementById('tab-budget');
  document.getElementById('section-action').innerHTML = '';
  panel.innerHTML = '<p style="padding:20px;color:var(--muted)">Chargement…</p>';

  const editable = canWrite('budget');
  const editingKeys = new Set();

  let vendors, budgetDoc, categoryList;
  try {
    [vendors, budgetDoc, categoryList] = await Promise.all([loadVendors(), loadBudgetDoc(), loadCategories()]);
  } catch (err) {
    panel.innerHTML = `<p style="padding:20px;color:var(--danger)">Erreur : ${escapeHtml(err.message)}</p>`;
    return;
  }
  let { target, categoryTargets, hidden } = budgetDoc;

  // La part prise en charge par un tiers est retirée de l'engagé / estimé et affichée à part.
  const offered = vendors.filter(v => coveredAmount(v) > 0 && ENGAGED_STATUSES.includes(v.status || 'contacted'));
  const totalOffered = offered.reduce((sum, v) => sum + coveredAmount(v), 0);
  const offeredTitle = offered.map(v => `${v.name} : ${fmtMoney(coveredAmount(v))} (${v.coveredBy})`).join(', ');
  const totalEngaged = vendors
    .filter(v => ENGAGED_STATUSES.includes(v.status || 'contacted'))
    .reduce((sum, v) => sum + (Number(v.total) || 0) - coveredAmount(v), 0);
  const totalPreferred = vendors
    .filter(v => v.status === 'candidat' && v.preferred)
    .reduce((sum, v) => sum + (Number(v.total) || 0) - coveredAmount(v), 0);
  const totalEstimated = totalEngaged + totalPreferred;
  const totalPaid = vendors
    .filter(v => ENGAGED_STATUSES.includes(v.status || 'contacted'))
    .reduce((sum, v) => sum + paidAmount(v), 0);

  async function persistTarget(key, value) {
    if (key === 'global') {
      await saveTarget(value);
      target = value;
    } else {
      const category = key.slice('category:'.length);
      await saveCategoryTarget(category, categoryTargets, value);
      categoryTargets = { ...categoryTargets, [category]: value };
    }
  }

  function renderView() {
    const bar = (label, amount) => {
      const raw = target > 0 ? Math.round((amount / target) * 100) : 0;
      return `
        <div class="budget-bar">
          <div class="budget-bar-head"><span>${label}</span><strong class="${raw > 100 ? 'budget-over-text' : ''}">${target > 0 ? `${raw} %` : '—'}</strong></div>
          <div class="progress-bar"><div class="progress-bar-fill${raw > 100 ? ' over' : ''}" style="width:${Math.min(100, raw)}%"></div></div>
        </div>`;
    };
    const allStats = computeCategoryStats(vendors, categoryTargets, categoryList);
    const categoryStats = filterAndSortCategories(allStats.filter(c => !hidden.includes(c.category)));
    const totalCategoryTargets = allStats.reduce((sum, c) => sum + c.target, 0);
    const categoryTargetsOverBudget = target > 0 && totalCategoryTargets > target;

    panel.innerHTML = `
      <div class="budget-summary-grid">
      <div class="budget-summary">
        <div class="budget-summary-row">
          <span>Budget cible</span>
          ${renderTargetCell('global', target, editable, editingKeys)}
        </div>
        <div class="budget-summary-row">
          <span>Somme des cibles par catégorie</span>
          <strong class="${categoryTargetsOverBudget ? 'budget-over-text' : ''}">${fmtMoney(totalCategoryTargets)}</strong>
        </div>
        <div class="budget-summary-row"><span>Total engagé</span><strong>${fmtMoney(totalEngaged)}</strong></div>
        <div class="budget-summary-row"><span>Total estimé</span><strong>${fmtMoney(totalEstimated)}</strong></div>
        <div class="budget-summary-row"><span>Total versé</span><strong>${fmtMoney(totalPaid)}</strong></div>
        <div class="budget-summary-row"${offeredTitle ? ` title="${escapeHtml(offeredTitle)}"` : ''}><span>Offert par un tiers</span><strong>${fmtMoney(totalOffered)}</strong></div>
      </div>
      <div class="budget-summary">
        <h4 class="budget-card-title">Avancement</h4>
        ${bar('Estimé sur le budget global', totalEstimated)}
        ${bar('Versé sur le budget global', totalPaid)}
        ${categoryTargetsOverBudget ? '<p class="budget-over-text budget-over-note">La somme des cibles par catégorie dépasse le budget cible global.</p>' : ''}
      </div>
      </div>
      <h3 class="dashboard-subtitle">Par catégorie</h3>
      <div class="filter-bar">
        <input type="search" class="filter-search cat-search" placeholder="Rechercher une catégorie" value="${escapeHtml(catFilter.q)}" aria-label="Rechercher une catégorie">
        <div class="filter-pills" role="group" aria-label="Filtrer les catégories">
          ${CAT_FILTERS.map(([v, l]) => `<button type="button" class="filter-pill cat-filter-pill${catFilter.mode === v ? ' filter-pill-active' : ''}" data-mode="${v}" aria-pressed="${catFilter.mode === v}">${l}</button>`).join('')}
        </div>
        ${editable ? '<div class="filter-bar-end"><button type="button" class="btn-primary add-cat-btn">+ Nouvelle catégorie</button></div>' : ''}
      </div>
      ${renderCategoryTable(categoryStats, editable, editingKeys)}
      ${editable && hidden.length ? `<p class="table-count" style="margin-top:10px">${hidden.length} ligne(s) masquée(s) · <button type="button" class="btn-secondary show-hidden-btn">Tout afficher</button></p>` : ''}`;

    panel.querySelectorAll('th.sortable').forEach(th => {
      th.addEventListener('click', () => {
        catSort = { col: th.dataset.sort, dir: catSort.col === th.dataset.sort && catSort.dir === 'asc' ? 'desc' : 'asc' };
        renderView();
      });
    });
    panel.querySelector('.cat-search').addEventListener('input', (e) => {
      catFilter.q = e.target.value;
      renderView();
      const input = panel.querySelector('.cat-search'); // le rendu recrée le champ : on rend le focus
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    });
    panel.querySelectorAll('.cat-filter-pill').forEach(btn => {
      btn.addEventListener('click', () => { catFilter.mode = btn.dataset.mode; renderView(); });
    });

    if (!editable) return;

    async function setHidden(next) {
      try { await saveHidden(next); hidden = next; renderView(); }
      catch (err) { showToast({ message: `Erreur : ${err.message}`, tone: 'error' }); }
    }
    panel.querySelectorAll('.hide-cat-btn').forEach(btn => {
      btn.addEventListener('click', () => setHidden([...hidden, btn.dataset.cat]));
    });
    // Création (cat = null) ou modification (nom + objectif) d'une catégorie, dans le même panneau.
    function openCategoryPanel(cat) {
      const isNew = cat === null;
      const overlay = document.createElement('div');
      overlay.className = 'panel-overlay';
      const panelEl = document.createElement('div');
      panelEl.className = 'panel';
      panelEl.innerHTML = `
        <div class="panel-header">
          <h3>${isNew ? 'Nouvelle catégorie' : 'Modifier la catégorie'}</h3>
          <button type="button" class="btn-icon" id="panel-close" aria-label="Fermer">✕</button>
        </div>
        <form id="cat-form">
          <div class="panel-body">
            <label class="field"><span>Nom</span><input id="cat-name" maxlength="60" required value="${isNew ? '' : escapeHtml(cat)}"${cat === 'Autre' ? ' readonly' : ''}></label>
            <label class="field"><span>Objectif (€)</span><input id="cat-target" type="number" min="0" step="0.01" placeholder="Optionnel" value="${isNew ? '' : (Number(categoryTargets[cat]) || '')}"></label>
          </div>
          <p id="cat-error" class="login-error" hidden></p>
          <div class="panel-footer">
            <button type="submit" class="btn-primary">${isNew ? 'Créer' : 'Enregistrer'}</button>
            <button type="button" class="btn-secondary" id="panel-cancel">Annuler</button>
          </div>
        </form>`;
      const close = () => { teardown(); overlay.remove(); panelEl.remove(); };
      const teardown = mountPanel(overlay, panelEl, close);
      panelEl.querySelector('#panel-close').addEventListener('click', close);
      panelEl.querySelector('#panel-cancel').addEventListener('click', close);
      overlay.addEventListener('click', close);
      panelEl.querySelector('#cat-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const errorEl = panelEl.querySelector('#cat-error');
        const fail = (msg) => { errorEl.textContent = msg; errorEl.hidden = false; };
        const name = panelEl.querySelector('#cat-name').value.trim();
        const value = Number(panelEl.querySelector('#cat-target').value) || 0;
        if (!name) return;
        if (allStats.some(c => c.category !== cat && c.category.toLowerCase() === name.toLowerCase())) {
          return fail(`La catégorie « ${name} » existe déjà.`);
        }
        const rename = c => (c === cat ? name : c);
        const next = isNew
          ? { categories: [...categoryList, name], ...(value ? { categoryTargets: { ...categoryTargets, [name]: value } } : {}) }
          : {
              categories: categoryList.map(rename),
              categoryTargets: { ...Object.fromEntries(Object.entries(categoryTargets).map(([k, val]) => [rename(k), val])), [name]: value },
              hiddenCategories: hidden.map(rename),
            };
        try {
          await updateDoc(budgetDocRef, next);
          if (!isNew && name !== cat) {
            await Promise.all(vendors.filter(v => v.category === cat).map(v => updateDoc(doc(db, 'vendors', v.id), { category: name })));
          }
        } catch (err) { return fail(`Erreur : ${err.message}`); }
        if (!isNew && name !== cat) vendors.forEach(v => { if (v.category === cat) v.category = name; });
        categoryList = next.categories;
        if (next.categoryTargets) categoryTargets = next.categoryTargets;
        if (next.hiddenCategories) hidden = next.hiddenCategories;
        close();
        renderView();
      });
    }
    panel.querySelector('.add-cat-btn').addEventListener('click', () => openCategoryPanel(null));
    panel.querySelectorAll('.edit-cat-btn').forEach(btn => {
      btn.addEventListener('click', () => openCategoryPanel(btn.dataset.cat));
    });
    panel.querySelectorAll('.delete-cat-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const cat = btn.dataset.cat;
        if (vendors.some(v => (v.category || 'Autre') === cat)) {
          showToast({ message: `Des prestations utilisent « ${cat} » : changez leur catégorie avant de la supprimer.`, tone: 'error' });
          return;
        }
        if (!(await confirmDialog({ title: `Supprimer « ${cat} » ?`, message: 'La catégorie et son objectif seront supprimés définitivement.', confirmLabel: 'Supprimer', danger: true }))) return;
        const { [cat]: _removed, ...nextTargets } = categoryTargets;
        const next = { categories: categoryList.filter(c => c !== cat), categoryTargets: nextTargets, hiddenCategories: hidden.filter(c => c !== cat) };
        try {
          await updateDoc(budgetDocRef, next); // updateDoc remplace les maps en entier (setDoc+merge garderait la clé)
          categoryList = next.categories; categoryTargets = nextTargets; hidden = next.hiddenCategories;
          renderView();
        } catch (err) { showToast({ message: `Erreur : ${err.message}`, tone: 'error' }); }
      });
    });
    panel.querySelector('.show-hidden-btn')?.addEventListener('click', () => setHidden([]));

    panel.querySelectorAll('.target-edit-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        editingKeys.add(btn.dataset.key);
        renderView();
      });
    });

    panel.querySelectorAll('.target-input').forEach(input => {
      input.addEventListener('input', () => {
        const btn = panel.querySelector(`.target-save-btn[data-key="${CSS.escape(input.dataset.key)}"]`);
        btn.hidden = !input.value;
      });
    });

    panel.querySelectorAll('.target-save-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const key = btn.dataset.key;
        const input = panel.querySelector(`.target-input[data-key="${CSS.escape(key)}"]`);
        const value = Number(input.value) || 0;
        try {
          await persistTarget(key, value);
          editingKeys.delete(key);
          renderView();
        } catch (err) {
          showToast({ message: `Erreur : ${err.message}`, tone: 'error' });
        }
      });
    });
  }

  renderView();
}
