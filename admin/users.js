import { confirmDialog } from './ui-confirm.js?v=1';
import { actionMenu } from './ui-menu.js?v=1';
import { showToast } from './ui-toast.js?v=1';
import { db, auth } from '../firebase-init.js';
import {
  collection, getDocs, doc, getDoc, setDoc, updateDoc
} from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import {
  initializeApp, deleteApp
} from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js';
import { mountPanel } from './ui-panel.js';
import {
  getAuth, createUserWithEmailAndPassword, signOut
} from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';
import { firebaseConfig } from '../firebase-config.js';
import { SECTIONS } from './sections-registry.js?v=2';
import { canWrite } from './permissions.js';

const adminsCol = collection(db, 'admins');
const LEVEL_LABELS = { none: 'Aucun', read: 'Lecture', write: 'Modification' };

function escapeHtml(str) {
  if (typeof str !== 'string') return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function generatePassword(length = 12) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let pw = '';
  for (let i = 0; i < length; i++) pw += chars[bytes[i] % chars.length];
  return pw;
}

function generateToken(length = 12) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let t = '';
  for (let i = 0; i < length; i++) t += chars[bytes[i] % chars.length];
  return t;
}

async function getAllEventIds() {
  const snap = await getDocs(collection(db, 'events'));
  return snap.docs.map(d => d.id);
}

function buildPreviewGuestDoc(email, assignedEvents) {
  return { isPreview: true, name: email, assignedEvents, maxAdults: 2, maxChildren: 0, createdAt: new Date().toISOString() };
}

export async function ensurePreviewToken(uid) {
  const adminRef = doc(db, 'admins', uid);
  const adminSnap = await getDoc(adminRef);
  if (!adminSnap.exists()) return null;
  const data = adminSnap.data();
  if (data.previewToken) return data.previewToken;
  const [token, eventIds] = await Promise.all([generateToken(), getAllEventIds()]);
  await Promise.all([
    setDoc(doc(db, 'guests', token), buildPreviewGuestDoc(data.email, eventIds)),
    updateDoc(adminRef, { previewToken: token }),
  ]);
  return token;
}

