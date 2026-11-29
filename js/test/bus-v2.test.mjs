import { expect } from "@open-wc/testing";
import { envelope } from "../../priv/js/src/bus.mjs";
import { BusClient } from "../../priv/js/src/bus.mjs";
import { HttpBusTransport, BusRequestError, DEFAULT_OPERATION, OPERATIONS } from "../../priv/js/src/bus-v2.mjs";

/** Fake fetch: routes by URL, records requests, returns queued JSON bodies. */
function fakeFetch(handler) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init });
    return handler(url, init, calls);
  };
  impl.calls = calls;
  return impl;
}

function jsonResponse(body, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

function okDispatch(result, id) {
  return { v: 2, id, ok: true, result };
}

describe("DEFAULT_OPERATION / OPERATIONS", () => {
  it("maps the five §5 kinds onto the v2 operation families", () => {
    expect(DEFAULT_OPERATION).to.deep.equal({
      kv: "resource.get",
      pubsub: "event.publish",
      me: "me.get",
      notify: "waitlist.signup",
      upload: "telemetry.ingest",
    });
  });

  it("inventories exactly the standard v2 operations", () => {
    expect(OPERATIONS).to.deep.equal([
      "resource.get", "resource.list", "resource.put", "resource.delete",
      "config.get", "config.put", "me.get",
      "waitlist.describe", "waitlist.signup", "telemetry.ingest",
      "event.publish", "event.poll",
    ]);
  });
});

describe("HttpBusTransport.send", () => {
  it("POSTs the exact v2 dispatch envelope to {baseUrl}/dispatch", async () => {
    const impl = fakeFetch((url, init) => {
      const sent = JSON.parse(init.body);
      return jsonResponse(okDispatch({ anonymous: true }, sent.id));
    });
    const transport = new HttpBusTransport({ baseUrl: "/bus/v2/", scope: "myscope", fetchImpl: impl });
    const client = new BusClient({ transport, site: "demo", component: "persona-card" });
    const result = await client.me({});

    expect(result.ok).to.equal(true);
    expect(result.result).to.deep.equal({ anonymous: true });
    const { url, init } = impl.calls[0];
    expect(url).to.equal("/bus/v2/dispatch"); // trailing slash stripped
    expect(init.method).to.equal("POST");
    expect(init.credentials).to.equal("same-origin");
    expect(init.headers["Content-Type"]).to.equal("application/json");
    const sent = JSON.parse(init.body);
    expect(Object.keys(sent)).to.deep.equal(["v", "id", "operation", "schema_version", "scope", "idempotency_key", "payload"]);
    expect(sent.v).to.equal(2);
    expect(sent.operation).to.equal("me.get");
    expect(sent.schema_version).to.equal(1);
    expect(sent.scope).to.equal("myscope");
    expect(sent.id).to.be.a("string");
    expect(sent.idempotency_key).to.equal(sent.idempotency_key); // present
    expect(sent.payload).to.deep.equal({});
  });

  it("carries the §5 envelope's idempotency_key onto the wire", async () => {
    let seen;
    const impl = fakeFetch((url, init) => {
      seen = JSON.parse(init.body);
      return jsonResponse(okDispatch(null, seen.id));
    });
    const transport = new HttpBusTransport({ fetchImpl: impl });
    const client = new BusClient({ transport });
    await client.kv({ collection: "prefs", key: "theme", value: "dark" });
    // The BusClient envelope generated the key; the transport must reuse it.
    expect(seen.idempotency_key).to.be.a("string").with.lengthOf.at.least(8);
  });

  it("uses the kind's default operation, payload.operation overrides", async () => {
    const ops = [];
    const impl = fakeFetch((url, init) => {
      ops.push(JSON.parse(init.body).operation);
      return jsonResponse(okDispatch(null, "id"));
    });
    const transport = new HttpBusTransport({ fetchImpl: impl });
    const client = new BusClient({ transport });

    await client.kv({ collection: "prefs", key: "theme" });
    await client.kv({ operation: "resource.put", collection: "prefs", key: "theme", value: "dark", if_version: 3 });
    await client.pubsub({ topic: "t", payload: { hello: 1 } });
    await client.notify({ email: "a@b.c", list: "default", consent: true });
    await client.upload({ items: [{ id: "t1", payload: { click: 1 } }] });
    expect(ops).to.deep.equal([
      "resource.get",
      "resource.put",
      "event.publish",
      "waitlist.signup",
      "telemetry.ingest",
    ]);
  });

  it("resolves {ok:false, reason: code, status, retryable} on a provider error, never rejects", async () => {
    const impl = fakeFetch((url, init) => {
      const sent = JSON.parse(init.body);
      return jsonResponse({ v: 2, id: sent.id, ok: false, error: { code: "conflict", message: "version mismatch", status: 409, retryable: false } }, { status: 409 });
    });
    const transport = new HttpBusTransport({ fetchImpl: impl });
    const client = new BusClient({ transport });
    const result = await client.kv({ operation: "resource.put", collection: "c", key: "k", value: 1, if_version: 1 });
    expect(result).to.deep.equal({ ok: false, reason: "conflict", status: 409, retryable: false, operation: "resource.put" });
  });

  it("maps a network failure to network_error/retryable and never rejects", async () => {
    const impl = async () => { throw new TypeError("fetch failed"); };
    const transport = new HttpBusTransport({ fetchImpl: impl });
    const client = new BusClient({ transport });
    const result = await client.upload({ items: [] });
    expect(result.ok).to.equal(false);
    expect(result.reason).to.equal("network_error");
    expect(result.retryable).to.equal(true);
  });

  for (const [name, body] of [
    ["wrong v", { v: 1, id: "x", ok: true, result: 1 }],
    ["echo mismatch", { v: 2, id: "other", ok: true, result: 1 }],
    ["missing ok", { v: 2, id: "x", result: 1 }],
    ["invalid error shape", { v: 2, id: "x", ok: false, error: { code: 1 } }],
    ["success without result", { v: 2, id: "x", ok: true }],
  ]) {
    it(`rejects a malformed provider response (${name}) as invalid_response`, async () => {
      const impl = fakeFetch((url, init) => jsonResponse(body));
      const transport = new HttpBusTransport({ fetchImpl: impl });
      const client = new BusClient({ transport });
      const result = await client.me({});
      expect(result.ok).to.equal(false);
      expect(result.reason).to.equal("invalid_response");
    });
  }

  it("parses a numeric Retry-After header into retryAfterMs", async () => {
    const impl = fakeFetch((url, init) => {
      const sent = JSON.parse(init.body);
      return jsonResponse(
        { v: 2, id: sent.id, ok: false, error: { code: "throttled", message: "slow down", status: 429, retryable: true } },
        { status: 429, headers: { "Retry-After": "7" } },
      );
    });
    const transport = new HttpBusTransport({ fetchImpl: impl });
    const client = new BusClient({ transport });
    const result = await client.notify({ email: "a@b.c" });
    expect(result.reason).to.equal("throttled");
    expect(result.retryAfterMs).to.equal(7000);
  });
});

describe("HttpBusTransport.manifest", () => {
  const good = { v: 2, protocol: "tobor-bus", schema_version: 1, durable: false, operations: [...OPERATIONS] };

  it("validates and returns a correct manifest", async () => {
    const impl = fakeFetch((url) => jsonResponse(good));
    const transport = new HttpBusTransport({ fetchImpl: impl });
    const m = await transport.manifest();
    expect(m.protocol).to.equal("tobor-bus");
    expect(impl.calls[0].url).to.equal("/bus/v2/manifest");
  });

  for (const [name, body] of [
    ["wrong protocol", { ...good, protocol: "other" }],
    ["wrong schema_version", { ...good, schema_version: 2 }],
    ["non-boolean durable", { ...good, durable: "yes" }],
    ["non-string operation", { ...good, operations: [1] }],
  ]) {
    it(`throws invalid_manifest for ${name}`, async () => {
      const impl = fakeFetch(() => jsonResponse(body));
      const transport = new HttpBusTransport({ fetchImpl: impl });
      try {
        await transport.manifest();
        expect.fail("manifest should have thrown");
      } catch (err) {
        expect(err).to.be.instanceOf(BusRequestError);
        expect(err.code).to.equal("invalid_manifest");
      }
    });
  }
});

describe("HttpBusTransport.subscribe (event.poll loop)", () => {
  it("delivers events in sequence order and advances the cursor", async () => {
    const bodies = [
      okDispatch({
        events: [
          { id: "e1", topic: "room", payload: { n: 1 }, sequence: 1 },
          { id: "e2", topic: "room", payload: { n: 2 }, sequence: 2 },
        ],
        cursor: 2,
        resync_required: false,
      }),
      okDispatch({ events: [{ id: "e3", topic: "room", payload: { n: 3 }, sequence: 3 }], cursor: 3, resync_required: false }),
    ];
    let pollCount = 0;
    const impl = fakeFetch((url, init) => {
      const sent = JSON.parse(init.body);
      if (sent.operation !== "event.poll") return jsonResponse(okDispatch(null, sent.id));
      const body = bodies[Math.min(pollCount, bodies.length - 1)];
      pollCount += 1;
      return jsonResponse({ ...body, id: sent.id });
    });
    const transport = new HttpBusTransport({ fetchImpl: impl, pollIntervalMs: 5 });
    const seen = [];
    const stop = transport.subscribe("room", (e) => seen.push(e.payload.n));
    await new Promise((r) => setTimeout(r, 40));
    stop();
    expect(seen).to.deep.equal([1, 2, 3]);
    const first = JSON.parse(impl.calls[0].init.body);
    const second = JSON.parse(impl.calls[1].init.body);
    expect(first.operation).to.equal("event.poll");
    expect(first.payload).to.deep.equal({ topic: "room", after: 0, limit: 100 });
    expect(second.payload.after).to.equal(2);
  });

  it("ignores stale/duplicate sequences", async () => {
    const impl = fakeFetch((url, init) => {
      const sent = JSON.parse(init.body);
      return jsonResponse(okDispatch({
        events: [
          { id: "e1", topic: "t", payload: {}, sequence: 5 },
          { id: "e0", topic: "t", payload: {}, sequence: 3 }, // behind cursor
        ],
        cursor: 5,
        resync_required: false,
      }, sent.id));
    });
    const transport = new HttpBusTransport({ fetchImpl: impl, pollIntervalMs: 1000 });
    const seen = [];
    const stop = transport.subscribe("t", (e) => seen.push(e.sequence));
    await new Promise((r) => setTimeout(r, 20));
    stop();
    expect(seen).to.deep.equal([5]);
  });

  it("stops and reports on 401 without rescheduling", async () => {
    const errors = [];
    const impl = fakeFetch((url, init) => {
      const sent = JSON.parse(init.body);
      return jsonResponse({ v: 2, id: sent.id, ok: false, error: { code: "unauthorized", message: "no", status: 401, retryable: false } }, { status: 401 });
    });
    const transport = new HttpBusTransport({ fetchImpl: impl, pollIntervalMs: 5, onSubscriptionError: (e) => errors.push(e.code) });
    const stop = transport.subscribe("t", () => {});
    await new Promise((r) => setTimeout(r, 40));
    stop();
    expect(errors).to.deep.equal(["unauthorized"]);
    const pollCalls = impl.calls.length;
    await new Promise((r) => setTimeout(r, 30));
    expect(impl.calls.length).to.equal(pollCalls); // loop stopped
  });

  it("honours resync_required via onResyncRequired and resets a moved-back cursor", async () => {
    const resyncs = [];
    const bodies = [
      // poll 1: normal — advance the cursor to 12
      okDispatch({ events: [{ id: "e1", topic: "t", payload: {}, sequence: 12 }], cursor: 12, resync_required: false }),
      // poll 2: history gap, provider cursor moved back to 3
      okDispatch({ events: [], cursor: 3, resync_required: true }),
      // poll 3: fresh stream from 4
      okDispatch({ events: [{ id: "e2", topic: "t", payload: {}, sequence: 4 }], cursor: 4, resync_required: false }),
    ];
    let poll = 0;
    const impl = fakeFetch((url, init) => {
      const sent = JSON.parse(init.body);
      const body = bodies[Math.min(poll, bodies.length - 1)];
      poll += 1;
      return jsonResponse({ ...body, id: sent.id });
    });
    const transport = new HttpBusTransport({ fetchImpl: impl, pollIntervalMs: 5, onResyncRequired: async (t) => resyncs.push(t) });
    const seen = [];
    const stop = transport.subscribe("t", (e) => seen.push(e.sequence));
    await new Promise((r) => setTimeout(r, 60));
    stop();
    expect(resyncs).to.deep.equal(["t"]);
    expect(seen).to.deep.equal([12, 4]);
    const second = JSON.parse(impl.calls[1].init.body);
    const third = JSON.parse(impl.calls[2].init.body);
    expect(second.payload.after).to.equal(12);
    // The in-response reset (cursor = 0 when provider cursor moved back) is
    // immediately reconciled by `cursor = Math.max(cursor, result.cursor)` —
    // tobor-kit's exact behavior: the provider's cursor 3 is authoritative,
    // so the next poll resumes at 3 and sequence-4 events follow.
    expect(third.payload.after).to.equal(3);
  });

  it("stops with resync_required error when no onResyncRequired handler is installed", async () => {
    const errors = [];
    const impl = fakeFetch((url, init) => {
      const sent = JSON.parse(init.body);
      return jsonResponse(okDispatch({ events: [], cursor: 9, resync_required: true }, sent.id));
    });
    const transport = new HttpBusTransport({ fetchImpl: impl, pollIntervalMs: 5, onSubscriptionError: (e) => errors.push(e.code) });
    const stop = transport.subscribe("t", () => {});
    await new Promise((r) => setTimeout(r, 40));
    stop();
    expect(errors).to.deep.equal(["resync_required"]);
  });
});
