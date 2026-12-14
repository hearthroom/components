import { trpg, skills, scenes, outcomes, weakness, check, walkable } from './game.mjs';
import { tabletop } from './scene.mjs';
import { offer, recover } from './quote.mjs';
import css from './style.mjs';

const manifest = /*hr:manifest*/ { version: 1, assets: {} } /*/hr:manifest*/;
const sdk = window.sdk;

// [文案] Traditional Chinese draft. No model text goes into the markup.
const names = {
  might: '武力',
  voice: '口才',
  wit: '歪腦筋',
  great: '大成功',
  pass: '成功',
  miss: '失敗',
  fumble: '大失敗',
  tower: '瞭望台',
  guard: '骷髏守衛',
  chest: '寶箱',
  merchant: '商人',
  mist: '毒霧',
  bridge: '危橋',
  boss: '魔王祭壇',
  fire: '火坑',
  path: '石板路',
  well: '水井',
  wall: '岩牆',
  hatch: '地下暗門',
};
const lines = [
  '骷髏守著城門。請上前決鬥……你手上那瓶是什麼？',
  '橋要塌了！你打算怎麼帶商人過河？',
  '塔頂傳來求救聲。先說好，這裡沒有電梯。',
  '魔王升起祭壇。拜託，給我一場像樣的決戰。',
];
const prompts = [
  '我向骷髏守衛推銷生骨鈣片',
  '我徵收過橋費，拿來雇一艘船',
  '我請霧把人送下來',
  '我跟魔王交換工作一天',
];
const effects = {
  fire: '踩到火坑，失去一顆心',
  chest: '拿到一次護身符',
  merchant: '多一張加分貼紙',
  tower: '下一幕會看見弱點',
  bridge: '橋塌了，獲得兩步',
  mist: '這一幕難度加二',
  hatch: '暗門把你送到城門前',
};
const markup = `
<section class="sheet">
  <header><div><b>主持人快瘋了</b><small></small></div><span class="hearts"></span><button class="rules" aria-expanded="false">玩法</button></header>
  <div class="view"><div class="playfield"></div></div>
  <div class="hint"></div>
  <div class="panel">
    <div class="voice">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="47" fill="#203548" stroke="#ad7546" stroke-width="4"/>
        <path fill="#ddd8c6" d="M24 40Q9 55 20 65L13 73L35 75L50 96L72 77L85 75L80 66Q89 51 76 39"/>
        <path fill="#ffc38f" d="M26 45Q48 36 74 43L70 65Q46 80 30 65Z"/>
        <path fill="#624586" stroke="#342649" stroke-width="3" d="M17 42L28 34L50 3L78 14L66 19L72 33L87 43Q49 51 17 42Z"/>
        <path d="M26 35Q53 42 73 34" fill="none" stroke="#ebb458" stroke-width="5"/>
        <path fill="#ffdb75" d="M47 21L52 30L61 33L52 37L47 45L42 37L33 33L42 30Z"/>
        <path d="M32 49L45 53M55 53L68 49" stroke="#432338" stroke-width="4"/>
        <path fill="#432338" d="M35 55h6v7h-6zM59 55h6v7h-6zM44 77Q49 62 56 77Z"/>
        <path fill="#fff3dc" d="M50 62Q36 60 22 74Q39 77 50 68Q62 77 78 74Q67 60 50 62"/>
        <path fill="#82ecf5" d="M76 45Q64 65 76 64Q87 65 76 45"/>
      </svg>
      <div><b>主持人</b><div class="say" role="status"></div></div>
    </div>
    <div class="planning">
      <input aria-label="寫下行動，最多六十字" maxlength="60" autocomplete="off">
      <div class="strip"><span></span><button>武力 +3</button><button>口才 +3</button><button>歪腦筋 +3</button></div>
    </div>
    <button class="restore" hidden>重讀存檔</button>
    <button class="secondary" hidden>偷看另外三張</button>
    <div class="peek"></div>
    <button class="primary" disabled>鋪桌中…</button>
    <div class="ledger" role="status"></div>
  </div>
  <div class="help" hidden>
    <p>四幕成功兩次、保住至少一顆心就贏。每幕可走三步，點亮起的鄰格移動，也可以原地行動。宣告按鈕會列出這次的報價，按下才會花點數。</p>
    <p>每張貼紙只用一次，猜中主持人選的項目就加三。骰點加分達到難度就成功。擲到 20 多一張貼紙，擲到 1 大失敗扣一顆心。護身符可把一次大失敗改為失敗。</p>
    <p>找商人拿貼紙、開寶箱拿護身符、上塔看下一幕弱點。踏上危橋可以多走兩步，橋會塌。避開火坑和毒霧，踩火扣一顆心，霧讓本幕難度加二。</p>
  </div>
</section>`;

