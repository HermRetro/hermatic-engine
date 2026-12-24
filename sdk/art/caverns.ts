import { crystal, type Light } from './light.ts'
import type { Palette } from './palette.ts'
import { noise, type Pixels } from './pixels.ts'
import type { Front } from './setting.ts'
import { hex, mix, rgb } from './sky.ts'

/** The height of a cave's ground in one column, if there is any. */
export type Bed = (x: number) => number | undefined

// Pillars stand about every 230 pixels, most of them with a crystal seam nearby.
const pillarWidth = 230

/** Whether something at least this tall stands on a floor before some columns of its wall. */
export const hides = (fronts: Front[], floor: number, left: number, right: number, tall: number) =>
  fronts.some(
    (front) =>
      front.right >= left &&
      front.left <= right &&
      front.bottom > floor - 60 &&
      front.bottom <= floor + 20 &&
      front.top <= floor - tall,
  )

/** A hollow in the rock over one floor. */
export class Cavern {
  private floor: number
  private seed: number
  private fronts: Front[]
  private height: number

  constructor(floor: number, seed: number, fronts: Front[], height = 150) {
    this.floor = floor
    this.seed = seed
    this.fronts = fronts
    this.height = height
  }

  private pillar(i: number) {
    const x = i * pillarWidth + Math.floor(noise(i, this.seed + 2) * 60)
    return hides(this.fronts, this.floor, x - 26, x + 26, 24) ? undefined : x
  }

  private seam(i: number) {
    const x = i * pillarWidth + Math.floor(noise(i, this.seed + 2) * 60) + 78
    return noise(i, this.seed + 11) < 0.25 || hides(this.fronts, this.floor, x - 28, x + 28, 12)
      ? undefined
      : x
  }

  /** The glowing seams, in world pixels. */
  lights(left: number, right: number, bed: Bed) {
    const lights: Light[] = []
    for (
      let i = Math.floor((left - 200) / pillarWidth);
      i <= Math.ceil((right + 80) / pillarWidth);
      i++
    ) {
      const x = this.seam(i)
      const foot = x === undefined ? undefined : bed(x)
      if (foot !== undefined)
        lights.push({ x: x!, y: foot - 20, radius: 64, color: crystal, power: 0.8, flicker: 0.5 })
    }
    return lights
  }

  // A cavern that opens into depth: masses of rock from the roof and the floor, each paler than the one before it.
  paint(
    p: Pixels,
    c: Palette,
    left: number,
    right: number,
    floor: number,
    under: (x: number) => number,
  ) {
    const { seed } = this
    const { height } = p.ctx.canvas
    const ceiling = floor - this.height
    const tone = (t: number) => hex(mix(rgb(c.deep), rgb(c.ridge), t))
    p.rect(c.deep, left, 0, right - left, height)
    p.rect(tone(0.62), left, ceiling, right - left, this.height)
    const swell = (x: number, k: number, length: number) =>
      Math.sin((x + (seed % 997) + k * 171) / length) +
      0.5 * Math.sin((x + k * 59) / (length * 0.37)) +
      0.7 * noise(Math.floor(x / 6), seed + k)
    for (let x = Math.floor(left / 2) * 2; x < right; x += 2) {
      for (const [k, [t, hang, rise]] of [
        [0.47, 62, 46],
        [0.33, 42, 30],
        [0.2, 23, 16],
      ].entries()) {
        const roof = Math.round(hang + 13 * swell(x, k, 47 + k * 14))
        const hill = Math.round(rise + 9 * swell(x, k + 5, 39 + k * 11))
        p.rect(tone(t), x, ceiling, 2, roof)
        p.rect(tone(t), x, floor - hill, 2, hill)
        if (k) p.rect(tone(t + 0.1), x, floor - hill, 2, 1)
      }
    }
    for (let i = Math.floor(left / 17) - 2; i <= Math.ceil(right / 17) + 2; i++) {
      this.dripstone(p, c, i, ceiling, tone)
      this.spire(p, i, under, tone)
    }
    for (let i = Math.floor(left / pillarWidth) - 1; i <= Math.ceil(right / pillarWidth); i++) {
      const x = this.pillar(i)
      if (x !== undefined) this.column(p, c, x, ceiling, Math.min(height, under(x) + 6), under(x))
    }
    for (let i = Math.floor(left / 23) - 1; i <= Math.ceil(right / 23) + 1; i++) {
      const grain = noise(i, seed + 5)
      const x = i * 23 + Math.floor(grain * 14)
      const foot = under(x)
      if (grain < 0.3 || foot > height + 20) continue
      const size = Math.floor(4 + grain * 11)
      p.oval(c.deep, x + 1, foot - size * 0.4, size + 1, size * 0.62)
      p.oval(c.soil, x, foot - size * 0.4, size, size * 0.6)
      p.rect(c.stone, x - size * 0.6, foot - size * 0.95, size * 0.8, 2)
    }
    for (let i = Math.floor(left / pillarWidth) - 1; i <= Math.ceil(right / pillarWidth); i++) {
      const seam = this.seam(i)
      if (seam === undefined || under(seam) > height + 60) continue
      for (const [k, [dx, tall, half, lean]] of [
        [-15, 22, 4, -9],
        [16, 28, 5, 9],
        [1, 50, 9, 2],
        [-24, 11, 3, -5],
        [25, 14, 3, 5],
      ].entries())
        shard(p, c, seam + dx, under(seam + dx) + 1, tall + noise(i * 7 + k, seed + 3) * 9, half, lean)
    }
    // Solid rock over the vault.
    p.rect('#0b0a1c', left, 0, right - left, Math.max(0, ceiling))
    for (let x = Math.floor(left / 5) * 5; x < right; x += 5)
      p.rect('#0b0a1c', x, ceiling, 5, 2 + noise(Math.floor(x / 5), seed + 4) * 9)
  }

