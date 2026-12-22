// The language the page speaks, and the one sentence it needs before the page itself is up. Every
// other sentence is in text.mjs.
export const LOAD_FAILED = {
  'zh-Hant': '遊戲無法載入，請重新整理。',
  'zh-Hans': '游戏无法加载，请刷新重试。',
  en: "The game couldn't load. Refresh to try again.",
  ja: 'ゲームを読み込めませんでした。再読み込みしてください。',
  ko: '게임을 불러오지 못했어요. 새로고침해 주세요.',
};

export function wolfLocale(raw) {
  const v = String(raw || '').toLowerCase();
  if (v.startsWith('zh')) return /hans|cn|sg/.test(v) ? 'zh-Hans' : 'zh-Hant';
  if (v.startsWith('ja')) return 'ja';
  if (v.startsWith('ko')) return 'ko';
  return 'en';
}
