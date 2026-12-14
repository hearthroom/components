import { portrait } from './art.mjs';
import { begin, daily, randomCase, cases, choices, grade, salvage } from './game.mjs';
import { sceneFor } from './scene.mjs';
import { cashier } from './payment.mjs';
import css from './style.mjs';

// [文案] Traditional Chinese draft. All runtime strings, including testimony,
// go into text nodes. Only the local illustration is inserted as SVG.
const labels = { miss: '沒戳中', graze: '擦邊', direct: '戳中' };
const hints = {
  miss: '兩座獎盃掉進中路，水流加快了。',
  graze: '追上綠色線索球，撈回來就能解鎖一格。',
  direct: '避開鐵盾，撈到金球就能解鎖兩格！',
};
const title = (s) =>
  s.won
    ? ['一鉤拆台的讀心判官', '專治嘴硬的首席審判官', 'ㄅ級分靈魂打撈王'][
        Math.min(2, s.rounds.filter((r) => r.hitLevel === 'direct').length)
      ]
    : ['深水摸魚仔', '勇者吹牛後援會會長', '差一步就破案'][s.unlocked];
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};
const div = (cls, text) => el('div', cls, text);
const button = (text, fn, cls = '') => {
  const b = el('button', cls, text);
  b.type = 'button';
  b.onclick = fn;
  return b;
};
const row = (...items) => {
  const d = div('row');
  d.append(...items);
  return d;
};

