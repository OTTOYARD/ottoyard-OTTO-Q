import { useQuery } from "@tanstack/react-query";
import { TWIN_DEPOT_ID } from "@/lib/agent-requests";
import { classifyGateBoardError, fetchGateBoard, type GateBoardReply, type GateProblem } from "@/lib/gate-board";

/** A failed read, classified: 'not_enabled' / 'not_granted' are the expected states before 0855 is applied. */
export class GateBoardError extends Error {
  readonly problem: GateProblem;
  constructor(problem: GateProblem, message: string) {
    super(message);
    this.problem = problem;
  }
}

/**
 * The picked owner's gate board at the twin depot (otto-q-core 0855-0857): its cars' passes in and out, the alerts the
 * arches raised, and one custody record per visit. Nothing is asked with no owner picked: this cockpit sees one owner's
 * cars, never everyone's. Polls every 10 s while it answers; while the function is not installed or not granted it asks
 * once a minute, so the panel switches itself on when 0855 is applied.
 */
export function useGateBoard(fleetOperatorId: string | null, depotId: string = TWIN_DEPOT_ID) {
  return useQuery<GateBoardReply, GateBoardError>({
    queryKey: ["gate-board", fleetOperatorId, depotId],
    enabled: !!fleetOperatorId,
    queryFn: async () => {
      try {
        return await fetchGateBoard(fleetOperatorId as string, depotId);
      } catch (e) {
        throw new GateBoardError(classifyGateBoardError(e), e instanceof Error ? e.message : String(e));
      }
    },
    retry: (count, err) => err.problem === "error" && count < 2,
    refetchInterval: (query) => (query.state.error && query.state.error.problem !== "error" ? 60_000 : 10_000),
  });
}
