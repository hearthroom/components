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
  function waitMessage(reason) {
    if (!['PAUSED', 'RATE_LIMITED'].includes(reason?.code ?? reason?.error)) return '';
    const seconds = Math.ceil(Number(reason.data?.retryAfter ?? reason.retryAfter));
    const hint = Number.isSafeInteger(seconds) && seconds > 0 ? t('waitSeconds', { seconds }) : t('tryLater');
    const separator = locale === 'en' || locale === 'ko' ? ' ' : '';
    return t('unavailable') + separator + hint;
  }
  return { locale, ...selected, t, waitMessage };
}