  // Long tapered stones, in clusters, lit along one side.
  private dripstone(p: Pixels, c: Palette, i: number, ceiling: number, tone: (t: number) => string) {
    const grain = noise(i, this.seed + 6)
    if (noise(Math.floor(i / 4), this.seed + 7) < 0.3 && grain < 0.7) return
    const x = i * 17 + Math.floor(grain * 11)
    const near = grain > 0.45
    const tall = Math.floor(near ? 16 + grain * 42 : 10 + grain * 40)
    const half = Math.floor(3 + tall / 8)
    for (let y = 0; y < tall; y++) {
      const w = Math.round(half * (1 - y / tall) ** 0.8)
      const at = x + Math.round((y / tall) * 2)
      p.rect(near ? c.soil : tone(0.22), at - w, ceiling + y, 2 * w + 1)
      p.rect(near ? c.stone : tone(0.32), at - w, ceiling + y, Math.ceil(w / 2))
      if (near) p.rect(c.deep, at + w, ceiling + y)
    }
  }

  // Stones that grow from the floor of the cavern behind the path.
  private spire(p: Pixels, i: number, under: (x: number) => number, tone: (t: number) => string) {
    const grain = noise(i, this.seed + 12)
    if (grain < 0.55) return
    const x = i * 17 + Math.floor(grain * 13)
    const tall = Math.floor(14 + (grain - 0.55) * 70)
    for (let y = 0; y < tall; y++) {
      const w = Math.round((tall / 7) * (1 - y / tall) ** 0.8)
      p.rect(tone(0.12), x - w, under(x) - y, 2 * w + 1)
      p.rect(tone(0.3), x - w, under(x) - y, Math.ceil(w / 2))
    }
  }

  // It flares where it meets the floor and the roof. Over a pit it runs down out of sight.
  private column(p: Pixels, c: Palette, x: number, ceiling: number, bottom: number, foot: number) {
    const grain = (y: number, k: number) => noise(Math.floor((y - ceiling) / 7) * 3 + k, this.seed + x)
    for (let y = Math.max(0, ceiling); y < bottom; y++) {
      const flare = 22 * Math.exp((ceiling - y) / 13) + 18 * Math.exp((y - foot) / 9)
      const sway = Math.round(3 * Math.sin((y - ceiling) / 21 + x))
      const west = Math.round(9 + flare + grain(y, 0) * 3) - sway
      const east = Math.round(9 + flare + grain(y, 1) * 3) + sway
      p.rect(c.deep, x - west - 1, y, west + east + 3)
      p.rect(c.soil, x - west, y, west + east + 1)
      p.rect(c.stone, x - west, y, (west + east) * 0.32)
      // Short ledges catch the light, each over a crack.
      const step = (y - ceiling) % 7
      const at = x - west + Math.round(grain(y, 2) * (west + east) * 0.6)
      if (step === 0 && grain(y, 2) < 0.75) p.rect(c.deep, at, y, 5 + grain(y, 1) * 12)
      if (step === 1 && grain(y, 2) < 0.3) p.rect('#ba886e', at, y, 3 + grain(y, 1) * 6)
    }
  }
}

// Three faces from a lit edge to the shade, cut to a point.
function shard(
  p: Pixels,
  c: Palette,
  x: number,
  foot: number,
  tall: number,
  half: number,
  lean: number,
) {
  tall = Math.round(tall)
  const [sea, foam, deep] = [c.sea, c.foam, c.deep].map(rgb)
  const [bright, face, shade] = [mix(sea, foam, 0.5), mix(sea, foam, 0.15), mix(sea, deep, 0.4)].map(hex)
  // The body widens a little up to where the point begins.
  const crown = tall * 0.3
  for (let y = 0; y < tall; y++) {
    const left = tall - y
    const w =
      left < crown ? Math.round((half * left) / crown) : Math.round(half * (0.7 + (0.3 * y) / tall))
    const at = x + Math.round((lean * y) / tall)
    const edge = at - w + Math.round(w * 0.7)
    p.rect(c.deep, at - w - 1, foot - y - 1, 2 * w + 3)
    p.rect(shade, at - w, foot - y - 1, 2 * w + 1)
    p.rect(face, at - w, foot - y - 1, Math.round(w * 1.35))
    p.rect(bright, at - w, foot - y - 1, edge - (at - w))
    p.rect(c.foam, edge, foot - y - 1)
  }
}
