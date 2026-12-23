// tessera-a11y - axe-core + accessibility-tree helpers for the a11y lane
// (TESSER-015). axe-core is a devDependency of demo/e2e only; it is injected
// into the page under test from node_modules, never shipped by the library.

/// <reference types="cypress" />

type AxeNode = { target: unknown[]; html: string };
type AxeViolation = { id: string; impact?: string | null; help: string; nodes: AxeNode[] };
type AxeResults = { violations: AxeViolation[] };
type WinWithAxe = Window & {
  eval: (src: string) => unknown;
  axe?: { run: (ctx: Document, opts: object) => Promise<AxeResults> };
};

// WCAG 2.x A/AA rule tags (axe also pierces open shadow roots natively).
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

export type AxNode = {
  role?: { value?: string };
  name?: { value?: string };
  ignored?: boolean;
  properties?: Array<{ name: string; value: { value: unknown } }>;
};

function format(violations: AxeViolation[]): string {
  return violations
    .map((v) => `${v.id} (${v.impact}): ${v.help} -> ${v.nodes.map((n) => JSON.stringify(n.target)).join(" ")}`)
    .join("\n");
}

// axe.min.js is read from disk ONCE per Cypress process — re-evaluating the
// full source on every assertion costs seconds per test and risks
// inconsistent injection state across them (robot-review 4545231968).
let axeSource: string | null = null;

function loadAxeSource(): Cypress.Chainable<string> {
  if (axeSource !== null) return cy.wrap(axeSource, { log: false });
  return cy.readFile("node_modules/axe-core/axe.min.js", "utf8", { log: false }).then((src) => {
    axeSource = src as string;
    return axeSource;
  });
}

export const tesseraA11y = {
  /**
   * Inject axe-core into the page under test and assert zero violations.
   *
   * `known` lists rule ids with a documented, ticketed defect: they are
   * excluded from the zero-violation assertion BUT must still reproduce, so
   * the test goes red the moment the defect is fixed and forces the entry out
   * (no silent permanent allowlist).
   *
   * `knownCounts` optionally pins the EXPECTED node count per known rule id
   * (robot-review 4547531347: a rule-wide pin must not silently swallow a
   * NEW violation of the same rule from another component — when given, the
   * assertion is exact: more or fewer nodes than pinned goes red).
   */
  expectNoAxeViolations(known: string[] = [], knownCounts?: Record<string, number>): void {
    loadAxeSource().then((src) => {
      cy.window({ log: false }).then(async (win) => {
        const w = win as unknown as WinWithAxe;
        w.eval(src);
        // A CSP-blocked or failed eval must surface as a clear assertion
        // failure, not an "undefined is not a function" TypeError from the
        // non-null assertion below (robot-review 4545251102).
        expect(w.axe, "axe-core was injected onto the AUT window").to.not.eq(undefined);
        const results = await w.axe!.run(w.document, { runOnly: { type: "tag", values: AXE_TAGS } });
        const unexpected = results.violations.filter((v) => !known.includes(v.id));
        expect(unexpected, `axe violations:\n${format(unexpected)}`).to.have.length(0);
        const seen = results.violations.map((v) => v.id);
        known.forEach((id) =>
          expect(seen, `known violation "${id}" no longer reproduces: fixed? remove it from the allowlist`).to.include(id),
        );
        Object.entries(knownCounts ?? {}).forEach(([id, count]) => {
          const v = results.violations.find((x) => x.id === id);
          expect(
            v?.nodes.length ?? 0,
            `known violation "${id}" node count changed (${count} pinned, ticketed scope only)`,
          ).to.eq(count);
        });
      });
    });
  },

  /**
   * Full accessibility tree of the page under test (non-ignored nodes) via CDP.
   * The AUT lives in an iframe of the Cypress runner, so resolve its frame id
   * first; a bare getFullAXTree would only describe the runner UI.
   */
  axTree(): Cypress.Chainable<AxNode[]> {
    const cdp = (command: string, params?: object) =>
      Cypress.automation("remote:debugger:protocol", { command, params });
    return cy
      .location("href", { log: false })
      .then((href) => cdp("Page.getFrameTree").then((t) => ({ href, t })))
      .then(({ href, t }) => {
        type Frame = { id: string; url: string };
        type FT = { frame: Frame; childFrames?: FT[] };
        const walk = (n: FT): Frame[] => [n.frame, ...(n.childFrames ?? []).flatMap(walk)];
        // Cypress may report the AUT location with a trailing slash / query
        // that the frame tree entry spells differently — compare by
        // origin+pathname, not exact string equality (robot-review
        // 4545231961 / 4545251221).
        const normalized = (u: string): string => {
          try {
            const parsed = new URL(u);
            return parsed.origin + parsed.pathname;
          } catch {
            return u;
          }
        };
        const aut = walk((t as { frameTree: FT }).frameTree).find(
          (f) => normalized(f.url) === normalized(href),
        );
        expect(aut, `AUT frame for ${href}`).to.not.eq(undefined);
        return cdp("Accessibility.getFullAXTree", { frameId: aut!.id });
      })
      .then((res) => ((res as { nodes: AxNode[] }).nodes ?? []).filter((n) => !n.ignored));
  },

  prop(node: AxNode | undefined, name: string): unknown {
    return node?.properties?.find((p) => p.name === name)?.value?.value;
  },
};
