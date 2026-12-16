import { showToast } from './ui-toast.js?v=1';
import { db } from '../firebase-init.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import { setDoc, updateDoc } from './audit.js?v=2';
import { confirmDialog } from './ui-confirm.js?v=1';
import { loadVendors, paidAmount, coveredAmount, loadCategories } from './vendors.js?v=17';
import { canWrite } from './permissions.js?v=2';

const budgetDocRef = doc(db, 'settings', 'budget');

const PENCIL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';

const ENGAGED_STATUSES = ['contacted', 'booked', 'paid'];

function escapeHtml(str) {
  if (typeof str !== 'string') return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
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
function renderTargetCell(key, value, editable, editingKeys) {
  if (!editable) return fmtMoney(value);

  const isEditing = editingKeys.has(key);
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

const TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><path d="m1 1 22 22"/></svg>';

function renderCategoryTable(categoryStats, editable, editingKeys) {
  if (!categoryStats.length) return '';
  return `
    <div class="table-scroll"><table class="admin-table">
      <thead>
        <tr><th>Catégorie</th><th>Cible</th><th>Engagé</th><th>Versé</th><th>Reste</th>${editable ? '<th></th>' : ''}</tr>
      </thead>
      <tbody>
        ${categoryStats.map(c => `
          <tr>
            <td>${escapeHtml(c.category)}</td>
            <td>${renderTargetCell(`category:${c.category}`, c.target, editable, editingKeys)}</td>
            <td>${fmtMoney(c.engaged)}</td>
            <td>${fmtMoney(c.paid)}</td>
            <td>${fmtMoney(c.engaged - c.paid)}</td>
            ${editable ? `<td><button type="button" class="btn-icon hide-cat-btn" data-cat="${escapeHtml(c.category)}" title="Masquer cette ligne" aria-label="Masquer">${EYE_OFF}</button>${c.category === 'Autre' ? '' : `<button type="button" class="btn-icon delete-cat-btn" data-cat="${escapeHtml(c.category)}" title="Supprimer cette catégorie" aria-label="Supprimer">${TRASH}</button>`}</td>` : ''}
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
    const categoryStats = allStats.filter(c => !hidden.includes(c.category));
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
      ${renderCategoryTable(categoryStats, editable, editingKeys)}
      ${editable ? '<form class="add-cat-form" style="display:flex;gap:8px;margin-top:12px"><input class="add-cat-input" placeholder="Nouvelle catégorie" maxlength="60" aria-label="Nom de la nouvelle catégorie" required><button type="submit" class="btn-secondary">+ Ajouter une catégorie</button></form>' : ''}
      ${editable && hidden.length ? `<p class="table-count" style="margin-top:10px">${hidden.length} ligne(s) masquée(s) · <button type="button" class="btn-secondary show-hidden-btn">Tout afficher</button></p>` : ''}`;

    if (!editable) return;

    async function setHidden(next) {
      try { await saveHidden(next); hidden = next; renderView(); }
      catch (err) { showToast({ message: `Erreur : ${err.message}`, tone: 'error' }); }
    }
    panel.querySelectorAll('.hide-cat-btn').forEach(btn => {
      btn.addEventListener('click', () => setHidden([...hidden, btn.dataset.cat]));
    });
    panel.querySelector('.add-cat-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = panel.querySelector('.add-cat-input').value.trim();
      if (!name) return;
      if (allStats.some(c => c.category.toLowerCase() === name.toLowerCase())) {
        showToast({ message: `La catégorie « ${name} » existe déjà.`, tone: 'error' });
        return;
      }
      try {
        const next = [...categoryList, name];
        await updateDoc(budgetDocRef, { categories: next });
        categoryList = next;
        renderView();
      } catch (err) { showToast({ message: `Erreur : ${err.message}`, tone: 'error' }); }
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
