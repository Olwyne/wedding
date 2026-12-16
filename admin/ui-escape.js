// Échappement HTML partagé : couvre aussi les guillemets, car les valeurs
// sont souvent placées dans des attributs (value="…", data-id="…").
export function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
