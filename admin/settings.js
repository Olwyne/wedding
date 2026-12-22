import { showToast } from './ui-toast.js?v=2';
import { db } from '../firebase-init.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { setDoc } from './audit.js?v=2';
import { canWrite } from './permissions.js?v=2';

const generalDocRef = doc(db, 'settings', 'general');

export async function loadChildrenAllowed() {
  try {
    const snap = await getDoc(generalDocRef);
    if (!snap.exists()) return true;
    const val = snap.data().childrenAllowed;
    if (val === false) return false;
    if (val === 'tolerated') return 'tolerated';
    return true;
  } catch (err) {
    console.error('loadChildrenAllowed failed', err);
    return true;
  }
}

async function saveChildrenAllowed(value) {
  await setDoc(generalDocRef, { childrenAllowed: value }, { merge: true });
}

async function loadSettings() {
  try {
    const snap = await getDoc(generalDocRef);
    if (!snap.exists()) return {};
    return snap.data();
  } catch (err) {
    console.error('loadSettings failed', err);
    return {};
  }
}

export async function renderSettingsTab() {
  const panel = document.getElementById('tab-settings');
  panel.innerHTML = '<p style="padding:20px;color:var(--muted)">Chargement…</p>';
  document.getElementById('section-action').innerHTML = '';

  const editable = canWrite('settings');
  const settings = await loadSettings();
  const childrenAllowed = settings.childrenAllowed === false ? false : settings.childrenAllowed === 'tolerated' ? 'tolerated' : true;
  const hideAddresses = !!settings.hideAddresses;

  // Stored ISO string -> local datetime-local value (YYYY-MM-DDTHH:MM)
  let deadlineInputVal = '';
  if (settings.rsvpDeadline) {
    const d = new Date(settings.rsvpDeadline);
    const pad = n => String(n).padStart(2, '0');
    if (!isNaN(d)) deadlineInputVal = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  const MODES = [['true', 'Autorisés'], ['tolerated', 'Tolérés'], ['false', 'Non autorisés']];
  const currentMode = String(childrenAllowed);
  const dis = editable ? '' : 'disabled';

  panel.innerHTML = `
    <div class="setting-cards">
      <section class="setting-card">
        <header><h4>Enfants</h4><p>Comment les enfants apparaissent sur le formulaire public. « Tolérés » ajoute une suggestion de garde.</p></header>
        <div class="segmented" role="group" aria-label="Enfants">
          ${MODES.map(([v, label]) => `<button type="button" class="segmented-item ${currentMode === v ? 'active' : ''}" data-mode="${v}" ${dis}>${label}</button>`).join('')}
        </div>
      </section>
      <section class="setting-card">
        <header><h4>Cacher les adresses</h4><p>Remplace les adresses et liens de carte par un message indiquant que les lieux seront communiqués par mail.</p></header>
        <label class="switch-row">
          <span class="toggle"><input type="checkbox" id="setting-hide-addresses" ${dis} ${hideAddresses ? 'checked' : ''}><span class="toggle-track"></span></span>
          <span class="switch-label">${hideAddresses ? 'Activé' : 'Désactivé'}</span>
        </label>
      </section>
      <section class="setting-card">
        <header><h4>Date limite RSVP</h4><p>Après cette date, le formulaire public affiche un message de clôture. Laisser vide pour désactiver.</p></header>
        <div class="field" style="margin:0"><input type="datetime-local" id="setting-rsvp-deadline" ${dis} value="${deadlineInputVal}"></div>
      </section>
    </div>`;

  if (!editable) return;

  const save = async (data, el) => {
    el.forEach(e => { e.disabled = true; });
    try {
      await setDoc(generalDocRef, data, { merge: true });
      return true;
    } catch (err) {
      console.error('saveSetting failed', err);
      showToast({ message: `Erreur : ${err.message}`, tone: 'error' });
      return false;
    } finally {
      el.forEach(e => { e.disabled = false; });
    }
  };

  const modeBtns = [...panel.querySelectorAll('.segmented-item')];
  modeBtns.forEach(btn => btn.addEventListener('click', async () => {
    const raw = btn.dataset.mode;
    const val = raw === 'false' ? false : raw === 'tolerated' ? 'tolerated' : true;
    if (await save({ childrenAllowed: val }, modeBtns)) {
      modeBtns.forEach(b => b.classList.toggle('active', b === btn));
      showToast({ message: 'Enregistré', tone: 'success' });
    }
  }));

  const hideEl = panel.querySelector('#setting-hide-addresses');
  hideEl.addEventListener('change', async () => {
    if (await save({ hideAddresses: hideEl.checked }, [hideEl])) {
      hideEl.closest('.switch-row').querySelector('.switch-label').textContent = hideEl.checked ? 'Activé' : 'Désactivé';
      showToast({ message: 'Enregistré', tone: 'success' });
    }
  });

  const deadlineEl = panel.querySelector('#setting-rsvp-deadline');
  deadlineEl.addEventListener('change', async () => {
    const val = deadlineEl.value ? new Date(deadlineEl.value).toISOString() : null;
    if (await save({ rsvpDeadline: val }, [deadlineEl])) showToast({ message: 'Enregistré', tone: 'success' });
  });
}
