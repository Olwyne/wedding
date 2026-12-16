// Shared "⋮" row-action menu. Items keep their own classes so each page's existing handlers still bind to them.
const DOTS = '<svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14" aria-hidden="true"><circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/></svg>';

/** items: [{ cls, label, attrs?, danger? }] — attrs is a raw, already-escaped attribute string. */
export function actionMenu(items) {
  return `
    <div class="action-menu-wrap">
      <button type="button" class="btn-icon action-menu-btn" aria-label="Actions" aria-haspopup="menu">${DOTS}</button>
      <div class="action-menu" hidden>
        ${items.map(i => `<button type="button" class="action-menu-item ${i.danger ? 'action-menu-item-danger ' : ''}${i.cls}" ${i.attrs || ''}>${i.label}</button>`).join('')}
      </div>
    </div>`;
}

function closeAll() {
  document.querySelectorAll('.action-menu').forEach(m => { m.hidden = true; });
}

// Fixed positioning so the menu is never clipped by a scrolling table wrapper.
function place(menu, btn) {
  const r = btn.getBoundingClientRect();
  menu.style.position = 'fixed';
  menu.style.right = 'auto';
  const h = menu.offsetHeight;
  const top = r.bottom + 6 + h > window.innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6;
  menu.style.top = `${top}px`;
  menu.style.left = `${Math.max(8, r.right - menu.offsetWidth)}px`;
}

document.addEventListener('click', e => {
  const btn = e.target.closest('.action-menu-btn');
  const menu = btn?.nextElementSibling;
  const wasOpen = menu && !menu.hidden;
  closeAll();
  if (menu && !wasOpen) { menu.hidden = false; place(menu, btn); }
});
window.addEventListener('scroll', closeAll, true);
window.addEventListener('resize', closeAll);
