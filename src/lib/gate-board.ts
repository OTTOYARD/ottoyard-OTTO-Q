// The gate arches as OTTO-Q returns them for ONE owner (otto-q-core 0855-0857, public.ottoq_gate_board with the owner
// named): every pass of the owner's cars through the arrival arch at the east gate and the exit arch at the west gate,
// the alerts they raised, and one custody record per visit. The pure half, kept out of the component so it can be
// tested on the real capture. OTTO-PULSE has the same helpers for every owner (ottoyard-field-ops
// src/components/ottoq/gateBoard.ts); the two differ only in how a failed read is classified and in the fetch.
//
// READ-ONLY by design. The arches confirm and read; they never hold a car (CLAUDE.md rule 9). A car that goes out with
// work open raises an alert, and nothing at the arch stops it. This cockpit always names its owner and sees that
// owner's cars only (rule 14); the engine refuses an owner id it does not know.
//
// Clocks: passed_at, arrived_at and departed_at are the run's SIMULATION clock, shown in Nashville local time.
import { ottoqRpc } from "@/lib/otto-q-api";
import { TWIN_DEPOT_ID, classifyRequestsError, type RequestsProblem, type Tone } from "@/lib/agent-requests";
import { humanize, simTime } from "@/lib/twin/model";
import { listWords, plain, serviceWord } from "@/lib/twin/plainWords";

export type GateProblem = RequestsProblem;
/** Not installed (0855 not applied), installed but not granted to this cockpit, or a real failure. */
export const classifyGateBoardError = (err: unknown): GateProblem => classifyRequestsError(err);

export type GateDirection = 'in' | 'out';
export type GateVerdict = 'expected' | 'unexpected' | 'clear' | 'open_work';
export type GateAlert = 'gate.identity_unconfirmed' | 'gate.arrived_unexpected' | 'gate.departed_with_open_work'
  | 'gate.condition_changed';
export type CustodyState = 'in_custody' | 'returned_ready' | 'returned_with_open_work';

/** How the arch knew the car: its plate matched the one on record, or only the car's own data said who it was. */
export interface GateIdentity {
  by: 'plate' | 'vehicle_data_only' | string;
  vin?: string | null;
  make?: string | null;
  model?: string | null;
  plate_read?: string | null;
  plate_on_record?: string | null;
  vehicle_id?: string;
  asset_class_code?: string | null;
}

/** One thing still open on a car as it went out (otto-q-core ottoq_departure_open_items). */
export interface GateOpenItem {
  kind: 'charge_short' | 'fault_open' | 'service_open' | 'owner_hold' | 'tire_job_owed' | 'card_work_owed' | 'repair_needs_green_light' | string;
  soc_pct?: number;
  target_pct?: number;
  svc?: string;
  status?: string;
  visit_id?: string;
}

export interface GateReadings {
  tires?: { tread_mm?: number | null; per?: string };
  charge?: { soc_pct?: number | null; from?: string };
  sensors?: { health_pct?: number | null };
  body_damage?: string[];
  /** 0 clean to 1 the dirtiest. */
  exterior_soil?: number | null;
  /** Where the soil came from (0857). Absent on passes recorded before 0857, which read a stale counter. */
  exterior_soil_from?: 'wear_ledger' | 'need_profile' | string;
  underbody?: string;
}

export interface GatePass {
  pass_id: string;
  direction: GateDirection | string;
  arch: 'arrival_arch' | 'exit_arch' | string;
  passed_at: string;
  vehicle_id: string;
  vehicle?: string | null;
  make?: string | null;
  model?: string | null;
  fleet_operator_id?: string | null;
  owner?: string | null;
  visit_id?: string | null;
  identity: GateIdentity;
  readings: GateReadings;
  verdict: GateVerdict | string;
  open_items: GateOpenItem[];
  alerts: string[];
  reading_source?: 'device' | 'twin_truth' | string;
  payload_hash?: string;
  signature?: string;
  signature_key_id?: string;
}

export interface GateAlertRow {
  alert: GateAlert | string;
  pass_id: string;
  direction: GateDirection | string;
  passed_at: string;
  vehicle_id: string;
  vehicle?: string | null;
  owner?: string | null;
  open_items: GateOpenItem[];
  identity: GateIdentity;
}

/** One visit's custody record (ottoq_visit_custody, 0855/0856). */
export interface CustodyRecord {
  vehicle_id: string;
  vehicle?: string | null;
  owner?: string | null;
  fleet_operator_id?: string | null;
  visit_id?: string | null;
  arrived_at: string | null;
  departed_at: string | null;
  dwell_min: number | null;
  identity_in: string | null;
  identity_out: string | null;
  soc_in: number | null;
  soc_out: number | null;
  tread_in_mm: number | null;
  tread_out_mm: number | null;
  soil_in: number | null;
  soil_out: number | null;
  /** Damage that appeared while the depot had the car. NULL where nothing read the car when custody began. */
  damage_in_custody: string[] | null;
  services_done: string[];
  sdr_count: number;
  energy_kwh: number;
  open_items_at_exit: GateOpenItem[] | null;
  /** NULL while the car is still in the depot (0856). */
  contract_met: boolean | null;
  custody_state: CustodyState | string;
  custody_began: 'arrival_pass' | 'before_the_run' | string;
  in_pass_id: string | null;
  out_pass_id: string | null;
}

