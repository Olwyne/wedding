import { showToast } from './ui-toast.js?v=1';
import { db } from '../firebase-init.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import { setDoc, updateDoc } from './audit.js?v=2';
import { canWrite } from './permissions.js?v=2';
import { auth } from '../firebase-init.js';
import { openAccountPanel } from './account.js?v=1';
import { ensurePreviewToken } from './users.js?v=9';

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

const toHex = (buf) => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');

async function wireMcp(panel) {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const adminRef = doc(db, 'admins', uid);
  const enabledEl = panel.querySelector('#mcp-enabled');
  const genBtn = panel.querySelector('#mcp-generate');
  const noteEl = panel.querySelector('#mcp-key-note');
  let me = {};
  try { me = (await getDoc(adminRef)).data() || {}; } catch (err) { console.error('load mcp state failed', err); return; }

  const refresh = () => {
    enabledEl.checked = !!me.mcpEnabled;
    enabledEl.nextElementSibling.textContent = me.mcpEnabled ? 'Activé' : 'Désactivé';
    genBtn.disabled = !me.mcpEnabled;
    genBtn.textContent = me.mcpKeyHash ? 'Régénérer la clé' : 'Générer une clé';
    noteEl.textContent = me.mcpKeyCreatedAt ? `Clé générée le ${new Date(me.mcpKeyCreatedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}. Elle n'est affichée qu'à la génération.` : 'Aucune clé générée.';
  };
  enabledEl.disabled = false;
  refresh();

  enabledEl.addEventListener('change', async () => {
    enabledEl.disabled = true;
    try {
      await updateDoc(adminRef, { mcpEnabled: enabledEl.checked });
      me.mcpEnabled = enabledEl.checked;
    } catch (err) {
      showToast({ message: `Erreur : ${err.message}`, tone: 'error' });
    }
    enabledEl.disabled = false;
    refresh();
  });

  genBtn.addEventListener('click', async () => {
    genBtn.disabled = true;
    try {
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      const key = 'wmcp_' + btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const hash = toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
      const mcpKeyCreatedAt = new Date().toISOString();
      await updateDoc(adminRef, { mcpKeyHash: hash, mcpKeyCreatedAt });
      me = { ...me, mcpKeyHash: hash, mcpKeyCreatedAt };
      panel.querySelector('#mcp-key').textContent = key;
      panel.querySelector('#mcp-key-box').hidden = false;
      const copy = panel.querySelector('#mcp-copy');
      copy.textContent = 'Copier';
      copy.onclick = async () => { await navigator.clipboard.writeText(key); copy.textContent = 'Copié !'; };
      showToast({ message: 'Clé générée : copie-la maintenant, elle ne sera plus affichée.', tone: 'success' });
    } catch (err) {
      showToast({ message: `Erreur : ${err.message}`, tone: 'error' });
    }
    refresh();
  });
}