export async function play(sdk, manifest) {
  sdk.stage.open('full');
  const root = div('salvage'),
    sheet = div('sheet'),
    style = el('style', '', css);
  root.tabIndex = -1;
  root.lang = 'zh-Hant';
  const mast = div('mast'),
    talk = div('talk'),
    sea = div('sea'),
    host = div('floor');
  const clock = div('clock'),
    turn = div('turn'),
    panel = div('stack'),
    note = div('note');
  note.setAttribute('role', 'status');
  note.hidden = true;
  const say = (text) => {
    note.hidden = !text;
    note.textContent = text;
  };
  sea.append(host, clock, turn);
  sheet.append(mast, talk, sea, panel, note);
  root.append(style, sheet);
  sdk.stage.el().replaceChildren(root);
  say('正在潛入勇者的夢…');
  const load = (key) => import(new URL(manifest.assets[key].url, location.href).href);
  const [core, { createBarrier }] = await Promise.all(['core', 'barrier'].map(load));
  const seed = () => 'daily:' + daily(Date.now());
  const game = core.createGame(salvage, sdk, { assetManifest: manifest, seed: seed() });
  const cash = cashier(game.turn);
  let busy = true,
    missing = false,
    boot = true,
    obsolete = 0,
    timer,
    formVersion = 0;
  let action,
    finish,
    caseLabel,
    draft = '',
    selected = '',
    receipt = '',
    blocked = false;
  const available = () => game.capabilities.contexts && game.capabilities.saves;
  function resetForm() {
    clearTimeout(timer);
    formVersion++;
    cash.invalidate();
  }
  function draw(s) {
    resetForm();
    panel.replaceChildren();
    talk.replaceChildren();
    say(receipt);
    const c = cases[s.id],
      last = s.rounds.at(-1),
      level = grade(s);
    caseLabel =
      (s.mode === 'daily' ? (s.id === daily(Date.now()) ? '今日同題' : '先前案件') : '隨機挑戰') +
      '  #' +
      String(s.id + 1).padStart(2, '0');
    mast.replaceChildren(div('brand', '潛意識打撈員'), div('', caseLabel));
    const fishing = s.phase === 'pool' && !missing && available() && !blocked;
    sea.hidden = !fishing;
    sheet.className = 'sheet' + (fishing ? ' fishing' : '');
    talk.hidden = missing || !available() || blocked;
    if (missing) {
      panel.append(
        div('title', '這段對話沒有可用的存檔'),
        button('開始今天的案件', () => fresh(seed()), 'main'),
      );
      return;
    }
    if (!available()) {
      panel.append(
        div('title', '這裡還不能玩這張卡'),
        div('note', '勇者需要能回話和存檔。請回卡片頁確認遊玩環境。'),
      );
      return;
    }
    if (blocked) {
      panel.append(div('title', '這一問還在核對'), button('查看結算結果', recover, 'main'));
      return;
    }
    const face = div('face');
    face.innerHTML = portrait(s.phase === 'report' && s.won ? 'direct' : level);
    const bubble = div('bubble');
    bubble.append(
      el(
        'span',
        'who',
        level === 'direct' ? '勇者　不嘻嘻' : level === 'graze' ? '勇者　冒冷汗' : '勇者　嘻嘻',
      ),
      document.createTextNode(last?.line ?? c.boast),
    );
    talk.append(face, bubble);
    if (fishing) {
      clock.textContent = '20 秒';
      turn.textContent = '第 ' + (s.rounds.length + 1) + ' / 3 輪';
      const bag = div(
        'bag',
        s.bag.length
          ? '已撈起　' + s.bag.join('、')
          : level
            ? hints[level]
            : '三輪內撈證物，問出勇者真正的敗因。',
      );
      action = button('放鉤', () => ui.fire?.(), 'main');
      finish = button('拿去逼問', () => game.dispatch('finish', { ms: s.ready }));
      finish.hidden = !s.bag.length;
      panel.append(
        bag,
        row(action, finish),
        div('note', s.bag.length ? '再撈一件，或直接逼問。' : '看準虛線按放鉤。首鉤開始計時，避開獎盃。'),
      );
    } else if (s.phase === 'ask') question(s, c);
    else if (s.phase === 'reply') {
      panel.append(
        div('kicker', '第 ' + s.rounds.length + ' 問　·　' + labels[level]),
        div('title', s.rounds.length === 3 ? '三問已畢，該你判案了。' : '他提到了「' + last.name + '」'),
        div('note', s.rounds.length === 3 ? '依你撈回的線索，選出地點和敗因。' : hints[level]),
        button(
          s.rounds.length === 3 ? '填結案單' : '下水追查',
          () => {
            draft = '';
            selected = '';
            game.dispatch('next', {});
          },
          'main',
        ),
      );
    } else if (s.phase === 'solve') {
      const form = div('panel'),
        pick = {};
      const submit = button('揭曉真相', () => game.dispatch('solve', pick), 'main');
      submit.disabled = true;
      form.append(
        div('title', '結案單'),
        div('note', '解鎖 ' + s.unlocked + ' / 2 格。沒撈到的線索，對應的答案不會出現。'),
      );
      for (const [i, options] of choices(s).entries()) {
        const key = i ? 'act' : 'place',
          group = div('stack');
        form.append(div('kicker', i ? '做了什麼？' : '在哪裡？'), group);
        for (const value of options) {
          const b = button(value, () => {
            pick[key] = value;
            for (const other of group.children) other.setAttribute('aria-pressed', String(other === b));
            submit.disabled = !pick.place || !pick.act;
          });
          b.setAttribute('aria-pressed', 'false');
          group.append(b);
        }
      }
      form.append(submit);
      panel.append(form);
    } else if (s.phase === 'report') report(s, c);
    root.scrollTop = 0;
    for (const b of panel.querySelectorAll('button')) if (busy) b.disabled = true;
  }
  function question(s, c) {
    const form = div('panel'),
      evidence = div('row'),
      input = el('textarea', ''),
      price = div('note');
    const buy = button('輸入問句後估價', confirm, 'main'),
      refresh = button('重新估價', request);
    price.setAttribute('role', 'status');
    let quote;
    if (!s.bag.includes(selected)) selected = s.bag[0];
    input.setAttribute('aria-label', '逼問勇者，最多 50 字');
    input.rows = 2;
    input.value = draft;
    input.placeholder = '這件證物怎麼跟你說的不一樣？';
    const count = div('note');
    function edit() {
      resetForm();
      quote = null;
      buy.disabled = true;
      refresh.hidden = true;
      draft = input.value;
      const size = [...draft.trim()].length;
      count.textContent = size + ' / 50 字';
      price.textContent = '停筆後會用這句話估價，按逼問才會扣點。';
      buy.textContent = !size ? '先寫一句逼問' : size > 50 ? '請縮短到 50 字' : '估價中…';
      if (size && size <= 50 && !busy) timer = setTimeout(request, 750);
    }
    async function request() {
      resetForm();
      const current = formVersion;
      buy.disabled = true;
      refresh.hidden = true;
      buy.textContent = '估價中…';
      try {
        const q = await cash.price({ question: draft.trim(), evidence: selected });
        if (!q || current !== formVersion) return;
        quote = q;
        buy.disabled = false;
        buy.textContent =
          '逼問勇者 · ' +
          (q.expectedCharge == null ? '最多 ' + q.maxCharge : '約 ' + q.expectedCharge) +
          ' 點';
        price.textContent = '這一問最多預留 ' + q.maxCharge + ' 點，依實際用量扣點。';
      } catch {
        if (current !== formVersion) return;
        buy.textContent = '還沒估到點數';
        refresh.hidden = false;
        price.textContent = '估價失敗，問句還在。請確認連線後再試。';
      }
    }
    async function confirm() {
      if (busy || !quote || buy.disabled) return;
      if (quote.expiresAt && Date.parse(quote.expiresAt) <= Date.now()) return request();
      busy = true;
      for (const n of form.querySelectorAll('button,textarea')) n.disabled = true;
      buy.textContent = '勇者在想藉口…';
      await settle(() => cash.buy(quote));
    }
    for (const name of s.bag) {
      const b = button(name, () => {
        selected = name;
        for (const other of evidence.children) other.setAttribute('aria-pressed', String(b === other));
        edit();
      });
      b.setAttribute('aria-pressed', String(name === selected));
      evidence.append(b);
    }
    input.oninput = edit;
    input.disabled = busy;
    form.append(
      div('kicker', '第 ' + (s.rounds.length + 1) + ' 問　·　把證物拍上桌'),
      evidence,
      ...(s.rounds.length ? [div('note', '原供詞　' + c.boast)] : []),
      input,
      count,
      buy,
      price,
      refresh,
    );
    panel.append(form);
    edit();
  }
  function report(s, c) {
    const card = div('verdict'),
      marks = div('marks');
    for (const [i, r] of s.rounds.entries()) {
      const item = div('');
      item.append(el('b', '', '第 ' + (i + 1) + ' 問'), labels[r.hitLevel]);
      marks.append(item);
    }
    card.append(
      row(div('title', title(s)), div('stamp', s.won ? '破案' : '被唬了')),
      marks,
      div('', '你的判斷　' + s.pick.place + ' · ' + s.pick.act),
      div('truth', c.place + ' · ' + c.act),
      div('', c.truth),
    );
    const copy = button('複製戰報', async () => {
      let link = '';
      try {
        link = sdk.share.link();
      } catch {}
      const text = [
        '潛意識打撈員｜' + caseLabel,
        title(s),
        s.rounds.map((r) => labels[r.hitLevel]).join(' → '),
        '換你來拆穿勇者！',
        link,
      ]
        .join('\n')
        .trim();
      try {
        await navigator.clipboard.writeText(text);
        copy.textContent = '已複製';
      } catch {
        const area = el('textarea', '');
        area.value = text;
        area.readOnly = true;
        area.setAttribute('aria-label', '選取戰報以複製');
        copy.replaceWith(area);
        area.select();
      }
    });
    panel.append(
      card,
      row(
        copy,
        button('隨機再玩', () => fresh('random:' + randomCase(s.id, Math.random())), 'main'),
      ),
      div('note', '戰報不含謎底或你的問句。隨機題不計統計。'),
    );
    if (s.id !== daily(Date.now())) panel.append(button('挑戰今日同題', () => fresh(seed())));
  }
  async function fresh(key) {
    if (busy) return;
    missing = false;
    receipt = draft = selected = '';
    const token = obsolete;
    if (!(await begin(game, key)) && token === obsolete) say('新案件還沒存好，請先別離開頁面。');
  }
  async function settle(run) {
    const token = obsolete;
    try {
      const result = await run();
      if (token !== obsolete) return;
      const r = result?.rows?.at(-1);
      if (r) {
        blocked = r.status === 'unknown';
        const charge =
          r.settled === true && Number.isFinite(r.charged)
            ? '這一問實扣 ' + r.charged + ' 點。'
            : '請到勇者分頁確認扣點。';
        receipt =
          (r.status === 'applied'
            ? ''
            : blocked
              ? '結算未明，請先查紀錄。'
              : '這一問沒有完成，請確認紀錄後重新估價。') + charge;
      }
    } catch {
      if (token === obsolete) {
        blocked = true;
        receipt = '請到勇者分頁確認扣點，再查看結算結果。';
      }
    } finally {
      if (token === obsolete) {
        busy = false;
        draw(game.state);
      }
    }
  }
  async function recover() {
    busy = true;
    blocked = false;
    await settle(() => game.turn.resume());
  }
  const ui = {
    draw,
    enabled: () => !busy && !missing && !blocked && available(),
    tick(seconds, shot) {
      if (!action) return;
      clock.textContent = seconds + ' 秒';
      action.disabled = busy || !!shot;
      finish.disabled = action.disabled;
      action.textContent = !shot
        ? '放鉤'
        : shot.kind === 'cup'
          ? '獎盃太重了…'
          : shot.kind === 'shield'
            ? '撞到鐵盾！'
            : '收線中…';
    },
  };
  let adapter;
  const mount = async () => {
    await adapter.mount(host, game);
    draw(game.state);
  };
  const barrier = createBarrier({
    sdk,
    game,
    root,
    mount,
    unmount: () => adapter?.unmount(),
    needs: ['contexts'],
  });
  sdk.on('dispose', () => barrier.dispose());
  if (barrier.blocked) return;
  const [{ default: Phaser }, { createPhaserAdapter }] = await Promise.all(
    ['engine/phaser', 'engine/adapter'].map(load),
  );
  adapter = createPhaserAdapter({
    Phaser,
    sdk,
    scene: sceneFor(ui),
    config: { audio: { noAudio: true }, backgroundColor: '#103348' },
  });
  game.on('state:change', (e) => {
    if (e.reason === 'restore') {
      missing = false;
      resetForm();
    }
    if (e.events?.some((x) => x.type === 'report')) void game.save.checkpoint().catch(() => {});
  });
  game.on('save:missing', () => {
    if (!boot) {
      missing = true;
      draw(game.state);
    }
  });
  function switched() {
    obsolete++;
    missing = true;
    busy = false;
    blocked = false;
    draft = selected = receipt = '';
    draw(game.state);
  }
  sdk.on('conversation:switch', switched);
  sdk.on('back', switched);
  sdk.on('stage:close', resetForm);
  sdk.on('dispose', () => {
    obsolete++;
    resetForm();
  });
  await game.save.restore();
  boot = false;
  if (barrier.blocked) return;
  await mount();
  barrier.mounted();
  await recover();
}
