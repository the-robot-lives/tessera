/**
 * Tessera React adapter (CONTRACT.md §4 sibling surface) — the Tessera
 * counterpart of tobor-kit's `web/src/react.ts` (`@lit/react` wrappers):
 * wraps a tessera element in a forwarded-ref React component.
 *
 * Framework-minimal by design: this module NEVER imports react itself. The
 * caller passes the React namespace in (`react`), exactly the seam
 * `@lit/react`'s `createComponent({react})` uses — so the core package keeps
 * zero runtime dependencies and `react` stays an OPTIONAL peer dependency
 * only consumers who use this adapter declare. Plain ESM, no build step
 * (Hologram's esbuild consumes `src/` directly).
 *
 * Per component it bridges:
 *   - events — every entry of `events` (`{ onPlainSelect: "plain-select" }`)
 *     becomes a callback prop: a function under that key is attached as a
 *     listener for the composed CustomEvent; non-function values are
 *     ignored (React's `onX`-as-property footgun, avoided explicitly);
 *   - `tsrProps` (configurable via `tsrPropsKey`) — a plain object serialized
 *     to the `tsr-props` attribute, so JSON props ride the contract's
 *     typed-prop channel (CONTRACT.md §3/§4); JSON.stringify failure warns,
 *     never throws;
 *   - every other prop — set as an element PROPERTY when the element already
 *     exposes the key (prototype accessor or a prior tsr-props assignment),
 *     else as a kebab-case ATTRIBUTE for scalar values; `undefined`/`null`
 *     removes the attribute. Property-first matches the `@lit/react` model
 *     and the TesseraElement coercion contract (contract attrs coerce on the
 *     attribute path, plain properties pass through verbatim);
 *   - `ref` — forwarded to the underlying element instance;
 *   - children — rendered into the element (shadow/light slot projection is
 *     the element's own business).
 */

const CAMEL_RE = /([A-Z])/g;

/** camelCase prop key → kebab-case attribute name (`displayName` → `display-name`). */
function camelToKebab(key) {
  return key.replace(CAMEL_RE, (_m, c) => `-${c.toLowerCase()}`);
}

const RESERVED = new Set(["children", "style", "class", "className", "id", "slot", "part"]);

/**
 * Build a React component around a tessera element.
 *
 * @param {object} options
 * @param {string} options.tag the canonical tag the element is registered
 *   under. The caller (or the element's contract module) registers it first —
 *   the adapter never defines elements as a side effect.
 * @param {CustomElementConstructor} [options.elementClass] the element class,
 *   accepted for parity with the tobor-kit wrapper shape (tag is what React
 *   renders; the class documents intent).
 * @param {object} options.react the React namespace (`import * as React`).
 * @param {Record<string, string>} [options.events] callback-prop name →
 *   composed CustomEvent name.
 * @param {string} [options.tsrPropsKey="tsrProps"] prop carrying the JSON
 *   object routed to the `tsr-props` attribute.
 * @returns {React.ForwardRefExoticComponent} the wrapper component.
 */
export function createTesseraComponent({ tag, elementClass, react, events = {}, tsrPropsKey = "tsrProps" }) {
  if (typeof tag !== "string" || !tag) {
    throw new TypeError("createTesseraComponent: `tag` (a custom-element tag) is required");
  }
  if (!react || typeof react.forwardRef !== "function" || typeof react.createElement !== "function") {
    throw new TypeError("createTesseraComponent: a React namespace with forwardRef/createElement is required");
  }
  const { createElement, forwardRef, useLayoutEffect, useRef } = react;

  const eventBindings = Object.entries(events ?? {}).filter(
    ([propName, eventName]) => typeof propName === "string" && typeof eventName === "string",
  );

  return forwardRef(function TesseraComponent(props, forwardedRef) {
    const elementRef = useRef(null);
    const latest = useRef(props);
    latest.current = props;

    // Combined ref: capture the element for the effects below, then forward.
    const setRef = (el) => {
      elementRef.current = el;
      if (typeof forwardedRef === "function") forwardedRef(el);
      else if (forwardedRef && typeof forwardedRef === "object") forwardedRef.current = el;
    };

    // Re-run on EVERY render: callbacks and element props may have changed.
    // Each pass rebinds the listeners it set, so stale closures never linger.
    useLayoutEffect(() => {
      const el = elementRef.current;
      if (!el) return undefined;

      // -- event bridge ------------------------------------------------------
      const bound = [];
      for (const [propName, eventName] of eventBindings) {
        const cb = latest.current?.[propName];
        if (typeof cb === "function") {
          el.addEventListener(eventName, cb);
          bound.push([eventName, cb]);
        }
      }

      // -- tsr-props (JSON channel, CONTRACT.md §3) --------------------------
      const tsr = latest.current?.[tsrPropsKey];
      if (tsr === undefined || tsr === null) {
        el.removeAttribute("tsr-props");
      } else {
        try {
          el.setAttribute("tsr-props", JSON.stringify(tsr));
        } catch (err) {
          console.warn(`[tessera] <${tag}> could not serialize tsrProps: ${err?.message ?? err}`);
        }
      }

      // -- plain props: property-first, attribute fallback -------------------
      for (const [key, value] of Object.entries(latest.current ?? {})) {
        if (key === tsrPropsKey || key === "children" || RESERVED.has(key)) continue;
        let isEvent = false;
        for (const [propName] of eventBindings) {
          if (propName === key) {
            isEvent = true;
            break;
          }
        }
        if (isEvent) continue;
        let known = false;
        try {
          known = key in el;
        } catch {
          known = false;
        }
        if (known) {
          try {
            el[key] = value;
          } catch (err) {
            console.warn(`[tessera] <${tag}> could not set property "${key}": ${err?.message ?? err}`);
          }
          continue;
        }
        if (value === undefined || value === null || typeof value === "function" || typeof value === "object") {
          // Nothing sensible to serialize: remove any stale attribute and
          // warn once-shaped (the dev sees the console line per render pass —
          // deliberate: silent prop drops hide contract typos worse).
          el.removeAttribute(camelToKebab(key));
          if (value !== undefined && value !== null) {
            console.warn(`[tessera] <${tag}> prop "${key}" is not an element property; non-scalar values need tsrProps`);
          }
          continue;
        }
        el.setAttribute(camelToKebab(key), String(value));
      }

      return () => {
        for (const [eventName, cb] of bound) el.removeEventListener(eventName, cb);
      };
    });

    return createElement(tag, { ref: setRef }, props?.children);
  });
}
