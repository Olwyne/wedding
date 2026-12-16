# Event-Linked Places Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow each place in the `infos` block to be linked to one or more events, showing only to guests invited to those events.

**Architecture:** Add `eventIds: string[]` to each place object in Firestore. Frontend filters places against `state.assignedEventIds`. Admin renders event checkboxes per place item, loaded from Firestore on panel open.

**Tech Stack:** Vanilla JS (ES modules), Firebase Firestore, no build step

## Global Constraints

- No build step — changes take effect on page reload
- ES module imports at top of each file
- `escapeHtml()` must be used for all user-generated string interpolated into HTML
- Firestore `places` array is stored as-is inside the `blocks` document (sub-array, not sub-collection)
- No TypeScript — plain JS only

---

### Task 1: Frontend — filter places by `eventIds`

**Files:**
- Modify: `script.js` (function `buildInfosBlock`, lines ~551–563)

**Interfaces:**
- Consumes: `state.assignedEventIds: string[]` (already on state, populated in `loadGuestData`)
- Consumes: `p.eventIds: string[] | undefined` on each place object from Firestore
- Produces: nothing new — places missing from DOM when filtered out

- [ ] **Step 1: Add filter in `buildInfosBlock`**

In `script.js`, find the line:
```js
(block.places || []).forEach(p => {
```

Replace it with:
```js
(block.places || []).filter(p => {
  const ids = Array.isArray(p.eventIds) ? p.eventIds : [];
  return ids.length === 0 || ids.some(id => state.assignedEventIds.includes(id));
}).forEach(p => {
```

- [ ] **Step 2: Manual smoke test (no eventIds set)**

Open the site with a guest token. Infos block must still show all places (no eventIds set yet → all pass the filter).

- [ ] **Step 3: Commit**

```bash
rtk git add script.js && rtk git commit -m "feat: filter infos places by assignedEventIds"
```

---

### Task 2: Admin — event checkboxes on place items

**Files:**
- Modify: `admin/blocks.js`
  - `TYPE_DEFS.infos.list.itemFields` — add `eventIds` field with `kind: 'event-checkboxes'`
  - `buildListItemHtml(listDef, item, idx, eventOptions)` — handle `kind: 'event-checkboxes'`
  - `buildListHtml(listDef, items, eventOptions)` — thread `eventOptions` through
  - `renderBlockForm(block, eventOptions)` — thread `eventOptions` through
  - `readListFromPanel(panelEl, listDef)` — collect checked boxes into `eventIds` array
  - `attachListHandlers(panelEl, def, eventOptions)` — pass `eventOptions` to new-item HTML
  - `openBlockPanel(id, allBlocks, audience)` — make async, load events, pass `eventOptions`

**Interfaces:**
- `eventOptions: Array<{ value: string, label: string }>` — event id + display label, loaded from Firestore `events` collection ordered by `order`
- Produces: each place saved with `eventIds: string[]` (empty array = visible to all)

- [ ] **Step 1: Add `eventIds` field to infos itemFields**

In `admin/blocks.js`, find:
```js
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
    ] } },
```

Replace with:
```js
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
```

- [ ] **Step 2: Update `buildListItemHtml` to render checkboxes**

Find:
```js
function buildListItemHtml(listDef, item, idx) {
  const fields = listDef.itemFields.map(f => `
      <label class="field">
        <span>${escapeHtml(f.label)}</span>
        <input class="list-item-field" data-field="${f.key}" value="${escapeHtml(item?.[f.key] || '')}">
      </label>`).join('');
  return `
    <div class="section-list-item" data-idx="${idx}">
      <button type="button" class="btn-icon btn-remove-item">✕</button>
      ${fields}
    </div>`;
}
```

