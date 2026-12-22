import { showToast } from './ui-toast.js?v=2';
import { db, auth } from '../firebase-init.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { updateDoc } from './audit.js?v=2';
import { openAccountPanel } from './account.js?v=2';
import { ensurePreviewToken } from './users.js?v=11';

const toHex = (buf) => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
const fmtDate = (iso) => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });

async function wireMcp(panel, adminRef) {
  const enabledEl = panel.querySelector('#mcp-enabled');
  const genBtn = panel.querySelector('#mcp-generate');
  const noteEl = panel.querySelector('#mcp-key-note');
  const labelEl = panel.querySelector('#mcp-state');
  let me = {};
  try {
    me = (await getDoc(adminRef)).data() || {};
  } catch (err) {
    console.error('load mcp state failed', err);
    noteEl.textContent = `Impossible de charger l'état MCP : ${err.message}`;
    return;
  }

  const refresh = () => {
    enabledEl.checked = !!me.mcpEnabled;
    labelEl.textContent = me.mcpEnabled ? 'Activé' : 'Désactivé';
    genBtn.disabled = !me.mcpEnabled;
    genBtn.textContent = me.mcpKeyHash ? 'Régénérer la clé' : 'Générer une clé';
    if (!panel.querySelector('#mcp-error').textContent) {
      noteEl.textContent = me.mcpKeyCreatedAt
        ? `Clé générée le ${fmtDate(me.mcpKeyCreatedAt)}. Elle n'est affichée qu'à la génération.`
        : 'Aucune clé générée.';
    }
  };
  const fail = (err) => {
    console.error(err);
    panel.querySelector('#mcp-error').textContent = `Erreur : ${err.message}`;
    showToast({ message: `Erreur : ${err.message}`, tone: 'error' });
  };
  enabledEl.disabled = false;
  refresh();

  enabledEl.addEventListener('change', async () => {
    enabledEl.disabled = true;
    panel.querySelector('#mcp-error').textContent = '';
    try {
      await updateDoc(adminRef, { mcpEnabled: enabledEl.checked });
      me.mcpEnabled = enabledEl.checked;
    } catch (err) { fail(err); }
    enabledEl.disabled = false;
    refresh();
  });

  genBtn.addEventListener('click', async () => {
    genBtn.disabled = true;
    panel.querySelector('#mcp-error').textContent = '';
    try {
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      const key = 'wmcp_' + btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const hash = toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
      const mcpKeyCreatedAt = new Date().toISOString();
      await updateDoc(adminRef, { mcpKeyHash: hash, mcpKeyCreatedAt });
      me = { ...me, mcpKeyHash: hash, mcpKeyCreatedAt };
      panel.querySelector('#mcp-key').textContent = key;
      const box = panel.querySelector('#mcp-key-box');
      box.hidden = false;
      const copy = panel.querySelector('#mcp-copy');
      copy.textContent = 'Copier';
      copy.onclick = async () => { await navigator.clipboard.writeText(key); copy.textContent = 'Copié !'; };
      box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      showToast({ message: 'Clé générée : copie-la maintenant, elle ne sera plus affichée.', tone: 'success' });
    } catch (err) { fail(err); }
    refresh();
  });
}

export async function renderProfileTab() {
  const panel = document.getElementById('tab-profile');
  document.getElementById('section-action').innerHTML = '';
  const uid = auth.currentUser?.uid;

  panel.innerHTML = `
    <div class="setting-cards">
      <section class="setting-card">
        <header><h4>Mon compte</h4><p>Changer mon mot de passe.</p></header>
        <div><button type="button" id="profile-account-btn" class="btn-secondary">Ouvrir</button></div>
      </section>
      <section class="setting-card">
        <header><h4>Site public</h4><p>Voir le site tel que les invités le découvrent.</p></header>
        <div><a href="/" target="_blank" rel="noopener" class="btn-secondary" style="text-decoration:none">Ouvrir</a></div>
      </section>
      <section class="setting-card">
        <header><h4>Invitation simulée</h4><p>Voir le site avec une invitation d'exemple.</p></header>
        <div><a id="profile-preview-link" href="/?invite=EXEMPLE" target="_blank" rel="noopener" class="btn-secondary" style="text-decoration:none">Ouvrir</a></div>
      </section>
      <section class="setting-card setting-card-wide">
        <header><h4>Accès MCP (assistant IA)</h4><p>Clé personnelle : ce que fait l'assistant est enregistré à ton nom, avec tes droits. Désactivé par défaut.</p></header>
        <label class="switch-row">
          <span class="toggle"><input type="checkbox" id="mcp-enabled" disabled><span class="toggle-track"></span></span>
          <span class="switch-label" id="mcp-state">Désactivé</span>
        </label>
        <div><button type="button" class="btn-secondary" id="mcp-generate" disabled>Générer une clé</button></div>
        <div id="mcp-key-box" class="password-reveal" hidden><code id="mcp-key"></code><button type="button" class="btn-secondary" id="mcp-copy">Copier</button></div>
        <p id="mcp-key-note" class="setting-note"></p>
        <p id="mcp-error" class="login-error"></p>
      </section>
    </div>`;

  panel.querySelector('#profile-account-btn').addEventListener('click', openAccountPanel);
  if (!uid) return;
  ensurePreviewToken(uid).then(token => {
    const link = panel.querySelector('#profile-preview-link');
    if (token && link) link.href = `/?invite=${token}`;
  }).catch(err => console.error('ensurePreviewToken failed', err));
  await wireMcp(panel, doc(db, 'admins', uid));
}
