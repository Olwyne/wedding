// Pure catering maths (no Firebase import, so it can be tested in Node).

// shortcut: the two meals are hardcoded to the « Déjeuner » (resto) and « Soirée » (soiree) events,
// and the next-day lunch is ignored on purpose; make this configurable if the event ids change.
export const MEAL_SLOTS = [
  { key: 'lunch', label: 'Déjeuner · midi', eventId: 'resto', vendorField: 'mealsLunch' },
  { key: 'evening', label: 'Soirée · vin d’honneur + dîner', eventId: 'soiree', vendorField: 'mealsEvening' },
];

const statusOf = g => (g.rsvp?.status === 'confirmed' || g.rsvp?.status === 'declined' ? g.rsvp.status : 'pending');

// Per meal: confirmed guests (RSVP counts), couple, vendor meals, and pending guests (invited max).
export function computeCatering(guests, vendors, couple) {
  return MEAL_SLOTS.map(slot => {
    let adults = 0, children = 0, pendingAdults = 0, pendingChildren = 0;
    guests.forEach(g => {
      const status = statusOf(g);
      if (status === 'confirmed' && g.rsvp.confirmedEvents?.[slot.eventId]) {
        adults += g.rsvp.adults ?? 0;
        children += g.rsvp.children ?? 0;
      } else if (status === 'pending' && (g.assignedEvents || []).includes(slot.eventId)) {
        pendingAdults += g.maxAdults ?? 1;
        pendingChildren += g.maxChildren ?? 0;
      }
    });
    // Candidates and rejected vendors are not on site on the day, so they get no meal.
    const vendorMeals = vendors
      .filter(v => v.status !== 'candidat' && v.status !== 'rejected')
      .reduce((sum, v) => sum + (Number(v[slot.vendorField]) || 0), 0);
    const confirmedTotal = couple + adults + children + vendorMeals;
    return {
      ...slot, couple, adults, children, vendorMeals, confirmedTotal,
      pendingAdults, pendingChildren,
      potentialTotal: confirmedTotal + pendingAdults + pendingChildren,
    };
  });
}

export const DIET_CATEGORIES = [
  ['Végétarien', /v[ée]g[ée]tarien|vegetarian|végé|素食/i],
  ['Vegan', /vegan|v[ée]g[ée]tal/i],
  ['Sans gluten', /gluten|c[œo]liaque|麸质/i],
  ['Sans lactose / lait', /lactose|laitage|produits? laitiers|\blait\b|乳/i],
  ['Sans porc / halal / casher', /porc|halal|casher|kasher|cacher|猪/i],
  ['Fruits à coque / arachide', /arachide|cacahu|noix|noisette|amande|pistache|花生|坚果/i],
  ['Fruits de mer / poisson', /crustac|fruits? de mer|poisson|crevette|mollusque|海鲜|鱼/i],
  ['Œuf', /(^|[^a-zà-ÿ])(œufs?|oeufs?)/i],
];
export const DIET_OTHER = 'Autre';

const NO_DIET = /^(non?|rien|aucune?|ras|n\/a|none|no|-|—|无|没有)\.?$/i;

export function dietCategories(text) {
  const cats = DIET_CATEGORIES.filter(([, re]) => re.test(text)).map(([label]) => label);
  return cats.length ? cats : [DIET_OTHER];
}

// One entry per confirmed RSVP that declared something. The diet is free text for the whole party,
// so counts are « réponses », not individual people.
export function collectDiets(guests) {
  const diets = [];
  guests.forEach(g => {
    if (statusOf(g) !== 'confirmed') return;
    const diet = (g.rsvp.diet || '').trim();
    if (!diet || NO_DIET.test(diet)) return;
    diets.push({
      name: g.rsvp.name || g.name || '',
      adults: g.rsvp.adults ?? 0,
      children: g.rsvp.children ?? 0,
      diet,
      categories: dietCategories(diet),
      slots: MEAL_SLOTS.filter(s => g.rsvp.confirmedEvents?.[s.eventId]).map(s => s.key),
    });
  });
  return diets.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
}

export function countByCategory(diets) {
  const counts = new Map();
  diets.forEach(d => d.categories.forEach(c => counts.set(c, (counts.get(c) || 0) + 1)));
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}
