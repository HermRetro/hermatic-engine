export const bank = [
  [132, 468],
  [205, 452],
  [312, 452],
  [380, 477],
  [450, 477],
  [526, 446],
  [620, 454],
  [672, 475],
  [830, 475],
  [938, 496],
  [1020, 487],
  [1110, 501],
  [1220, 501],
]
export const eastPoints = (doc) => bank.map(([x, y]) => [x, doc.cavern[x] ?? y])
export const vinePositions = (doc) => ({ roots: 386, falls: 1146, well: 825, ivy: 239, ...doc.vines })

// Keep objects inside the parts of the floor that support their mechanics.
export const mechanisms = {
  boards: { name: 'Barricade', x: 713, min: 686, max: 750, y: 432 },
  counterweight: { name: 'Counterweight', x: -411, min: -440, max: -375, y: 453 },
  driftwood: { name: 'Floating crate', x: 184, min: 184, max: 204, y: 669 },
  plate: { name: 'Pressure plate', x: -514, min: -522, max: -487, y: 466 },
  pearl: { name: 'Pearl', x: 3, min: -40, max: 45, y: 782 },
}
export function positions(doc) {
  return Object.fromEntries(
    Object.entries(mechanisms).map(([key, m]) => [key, doc.machines[key] ?? m.x]),
  )
}
