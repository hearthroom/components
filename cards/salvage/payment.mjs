import { forLocale, format } from './cases.mjs';

const throttled = (code) => code === 'RATE_LIMITED' || code === 'PAUSED';
const hardQuoteRefusals = new Set([
  'INSUFFICIENT',
  'MODEL_UNSUPPORTED',
  'CONTEXT_UNAVAILABLE',
  'CHARGE_LIMIT',
  'PAUSED',
  'RATE_LIMITED',
  'capability_missing',
]);

// The core retains only its last plan. Serialize refreshes so an older HTTP
// response cannot replace an already displayed quote inside the core.
export function cashier(turn, checkpoint) {
  let revision = 0,
    active = null,
    planning = null;
  const invalidate = () => {
    revision++;
    active = null;
  };
  return {
    invalidate,
    async price(input) {
      invalidate();
      const ticket = revision;
      if (planning) await planning.catch(() => {});
      if (ticket !== revision) return null;
      const steps = [{ step: 'question', input }];
      let q = null;
      try {
        planning = turn.plan(steps);
        q = await planning;
      } catch (error) {
        if (ticket !== revision) return null;
        if (error?.code && hardQuoteRefusals.has(error.code)) throw error;
        const display = Object.freeze({ maxCharge: null, expectedCharge: null, unquoted: true, steps: [{ ok: true }] });
        active = { display, plan: steps, unquoted: true };
        return display;
      }
      if (ticket !== revision) return null;
      const step = q?.steps?.[0];
      if (step && !step.ok && step.code && hardQuoteRefusals.has(step.code)) {
        throw Object.assign(Error('No usable quote'), {
          code: step.code,
          retryAfter: step.retryAfter,
        });
      }
      const hasCap = q?.steps?.length === 1 && step?.ok && Number.isSafeInteger(q.maxCharge) && q.maxCharge >= 1;
      const display = Object.freeze(
        hasCap ? { ...q } : { ...q, maxCharge: null, expectedCharge: null, unquoted: true },
      );
      active = { display, plan: q, unquoted: !hasCap };
      return display;
    },
    ask(input) {
      invalidate();
      const ticket = revision;
      const run = turn.run([{ step: 'question', input }]);
      return Promise.resolve(run).catch(async (error) => {
        if (ticket === revision && (error.code === 'INSUFFICIENT' || throttled(error.code)) && !turn.pending()) {
          await checkpoint().catch(() => {});
        }
        throw error;
      });
    },
    buy(quote) {
      if (!active || quote !== active.display) throw Error('Quote no longer valid');
      const { plan, unquoted } = active;
      invalidate();
      const ticket = revision;
      const run = unquoted
        ? turn.run(plan)
        : turn.run(plan, { maxCharge: quote.maxCharge });
      return Promise.resolve(run).catch(async (error) => {
        // A refused hold never creates a core journal. Keep the earned evidence,
        // without retaining a runnable intent or saving onto another route.
        if (ticket === revision && (error.code === 'INSUFFICIENT' || throttled(error.code)) && !turn.pending()) {
          await checkpoint().catch(() => {});
        }
        throw error;
      });
    },
  };
}

// The core clears refused holds and reconciles interrupted calls with their original key.
export async function recoverQuestion(game, { manual = false } = {}) {
  if (!game.turn.pending()) return null;
  const result = manual ? await game.turn.resume({ manual: true }) : await game.turn.resume();
  if (!result && game.turn.pending()) throw Error('Unresolved question');
  return result;
}

// The old page can no longer reconcile a turn once the core has seen later progress.
export function recoveryAction(row, locked) {
  if (locked === 'newer_progress' || row?.error === 'newer_progress') return 'reload';
  if (locked === 'progress_unverified' || row?.error === 'progress_unverified') return 'unverified';
  return row?.status === 'unknown' ? 'check' : null;
}

const issues = {
  INSUFFICIENT: [
    '積分不足，這一問還沒開始。請換個模型或補足積分後再試。',
    '积分不足，这一问还没开始。请更换模型或补足积分后再试。',
    'Not enough credits, so this question did not start. Switch models or add credits and try again.',
    'ポイントが不足しているため、この質問は開始されませんでした。モデルを変更するか、ポイントを追加してもう一度お試しください。',
    '포인트가 부족해서 이 질문은 시작되지 않았어요. 모델을 바꾸거나 포인트를 충전한 뒤 다시 시도해 주세요.',
  ],
  MODEL_UNSUPPORTED: [
    '這個模型無法讓勇者回話。請換個支援工具的模型再試。',
    '请换用支持工具的模型。',
    'Choose a model that supports tools.',
    'ツールに対応したモデルに変更してください。',
    '도구를 지원하는 모델로 바꿔 주세요.',
  ],
  CONTEXT_UNAVAILABLE: [
    '目前無法連上勇者，請稍後重新開啟遊戲。',
    '请稍后重新打开游戏。',
    'The hero is unavailable. Reopen the game later.',
    '勇者に接続できません。後でもう一度開いてください。',
    '용사와 연결할 수 없어요. 잠시 후 게임을 다시 열어 주세요.',
  ],
  CHARGE_LIMIT: [
    '超過這張卡的上限。請換個模型再試。',
    '费用超过上限，请换个模型再试。',
    'Above this card’s limit. Try another model.',
    '上限を超えました。別のモデルでお試しください。',
    '한도를 초과했어요. 다른 모델을 선택해 주세요.',
  ],
};
export function reason(code, lang = 'zh-Hant', retryAfter, status) {
  if (throttled(code)) {
    const { ui } = forLocale(lang);
    const reconciling = status === 'unknown';
    const timed = reconciling ? ui.reconcileWaitSeconds : ui.waitSeconds;
    const untimed = reconciling ? ui.reconcileWaitNone : ui.waitNone;
    return Number.isFinite(retryAfter) && retryAfter > 0
      ? format(timed, { seconds: Math.ceil(retryAfter) })
      : untimed;
  }
  if (status === 'unknown') return undefined;
  return Object.hasOwn(issues, code)
    ? issues[code][['zh-Hant', 'zh-Hans', 'en', 'ja', 'ko'].indexOf(lang)]
    : undefined;
}
