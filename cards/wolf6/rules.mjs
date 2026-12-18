// Six-seat werewolf: the rules core. One player and five AI seats; every AI seat is its own
// context with its own memory, run through official/multi-context-table so each seat only
// ever receives what it may see. Roles, tonight's pick, potions and unrevealed votes live in
// state.secret, which project() never exposes; the table keeps the channelled record.
// makeWolf(T) takes the table module, so the card can load it from its asset manifest.
export const SEATS = ['seat_1', 'seat_2', 'seat_3', 'seat_4', 'seat_5', 'seat_6'];
export const HUMAN = 'seat_1';
export const CONTEXT = { seat_2: 'ai_1', seat_3: 'ai_2', seat_4: 'ai_3', seat_5: 'ai_4', seat_6: 'ai_5' };
export const ROLES = ['wolf', 'seer', 'witch', 'villager'];
// Who sits at each seat. Each match draws six, the player's seat included, so no AI seat can
// tell the human apart by name. label is how the table refers to them, play is the character
// the model keeps in its speech and notes. The page shows its own localized names.
export const PERSONAS = {
  lawyer: { label: 'the lawyer', play: 'A sharp-tongued lawyer: cross-examines everyone, quotes their own words back at them, never admits a mistake.' },
  rookie: { label: 'the rookie', play: 'A jumpy first-timer: easily flustered, apologises a lot, tears up when accused, but notices small things.' },
  veteran: { label: 'the old hand', play: 'A calm old hand of a thousand games: speaks slowly, trusts patterns over feelings, a little smug.' },
  streamer: { label: 'the streamer', play: 'A chatty streamer playing to an imaginary audience: loud, jokey, hypes every twist.' },
  scholar: { label: 'the scholar', play: 'A cold top student: short logical sentences, lists evidence, dislikes guessing.' },
  auntie: { label: 'the auntie', play: 'A gossiping auntie: reads people by manners and vibes, nosy, warm but wary of quiet people.' },
  sleuth: { label: 'the sleuth', play: 'A mystery-novel fan who thinks they are a detective: dramatic deductions, sometimes wildly wrong.' },
  poet: { label: 'the poet', play: 'A melodramatic poet: flowery metaphors, mourns every death, surprisingly sharp underneath.' },
};
// What a wolf player's signal buttons tell the AI packmates, in the record they read.
export const SIGNALS = { lead: 'I will lead the accusations tomorrow. Back me up.', lowkey: 'Keep a low profile tomorrow. Do not defend me.' };
const DECK = ['wolf', 'wolf', 'seer', 'witch', 'villager', 'villager'];
export const LIMITS = { speech: 90, playerSpeech: 120, note: 60, reason: 40 };
const NIGHT_STEPS = ['wolves', 'seer', 'witch'];

const num = (id) => SEATS.indexOf(id) + 1;
const seatOf = (v) => (SEATS.includes(v) ? v : null);
const label = (id) => `Seat ${num(id)}`;
const seatList = { enum: [...SEATS, 'none'] };

/** Who is asked to act now: { seat, kind } or null. Night answers read the secret: never show an AI seat then. */
export function current(s) {
  if (s.phase === 'night') return s.secret.pending.length ? { seat: s.secret.pending[0], kind: 'night' } : null;
  if (s.phase === 'day') return { seat: s.speak.order[s.speak.at], kind: 'speak' };
  if (s.phase === 'vote') return { seat: s.vote.order[s.vote.at], kind: 'vote' };
  return null;
}

const aliveIds = (s) => s.table.seats.filter((x) => x.alive).map((x) => x.seatId);