async function open(root) {
  const style = document.createElement('style');
  style.textContent = css;
  root.innerHTML = markup;
  root.append(style);
  const find = (sel) => root.querySelector(sel);
  const host = find('.playfield'),
    say = find('.say'),
    hint = find('.hint'),
    input = find('input');
  const primary = find('.primary'),
    peek = find('.peek'),
    more = find('.secondary'),
    ledger = find('.ledger');
  const stickers = [...root.querySelectorAll('.strip button')];
  const load = (key) => import(manifest.assets[key].url);
  const [{ createGame }, { createBarrier }] = await Promise.all([load('core'), load('barrier')]);
  const game = createGame(trpg, sdk, { assetManifest: manifest });
  let adapter,
    ready = false,
    busy = false,
    flying = false,
    restoring = false,
    missing = false,
    recovery = false,
    review = false;
  let ticket = null,
    timer,
    expiry,
    revision = 0,
    queued = Promise.resolve(),
    notice = '',
    route = 0;
  const scene = tabletop({ move, roll, landed });
  const barrier = createBarrier({
    sdk,
    game,
    root,
    mount: async () => {
      await adapter.mount(host, game);
      flying = false;
      draw();
    },
    unmount: () => adapter?.unmount(),
  });
  if (barrier.blocked) return;
  const { THREE, createThreeAdapter } = await load('engine/three');
  adapter = createThreeAdapter({ THREE, sdk, scene });
  const blocked = () => !ready || busy || flying || restoring || missing || recovery || barrier.blocked;

  function invalidate() {
    clearTimeout(timer);
    clearTimeout(expiry);
    revision++;
    ticket = null;
    primary.disabled = true;
  }
  function quote() {
    invalidate();
    if (blocked() || game.state.phase !== 'plan') return;
    const action = input.value.trim(),
      version = revision;
    if (!action) {
      primary.textContent = '先寫下你的行動';
      return;
    }
    if (!game.capabilities.saves) {
      primary.textContent = '無法存檔，請重新開啟遊戲';
      return;
    }
    primary.textContent = '估算點數中…';
    timer = setTimeout(() => {
      // Core holds one proposed quote. Serialize plans so an old response
      // cannot overwrite a newer, visible offer.
      queued = queued.then(async () => {
        if (version !== revision) return;
        try {
          const next = await offer(game, action);
          if (version !== revision) return;
          if (!next.valid(input.value.trim())) throw new Error('Expired');
          ticket = next;
          primary.textContent =
            '宣告行動 · ' +
            (next.expected == null ? '' : '約 ' + next.expected + ' 點，') +
            '最多 ' +
            next.max +
            ' 點';
          primary.disabled = false;
          if (next.expires)
            expiry = setTimeout(
              () => {
                if (version === revision) quote();
              },
              Math.min(2147483647, Math.max(1, Date.parse(next.expires) - Date.now())),
            );
        } catch {
          if (version !== revision) return;
          primary.textContent = '報價失敗，重新估算';
          primary.disabled = false;
        }
      });
    }, 450);
  }

  function draw() {
    if (flying) {
      primary.disabled = true;
      primary.textContent = '擲骰中…';
      say.textContent = '讓骰子來決定。';
      return;
    }
    const s = game.state;
    const plan = !restoring && s.phase === 'plan' && !missing && !recovery;
    find('small').textContent = '第 ' + s.act + ' 幕 · ' + scenes[s.act - 1] + '　成功 ' + s.wins + (s.wins >= 2 ? ' 次 ✓' : '/2');
    find('.hearts').textContent = '♥'.repeat(s.hp) + '♡'.repeat(3 - s.hp);
    find('.hearts').setAttribute('aria-label', '剩下 ' + s.hp + ' 顆心');
    find('.planning').hidden = !plan;
    find('.voice').classList.toggle('busy', busy);
    input.disabled = blocked();
    more.hidden = restoring || s.phase !== 'reveal' || flying || missing || recovery;
    peek.textContent = '';
    primary.disabled = blocked();
    if (!ready) return;
    find('.restore').hidden = !missing || restoring;
    if (restoring) {
      say.textContent = '正在讀取這段對話的存檔…';
      hint.textContent = '棋局暫停';
      primary.textContent = '讀取中…';
    } else if (missing || recovery) {
      say.textContent = missing
        ? '還沒讀到這段對話的存檔。可再讀一次，或開新的一局。'
        : '扣點還沒確認，請先查看主持人紀錄。放棄這次宣告不會退款。';
      hint.textContent = '棋局暫停';
      primary.textContent = missing ? '開新的一局' : '放棄這次宣告，不重送';
      primary.disabled = busy;
    } else if (busy) {
      say.textContent = '等一下……這段我得重寫。';
      primary.textContent = '主持人正在寫四張牌…';
    } else if (plan) {
      say.textContent = lines[s.act - 1];
      hint.textContent = [
        notice || '紅帽是你，點亮格走路',
        '剩 ' + s.steps + ' 步',
        s.shield ? '護身符' : '',
        s.penalty ? '難度 +2' : '',
        weakness(s) ? '弱點 ' + names[weakness(s)] + ' +2' : '',
      ]
        .filter(Boolean)
        .join(' · ');
      input.placeholder = '例如，' + prompts[s.act - 1];
      find('.strip').hidden = !s.stickers;
      find('.strip span').textContent = '貼紙 ×' + s.stickers;
      stickers.forEach((b, i) => b.setAttribute('aria-pressed', String(s.sticker === skills[i])));
      quote();
    } else if (s.phase === 'throw') {
      const c = check(s);
      hint.textContent = notice || '往上甩骰子，或點下方按鈕';
      say.textContent =
        '四張都寫好了。考你' + names[c.skill] + '，難度 ' + c.difficulty + '，加分 ' + c.bonus + '。';
      primary.textContent = '擲骰子 · 免費';
    } else {
      const r = s.last;
      if (s.phase === 'end') {
        hint.textContent = '最後一顆心掉進火坑了';
        say.textContent = '冒險結束。這回連我都救不了你。';
      } else {
        const card = r.hand[r.outcome];
        hint.textContent =
          names[r.outcome] +
          ' · 骰到 ' +
          r.face +
          ' + ' +
          r.bonus +
          ' ／ 難度 ' +
          r.difficulty +
          ' · ' +
          names[card.block] +
          (r.protectedRoll ? ' · 護身符生效' : '');
        say.textContent = card.line + (r.rescue ? ' 暗門打開，直通祭壇！' : '');
        more.textContent = review ? '收起另外三張' : '偷看另外三張';
        if (review)
          peek.textContent = outcomes
            .filter((k) => k !== r.outcome)
            .map((k) => names[k] + ' · ' + r.hand[k].line + '（' + names[r.hand[k].block] + '）')
            .join('\n');
      }
      primary.textContent = s.over ? (s.over === 'won' ? '你贏了！' : '挑戰失敗') + ' · 再玩一局' : '翻到下一幕';
    }
  }

  function move(to) {
    const s = game.state;
    if (blocked() || !Number.isInteger(to) || to < 0 || to > 24 || s.phase !== 'plan') return;
    if (!walkable(s, to)) {
      hint.textContent = names[s.board[to]] + ' · ' + (s.steps ? '請點亮起的鄰格' : '步數用完了，寫下行動吧');
      return;
    }
    notice = effects[s.board[to]] || '來到' + names[s.board[to]];
    if (game.dispatch('move', { to }).ok && game.state.over) save();
  }
  function roll(outside) {
    if (blocked() || game.state.phase !== 'throw') return;
    flying = true;
    if (!outside && !game.dispatch('roll', {}).ok) {
      flying = false;
      draw();
      return;
    }
    scene.toss(outside, game.state.last?.face);
    draw();
    if (!outside) save();
  }
  function landed(outside) {
    flying = false;
    notice = outside ? '掉到桌外了！撿回來重甩，不花點數。' : '';
    draw();
  }
  function save() {
    const at = route;
    game.save
      .checkpoint()
      .catch(() => null)
      .then((r) => {
        if (at === route && !r?.ok) ledger.textContent += ' 進度未存，請先別離開。';
      });
  }
  function receipt(result) {
    if (!result) return;
    const row = result.rows.at(-1);
    recovery = !row || row.settled !== true || result.charged == null || row.status === 'unknown';
    ledger.textContent = recovery
      ? '扣點未確認，請查看主持人紀錄。'
      : (row.status === 'fallback'
          ? '主持人的牌沒寫好，改用備用牌。'
          : row.status === 'applied'
            ? ''
            : '這次沒完成，請重新確認報價。') +
        '這次扣了 ' +
        result.charged +
        ' 點。';
    if (game.state.phase === 'throw') input.value = '';
  }
  async function run(task) {
    const at = route;
    busy = true;
    invalidate();
    draw();
    try {
      const result = await task();
      if (at === route) receipt(result);
    } catch (error) {
      if (at === route && error?.code === 'INSUFFICIENT') {
        try {
          await game.turn.cancel();
        } catch {
          recovery = true;
        }
        ledger.textContent = '點數不足，未送出。補足點數後請重新確認報價。';
      } else if (at === route) {
        recovery = true;
        ledger.textContent = '扣點未確認，請查看主持人紀錄。';
      }
    } finally {
      busy = false;
      draw();
    }
  }
  primary.onclick = () => {
    if (!ready || busy || flying || restoring) return;
    const s = game.state;
    if (recovery)
      return run(async () => {
        const at = route;
        await game.turn.cancel();
        if (at === route) {
          recovery = false;
          ledger.textContent = '未重送。上次扣點請查看主持人紀錄。';
        }
        return null;
      });
    if (missing || s.over) {
      missing = false;
      notice = '';
      input.value = '';
      ledger.textContent = '';
      review = false;
      if (game.save.startNew()) save();
    } else if (s.phase === 'plan') {
      const confirmed = ticket;
      if (!confirmed?.valid(input.value.trim())) return quote();
      notice = '';
      return run(() => confirmed.run(input.value.trim()));
    } else if (s.phase === 'throw') roll(false);
    else {
      review = false;
      notice = '';
      game.dispatch('next', {});
    }
  };
  find('.restore').onclick = async () => {
    if (restoring || busy) return;
    restoring = true;
    draw();
    await game.save.restore();
  };
  input.oninput = quote;
  stickers.forEach(
    (b, i) =>
      (b.onclick = () => {
        if (!blocked()) game.dispatch('sticker', { skill: skills[i] });
      }),
  );
  more.onclick = () => {
    review = !review;
    draw();
  };
  find('.rules').onclick = () => {
    const help = find('.help');
    help.hidden = !help.hidden;
    find('.rules').setAttribute('aria-expanded', String(!help.hidden));
    if (!help.hidden) help.scrollIntoView({ block: 'nearest' });
  };
  game.on('state:change', (e) => {
    if (e.reason === 'restore') {
      restoring = false;
      missing = false;
      notice = '';
      review = false;
      flying = false;
      input.value = '';
    }
    draw();
  });
  for (const event of ['conversation:switch', 'back'])
    sdk.on(event, () => {
      route++;
      invalidate();
      flying = false;
      restoring = true;
      missing = false;
      recovery = false;
      input.value = '';
      ledger.textContent = '';
      review = false;
      draw();
    });
  sdk.on('dispose', () => {
    ready = false;
    invalidate();
    barrier.dispose();
  });
  game.on('save:missing', () => {
    restoring = false;
    if (ready) {
      missing = true;
      draw();
    }
  });
  const restored = await game.save.restore();
  if (!restored && game.save.slots().length) missing = true;
  await adapter.mount(host, game);
  barrier.mounted();
  ready = true;
  if (missing) draw();
  else await run(() => recover(game, sdk));
}

if (sdk?.stage) {
  sdk.stage.open('full');
  const root = document.createElement('div');
  root.className = 'trpg';
  sdk.stage.el().replaceChildren(root);
  open(root).catch(() => {
    root.textContent = '遊戲沒有載入成功，請重新整理再試。';
  });
}
