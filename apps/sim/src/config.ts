import { CUE_COLORS } from '@slink/theme';

/**
 * Every tunable default for the simulator lives here. Edit by hand.
 */
export const SIM_DEFAULTS = {
  /** Seconds of headless warm-up at 0% Slink so stop-and-go waves already exist. */
  warmUpSeconds: 180,
  /** Same random seed for both simulations (so they start identical). */
  seed: 7,

  /** Default slider values. */
  slinkPercent: 5, // 0-50
  dataDelaySeconds: 0, // 0-120
  driverJitter: 0.3, // 0-0.6
  cutInRate: 0, // 0-0.3 per second
  simSpeed: 5, // 1-20x
  carCount: 55, // 35-70

  /** Slink ignores traffic data older than this (seconds). Mirrors the core controller; display only. */
  dataTooOldSeconds: 90,

  /** Time-space diagram: how many seconds of history are visible. */
  diagramWindowSeconds: 180,
  /** Time-space diagram: offscreen canvas resolution in pixels. */
  diagramWidthPx: 720,
  diagramHeightPx: 240,

  /** How often the metrics table refreshes, milliseconds. */
  metricsRefreshMs: 500,

  /** Speed colour scale: speeds from 0 to this value (mph) map across the ramp. */
  speedScaleMaxMph: 40,
  /** Dashboard cue colours: background and text (both chosen for readable contrast). */
  cueColors: {
    speedUp: { ...CUE_COLORS.speedUp, label: 'SPEED UP' },
    easeOff: { ...CUE_COLORS.easeOff, label: 'EASE OFF' },
    hold: { ...CUE_COLORS.hold, label: 'HOLD' },
    none: { ...CUE_COLORS.none, label: 'NO DATA' },
  },

  /** Ring view colours. */
  brakeGlow: 'rgba(255, 40, 40, 0.75)',

  /** Safety cap on sim steps per animation frame, per sim. */
  maxStepsPerFrame: 200,
} as const;