/** The move an AI seat plays when no model answer is available: legal, plain, deterministic. */
export function autoMove(s) {
  const a = current(s);
  if (!a || a.seat === HUMAN) return null;
  const alive = aliveIds(s);
  const role = s.secret.roles[a.seat];
  if (a.kind === 'speak') return { name: 'speak_auto', args: { speech: '', suspect: 'none', note: '' } };
  if (a.kind === 'vote') return { name: 'vote_auto', args: { target: 'none', reason: '' } };
  const turn = s.table.nextSeq;
  if (s.night.step === 'wolves') {
    const prey = alive.filter((id) => s.secret.roles[id] !== 'wolf');
    return { name: 'night_auto', args: { action: 'kill', target: prey[turn % prey.length], note: '' } };
  }
  if (s.night.step === 'seer' && role === 'seer') {
    const seen = new Set(s.secret.checks.map((c) => c.target));
    const open = alive.filter((id) => id !== a.seat && !seen.has(id));
    const pick = open.length ? open : alive.filter((id) => id !== a.seat);
    return { name: 'night_auto', args: { action: 'check', target: pick[turn % pick.length], note: '' } };
  }
  return { name: 'night_auto', args: { action: 'pass', target: 'none', note: '' } };
}

/** The player's one-line title for the match. suspect: the seat the player marked as a wolf, if any. */
export function humanTitle(s, { suspect } = {}) {
  const role = s.secret.roles[HUMAN];
  if (role === 'seer' && s.secret.checks.some((c) => c.night === 1 && c.wolf)) return 'firstNightCheck';
  if (role === 'wolf') return s.winner === 'wolf' ? 'wolfKing' : 'caught';
  if (suspect && s.secret.roles[suspect] === 'wolf') return 'sixthSense';
  return s.winner === 'good' ? 'goodWin' : 'fooled';
}

/**
 * The AI inner line worth showing first at the end. A wolf's private thought from a day it
 * pointed the table at a good seat comes first (the two-faced moment), then any wolf's, then
 * the longest.
 */
export function bestThought(s) {
  const lines = s.table.events.filter((e) => e.kind === 'thought' && e.speaker !== HUMAN && e.text);
  if (!lines.length) return null;
  const wolf = (id) => s.secret.roles[id] === 'wolf';
  const framed = (e) => s.table.events.some((x) => x.kind === 'speech' && x.speaker === e.speaker && x.round === e.round && x.target && !wolf(x.target));
  const score = (e) => (wolf(e.speaker) ? 1000 + (framed(e) ? 1000 : 0) : 0) + e.text.length;
  const best = lines.reduce((a, b) => (score(b) > score(a) ? b : a));
  return { seat: best.speaker, text: best.text };
}

// Tool shapes the AI seats answer with. Seats are named the way the table record names them.
export const TOOLS = {
  night_act: {
    description: 'Your night action for nightStep: kill (wolves), check (seer), or save, poison or pass (witch). target is a seat, or none.',
    schema: {
      type: 'object', additionalProperties: false, required: ['action', 'target', 'note'],
      properties: { action: { enum: ['kill', 'check', 'save', 'poison', 'pass'] }, target: seatList, note: { type: 'string', maxLength: LIMITS.note } },
    },
  },
  day_speak: {
    description: 'Your turn to speak. speech goes to the table; suspect is the seat you point at, or none; note is private.',
    schema: {
      type: 'object', additionalProperties: false, required: ['speech', 'suspect', 'note'],
      properties: { speech: { type: 'string', maxLength: LIMITS.speech }, suspect: seatList, note: { type: 'string', maxLength: LIMITS.note } },
    },
  },
  day_vote: {
    description: 'Your vote: a seat to put out, or none to abstain. reason is private.',
    schema: {
      type: 'object', additionalProperties: false, required: ['target', 'reason'],
      properties: { target: seatList, reason: { type: 'string', maxLength: LIMITS.reason } },
    },
  },
};

