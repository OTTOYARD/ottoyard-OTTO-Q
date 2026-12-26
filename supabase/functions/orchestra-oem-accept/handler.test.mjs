import { test } from "vitest";
import assert from "node:assert/strict";
import { makeHandler, readGrants, scope } from "./handler.ts";

const user = "11111111-1111-1111-1111-111111111111";
const depot = "22222222-2222-2222-2222-222222222222";
const fleet = "33333333-3333-3333-3333-333333333333";
const taskId = "44444444-4444-4444-4444-444444444444";
const other = "55555555-5555-5555-5555-555555555555";
const now = Date.parse("2026-12-12T06:00:00Z");
function fixture(overrides = {}) {
  const submissions = [];
  const gate = { depotId: depot, fleetOperatorId: fleet, state: "pending", expiresAt: "2026-12-12T06:05:00Z" };
  const grants = readGrants(JSON.stringify([{ user_id: user, depot_id: depot, fleet_operator_id: fleet }]));
  const handler = makeHandler({
    authenticate: async (token) => token === "fixture" ? user : null,
    hasApprover: (id) => grants.has(id),
    mayApprove: (id, row) => grants.get(id)?.has(scope(row.depotId, row.fleetOperatorId)) ?? false,
    loadGate: async () => gate,
    async submit(id, payload) { submissions.push([id, payload]); return 200; },
    now: () => now,
    ...overrides,
  });
  const request = (body, token = "fixture") => handler(new Request("http://localhost", {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: JSON.stringify(body),
  }));
  return { handler, request, submissions, gate };
}

test("approval uses the signed-in operator as audit identity", async () => {
  const { request, submissions } = fixture();
  const res = await request({ taskId, accepted: true });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { accepted: true });
  assert.deepEqual(submissions, [[taskId, { accepted: true, accepted_by: `oem_console:${user}` }]]);
});

test("rejection requires a useful reason and forwards trimmed text", async () => {
  const { request, submissions } = fixture();
  assert.equal((await request({ taskId, accepted: false, reason: "  a " })).status, 400);
  assert.equal((await request({ taskId, accepted: false, reason: "  Equipment still needs inspection. " })).status, 200);
  assert.deepEqual(submissions[0][1], { accepted: false, accepted_by: `oem_console:${user}`, reason: "Equipment still needs inspection." });
});

test("sign-in and a configured approver are mandatory before looking up a gate", async () => {
  const base = fixture();
  assert.equal((await base.request({ taskId, accepted: true }, "")).status, 401);
  assert.equal((await base.request({ taskId, accepted: true }, "expired")).status, 401);
  let lookups = 0;
  const ungranted = fixture({
    authenticate: async () => other,
    async loadGate() { lookups++; return null; },
  });
  assert.equal((await ungranted.request({ taskId, accepted: true })).status, 403);
  assert.equal(lookups, 0);
});

test("approval is limited to the exact fleet and depot pair", async () => {
  for (const key of ["depotId", "fleetOperatorId"]) {
    const { request, gate, submissions } = fixture();
    gate[key] = other;
    assert.equal((await request({ taskId, accepted: true })).status, 404);
    assert.equal(submissions.length, 0);
  }
});

test("resolved and expired gates never send decisions", async () => {
  const { request, gate, submissions } = fixture();
  gate.state = "accepted";
  assert.equal((await request({ taskId, accepted: true })).status, 409);
  gate.state = "pending";
  gate.expiresAt = new Date(now).toISOString();
  assert.equal((await request({ taskId, accepted: true })).status, 409);
  assert.equal(submissions.length, 0);
});

test("an upstream rejection or failure is never displayed as success", async () => {
  for (const [upstream, expected] of [[409, 409], [404, 404], [401, 502], [500, 502]]) {
    const { request } = fixture({ submit: async () => upstream });
    assert.equal((await request({ taskId, accepted: true })).status, expected);
  }
  const { request } = fixture({ submit: async () => { throw new Error("private upstream detail"); } });
  const response = await request({ taskId, accepted: true });
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /private upstream detail/);
});

test("no grants means no approvers; invalid configuration fails closed", () => {
  assert.equal(readGrants(undefined).size, 0);
  assert.throws(() => readGrants(JSON.stringify([{ user_id: user }])));
});
