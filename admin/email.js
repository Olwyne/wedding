import { auth } from '../firebase-init.js';
import { mountPanel } from './ui-panel.js';
import { escapeHtml } from './ui-escape.js?v=1';

const TYPE_LABELS = {
  relance: 'relance',
  rappel: 'rappel J',
  account: 'accès admin',
};

const TYPE_SUBJECTS = {
  relance: 'Sophie & Ruiyuan : nous attendons votre réponse',
  rappel: 'Sophie & Ruiyuan : on se retrouve bientôt !',
  account: 'Accès admin : site de mariage Sophie & Ruiyuan',
};

function buildRecipientList(recipients) {
  if (recipients.length === 1) {
    const r = recipients[0];
    return `<p><strong>${escapeHtml(r.name)}</strong> (${escapeHtml(r.email)})</p>`;
  }
  const items = recipients
    .slice(0, 20)
    .map(r => `<li>${escapeHtml(r.name)} (${escapeHtml(r.email)})</li>`)
    .join('');
  const more = recipients.length > 20
    ? `<li style="color:var(--muted)">… et ${recipients.length - 20} autres</li>`
    : '';
  return `<ul style="max-height:200px;overflow-y:auto;margin:8px 0;padding-left:20px">${items}${more}</ul>`;
}

async function doSend(type, recipients) {
  if (!auth.currentUser) throw new Error('Session expirée, rechargez la page.');
  const token = await auth.currentUser.getIdToken();
  const res = await fetch('/api/send-email', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify({ type, recipients, origin: location.origin }),
  });
  if (res.status === 401) throw new Error('Session expirée, rechargez la page.');
  if (!res.ok) throw new Error(`Erreur serveur (${res.status})`);
  return res.json();
}

const fmtLong = iso => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

// opts.notes: warnings shown above the buttons; opts.rsvpDeadline: ISO date quoted in the mail (relance).
export function sendEmailWithConfirm(type, recipients, { notes = [], rsvpDeadline = null } = {}) {
  return new Promise((resolve, reject) => {
    const overlay = document.createElement('div');
    overlay.className = 'panel-overlay';
    const modal = document.createElement('div');
    modal.className = 'panel';
    modal.style.maxWidth = '480px';

    const label = TYPE_LABELS[type] || type;
    const subject = TYPE_SUBJECTS[type] || '';
    const count = recipients.length;
    const title = count === 1
      ? `Envoyer un email de ${label} à :`
      : `Envoyer un email de ${label} à ${count} invités :`;

    modal.innerHTML = `
      <style>@keyframes spin{to{transform:rotate(360deg)}}</style>
      <div class="panel-header">
        <h3>${escapeHtml(title)}</h3>
        <button class="btn-icon" id="email-modal-close" aria-label="Fermer">✕</button>
      </div>
      <div class="panel-body">
        ${buildRecipientList(recipients)}
        ${subject ? `<p style="color:var(--muted);font-size:13px">Sujet : <em>${escapeHtml(subject)}</em></p>` : ''}
        ${type === 'relance' ? `<p style="color:var(--muted);font-size:13px">${rsvpDeadline ? `Le mail rappellera la date limite : <strong>${escapeHtml(fmtLong(rsvpDeadline))}</strong>.` : 'Aucune date limite RSVP définie (Paramètres) : le mail n’en mentionnera pas.'}</p>` : ''}
        ${type === 'rappel' ? '<p style="color:var(--muted);font-size:13px">Le mail indiquera le temps restant avant le mariage à la date d’envoi.</p>' : ''}
        ${notes.map(n => `<p style="color:var(--warning, #b26a00);font-size:13px">⚠ ${escapeHtml(n)}</p>`).join('')}
        <p id="email-modal-result" style="display:none"></p>
      </div>
      <div class="panel-footer">
        <button class="btn-primary" id="email-modal-send">Envoyer${count > 1 ? ' à tous' : ''}</button>
        <button class="btn-secondary" id="email-modal-cancel">Annuler</button>
      </div>`;

    function close(result) {
      teardown();
      overlay.remove();
      modal.remove();
      if (result !== undefined) resolve(result);
      else reject(new Error('cancelled'));
    }
    const teardown = mountPanel(overlay, modal, () => close());

    modal.querySelector('#email-modal-close').addEventListener('click', () => close());
    modal.querySelector('#email-modal-cancel').addEventListener('click', () => close());
    overlay.addEventListener('click', () => close());

    modal.querySelector('#email-modal-send').addEventListener('click', async () => {
      const sendBtn = modal.querySelector('#email-modal-send');
      const cancelBtn = modal.querySelector('#email-modal-cancel');
      const resultEl = modal.querySelector('#email-modal-result');

      sendBtn.disabled = true;
      cancelBtn.disabled = true;
      sendBtn.textContent = 'Envoi…';
      resultEl.innerHTML = '<span style="display:inline-block;width:14px;height:14px;border:2px solid var(--muted);border-top-color:var(--primary,#2F5FB0);border-radius:50%;animation:spin .7s linear infinite;vertical-align:middle"></span> Envoi en cours…';
      resultEl.style.color = 'inherit';
      resultEl.style.display = 'block';

      try {
        const result = await doSend(type, recipients);
        const failed = result.failed ?? [];
        const failText = failed.length
          ? ` · ${failed.length} échec(s)`
          : '';
        resultEl.textContent = `✓ ${result.sent} email(s) envoyé(s)${failText}`;
        resultEl.style.color = failed.length ? 'var(--warning, orange)' : 'var(--success, green)';
        resultEl.style.display = 'block';
        const newBtn = sendBtn.cloneNode(true);
        newBtn.textContent = 'Fermer';
        newBtn.disabled = false;
        sendBtn.replaceWith(newBtn);
        cancelBtn.style.display = 'none';
        newBtn.addEventListener('click', () => close(result));
      } catch (err) {
        resultEl.textContent = `Erreur : ${err.message}`;
        resultEl.style.color = 'var(--danger)';
        resultEl.style.display = 'block';
        sendBtn.textContent = 'Envoyer';
        sendBtn.disabled = false;
        cancelBtn.disabled = false;
      }
    });
  });
}
