/** Pixels per meter. Physics and the canvas share this scale. */
export const PPM = 90

/** Matter acceleration is `gravity.y * 1000` pixels per second squared. */
export const GRAVITY_Y = (9.8 * PPM) / 1000

export const m = (meters: number) => meters * PPM

export const pxToM = (px: number) => px / PPM

/** Matter's velocity unit is pixels per 1/60s. */
export const mpsToFrame = (mps: number) => (mps * PPM) / 60

export const frameToMps = (velocity: number) => (velocity * 60) / PPM

export const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value))

export const clamp01 = (value: number) => clamp(value, 0, 1)

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export function normAngle(angle: number) {
  let value = angle
  while (value > Math.PI) value -= Math.PI * 2
  while (value < -Math.PI) value += Math.PI * 2
  return value
}

/** Matter/canvas y-down rotation of a body-local point. */
export function localPoint(
  position: { x: number; y: number },
  angle: number,
  lx: number,
  ly: number,
) {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return {
    x: position.x + lx * cos - ly * sin,
    y: position.y + lx * sin + ly * cos,
  }
}
