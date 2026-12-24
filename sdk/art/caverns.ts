import type { Bounds } from '../world/types.ts'
import { crystal, type Light } from './light.ts'
import type { Palette } from './palette.ts'
import { noise, Pixels } from './pixels.ts'
import { hides, type Front } from './setting.ts'
import { hex, mix, rgb } from './sky.ts'

/** The height of a cave's ground in one column, if there is any. */
export type Bed = (x: number) => number | undefined

// Pillars stand about every 230 pixels. Between them crystals grow or water runs down the wall.
const pillarWidth = 230
const plantWidth = 19

/** The dark rock that caves are hollowed out of. */
export const rock = '#0b0a1c'
const violet = '#a58cff'

type Seam = 'crystal' | 'violet' | 'water'

/** Boulders in solid rock, up to wherever it is open. */
export function boulders(
  p: Pixels,
  seed: number,
  view: Bounds,
  open: (x: number, y: number) => boolean,
) {
  for (let row = Math.floor(view.top / 19) - 1; row * 19 < view.bottom + 19; row++)
    for (let i = Math.floor(view.left / 31) - 1; i * 31 < view.right + 31; i++) {
      const grain = noise(i * 57 + row, seed + 51)
      const x = i * 31 + (row % 2 ? 15 : 0) + grain * 9
      const y = row * 19 + noise(i + row * 91, seed + 52) * 9
      if (open(x, y)) continue
      const [rx, ry] = [9 + grain * 9, 5 + grain * 5]
      p.oval('#07061a', x + 1, y + 2, rx, ry)
      p.oval(grain > 0.5 ? '#16132c' : '#120f26', x, y, rx, ry)
      p.rect('#241d3b', x - rx * 0.6, y - ry + 1, rx * 0.9)
      if (grain > 0.8) p.line('#07061a', x - 3, y - 2, x + 4, y + 3)
    }
}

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

  /** What stands against the wall between two pillars, on ground that carries all of it. */
  private seam(i: number, bed: Bed): { x: number; foot: number; kind: Seam } | undefined {
    const nook = Math.floor(i / 2)
    const x = nook * pillarWidth + Math.floor(noise(nook, this.seed + 2) * 60) + (i % 2 ? 134 : 62)
    const wet =
      noise(i, this.seed + 12) < 0.4 &&
      this.height > 90 &&
      !this.fronts.some(
        ({ left, right, bottom, top }) =>
          left < x + 20 &&
          right > x - 20 &&
          bottom <= this.floor + 20 &&
          bottom > this.floor - this.height &&
          top < this.floor,
      )
    if (hides(this.fronts, this.floor, x - 28, x + 28, wet ? 24 : 12)) return
    const feet = [x - 26, x, x + 26].map(bed)
    if (feet.includes(undefined)) return
    const [west, foot, east] = feet as number[]
    if (wet && Math.max(west, foot, east) - Math.min(west, foot, east) < 5)
      return { x, foot, kind: 'water' }
    return { x, foot, kind: noise(i, this.seed + 11) < 0.5 ? 'violet' : 'crystal' }
  }

  /** The seams of some columns. */
  private *seams(left: number, right: number, bed: Bed) {
    const from = 2 * Math.floor((left - 280) / pillarWidth)
    const to = 2 * Math.ceil((right + 80) / pillarWidth)
    for (let i = from; i <= to; i++) {
      const seam = this.seam(i, bed)
      if (seam) yield { ...seam, i }
    }
  }

  /** Mushrooms that glow and ferns that live by them, clear of whatever stands on the floor. */
  private *plants(left: number, right: number, bed: Bed) {
    for (let i = Math.floor(left / plantWidth) - 2; i <= Math.ceil(right / plantWidth) + 1; i++) {
      const grain = noise(i, this.seed + 21)
      const x = i * plantWidth + Math.floor(grain * 13)
      const foot = bed(x)
      if (grain < 0.4 || foot === undefined || hides(this.fronts, this.floor, x - 7, x + 7, 9)) continue
      yield { x, foot, grain, glows: grain > 0.7 }
    }
  }

  /** The glowing seams and mushrooms, in world pixels. */
  lights(left: number, right: number, bed: Bed) {
    const lights: Light[] = []
    for (const { x, foot, kind } of this.seams(left, right, bed))
      lights.push(
        kind === 'water'
          ? { x, y: foot - 14, radius: 48, color: crystal, power: 0.5, flicker: 0.5 }
          : {
              x,
              y: foot - 24,
              radius: 70,
              color: kind === 'violet' ? violet : crystal,
              power: 0.8,
              flicker: 0.5,
            },
      )
    for (const { x, foot, glows } of this.plants(left - 40, right + 40, bed))
      if (glows) lights.push({ x, y: foot - 7, radius: 30, color: crystal, power: 0.5, flicker: 0.5 })
    return lights
  }

  /** Cracks in the roof that daylight falls through. */
  shafts(left: number, right: number) {
    const shafts: { x: number; y: number; half: number; floor: number; color: string }[] = []
    for (let i = Math.floor((left - 260) / pillarWidth); i <= Math.ceil(right / pillarWidth); i++) {
      if (noise(i, this.seed + 14) < 0.4) continue
      const x = i * pillarWidth + 150 + Math.floor(noise(i, this.seed + 15) * 50)
      const y = this.floor - this.height + this.roof(x)
      const half = 8 + Math.floor(noise(i, this.seed + 16) * 6)
      shafts.push({ x, y, half, floor: this.floor, color: '#bfe3f2' })
    }
    return shafts
  }

  /** How far the roof hangs down in a column. */
  private roof(x: number) {
    const { seed } = this
    const swell = 5 * Math.sin((x + (seed % 613)) / 53) + 3 * Math.sin((x + (seed % 97)) / 19)
    return Math.round(10 + swell + 2 * noise(x >> 1, seed + 4))
  }

  // A cavern that opens into depth: masses of rock from the roof and the floor, each paler than the one before it.
  paint(p: Pixels, c: Palette, left: number, right: number, floor: number, bed: Bed) {
    const { seed } = this
    const { height } = p.ctx.canvas
    const ceiling = floor - this.height
    const under = (x: number) => bed(x) ?? Infinity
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
    // More crystals far off, sunk into the haze.
    for (let i = Math.floor(left / 97) - 1; i <= Math.ceil(right / 97); i++) {
      const grain = noise(i, seed + 17)
      const x = i * 97 + Math.floor(grain * 60)
      if (grain < 0.35 || under(x) === Infinity) continue
      const glass = [tone(0.24), tone(0.36), tone(0.5), tone(0.58), tone(0.2)]
      for (const [dx, tall, half, lean] of [
        [-9, 22, 4, -6],
        [8, 27, 4, 7],
        [0, 46, 7, 2],
      ])
        shard(p, glass, x + dx, Math.min(floor, under(x)), tall * (0.7 + grain), half, lean)
    }
    for (let i = Math.floor(left / 17) - 2; i <= Math.ceil(right / 17) + 2; i++)
      this.spire(p, i, under, tone)
    for (const { x, foot, kind } of this.seams(left, right, bed))
      if (kind === 'water' && foot < height + 90) this.basin(p, c, x, foot, ceiling, tone)
    this.vault(p, c, left, right, ceiling, tone)
    for (let i = Math.floor(left / 17) - 2; i <= Math.ceil(right / 17) + 2; i++)
      this.dripstone(p, c, i, ceiling, tone)
    for (let i = Math.floor(left / pillarWidth) - 1; i <= Math.ceil(right / pillarWidth); i++) {
      const x = this.pillar(i)
      if (x !== undefined)
        this.column(p, c, x, ceiling + this.roof(x) - 4, Math.min(height, under(x) + 6), under(x))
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
    for (const { x, foot, kind, i } of this.seams(left, right, bed)) {
      if (foot > height + 90) continue
      if (kind !== 'water') this.cluster(p, c, i, x, under, kind)
    }
    for (const { x, foot, grain, glows } of this.plants(left, right, bed)) {
      if (foot > height + 20) continue
      if (glows) mushrooms(p, c, x, foot, grain)
      else fern(p, c, x, foot, grain)
    }
  }

  // Solid rock over the hollow: a lit underside, a rim of stone and boulders that fade into the dark.
  private vault(
    p: Pixels,
    c: Palette,
    left: number,
    right: number,
    ceiling: number,
    tone: (t: number) => string,
  ) {
    const { seed } = this
    p.rect(rock, left, 0, right - left, Math.max(0, ceiling))
    const above = new Pixels(p.ctx, p.originX, p.originY - ceiling)
    boulders(
      above,
      seed,
      { left, right, top: -ceiling, bottom: 0 },
      (x, y) => y > -12 || noise(Math.round(x), seed + 22) < 0.5,
    )
    const open = this.shafts(left - 40, right + 40)
    for (const { x, half } of open) {
      const mouth = this.roof(x)
      // The crack narrows and dims on its way up.
      for (let rise = 0; rise < 46; rise++) {
        const wide = Math.round(half * (1 - rise / 60) + noise(rise >> 2, seed + x) * 3)
        const at = x + Math.round(rise * 0.35)
        p.rect(tone(0.6 * (1 - rise / 46)), at - wide, ceiling + mouth - rise, 2 * wide)
      }
      for (let dx = -half; dx < half; dx++)
        p.rect(tone(0.6), x + dx, ceiling + mouth, 1, 2 + noise((x + dx) >> 1, seed + 23) * 9)
    }
    for (let x = left; x < right; x++) {
      if (open.some((shaft) => Math.abs(x - shaft.x) < shaft.half)) continue
      const edge = this.roof(x)
      const grain = noise(x, seed + 8)
      const rim = 7 + noise(x >> 2, seed + 9) * 7 + grain * 3
      p.rect(rock, x, ceiling, 1, edge)
      p.rect('#241d3b', x, ceiling + edge - rim - 5 - grain * 4, 1, rim)
      p.rect(c.soil, x, ceiling + edge - rim, 1, rim)
      p.rect(c.stone, x, ceiling + edge - 2 - grain * 2, 1, 1 + grain * 2)
      // Fine dripstones hang in rows between the great ones.
      if (x % 4 === 0 && noise(x >> 5, seed + 10) > 0.45)
        for (const [dx, tall] of [
          [0, 3 + grain * 8],
          [1, 2 + grain * 4],
        ])
          p.rect(dx ? c.deep : c.soil, x + dx, ceiling + edge, 1, tall)
    }
  }

  private cluster(
    p: Pixels,
    c: Palette,
    i: number,
    x: number,
    under: (x: number) => number,
    kind: Seam,
  ) {
    // Every other cluster or so stands nearly as tall as the hollow.
    const full = noise(i, this.seed + 13) < 0.55 ? 1 : Math.min(1.7, this.height / 88)
    // The tallest stops short of a lamp that hangs over it.
    const over = this.fronts.filter(({ left, right }) => left < x + 12 && right > x - 12)
    const room = Math.min(...over.map(({ bottom }) => this.floor - bottom).filter((up) => up > 24))
    const size = Math.min(full, (room - 8) / 60)
    const [body, glint] = kind === 'violet' ? ['#6a5bbd', '#d9c8ff'] : [c.sea, c.foam]
    const [sea, foam, deep] = [body, glint, c.deep].map(rgb)
    const glass = [mix(sea, deep, 0.4), mix(sea, foam, 0.15), mix(sea, foam, 0.5), foam, deep].map(hex)
    for (const [k, [dx, tall, half, lean]] of [
      [-15, 22, 4, -9],
      [16, 28, 5, 9],
      [1, 50, 9, 2],
      [-24, 11, 3, -5],
      [25, 14, 3, 5],
    ].entries()) {
      const at = x + dx
      const rise = (tall + noise(i * 7 + k, this.seed + 3) * 9) * size
      shard(p, glass, at, under(at) + 1, rise, Math.round(half * (0.5 + size / 2)), lean * size)
    }
  }

  // A wet channel down the wall, and a rim of stones round the water it fills.
  private basin(
    p: Pixels,
    c: Palette,
    x: number,
    foot: number,
    top: number,
    tone: (t: number) => string,
  ) {
    for (let y = Math.max(0, top); y < foot; y++) {
      const wide = 11 + Math.round(noise((y - top) >> 3, this.seed + 18) * 4)
      p.rect(tone(0.12), x - wide - 2, y, 2 * wide + 5)
      p.rect(c.deep, x - wide, y, 2 * wide + 1)
    }
    p.rect(c.deep, x - 24, foot - 6, 49, 8)
    p.rect(c.sea, x - 22, foot - 5, 45, 6)
    p.rect(c.foam, x - 22, foot - 5, 45)
    for (const [dx, size] of [
      [-25, 6],
      [26, 7],
      [-15, 4],
      [-5, 4],
      [6, 5],
      [16, 4],
    ]) {
      p.oval(c.deep, x + dx, foot - size * 0.3, size + 1, size * 0.6)
      p.oval(c.soil, x + dx, foot - size * 0.3, size, size * 0.5)
      p.rect(c.stone, x + dx - size * 0.6, foot - size * 0.8, size, 1)
    }
  }

  /** The water that runs down the wall, painted each frame in world pixels. */
  pour(p: Pixels, c: Palette, left: number, right: number, bed: Bed, time: number) {
    for (const { x, foot, kind, i } of this.seams(left, right, bed)) {
      if (kind !== 'water') continue
      for (let k = 0; k < 19; k++) {
        const top = this.floor - this.height + this.roof(x - 9 + k) - 1
        const drop = foot - 5 - top
        p.rect(c.sea + '66', x - 9 + k, top, 1, drop)
        const grain = noise(k + i * 23, this.seed + 19)
        const long = 7 + Math.floor(grain * 17)
        for (let n = 0; n < 3; n++) {
          const y = Math.floor(
            ((time * (70 + grain * 40) + (n + grain) * drop * 0.37) % (drop + long)) - long,
          )
          const from = Math.max(0, y)
          const to = Math.min(drop, y + long)
          if (to > from) p.rect(k % 3 ? c.sea : c.foam, x - 9 + k, top + from, 1, to - from)
        }
      }
      // Spray leaps where it lands, and rings widen from there.
      for (let k = 0; k < 12; k++) {
        const age = (time * 1.6 + noise(k, this.seed + 20) * 7) % 1
        const dx = (noise(k + 40, this.seed + 20) * 2 - 1) * (8 + 9 * age)
        p.rect(
          c.foam,
          x + dx,
          foot - 6 - 22 * age * (1 - age) * (0.5 + noise(k, this.seed) / 2),
          1 + (k % 2),
        )
      }
    }
  }

  // Long tapered stones, in clusters, lit along one side.
  private dripstone(p: Pixels, c: Palette, i: number, ceiling: number, tone: (t: number) => string) {
    const grain = noise(i, this.seed + 6)
    if (noise(Math.floor(i / 4), this.seed + 7) < 0.3 && grain < 0.7) return
    const x = i * 17 + Math.floor(grain * 11)
    const near = grain > 0.45
    if (this.shafts(x - 20, x + 20).some((shaft) => Math.abs(x - shaft.x) < shaft.half + 8)) return
    const tall = Math.floor(near ? 16 + grain * 42 : 10 + grain * 40)
    const half = Math.floor(3 + tall / 8)
    ceiling += this.roof(x) - 4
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

// Thin stalks under wide caps, the tallest in the middle.
function mushrooms(p: Pixels, c: Palette, x: number, foot: number, grain: number) {
  const [sea, foam] = [c.sea, c.foam].map(rgb)
  const [cap, stalk] = [mix(sea, foam, 0.45), mix(sea, rgb(c.deep), 0.3)].map(hex)
  for (const [dx, tall, half] of [
    [0, 8, 3],
    [-6, 4, 2],
    [6, 5, 2],
  ].slice(0, grain > 0.85 ? 3 : 2)) {
    const top = foot - tall - Math.floor(grain * 3)
    p.rect(stalk, x + dx, top, 1, foot - top + 1)
    p.rect(cap, x + dx - half, top, 2 * half + 1, 2)
    p.rect(cap, x + dx - half + 1, top - 1, 2 * half - 1)
    p.rect(c.foam, x + dx - half + 1, top - 1, half)
  }
}

function fern(p: Pixels, c: Palette, x: number, foot: number, grain: number) {
  const [stem, tip] = [mix(rgb(c.sea), rgb(c.deep), 0.45), mix(rgb(c.sea), rgb(c.deep), 0.1)].map(hex)
  const tall = 6 + Math.round(grain * 6)
  for (let i = -2; i <= 2; i++) {
    const top = foot - tall + Math.abs(i) * 3
    p.line(stem, x, foot, x + i * 3, top)
    p.rect(tip, x + i * 3 - (i < 0 ? 1 : 0), top, 2)
  }
}

// Three faces from a lit edge to the shade, cut to a point. `glass` runs from
// the shade through the face and the bright side to the edge, then the outline.
function shard(
  p: Pixels,
  [shade, face, bright, glint, outline]: string[],
  x: number,
  foot: number,
  tall: number,
  half: number,
  lean: number,
) {
  tall = Math.round(tall)
  // The body widens a little up to where the point begins.
  const crown = tall * 0.3
  for (let y = 0; y < tall; y++) {
    const left = tall - y
    const w =
      left < crown ? Math.round((half * left) / crown) : Math.round(half * (0.7 + (0.3 * y) / tall))
    const at = x + Math.round((lean * y) / tall)
    const edge = at - w + Math.round(w * 0.7)
    p.rect(outline, at - w - 1, foot - y - 1, 2 * w + 3)
    p.rect(shade, at - w, foot - y - 1, 2 * w + 1)
    p.rect(face, at - w, foot - y - 1, Math.round(w * 1.35))
    p.rect(bright, at - w, foot - y - 1, edge - (at - w))
    p.rect(glint, edge, foot - y - 1)
  }
}
