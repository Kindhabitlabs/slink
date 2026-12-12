# Slink

Stop-and-go traffic waves form because drivers only react to the car directly ahead. Each small brake tap grows into a jam behind. Slink recommends the steady average speed of the traffic ahead. If you hold that speed, you ride through the wave without braking.

## Research notes (2026-12-11)

Findings from the simulators. They are models, not real roads: none of this is evidence from
real traffic. Highway travel times are on-road only (they exclude waiting to enter or merge) and
mix mainline and ramp routes.

- **Ring road** (no bottleneck): 5-10% Slink cars cut speed swings by about 70-80% and brakes by
  about 70-95%. Data up to 60 s old barely matters there, because a ring's average speed is the
  same everywhere.
- **Highway with an on-ramp** (rush hour): the plain "average speed ahead" rule smooths waves but
  slows the road (about 10% less throughput, much longer trips). Slink cars slow early and leave
  gaps the merge can't use.
- **Gap cap** (Slink cars may not leave more than k times a normal gap): in these simulation settings, k = 1.2
  avoids the highway throughput loss (about 20% fewer brakes on the tuning seeds; on held-out
  seeds travel time was +1.3% and brakes about 12% lower) but removes the ring benefit. k = 6 keeps
  the ring benefit but hurts the highway. One fixed k across both (4 seeds):

  | k   | Ring 10% swing / brakes (base 9.1 mph / 163) | Highway 20% exits / travel / brakes (base 100% / 100% / 76) |
  | --- | -------------------------------------------- | ----------------------------------------------------------- |
  | 1.2 | 8.9 / 157                                    | 101% / 93% / 52                                             |
  | 2   | 7.7 / 149                                    | 95% / 130% / 99                                             |
  | 3   | 5.0 / 67                                     | 87% / 176% / 120                                            |
  | 6   | 1.7 / 8                                      | 87% / 177% / 111                                            |

- **Open question:** Slink probably needs to recognise the situation (a free-moving wave vs a
  capacity bottleneck) or use a different principle. This is a product decision, not tuned yet.
- **Data freshness (simulated highway):** in the highway model, traffic data 30 s old loses much
  of the benefit. Real roads are untested. If it holds there, it favours phone-to-phone or car-to-car data over slower traffic feeds.
- **Fairness:** at 20% Slink, ramp drivers merge about 7% less often.

## Live links

Every push to `main` rebuilds and publishes the site with GitHub Pages (see `.github/workflows/pages.yml`).

- Home: https://kindhabitlabs.github.io/slink/
- Simulator: https://kindhabitlabs.github.io/slink/sim/
- Phone app: https://kindhabitlabs.github.io/slink/phone/ (HTTPS, so phone GPS works here)

## Folder map

- `packages/core` is the shared algorithm.
  - `src/slinkController.ts` is the speed-advice brain.
  - `src/humanDriver.ts` is the model of a normal driver.
  - `src/ringRoad.ts` is the simulation engine.
  - `src/metrics.ts` has the brake and fuel stats.
  - `scripts/benchmark.ts` is a headless comparison.
- `apps/sim` is the browser simulator.
- `apps/phone` is the phone web app.
- `server` is the live relay between Slink phones.

## Getting started

1. Run `npm install`.
2. Run `code slink.code-workspace` (or `code .`).
3. Install the recommended extensions when VS Code asks.

## How to run each part

From the terminal:

- `npm run sim` starts the simulator (port 5173).
- `npm run phone` starts the phone app (port 5174).
- `npm run server` starts the relay server (port 8787).
- `npm test` runs the tests.
- `npm run benchmark` runs the headless benchmark.
- `npm run typecheck` checks the types.

From VS Code:

- Open Terminal, then Run Task..., and pick a task such as "Run simulator" or "Run tests".
- Open the Run and Debug panel to debug the simulator, phone app, server or benchmark.

## Where to change things

- Tuning constants for the advice are at the top of `packages/core/src/slinkController.ts` (`DEFAULT_SLINK_CONFIG`).
- Constants for the normal driver model are at the top of `packages/core/src/humanDriver.ts` (`DEFAULT_IDM`).
- Simulator defaults are in `apps/sim`.
- The phone settings screen is in `apps/phone`.

## Safety

The phone app is advisory only. Test it as a passenger first. Never interact with it while driving.

## Phone app

The phone app shows one big number: the steady speed (mph) that avoids stop-and-go traffic. A coloured band says what to do: SPEED UP (green), EASE OFF (yellow), HOLD (blue) or NO DATA (grey).

Run it:

1. `npm run phone`, then open http://localhost:5174 on your computer.
2. Read the safety message and tap "I understand, start".

- **Demo mode** (the default) runs a simulated ring road, so it works on any computer with no GPS and no internet.
- **On a phone:** the phone and computer must be on the same Wi-Fi. Open `http://<computer-ip>:5174` on the phone. Phone browsers only allow GPS on HTTPS pages, so real GPS testing needs the app hosted on HTTPS (to be set up later). Demo mode works over plain http.
- **Live mode:** tap the gear (when parked), set Data source to Live, and tick TomTom and/or Peers.
- **TomTom key (free):** sign up at https://developer.tomtom.com, create an app, and copy its API key. Paste it into Settings under "TomTom API key". It is stored only in your browser's local storage on that device.
- **Trip log:** tap Record to log one row per second, then "Export CSV" to download it.

Safety: Slink gives advice only. You are responsible for driving safely. Test it as a passenger first. Never touch the phone while driving.

## Relay server

The relay lets Slink phones see each other. Each phone sends its position and speed once a second and gets back the speeds of other phones ahead of it, heading the same way. Nothing is saved and locations are not logged.

- `npm run server` starts it on port 8787 (set `PORT` to change).
- `http://localhost:8787/health` answers `ok` when it is running.
- In the phone app, Settings, "Peer server URL" defaults to `ws://<the page's hostname>:8787`. Phones on the same Wi-Fi can reach it at your computer's IP.
