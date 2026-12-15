// Time comes from the host. The fractional remainder survives ordinary frames,
// while a reset discards both the remainder and any time spent suspended.
export function fixedClock(hz = 120, maxElapsedMs = 100) {
  if (!(Number.isFinite(hz) && hz > 0 && Number.isFinite(maxElapsedMs) && maxElapsedMs > 0))
    throw Error('Expected a positive update rate and frame limit')
  let previous,
    elapsed = 0,
    remainder = 0
  return {
    get alpha() {
      return remainder / 1000
    },
    get elapsed() {
      return elapsed
    },
    advance(now) {
      if (!Number.isFinite(now)) throw Error('Expected a finite timestamp')
      const delta = previous === undefined ? 0 : Math.min(maxElapsedMs, Math.max(0, now - previous))
      previous = now
      elapsed = delta / 1000
      remainder += delta * hz
      const steps = Math.floor((remainder + 1e-7) / 1000)
      remainder = Math.max(0, remainder - steps * 1000)
      return steps
    },
    reset() {
      previous = undefined
      elapsed = remainder = 0
    },
  }
}
