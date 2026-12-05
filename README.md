# Welcome to your Lovable project

## Project info

**URL**: https://lovable.dev/projects/10c7ad26-937b-4b92-85cd-b8ea79d185b9

## How can I edit this code?

There are several ways of editing your application.

**Use Lovable**

Simply visit the [Lovable Project](https://lovable.dev/projects/10c7ad26-937b-4b92-85cd-b8ea79d185b9) and start prompting.

Changes made via Lovable will be committed automatically to this repo.

**Use your preferred IDE**

If you want to work locally using your own IDE, you can clone this repo and push changes. Pushed changes will also be reflected in Lovable.

The only requirement is having Node.js & npm installed - [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating)

Follow these steps:

```sh
# Step 1: Clone the repository using the project's Git URL.
git clone <YOUR_GIT_URL>

# Step 2: Navigate to the project directory.
cd <YOUR_PROJECT_NAME>

# Step 3: Install the necessary dependencies.
npm i

# Step 4: Start the development server with auto-reloading and an instant preview.
npm run dev
```

**Edit a file directly in GitHub**

- Navigate to the desired file(s).
- Click the "Edit" button (pencil icon) at the top right of the file view.
- Make your changes and commit the changes.

**Use GitHub Codespaces**

- Navigate to the main page of your repository.
- Click on the "Code" button (green button) near the top right.
- Select the "Codespaces" tab.
- Click on "New codespace" to launch a new Codespace environment.
- Edit files directly within the Codespace and commit and push your changes once you're done.

## The dashboard's tabs (live from OTTO-TWIN)

Every tab reads the run that is live on the twin depot (OTTOYARD Nashville Flagship) through the shared twin
layer in `src/lib/twin` and the panels in `src/components/live`, the same files OTTO-PULSE carries. With no live
run, each tab says so; nothing falls back to seeded or remembered data. "Viewing as" scopes every panel to one
owner's vehicles.

| Tab | What it shows | Source |
|---|---|---|
| Overview | the live depot in 3D (OTTO-TWIN's own scene, framed), fleet by stage, how many of the vehicles in scope each depot machine is at work on, the latest decisions | OTTO-TWIN `/view.html`, `ottoq_depot_cards`, twin snapshot, `ottoq_activity_feed` |
| Fleet | each vehicle, its work card, the depot's machines at work on it, its visit stage by stage, OTTO-Q's decisions about it; with an owner picked, its cars' passes through the gate arches and each visit's custody record, what the owner's own agent set on its cars (charge limit, holds, service orders: on each card and in "Set by your agent"), and what outside agents asked about that owner's vehicles and what became of each ask (all read-only; the depot crew decides requests in OTTO-PULSE) | `ottoq_depot_cards`, twin snapshot, `ottoq_gate_board` (otto-q-core 0855-0857), `ottoq_owner_board` (otto-q-core 0605/0606), `ottoq_agent_requests_for_operator` (otto-q-core 0559, readable here once 0560 is applied; until then each panel says it is built but not switched on) |
| Depots | stall occupancy (a faulted charger reads down, with its fault and repair time; a stall says what its charge arm is doing) and the reservation board | `ottoq_depot_cards`, depot layout, twin snapshot |
| Energy | site power balance, battery, tariff, charging now | twin snapshot, `ottoq_twin_events_window` |
| Incidents | what went wrong this run, and standing depot conditions, including a car kept from leaving unfinished and a car held past the readiness gate's limit for a person (vehicle first: no car leaves with a service still needed) | `ottoq_run_event_feed` (the twin's Events wording) |
| Performance | the five KPIs, the learning loop's dial ledger, who is coming back, the site power plan | `/sim_runs/:id/kpis`, `ottoq_dial_promotion_ledger`, `ottoq_twin_appointments`, `service_profiles` |

## The depot's machines, for an owner

Chase, 2026-11-09: *"Orchestra needs just user/asset/vehicle owner detail from a stall or stage perspective."*

The depot has a charge arm at each fast charger, a cleaning arm over each fast charger, and a wash machine in each
wash bay. An owner reads them only through its own cars:

- **On each car's card (Fleet).** At rest, one line for each machine at work on the car: the charge arm connects, is
  connected or disconnects (with a retry, when there was one), the cabin clean with its end time and a meter, the wash
  or the detail with its end time. A finished clean keeps its line with the time it was done.
- **In the opened card.** "Visit plan" lists the visit stage by stage: done, under way, to come, each with its station
  ("fast charger 07", "wash bay 02"), its times, and who does it (the charge arm connects the car, the cleaning arm,
  the wash machine, the charger's own sensors). A stage with no tag is a technician's, or needs no one. Under it, "The
  depot's machines on this visit" says what each of those machines does to the car, in a few plain sentences.
- **In the vehicle list.** A line counts the vehicles each machine is at work on. A click on one shows only those.
- **On the Overview.** The same three counts, for the vehicles in scope.
- **On the Depots tab.** Stall use is depot-wide. A stall names its car only when the car is the owner's.

It all reads the shared twin layer (`src/lib/twin/robots.ts`, `src/components/live/MachineLines.tsx`). What a machine
is comes from `src/lib/twin/robotFacts.json`, a byte copy of the twin's `public/cad/robot-facts.json`. What it is
doing comes from the twin snapshot and `ottoq_depot_cards`. The depot crew's view of every machine is OTTO-PULSE's
Robots tab, and the engineering model is the twin's Robotics tab: neither is in this cockpit.
Screenshots: `docs/screenshots/2026-11-09-robots/` (its README says which are a staged scene).

## Your cars at the depot's gates

An arch at each gate of the twin depot identifies every car that comes in and goes out and reads its condition: its
charge, its tires, how dirty it is and any body damage (otto-q-core 0855-0857). With an owner picked, the Fleet tab's
**Gate arches** panel shows that owner's cars only (`src/components/live/GateArchesPanel.tsx`, `src/lib/gate-board.ts`,
`src/hooks/use-gate-board.ts`):

- **Alerts:** a car that left with work open, new body damage while the depot had the car, a car that arrived with no
  plan, a car the arch could not match to a plate.
- **Custody records:** one per visit. Each has the car's condition when the depot took it and when it gave it back,
  the services done in the order they were done, and whether it left ready. A car that was in the depot before the run
  began has the exit half only.
- **Latest passes:** newest first.

It reads `ottoq_gate_board` with the owner named, every 10 s, and changes nothing. With no owner picked it asks nothing:
the engine answers one owner at a time. The arches never hold a car: a car that goes out with work open raises an
alert, and the depot crew finds out why in OTTO-PULSE, which reads the same board for every owner. Every time is the
run's sim clock, Nashville time. Screenshot: `docs/screenshots/2026-12-04-gate-arches/`.

## The live 3D depot on the Overview tab

The Overview tab opens on the twin depot in 3D: OTTO-TWIN's own scene, motion and snapshots, framed from
`<twin>/view.html` (`src/components/live/TwinDepotView.tsx`, contract in `src/lib/twin/twinView.ts`, the twin's side
in ottoyarddepot-sim `docs/LIVE-VIEW.md`). Before a run starts it shows the empty depot; once one is live the cars
move as they do in the twin. Opened from the twin (`?source=twin&run=`), it shows that run, like every other panel.
It can be turned from any corner or a pole at the middle of the lot, followed car by car, and made full screen.
It stops drawing while it is scrolled out of view. `VITE_TWIN_URL` points it at another twin (a preview, or
`http://localhost:8080` in development).

## Opened from an owner's agent's receipt

An owner's personal agent (Chase's Hermes, first) can set what its own cars need through OTTO-Q's agent gateway: how
full they charge, services, holds (otto-q-core 0605, `PERSONAL_AGENT.md` there). Every receipt it gets back ends with a
link here:

    ?source=agent&run=<sim_run_id>&owner=<fleet_operator_id>&tab=fleet&command=<command_id>

