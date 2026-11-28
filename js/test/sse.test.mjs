import { expect } from "@open-wc/testing";
import { SseParser, readSseStream } from "../../priv/js/src/sse.mjs";

describe("SseParser (tobor-kit port)", () => {
  it("parses a complete frame with event, data and id", () => {
    const p = new SseParser();
    expect(p.push('event: delta\ndata: {"n":1}\nid: 42\n\n')).to.deep.equal([
      { event: "delta", data: '{"n":1}', id: "42" },
    ]);
  });

  it("defaults the event name to message and omits an absent id", () => {
    const p = new SseParser();
    expect(p.push("data: hello\n\n")).to.deep.equal([{ event: "message", data: "hello" }]);
  });

  it("holds a partial tail so chunk boundaries never split a frame", () => {
    const p = new SseParser();
    expect(p.push("event: a\nda")).to.deep.equal([]);
    expect(p.push("ta: one\n\n")).to.deep.equal([{ event: "a", data: "one" }]);
  });

  it("joins multi-line data with newlines", () => {
    const p = new SseParser();
    expect(p.push("data: line1\ndata: line2\n\n")).to.deep.equal([{ event: "message", data: "line1\nline2" }]);
  });

  it("normalises CRLF and bare CR", () => {
    const p = new SseParser();
    expect(p.push("event: x\r\ndata: 1\r\n\r\n")).to.deep.equal([{ event: "x", data: "1" }]);
    expect(p.push("event: y\rdata: 2\r\r")).to.deep.equal([{ event: "y", data: "2" }]);
  });

  it("skips comment/heartbeat lines and empty lines inside a frame", () => {
    const p = new SseParser();
    expect(p.push(": ping\n\n: keep-alive\n")).to.deep.equal([]);
  });

  it("ignores retry: and unknown fields", () => {
    const p = new SseParser();
    expect(p.push("retry: 3000\ndata: z\nweird: q\n\n")).to.deep.equal([{ event: "message", data: "z" }]);
  });

  it("flushes a trailing frame without a final blank line", () => {
    const p = new SseParser();
    expect(p.push("data: tail")).to.deep.equal([]);
    expect(p.flush()).to.deep.equal([{ event: "message", data: "tail" }]);
    expect(p.flush()).to.deep.equal([]);
  });

  it("flushes nothing for whitespace-only residue", () => {
    const p = new SseParser();
    p.push("   ");
    expect(p.flush()).to.deep.equal([]);
  });
});

describe("readSseStream", () => {
  function sseBody(chunks) {
    const encoder = new TextEncoder();
    return new ReadableStream({
      start(controller) {
        for (const c of chunks) controller.enqueue(encoder.encode(c));
        controller.close();
      },
    });
  }

  it("emits frames across chunk boundaries and flushes the tail", async () => {
    const frames = [];
    await readSseStream(sseBody(["event: a\ndata: 1\n\nevent: b\ndata: 2"]), (f) => frames.push(f));
    expect(frames).to.deep.equal([
      { event: "a", data: "1" },
      { event: "b", data: "2" },
    ]);
  });

  it("stops reading when the signal aborts", async () => {
    const abort = new AbortController();
    const encoder = new TextEncoder();
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode("data: first\n\n"));
        // never closes — the abort must cancel the read loop
        setTimeout(() => abort.abort(), 10);
      },
    });
    const frames = [];
    await readSseStream(body, (f) => frames.push(f), abort.signal);
    expect(frames).to.deep.equal([{ event: "message", data: "first" }]);
  });
});
