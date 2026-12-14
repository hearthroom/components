// The core retains only its last plan. Serialize refreshes so an older HTTP
// response cannot replace an already displayed quote inside the core.
export function cashier(turn) {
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
      planning = turn.plan([{ step: 'question', input }]);
      const q = await planning;
      if (ticket !== revision) return null;
      if (q.steps.length !== 1 || !q.steps[0].ok || !Number.isSafeInteger(q.maxCharge) || q.maxCharge < 1)
        throw Object.assign(Error('No usable quote'), { code: q.steps[0]?.code });
      active = q;
      return q;
    },
    buy(quote) {
      if (!active || quote !== active) throw Error('Quote no longer valid');
      invalidate();
      return turn.run(quote, { maxCharge: quote.maxCharge });
    },
  };
}

// The v1 journal is written before batch.open. Never let a reload open
// a batch or initiate an unsent step. Only the core writes the journal.
export async function recoverQuestion(game, sdk) {
  if (!game.capabilities.saves) return null;
  const task = sdk.save.get('hg-pending');
  if (!task) return null;
  if (task.game !== 'salvage' || task.version !== 1) throw Error('Unsupported journal');
  if (task.offset === 0 && !task.inFlight) {
    await game.turn.cancel();
    if (sdk.save.get('hg-pending')) throw Error('Unresolved question');
    return { rows: [{ status: 'stopped', error: 'UNSENT', settled: null, charged: null }] };
  }
  const result = await game.turn.resume();
  if (!result && sdk.save.get('hg-pending')) throw Error('Unresolved question');
  return result;
}

const issues = {
  INSUFFICIENT: [
    '積分不足以預留這一問的上限。請換個模型或補足積分，再重新估價。',
    '积分不足，请更换模型或补足积分后重新估价。',
    'Not enough credits for this hold. Switch models or add credits, then get a new estimate.',
    'ポイントが不足しています。モデルを変更するか、ポイントを追加して再見積もりしてください。',
    '포인트가 부족해요. 모델을 바꾸거나 포인트를 충전한 후 다시 견적을 확인하세요.',
  ],
  MODEL_UNSUPPORTED: [
    '這個模型無法讓勇者回話。請換個支援工具的模型再試。',
    '请换用支持工具的模型。',
    'Choose a model that supports tools.',
    'ツールに対応したモデルに変更してください。',
    '도구를 지원하는 모델로 바꿔 주세요.',
  ],
  RATE_LIMITED: [
    '操作太頻繁，請稍等一下再試。',
    '操作过于频繁，请稍后再试。',
    'Too many requests. Wait a moment and try again.',
    '操作が多すぎます。少し待ってからお試しください。',
    '요청이 너무 많아요. 잠시 후 다시 시도하세요.',
  ],
  CONTEXT_UNAVAILABLE: [
    '目前無法連上勇者，請稍後重新開啟遊戲。',
    '请稍后重新打开游戏。',
    'The hero is unavailable. Reopen the game later.',
    '勇者に接続できません。後でもう一度開いてください。',
    '용사와 연결할 수 없어요. 잠시 후 게임을 다시 열어 주세요.',
  ],
  CHARGE_LIMIT: [
    '報價超過這張卡的上限。請換個模型再估價。',
    '费用超过上限，请换个模型重新估价。',
    'Above this card’s limit. Try another model.',
    '上限を超えました。別のモデルでお試しください。',
    '한도를 초과했어요. 다른 모델을 선택해 주세요.',
  ],
  UNSENT: [
    '上一問未送出，請重新估價並確認。',
    '上次未发送，请重新估价并确认。',
    'Question not sent. Get a fresh estimate and confirm.',
    '未送信です。再見積もりして確認してください。',
    '질문이 전송되지 않았어요. 다시 견적을 확인하세요.',
  ],
};
export function reason(code, lang = 'zh-Hant') {
  return Object.hasOwn(issues, code)
    ? issues[code][['zh-Hant', 'zh-Hans', 'en', 'ja', 'ko'].indexOf(lang)]
    : undefined;
}
