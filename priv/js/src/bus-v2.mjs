/**
 * Universal-bus phase-2 transport: tobor-kit Universal Bus v2 over REST.
 *
 * Faithful port of tobor-kit `web/src/bus/client.ts` (the v2 client) onto the
 * tessera phase-1 seam (`./bus.mjs`). The wire protocol is byte-compatible
 * with a tobor-kit element talking to the same provider:
 *
 *   POST {baseUrl}/dispatch
 *   {v: 2, id, operation, schema_version: 1, scope, idempotency_key, payload}
 *   → {v: 2, id, ok: true, result} | {v: 2, id, ok: false, error: {code, message, status, retryable}}
 *
 * Tessera's five §5 kinds map onto the standard v2 operation families
 * (tobor-kit `web/src/bus/models.ts`):
 *
 *   kv     → resource.get / resource.list / resource.put / resource.delete / config.get / config.put
 *   pubsub → event.publish (+ event.poll for subscribe())
 *   me     → me.get
 *   notify → waitlist.describe / waitlist.signup
 *   upload → telemetry.ingest
 *
 * The payload MAY carry `operation` to pick the exact operation (its remaining
 * fields are the operation input, passed through untouched); otherwise the
 * DEFAULT_OPERATION map picks the kind's primary operation. Subscription
 * delivery is POLLING over `event.poll` — polling is the baseline adapter in
 * tobor-kit's v2 ("no Phoenix/WS dependency is imposed on providers"); no SSE
 * endpoint is invented here. Providers that stream can use ../sse.mjs (the
 * faithful port of tobor-kit's SSE frame parser) against their own endpoint.
 *
 * Like the seam, a transport result NEVER rejects: send() resolves
 * `{ok: true, result}` or `{ok: false, reason, status?, retryable?, retryAfterMs?}`.
 * `manifest()` is the one surface that throws, matching tobor-kit's client.
 */

/** Error shape mirroring tobor-kit's `BusError`; retains the retry key. */
export class BusRequestError extends Error {
  constructor(code, message, status, retryable = false, retryAfterMs = undefined, idempotencyKey = undefined) {
    super(message);
    this.name = "BusRequestError";
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    this.retryAfterMs = retryAfterMs;
    this.idempotencyKey = idempotencyKey;
  }
}

/** Tessera §5 kind → primary v2 operation (payload.operation overrides). */
export const DEFAULT_OPERATION = Object.freeze({
  kv: "resource.get",
  pubsub: "event.publish",
  me: "me.get",
  notify: "waitlist.signup",
  upload: "telemetry.ingest",
});

/** Standard v2 operation inventory (tobor-kit bus/models.ts BusOperationMap). */
export const OPERATIONS = Object.freeze([
  "resource.get", "resource.list", "resource.put", "resource.delete",
  "config.get", "config.put", "me.get",
  "waitlist.describe", "waitlist.signup", "telemetry.ingest",
  "event.publish", "event.poll",
]);