export async function renderSettingsTab() {
  const panel = document.getElementById('tab-settings');
  panel.innerHTML = '<p style="padding:20px;color:var(--muted)">Chargement…</p>';
  document.getElementById('section-action').innerHTML = '';

  const editable = canWrite('settings');
  let settings;
  try {
    settings = await loadSettings();
  } catch (err) {
    panel.innerHTML = `<p style="padding:20px;color:var(--danger)">Erreur : ${err.message}</p>`;
    return;
  }
  const childrenAllowed = settings.childrenAllowed === false ? false : settings.childrenAllowed === 'tolerated' ? 'tolerated' : true;
  const rsvpDeadline = settings.rsvpDeadline || '';
  const hideAddresses = !!settings.hideAddresses;

  // Convert stored ISO string to local datetime-local value (YYYY-MM-DDTHH:MM)
  let deadlineInputVal = '';
  if (rsvpDeadline) {
    try {
      const d = new Date(rsvpDeadline);
      const pad = n => String(n).padStart(2, '0');
      deadlineInputVal = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    } catch (_) {}
  }

  panel.innerHTML = `
    <h3 class="dashboard-subtitle">Mon espace</h3>
    <div class="settings-row">
      <div style="flex:1">
        <div class="settings-row-title">Mon compte</div>
        <div class="settings-row-sub">Changer mon mot de passe.</div>
      </div>
      <button type="button" id="settings-account-btn" class="btn-secondary">Ouvrir</button>
    </div>
    <div class="settings-row">
      <div style="flex:1">
        <div class="settings-row-title">Site public</div>
        <div class="settings-row-sub">Voir le site tel que les invités le découvrent.</div>
      </div>
      <a href="../" target="_blank" rel="noopener" class="btn-secondary" style="text-decoration:none">Ouvrir</a>
    </div>
    <div class="settings-row">
      <div style="flex:1">
        <div class="settings-row-title">Invitation simulée</div>
        <div class="settings-row-sub">Voir le site avec une invitation d'exemple.</div>
      </div>
      <a id="settings-preview-link" href="../?invite=EXEMPLE" target="_blank" rel="noopener" class="btn-secondary" style="text-decoration:none">Ouvrir</a>
    </div>
    <div class="settings-row" id="mcp-row">
      <div style="flex:1">
        <div class="settings-row-title">Accès MCP (assistant IA)</div>
        <div class="settings-row-sub">Clé personnelle : ce que fait l'assistant est enregistré à ton nom, avec tes droits. Désactivé par défaut.</div>
        <div id="mcp-key-box" class="password-reveal" hidden style="margin-top:10px"><code id="mcp-key"></code><button type="button" class="btn-secondary" id="mcp-copy">Copier</button></div>
        <div id="mcp-key-note" class="settings-row-sub" style="margin-top:6px"></div>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;align-items:flex-end">
        <label class="settings-toggle">
          <input type="checkbox" id="mcp-enabled" disabled>
          <span class="settings-toggle-label">Désactivé</span>
        </label>
        <button type="button" class="btn-secondary" id="mcp-generate" disabled>Générer une clé</button>
      </div>
    </div>
    <h3 class="dashboard-subtitle">Paramètres du site</h3>
    <div class="settings-row">
      <div style="flex:1">
        <div class="settings-row-title">Enfants</div>
        <div class="settings-row-sub">Détermine comment les enfants apparaissent sur le formulaire public.</div>
      </div>
      <select id="setting-children-mode" ${editable ? '' : 'disabled'} style="min-width:220px">
        <option value="true" ${childrenAllowed === true ? 'selected' : ''}>Autorisés</option>
        <option value="tolerated" ${childrenAllowed === 'tolerated' ? 'selected' : ''}>Tolérés (suggestion de garde)</option>
        <option value="false" ${childrenAllowed === false ? 'selected' : ''}>Non autorisés</option>
      </select>
    </div>
    <div class="settings-row">
      <div style="flex:1">
        <div class="settings-row-title">Cacher les adresses</div>
        <div class="settings-row-sub">Remplace les adresses et liens de carte par un message indiquant que les lieux seront communiqués par mail.</div>
      </div>
      <label class="settings-toggle">
        <input type="checkbox" id="setting-hide-addresses" ${editable ? '' : 'disabled'} ${hideAddresses ? 'checked' : ''}>
        <span class="settings-toggle-label">${hideAddresses ? 'Activé' : 'Désactivé'}</span>
      </label>
    </div>
    <div class="settings-row">
      <div style="flex:1">
        <div class="settings-row-title">Date limite RSVP</div>
        <div class="settings-row-sub">Après cette date, le formulaire public affiche un message de clôture. Laisser vide pour désactiver.</div>
      </div>
      <input type="datetime-local" id="setting-rsvp-deadline" ${editable ? '' : 'disabled'} style="min-width:220px" value="${deadlineInputVal}">
    </div>`;

  panel.querySelector('#settings-account-btn').addEventListener('click', openAccountPanel);
  await wireMcp(panel);
  const uid = auth.currentUser?.uid;
  if (uid) {
    ensurePreviewToken(uid).then(token => {
      const link = panel.querySelector('#settings-preview-link');
      if (token && link) link.href = `../?invite=${token}`;
    }).catch(err => console.error('ensurePreviewToken failed', err));
  }

  if (editable) {
    panel.querySelector('#setting-children-mode').addEventListener('change', async e => {
      e.target.disabled = true;
      try {
        const raw = e.target.value;
        const val = raw === 'false' ? false : raw === 'tolerated' ? 'tolerated' : true;
        await saveChildrenAllowed(val);
      } catch (err) {
        console.error('saveChildrenAllowed failed', err);
        showToast({ message: `Erreur : ${err.message}`, tone: 'error' });
      } finally {
        e.target.disabled = false;
      }
    });

    panel.querySelector('#setting-hide-addresses').addEventListener('change', async e => {
      e.target.disabled = true;
      const label = e.target.nextElementSibling;
      try {
        await setDoc(generalDocRef, { hideAddresses: e.target.checked }, { merge: true });
        if (label) label.textContent = e.target.checked ? 'Activé' : 'Désactivé';
      } catch (err) {
        console.error('saveHideAddresses failed', err);
        showToast({ message: `Erreur : ${err.message}`, tone: 'error' });
      } finally {
        e.target.disabled = false;
      }
    });

    panel.querySelector('#setting-rsvp-deadline').addEventListener('change', async e => {
      e.target.disabled = true;
      try {
        const val = e.target.value ? new Date(e.target.value).toISOString() : null;
        await setDoc(generalDocRef, { rsvpDeadline: val }, { merge: true });
      } catch (err) {
        console.error('saveRsvpDeadline failed', err);
        showToast({ message: `Erreur : ${err.message}`, tone: 'error' });
      } finally {
        e.target.disabled = false;
      }
    });
  }
}
