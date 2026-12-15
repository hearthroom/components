import catalog from './copy.json' with { type: 'json' };

export function language(value) {
  const code = String(value || '')
    .toLowerCase()
    .replaceAll('_', '-');
  if (/^zh(?:-|$)/.test(code)) return /-(hans|cn|sg)(-|$)/.test(code) ? 'zh-Hans' : 'zh-Hant';
  return ['en', 'ja', 'ko'].find((id) => code === id || code.startsWith(id + '-')) || 'zh-Hant';
}
export const dictionary = (value) => catalog[language(value)];
export function format(template, data) {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(data[key]));
}