export async function loadUsers() {
  const snap = await getDocs(adminsCol);
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

function permSummary(permissions) {
  return SECTIONS
    .map(s => `${s.label}: ${LEVEL_LABELS[permissions?.[s.id] || 'none']}`)
    .join(' · ');
}

function renderUserRow(u, editable) {
  return `
    <tr>
      <td>${escapeHtml(u.email)}</td>
      <td>${escapeHtml(permSummary(u.permissions))}</td>
      <td>${editable
        ? `${actionMenu([{ cls: 'btn-edit-user', label: 'Modifier', attrs: `data-id="${escapeHtml(u.id)}"` }, { cls: 'btn-resend-access', label: 'Renvoyer les accès', attrs: `data-id="${escapeHtml(u.id)}" data-email="${escapeHtml(u.email)}" ${u.id === auth.currentUser?.uid ? 'disabled title="Impossible pour soi-même"' : ''}` }])}`
        : ''}</td>
    </tr>`;
}

export async function renderUsersTab() {
  const panel = document.getElementById('tab-users');
  panel.innerHTML = '<p style="padding:20px;color:var(--muted)">Chargement…</p>';

  const editable = canWrite('users');
  document.getElementById('section-action').innerHTML = editable
    ? '<button id="add-user-btn" class="btn-primary">+ Inviter un utilisateur</button>'
    : '';

  let users;
  try {
    users = await loadUsers();
  } catch (err) {
    panel.innerHTML = `<p style="padding:20px;color:var(--danger)">Erreur : ${escapeHtml(err.message)}</p>`;
    return;
  }

  panel.innerHTML = `
    <div class="table-scroll"><table class="admin-table">
      <thead>
        <tr><th>Email</th><th>Permissions</th><th></th></tr>
      </thead>
      <tbody>
        ${users.length
          ? users.map(u => renderUserRow(u, editable)).join('')
          : `<tr><td colspan="3" class="empty-cell"><strong>Aucun autre utilisateur.</strong>${editable ? '<br>« + Inviter un utilisateur » donne un accès limité par section.' : ''}</td></tr>`}
      </tbody>
    </table></div>`;

  if (editable) {
    document.getElementById('add-user-btn').addEventListener('click', () => openUserPanel(null, users));
    panel.querySelectorAll('.btn-edit-user').forEach(btn =>
      btn.addEventListener('click', () => openUserPanel(btn.dataset.id, users))
    );
    panel.querySelectorAll('.btn-resend-access').forEach(btn => {
      btn.addEventListener('click', async () => {
        const uid = btn.dataset.id;
        const email = btn.dataset.email;
        if (!(await confirmDialog({ title: 'Réinitialiser les accès ?', message: `Un nouveau mot de passe sera envoyé à ${email}.`, confirmLabel: 'Réinitialiser' }))) return;
        btn.disabled = true;
        btn.textContent = 'Envoi…';
        try {
          if (!auth.currentUser) {
            showToast({ message: 'Session expirée, rechargez la page.', tone: 'error' });
            btn.textContent = 'Renvoyer les accès';
            btn.disabled = false;
            return;
          }
          const token = await auth.currentUser.getIdToken();
          const res = await fetch('/api/send-email', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`,
            },
            body: JSON.stringify({
              type: 'account',
              resetUid: uid,
              recipients: [{ name: email, email, login_url: `${location.origin}/admin/` }],
              origin: location.origin,
            }),
          });
          if (!res.ok) throw new Error(`Erreur ${res.status}`);
          btn.textContent = '✓ Envoyé';
          setTimeout(() => {
            btn.textContent = 'Renvoyer les accès';
            btn.disabled = false;
          }, 3000);
        } catch (err) {
          showToast({ message: `Erreur : ${err.message}`, tone: 'error' });
          btn.textContent = 'Renvoyer les accès';
          btn.disabled = false;
        }
      });
    });
  }
}

function renderPermissionFields(permissions, lockUsersField) {
  const bulk = `
    <div class="perm-bulk">
      <span>Tout mettre à</span>
      ${['none', 'read', 'write'].map(level => `<button type="button" class="btn-secondary perm-bulk-btn" data-level="${level}">${LEVEL_LABELS[level]}</button>`).join('')}
    </div>`;
  return bulk + SECTIONS.map(s => {
    const current = permissions?.[s.id] || 'none';
    const locked = lockUsersField && s.id === 'users';
    return `
      <label class="field">
        <span>${escapeHtml(s.label)}</span>
        <select id="perm-${s.id}" ${locked ? 'disabled' : ''}>
          ${['none', 'read', 'write'].map(level =>
            `<option value="${level}" ${current === level ? 'selected' : ''}>${LEVEL_LABELS[level]}</option>`
          ).join('')}
        </select>
        ${locked ? '<span style="color:var(--muted);font-size:11px">Vous ne pouvez pas modifier vos propres droits sur Utilisateurs.</span>' : ''}
      </label>`;
  }).join('');
}

async function createAuthAccount(email, password) {
  const secondaryApp = initializeApp(firebaseConfig, 'secondary-' + Date.now());
  const secondaryAuth = getAuth(secondaryApp);
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
    await signOut(secondaryAuth);
    return cred.user.uid;
  } finally {
    await deleteApp(secondaryApp);
  }
}

function openUserPanel(id, users) {
  const user = id ? users.find(u => u.id === id) : null;
  const isNew = !user;
  const generatedPassword = isNew ? generatePassword() : null;
  const lockUsersField = !isNew && user.id === auth.currentUser?.uid;

  const overlay = document.createElement('div');
  overlay.className = 'panel-overlay';
  const panelEl = document.createElement('div');
  panelEl.className = 'panel';

  panelEl.innerHTML = `
    <div class="panel-header">
      <h3>${isNew ? 'Inviter un utilisateur' : 'Modifier les permissions'}</h3>
      <button class="btn-icon" id="panel-close" aria-label="Fermer">✕</button>
    </div>
    <div class="panel-body">
      ${isNew ? `
        <label class="field">
          <span>Email</span>
          <input id="user-email" type="email" required>
        </label>
        <div class="field">
          <span>Mot de passe temporaire (généré)</span>
          <div class="password-reveal">
            <code id="user-password">${escapeHtml(generatedPassword)}</code>
            <button type="button" class="btn-secondary" id="copy-password">Copier</button>
          </div>
        </div>` : `
        <div class="field"><span>Email</span><div>${escapeHtml(user.email)}</div></div>`}
      ${renderPermissionFields(user?.permissions, lockUsersField)}
      <p id="user-error" class="login-error" hidden></p>
    </div>
    <div class="panel-footer">
      <button class="btn-primary" id="panel-save">${isNew ? 'Créer' : 'Enregistrer'}</button>
      <button class="btn-secondary" id="panel-cancel">Annuler</button>
    </div>`;

  function isSaving() { return !!panelEl.querySelector('#panel-save')?.disabled; }
  function close() { teardown(); overlay.remove(); panelEl.remove(); renderUsersTab(); }
  function closeUnlessSaving() { if (!isSaving()) close(); }
  const teardown = mountPanel(overlay, panelEl, closeUnlessSaving);
  panelEl.querySelector('#panel-close').addEventListener('click', closeUnlessSaving);
  panelEl.querySelector('#panel-cancel').addEventListener('click', closeUnlessSaving);
  overlay.addEventListener('click', closeUnlessSaving);

  if (isNew) {
    panelEl.querySelector('#copy-password').addEventListener('click', async () => {
      await navigator.clipboard.writeText(generatedPassword);
      panelEl.querySelector('#copy-password').textContent = 'Copié !';
    });
  }

  panelEl.querySelectorAll('.perm-bulk-btn').forEach(btn =>
    btn.addEventListener('click', () => {
      panelEl.querySelectorAll('select[id^="perm-"]:not(:disabled)').forEach(sel => { sel.value = btn.dataset.level; });
    })
  );

  panelEl.querySelector('#panel-save').addEventListener('click', async () => {
    const saveBtn = panelEl.querySelector('#panel-save');
    saveBtn.disabled = true;
    saveBtn.textContent = isNew ? 'Création…' : 'Enregistrement…';

    const permissions = {};
    SECTIONS.forEach(s => {
      permissions[s.id] = panelEl.querySelector(`#perm-${s.id}`).value;
    });

    const errorEl = panelEl.querySelector('#user-error');
    errorEl.hidden = true;
    let createdUid = null;

    try {
      if (isNew) {
        const email = panelEl.querySelector('#user-email').value.trim();
        if (!email) throw new Error('no-email');
        const uid = await createAuthAccount(email, generatedPassword);
        createdUid = uid;
        const [previewToken, eventIds] = await Promise.all([generateToken(), getAllEventIds()]);
        await Promise.all([
          setDoc(doc(db, 'admins', uid), {
            email,
            permissions,
            previewToken,
            createdAt: new Date().toISOString(),
            createdBy: auth.currentUser.uid,
          }),
          setDoc(doc(db, 'guests', previewToken), buildPreviewGuestDoc(email, eventIds)),
        ]);
        // Send account creation email (non-blocking — user is created regardless)
        const loginUrl = `${location.origin}/admin/`;
        fetch('/api/send-email', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${await auth.currentUser.getIdToken()}`,
          },
          body: JSON.stringify({
            type: 'account',
            recipients: [{ name: email, email, password: generatedPassword, login_url: loginUrl }],
            origin: location.origin,
          }),
        }).catch(err => console.warn('Account email failed:', err));
      } else {
        await updateDoc(doc(db, 'admins', id), { permissions });
      }
      close();
    } catch (err) {
      console.error(err);
      if (createdUid) {
        errorEl.textContent = `Compte créé mais échec de l'enregistrement des permissions (uid: ${createdUid}). Contactez-vous-même via la console Firebase pour finaliser ou supprimer ce compte.`;
      } else {
        errorEl.textContent = `Erreur : ${err.message}`;
      }
      errorEl.hidden = false;
      saveBtn.disabled = false;
      saveBtn.textContent = isNew ? 'Créer' : 'Enregistrer';
    }
  });
}