Replace with:
```js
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
      <button type="button" class="btn-icon btn-remove-item">✕</button>
      ${fields}
    </div>`;
}
```

- [ ] **Step 3: Thread `eventOptions` through `buildListHtml` and `renderBlockForm`**

Find:
```js
function buildListHtml(listDef, items) {
  const rows = (items || []).map((item, idx) => buildListItemHtml(listDef, item, idx)).join('');
```

Replace with:
```js
function buildListHtml(listDef, items, eventOptions) {
  const rows = (items || []).map((item, idx) => buildListItemHtml(listDef, item, idx, eventOptions)).join('');
```

Find:
```js
function renderBlockForm(block) {
  const type = block?.type || '';
  if (!type) return '';
  const def = TYPE_DEFS[type];
  const data = block || {};
  const scalarHtml = def.fields.map(f => buildScalarFieldHtml(f, data)).join('');
  const listHtml = def.list ? buildListHtml(def.list, data[def.list.key]) : '';
```

Replace with:
```js
function renderBlockForm(block, eventOptions) {
  const type = block?.type || '';
  if (!type) return '';
  const def = TYPE_DEFS[type];
  const data = block || {};
  const scalarHtml = def.fields.map(f => buildScalarFieldHtml(f, data)).join('');
  const listHtml = def.list ? buildListHtml(def.list, data[def.list.key], eventOptions) : '';
```

- [ ] **Step 4: Update `readListFromPanel` to collect checkboxes**

Find:
```js
function readListFromPanel(panelEl, listDef) {
  const items = [];
  panelEl.querySelectorAll(`#blk-list-${listDef.key} .section-list-item`).forEach(row => {
    const item = {};
    row.querySelectorAll('.list-item-field').forEach(input => {
      item[input.dataset.field] = input.value;
    });
    items.push(item);
  });
  return items;
}
```

Replace with:
```js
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
```

- [ ] **Step 5: Update `attachListHandlers` to pass `eventOptions` to new items**

Find:
```js
function attachListHandlers(panelEl, def) {
  if (!def.list) return;
  const listEl = panelEl.querySelector(`#blk-list-${def.list.key}`);

  function bindRemoveButtons() {
    listEl.querySelectorAll('.btn-remove-item').forEach(btn => {
      btn.onclick = () => { btn.closest('.section-list-item').remove(); };
    });
  }
  bindRemoveButtons();

  panelEl.querySelector(`#blk-list-add-${def.list.key}`).addEventListener('click', () => {
    const idx = listEl.children.length;
    listEl.insertAdjacentHTML('beforeend', buildListItemHtml(def.list, {}, idx));
    bindRemoveButtons();
  });
}
```

Replace with:
```js
function attachListHandlers(panelEl, def, eventOptions) {
  if (!def.list) return;
  const listEl = panelEl.querySelector(`#blk-list-${def.list.key}`);

  function bindRemoveButtons() {
    listEl.querySelectorAll('.btn-remove-item').forEach(btn => {
      btn.onclick = () => { btn.closest('.section-list-item').remove(); };
    });
  }
  bindRemoveButtons();

  panelEl.querySelector(`#blk-list-add-${def.list.key}`).addEventListener('click', () => {
    const idx = listEl.children.length;
    listEl.insertAdjacentHTML('beforeend', buildListItemHtml(def.list, {}, idx, eventOptions));
    bindRemoveButtons();
  });
}
```

- [ ] **Step 6: Make `openBlockPanel` async, load events, pass `eventOptions`**

Find:
```js
function openBlockPanel(id, allBlocks, audience) {
  const block = id ? allBlocks.find(b => b.id === id) : null;
  const isNew = !block;
  const filtered = allBlocks.filter(b => (b.audience || 'invite') === audience);

  const overlay = document.createElement('div');
  overlay.className = 'panel-overlay';
  const panelEl = document.createElement('div');
  panelEl.className = 'panel';

  panelEl.innerHTML = `
    <div class="panel-header">
      <h3>${isNew ? 'Nouveau bloc' : 'Modifier le bloc'}</h3>
      <button class="btn-icon" id="panel-close">✕</button>
    </div>
    <div class="panel-body" id="panel-body">
      ${isNew ? renderTypeSelector(audience) : renderBlockForm(block)}
      <p id="block-error" class="login-error" hidden></p>
    </div>
    <div class="panel-footer">
      <button class="btn-primary" id="panel-save" ${isNew ? 'disabled' : ''}>${isNew ? 'Créer' : 'Enregistrer'}</button>
      <button class="btn-secondary" id="panel-cancel">Annuler</button>
    </div>`;

  document.body.appendChild(overlay);
  document.body.appendChild(panelEl);

  function isSaving() { return !!panelEl.querySelector('#panel-save')?.disabled; }
  function close() { overlay.remove(); panelEl.remove(); renderBlocksTab(); }
  panelEl.querySelector('#panel-close').addEventListener('click', () => { if (!isSaving()) close(); });
  panelEl.querySelector('#panel-cancel').addEventListener('click', () => { if (!isSaving()) close(); });
  overlay.addEventListener('click', () => { if (!isSaving()) close(); });

  if (isNew) {
    panelEl.querySelectorAll('.type-card').forEach(card => {
      card.addEventListener('click', () => {
        panelEl.querySelectorAll('.type-card').forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        panelEl.querySelector('#panel-body').innerHTML =
          renderBlockForm({ type: card.dataset.type, visible: true });
        panelEl.querySelector('#panel-save').disabled = false;
        attachListHandlers(panelEl, TYPE_DEFS[card.dataset.type]);
        mountRichEditorsForType(panelEl, TYPE_DEFS[card.dataset.type], { visible: true });
      });
    });
  } else {
    attachImagePreview(panelEl, block?.image_url);
    attachListHandlers(panelEl, TYPE_DEFS[block.type]);
    mountRichEditorsForType(panelEl, TYPE_DEFS[block.type], block);
  }
```

Replace with:
```js
async function openBlockPanel(id, allBlocks, audience) {
  const block = id ? allBlocks.find(b => b.id === id) : null;
  const isNew = !block;
  const filtered = allBlocks.filter(b => (b.audience || 'invite') === audience);

  let eventOptions = [];
  try {
    const snap = await getDocs(query(collection(db, 'events'), orderBy('order')));
    eventOptions = snap.docs.map(d => {
      const ev = d.data();
      const label = ev.title_fr || ev.title_zh || d.id;
      return { value: d.id, label };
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
      <button class="btn-icon" id="panel-close">✕</button>
    </div>
    <div class="panel-body" id="panel-body">
      ${isNew ? renderTypeSelector(audience) : renderBlockForm(block, eventOptions)}
      <p id="block-error" class="login-error" hidden></p>
    </div>
    <div class="panel-footer">
      <button class="btn-primary" id="panel-save" ${isNew ? 'disabled' : ''}>${isNew ? 'Créer' : 'Enregistrer'}</button>
      <button class="btn-secondary" id="panel-cancel">Annuler</button>
    </div>`;

  document.body.appendChild(overlay);
  document.body.appendChild(panelEl);

  function isSaving() { return !!panelEl.querySelector('#panel-save')?.disabled; }
  function close() { overlay.remove(); panelEl.remove(); renderBlocksTab(); }
  panelEl.querySelector('#panel-close').addEventListener('click', () => { if (!isSaving()) close(); });
  panelEl.querySelector('#panel-cancel').addEventListener('click', () => { if (!isSaving()) close(); });
  overlay.addEventListener('click', () => { if (!isSaving()) close(); });

  if (isNew) {
    panelEl.querySelectorAll('.type-card').forEach(card => {
      card.addEventListener('click', () => {
        panelEl.querySelectorAll('.type-card').forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        panelEl.querySelector('#panel-body').innerHTML =
          renderBlockForm({ type: card.dataset.type, visible: true }, eventOptions);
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
```

- [ ] **Step 7: Verify `query` and `orderBy` are already imported**

Check top of `admin/blocks.js`:
```js
import {
  collection, getDocs, doc, addDoc, updateDoc, deleteDoc,
  query, orderBy, writeBatch
} from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
```

`query`, `orderBy`, `collection`, `getDocs` are all already imported. No change needed.

- [ ] **Step 8: Manual test in admin**

1. Open admin → Blocs → open the `infos` block
2. Each place item now shows a "Événements liés" section with one checkbox per event
3. Check one or more events for a place → Save
4. Re-open the block → checkboxes are still checked ✓
5. Add a new place via "+ Ajouter un item" → checkboxes appear for the new item ✓

- [ ] **Step 9: End-to-end test on the site**

1. In admin, link place A to event X; leave place B unlinked
2. Open site with guest token for a guest whose `assignedEventIds` includes event X → both places visible ✓
3. Open site with guest token for a guest whose `assignedEventIds` does NOT include event X → only place B visible ✓
4. Open site with guest token for a guest with no assignedEvents → only place B visible ✓

- [ ] **Step 10: Commit**

```bash
rtk git add admin/blocks.js && rtk git commit -m "feat: event-linked places in infos block admin"
```
