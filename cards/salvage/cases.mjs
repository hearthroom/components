import translations from './copy.json' with { type: 'json' };
export { translations };
export const cases = translations['zh-Hant'].cases;
export const decoys = translations['zh-Hant'].decoys.map((d) => [d.places, d.acts]);
export function language(locale = '') {
  if (/^zh/i.test(locale)) return /hans|cn|sg/i.test(locale) ? 'zh-Hans' : 'zh-Hant';
  return locale.toLowerCase().match(/^(ko|en|ja)/)?.[1] ?? 'zh-Hant';
}
export function forLocale(lang) {
  return {
    ...translations[lang],
    context: lang === 'zh-Hant' ? 'hero' : 'hero_' + lang.toLowerCase().replace('-', '_'),
  };
}
// Canonical labels in the command log stay independent of the viewing locale.
export function translate(lang, id, name) {
  const local = translations[lang];
  for (const group of ['surface', 'clue', 'gold']) {
    const i = cases[id][group].indexOf(name);
    if (i >= 0) return local.cases[id][group][i];
  }
  for (const field of ['act', 'place']) if (name === cases[id][field]) return local.cases[id][field];
  for (const field of ['acts', 'places']) {
    const i = translations['zh-Hant'].decoys[id][field].indexOf(name);
    if (i >= 0) return local.decoys[id][field][i];
  }
  return name;
}
export const format = (template, fields) => template.replace(/\{(\w+)\}/g, (_, key) => fields[key]);
export const icons = [
  ['glove', 'cloth', 'rock'],
  ['leaf', 'cloth', 'coil'],
  ['card', 'boot', 'purse'],
  ['pot', 'cloth', 'leaf'],
  ['glass', 'rock', 'card'],
  ['coil', 'cloth', 'glass'],
  ['glass', 'leaf', 'glove'],
  ['leaf', 'bell', 'pot'],
  ['spoon', 'glass', 'glove'],
  ['leaf', 'glass', 'cloth'],
];
