// One owner's gate board, on REAL output of public.ottoq_gate_board with the owner named (otto-q-core 0855-0857),
// captured 2026-12-04 from the live engine on demo run 79734636 at the twin depot (fixtures/gate_board_capture.json,
// `_note` says how). `tesla` is Tesla Robotaxi TN's board, `unknown_owner` the refusal for an owner id that does not exist.
import { afterEach, describe, expect, it, vi } from "vitest";
import fx from "./fixtures/gate_board_capture.json";
import {
  alertCountsText, classifyGateBoardError, conditionText, countsText, custodyMeta, custodyTimes, fetchGateBoard,
  identityText, isGateBoard, openItemText, servicesText, soilIsStale, sortCustody,
  type CustodyRecord, type GateBoard,
} from "../gate-board";

const TESLA = "33333333-3333-3333-3333-333333333333";
const board = fx.tesla as unknown as GateBoard;
const custodyOf = (vehicle: string) => board.custody.find((c) => c.vehicle === vehicle) as CustodyRecord;

afterEach(() => vi.unstubAllGlobals());

describe("one owner's board", () => {
  it("holds that owner's cars and no other owner's, in every list (rule 14)", () => {
    expect(board.fleet_operator_id).toBe(TESLA);
    const owners = new Set([
      ...board.passes.map((p) => p.fleet_operator_id),
      ...board.custody.map((c) => c.fleet_operator_id),
      ...board.alerts.map((a) => a.owner),
    ]);
    expect(owners).toEqual(new Set([TESLA, "Tesla Robotaxi TN"]));
    expect(board.alerts.every((a) => a.owner === "Tesla Robotaxi TN")).toBe(true);
  });

  it("is a board when the RPC answers one, and not when it refuses an owner it does not know", () => {
    expect(isGateBoard(board)).toBe(true);
    expect(isGateBoard(fx.unknown_owner)).toBe(false);
  });

  it("asks the engine for the named owner at the twin depot, and nothing else", async () => {
    const calls: { url: string; body: unknown }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify(fx.tesla), { status: 200 });
    });
    const reply = await fetchGateBoard(TESLA);
    expect(isGateBoard(reply)).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toMatch(/\/rest\/v1\/rpc\/ottoq_gate_board$/);
    expect(calls[0].body).toEqual({ p_depot_id: "11111111-1111-1111-1111-111111111111", p_fleet_operator_id: TESLA, p_limit: 60 });
  });

  it("classifies a missing function as not installed and a refused one as not granted", () => {
    expect(classifyGateBoardError(new Error('OTTO-Q rpc ottoq_gate_board 404: {"code":"PGRST202"}'))).toBe("not_enabled");
    expect(classifyGateBoardError(new Error('OTTO-Q rpc ottoq_gate_board 401: {"code":"42501"}'))).toBe("not_granted");
    expect(classifyGateBoardError(new Error("fetch failed"))).toBe("error");
  });
});

describe("what the owner reads", () => {
  it("says how many of the owner's cars came in and went out", () => {
    expect(countsText(board.counts)).toBe("3 in · 4 out · 3 came in and are still in the depot");
    expect(alertCountsText(board.counts)).toBe("2 identities not confirmed");
  });

  it("says a car with no plate on record was known by its own data only", () => {
    expect(identityText(board.alerts[0].identity)).toBe("the car's own data (no plate on record)");
    expect(identityText(board.passes[0].identity)).toBe("plate TN-AV-059");
  });

  it("gives a car that was in the depot before the run its exit half, and names the services done", () => {
    const c = custodyOf("Tesla-AV-059");
    expect(custodyMeta(c).label).toBe("Left ready");
    expect(custodyTimes(c)).toBe("in the depot before the run began · out 8:26 AM");
    expect(conditionText(c.soc_out, c.tread_out_mm, c.soil_out)).toBe("100% · tread 7.7 mm · soil 8%");
    expect(servicesText(c.services_done)).toBe("Done, in order: interior tidy, fast charge");
    expect(servicesText(["charge_dcfc"])).toBe("Done: fast charge");
  });

  it("lists the car still in the depot first, then the cars that left, newest first", () => {
    expect(sortCustody(board.custody).map((c) => c.vehicle)).toEqual(["Tesla-AV-052", "Tesla-AV-059", "Tesla-RT-004", "Tesla-AV-047"]);
  });

  it("marks the soil readings taken before 0857 as out of date", () => {
    expect(board.passes.filter(soilIsStale).map((p) => p.vehicle)).toEqual(["Tesla-RT-004", "Tesla-AV-052", "Tesla-AV-047"]);
  });

  it("says the work open as a car went out in plain words", () => {
    // No car went out with work open on the captured run; these are the kinds ottoq_departure_open_items writes.
    expect(openItemText({ kind: "charge_short", soc_pct: 82.4, target_pct: 100 })).toBe("charge 82% of its 100% target");
    expect(openItemText({ kind: "service_open", svc: "exterior_wash", status: "pending" })).toBe("exterior wash not done");
    expect(openItemText({ kind: "card_work_owed", svc: "software_update" })).toBe("software update owed");
    expect(openItemText({ kind: "card_work_owed", svc: "item_retrieval" })).toBe("lost-item pickup owed");
    expect(openItemText({ kind: "card_work_owed" })).toBe("a service owed");
  });
});
