// The gate arches, as the fleet owner sees them: every one of the owner's cars that came in through the arrival arch
// and went out through the exit arch, what the arches read, and one custody record per visit (otto-q-core 0855-0857,
// public.ottoq_gate_board with the owner named). The custody record is what the owner keeps: the car's condition when
// the depot took it and when it gave it back, the services done, and whether it left ready.
//
// READ-ONLY by design: there is nothing to press here. The arches confirm and read each car; they never hold one
// (CLAUDE.md rule 9). Only the picked owner's cars show (rule 14), and nothing is asked with no owner picked.
//
// Clocks: every time here is the run's SIMULATION clock, Nashville local. No mock data: before 0855 is applied this
// panel says so and shows nothing else.
import { ArrowDownLeft, ArrowUpRight, PlugZap, ScanLine } from "lucide-react";
import { useGateBoard } from "@/hooks/use-gate-board";
import { humanize, simTime } from "@/lib/twin/model";
import type { Tone } from "@/lib/agent-requests";
import { Chip, Section } from "@/components/live/ui";
import {
  alertCountsText, alertMeta, conditionText, countsText, custodyMeta, custodyTimes, damageText, directionLabel,
  identityText, isGateBoard, openItemText, servicesText, soilIsStale, sortCustody,
  type CustodyRecord, type GateAlertRow, type GateBoard, type GatePass,
} from "@/lib/gate-board";

const TONE: Record<Tone, string> = {
  open: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  good: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
  bad: "border-red-500/30 bg-red-500/15 text-red-300",
  warn: "border-amber-500/30 bg-amber-500/15 text-amber-300",
  muted: "border-border bg-secondary text-muted-foreground",
};

const title = <span className="inline-flex items-center gap-2"><ScanLine className="h-4 w-4" />Gate arches</span>;

function AlertRow({ a }: { a: GateAlertRow }) {
  const m = alertMeta(a.alert);
  return (
    <li className="space-y-1 px-3 py-2 [overflow-wrap:anywhere]" data-testid="gate-alert">
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip tone={TONE[m.tone]} title={m.explain}>{m.label}</Chip>
        <span className="font-mono text-xs">{a.vehicle ?? a.vehicle_id.slice(0, 8)}</span>
        <span className="ml-auto text-[11px] text-muted-foreground">{directionLabel(a.direction)} · {simTime(a.passed_at)}</span>
      </div>
      {a.alert === "gate.identity_unconfirmed" ? (
        <p className="text-[11px] text-muted-foreground">Identified by {identityText(a.identity)}.</p>
      ) : null}
      {a.open_items.length ? (
        <p className="text-[11px] text-red-300">Open as it left: {a.open_items.map(openItemText).join("; ")}.</p>
      ) : null}
    </li>
  );
}

function CustodyRow({ r }: { r: CustodyRecord }) {
  const m = custodyMeta(r);
  const services = servicesText(r.services_done);
  const damage = damageText(r.damage_in_custody);
  const open = r.open_items_at_exit ?? [];
  return (
    <li className="space-y-1 px-3 py-2 [overflow-wrap:anywhere]" data-testid="gate-custody">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-xs">{r.vehicle ?? r.vehicle_id.slice(0, 8)}</span>
        <Chip tone={TONE[m.tone]} title={m.explain}>{m.label}</Chip>
        <span className="ml-auto text-[11px] text-muted-foreground">{custodyTimes(r)}</span>
      </div>
      <p className="text-[11px] text-muted-foreground">
        {r.custody_began === "before_the_run" ? "In: not read" : `In: ${conditionText(r.soc_in, r.tread_in_mm, r.soil_in)}`}
        {r.departed_at ? ` → Out: ${conditionText(r.soc_out, r.tread_out_mm, r.soil_out)}` : ""}
      </p>
      {services ? <p className="text-[11px] text-muted-foreground">{services}</p> : null}
      {damage ? <p className="text-[11px] text-red-300">{damage}</p> : null}
      {open.length ? <p className="text-[11px] text-red-300">Open as it left: {open.map(openItemText).join("; ")}.</p> : null}
    </li>
  );
}

function PassRow({ p }: { p: GatePass }) {
  const Icon = p.direction === "in" ? ArrowDownLeft : ArrowUpRight;
  const verdict = p.verdict === "open_work" ? "work open" : p.verdict === "clear" ? "clear" : humanize(p.verdict).toLowerCase();
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-1 text-xs [overflow-wrap:anywhere]" data-testid="gate-pass">
      <Icon className={`h-3.5 w-3.5 ${p.direction === "in" ? "text-sky-300" : "text-emerald-300"}`} />
      <span className="font-mono">{p.vehicle ?? p.vehicle_id.slice(0, 8)}</span>
      <span className="text-[11px] text-muted-foreground">{verdict} · {identityText(p.identity)}</span>
      {soilIsStale(p) ? (
        <span className="text-[11px] text-amber-300" title="Recorded before otto-q-core 0857, when the arch read soil from a counter that was out of date">
          soil reading out of date
        </span>
      ) : null}
      <span className="ml-auto text-[11px] text-muted-foreground">{simTime(p.passed_at)}</span>
    </li>
  );
}

