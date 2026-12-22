/** Map position at the centre of the view, and CSS pixels per map cell. */
export interface View {
  x: number
  y: number
  z: number
}

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)

/**
 * The smooth zoom-and-pan path of van Wijk and Nuij, as on the colour planet.
 * `span` is the width of the view in CSS pixels, `at` takes the elapsed share of `duration`.
 */
export function glide(from: View, to: View, span: number) {
  const rho = 1.36
  const w0 = span / from.z,
    w1 = span / to.z
  const dx = to.x - from.x,
    dy = to.y - from.y
  const d = Math.hypot(dx, dy)
  let length = Math.log(w0 / w1) / rho
  let path: (t: number) => View
  if (d < Math.min(w0, w1) * 1e-3) {
    path = (t) => ({ x: from.x + dx * t, y: from.y + dy * t, z: from.z * (to.z / from.z) ** t })
  } else {
    const q = rho * rho * d
    const r0 = -Math.asinh((w1 * w1 - w0 * w0 + q * q) / (2 * w0 * q))
    const r1 = -Math.asinh((w1 * w1 - w0 * w0 - q * q) / (2 * w1 * q))
    length = (r1 - r0) / rho
    path = (t) => {
      const r = rho * t * length + r0
      const pan = (w0 / q) * (Math.cosh(r0) * Math.tanh(r) - Math.sinh(r0))
      return { x: from.x + dx * pan, y: from.y + dy * pan, z: (from.z * Math.cosh(r)) / Math.cosh(r0) }
    }
  }
  return {
    duration: Math.max(380, Math.min(900, 300 + Math.abs(length) * 170)),
    at: (t: number): View => (t >= 1 ? { ...to } : path(ease(Math.max(0, t)))),
  }
}
