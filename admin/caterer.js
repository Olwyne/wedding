import { db } from '../firebase-init.js';
import { collection, getDocs } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { loadGuests, COUPLE } from './guests.js?v=29';
import { canRead } from './permissions.js?v=2';
import { escapeHtml } from './ui-escape.js?v=1';
import { MEAL_SLOTS, computeCatering, collectDiets, countByCategory } from './caterer-calc.js?v=3';

function renderMealsTable(rows) {
  return `
    <table class="admin-table">
      <thead>
        <tr>
          <th rowspan="2">Repas</th>
          <th colspan="5">Confirmés (parts à prévoir)</th>
          <th colspan="3">Potentiel (+ en attente)</th>
        </tr>
        <tr>
          <th>Mariés</th><th>Adultes</th><th>Enfants</th><th>Prestataires</th><th>Total</th>
          <th>Adultes</th><th>Enfants</th><th>Total max</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map(r => `
          <tr>
            <td>${escapeHtml(r.label)}</td>
            <td>${r.couple}</td><td>${r.adults}</td><td>${r.children}</td><td>${r.vendorMeals}</td>
            <td><strong>${r.confirmedTotal}</strong></td>
            <td>+${r.pendingAdults}</td><td>+${r.pendingChildren}</td>
            <td><strong>${r.potentialTotal}</strong></td>
          </tr>`).join('')}
      </tbody>
    </table>
    <p class="stat-detail">Les mariés comptent aux deux repas. « En attente » = invités n’ayant pas répondu, au maximum prévu pour eux. Les repas prestataires se saisissent dans Prestations (prestations réservées ou payées uniquement).</p>`;
}

function renderDiets(diets) {
  if (!diets.length) return '<p class="empty-cell">Aucun régime ni allergie déclaré par les invités confirmés.</p>';
  const counts = countByCategory(diets);
  const slotCell = (d, key) => (d.slots.includes(key) ? '✓' : '');
  return `
    <table class="admin-table">
      <thead><tr><th>Type</th><th>Réponses</th></tr></thead>
      <tbody>${counts.map(([label, n]) => `<tr><td>${escapeHtml(label)}</td><td>${n}</td></tr>`).join('')}</tbody>
    </table>
    <p class="stat-detail">Le champ est libre et rempli une fois par réponse (pas par personne) : un chiffre = un groupe d’invités, qui peut compter plusieurs personnes. Une réponse peut figurer dans plusieurs types.</p>
    <h3 class="dashboard-subtitle">Détail par invité</h3>
    <table class="admin-table">
      <thead><tr><th>Invité</th><th>Adultes</th><th>Enfants</th><th>Régime / allergie</th>${MEAL_SLOTS.map(s => `<th>${escapeHtml(s.label.split(' · ')[0])}</th>`).join('')}</tr></thead>
      <tbody>
        ${diets.map(d => `
          <tr>
            <td>${escapeHtml(d.name)}</td><td>${d.adults}</td><td>${d.children}</td>
            <td>${escapeHtml(d.diet)}</td>
            ${MEAL_SLOTS.map(s => `<td>${slotCell(d, s.key)}</td>`).join('')}
          </tr>`).join('')}
      </tbody>
    </table>`;
}

export async function renderCatererTab() {
  const panel = document.getElementById('tab-caterer');
  document.getElementById('section-action').innerHTML = '';

  if (!canRead('guests')) {
    panel.innerHTML = '<p class="empty-cell">Accès réservé aux personnes pouvant lire les invités.</p>';
    return;
  }
  panel.innerHTML = '<p style="padding:20px;color:var(--muted)">Chargement…</p>';

  try {
    const guests = await loadGuests();
    // Vendors may be unreadable for a guests-only role: meals then count as 0 and we say so.
    let vendors = [], vendorsNote = '';
    try {
      vendors = (await getDocs(collection(db, 'vendors'))).docs.map(d => d.data());
    } catch {
      vendorsNote = '<p class="stat-detail">Repas prestataires non pris en compte (accès aux prestations manquant).</p>';
    }
    panel.innerHTML = `
      <h3 class="dashboard-subtitle">Menus à prévoir · jour J</h3>
      ${renderMealsTable(computeCatering(guests, vendors, COUPLE))}
      ${vendorsNote}
      <h3 class="dashboard-subtitle">Régimes et allergies</h3>
      ${renderDiets(collectDiets(guests))}`;
  } catch (err) {
    panel.innerHTML = `<p style="padding:20px;color:var(--danger)">Erreur : ${escapeHtml(err.message)}</p>`;
  }
}
