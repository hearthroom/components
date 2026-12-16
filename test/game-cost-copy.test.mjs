// Regression guard for ui.md §2.2 & §3: none of the five official game cards may
// display pre-turn estimates, credit caps, result-charge amounts, or "free" tags.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const readJson = (rel) => JSON.parse(read(rel));

const FORBIDDEN_COPY = /預估\s*\{?n|预估\s*\{?n|最多\s*\{?(?:n|max)|上限\s*\{?(?:n|max)|實扣\s*\{?n|实扣\s*\{?n|扣了\s*\{?n|約\s*\{?n|约\s*\{?n|查看預估|查看预估|重新估算|重新估價|重新估价|·\s*(?:免費|免费|不扣積分|不扣积分|free|無料|무료)|（免費）|（免费）|\(free\)/i;

test('five official cards strip estimate/cap/free/result-charge copy across all five locales', () => {
  for (const [card, file] of [
    ['architect', 'cards/architect/src/messages.json'],
    ['salvage', 'cards/salvage/copy.json'],
    ['trpg', 'cards/trpg/messages.json'],
    ['werewolf', 'cards/werewolf/copy.json'],
  ]) {
    const doc = readJson(file);
    for (const [locale, bundle] of Object.entries(doc)) {
      const ui = bundle.ui || bundle;
      const cardMeta = bundle.card || bundle;
      if (typeof cardMeta.howToPlay === 'string') {
        assert.doesNotMatch(cardMeta.howToPlay, /確認積分|确认积分|預估積分|预估积分|先看預估|先看预估|Confirm the credits|Check the estimated credits|都免費|都免费|are free/i, `${card}.${locale}.howToPlay`);
      }
      for (const [key, val] of Object.entries(ui)) {
        if (typeof val !== 'string') continue;
        assert.doesNotMatch(val, FORBIDDEN_COPY, `${card}.${locale}.${key}: ${val}`);
      }
    }
  }
  const harbor = read('cards/harbor/launch.mjs');
  assert.doesNotMatch(harbor, /預估 \$\{|最多 \$\{|扣了 \$\{|credits charged|About \$\{n\} credits/i);
  assert.equal(existsSync(join(ROOT, 'components/template-harbor/media/quote.webp')), false, 'quote.webp removed');
});