function Board({ board, staleError }: { board: GateBoard; staleError: string | null }) {
  const run = board.run;
  const alertsText = alertCountsText(board.counts);
  const custody = sortCustody(board.custody);
  const owner = board.passes[0]?.owner ?? board.custody[0]?.owner ?? null;
  const off = [!board.arches.arrival ? "the arrival arch" : null, !board.arches.exit ? "the exit arch" : null].filter(Boolean);
  return (
    <Section
      title={title}
      right={
        <span className="text-[11px] text-muted-foreground">
          {run.sim_run_id ? `${run.status === "running" ? "Live run" : run.status === "paused" ? "Run paused" : "Last run"} · ${simTime(run.sim_clock)} sim time` : "No run at this depot yet"}
        </span>
      }
    >
      <div className="space-y-3" data-testid="gate-arches">
        <p className="text-xs">{owner ? `${owner} · ` : ""}{countsText(board.counts)}</p>
        <p className="text-[11px] text-muted-foreground">
          An arch at each gate identifies each of your cars as it comes in and goes out, and reads its condition. Each
          visit leaves a signed custody record: how the car was when the depot took it, how it was when the depot gave it
          back, and what was done. The arches do not hold a car: a car that goes out with work open raises an alert here.
        </p>
        {off.length ? <p className="text-[11px] text-amber-300">Switched off on this run: {off.join(" and ")}.</p> : null}
        {staleError ? (
          <p className="text-[11px] text-amber-300">The last read failed ({staleError}); this is the answer from before it.</p>
        ) : null}

        <div>
          <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <span>Alerts</span>{alertsText ? <span className="normal-case tracking-normal font-normal">{alertsText}</span> : null}
          </div>
          {board.alerts.length === 0 ? (
            <p className="text-xs text-muted-foreground">No alert from the arches about your cars on this run.</p>
          ) : (
            <ol className="max-h-[260px] divide-y divide-border overflow-auto rounded-md border border-border">
              {board.alerts.map((a) => <AlertRow key={`${a.pass_id}-${a.alert}`} a={a} />)}
            </ol>
          )}
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          <div className="min-w-0">
            <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <span>Custody records</span>{custody.length ? <span className="normal-case tracking-normal font-normal">{custody.length} visits</span> : null}
            </div>
            {custody.length === 0 ? (
              <p className="text-xs text-muted-foreground">None of your cars has passed an arch on this run yet.</p>
            ) : (
              <ol className="max-h-[420px] divide-y divide-border overflow-auto rounded-md border border-border">
                {custody.map((r) => <CustodyRow key={r.in_pass_id ?? r.out_pass_id ?? r.vehicle_id} r={r} />)}
              </ol>
            )}
          </div>
          <div className="min-w-0">
            <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <span>Latest passes</span>{board.passes.length ? <span className="normal-case tracking-normal font-normal">newest first</span> : null}
            </div>
            {board.passes.length === 0 ? (
              <p className="text-xs text-muted-foreground">None of your cars has passed an arch on this run yet.</p>
            ) : (
              <ol className="max-h-[420px] overflow-auto rounded-md border border-border py-1">{board.passes.map((p) => <PassRow key={p.pass_id} p={p} />)}</ol>
            )}
          </div>
        </div>
      </div>
    </Section>
  );
}

export function GateArchesPanel({ fleetOperatorId }: { fleetOperatorId: string | null }) {
  const q = useGateBoard(fleetOperatorId);

  if (!fleetOperatorId) {
    return (
      <Section title={title}>
        <p className="text-xs text-muted-foreground">
          Pick your fleet in "Viewing as" to see your cars' passes through the depot's gate arches and each visit's custody
          record. The engine answers one owner at a time, never all of them at once.
        </p>
      </Section>
    );
  }
  if (q.isLoading) return <Section title={title}><p className="text-xs text-muted-foreground">Reading the gate arches…</p></Section>;
  // A failed poll after a good answer keeps the answer on screen, said to be the one from before.
  if (q.error && (q.error.problem !== "error" || !q.data)) {
    if (q.error.problem !== "error") {
      return (
        <Section title={title}>
          <div className="space-y-1 text-xs text-muted-foreground">
            <p className="flex items-center gap-2 text-sm font-medium text-foreground">
              <PlugZap className="h-4 w-4" />The gate arches are built but not switched on yet
            </p>
            <p>
              {q.error.problem === "not_enabled"
                ? "OTTO-Q's gate board (otto-q-core 0855) is not installed yet."
                : "OTTO-Q's gate board is installed, but this cockpit has not been given its read (otto-q-core 0855 grants it)."}{" "}
              Once it is, each of your cars that comes in and goes out shows here with what the arches read, and each
              visit's custody record.
            </p>
          </div>
        </Section>
      );
    }
    return <Section title={title}><p className="text-xs text-red-300">Could not read the gate arches: {q.error.message}</p></Section>;
  }
  const board = q.data;
  if (!board) return null;
  if (!isGateBoard(board)) {
    const b = board as { message?: string; error?: string };
    return <Section title={title}><p className="text-xs text-muted-foreground">{b.message ?? (b.error ? humanize(b.error) : "OTTO-Q gave no answer.")}</p></Section>;
  }
  return <Board board={board} staleError={q.error ? q.error.message : null} />;
}