Opened, OrchestrAV opens as that owner on the Fleet tab, with the command's receipt on top in OTTO-Q's own words and
where it stands now (in force, undone, refused, or lifted when its run ended); the cars it touched are ringed and
listed first when it touched some of them (`src/lib/agentLink.ts`, `src/components/agents/OwnerAgent.tsx`). It does
not pin the run as a twin link does: a stop or reset of the twin lifts everything an agent set, and the receipt says
so. Read-only: the agent changes these, never this cockpit. Screenshots: `docs/screenshots/2026-10-03-owner-agent/`.

Any agent can now come in with OTTOYARD's demo passcode instead of an issued key (otto-q-core 0607). Each accepted
change carries a confirmation code, `OQ-XXXX-XXXX`; the agent relays it with the link, and the receipt here and every
row of "Set by your agent" show the same code beside it, with the agent's own name ("Grok · passcode") (0608).

## What technologies are used for this project?

This project is built with:

- Vite
- TypeScript
- React
- shadcn-ui
- Tailwind CSS

## How can I deploy this project?

Simply open [Lovable](https://lovable.dev/projects/10c7ad26-937b-4b92-85cd-b8ea79d185b9) and click on Share -> Publish.

## Can I connect a custom domain to my Lovable project?

Yes, you can!

To connect a domain, navigate to Project > Settings > Domains and click Connect Domain.

Read more here: [Setting up a custom domain](https://docs.lovable.dev/tips-tricks/custom-domain#step-by-step-guide)
