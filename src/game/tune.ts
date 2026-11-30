/**
 * Feel knobs for Simple Track Game.
 *
 * If clean runs fall over, raise `uprightKp` a little or shrink the balance
 * penalties. If mistakes never fall, lower `uprightKp` or raise `sameSide`.
 * Step speed lives in `stepGain`; cadence windows live just below that.
 */

export const tune = {
  /** Fastest steady sprint, in meters per second. Timing sets this, not tap rate. */
  maxSpeed: 12.8,

  /**
   * Pace bar, in steps per second. The gold band is a full sprint.
   * Under it, speed scales down. Over it, the runner loses balance.
   * There is no beat window: any alternating rate inside the band is the sprint.
   */
  paceLow: 4.35,
  paceHigh: 5.75,
  paceMax: 7.2,
  /** Cadence used for top speed. Above this, mashing does not add speed. */
  paceSpeed: 5.15,

  /**
   * Seconds between steps. The rewarding groove is a relaxed stride you can
   * keep with two thumbs. Tapping faster than this does not raise the tempo.
   */
  driveCadence: 0.64,
  cruiseCadence: 0.5,
  minCadence: 0.46,
  /** Kept so older reads of the rhythm span still have a slow reference. */
  cadenceSlow: 0.64,
  cadenceFast: 0.46,

  /**
   * Rhythm bar shows this many "ideal steps" of time.
   * The bright band sits at ratio 1 (one groove interval).
   */
  rhythmSpan: 1.65,

  /**
   * Forward speed added on a perfect step at low speed, in m/s.
   * Scaled down as the runner approaches `maxSpeed`.
   */
  stepGain: 1.35,

  /** Extra upward pop on a step so the swing foot can clear the track. */
  stepHop: 0.26,
  /** A foot that lands in front, or a mash, pops up instead of pushing. */
  hopPop: 1.15,
  /** Holding a foot key longer than this leans the runner and bleeds speed. */
  holdLeanAfter: 0.22,
  holdBrake: 2.4,

  energyDrain: {
    sprint60: 0.028,
    sprint100: 0.036,
    sprint200: 0.024,
    sprint400: 0.016,
    hurdles110: 0.03,
    hurdles400: 0.017,
    longJump: 0.02,
  } as Record<string, number>,
  energySmooth: 0.004,
  energyMash: 0.07,
  energyRecover: 0.014,

  /** Takeoff speed, in m/s. Hurdles need a higher pop than the long jump. */
  hurdleJump: 5.15,
  longJump: 4.7,

  /** Hurdle crossbar height, in meters. A meet hurdle, a little under the 1.067 men's bar. */
  hurdleHeight: 0.82,
  hurdleCount: 10,
  hurdleFirst: 13.72,
  hurdleGap: 9.14,

  /** Long jump runway, measured to the foul line. */
  runway: 34,
  pitLength: 12,

  balance: {
    smooth: 0.055,
    quick: 0.02,
    rushed: 0.2,
    late: 0.09,
    sameSide: 0.46,
    clip: 0.42,
    recover: 0.15,
  },

  /**
   * Servo gains. Torque is applied once per 1/60s step.
   * These have to beat the weight of a limb hanging from its joint;
   * too low and the runner folds, too high and the joints chatter.
   */
  uprightKp: 0.42,
  uprightKd: 0.38,
  hipKp: 0.22,
  hipKd: 0.2,
  kneeKp: 0.2,
  kneeKd: 0.18,
  armKp: 0.05,
  armKd: 0.06,
  neckKp: 0.06,
  neckKd: 0.07,

  /** Added to torso angular velocity (radians per frame) on a stumble. */
  stumbleSpin: 0.045,
  clipSpin: 0.07,

  /** How much of a limb servo's torque is applied back onto its parent. */
  reaction: 0.08,
}

/** Body sizes in meters. */
export const limb = {
  headR: 0.145,
  torsoW: 0.32,
  torsoH: 0.52,
  armW: 0.09,
  armH: 0.34,
  thighW: 0.13,
  thighH: 0.44,
  shinW: 0.1,
  shinH: 0.42,
  neck: 0.03,
  hipSpread: 0.05,
  shoe: 0.16,
}
