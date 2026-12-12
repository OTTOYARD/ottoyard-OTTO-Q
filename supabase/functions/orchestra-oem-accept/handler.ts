const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

type Gate = { depotId: string; fleetOperatorId: string; state: string; expiresAt: string };
type Decision = { accepted: boolean; accepted_by: string; reason?: string };

export type Dependencies = {
  authenticate: (token: string) => Promise<string | null>;
  hasApprover: (userId: string) => boolean;
  mayApprove: (userId: string, gate: Gate) => boolean;
  loadGate: (taskId: string) => Promise<Gate | null>;
  submit: (taskId: string, decision: Decision) => Promise<number>;
  now: () => number;
};

export function readGrants(raw: string | undefined) {
  const grants = new Map<string, Set<string>>();
  if (raw === undefined) return grants;
  const rows: unknown = JSON.parse(raw);
  if (!Array.isArray(rows)) throw new Error("Invalid grant configuration");
  for (const row of rows) {
    if (!row || ![row.user_id, row.depot_id, row.fleet_operator_id]
      .every((id) => typeof id === "string" && ID.test(id))) {
      throw new Error("Invalid grant configuration");
    }
    const user = row.user_id.toLowerCase();
    const scopes = grants.get(user) ?? new Set<string>();
    scopes.add(scope(row.depot_id, row.fleet_operator_id));
    grants.set(user, scopes);
  }
  return grants;
}

export function scope(depotId: string, fleetOperatorId: string) {
  return `${depotId.toLowerCase()}:${fleetOperatorId.toLowerCase()}`;
}

function json(status: number, body: object) {
  return Response.json(body, { status, headers: { ...cors, "Cache-Control": "no-store" } });
}

export function makeHandler(deps: Dependencies) {
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method !== "POST") return json(405, { error: "Method not allowed." });
    const token = /^Bearer ([^\s]+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
    if (!token) return json(401, { error: "Sign in to approve or reject a vehicle." });

    try {
      const userId = await deps.authenticate(token);
      if (!userId || !ID.test(userId)) return json(401, { error: "Sign in to approve or reject a vehicle." });
      if (!deps.hasApprover(userId)) return json(403, { error: "You don’t have permission to respond to this gate." });

      const body = await req.json().catch(() => null);
      const taskId = body?.taskId;
      const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
      if (typeof taskId !== "string" || !ID.test(taskId) || typeof body?.accepted !== "boolean") {
        return json(400, { error: "A valid task and decision are required." });
      }
      if (!body.accepted && (reason.length < 3 || reason.length > 500)) {
        return json(400, { error: "Enter a rejection reason of 3 to 500 characters." });
      }

      const gate = await deps.loadGate(taskId);
      if (!gate || !deps.mayApprove(userId, gate)) {
        return json(404, { error: "This gate is not available to your account." });
      }
      const expires = Date.parse(gate.expiresAt);
      if (gate.state !== "pending" || !Number.isFinite(expires) || expires <= deps.now()) {
        return json(409, { error: "This gate has expired or has already been resolved." });
      }

      const status = await deps.submit(taskId, {
        accepted: body.accepted,
        accepted_by: `oem_console:${userId}`,
        ...(body.accepted ? {} : { reason }),
      });
      if (status >= 200 && status < 300) return json(200, { accepted: body.accepted });
      if (status === 409) return json(409, { error: "This gate has expired or has already been resolved." });
      if (status === 404) return json(404, { error: "This gate is not available to your account." });
      return json(502, { error: "OTTO-Q did not confirm the decision. Refresh the gate before trying again." });
    } catch {
      return json(503, { error: "Vehicle approval is temporarily unavailable." });
    }
  };
}
