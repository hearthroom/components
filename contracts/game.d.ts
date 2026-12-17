import type { AssetManifest } from './manifests.js';

export type Capability = 'contexts' | 'cardTools' | 'saves' | 'archive' | 'shared';
export type CommandSource = 'player' | 'model' | 'system';
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JSONSchema = boolean | Record<string, unknown>;
export type GameEvent = { type: string; [key: string]: unknown };

export interface Rng {
  /** Seeded uniform sample in the interval [0, 1). */
  next(): number;
  /** Seeded integer in the interval [0, maxExclusive). */
  int(maxExclusive: number): number;
}

export interface GameDefinition<S> {
  id: string;
  saveVersion: number;
  requires?: Capability[];
  initial(seed: string): S;
  // Each command declares its own argument type and validates it before writing state.
  commands: Record<string, CommandDef<S, any>>;
  steps?: Record<string, StepDef<S>>;
  migrate?(fromVersion: number, snapshot: unknown): S;
  derive?(state: S): unknown;
  project?(state: S, purpose: string): Record<string, unknown>;
}

export interface CommandDef<S, A> {
  description: string;
  schema: JSONSchema;
  sources?: CommandSource[];
  validate?(state: S, args: A): string | null;
  apply(state: S, args: A, ctx: { rng: Rng; turn: number }): GameEvent[];
}

export interface Game<S> {
  readonly state: S;
  readonly derived?: unknown;
  readonly turnNo: number;
  readonly capabilities: Record<Capability, boolean>;
  /** A fresh page is required for either progress lock. */
  readonly locked: 'newer_progress' | 'progress_unverified' | null;
  dispatch(name: string, args: unknown, opts?: { source?: CommandSource }):
    { ok: true; events: GameEvent[] } | { ok: false; error: string };
  on<T extends string>(type: T, cb: (event: GameEventFor<T>) => void): () => void;
  log(): Array<{ g: number; turn: number; name: string; args: unknown; source: CommandSource }>;
  replay(log: ReturnType<Game<S>['log']>): S;
  turn: TurnApi;
  ai: AiApi;
  save: SaveApi;
  assets: AssetApi;
}

export interface StepDef<S> {
  version: number;
  channel: 'context' | 'main';
  context?: string;
  tool?: string;
  purpose: string;
  vars?(state: S, input: unknown): Record<string, unknown>;
  text?(state: S, input: unknown): string;
  fallback?(state: S, input: unknown): { name: string; args: unknown } | null;
  repair?: number;
  /** 'none' sends only the replay identity and a checkpoint reference with the declared model variables. */
  replay?: 'commands' | 'none';
}

export interface RetryableTurn {
  turn: number;
  steps: Array<{ step: string; version: number; input: unknown; instance?: string }>;
  offset: number;
  retryCount: number;
  error: string | null;
  channel: 'context' | 'main';
  charge: 'none' | 'some' | 'unknown';
}

export interface TurnApi {
  plan(steps: Array<{ step: string; input?: unknown; instance?: string }>): Promise<TurnQuote>;
  run(
    quoteOrSteps: TurnQuote | Array<{ step: string; input?: unknown; instance?: string }>,
    opts?: { maxCharge?: number | null },
  ): Promise<TurnResult>;
  /** Safely retry the unapplied tail of the last failed turn on the same turn number. */
  retry(opts?: { maxCharge?: number | null }): Promise<TurnResult>;
  /** Current retryable failed turn tail, or null if none or invalidated. */
  retryable(): RetryableTurn | null;
  /** Without manual, reads the local pending turn. Set manual only on an explicit player settlement check. */
  resume(options?: { manual?: boolean }): Promise<TurnResult | null>;
  /** Read the current local journal without invoking the SDK's network operations. */
  pending(): PendingTurn | null;
  retryQuote(): Promise<TurnQuote>;
  cancel(): Promise<void>;
}

export interface PendingTurn {
  step: string;
  channel: 'context' | 'main';
  state: 'not-sent' | 'in-flight' | 'finished';
}

export interface TurnQuote {
  id: string;
  /** Context limit, including each configured repair. */
  maxCharge: number;
  /** First-attempt estimate. Main-channel charges are unavailable. */
  expectedCharge: number | null;
  expiresAt: string | null;
  steps: Array<{
    step: string;
    channel: 'context' | 'main';
    ok: boolean;
    code?: string;
    /** Seconds until the player can try again, when supplied by the platform. */
    retryAfter?: number;
    expectedCharge: number | null;
  }>;
}

export interface TurnRow {
  step: string;
  channel?: 'context' | 'main';
  status: 'applied' | 'fallback' | 'failed' | 'stopped' | 'unknown';
  charged: number | null;
  settled: boolean | null;
  error?: string;
  /** Seconds until the player can try again, when supplied by the platform. */
  retryAfter?: number;
  /** Present for main-chat failures with a known or ambiguous send decision. */
  delivery?: 'not_sent' | 'unknown';
}

export interface TurnResult {
  rows: TurnRow[];
  charged: number | null;
}

export type CoreFeedbackEvent =
  | ({ type: 'turn:step' | 'turn:needs-attention' } & TurnRow)
  | { type: 'capability:missing'; capability: Capability; step?: string }
  | { type: 'save:missing'; localSlotMismatch: boolean }
  | { type: 'state:change'; reason: 'command'; source: CommandSource; events: GameEvent[] }
  | { type: 'state:change'; reason: 'restore'; events: GameEvent[] };

