import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { makeHandler, readGrants, scope } from "./handler.ts";

const url = Deno.env.get("SUPABASE_URL");
const anon = Deno.env.get("SUPABASE_ANON_KEY");
const coreUrl = Deno.env.get("ORCHESTRA_OEM_CORE_URL");
const coreKey = Deno.env.get("ORCHESTRA_OEM_CORE_SERVICE_KEY");
const grants = readGrants(Deno.env.get("ORCHESTRA_OEM_APPROVER_GRANTS"));
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const auth = url && anon ? createClient(url, anon, opts) : null;
const core = coreUrl && /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(coreUrl) && coreKey
  ? createClient(coreUrl, coreKey, opts)
  : null;

Deno.serve(makeHandler({
  async authenticate(token) {
    if (!auth || !core) throw new Error("Approval not configured");
    const { data, error } = await auth.auth.getUser(token);
    return error ? null : data.user?.id ?? null;
  },
  hasApprover: (userId) => grants.has(userId.toLowerCase()),
  mayApprove: (userId, gate) => grants.get(userId.toLowerCase())
    ?.has(scope(gate.depotId, gate.fleetOperatorId)) ?? false,
  async loadGate(taskId) {
    if (!core) throw new Error("Approval not configured");
    const { data: task, error } = await core.from("schedule_tasks")
      .select("depot_id, vehicle_id, oem_acceptance_state, oem_acceptance_expires_at")
      .eq("id", taskId).maybeSingle();
    if (error) throw error;
    if (!task?.depot_id || !task.vehicle_id) return null;
    const { data: vehicle, error: vehicleError } = await core.from("vehicles")
      .select("fleet_operator_id").eq("id", task.vehicle_id).maybeSingle();
    if (vehicleError) throw vehicleError;
    if (!vehicle?.fleet_operator_id) return null;
    return {
      depotId: task.depot_id,
      fleetOperatorId: vehicle.fleet_operator_id,
      state: task.oem_acceptance_state ?? "",
      expiresAt: task.oem_acceptance_expires_at ?? "",
    };
  },
  async submit(taskId, decision) {
    if (!core || !coreKey) throw new Error("Approval not configured");
    const response = await fetch(`${coreUrl}/functions/v1/otto-q-api/api/v1/tasks/${taskId}/oem-accept`, {
      method: "POST",
      headers: { Authorization: `Bearer ${coreKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(decision),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return response.status;
    }
    const result = await response.json().catch(() => null);
    return result?.data?.task_id === taskId
      && result?.data?.oem_state === (decision.accepted ? "accepted" : "rejected")
      ? response.status
      : 502;
  },
  now: Date.now,
}));