function identifier() {
  if (!globalThis.crypto?.randomUUID) {
    throw new BusRequestError("crypto_unavailable", "Secure request IDs require crypto.randomUUID.", 0);
  }
  return globalThis.crypto.randomUUID();
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * v2 HTTP transport. Drop-in for the phase-1 seam:
 * `new BusClient({ transport: new HttpBusTransport({ baseUrl: "/bus/v2" }), site, component })`.
 */
export class HttpBusTransport {
  #baseUrl;
  #scope;
  #fetch;
  #headers;
  #options;

  /**
   * @param {{ baseUrl?: string, scope?: string, fetchImpl?: typeof fetch,
   *   headers?: Function, pollIntervalMs?: number,
   *   onSubscriptionError?: Function, onResyncRequired?: Function }} [options]
   */
  constructor(options = {}) {
    this.#options = options;
    this.#baseUrl = (options.baseUrl ?? "/bus/v2").replace(/\/+$/, "");
    this.#scope = options.scope ?? "default";
    this.#fetch = options.fetchImpl ?? ((...args) => globalThis.fetch(...args));
    this.#headers = options.headers;
  }

  get name() {
    return "http";
  }

  async #requestHeaders() {
    return { "Content-Type": "application/json", ...(this.#headers ? await this.#headers() : {}) };
  }

  /** GET {baseUrl}/manifest — throws `invalid_manifest` on any shape mismatch. */
  async manifest() {
    const response = await this.#fetch(`${this.#baseUrl}/manifest`, { credentials: "same-origin", headers: await this.#requestHeaders() });
    const body = await response.json();
    if (
      !response.ok || !isObject(body) || body.v !== 2 || body.protocol !== "tobor-bus" ||
      body.schema_version !== 1 || typeof body.durable !== "boolean" ||
      !Array.isArray(body.operations) || !body.operations.every((x) => typeof x === "string")
    ) {
      throw new BusRequestError("invalid_manifest", "Provider returned an invalid manifest.", response.status, response.status >= 500);
    }
    return body;
  }

  /**
   * Phase-1 seam entry: send one §5 envelope as a v2 dispatch.
   * @returns {Promise<{ok: boolean, result?: any, reason?: string, status?: number,
   *   retryable?: boolean, retryAfterMs?: number, operation?: string}>}
   */
  async send(kind, message) {
    const payload = isObject(message?.payload) ? message.payload : {};
    const operation = typeof payload.operation === "string" && payload.operation.length > 0
      ? payload.operation
      : DEFAULT_OPERATION[kind] ?? kind;
    try {
      const result = await this.#dispatch(operation, payload, message?.idempotency_key);
      return { ok: true, result, operation };
    } catch (err) {
      if (err instanceof BusRequestError) {
        const out = { ok: false, reason: err.code, status: err.status, retryable: err.retryable, operation };
        if (err.retryAfterMs !== undefined) out.retryAfterMs = err.retryAfterMs;
        return out;
      }
      return { ok: false, reason: "transport-error", operation };
    }
  }

  /** tobor-kit client.ts `perform()` — the exact v2 wire dance. */
  async #dispatch(operation, payload, idempotencyKey) {
    if (!isObject(payload)) throw new BusRequestError("invalid_payload", "Payload must be an object.", 422);
    const id = identifier();
    const key = idempotencyKey ?? identifier();
    const envelope = { v: 2, id, operation, schema_version: 1, scope: this.#scope, idempotency_key: key, payload };
    let response;
    try {
      response = await this.#fetch(`${this.#baseUrl}/dispatch`, {
        method: "POST",
        credentials: "same-origin",
        headers: await this.#requestHeaders(),
        body: JSON.stringify(envelope),
      });
    } catch (err) {
      throw new BusRequestError("network_error", "Provider could not be reached; the mutation may have completed.", 0, true);
    }
    let body;
    try {
      body = await response.json();
    } catch {
      throw new BusRequestError("invalid_response", "Provider returned an unreadable response; retain the request key.", response.status, true);
    }
    if (!isObject(body) || body.v !== 2 || body.id !== id || typeof body.ok !== "boolean") {
      throw new BusRequestError("invalid_response", "Provider response did not match the request.", response.status, true);
    }
    if (body.ok === false) {
      const e = body.error;
      if (!isObject(e) || typeof e.code !== "string" || typeof e.message !== "string" || typeof e.status !== "number" || typeof e.retryable !== "boolean") {
        throw new BusRequestError("invalid_response", "Provider returned an invalid error.", response.status, true);
      }
      const retry = response.headers.get("Retry-After");
      const retryAfterMs = retry && /^\d+$/.test(retry) ? Number(retry) * 1000 : undefined;
      throw new BusRequestError(e.code, e.message, e.status, e.retryable, retryAfterMs, key);
    }
    if (!response.ok || !("result" in body)) {
      throw new BusRequestError("invalid_response", "Provider returned inconsistent success.", response.status, true);
    }
    return body.result;
  }

  /**
   * Port of tobor-kit client.ts `subscribe()`: poll `event.poll`, advance the
   * cursor, honour `resync_required`, stop on 401/403. Returns the unsubscribe
   * function. Errors surface through `onSubscriptionError` (never a rejection).
   */
  subscribe(topic, listener) {
    let stopped = false;
    let cursor = 0;
    let timer;
    const options = this.#options;

    const poll = async () => {
      try {
        const result = await this.#dispatch("event.poll", { topic, after: cursor, limit: 100 });
        if (stopped) return;
        if (!Array.isArray(result.events) || !Number.isSafeInteger(result.cursor) || result.cursor < 0 || typeof result.resync_required !== "boolean") {
          throw new BusRequestError("invalid_response", "Invalid event stream response.", 502, true);
        }
        if (result.cursor < cursor && !result.resync_required) {
          throw new BusRequestError("invalid_response", "Event cursor moved backwards.", 502, true);
        }
        if (result.resync_required) {
          if (!options.onResyncRequired) {
            stopped = true;
            throw new BusRequestError("resync_required", "Event history has a gap; load a fresh snapshot before resubscribing.", 409);
          }
          await options.onResyncRequired(topic);
          if (stopped) return;
          if (result.cursor < cursor) cursor = 0;
        }
        for (const event of result.events) {
          if (!isObject(event) || event.topic !== topic || typeof event.id !== "string" || !event.id || !Number.isSafeInteger(event.sequence) || event.sequence < 1 || !isObject(event.payload)) {
            throw new BusRequestError("invalid_response", "Invalid event frame.", 502, true);
          }
          if (event.sequence > cursor) {
            listener(event);
            cursor = event.sequence;
          }
        }
        cursor = Math.max(cursor, result.cursor);
      } catch (err) {
        // Faithful to tobor-kit: report even a terminal stop — the listener
        // must learn its subscription died (401/403 or a resync gap).
        options.onSubscriptionError?.(err);
        if (err instanceof BusRequestError && (err.status === 401 || err.status === 403)) stopped = true;
      } finally {
        if (!stopped) timer = setTimeout(() => { void poll(); }, options.pollIntervalMs ?? 1000);
      }
    };
    void poll();
    return () => {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }
}
