// The owner's gate arches panel, rendered (react-dom/server: this repo tests in node, with no DOM) through every state
// the engine can answer with, on REAL output of ottoq_gate_board for one owner
// (../../../lib/__tests__/fixtures/gate_board_capture.json). Read-only by design: no state offers a button.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import fx from "../../../lib/__tests__/fixtures/gate_board_capture.json";

const state: { q: Record<string, unknown>; asked: string | null } = { q: {}, asked: null };
vi.mock("@/hooks/use-gate-board", () => ({
  useGateBoard: (id: string | null) => {
    state.asked = id;
    return state.q;
  },
}));

import { GateArchesPanel } from "../GateArchesPanel";

const TESLA = "33333333-3333-3333-3333-333333333333";
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const render = (id: string | null) => {
  const html = renderToStaticMarkup(<GateArchesPanel fleetOperatorId={id} />);
  return { html, text: text(html) };
};
const answered = (data: unknown) => ({ data, isLoading: false, error: null });
const failed = (problem: string, message: string, data?: unknown) => ({
  data, isLoading: false, error: Object.assign(new Error(message), { problem }),
});
const count = (html: string, testId: string) => html.split(`data-testid="${testId}"`).length - 1;

beforeEach(() => {
  state.q = answered(fx.tesla);
  state.asked = null;
});

describe("one owner's cars at the gates", () => {
  it("asks for the picked owner and heads the panel with its name, its counts and the run's sim clock", () => {
    const { html, text: t } = render(TESLA);
    expect(state.asked).toBe(TESLA);
    expect(t).toContain("Tesla Robotaxi TN · 3 in · 4 out · 3 came in and are still in the depot");
    expect(t).toContain("Live run · 8:30 AM sim time");
    expect(html).not.toContain("<button");
  });

  it("lists the alerts about the owner's cars, with how the arch knew each car", () => {
    const { html, text: t } = render(TESLA);
    expect(count(html, "gate-alert")).toBe(2);
    expect(t).toContain("2 identities not confirmed");
    expect(t).toContain("Identity not confirmed Tesla-RT-004 Out · 8:22 AM Identified by the car's own data (no plate on record).");
    expect(t).toContain("Tesla-RT-006 In · 8:05 AM");
  });

  it("shows one custody record per visit, the car still in the depot first", () => {
    const { html, text: t } = render(TESLA);
    expect(count(html, "gate-custody")).toBe(4);
    expect(t).toContain("4 visits");
    expect(t).toContain("Tesla-AV-052 In the depot in 8:18 AM · still in the depot In: 79% · tread 5.8 mm · soil 40%");
    expect(t).toContain("Tesla-AV-059 Left ready in the depot before the run began · out 8:26 AM In: not read → Out: 100% · tread 7.7 mm · soil 8% Done, in order: interior tidy, fast charge");
    expect(t.indexOf("Tesla-AV-052 In the depot")).toBeLessThan(t.indexOf("Tesla-AV-059 Left ready"));
    expect(t).not.toMatch(/New damage|Open as it left/);
  });

  it("names no other owner anywhere on the panel (rule 14)", () => {
    const { text: t } = render(TESLA);
    for (const other of ["Waymo", "Zoox", "Lucid", "Uber"]) expect(t).not.toContain(other);
  });

  it("lists the latest passes and marks the soil readings taken before 0857", () => {
    const { html, text: t } = render(TESLA);
    expect(count(html, "gate-pass")).toBe(4);
    expect(t).toContain("Tesla-AV-059 clear · plate TN-AV-059 8:26 AM");
    expect(t.split("soil reading out of date").length - 1).toBe(3);
  });

  it("says which arch is switched off", () => {
    // Derived from the capture: the same board with the arrival arch's dial at 0.
    state.q = answered({ ...fx.tesla, arches: { arrival: false, exit: true } });
    expect(render(TESLA).text).toContain("Switched off on this run: the arrival arch.");
  });

  it("keeps the last good answer on screen when a later read fails, and says so", () => {
    state.q = failed("error", "fetch failed", fx.tesla);
    const { html, text: t } = render(TESLA);
    expect(html).toContain('data-testid="gate-arches"');
    expect(t).toContain("The last read failed (fetch failed); this is the answer from before it.");
  });
});

describe("the panel's honest states", () => {
  it("asks nothing and says why when no owner is picked", () => {
    state.q = { data: undefined, isLoading: false, error: null };
    const { html, text: t } = render(null);
    expect(state.asked).toBeNull();
    expect(t).toMatch(/Pick your fleet in "Viewing as"/);
    expect(t).toMatch(/never all of them at once/);
    expect(html).not.toContain('data-testid="gate-arches"');
  });

  it("says the arches are built but not switched on, whether 0855 is missing or not granted", () => {
    state.q = failed("not_enabled", "OTTO-Q rpc ottoq_gate_board 404");
    expect(render(TESLA).text).toContain("The gate arches are built but not switched on yet OTTO-Q's gate board (otto-q-core 0855) is not installed yet.");
    state.q = failed("not_granted", "OTTO-Q rpc ottoq_gate_board 401");
    expect(render(TESLA).text).toContain("this cockpit has not been given its read");
  });

  it("says a read failed when there is no answer from before it", () => {
    state.q = failed("error", "fetch failed");
    expect(render(TESLA).text).toContain("Could not read the gate arches: fetch failed");
  });

  it("shows the engine's refusal of an owner it does not know, in its own words", () => {
    state.q = answered(fx.unknown_owner);
    const { html, text: t } = render("99999999-9999-9999-9999-999999999999");
    expect(t).toContain("No such fleet operator.");
    expect(html).not.toContain('data-testid="gate-arches"');
  });

  it("says it is reading while the first answer is on its way", () => {
    state.q = { data: undefined, isLoading: true, error: null };
    expect(render(TESLA).text).toContain("Reading the gate arches…");
  });

  it("says none of the owner's cars has passed when the run has begun and no arch has read one", () => {
    // Derived from the capture: the same run before the owner's first pass.
    state.q = answered({
      ...fx.tesla, alerts: [], passes: [], custody: [],
      counts: { in: 0, out: 0, in_custody: 0, departed_with_open_work: 0, identity_unconfirmed: 0, arrived_unexpected: 0, condition_changed: 0 },
    });
    const { text: t } = render(TESLA);
    expect(t).toContain("No alert from the arches about your cars on this run.");
    expect(t.split("None of your cars has passed an arch on this run yet.").length - 1).toBe(2);
  });
});
