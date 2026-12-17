# RPG 가방·관계·임무 시트

`official/rpg-sheet-kit`은 텍스트 어드벤처, TRPG, 하이브리드 게임 카드에 바로 붙이는 캐릭터 장부 키트예요. 수량 중첩·소비·장비 보정이 되는 가방, 정확한 수치뿐 아니라 스포일러를 가리는 구간(`band`)과 모호 범위(`fuzzy`)를 지원하는 다축 인물 관계 게이지, 단계 체크리스트·카운트다운·가로 일정표가 있는 임무 장부를 함께 제공해요.

가방의 물건이나 진행 중인 임무를 누르면 편집할 수 있는 행동 초안이 채팅 입력창(`sdk.input`)에 들어가고 포커스가 맞춰져요. 메시지를 자동으로 보내지 않아요. 순수 데이터 코어는 DOM과 외부 라이브러리 의존성이 없고 AI를 호출하지 않으며, 5개 언어와 라이트·다크 테마를 따라가요.

**언제 쓰나요**: 소지품, 장비 보정, 인물 호감도, 기한 있는 의뢰를 채팅 말풍선만으로 관리하면 계산이 어긋나기 쉬운 텍스트 어드벤처나 TRPG 카드에 잘 맞아요.

## 설치

```sh
hearthroom component add official/rpg-sheet-kit --dir my-card
hearthroom media manifest my-card
```

둘째 줄을 실행한 뒤 에셋 목록에서 `dist/index.mjs`에 짧은 키 이름(예: `rpg-sheet-kit`)을 지정해요.

## 최소 예제

```js
const { createRpgSheet, createRpgSheetPanel } = await import(url('rpg-sheet-kit'));

const sheet = createRpgSheet({
  stats: [
    { id: 'hp', label: '체력', value: 18, min: 0, max: 20, tone: 'positive' },
    { id: 'san', label: '이성', value: 64, min: 0, max: 99, tone: 'warn' },
  ],
  inventory: {
    items: [
      { id: 'copper-key', name: '구리 열쇠', qty: 1, category: '단서', actionDraft: '{name}로 지하실 자물쇠를 열어 본다.' },
      { id: 'tonic', name: '진정제', qty: 2, category: '소모품', consumable: true, actionDraft: '{name}를 마신다.' },
      { id: 'coat', name: '두꺼운 코트', qty: 1, category: '장비', slot: 'armor', modifiers: { def: 2 } },
    ],
  },
  relations: {
    axes: [
      {
        id: 'trust',
        label: '신뢰',
        min: 0,
        max: 100,
        display: 'band',
        bands: [
          { min: 0, max: 39, label: '경계', tone: 'danger' },
          { min: 40, max: 69, label: '관망', tone: 'mid' },
          { min: 70, max: 100, label: '신뢰', tone: 'high' },
        ],
      },
      { id: 'favor', label: '추측 호감', min: 0, max: 100, display: 'fuzzy', fuzzRadius: 10 },
    ],
    characters: [
      { id: 'lin', name: '린 사장', role: '골동품점 주인', values: { trust: 58, favor: 63 } },
    ],
    meters: [
      {
        id: 'tension',
        title: '분위기 균형',
        segments: [
          { label: '평온', value: 45, tone: 'positive' },
          { label: '소문', value: 35, tone: 'warn' },
          { label: '이변', value: 20, tone: 'danger' },
        ],
      },
    ],
  },
  quests: {
    timeline: {
      title: '빗속 조사 일정',
      currentIndex: 1,
      nodes: [{ label: '입장' }, { label: '수색' }, { label: '대면' }, { label: '새벽' }],
    },
    quests: [
      {
        id: 'cellar',
        title: '지하실 조사하기',
        priority: 'main',
        steps: [
          { id: 's1', label: '구리 열쇠 찾기', status: 'past' },
          { id: 's2', label: '지하실 문 열기', status: 'now' },
        ],
        countdown: { remaining: 3, total: 5, unit: '턴', onExpire: 'fail' },
      },
    ],
  },
}, { locale: sdk?.user?.get?.()?.locale });

const panel = createRpgSheetPanel({ container: sheetHost, sheet, sdk });
```

## API

### 순수 데이터 코어 (DOM 의존성 없음)

| 내보내기 | 설명 |
|---|---|
| `createRpgSheet(initial?, options?)` | `stats`, `inventory`, `relations`, `quests`를 하나로 묶어요. `getSnapshot()`/`loadSnapshot(snap)`, `getPublicSummary()`, `setStat()`/`adjustStat()`, `onChange(fn)`을 제공해요. |
| `createInventory(initial?, options?)` | 가방과 장비 관리: `add`, `remove`, `consume`, `setQty`, `equip`, `unequip`, `isEquipped`, `getEquipped`, `getModifiers`, `formatActionDraft`, `get`, `list`, `count`, `totalQty`, `toJSON`/`fromJSON`, `onChange`. |
| `createRelations(initial?, options?)` | 다축 인물 관계: `defineAxis`, `setCharacter`, `removeCharacter`, `setValue`, `adjust`(구간 전환 감지 포함), `getExactValue`, `getPublicView`, `listPublicViews`, `setMeters`/`getMeters`, `toJSON`/`toPublicJSON`/`fromJSON`, `onChange`. |
| `createQuestLedger(initial?, options?)` | 임무와 일정표: `addQuest`, `updateQuest`, `removeQuest`, `advanceStep`, `setStepStatus`, `completeQuest`, `failQuest`, `tickCountdown`, `formatActionDraft`, `setTimeline`, `advanceTimeline`, `getTimeline`, `getQuest`, `listQuests`, `toJSON`/`fromJSON`, `onChange`. |
| `normalizeSegments(segments)` | 여러 구간 값을 합계 100% 비율로 정규화해요. |
| `fillInputDraft(sdk, text, options?)` | `sdk.input`에 행동 초안을 넣고 포커스해요(자동 전송 안 함). 입력기 조합 중 오류도 안전하게 처리해요. |

### UI 패널과 단독 위젯

| 내보내기 | 설명 |
|---|---|
| `createRpgSheetPanel(options)` | 가방·관계·임무 3탭 반응형 패널을 그려요. `{ root, render, setTab, getTab, setFeedback, destroy }`를 반환해요. |
| `renderCrossingMeter(doc, meter)` | 가로 다구간 비율 막대를 단독으로 그려요. |
| `renderTimelineTrack(doc, timeline)` | `past`/`now`/`future` 가로 일정표를 단독으로 그려요. |
| `SHEET_CSS_VARS`, `SHEET_TEXT`, `sheetLocale`, `formatCopy` | 테마 변수 목록과 5개 언어 텍스트 도우미예요. |

## 테마 커스텀

카드 루트나 상위 요소에 `--hr-sheet-*` 변수를 지정해 색을 바꿀 수 있어요. 비워 둔 변수는 `--chat-*` 라이트·다크 테마를 자동으로 따라가요.

## 자주 묻는 질문

**물건을 눌러도 바로 전송되지 않는 이유는 무엇인가요?**
플레이어가 대사나 세부 행동을 덧붙인 뒤 보낼 수 있게 입력창에 초안만 채우고 포커스를 맞춰요.

**`band`와 `fuzzy` 모드는 내부 수치를 어떻게 숨기나요?**
`band`는 구간 이름과 단계 칸 수만 DOM과 `getPublicSummary()`에 내보내요. `fuzzy`는 같은 양자화 버킷 안의 인접 점수를 똑같은 추정 범위와 막대 위치로 묶어 화면에서 정확한 정수를 역추산할 수 없어요.