export interface GateCounts {
  in: number;
  out: number;
  in_custody: number;
  departed_with_open_work: number;
  identity_unconfirmed: number;
  arrived_unexpected: number;
  condition_changed: number;
}

export interface GateBoard {
  ok: true;
  depot_id: string;
  fleet_operator_id: string | null;
  run: { sim_run_id: string | null; status: string | null; sim_clock: string | null };
  arches: { arrival: boolean; exit: boolean };
  counts: GateCounts;
  alerts: GateAlertRow[];
  passes: GatePass[];
  custody: CustodyRecord[];
}

/** What the RPC can answer: the board, or a refusal such as an unknown owner. */
export type GateBoardReply = GateBoard | { ok: false; error?: string; message?: string };

export function isGateBoard(r: unknown): r is GateBoard {
  const b = r as Partial<GateBoard> | null | undefined;
  return !!b && b.ok === true && !!b.counts && Array.isArray(b.passes) && Array.isArray(b.custody) && Array.isArray(b.alerts);
}

/** How many passes, custody records and alerts the board lists, newest first. */
export const GATE_BOARD_LIMIT = 60;

/** One owner's gate board at the twin depot. Never called without an owner: this cockpit sees one owner's cars only. */
export function fetchGateBoard(fleetOperatorId: string, depotId: string = TWIN_DEPOT_ID, limit: number = GATE_BOARD_LIMIT) {
  return ottoqRpc<GateBoardReply>("ottoq_gate_board", {
    p_depot_id: depotId,
    p_fleet_operator_id: fleetOperatorId,
    p_limit: limit,
  });
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * "13 in · 12 out · 13 came in and are still in the depot". in_custody counts only the visits that began at the arrival
 * arch on this run (0856): the cars already in the depot when the run began are not in it, so it is never the depot's
 * whole count of cars.
 */
export function countsText(c: GateCounts): string {
  return `${c.in} in · ${c.out} out · ${c.in_custody} came in and ${c.in_custody === 1 ? 'is' : 'are'} still in the depot`;
}

/** The alerts the counts hold, in plain words, or null when there are none. */
export function alertCountsText(c: GateCounts): string | null {
  const parts = [
    c.departed_with_open_work ? plural(c.departed_with_open_work, 'car left with work open', 'cars left with work open') : null,
    c.condition_changed ? plural(c.condition_changed, 'car with new body damage', 'cars with new body damage') : null,
    c.arrived_unexpected ? plural(c.arrived_unexpected, 'car arrived without a plan', 'cars arrived without a plan') : null,
    c.identity_unconfirmed ? plural(c.identity_unconfirmed, 'identity not confirmed', 'identities not confirmed') : null,
  ].filter((x): x is string => x !== null);
  return parts.length ? parts.join(' · ') : null;
}

export function alertMeta(alert: string): { label: string; tone: Tone; explain: string } {
  switch (alert) {
    case 'gate.departed_with_open_work':
      return { label: 'Left with work open', tone: 'bad', explain: 'The exit arch saw this car go out with work still open. The arch does not hold a car; the crew must find out why it left.' };
    case 'gate.condition_changed':
      return { label: 'New body damage', tone: 'bad', explain: 'The exit arch found body damage the arrival arch did not see. It appeared while the depot had the car.' };
    case 'gate.arrived_unexpected':
      return { label: 'Arrived without a plan', tone: 'warn', explain: 'The car came in, but OTTO-Q had no plan for it to return.' };
    case 'gate.identity_unconfirmed':
      return { label: 'Identity not confirmed', tone: 'warn', explain: 'The arch could not match a plate. Only the car\'s own data said which car it is.' };
    default:
      return { label: humanize(alert.replace(/^gate\./, '')), tone: 'muted', explain: '' };
  }
}

export function custodyMeta(r: Pick<CustodyRecord, 'custody_state'>): { label: string; tone: Tone; explain: string } {
  switch (r.custody_state) {
    case 'in_custody': return { label: 'In the depot', tone: 'open', explain: 'The car has not gone out yet, so the visit has no result yet.' };
    case 'returned_ready': return { label: 'Left ready', tone: 'good', explain: 'It went out with nothing open: its charge at its target and every service it needed done.' };
    case 'returned_with_open_work': return { label: 'Left with work open', tone: 'bad', explain: 'It went out with work still open. The exit arch raised an alert.' };
    default: return { label: humanize(r.custody_state), tone: 'muted', explain: '' };
  }
}

/** "plate TN-AV-040", or why the arch could not confirm the car. */
export function identityText(i: GateIdentity | null | undefined): string {
  if (!i) return 'not read';
  if (i.by === 'plate') return `plate ${i.plate_read ?? i.plate_on_record ?? ''}`.trim();
  if (i.by === 'vehicle_data_only') {
    return i.plate_on_record ? `the car's own data (plate ${i.plate_on_record} not read)` : "the car's own data (no plate on record)";
  }
  return humanize(i.by);
}

/** One open item in plain words. */
export function openItemText(it: GateOpenItem): string {
  switch (it.kind) {
    case 'charge_short':
      return typeof it.soc_pct === 'number' && typeof it.target_pct === 'number'
        ? `charge ${Math.round(it.soc_pct)}% of its ${Math.round(it.target_pct)}% target`
        : 'charge below its target';
    case 'fault_open': return 'a fault still open';
    case 'service_open': return `${it.svc ? serviceWord(it.svc) : 'a service'} not done${it.status && it.status !== 'pending' ? ` (${plain(it.status)})` : ''}`;
    case 'owner_hold': return "its owner's hold";
    case 'tire_job_owed': return 'a tire job owed';
    // 0866: a service the car's needs card grades must-do, not on its visit yet.
    case 'card_work_owed': return `${it.svc ? serviceWord(it.svc) : 'a service'} owed`;
    case 'repair_needs_green_light': return `${it.svc ? serviceWord(it.svc) : 'a repair'} waiting for its owner's approval`;
    default: return humanize(it.kind).toLowerCase();
  }
}

export const directionLabel = (d: string): string => (d === 'in' ? 'In' : d === 'out' ? 'Out' : humanize(d));

/** Soil 0..1 as a percentage, or null. */
export function soilPct(s: number | null | undefined): number | null {
  return typeof s === 'number' && Number.isFinite(s) ? Math.round(s * 100) : null;
}

/** "83% · tread 7.1 mm · soil 20%": what one side of a visit read, missing parts left out. */
export function conditionText(soc: number | null, tread: number | null, soil: number | null): string {
  const parts = [
    typeof soc === 'number' ? `${Math.round(soc)}%` : null,
    typeof tread === 'number' ? `tread ${tread.toFixed(1)} mm` : null,
    soilPct(soil) !== null ? `soil ${soilPct(soil)}%` : null,
  ].filter((x): x is string => x !== null);
  return parts.length ? parts.join(' · ') : '--';
}

/** When custody began and ended, on the run's sim clock. */
export function custodyTimes(r: Pick<CustodyRecord, 'arrived_at' | 'departed_at' | 'custody_began' | 'dwell_min'>): string {
  const from = r.custody_began === 'before_the_run' ? 'in the depot before the run began' : `in ${simTime(r.arrived_at)}`;
  if (!r.departed_at) return `${from} · still in the depot`;
  const dwell = typeof r.dwell_min === 'number' ? ` · ${Math.round(r.dwell_min)} min` : '';
  return `${from} · out ${simTime(r.departed_at)}${dwell}`;
}

/**
 * The services done on the visit as one line, in the order they were completed: "Done: fast charge", or "Done, in
 * order: inspection, interior tidy, fast charge, wash, inspection". In order because a service can be done twice on one
 * visit (an inspection on arrival and the readiness check before the car leaves), and a set would read as a mistake.
 * null when nothing was done.
 */
export function servicesText(services: string[] | null | undefined): string | null {
  const s = (services ?? []).map(serviceWord).filter(Boolean);
  if (!s.length) return null;
  return s.length === 1 ? `Done: ${s[0]}` : `Done, in order: ${s.join(", ")}`;
}

/** Damage that appeared in custody, or null when there is none to say. */
export function damageText(d: string[] | null | undefined): string | null {
  if (d === null || d === undefined) return null;
  return d.length ? `New damage in the depot's custody: ${listWords(d.map(plain))}` : null;
}

/** Custody records with alerts first: work open, then in the depot, then left ready; newest first within each. */
export function sortCustody(records: CustodyRecord[]): CustodyRecord[] {
  const rank = (r: CustodyRecord) => (r.custody_state === 'returned_with_open_work' ? 0 : r.custody_state === 'in_custody' ? 1 : 2);
  const at = (r: CustodyRecord) => r.departed_at ?? r.arrived_at ?? '';
  return [...records].sort((a, b) => rank(a) - rank(b) || at(b).localeCompare(at(a)));
}

/** A soil reading recorded before 0857 came from a stale counter; say so where it is shown. */
export const soilIsStale = (p: Pick<GatePass, 'readings'>): boolean =>
  typeof p.readings?.exterior_soil === 'number' && !p.readings.exterior_soil_from;