export type GameEventFor<T extends string> =
  T extends CoreFeedbackEvent['type'] ? CoreFeedbackEvent & { type: T } : GameEvent;

export interface AiApi {
  call(step: string, input?: unknown, opts?: { batch?: string; instance?: string; signal?: AbortSignal }):
    Promise<TurnResult['rows'][number]>;
  narrate(context: string, vars: Record<string, unknown>, opts?: { onDelta?(delta: string, text: string): void }):
    Promise<{ text: string; charged: number; settled: boolean }>;
}

export interface SaveApi {
  checkpoint(label?: string): Promise<{ ok: true; bytes: number } | { ok: false; reason: 'over-budget' | 'denied' }>;
  /** Default restore uses a local checkpoint. Set manual only for player-initiated Context-history recovery. */
  restore(slot?: string, options?: { manual?: boolean }): Promise<boolean>;
  /** Probe read-only Context history on a verified route with no local save. Null means no definite answer. */
  historyAvailable(): Promise<boolean | null>;
  startNew(seed?: string): boolean;
  slots(): Array<{ slot: string; turn: number; label?: string; bytes: number; conversation?: string }>;
  export(): string;
  import(text: string): Promise<boolean>;
}

export interface AssetApi {
  url(key: string): string;
  preload(group: string): Promise<void>;
  /** Copy of the audio bytes shared with group preload. Safe to pass to decodeAudioData. */
  audioBytes(key: string): Promise<ArrayBuffer>;
  /** Discard the compressed download after the adapter takes ownership of decoded audio. */
  releaseAudio(key: string): void;
  manifest(): AssetManifest;
}

export interface EngineAdapter<S> {
  mount(el: HTMLElement, game: Game<S>, opts?: object): Promise<void>;
  onEvents(events: GameEvent[]): void;
  rebuild(state: S): void;
  snapshotTransient?(): unknown;
  restoreTransient?(data: unknown): void;
  pause(): void;
  resume(): void;
  unmount(): void;
}

export interface ContextQuote {
  expectedCharge: number;
  maxCharge: number;
  expiresAt: string;
}

export type ToolCall = { name: string; valid: true; args: Record<string, unknown> } |
  { name: string; valid: false; error?: string };

export interface Sdk {
  capabilities?(): { contexts: boolean };
  archive?: { list(): Promise<{ items: Array<{ id: string; isCurrent: boolean; messageCount?: number }> }> };
  shared?: { read(key: string): Promise<unknown> };
  generation?: { get(): { phase: string } };
  context?: {
    quoteMany(items: Array<{ id: string; vars: Record<string, unknown>; instance?: string }>):
      Promise<Array<{ ok: true; quote: ContextQuote } | { ok: false; code: string }>>;
    quote(id: string, vars: Record<string, unknown>, options?: { instance?: string }): Promise<ContextQuote>;
    run(id: string, vars: Record<string, unknown>, options?: {
      batch?: string;
      tool?: string;
      instance?: string;
      idempotencyKey?: string;
      signal?: AbortSignal;
      onDelta?(delta: string, text: string): void;
    }): Promise<{ status: string; text: string; charged: number; settled: boolean; callId?: string; toolCall?: ToolCall | null }>;
    instances?(): Promise<Array<{ context: string; instance: string; source: string }>>;
    list?(id: string, options?: { instance?: string; source?: string; afterSeq?: number; limit?: number }): Promise<{
      entries: Array<{ seq: number; callId?: string; role?: string; vars?: unknown; settled?: boolean }>;
      nextAfterSeq: number;
    }>;
  };
  batch?: {
    open(options: { maxCharge: number; idempotencyKey?: string }):
      Promise<{ batchId: string; maxCharge: number; expiresAt: string }>;
    close(id: string): Promise<{ charged: number; settled: boolean }>;
  };
  message?: { capabilities(): { tools: boolean }; send(text: string, options?: { tool?: string; batch?: string }): Promise<void> };
  history?: {
    capabilities(): { available: boolean };
    list(options?: { cursor?: string; revision?: string; limit?: number; content?: boolean }): Promise<{
      conversationKey: string;
      revision: string;
      complete: boolean;
      cursor: string | null;
      items: Array<{
        id: string;
        role: 'user' | 'ai';
        complete: boolean;
        replyTo: string | null;
        content?: string;
        toolCall?: ToolCall | null;
      }>;
    }>;
  };
  save?: { get(key: string): unknown; set(key: string, value: unknown): Promise<void>; keys(): string[]; remove(key: string): Promise<void> };
  on?(event: string, cb: (payload?: unknown) => void): void;
}

export interface CreateGameOptions {
  seed?: string;
  /** Idle time to wait for a matching main-chat reply, in milliseconds. Defaults to 15 seconds. */
  mainReplyTimeoutMs?: number;
  /** The asset manifest injected by the card bootstrap. */
  assetManifest?: AssetManifest;
  componentSaveVersions?: Record<string, number>;
  /** Declared shared key for a read-only capability check. */
  sharedProbeKey?: string;
}

export declare function createGame<S>(def: GameDefinition<S>, sdk: Sdk, opts?: CreateGameOptions): Game<S>;

export declare function hashState(state: unknown): Promise<string>;
