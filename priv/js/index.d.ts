/**
 * Hand-written types for `@noizu/tessera-core` 0.1.x (CONTRACT.md §4).
 * Plain ESM source ships in `src/*.mjs`; these declarations cover every
 * public subpath export.
 */

export type AttrType = "string" | "integer" | "float" | "boolean" | "list" | "map" | "any";

export interface TesseraAttrDef {
  /** kebab-case attribute name, e.g. "display-name" */
  name: string;
  /** camelCase property name, e.g. "displayName" */
  key?: string;
  type: AttrType;
  required?: boolean;
  default?: unknown;
}

export interface TesseraEventDef {
  name: string;
  detail?: Record<string, string>;
}

export interface TesseraContract {
  version: number;
  tag: string;
  attrs?: TesseraAttrDef[];
  props?: Array<{ name: string; type: AttrType; json?: boolean; default?: unknown }>;
  events?: TesseraEventDef[];
  slots?: string[];
  cy?: string;
}

/** Register `ctor` as `tag` once; returns the ctor that owns the tag. */
export function defineOnce(tag: string, ctor: CustomElementConstructor): CustomElementConstructor | undefined;

/** Dispatch a composed, bubbling CustomEvent from `el`. */
export function emit<T>(el: HTMLElement, name: string, detail: T): boolean;

/** Recursively camelCase→snake_case object keys (arrays + plain objects). */
export function snakeKeysDeep<T>(value: T): T;

/** Recursively snake_case→camelCase object keys (arrays + plain objects). */
export function camelKeysDeep<T>(value: T): T;

export interface TsrBinding {
  action: string;
  target: string;
}

/** Parse `data-tsr-on` (`event:action@target;…`) — tolerant, warns on malformed entries. */
export function parseTsrOn(str: string | null | undefined): Map<string, TsrBinding>;

export interface TesseraBridge {
  listeners: Map<string, EventListener>;
  tags: Set<string>;
  behaviors: Map<string, Set<Function>>;
  registerEvents(names: string[], tag?: string): void;
  parseTsrOn(str: string | null | undefined): Map<string, TsrBinding>;
}

/** The `globalThis[Symbol.for("tessera.bridge")]` singleton. */
export function getBridge(): TesseraBridge;

/** Register contract event names (one capture-phase document listener per NEW name). */
export function registerEvents(names: string[], tag?: string): void;

export interface TesseraBehaviors {
  add(tag: string, fn: (el: HTMLElement) => void | (() => void)): void;
  remove(tag: string, fn: (el: HTMLElement) => void | (() => void)): void;
  get(tag: string): Array<(el: HTMLElement) => void | (() => void)>;
}

export const behaviors: TesseraBehaviors;

/** Mixin over `HTMLElement` or `LitElement` driven by a generated contract. */
export function TesseraElement<B extends CustomElementConstructor>(
  Base: B,
  contract: TesseraContract,
): B;

export interface BusEnvelope {
  v: number;
  kind: string;
  site: string;
  component: string;
  ts: number;
  idempotency_key: string;
  payload: Record<string, unknown>;
}

export interface BusResult {
  ok: boolean;
  reason?: string;
  [key: string]: unknown;
}

export interface BusTransport {
  name?: string;
  send(kind: string, envelope: BusEnvelope): Promise<BusResult> | BusResult;
}

export function envelope(input: { kind: string; site?: string; component?: string; payload: Record<string, unknown> }): BusEnvelope;

export const noneTransport: BusTransport;

export class BusClient {
  constructor(options?: { transport?: BusTransport; site?: string; component?: string });
  readonly transportName: string;
  kv(payload?: Record<string, unknown>): Promise<BusResult>;
  pubsub(payload?: Record<string, unknown>): Promise<BusResult>;
  me(payload?: Record<string, unknown>): Promise<BusResult>;
  notify(payload?: Record<string, unknown>): Promise<BusResult>;
  upload(payload?: Record<string, unknown>): Promise<BusResult>;
}

// -- tags.mjs (dual-tag registry / legacy aliases) --------------------------

/** Record legacy alias tags for canonical `tag` without defining anything. */
export function registerTagAliases(tag: string, aliases: string[]): void;

/** The canonical tag owning `tag` (identity when canonical or unknown). */
export function canonicalTagFor(tag: string): string;

/** Alias tags registered for canonical `tag`; `[]` when none. */
export function aliasesFor(tag: string): string[];

/**
 * Define `ctor` as canonical `tag` via `defineOnce`, then register each
 * legacy alias tag as a distinct subclass of the owner — old islands keep
 * rendering during an old → *-v2 rename cutover.
 */
export function defineTagWithAliases(
  tag: string,
  ctor: CustomElementConstructor,
  aliases: string[],
): CustomElementConstructor | undefined;

// -- react.mjs (React adapter; react is an OPTIONAL peer) -------------------

export interface TesseraComponentOptions {
  /** Canonical tag the element is registered under (caller registers first). */
  tag: string;
  /** The element class (parity with the tobor-kit wrapper shape). */
  elementClass?: CustomElementConstructor;
  /** The React namespace (`import * as React`) — never imported here. */
  react: any;
  /** Callback-prop name → composed CustomEvent name. */
  events?: Record<string, string>;
  /** Prop carrying the JSON object routed to the `tsr-props` attribute. */
  tsrPropsKey?: string;
}

/** Build a forwarded-ref React component around a tessera element. */
export function createTesseraComponent(options: TesseraComponentOptions): any;
// ---------------------------------------------------------------------------
// Universal-bus phase 2 — v2 REST transport (bus-v2.mjs)
// ---------------------------------------------------------------------------

/** Tessera §5 kind → primary v2 operation (payload.operation overrides). */
export const DEFAULT_OPERATION: Readonly<Record<string, string>>;

/** Standard v2 operation inventory (tobor-kit bus/models.ts BusOperationMap). */
export const OPERATIONS: readonly string[];

export interface HttpBusTransportOptions {
  baseUrl?: string;
  scope?: string;
  fetchImpl?: typeof fetch;
  headers?: () => Record<string, string> | Promise<Record<string, string>>;
  pollIntervalMs?: number;
  onSubscriptionError?: (error: unknown) => void;
  onResyncRequired?: (topic: string) => void | Promise<void>;
}

export interface BusEventFrame {
  id: string;
  topic: string;
  payload: Record<string, unknown>;
  sequence: number;
}

/** v2 dispatch transport; drop-in for BusClient's transport seam. */
export class HttpBusTransport implements BusTransport {
  constructor(options?: HttpBusTransportOptions);
  get name(): string;
  send(kind: string, message: BusEnvelope): Promise<BusResult>;
  manifest(): Promise<Record<string, unknown>>;
  subscribe(topic: string, listener: (event: BusEventFrame) => void): () => void;
}

export class BusRequestError extends Error {
  readonly code: string;
  readonly status: number;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
  readonly idempotencyKey?: string;
  constructor(code: string, message: string, status: number, retryable?: boolean, retryAfterMs?: number, idempotencyKey?: string);
}

// ---------------------------------------------------------------------------
// SSE framing (sse.mjs) — faithful port of tobor-kit web/src/sse.ts
// ---------------------------------------------------------------------------

export interface SseFrame {
  event: string;
  data: string;
  id?: string;
}

export class SseParser {
  push(chunk: string): SseFrame[];
  flush(): SseFrame[];
}

export function readSseStream(
  body: ReadableStream<Uint8Array>,
  onFrame: (frame: SseFrame) => void,
  signal?: AbortSignal,
): Promise<void>;
