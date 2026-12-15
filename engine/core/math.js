export const clamp = (n, a, b) => Math.max(a, Math.min(n, b)),
  lerp = (a, b, u) => a + (b - a) * u,
  ease = (u) => u * u * (3 - 2 * u)
