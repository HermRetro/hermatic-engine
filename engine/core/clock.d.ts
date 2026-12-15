export function fixedClock(
  hz?: number,
  maxElapsedMs?: number,
): {
  readonly alpha: number
  readonly elapsed: number
  advance(now: number): number
  reset(): void
}
