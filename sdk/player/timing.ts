// Sample actual game work, independent of display rate or background throttling.
// Sparse spikes and first-frame shader/cache work cannot trigger a change.
export function frameBudget() {
  let samples = 0
  let expensive = 0
  let cheap = 0
  let low = false
  return (workMs: number) => {
    if (workMs > 14) expensive++
    if (workMs < 8) cheap++
    if (++samples >= (low ? 360 : 120)) {
      if (!low && expensive > samples / 4) low = true
      else if (low && cheap >= samples * 0.95) low = false
      samples = expensive = cheap = 0
    }
    return low
  }
}
