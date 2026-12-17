import { initAuth } from './auth.js?v=2';
import { renderDashboardTab } from './dashboard.js?v=12';
import { renderBlocksTab } from './blocks.js?v=16';
import { renderGuestsTab } from './guests.js?v=29';
import { renderTablesTab } from './tables.js?v=6';
import { renderVendorsTab } from './vendors.js?v=21';
import { renderBudgetTab } from './budget.js?v=24';
import { renderEventsTab } from './events.js?v=10';
import { renderDayOfTab } from './dayof.js?v=16';
import { renderTodoTab } from './todo.js?v=13';
import { renderCalendarTab } from './calendar.js?v=4';
import { renderUsersTab } from './users.js?v=11';
import { renderSettingsTab } from './settings.js?v=5';
import { renderProfileTab } from './profile.js?v=1';
import { renderHistoryTab } from './history.js?v=2';
import { renderWitnessesTab } from './witnesses.js?v=7';
import { renderCatererTab } from './caterer.js?v=3';
import { canRead } from './permissions.js?v=2';
import { SECTIONS as PERM_SECTIONS } from './sections-registry.js?v=3';

const RENDER_BY_ID = {
  blocks: renderBlocksTab,
  vendors: renderVendorsTab,
  budget: renderBudgetTab,
  guests: renderGuestsTab,
  tables: renderTablesTab,
  witnesses: renderWitnessesTab,
  events: renderEventsTab,
  dayof: renderDayOfTab,
  todo: renderTodoTab,
  calendar: renderCalendarTab,
  users: renderUsersTab,
  settings: renderSettingsTab,
  history: renderHistoryTab,
};

const NAV_SECTIONS = {
  dashboard: { title: 'Accueil', render: renderDashboardTab },
};
NAV_SECTIONS.profile = { title: 'Mon espace', render: renderProfileTab };
// Read-only summary: no permission of its own, gated on reading guests (see updateNavVisibility).
NAV_SECTIONS.caterer = { title: 'Traiteur', render: renderCatererTab };
PERM_SECTIONS.forEach(s => {
  NAV_SECTIONS[s.id] = { title: s.label, render: RENDER_BY_ID[s.id] };
});

const SLUG_BY_SECTION = { dashboard: 'dashboard', blocks: 'content', vendors: 'vendors', budget: 'budget', guests: 'guest', tables: 'tables', witnesses: 'witnesses', events: 'events', dayof: 'dayof', caterer: 'caterer', todo: 'todo', calendar: 'calendar', users: 'users', history: 'history', settings: 'settings', profile: 'espace' };
const SECTION_BY_SLUG = Object.fromEntries(Object.entries(SLUG_BY_SECTION).map(([section, slug]) => [slug, section]));

function sectionFromPath() {
  const slug = location.pathname.replace(/^\/admin\/?/, '').replace(/\/$/, '');
  return SECTION_BY_SLUG[slug] || 'dashboard';
}

function updateNavVisibility() {
  PERM_SECTIONS.forEach(s => {
    const btn = document.querySelector(`.nav-item[data-section="${s.id}"]`);
    if (btn) btn.hidden = !canRead(s.id);
  });
  document.querySelector('.nav-item[data-section="caterer"]').hidden = !canRead('guests');
  // Hide a group label when every nav-item that follows it (up to the next
  // label) is hidden, so a reduced-permission user never sees an empty
  // section heading with nothing underneath it.
  document.querySelectorAll('.nav-group-label').forEach(label => {
    let sibling = label.nextElementSibling;
    let hasVisible = false;
    while (sibling && !sibling.classList.contains('nav-group-label')) {
      if (sibling.classList.contains('nav-item') && !sibling.hidden) { hasVisible = true; break; }
      sibling = sibling.nextElementSibling;
    }
    label.hidden = !hasVisible;
  });
}

function switchToSection(section, { push = true } = {}) {
  if (!NAV_SECTIONS[section]) section = 'dashboard';
  document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
  document.querySelector(`.nav-item[data-section="${section}"]`)?.classList.add('active');
  document.querySelectorAll('.tab-panel').forEach(p => { p.hidden = true; });
  document.getElementById('tab-' + section).hidden = false;
  document.getElementById('section-title').textContent = NAV_SECTIONS[section].title;
  NAV_SECTIONS[section].render().catch(err => console.error(err));

  const url = `/admin/${SLUG_BY_SECTION[section]}/`;
  if (push && location.pathname !== url) history.pushState({ section }, '', url);
}

function initNav() {
  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => switchToSection(btn.dataset.section));
  });
  window.addEventListener('popstate', () => switchToSection(sectionFromPath(), { push: false }));
}

initNav();
initAuth({
  onSignedIn: async (user) => {
    updateNavVisibility();
    switchToSection(sectionFromPath(), { push: false });
  },
  onSignedOut: () => {},
});
