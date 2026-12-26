# Orchestra OEM approvals after OTTO-Q authorization changes

This change replaces the Orchestra dialog's direct legacy write. The Orchestra
auth project validates the user session; its server-only grants tie a user to an
exact depot and fleet pair. The task and fleet come from OTTO-Q, not the browser.
The browser never receives the OTTO-Q service credential. Unconfigured users
cannot submit decisions. The removed vehicle-flag helper had no caller in this
repository; that feature was not brought back through this approval endpoint.

## Before either production release

1. Use separate non-production Auth and OTTO-Q projects. In the Orchestra Auth
   project's function settings, provision `ORCHESTRA_OEM_CORE_URL`,
   `ORCHESTRA_OEM_CORE_SERVICE_KEY`, and `ORCHESTRA_OEM_APPROVER_GRANTS` (a JSON
   array with `user_id`, `depot_id`, and `fleet_operator_id` UUIDs). Do not use
   an environment variable prefixed with `VITE_`, put credentials in source,
   or share them with webhook vendors. This bridge must run in the project
   that issued the Orchestra session, not in the separate OTTO-Q project.
2. Deploy only `orchestra-oem-accept` to the staging Auth project and the
   reviewed legacy guard to the staging OTTO-Q project. From a staging
   Orchestra build pointed at that Auth project, use the Fleet tab's real
   dialog to accept and reject seeded approvals. Verify the saved state and
   real operator audit attribution. Include a different fleet, depot,
   expired gate, and ungranted user in the access coverage.
3. Confirm every deployed OEM callback and OTTOW integration with its owner.
   The new Orchestra function is not an external callback replacement.
   Gate rollout on manual tow, triage, mission assignment, stage changes,
   cancellation, key management, and legitimate source ingest with automatic
   dispatch disabled. Do not use production incidents or vehicles for testing.
   Confirm the allowed vehicle scope before enabling automatic dispatch.
4. Roll out the Auth bridge and compatible client first, then the reviewed
   OTTO-Q guard. Verify both through the normal entry points and rotate the
   old source keys after their replacements are confirmed. Do not merge or
   deploy as part of this PR review. If the release fails, use a verified,
   guarded read-only fallback and route affected work to manual handling.
   Do not restore the unguarded legacy function.