export function makeWolf(T) {
  const tableOf = (s) => T.attachTable(s.table);
  const roleAlive = (s, role) => aliveIds(s).filter((id) => s.secret.roles[id] === role);
  const channels = (id, role) => (role === 'wolf' ? ['public', 'wolves', 'private:' + id]
    : role === 'villager' ? ['public'] : ['public', 'private:' + id]);
  const say = (t, s, phase, event) => t.pushEvent({ round: s.day, phase, speaker: 'system', kind: 'intel', ...event });

  function enterStep(s, t, step) {
    s.night = { step };
    const sec = s.secret;
    if (step === 'wolves') {
      const wolves = roleAlive(s, 'wolf');
      sec.pending = [...wolves.filter((id) => id !== HUMAN), ...wolves.filter((id) => id === HUMAN)];
    } else if (step === 'seer') {
      sec.pending = roleAlive(s, 'seer');
    } else {
      const witch = roleAlive(s, 'witch')[0];
      sec.pending = witch && (sec.potions.save || sec.potions.poison) ? [witch] : [];
      if (sec.pending.length && sec.potions.save && sec.kill) {
        say(t, s, 'night', { channel: 'private:' + witch, text: `Tonight the wolves attacked ${label(sec.kill)}.`, action: { kind: 'victim', target: sec.kill } });
      }
    }
    if (!sec.pending.length) nextStep(s, t);
  }

  function nextStep(s, t) {
    const i = NIGHT_STEPS.indexOf(s.night.step);
    if (s.night.step === 'wolves') {
      const sec = s.secret;
      const human = sec.picks[HUMAN];
      const first = SEATS.find((id) => id !== HUMAN && sec.picks[id]);
      sec.kill = human ?? (first ? sec.picks[first] : null);
      if (sec.kill) say(t, s, 'night', { channel: 'wolves', text: `The pack attacks ${label(sec.kill)} tonight.`, action: { kind: 'attack', target: sec.kill } });
    }
    if (i + 1 < NIGHT_STEPS.length) enterStep(s, t, NIGHT_STEPS[i + 1]);
    else dawn(s, t);
  }

  function startNight(s, t) {
    s.phase = 'night';
    Object.assign(s.secret, { pending: [], picks: {}, kill: null, saved: false, poisoned: null });
    say(t, s, 'night', { channel: 'public', text: `Night ${s.day} falls.`, action: { kind: 'night' } });
    enterStep(s, t, 'wolves');
  }

  function win(s) {
    const alive = aliveIds(s);
    const wolves = alive.filter((id) => s.secret.roles[id] === 'wolf').length;
    if (wolves === 0) return 'good';
    return wolves >= alive.length - wolves ? 'wolf' : null;
  }
  function finishIfWon(s, t) {
    const w = win(s);
    if (!w) return false;
    s.phase = 'end';
    s.winner = w;
    s.revealed = { ...s.secret.roles };
    s.night = null;
    say(t, s, 'end', { channel: 'public', text: w === 'good' ? 'The village wins.' : 'The wolves win.', action: { kind: 'end' } });
    return true;
  }

  function dawn(s, t) {
    const sec = s.secret;
    const out = [];
    if (sec.kill && !sec.saved) out.push(sec.kill);
    if (sec.poisoned && !out.includes(sec.poisoned)) out.push(sec.poisoned);
    out.sort((a, b) => num(a) - num(b));
    for (const id of out) { t.eliminateSeat(id); s.deaths.push({ seat: id, day: s.day, how: 'night' }); }
    sec.pending = [];
    say(t, s, 'dawn', { channel: 'public', text: out.length ? `Day ${s.day} breaks. Out in the night: ${out.map(label).join(', ')}.` : `Day ${s.day} breaks. Nobody died.`,
      action: { kind: 'dawn', meta: { out: out.map(num) } } });
    if (finishIfWon(s, t)) return;
    s.phase = 'day';
    s.night = null;
    const start = (s.day - 1) % SEATS.length;
    const order = aliveIds(s).sort((a, b) => ((num(a) - 1 - start + 6) % 6) - ((num(b) - 1 - start + 6) % 6));
    s.speak = { order, at: 0 };
  }

  function startVote(s, t) {
    s.phase = 'vote';
    s.speak = null;
    s.vote = { order: aliveIds(s), at: 0 };
    s.voted = [];
    s.secret.votes = {};
    say(t, s, 'vote', { channel: 'public', text: `Day ${s.day}: time to vote.`, action: { kind: 'vote-open' } });
  }

  function tally(s, t) {
    const sec = s.secret;
    const count = {};
    for (const voter of s.vote.order) {
      const v = sec.votes[voter];
      t.recordVote({ round: s.day, voter, target: v.target, privateReason: v.reason || undefined });
      if (v.target) count[v.target] = (count[v.target] || 0) + 1;
    }
    const top = Math.max(0, ...Object.values(count));
    const leaders = Object.keys(count).filter((id) => count[id] === top);
    const out = top > 0 && leaders.length === 1 ? leaders[0] : null;
    if (out) { t.eliminateSeat(out); s.deaths.push({ seat: out, day: s.day, how: 'vote' }); }
    say(t, s, 'vote', { channel: 'public', text: out ? `${label(out)} is voted out.` : 'The vote is tied. Nobody is out.', action: { kind: 'exile', target: out } });
    s.vote = null;
    s.voted = [];
    sec.votes = {};
    if (finishIfWon(s, t)) return;
    s.day++;
    startNight(s, t);
  }

  // ---- the moves, shared by the player, a model answer and a fallback
  function nightMove(s, t, actor, use, target, rng, strict) {
    const sec = s.secret;
    const role = sec.roles[actor];
    const alive = aliveIds(s);
    const step = s.night.step;
    const fix = (allowed, opts = {}) => (strict ? (allowed.includes(target) ? target : undefined) : T.validateSeatTarget(target, allowed, { rng, ...opts }).target);
    if (step === 'wolves') {
      const pick = fix(alive.filter((id) => sec.roles[id] !== 'wolf'));
      if (pick === undefined) return 'Pick a seat that is not a wolf';
      sec.picks[actor] = pick;
      if (actor !== HUMAN || roleAlive(s, 'wolf').length > 1) {
        t.pushEvent({ round: s.day, phase: 'night', channel: 'wolves', speaker: actor, kind: 'pick', text: `${label(actor)} wants ${label(pick)}.`, action: { kind: 'pick', target: pick } });
      }
    } else if (step === 'seer') {
      const pick = fix(alive.filter((id) => id !== actor));
      if (pick === undefined) return 'Pick another living seat';
      const wolf = sec.roles[pick] === 'wolf';
      sec.checks.push({ night: s.day, target: pick, wolf });
      say(t, s, 'night', { channel: 'private:' + actor, text: `${label(pick)} is ${wolf ? 'a wolf' : 'good'}.`, target: pick,
        action: { kind: 'check', target: pick, meta: { result: wolf ? 'wolf' : 'good' } } });
    } else {
      if (use === 'save') {
        if (!sec.potions.save || !sec.kill) { if (strict) return 'No save is possible'; }
        else { sec.saved = true; sec.potions.save = false; }
      } else if (use === 'poison') {
        const pick = sec.potions.poison ? fix(alive.filter((id) => id !== actor), { allowAbstain: true, fallback: 'abstain' }) : undefined;
        if (pick === undefined || pick === null) { if (strict) return 'No poison is possible'; }
        else { sec.poisoned = pick; sec.potions.poison = false; }
      }
    }
    void role;
    return null;
  }
  const afterNightMove = (s, t) => { s.secret.pending.shift(); if (!s.secret.pending.length) nextStep(s, t); };

  function speakMove(s, t, actor, text, suspect, note, fallback = false) {
    t.pushEvent({
      round: s.day, phase: 'day', channel: 'public', speaker: actor, kind: text ? 'speech' : 'pass', text,
      target: suspect && aliveIds(s).includes(suspect) ? suspect : null,
      ...(fallback ? { action: { kind: 'auto' } } : {}),
    });
    if (note) t.pushThought(actor, { round: s.day, phase: 'day', text: note });
  }
  function afterSpeak(s, t) { s.speak.at++; if (s.speak.at >= s.speak.order.length) startVote(s, t); }

  function voteMove(s, actor, target, reason) {
    s.secret.votes[actor] = { target, reason: reason || '' };
    s.voted.push(actor);
  }
  function afterVote(s, t) { s.vote.at++; if (s.vote.at >= s.vote.order.length) tally(s, t); }

  // ---- AI commands: a model answer advances the seat's cursor, a fallback leaves it for the retry
  const aiValidate = (kind) => (s) => {
    const a = current(s);
    if (!a || a.kind !== kind || a.seat === HUMAN) return 'Not an AI seat\'s turn';
    if (s.table.activeSeat !== a.seat) return 'Bind the acting seat first';
    return null;
  };
  function aiApply(kind, model) {
    return (s, args, { rng }) => {
      const t = tableOf(s);
      const actor = t.requireActiveSeat();
      if (kind === 'night') {
        const target = seatOf(args.target);
        const use = s.night.step === 'witch' ? args.action : null;
        nightMove(s, t, actor, use, target, rng, false);
        if (args.note) t.pushThought(actor, { round: s.day, phase: 'night', text: args.note, target });
        t.endSeatTurn({ advanceCursor: model });
        afterNightMove(s, t);
        return [{ type: 'night:acted' }];
      }
      if (kind === 'speak') {
        speakMove(s, t, actor, args.speech.trim(), seatOf(args.suspect), args.note, !model);
        t.endSeatTurn({ advanceCursor: model });
        afterSpeak(s, t);
        return [{ type: 'speech', seat: actor }];
      }
      const allowed = aliveIds(s).filter((id) => id !== actor);
      const target = T.validateSeatTarget(seatOf(args.target), allowed, { allowAbstain: true, fallback: 'abstain', rng }).target ?? null;
      voteMove(s, actor, target, args.reason);
      t.endSeatTurn({ advanceCursor: model });
      afterVote(s, t);
      return [{ type: 'voted', seat: actor }];
    };
  }
  const aiCommand = (kind, tool, model) => ({
    description: model ? `One AI seat answers: ${kind}` : `One AI seat plays its fallback: ${kind}`,
    sources: [model ? 'model' : 'system'],
    schema: TOOLS[tool].schema,
    validate: aiValidate(kind),
    apply: aiApply(kind, model),
  });

  const humanValidate = (kind) => (s) => {
    const a = current(s);
    return a && a.kind === kind && a.seat === HUMAN ? null : 'Not your turn';
  };

  // What one AI seat is told besides its visible events: who it is and what is asked now.
  // A seat's context keeps no history between calls (history: none): a context with history
  // carries a standing reserve for memory upkeep that keeps players with small balances out
  // of every AI turn. Instead each call carries the seat's whole record for the match: only
  // the events that seat could see, so isolation is the same as with per-seat history.
  function record(s, seatId) {
    return tableOf(s).getPrivateTranscript(seatId).map((e) => {
      const target = e.target ?? e.action?.target ?? null;
      return { day: e.round, phase: e.phase, channel: e.channel, from: e.speaker, kind: e.kind, ...(e.text ? { text: e.text } : {}), ...(target ? { target } : {}) };
    });
  }
  function seatInfo(s, seatId, task) {
    const role = s.secret.roles[seatId];
    return {
      role,
      task,
      record: record(s, seatId),
      ...(task === 'night' ? { nightStep: s.night?.step ?? null } : {}),
      day: s.day,
      language: s.lang,
      ...(role === 'wolf' ? { packmates: SEATS.filter((id) => id !== seatId && s.secret.roles[id] === 'wolf') } : {}),
      ...(role === 'witch' ? { potions: { ...s.secret.potions } } : {}),
      persona: PERSONAS[s.cast[seatId]].play,
      people: Object.fromEntries(SEATS.map((id) => [id, PERSONAS[s.cast[id]].label])),
    };
  }
  const steps = {};
  for (const seatId of Object.keys(CONTEXT)) {
    for (const [task, tool, purpose] of [['night', 'night_act', 'An AI seat takes its night action'],
      ['speak', 'day_speak', 'An AI seat speaks in the day'], ['vote', 'day_vote', 'An AI seat votes']]) {
      steps[`${task}_${seatId}`] = T.defineTableStep({
        seatId, context: CONTEXT[seatId], tool, purpose,
        extraVars: (s) => seatInfo(s, seatId, task),
        fallback: (s) => (current(s)?.seat === seatId ? autoMove(s) : null),
      });
    }
  }

  return {
    id: 'wolf-six',
    saveVersion: 1,
    initial: (seed) => ({
      phase: 'lobby', seed: String(seed), match: 0, day: 0, lang: 'en', cast: {}, night: null, speak: null, vote: null, voted: [],
      deaths: [], winner: null, revealed: null,
      secret: { roles: {}, pending: [], picks: {}, kill: null, saved: false, poisoned: null, potions: { save: true, poison: true }, checks: [], votes: {} },
      table: T.createTableState({ runId: 'lobby', seats: SEATS.map((id) => ({ seatId: id, isHuman: id === HUMAN, contextId: CONTEXT[id], channels: ['public'], label: label(id) })) }),
    }),
    // Everything the page or a non-table step may read: never roles, picks, potions or open votes.
    project: (s) => ({
      phase: s.phase, match: s.match, day: s.day, cast: s.cast, nightStep: s.phase === 'night' ? s.night.step : null,
      speak: s.speak, vote: s.vote, voted: s.voted, deaths: s.deaths, winner: s.winner, revealed: s.revealed,
      table: tableOf(s).publicView(),
    }),
    commands: {
      deal: {
        description: 'Deal roles and start the first night',
        sources: ['player'],
        schema: { type: 'object', additionalProperties: false, required: ['prefer', 'lang'],
          properties: { prefer: { enum: ['random', ...ROLES] }, lang: { type: 'string', maxLength: 16 } } },
        validate: (s) => (s.phase === 'lobby' || s.phase === 'end' ? null : 'A match is already running'),
        apply(s, { prefer, lang }, { rng }) {
          const deck = [...DECK];
          const roles = {};
          if (prefer !== 'random') { deck.splice(deck.indexOf(prefer), 1); roles[HUMAN] = prefer; }
          for (let i = deck.length - 1; i > 0; i--) { const j = rng.int(i + 1); [deck[i], deck[j]] = [deck[j], deck[i]]; }
          for (const id of SEATS) if (!roles[id]) roles[id] = deck.shift();
          const pool = Object.keys(PERSONAS);
          for (let i = pool.length - 1; i > 0; i--) { const j = rng.int(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
          s.cast = Object.fromEntries(SEATS.map((id, i) => [id, pool[i]]));
          s.match++;
          Object.assign(s, { day: 1, lang, night: null, speak: null, vote: null, voted: [], deaths: [], winner: null, revealed: null });
          s.secret = { roles, pending: [], picks: {}, kill: null, saved: false, poisoned: null, potions: { save: true, poison: true }, checks: [], votes: {} };
          const t = tableOf(s);
          t.resetRun(T.deriveRunId(s.seed, s.match), SEATS.map((id) => ({
            seatId: id, isHuman: id === HUMAN, ...(id === HUMAN ? {} : { contextId: CONTEXT[id] }), channels: channels(id, roles[id]), label: label(id),
          })));
          const wolves = SEATS.filter((id) => roles[id] === 'wolf');
          say(t, s, 'deal', { channel: 'wolves', text: `The wolves are ${wolves.map(label).join(' and ')}.`, action: { kind: 'pack' } });
          startNight(s, t);
          return [{ type: 'deal', match: s.match }];
        },
      },
      begin_turn: {
        description: 'Bind the AI seat that acts next',
        sources: ['system'],
        schema: { type: 'object', additionalProperties: false, required: ['seatId'], properties: { seatId: { enum: Object.keys(CONTEXT) } } },
        validate: (s, { seatId }) => (current(s)?.seat === seatId ? null : 'That seat is not up'),
        apply(s, { seatId }) { tableOf(s).beginSeatTurn(seatId); return [{ type: 'turn' }]; },
      },
      night_act: aiCommand('night', 'night_act', true),
      night_auto: aiCommand('night', 'night_act', false),
      day_speak: aiCommand('speak', 'day_speak', true),
      speak_auto: aiCommand('speak', 'day_speak', false),
      day_vote: aiCommand('vote', 'day_vote', true),
      vote_auto: aiCommand('vote', 'day_vote', false),
      night_choice: {
        description: 'The player\'s night action',
        sources: ['player'],
        schema: { type: 'object', additionalProperties: false, required: ['use', 'target'],
          properties: { use: { enum: ['kill', 'check', 'save', 'poison', 'pass'] }, target: { enum: [...SEATS, null] } } },
        validate(s, { use, target }) {
          const no = humanValidate('night')(s);
          if (no) return no;
          const want = { wolves: ['kill'], seer: ['check'], witch: ['save', 'poison', 'pass'] }[s.night.step];
          if (!want.includes(use)) return 'Not this night step';
          const draft = structuredClone(s);
          return nightMove(draft, tableOf(draft), HUMAN, use, target, null, true);
        },
        apply(s, { use, target }) {
          const t = tableOf(s);
          nightMove(s, t, HUMAN, use, target, null, true);
          afterNightMove(s, t);
          return [{ type: 'night:acted' }];
        },
      },
      signal: {
        description: 'A wolf player signals the pack',
        sources: ['player'],
        schema: { type: 'object', additionalProperties: false, required: ['key'], properties: { key: { enum: Object.keys(SIGNALS) } } },
        validate(s) {
          if (s.phase !== 'night' || s.secret.roles[HUMAN] !== 'wolf' || !aliveIds(s).includes(HUMAN)) return 'Only a wolf signals, at night';
          return s.table.events.some((e) => e.kind === 'signal' && e.round === s.day) ? 'One signal a night' : null;
        },
        apply(s, { key }) {
          tableOf(s).pushEvent({ round: s.day, phase: 'night', channel: 'wolves', speaker: HUMAN, kind: 'signal', text: SIGNALS[key] });
          return [{ type: 'signal' }];
        },
      },
      speak: {
        description: 'The player speaks',
        sources: ['player'],
        schema: { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string', maxLength: LIMITS.playerSpeech } } },
        validate: humanValidate('speak'),
        apply(s, { text }) {
          const t = tableOf(s);
          speakMove(s, t, HUMAN, text.trim(), null, '');
          afterSpeak(s, t);
          return [{ type: 'speech', seat: HUMAN }];
        },
      },
      vote: {
        description: 'The player votes, or abstains with null',
        sources: ['player'],
        schema: { type: 'object', additionalProperties: false, required: ['target'], properties: { target: { enum: [...SEATS, null] } } },
        validate(s, { target }) {
          const no = humanValidate('vote')(s);
          if (no) return no;
          return target === null || (target !== HUMAN && aliveIds(s).includes(target)) ? null : 'Pick another living seat';
        },
        apply(s, { target }) {
          const t = tableOf(s);
          voteMove(s, HUMAN, target, '');
          afterVote(s, t);
          return [{ type: 'voted', seat: HUMAN }];
        },
      },
    },
    steps,
  };
}
