import { confirmDialog } from './ui-confirm.js?v=1';
import { actionMenu } from './ui-menu.js?v=1';
import { db } from '../firebase-init.js';
import { collection, getDocs, doc, query, orderBy, writeBatch } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import { addDoc, updateDoc, deleteDoc } from './audit.js?v=2';
import { canWrite } from './permissions.js?v=2';
import { sanitizeHtml, mountRichEditor } from './richtext.js?v=1';
import { mountPanel } from './ui-panel.js';

const blocksCol = collection(db, 'blocks');
let activeAudience = 'invite';

function escapeHtml(str) {
  if (typeof str !== 'string') return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// Every block type's schema. audience: 'invite' | 'public' | 'both' controls which
// sub-tab it's offered in when creating a new block.
const TYPE_DEFS = {
  text: { label: 'Texte', audience: 'both', fields: [
      { key: 'title', label: 'Titre', kind: 'text' },
      { key: 'content', label: 'Contenu', kind: 'textarea' },
    ] },
  image: { label: 'Image', audience: 'both', fields: [
      { key: 'title', label: 'Titre', kind: 'text' },
      { key: 'image_url', label: 'URL image', kind: 'url' },
      { key: 'alt', label: 'Alt (accessibilité)', kind: 'text' },
      { key: 'caption', label: 'Légende', kind: 'text' },
    ] },
  teaser: { label: 'Teaser', audience: 'public', fields: [
      { key: 'kicker', label: 'Kicker', kind: 'text' },
      { key: 'message', label: 'Message', kind: 'textarea' },
    ] },
  hero: { label: 'Hero', audience: 'invite', fields: [
      { key: 'kicker', label: 'Kicker', kind: 'text' },
      { key: 'place', label: 'Lieu', kind: 'text' },
      { key: 'fusion', label: 'Accroche fusion', kind: 'text' },
      { key: 'envInvite', label: 'Enveloppe : invitation', kind: 'text' },
      { key: 'envHint', label: 'Enveloppe : indice', kind: 'text' },
    ] },
  story: { label: 'Histoire', audience: 'invite', fields: [
      { key: 'kicker', label: 'Kicker', kind: 'text' },
      { key: 'title', label: 'Titre', kind: 'text' },
      { key: 'p1', label: 'Paragraphe 1', kind: 'textarea' },
      { key: 'p2', label: 'Paragraphe 2', kind: 'textarea' },
    ] },
  programme: { label: 'Programme', audience: 'invite', fields: [
      { key: 'kicker', label: 'Kicker', kind: 'text' },
      { key: 'title', label: 'Titre', kind: 'text' },
      { key: 'subtitle', label: 'Sous-titre', kind: 'textarea' },
      { key: 'bgColor', label: 'Fond', kind: 'select', options: [
        { value: 'red', label: 'Rouge (bordeaux)' },
        { value: 'blue', label: 'Bleu (drapeau)' },
      ] },
    ] },
  infos: { label: 'Infos pratiques', audience: 'invite', fields: [
      { key: 'kicker', label: 'Kicker', kind: 'text' },
      { key: 'title', label: 'Titre', kind: 'text' },
      { key: 'mapBtnLabel', label: 'Libellé bouton carte', kind: 'text' },
    ], list: { key: 'places', label: 'Lieux', itemFields: [
        { key: 'zh', label: 'Repère (中文)' },
        { key: 'name_fr', label: 'Nom FR' }, { key: 'name_zh', label: 'Nom ZH' },
        { key: 'addr_fr', label: 'Adresse FR' }, { key: 'addr_zh', label: 'Adresse ZH' },
        { key: 'note_fr', label: 'Note FR' }, { key: 'note_zh', label: 'Note ZH' },
        { key: 'mapUrl', label: 'URL carte' },
        { key: 'eventIds', label: 'Événements liés (vide = tous les invités)', kind: 'event-checkboxes' },
      ] } },
  hebergement: { label: 'Hébergement', audience: 'invite', fields: [
      { key: 'kicker', label: 'Kicker', kind: 'text' },
      { key: 'title', label: 'Titre', kind: 'text' },
      { key: 'intro', label: 'Intro', kind: 'textarea' },
      { key: 'shuttle', label: 'Navette', kind: 'textarea' },
      { key: 'bgColor', label: 'Fond navette', kind: 'select', options: [
        { value: 'red', label: 'Rouge (bordeaux)' },
        { value: 'blue', label: 'Bleu (drapeau)' },
      ] },
    ], list: { key: 'hotels', label: 'Hôtels', itemFields: [
        { key: 'tag_fr', label: 'Tag FR' }, { key: 'tag_zh', label: 'Tag ZH' },
        { key: 'name_fr', label: 'Nom FR' }, { key: 'name_zh', label: 'Nom ZH' },
        { key: 'desc_fr', label: 'Description FR' }, { key: 'desc_zh', label: 'Description ZH' },
      ] } },
  rsvp: { label: 'RSVP', audience: 'invite', fields: [
      { key: 'kicker', label: 'Kicker', kind: 'text' },
      { key: 'title', label: 'Titre', kind: 'text' },
      { key: 'intro', label: 'Intro', kind: 'textarea' },
      { key: 'bgColor', label: 'Fond', kind: 'select', options: [
        { value: 'red', label: 'Rouge (bordeaux)' },
        { value: 'blue', label: 'Bleu (drapeau)' },
      ] },
    ] },
  gift: { label: 'Cadeaux', audience: 'invite', fields: [
      { key: 'glyph', label: 'Glyphe décoratif', kind: 'plain' },
      { key: 'kicker', label: 'Kicker', kind: 'text' },
      { key: 'title', label: 'Titre', kind: 'text' },
      { key: 'text', label: 'Texte', kind: 'textarea' },
    ] },
  dress: { label: 'Dress code', audience: 'invite', fields: [
      { key: 'kicker', label: 'Kicker', kind: 'text' },
      { key: 'title', label: 'Titre', kind: 'text' },
      { key: 'text', label: 'Texte', kind: 'textarea' },
      { key: 'bgColor', label: 'Fond', kind: 'select', options: [
        { value: 'red', label: 'Rouge (bordeaux)' },
        { value: 'blue', label: 'Bleu (drapeau)' },
      ] },
    ], list: { key: 'avoidColors', label: 'Couleurs à éviter', itemFields: [
        { key: 'hex', label: 'Couleur (hex)' },
        { key: 'label_fr', label: 'Libellé FR' }, { key: 'label_zh', label: 'Libellé ZH' },
      ] } },
  gallery: { label: 'Galerie', audience: 'invite', fields: [
      { key: 'kicker', label: 'Kicker', kind: 'text' },
      { key: 'title', label: 'Titre', kind: 'text' },
      { key: 'hint', label: 'Indice', kind: 'textarea' },
    ], list: { key: 'photos', label: 'Photos', itemFields: [
        { key: 'url', label: 'URL image' },
        { key: 'alt', label: 'Alt (accessibilité)' },
      ] } },
  contact: { label: 'Contact', audience: 'invite', fields: [
      { key: 'title', label: 'Titre', kind: 'text' },
      { key: 'text', label: 'Texte', kind: 'textarea' },
      { key: 'email', label: 'Email', kind: 'plain' },
      { key: 'phone', label: 'Téléphone', kind: 'plain' },
      { key: 'names', label: 'Noms (ex : Sophie & Ruiyuan)', kind: 'plain' },
      { key: 'dateLocation', label: 'Date et lieu (ex : 24 · 07 · 2027 · LOGNES)', kind: 'plain' },
    ] },
};

async function loadBlocks() {
  const snap = await getDocs(query(blocksCol, orderBy('order')));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

async function moveBlock(blocks, idx, direction) {
  const other = idx + direction;
  if (other < 0 || other >= blocks.length) return;
  const batch = writeBatch(db);
  batch.update(doc(db, 'blocks', blocks[idx].id), { order: blocks[other].order });
  batch.update(doc(db, 'blocks', blocks[other].id), { order: blocks[idx].order });
  await batch.commit();
  renderBlocksTab();
}

async function toggleVisible(id, value) {
  await updateDoc(doc(db, 'blocks', id), {
    visible: value,
    updatedAt: new Date().toISOString()
  });
}

function renderBlockRow(block, idx, total, editable) {
  const def = TYPE_DEFS[block.type] || { label: block.type };
  const title = (block.type === 'text' || block.type === 'image')
    ? escapeHtml(block.title_fr || '(sans titre)')
    : escapeHtml(def.label);
  const moveCell = editable
    ? `<button class="btn-icon btn-up" data-idx="${idx}" aria-label="Monter" ${idx === 0 ? 'disabled' : ''}>↑</button>
       <button class="btn-icon btn-down" data-idx="${idx}" aria-label="Descendre" ${idx === total - 1 ? 'disabled' : ''}>↓</button>`
    : '';
  const visibleCell = editable
    ? `<label class="toggle">
         <input type="checkbox" class="toggle-visible" data-id="${block.id}" ${block.visible ? 'checked' : ''}>
         <span class="toggle-track"></span>
       </label>`
    : `<span class="badge ${block.visible ? 'badge-confirmed' : 'badge-declined'}">${block.visible ? 'Oui' : 'Non'}</span>`;
  const actionsCell = editable
    ? `${actionMenu([{ cls: 'btn-edit', label: 'Modifier', attrs: `data-id="${block.id}"` }, { cls: 'btn-delete', label: 'Supprimer', danger: true, attrs: `data-id="${block.id}"` }])}`
    : '';
  return `
    <tr>
      <td>${moveCell}</td>
      <td><span class="badge">${escapeHtml(def.label)}</span></td>
      <td>${title}</td>
      <td>${visibleCell}</td>
      <td>${actionsCell}</td>
    </tr>`;
}

export async function renderBlocksTab() {
  const panel = document.getElementById('tab-blocks');
  panel.innerHTML = '<p style="padding:20px;color:var(--muted)">Chargement…</p>';

  let allBlocks;
  try {
    allBlocks = await loadBlocks();
  } catch (err) {
    panel.innerHTML = `<p style="padding:20px;color:var(--danger)">Erreur : ${escapeHtml(err.message)}</p>`;
    return;
  }

  const editable = canWrite('blocks');
  const filtered = allBlocks.filter(b => (b.audience || 'invite') === activeAudience);

  document.getElementById('section-action').innerHTML = editable
    ? '<button id="add-block-btn" class="btn-primary">+ Ajouter un bloc</button>'
    : '';

  const desc = activeAudience === 'invite'
    ? 'Blocs affichés sur le site invité (lien personnel), dans cet ordre.'
    : 'Blocs affichés sur la page publique (sans lien d\'invitation), dans cet ordre.';

  panel.innerHTML = `
    <div class="subtab-nav">
      <button class="subtab-btn ${activeAudience === 'invite' ? 'active' : ''}" data-aud="invite" aria-pressed="${activeAudience === 'invite'}">
        Vue connectée
      </button>
      <button class="subtab-btn ${activeAudience === 'public' ? 'active' : ''}" data-aud="public" aria-pressed="${activeAudience === 'public'}">
        Vue non connectée
      </button>
    </div>
    <p class="subtab-desc">${escapeHtml(desc)}</p>
    <table class="admin-table">
      <thead>
        <tr>
          <th>Ordre</th><th>Type</th><th>Titre</th><th>Visible</th><th></th>
        </tr>
      </thead>
      <tbody>
        ${filtered.length
          ? filtered.map((b, i) => renderBlockRow(b, i, filtered.length, editable)).join('')
          : `<tr><td colspan="5" class="empty-cell"><strong>Aucun bloc : le site invité est vide.</strong>${editable ? '<br>Utilisez « + Ajouter un bloc » pour créer la première section.' : ''}</td></tr>`}
      </tbody>
    </table>`;

  panel.querySelectorAll('.subtab-btn').forEach(btn =>
    btn.addEventListener('click', () => {
      activeAudience = btn.dataset.aud;
      renderBlocksTab();
    })
  );

  if (editable) {
    document.getElementById('add-block-btn').addEventListener('click', () =>
      openBlockPanel(null, allBlocks, activeAudience)
    );
    panel.querySelectorAll('.btn-up').forEach(btn =>
      btn.addEventListener('click', () => moveBlock(filtered, Number(btn.dataset.idx), -1))
    );
    panel.querySelectorAll('.btn-down').forEach(btn =>
      btn.addEventListener('click', () => moveBlock(filtered, Number(btn.dataset.idx), 1))
    );
    panel.querySelectorAll('.toggle-visible').forEach(cb =>
      cb.addEventListener('change', () => toggleVisible(cb.dataset.id, cb.checked))
    );
    panel.querySelectorAll('.btn-edit').forEach(btn =>
      btn.addEventListener('click', () => openBlockPanel(btn.dataset.id, allBlocks, activeAudience))
    );
    panel.querySelectorAll('.btn-delete').forEach(btn =>
      btn.addEventListener('click', async () => {
        if (!(await confirmDialog({ title: 'Supprimer ce bloc ?', message: 'Cette action est définitive.', confirmLabel: 'Supprimer', danger: true }))) return;
        await deleteDoc(doc(db, 'blocks', btn.dataset.id));
        renderBlocksTab();
      })
    );
  }
}

function renderTypeSelector(audience) {
  const options = Object.entries(TYPE_DEFS).filter(([, def]) => def.audience === 'both' || def.audience === audience);
  return `
    <p style="color:var(--muted);font-size:14px;margin-bottom:4px">Choisissez le type de bloc :</p>
    <div class="type-cards">
      ${options.map(([id, def]) => `
        <button type="button" class="type-card" data-type="${id}">
          <span class="type-card-label">${escapeHtml(def.label)}</span>
        </button>`).join('')}
    </div>`;
}

function buildScalarFieldHtml(field, data) {
  if (field.kind === 'url') {
    const v = escapeHtml(data?.[field.key] || '');
    return `
      <label class="field">
        <span>${escapeHtml(field.label)}</span>
        <input id="blk-${field.key}" value="${v}" placeholder="https://…">
      </label>`;
  }
  if (field.kind === 'select') {
    const v = data?.[field.key] || '';
    const opts = (field.options || []).map(o =>
      `<option value="${escapeHtml(o.value)}"${o.value === v ? ' selected' : ''}>${escapeHtml(o.label)}</option>`
    ).join('');
    return `
      <label class="field">
        <span>${escapeHtml(field.label)}</span>
        <select id="blk-${field.key}">${opts}</select>
      </label>`;
  }
  if (field.kind === 'plain') {
    const v = escapeHtml(data?.[field.key] || '');
    return `
      <label class="field">
        <span>${escapeHtml(field.label)}</span>
        <input id="blk-${field.key}" value="${v}">
      </label>`;
  }
  if (field.kind === 'textarea') {
    return `
      <label class="field">
        <span>${escapeHtml(field.label)} FR</span>
        <div class="rich-editor-mount" id="blk-${field.key}-fr-mount"></div>
      </label>
      <label class="field">
        <span>${escapeHtml(field.label)} ZH</span>
        <div class="rich-editor-mount" id="blk-${field.key}-zh-mount"></div>
      </label>`;
  }
  const vFr = escapeHtml(data?.[`${field.key}_fr`] || '');
  const vZh = escapeHtml(data?.[`${field.key}_zh`] || '');
  return `
    <label class="field">
      <span>${escapeHtml(field.label)} FR</span>
      <input id="blk-${field.key}-fr" value="${vFr}">
    </label>
    <label class="field">
      <span>${escapeHtml(field.label)} ZH</span>
      <input id="blk-${field.key}-zh" value="${vZh}">
    </label>`;
}

function buildListItemHtml(listDef, item, idx, eventOptions) {
  const fields = listDef.itemFields.map(f => {
    if (f.kind === 'event-checkboxes') {
      const selected = Array.isArray(item?.[f.key]) ? item[f.key] : [];
      const boxes = (eventOptions || []).map(ev =>
        `<label style="display:flex;gap:6px;align-items:center;font-weight:normal;margin-bottom:4px">
          <input type="checkbox" class="list-item-checkbox" data-field="${escapeHtml(f.key)}" data-value="${escapeHtml(ev.value)}" ${selected.includes(ev.value) ? 'checked' : ''}>
          ${escapeHtml(ev.label)}
        </label>`
      ).join('');
      return `
        <label class="field">
          <span>${escapeHtml(f.label)}</span>
          <div>${boxes || '<em style="color:var(--muted)">Aucun événement configuré</em>'}</div>
        </label>`;
    }
    return `
      <label class="field">
        <span>${escapeHtml(f.label)}</span>
        <input class="list-item-field" data-field="${escapeHtml(f.key)}" value="${escapeHtml(item?.[f.key] || '')}">
      </label>`;
  }).join('');
  return `
    <div class="section-list-item" data-idx="${idx}">
      <div style="display:flex;gap:4px;margin-bottom:6px">
        <button type="button" class="btn-icon btn-list-up" title="Monter" aria-label="Monter">↑</button>
        <button type="button" class="btn-icon btn-list-down" title="Descendre" aria-label="Descendre">↓</button>
        <button type="button" class="btn-icon btn-remove-item" style="margin-left:auto" aria-label="Retirer">✕</button>
      </div>
      ${fields}
    </div>`;
}

function buildListHtml(listDef, items, eventOptions) {
  const rows = (items || []).map((item, idx) => buildListItemHtml(listDef, item, idx, eventOptions)).join('');
  return `
    <div class="field">
      <span>${escapeHtml(listDef.label)}</span>
      <div class="section-list" id="blk-list-${listDef.key}">${rows}</div>
      <button type="button" class="btn-secondary section-list-add" id="blk-list-add-${listDef.key}">+ Ajouter un item</button>
    </div>`;
}

function readListFromPanel(panelEl, listDef) {
  const items = [];
  panelEl.querySelectorAll(`#blk-list-${listDef.key} .section-list-item`).forEach(row => {
    const item = {};
    listDef.itemFields.forEach(f => {
      if (f.kind === 'event-checkboxes') {
        item[f.key] = Array.from(
          row.querySelectorAll(`.list-item-checkbox[data-field="${f.key}"]:checked`)
        ).map(cb => cb.dataset.value);
      } else {
        const input = row.querySelector(`.list-item-field[data-field="${f.key}"]`);
        if (input) item[f.key] = input.value;
      }
    });
    items.push(item);
  });
  return items;
}

function attachListHandlers(panelEl, def, eventOptions) {
  if (!def.list) return;
  const listEl = panelEl.querySelector(`#blk-list-${def.list.key}`);

  function bindItemButtons() {
    listEl.querySelectorAll('.btn-remove-item').forEach(btn => {
      btn.onclick = () => { btn.closest('.section-list-item').remove(); };
    });
    listEl.querySelectorAll('.btn-list-up').forEach(btn => {
      btn.onclick = () => {
        const item = btn.closest('.section-list-item');
        const prev = item.previousElementSibling;
        if (prev) listEl.insertBefore(item, prev);
      };
    });
    listEl.querySelectorAll('.btn-list-down').forEach(btn => {
      btn.onclick = () => {
        const item = btn.closest('.section-list-item');
        const next = item.nextElementSibling;
        if (next) listEl.insertBefore(next, item);
      };
    });
  }
  bindItemButtons();

  panelEl.querySelector(`#blk-list-add-${def.list.key}`).addEventListener('click', () => {
    const idx = listEl.children.length;
    listEl.insertAdjacentHTML('beforeend', buildListItemHtml(def.list, {}, idx, eventOptions));
    bindItemButtons();
  });
}

function renderBlockForm(block, eventOptions) {
  const type = block?.type || '';
  if (!type) return '';
  const def = TYPE_DEFS[type];
  const data = block || {};
  const scalarHtml = def.fields.map(f => buildScalarFieldHtml(f, data)).join('');
  const listHtml = def.list ? buildListHtml(def.list, data[def.list.key], eventOptions) : '';
  const imagePreview = type === 'image' ? '<div id="img-existing-preview"></div>' : '';

  return `
    <input type="hidden" id="block-type" value="${type}">
    <div class="field" style="flex-direction:row;align-items:center;gap:10px;margin-bottom:14px">
      <span>Visible sur le site</span>
      <label class="toggle">
        <input type="checkbox" id="block-visible" ${data.visible !== false ? 'checked' : ''}>
        <span class="toggle-track"></span>
      </label>
    </div>
    ${scalarHtml}
    ${imagePreview}
    ${listHtml}`;
}

function mountRichEditorsForType(panelEl, def, data) {
  panelEl.richEditors = {};
  def.fields.filter(f => f.kind === 'textarea').forEach(f => {
    ['fr', 'zh'].forEach(lang => {
      const mount = panelEl.querySelector(`#blk-${f.key}-${lang}-mount`);
      const value = data?.[`${f.key}_${lang}`] || '';
      panelEl.richEditors[`${f.key}_${lang}`] = mountRichEditor(mount, value);
    });
  });
}

function attachImagePreview(panelEl, imageUrl) {
  if (!imageUrl) return;
  const container = panelEl.querySelector('#img-existing-preview');
  if (!container) return;
  const img = document.createElement('img');
  img.className = 'image-preview';
  img.src = imageUrl;
  container.appendChild(img);
}

async function openBlockPanel(id, allBlocks, audience) {
  const block = id ? allBlocks.find(b => b.id === id) : null;
  const isNew = !block;
  const filtered = allBlocks.filter(b => (b.audience || 'invite') === audience);

  let eventOptions = [];
  try {
    const snap = await getDocs(query(collection(db, 'events'), orderBy('order')));
    eventOptions = snap.docs.map(d => {
      const ev = d.data();
      return { value: d.id, label: ev.title_fr || ev.title_zh || d.id };
    });
  } catch (e) {
    console.warn('Could not load events for block panel', e);
  }

  const overlay = document.createElement('div');
  overlay.className = 'panel-overlay';
  const panelEl = document.createElement('div');
  panelEl.className = 'panel';

  panelEl.innerHTML = `
    <div class="panel-header">
      <h3>${isNew ? 'Nouveau bloc' : 'Modifier le bloc'}</h3>
      <button class="btn-icon" id="panel-close" aria-label="Fermer">✕</button>
    </div>
    <div class="panel-body" id="panel-body">
      ${isNew ? renderTypeSelector(audience) : renderBlockForm(block, eventOptions)}
      <p id="block-error" class="login-error" hidden></p>
    </div>
    <div class="panel-footer">
      <button class="btn-primary" id="panel-save" ${isNew ? 'disabled' : ''}>${isNew ? 'Créer' : 'Enregistrer'}</button>
      <button class="btn-secondary" id="panel-cancel">Annuler</button>
    </div>`;

  function isSaving() { return !!panelEl.querySelector('#panel-save')?.disabled; }
  function close() { teardown(); overlay.remove(); panelEl.remove(); renderBlocksTab(); }
  function closeUnlessSaving() { if (!isSaving()) close(); }
  const teardown = mountPanel(overlay, panelEl, closeUnlessSaving);
  panelEl.querySelector('#panel-close').addEventListener('click', closeUnlessSaving);
  panelEl.querySelector('#panel-cancel').addEventListener('click', closeUnlessSaving);
  overlay.addEventListener('click', closeUnlessSaving);

  if (isNew) {
    panelEl.querySelectorAll('.type-card').forEach(card => {
      card.addEventListener('click', () => {
        panelEl.querySelectorAll('.type-card').forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        const bodyEl = panelEl.querySelector('#panel-body');
        bodyEl.innerHTML =
          renderBlockForm({ type: card.dataset.type, visible: true }, eventOptions);
        const errEl = document.createElement('p');
        errEl.id = 'block-error';
        errEl.className = 'login-error';
        errEl.hidden = true;
        bodyEl.appendChild(errEl);
        panelEl.querySelector('#panel-save').disabled = false;
        attachListHandlers(panelEl, TYPE_DEFS[card.dataset.type], eventOptions);
        mountRichEditorsForType(panelEl, TYPE_DEFS[card.dataset.type], { visible: true });
      });
    });
  } else {
    attachImagePreview(panelEl, block?.image_url);
    attachListHandlers(panelEl, TYPE_DEFS[block.type], eventOptions);
    mountRichEditorsForType(panelEl, TYPE_DEFS[block.type], block);
  }

  panelEl.querySelector('#panel-save').addEventListener('click', async () => {
    const saveBtn = panelEl.querySelector('#panel-save');
    const errorEl = panelEl.querySelector('#block-error');
    errorEl.hidden = true;
    saveBtn.disabled = true;
    saveBtn.textContent = isNew ? 'Création…' : 'Enregistrement…';
    try {
      await saveBlock(id, filtered, panelEl, audience);
      close();
    } catch (err) {
      console.error(err);
      errorEl.textContent = `Erreur : ${err.message}`;
      errorEl.hidden = false;
      saveBtn.disabled = false;
      saveBtn.textContent = isNew ? 'Créer' : 'Enregistrer';
    }
  });
}

async function saveBlock(id, filteredBlocks, panelEl, audience) {
  const type = panelEl.querySelector('#block-type')?.value;
  if (!type) throw new Error('no-type');
  const def = TYPE_DEFS[type];
  const now = new Date().toISOString();

  const data = {
    type,
    visible: panelEl.querySelector('#block-visible')?.checked ?? true,
    audience,
    updatedAt: now,
  };

  def.fields.forEach(f => {
    if (f.kind === 'url' || f.kind === 'plain' || f.kind === 'select') {
      data[f.key] = panelEl.querySelector(`#blk-${f.key}`)?.value || '';
    } else if (f.kind === 'textarea') {
      ['fr', 'zh'].forEach(lang => {
        const editor = panelEl.richEditors?.[`${f.key}_${lang}`];
        if (!editor) throw new Error(`missing rich editor for ${f.key}_${lang}`);
        data[`${f.key}_${lang}`] = sanitizeHtml(editor.getHtml());
      });
    } else {
      data[`${f.key}_fr`] = panelEl.querySelector(`#blk-${f.key}-fr`)?.value || '';
      data[`${f.key}_zh`] = panelEl.querySelector(`#blk-${f.key}-zh`)?.value || '';
    }
  });
  if (def.list) {
    data[def.list.key] = readListFromPanel(panelEl, def.list);
  }

  if (id) {
    await updateDoc(doc(db, 'blocks', id), data);
  } else {
    const maxOrder = filteredBlocks.length ? Math.max(...filteredBlocks.map(b => b.order ?? 0)) : 0;
    await addDoc(blocksCol, { ...data, order: maxOrder + 1, createdAt: now });
  }
}
