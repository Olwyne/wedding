import { confirmDialog } from './ui-confirm.js?v=1';
import { actionMenu } from './ui-menu.js?v=2';
import { showToast } from './ui-toast.js?v=1';
import { db, auth } from '../firebase-init.js';
import { collection, getDocs, doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import { addDoc, setDoc, updateDoc, deleteDoc } from './audit.js?v=2';
import {
  initializeApp, deleteApp
} from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js';
import { mountPanel } from './ui-panel.js';
import {
  getAuth, createUserWithEmailAndPassword, signOut
} from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';
import { firebaseConfig } from '../firebase-config.js';
import { SECTIONS } from './sections-registry.js?v=3';
import { canWrite } from './permissions.js?v=2';

const adminsCol = collection(db, 'admins');
const rolesCol = collection(db, 'roles');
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

export async function loadRoles() {
  const snap = await getDocs(rolesCol);
  return snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
}

const fmtDate = (iso) => iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';

function permSummary(permissions) {
  return SECTIONS
    .map(s => `${s.label}: ${LEVEL_LABELS[permissions?.[s.id] || 'none']}`)
    .join(' · ');
}

function renderUserRow(u, editable, rolesById) {
  return `
    <tr>
      <td>${escapeHtml(u.lastName || '—')}</td>
      <td>${escapeHtml(u.firstName || '—')}</td>
      <td>${escapeHtml(u.email)}</td>
      ${editable ? `<td>${escapeHtml(rolesById.get(u.roleId)?.name || 'Personnalisé')}</td>` : ''}
      <td>${fmtDate(u.createdAt)}</td>
      <td>${fmtDate(u.lastLoginAt)}</td>
      <td>${editable
        ? `${actionMenu([{ cls: 'btn-edit-user', label: 'Modifier', attrs: `data-id="${escapeHtml(u.id)}"` }, { cls: 'btn-resend-access', label: 'Renvoyer les accès', attrs: `data-id="${escapeHtml(u.id)}" data-email="${escapeHtml(u.email)}" ${u.id === auth.currentUser?.uid ? 'disabled title="Impossible pour soi-même"' : ''}` }])}`
        : ''}</td>
    </tr>`;
}

function renderRolesTable(roles, users, editable) {
  return `
    <h3 class="dashboard-subtitle" style="margin-top:28px">Rôles</h3>
    ${editable ? '<p style="margin-bottom:12px"><button id="add-role-btn" class="btn-secondary">+ Ajouter un rôle</button></p>' : ''}
    <div class="table-scroll"><table class="admin-table">
      <thead><tr><th>Rôle</th><th>Utilisateurs</th><th>Accès en modification</th><th></th></tr></thead>
      <tbody>
        ${roles.length ? roles.map(r => `
          <tr>
            <td>${escapeHtml(r.name || '')}</td>
            <td>${users.filter(u => u.roleId === r.id).length}</td>
            <td>${escapeHtml(SECTIONS.filter(s => r.permissions?.[s.id] === 'write').map(s => s.label).join(', ') || '—')}</td>
            <td>${editable ? actionMenu([
              { cls: 'btn-edit-role', label: 'Modifier', attrs: `data-id="${escapeHtml(r.id)}"` },
              { cls: 'btn-delete-role', label: 'Supprimer', danger: true, attrs: `data-id="${escapeHtml(r.id)}"` },
            ]) : ''}</td>
          </tr>`).join('')
          : '<tr><td colspan="4" class="empty-cell"><strong>Aucun rôle.</strong><br>Un rôle regroupe des droits par section, à attribuer en un clic.</td></tr>'}
      </tbody>
    </table></div>`;
}

export async function renderUsersTab() {
  const panel = document.getElementById('tab-users');
  panel.innerHTML = '<p style="padding:20px;color:var(--muted)">Chargement…</p>';

  const editable = canWrite('users');
  document.getElementById('section-action').innerHTML = editable
    ? '<button id="add-user-btn" class="btn-primary">+ Inviter un utilisateur</button>'
    : '';

  let users, roles;
  try {
    [users, roles] = await Promise.all([loadUsers(), editable ? loadRoles() : []]);
  } catch (err) {
    panel.innerHTML = `<p style="padding:20px;color:var(--danger)">Erreur : ${escapeHtml(err.message)}</p>`;
    return;
  }

  const rolesById = new Map(roles.map(r => [r.id, r]));

  panel.innerHTML = `
    <div class="table-scroll"><table class="admin-table">
      <thead>
        <tr><th>Nom</th><th>Prénom</th><th>Email</th>${editable ? '<th>Rôle</th>' : ''}<th>Créé le</th><th>Dernière connexion</th><th></th></tr>
      </thead>
      <tbody>
        ${users.length
          ? users.map(u => renderUserRow(u, editable, rolesById)).join('')
          : `<tr><td colspan="7" class="empty-cell"><strong>Aucun autre utilisateur.</strong>${editable ? '<br>« + Inviter un utilisateur » donne un accès limité par section.' : ''}</td></tr>`}
      </tbody>
    </table></div>
    ${editable ? renderRolesTable(roles, users, editable) : ''}`;

  if (editable) {
    document.getElementById('add-user-btn').addEventListener('click', () => openUserPanel(null, users, roles));
    panel.querySelectorAll('.btn-edit-user').forEach(btn =>
      btn.addEventListener('click', () => openUserPanel(btn.dataset.id, users, roles))
    );
    panel.querySelector('#add-role-btn').addEventListener('click', () => openRolePanel(null, roles, users));
    panel.querySelectorAll('.btn-edit-role').forEach(btn =>
      btn.addEventListener('click', () => openRolePanel(btn.dataset.id, roles, users))
    );
    panel.querySelectorAll('.btn-delete-role').forEach(btn =>
      btn.addEventListener('click', async () => {
        const role = roles.find(r => r.id === btn.dataset.id);
        const used = users.filter(u => u.roleId === role.id).length;
        if (used) {
          showToast({ message: `Ce rôle est attribué à ${used} utilisateur(s) : changez leur rôle avant de le supprimer.`, tone: 'error' });
          return;
        }
        if (!(await confirmDialog({ title: `Supprimer le rôle « ${role.name} » ?`, message: 'Cette action est définitive.', confirmLabel: 'Supprimer', danger: true }))) return;
        try { await deleteDoc(doc(db, 'roles', role.id)); } catch (err) { showToast({ message: `Erreur : ${err.message}`, tone: 'error' }); }
        renderUsersTab();
      })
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

function wireBulkButtons(panelEl) {
  panelEl.querySelectorAll('.perm-bulk-btn').forEach(btn =>
    btn.addEventListener('click', () => {
      panelEl.querySelectorAll('select[id^="perm-"]:not(:disabled)').forEach(sel => { sel.value = btn.dataset.level; });
    })
  );
}

function openRolePanel(id, roles, users) {
  const role = id ? roles.find(r => r.id === id) : null;
  const overlay = document.createElement('div');
  overlay.className = 'panel-overlay';
  const panelEl = document.createElement('div');
  panelEl.className = 'panel';
  panelEl.innerHTML = `
    <div class="panel-header">
      <h3>${role ? 'Modifier le rôle' : 'Nouveau rôle'}</h3>
      <button class="btn-icon" id="panel-close" aria-label="Fermer">✕</button>
    </div>
    <div class="panel-body">
      <label class="field" style="grid-column:1/-1"><span>Nom du rôle</span><input id="role-name" value="${escapeHtml(role?.name || '')}" required></label>
      ${renderPermissionFields(role?.permissions, false)}
      <p id="role-error" class="login-error" hidden></p>
    </div>
    <div class="panel-footer">
      <button class="btn-primary" id="panel-save">${role ? 'Enregistrer' : 'Créer'}</button>
      <button class="btn-secondary" id="panel-cancel">Annuler</button>
    </div>`;

  function close() { teardown(); overlay.remove(); panelEl.remove(); renderUsersTab(); }
  const teardown = mountPanel(overlay, panelEl, close);
  panelEl.querySelector('#panel-close').addEventListener('click', close);
  panelEl.querySelector('#panel-cancel').addEventListener('click', close);
  overlay.addEventListener('click', close);
  wireBulkButtons(panelEl);

  panelEl.querySelector('#panel-save').addEventListener('click', async () => {
    const name = panelEl.querySelector('#role-name').value.trim();
    const errorEl = panelEl.querySelector('#role-error');
    if (!name) { errorEl.textContent = 'Donnez un nom au rôle.'; errorEl.hidden = false; return; }
    const saveBtn = panelEl.querySelector('#panel-save');
    saveBtn.disabled = true;
    const permissions = {};
    SECTIONS.forEach(s => { permissions[s.id] = panelEl.querySelector(`#perm-${s.id}`).value; });
    try {
      let roleId = id;
      if (role) {
        await updateDoc(doc(db, 'roles', id), { name, permissions });
      } else {
        roleId = (await addDoc(rolesCol, { name, permissions, createdAt: new Date().toISOString() })).id;
      }
      // Keep users' effective permissions (read by the Firestore rules) in sync with their role.
      const members = users.filter(u => u.roleId === roleId && u.id !== auth.currentUser?.uid);
      await Promise.all(members.map(u => updateDoc(doc(db, 'admins', u.id), { permissions })));
      close();
    } catch (err) {
      console.error(err);
      errorEl.textContent = `Erreur : ${err.message}`;
      errorEl.hidden = false;
      saveBtn.disabled = false;
    }
  });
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

function openUserPanel(id, users, roles) {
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
      <label class="field"><span>Prénom</span><input id="user-first" value="${escapeHtml(user?.firstName || '')}"></label>
      <label class="field"><span>Nom</span><input id="user-last" value="${escapeHtml(user?.lastName || '')}"></label>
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
      <label class="field">
        <span>Rôle</span>
        <select id="user-role" ${lockUsersField ? 'disabled' : ''}>
          <option value="">Personnalisé</option>
          ${roles.map(r => `<option value="${escapeHtml(r.id)}" ${user?.roleId === r.id ? 'selected' : ''}>${escapeHtml(r.name || '')}</option>`).join('')}
        </select>
      </label>
      <div class="perm-area" id="perm-area" ${user?.roleId && roles.some(r => r.id === user.roleId) ? 'hidden' : ''}>
        ${renderPermissionFields(user?.permissions, lockUsersField)}
      </div>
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

  wireBulkButtons(panelEl);
  panelEl.querySelector('#user-role').addEventListener('change', e => {
    panelEl.querySelector('#perm-area').hidden = !!e.target.value;
  });

  panelEl.querySelector('#panel-save').addEventListener('click', async () => {
    const saveBtn = panelEl.querySelector('#panel-save');
    saveBtn.disabled = true;
    saveBtn.textContent = isNew ? 'Création…' : 'Enregistrement…';

    const roleId = panelEl.querySelector('#user-role').value || null;
    const role = roles.find(r => r.id === roleId);
    const permissions = {};
    SECTIONS.forEach(s => {
      permissions[s.id] = role ? (role.permissions?.[s.id] || 'none') : panelEl.querySelector(`#perm-${s.id}`).value;
    });
    const profile = {
      firstName: panelEl.querySelector('#user-first').value.trim(),
      lastName: panelEl.querySelector('#user-last').value.trim(),
      roleId,
    };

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
            ...profile,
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
        await updateDoc(doc(db, 'admins', id), { ...profile, permissions });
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
