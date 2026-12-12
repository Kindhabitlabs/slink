# Slink

Stop-and-go traffic waves form because drivers only react to the car directly ahead. Each small brake tap grows into a jam behind. Slink recommends the steady average speed of the traffic ahead. If you hold that speed, you ride through the wave without braking.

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
