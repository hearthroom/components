import { guild, names, props, room, evidence, moving, alive } from './game.mjs';
import { guildScene, colors } from './scene.mjs';
import { planHearing, hearingSession } from './hearing.mjs';
import { style } from './style.mjs';

// prettier-ignore
const MANIFEST = /*hr:manifest*/{version:1,assets:{}}; /*/hr:manifest*/
// prettier-ignore
const ENGINE = /*hr:engine*/'phaser'; /*/hr:engine*/
const sdk = window.sdk;
function node(tag, cls = '', value) {
  const el = document.createElement(tag);
  el.className = cls;
  if (value != null) el.textContent = value;
  return el;
}
function group(cls, ...children) {
  const el = node('div', cls);
  el.append(...children);
  return el;
}
function button(label, act, cls = '') {
  const b = node('button', cls, label);
  b.type = 'button';
  b.onclick = act;
  return b;
}
const strong = (label, act) => button(label, act, 'strong');
const hint = (line) => node('p', 'hint', line);
const title = (line) => node('h2', '', line);
const label = (line) => node('div', 'eyebrow', line);
const asset = (k) => new URL(MANIFEST.assets[k].url, location.href).href;

// [文案] zh-Hant draft. All testimony, player text and receipts are rendered as text.
async function start(root) {
  if (ENGINE !== 'phaser') throw new Error('This card requires Phaser');
  const host = node('div', 'host'),
    side = node('div', 'side'),
    clock = node('div'),
    log = node('div', 'log');
  const spread = group('spread', group('board', host), log, side);
  const heading = group(
    'row',
    node('div', 'mark', '☾'),
    group('', node('h1', '', '公會停電三十秒'), node('p', 'sub', '兇手其實就是你')),
  );
  root.append(node('style', '', style), group('folio', group('head', heading, clock), spread));
  side.append(hint('管家正在點燈…'));

  const { createGame } = await import(asset('core'));
  const { createBarrier } = await import(asset('barrier'));
  const { game, execute, dismissOpen } = hearingSession(createGame, guild, sdk, { assetManifest: MANIFEST });
  let adapter;
  const mount = async () => adapter.mount(host, game);
  const barrier = createBarrier({
    sdk,
    game,
    root,
    mount,
    unmount: () => adapter?.unmount(),
    needs: ['contexts'],
  });
  if (barrier.blocked) return;
  let busy = '',
    notice = '',
    quote = null,
    target = '',
    lie = '',
    generation = 0,
    missing = false,
    uncertain = false;
  let navigating = false,
    unconfirmedOpen = false;
  let receipts = [],
    ready = false,
    lastPhase = '',
    lastDrop = -1;
  const Phaser = (await import(asset('engine/phaser'))).default;
  const { createPhaserAdapter } = await import(asset('engine/adapter'));
  const active = () =>
    ready && !busy && !uncertain && !missing && !barrier.blocked && sdk.stage.visible() && !document.hidden;
  adapter = createPhaserAdapter({
    Phaser,
    sdk,
    scene: guildScene(active),
    config: { type: Phaser.CANVAS, audio: { noAudio: true }, backgroundColor: '#100f1c' },
  });

  function clearPage() {
    generation++;
    navigating = false;
    unconfirmedOpen = false;
    busy = '';
    notice = '';
    quote = null;
    target = '';
    lie = '';
    receipts = [];
    uncertain = false;
    missing = false;
    lastPhase = '';
    lastDrop = -1;
  }
  function restart() {
    if (busy || uncertain) return;
    clearPage();
    game.save.startNew();
    draw();
    root.scrollTop = 0;
  }
  function changeChat() {
    clearPage();
    navigating = true;
    busy = '正在查找這段對話的存檔…';
    side.replaceChildren(hint(busy));
    log.replaceChildren();
    clock.replaceChildren();
  }
  for (const event of ['conversation:switch', 'back']) sdk.on(event, changeChat);
  sdk.on('dispose', () => {
    ready = false;
    generation++;
    barrier.dispose();
  });
  game.on('save:missing', () => {
    if (!navigating) return;
    navigating = false;
    missing = true;
    busy = '';
    draw();
  });
  game.on('state:change', (event) => {
    if (event.reason === 'restore' && navigating) {
      navigating = false;
      busy = '';
      missing = false;
      void reconcile();
      return;
    }
    if (!busy) draw();
  });
  function report(result) {
    if (result?.unconfirmedOpen) {
      uncertain = true;
      unconfirmedOpen = true;
      notice = '上一次未取得額度保留結果。請核對餘額與分頁紀錄，放棄這次發言後才能重新估價。';
      return;
    }
    if (result?.refused) {
      notice =
        result.refused === 'EXPIRED'
          ? '報價已過期，這次沒有送出。請重新估價並確認。'
          : '點數不足，這次沒有送出。補足餘額後請重新估價。';
      return;
    }
    const row = result?.rows?.at(-1);
    if (!row) return;
    const confirmed = row.settled === true && Number.isFinite(row.charged);
    uncertain = !confirmed || row.status === 'unknown';
    const status =
      {
        applied: '已發言',
        fallback: '發言無效，改讀目擊原文，懷疑不變',
        stopped: '已停止',
        failed: '未完成',
      }[row.status] || '待核對';
    receipts.push(
      (names[row.step] || '全桌') +
        ' · ' +
        status +
        ' · ' +
        (confirmed ? '扣 ' + row.charged + ' 點' : '請查分頁紀錄'),
    );
    if (uncertain) notice = '尚未確認扣點。請先查分頁紀錄，再核對這一回合。';
    else if (['failed', 'stopped'].includes(row.status))
      notice = '這一步沒有完成，請檢查餘額與模型後重新估價。';
    else {
      lie = '';
      target = '';
      notice = row.status === 'fallback' ? '這次沒有有效發言，改讀目擊原文。' : '';
    }
  }
  async function dismiss() {
    const token = generation;
    busy = '正在放棄未確認的發言…';
    draw();
    try {
      await dismissOpen();
      if (token !== generation) return;
      uncertain = false;
      unconfirmedOpen = false;
      notice = '已放棄這次發言。額度以帳戶紀錄為準。';
    } catch {
      if (token === generation) notice = '未能核對進度，請稍後再試。';
    } finally {
      if (token === generation) {
        busy = '';
        draw();
      }
    }
  }
  async function reconcile() {
    const token = generation;
    busy = '正在核對上次發言…';
    draw();
    try {
      const result = await execute();
      if (token !== generation) return;
      uncertain = false;
      unconfirmedOpen = false;
      notice = '';
      report(result);
    } catch {
      if (token === generation) {
        uncertain = true;
        notice = '還沒核對完。請稍後再查這次發言。';
      }
    } finally {
      if (token === generation) {
        busy = '';
        draw();
      }
    }
  }
  async function ask(id) {
    if (busy || quote || uncertain) return;
    const token = generation;
    busy = '正在核對存檔與報價…';
    notice = '';
    draw();
    try {
      const plan = await planHearing(game, id, lie.trim());
      if (token !== generation) return;
      if (plan.steps.every((item) => item.ok) && Number.isSafeInteger(plan.maxCharge) && plan.maxCharge > 0)
        quote = plan;
      else notice = '無法取得報價，這次沒有送出。請檢查模型和餘額再試。';
    } catch {
      if (token === generation) notice = '無法確認存檔或報價，這次沒有送出。請稍後再試。';
    } finally {
      if (token === generation) {
        busy = '';
        draw();
      }
    }
  }
  async function confirm() {
    if (busy || !quote || uncertain) return;
    const agreed = quote,
      token = generation;
    quote = null;
    busy = '正在記錄發言，存檔繁忙時可能要等一分鐘…';
    draw();
    try {
      const result = await execute(agreed);
      if (token === generation) report(result);
    } catch {
      if (token === generation) {
        uncertain = true;
        notice = '未能確認發言結果。請查分頁紀錄，再核對這一回合。';
      }
    } finally {
      if (token === generation) {
        busy = '';
        draw();
      }
    }
  }
  function choices(s, plant) {
    const box = group('choices');
    for (const id of alive(s)) {
      const b = button('', () => {
        if (plant) game.dispatch('plant', { who: id });
        else {
          target = id;
          draw();
        }
      });
      const name = node('div', '', names[id]);
      name.style.color = colors[id];
      b.append(name);
      if (plant) b.append(node('div', '', props[id]));
      else b.setAttribute('aria-pressed', String(id === target));
      box.append(b);
    }
    return box;
  }
  function testimony(s) {
    log.replaceChildren();
    const records = s.minutes.filter((m) => m.round === s.round);
    for (const m of records) {
      for (const { who, line, pick } of m.lines) {
        const tag = label(names[who] + '  ／  ' + (m.lines.length > 1 ? '全桌發言' : '點名對質'));
        tag.style.color = colors[who];
        log.append(group('entry', tag, node('p', '', line), hint(evidence(s, who, pick))));
      }
      const changes = Object.entries(m.changes)
        .filter(([, n]) => n)
        .map(([k, n]) => names[k] + (n > 0 ? ' +' : ' ') + n);
      log.append(hint(changes.join('　') || '懷疑不變'));
    }
    if (!records.length) {
      log.append(label('目擊紀錄  ／  第 ' + s.round + ' 夜'));
      for (const who of alive(s)) {
        const notes = s.book[who].flatMap((e, i) => (e.round === s.round ? [hint(evidence(s, who, i))] : []));
        log.append(group('entry stack', ...notes));
      }
    }
    log.scrollTop = records.length > 1 ? log.scrollHeight : 0;
  }
  function scores(s) {
    const meter = group('scores');
    for (const [id, name] of Object.entries(names)) {
      const n = s.scores[id],
        gone = s.out.includes(id);
      const cell = group(
        'person',
        node('b', '', gone ? '出局' : n),
        node('div', 'track'),
        node('span', '', name),
      );
      cell.style.setProperty('--id', gone ? '#b2a5b0' : colors[id]);
      cell.style.setProperty('--score', (gone ? 0 : n * 10) + '%');
      meter.append(cell);
    }
    return group('panel stack scoreboard', label('懷疑值  ／  最高者出局，同分先抓你'), meter);
  }
  function talk(s, body) {
    const table = s.phase === 'table';
    if (!table && !alive(s).includes(target)) target = alive(s)[0];
    if (quote) {
      if (!table) body.append(hint('對' + names[target] + '說「' + lie + '」'));
      const price = quote.expectedCharge == null ? '最多 ' + quote.maxCharge : '約 ' + quote.expectedCharge;
      body.append(
        hint('本次最多扣 ' + quote.maxCharge + ' 點，實扣依模型用量。'),
        strong((table ? '全桌發言' : '點名' + names[target]) + ' · ' + price + ' 點', confirm),
        button('取消', () => {
          quote = null;
          draw();
        }),
      );
    } else if (table) {
      body.append(
        hint('全桌作證後，可點名兩次替自己辯解。每次發言前都能先看報價。'),
        strong('敲鐘開會 · 查看報價', () => ask('table')),
      );
    } else {
      const input = node('input');
      input.type = 'text';
      input.maxLength = 80;
      input.placeholder = '編一句謊話，替自己脫身';
      input.value = lie;
      input.setAttribute('aria-label', '你的辯詞');
      const send = strong('對' + names[target] + '說 · 查看報價', () => ask(target));
      send.disabled = !lie.trim();
      input.oninput = () => {
        lie = input.value;
        send.disabled = !lie.trim();
      };
      body.append(choices(s, false), input, send);
    }
  }
  function draw() {
    if (barrier.blocked) return;
    if (busy || uncertain) {
      lastPhase = '';
      const box = group('panel stack', label('公會議事廳'), hint(busy || notice));
      box.setAttribute('role', 'status');
      if (!busy)
        box.append(
          unconfirmedOpen ? strong('已核對，放棄這次發言', dismiss) : strong('核對上次發言', reconcile),
        );
      side.replaceChildren(box);
      return;
    }
    if (missing) {
      spread.classList.add('meeting');
      log.replaceChildren();
      clock.replaceChildren();
      side.replaceChildren(hint('找不到這段對話的存檔。要開新的一局嗎？'), strong('開新局', restart));
      return;
    }
    const s = game.state;
    const running = moving(s),
      meeting = !running && s.phase !== 'intro' && s.end !== 'locked';
    const time = running ? Math.ceil(s.left / 4) + ' 秒' : s.calls + ' / 6';
    clock.replaceChildren(
      node('div', 'timer ' + (s.lit.length && running ? 'danger' : 'gold'), time),
      hint(running ? room(s.at) : '發言進度'),
    );
    if (
      !busy &&
      running &&
      s.phase === lastPhase &&
      lastDrop === s.drops.length &&
      side.querySelector('.watch')
    ) {
      updateWatch(s);
      return;
    }
    if (lastPhase !== s.phase) root.scrollTop = 0;
    lastPhase = s.phase;
    lastDrop = s.drops.length;
    spread.classList.toggle('meeting', meeting);
    if (meeting) testimony(s);
    const body = group('panel stack');
    side.replaceChildren(body);
    if (s.phase === 'intro') {
      body.append(
        label('月蝕公會　◆　密令 01'),
        title('今晚，你是內鬼。'),
        node('p', '', '去左上角的書房偷走聖爵。停電後躲開燈光，把一件信物留在現場，嫁禍給別人。'),
        hint('兩輪會議都別被投出去。全局最多六次正常發言，估計約 115 點，依模型而異。每次由你確認。'),
        strong('潛入公會 · 不扣點', () => game.dispatch('enter', {})),
      );
    } else if (running) {
      if (s.phase === 'hunt')
        body.append(
          label('偷取聖爵'),
          title('點左上角的金杯'),
          hint('點地面移動。拿到聖爵才會停電，逾時管家就鎖門。'),
        );
      else {
        body.append(label('第 ' + s.round + ' 夜　／　停電中'), node('div', 'watch'));
        if (!s.drops.some((d) => d.round === s.round))
          body.append(hint('點一下，把信物留在腳下。書房最可疑，被看見反而會露餡。'), choices(s, true));
        else {
          const d = s.drops.at(-1);
          body.append(
            hint(
              room(d.at) +
                '留下了' +
                names[d.who] +
                '的' +
                props[d.who] +
                '。' +
                (d.seen.length ? '被看見了，你的懷疑 +2。' : '繼續躲開燈光。'),
            ),
          );
        }
      }
      if (s.phase === 'hunt') body.append(node('div', 'watch'));
      updateWatch(s);
    } else if (s.phase === 'interval') {
      body.append(
        label('第一次放逐'),
        title(names[s.out[0]] + '被關進地牢。'),
        hint('你暫時安全了。下次停電只有二十秒，換個地方再栽贓一次。'),
        strong('開始第二夜', () => game.dispatch('next', {})),
      );
    } else if (s.phase === 'end') {
      body.append(
        label('公會裁決'),
        title({ won: '你帶著聖爵溜走了。', lost: '你被關進了地牢。', locked: '管家鎖門了。' }[s.end]),
        hint(
          s.end === 'locked'
            ? '沒拿到聖爵，沒有呼叫幹部。'
            : '被放逐的人　' + s.out.map((id) => names[id]).join('、'),
        ),
        strong('再玩一局', restart),
      );
    } else {
      body.append(
        label('第 ' + s.round + ' 次會議'),
        title(s.phase === 'table' ? '燈亮了，誰看見你？' : '點名對質　' + (s.calls % 3) + ' / 2'),
      );
      const drop = s.drops.find((d) => d.round === s.round);
      if (drop) body.append(hint(room(drop.at) + '的失物　' + names[drop.who] + '的' + props[drop.who]));
      talk(s, body);
    }
    if (notice) body.append(node('div', 'notice', notice));
    if (s.phase !== 'intro' && s.end !== 'locked') side.append(scores(s));
    if (receipts.length) {
      const history = node('details', 'charges legend');
      history.append(node('summary', '', '本次開啟的扣點紀錄 · ' + receipts.length), ...receipts.map(hint));
      side.append(history);
    }
  }
  function updateWatch(s) {
    const watch = side.querySelector('.watch');
    const line =
      s.phase === 'hunt'
        ? '紅斗篷是你，先看清巡邏路線。'
        : s.lit.length
          ? s.lit.map((k) => names[k]).join('、') + '照到你了！'
          : '藏在暗處，點地面移動。';
    watch.textContent = line;
    watch.classList.toggle('danger', !!s.lit.length);
    if (s.phase === 'dark') side.querySelector('.scoreboard')?.replaceWith(scores(s));
  }
  await game.save.restore();

  await reconcile();
  await mount();
  ready = true;
  barrier.mounted();
}
if (sdk?.stage) {
  sdk.stage.open('full');
  const root = node('div', 'guild');
  root.tabIndex = -1;
  sdk.stage.el().replaceChildren(root);
  start(root).catch(() => root.replaceChildren(hint('公會暫時無法開啟。請重新整理頁面再試。')));
}
