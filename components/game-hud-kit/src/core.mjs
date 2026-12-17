// Headless helpers for official/game-hud-kit: where the components drawer links point,
// and the rows it lists. No DOM here, so Node tests cover every link the drawer can show.

const DEFAULT_SITE = 'sukisuki.ai';
// The site serves zh-Hant without a prefix; the guide site serves en without one.
const SITE_PREFIXED = ['zh-Hans', 'en', 'ja', 'ko'];
const GUIDE_PREFIXED = ['zh-Hant', 'zh-Hans', 'ja', 'ko'];
const LOCALES = ['zh-Hant', 'zh-Hans', 'en', 'ja', 'ko'];

/**
 * The site a card runs under. A card page is served from c<card>.<site>; the site and its
 * www. and play. hosts map to themselves; anything else (a local preview) uses the default.
 */
export function siteOf(hostname = '') {
  const host = String(hostname).toLowerCase().replace(/\.$/, '');
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) || /^\d+(\.\d+){3}$/.test(host) || /(^|\.)(localhost|local|test)$/.test(host)) return DEFAULT_SITE;
  const sandbox = /^c[a-z0-9-]+\.(.+\..+)$/.exec(host);
  if (sandbox) return sandbox[1];
  const known = /^(?:www|play)\.(.+\..+)$/.exec(host);
  return known ? known[1] : host;
}

const localeOf = (locale) => (LOCALES.includes(locale) ? locale : 'zh-Hant');

/** The component's page on the site, in the player's language. */
export function componentUrl(id, { hostname, locale } = {}) {
  const [source, name] = String(id).split('/');
  if (!name || !/^(official|community)$/.test(source)) throw new TypeError('Component ids look like official/<name>');
  const lang = localeOf(locale);
  const prefix = SITE_PREFIXED.includes(lang) ? `/${lang}` : '';
  return `https://${siteOf(hostname)}${prefix}/games/components/${source}/${name}`;
}

/** The guide for making game cards, on the site's CLI documentation host. */
export function guideUrl({ hostname, locale, path = 'guides/games/' } = {}) {
  const lang = localeOf(locale);
  const prefix = GUIDE_PREFIXED.includes(lang) ? `/${lang}` : '';
  return `https://cli.${siteOf(hostname)}${prefix}/${String(path).replace(/^\/+/, '')}`;
}

export const installCommand = (id) => `hearthroom component add ${id}`;

/**
 * Drawer rows from the card's list: [{ id, name, role, installCmd? }]. Rows keep the
 * card's order; a repeated id keeps its first row.
 */
export function drawerItems(components, { hostname, locale } = {}) {
  if (!Array.isArray(components)) throw new TypeError('components must be an array');
  const seen = new Set();
  const rows = [];
  for (const item of components) {
    if (!item || typeof item.id !== 'string' || seen.has(item.id)) continue;
    seen.add(item.id);
    rows.push({
      id: item.id,
      name: String(item.name ?? item.id),
      role: String(item.role ?? ''),
      command: typeof item.installCmd === 'string' && item.installCmd ? item.installCmd : installCommand(item.id),
      href: componentUrl(item.id, { hostname, locale }),
    });
  }
  return rows;
}

/** Copy text to the clipboard; resolves false when the browser refuses, so the UI can offer selection. */
export async function copyText(text, clipboard = globalThis.navigator?.clipboard) {
  try {
    if (!clipboard?.writeText) return false;
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
