import messages from './messages.json' with { type: 'json' };
export function language(raw) {
  const code = String(raw || 'zh-Hant').toLowerCase();
  if (code.startsWith('zh')) return /hans|cn|sg/.test(code) ? 'zh-Hans' : 'zh-Hant';
  return ['en', 'ko', 'ja'].find((k) => code.startsWith(k)) || 'en';
}
export const locale = language(globalThis.window?.sdk?.user?.get?.()?.locale);
export const strings = messages[locale];
export function t(key, params = {}) {
  return strings[key].replace(/\{(\w+)\}/g, (_, name) => params[name]);
}
export function translated(s, key) {
  const base = messages['zh-Hant'];
  const value = s[key];
  // Localize stored cues at display time. Never quote a v1 model reaction as a board fact.
  if (key === 'line' && s.index && s.phase !== 'report' && (s.idle || s.stats.turns)) {
    const { flip, frantic, idle } = strings.actionLines;
    if (s.idle) return idle[s.reactions.chaos === 'exit' ? 1 : 0];
    if (value === base.spike) return strings.spike;
    if (s.stats.turns >= 20) return idle[1];
    if (value === s.reactions.defy) return frantic[value === 'dungeon' ? 1 : 0];
    return flip[value === 'floor' ? 0 : 1];
  }
  if (!s.index) {
    // The tutorial's fixed promise was worded differently in v1 saves.
    if (key === 'promise') return strings.promise;
    for (const k of ['line', 'sign', 'spike']) if (value === base[k]) return strings[k];
    for (const k of Object.keys(base.reactions)) if (value === base.reactions[k]) return strings.reactions[k];
    if (key === 'line' && s.grudge && !s.stats.turns && !s.idle) return t('grudge', s.grudge);
  }
  if (key === 'line' && value === base.spike) return strings.spike;
  if (key === 'sign' && value === base.chaosSign) return strings.chaosSign;
  if (s.offline) {
    if (s.phase === 'report') return strings.closing;
    for (const k of Object.keys(base.substitute))
      if (value === base.substitute[k]) return strings.substitute[k];
  }
  return value;
}

export function boast(text, lang = locale) {
  const [open, close] = { en: [' “', '”'], ko: [' ‘', '’'], 'zh-Hans': ['“', '”'] }[lang] || ['「', '」'];
  return messages[lang].vow + open + text + close;
}
