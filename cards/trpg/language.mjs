import messages from './messages.json' with { type: 'json' };
export { messages };

export function localize(value) {
  const tag = String(value || 'zh-Hant')
    .toLowerCase()
    .replaceAll('_', '-');
  const locale = tag.startsWith('zh')
    ? /-(hans|cn|sg)(-|$)/.test(tag)
      ? 'zh-Hans'
      : 'zh-Hant'
    : ['ja', 'ko'].includes(tag.split('-')[0])
      ? tag.split('-')[0]
      : 'en';
  const selected = messages[locale],
    number = new Intl.NumberFormat(locale);
  function t(key, args = {}) {
    return selected.ui[key].replace(/\{(\w+)\}/g, (_, name) =>
      typeof args[name] === 'number' ? number.format(args[name]) : args[name],
    );
  }
  return { locale, ...selected, t };
}
