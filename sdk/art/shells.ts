import type { Bounds } from '../world/types.ts'
import { ink } from './buildings.ts'
import { type ArtCache, TILE } from './cache.ts'
import { boulders, Cavern, rock, type Bed } from './caverns.ts'
import { beam, blocks, Dusk, each, knee, peach, post, type Ramp } from './joinery.ts'
import type { Light } from './light.ts'
import type { Palette } from './palette.ts'
import { noise, Pixels, wrap } from './pixels.ts'
import { breastOn, floorDepth, riseOf, storeyAt, wallDepth, type Plan, type Storey } from './plans.ts'
import { drawRoof, leanTo } from './roofs.ts'
import type { Front } from './setting.ts'
import { turf } from './terrain.ts'
import { floor, pier, vault, walls, type Wall } from './walls.ts'
import type { Roofing } from './windows.ts'

/** How much of the outside a building shows by its own light, in eighths of the night. */
const steps = 8
/** Neighbouring tiles take each step in turn, all within the first quarter of it. */
const turns = 16
const postSpacing = 96
/** How far the foundations go into the earth. */
const footing = 26
const rubble: Ramp = ['#25223f', '#40334e', '#574a6b', '#8a7284']
const hearthstone: Ramp = ['#4a293f', '#7a3d48', '#9d5250', '#d07c5a']
const stack: Ramp = ['#25223f', '#3b3555', '#574a6b', '#8a7284']

interface Grounds {
  palette: Palette
  /** Night outside, 0 to 1. */
  night: number
}

/** A building cut open: its walls, floors, stairs and roof, and the land it stands in. */
export class Shell {
  readonly plan: Plan
  private seed: number
  private fronts: Front[]
  private paper?: string
  private posts = new Map<Storey, number[]>()
  private caverns = new Map<Storey, Cavern>()

  /** `fronts` are the things that stand or hang before the walls, which the posts keep clear of. */
  constructor(plan: Plan, seed: number, fronts: Front[], paper?: string) {
    this.plan = plan
    this.seed = seed
    this.fronts = fronts
    this.paper = paper
    for (const storey of plan.storeys) {
      this.posts.set(storey, this.uprights(storey))
      if (plan.material === 'cave')
        this.caverns.set(storey, new Cavern(storey.y, seed, fronts, storey.y - storey.top))
    }
  }

  /** The water a ship lies in. */
  get waterline() {
    return this.plan.material === 'ship' ? this.plan.storeys[0].y - 26 : undefined
  }

  /** The top of the chimney, and how far down its stack is seen from outside. */
  get flue() {
    const { chimney, storeys } = this.plan
    if (!chimney) return
    const roof = this.column(chimney.x, chimney.foot).at(-1) ?? storeys.at(-1)!
    const y = this.ridge(roof, chimney.x) - 24
    // Glass shows the stack all the way down to the wall. Tiles hide the rest of it.
    const glazed = this.plan.roof === 'dome' && roof.crown
    return { x: chimney.x, y, foot: glazed ? roof.top : y + 40 }
  }

  /** The roof over a point, for a skylight to go through. There is none under another floor or a crown of leaves. */
  roofAt(x: number, y: number): Roofing | undefined {
    const { plan } = this
    const storey = storeyAt(plan, x, y)
    if (!storey?.crown || plan.material === 'tree' || plan.material === 'cave') return
    const { top } = storey
    if (plan.roof === 'gable')
      return { ceiling: top + 9, depth: 17, edge: (x) => Math.round(this.ridge(storey, x)) - 4 }
    return { ceiling: top + 9, depth: 24, edge: () => top - 15 }
  }

  /** The floor of a cave where it shows: inside the rock, in front of no spur and over no stairs. */
  private bedOf(storey: Storey): Bed {
    const { left, right, y, holes } = storey
    const covered = [...holes, ...this.spurs(storey).map((spur) => [spur.left, spur.right])]
    return (x) =>
      x < left || x > right || covered.some(([from, to]) => x >= from && x < to) ? undefined : y
  }

  /** The seams of a cave, which light it. */
  lights(left: number, right: number) {
    const lights: Light[] = []
    for (const [storey, cavern] of this.caverns)
      lights.push(
        ...cavern.lights(
          Math.max(left, storey.left + 20),
          Math.min(right, storey.right - 20),
          this.bedOf(storey),
        ),
      )
    return lights
  }

  /** Whatever moves along the walls of a cave. */
  stir(p: Pixels, c: Palette, left: number, right: number, time: number) {
    for (const [storey, cavern] of this.caverns)
      cavern.pour(
        p,
        c,
        Math.max(left, storey.left + 20),
        Math.min(right, storey.right - 20),
        this.bedOf(storey),
        time,
      )
  }

  /** Paint the building in world-anchored tiles, one set for each step into the night. */
  paint(p: Pixels, strips: ArtCache, x: number, y: number, { palette, night }: Grounds) {
    // Rock looks the same at every hour. The tiles of a house darken one after the other, so that no
    // single frame has to repaint them all.
    const stepOf = (left: number, top: number) => {
      if (this.plan.material === 'cave') return 0
      const turn = wrap(Math.floor(left / TILE) + Math.floor(top / TILE) * 4, turns)
      return Math.ceil(night * steps - turn / (4 * turns)) / steps
    }
    for (let top = Math.floor(y / TILE) * TILE; top < y + p.ctx.canvas.height; top += TILE)
      strips.paint(
        p,
        (left) => 'shell@' + stepOf(left, top) + '/' + top,
        x,
        top - y,
        TILE,
        (b, left, right) =>
          this.tile(new Pixels(b.ctx, left, b.originY + top), palette, stepOf(left, top), {
            left,
            right,
            top,
            bottom: top + TILE,
          }),
      )
  }

  private tile(p: Pixels, c: Palette, night: number, view: Bounds) {
    const { plan } = this
    const outside = new Dusk(p, night)
    if (plan.material === 'cave') p.rect(rock, view.left, view.top, TILE, TILE)
    else if (plan.material === 'ship') this.hull(outside, view)
    else this.earth(outside, c, view)
    if (plan.material === 'tree') this.trunk(outside, view)
    for (const storey of plan.storeys)
      if (this.near(storey, view)) {
        if (plan.material === 'cave') this.hollow(p, c, storey, view)
        else this.room(p, storey, view)
      }
    if (plan.material !== 'cave') {
      this.stack(outside, view)
      // The leaves of a crown close over the masonry, and a gable shows it.
      if (plan.material === 'tree') this.breast(p, view)
      for (const storey of plan.storeys) this.cover(outside, c, storey, view)
    }
    if (plan.material !== 'tree') this.breast(p, view)
    if (plan.material === 'cave')
      // Boulders break the edges of the hollow.
      boulders(p, this.seed, view, (x, y) =>
        plan.storeys.some(
          ({ left, right, top, y: floor }) => x > left && x < right && y > top - 1 && y < floor + 14,
        ),
      )
    for (const storey of plan.storeys) this.slab(p, storey, view)
  }

  private near({ left, right, top, y }: Storey, view: Bounds) {
    const reach = wallDepth + 10
    return (
      left - reach < view.right &&
      right + reach > view.left &&
      top - 90 < view.bottom &&
      y + 40 > view.top
    )
  }

  // Turf up to the walls, over the foundations and any cellar.
  private earth(p: Pixels, c: Palette, view: Bounds) {
    const { ground, storeys } = this.plan
    if (view.bottom > ground - 4)
      for (let x = view.left; x < view.right; x++)
        turf(p, c, this.seed, x, ground, Math.max(ground + 60, view.bottom))
    const low = storeys[0]
    const [left, right] = [low.left - wallDepth, low.right + wallDepth]
    const top = low.y + floorDepth
    const rooted = this.plan.material === 'tree'
    if (rooted) {
      p.rect('#38213a', left, top, right - left, 7)
      each(view, left, right, 13, (x, i) => {
        const grain = noise(i, this.seed + 43)
        const long = 14 + grain * 34
        for (let k = 0; k < long; k += 2) {
          const wide = Math.max(2, (1 - k / long) * (9 + grain * 7))
          const at = x + 7 + Math.sin(k / 9 + i * 2) * 5 - wide / 2
          p.rect(ink, at - 1, top + k, wide + 2, 2)
          p.rect(i % 2 ? '#4b2b40' : '#613645', at, top + k, wide, 2)
          p.rect('#8a4f4c', at, top + k, 1, 2)
        }
      })
    }
    // The house stands on footings of its own wherever its cellar does not reach.
    const street = storeys.find(({ under }) => !under) ?? low
    for (const storey of rooted ? [] : new Set([street, low]))
      for (const [i, out] of [2, 6].entries()) {
        const y = storey.y + floorDepth + (i * footing) / 2
        const [from, to] = [storey.left - wallDepth - out, storey.right + wallDepth + out]
        blocks(
          p,
          view,
          { left: from, right: to, top: y, bottom: y + footing / 2 },
          rubble,
          [26, 13],
          this.seed + i,
        )
      }
    // Stones the builders left where they lay.
    each(view, left - 30, right + 30, 37, (x, i) => {
      const grain = noise(i, this.seed + 41)
      if (grain < 0.35) return
      const y = top + footing + 8 + grain * 22
      p.oval(c.deep, x, y, 4 + grain * 5, 3 + grain * 2)
      p.oval(c.soil, x - 1, y - 1, 2 + grain * 5, 1 + grain * 2)
    })
  }

  // A hull that swells below the deck and closes on the keel.
  private hull(p: Pixels, view: Bounds) {
    const { storeys } = this.plan
    const [low, high] = [storeys[0], storeys.at(-1)!]
    const [top, bilge] = [high.top - 8, low.y + 12]
    const [left, right] = [low.left - wallDepth, low.right + wallDepth]
    const draught = 44
    for (let y = Math.max(top, view.top); y < Math.min(bilge + draught, view.bottom); y++) {
      const t = (y - top) / (bilge - top)
      const tuck = y > bilge ? Math.round(((y - bilge) / draught) ** 2 * (right - left) * 0.3) : 0
      const [from, to] = [
        left - 3 - Math.round(9 * Math.sin(Math.min(1, t) * 2.2)) + tuck,
        right + 3 + Math.round(9 * Math.sin(Math.min(1, t) * 2.2)) - tuck,
      ]
      const row = (y - top) % 9
      const wale = Math.floor((y - top) / 9) % 6 === 1
      p.rect(ink, from - 2, y, to - from + 4)
      p.rect(row === 8 ? '#2b1932' : wale ? '#b5644f' : row ? '#6d3f45' : '#955a4f', from, y, to - from)
      if (row === 4) each(view, from + 6, to, 26, (x) => p.rect('#2b1932', x, y, 2))
    }
    p.rect(ink, left + (right - left) * 0.29, bilge + draught - 4, (right - left) * 0.42, 9)
    p.rect(
      '#87434a',
      left + (right - left) * 0.29 + 1,
      bilge + draught - 3,
      (right - left) * 0.42 - 2,
      6,
    )
  }

  // Bark on both sides, flaring into roots that grip the earth.
  private trunk(p: Pixels, view: Bounds) {
    const { ground, storeys } = this.plan
    const [low, high] = [storeys.find(({ under }) => !under) ?? storeys[0], storeys.at(-1)!]
    const foot = ground + 7
    // Under the turf the flare parts into roots, each thinner the deeper it goes.
    const spread = wallDepth + 6 + 40 * Math.exp((foot - ground - 12) / 17)
    for (const side of [-1, 1])
      for (let i = 0; i < 5; i++) {
        const grain = noise(i, this.seed + 44 + side)
        const long = 26 + grain * 34
        const from = (side < 0 ? low.left : low.right) + side * ((i + 0.5) / 5) * spread
        for (let k = -4; k < long; k++) {
          const t = Math.max(0, k) / long
          const wide = Math.max(2, (spread / 5 + 5) * (1 - t) ** 0.8)
          const x = from + side * (i - 1.4) * 9 * t ** 1.3 + 2 * Math.sin(k / 7 + i * 2) * t - wide / 2
          p.rect(ink, x - 1, foot + k, wide + 2)
          p.rect(i % 2 ? '#5a3344' : '#613645', x, foot + k, wide)
          p.rect('#96584f', x + 1, foot + k)
          if (wide > 6) p.rect('#7a4549', x + wide * 0.6, foot + k)
        }
      }
    for (let y = Math.max(high.top + 4, view.top); y < Math.min(foot, view.bottom); y++) {
      const flare = Math.round(40 * Math.exp((y - ground - 12) / 17))
      const here =
        storeys.find((storey) => y <= storey.y + floorDepth && y > storey.top - floorDepth) ?? low
      for (const side of [-1, 1]) {
        const face = side < 0 ? here.left : here.right
        const wide = wallDepth + 6 + flare + Math.round(noise(Math.floor(y / 5), this.seed + side) * 3)
        const from = side < 0 ? face - wide : face
        p.rect(ink, from - 1, y, wide + 2)
        p.rect('#5a3344', from, y, wide)
        for (let k = 0; k < 6; k++) {
          const out = ((k + 0.5) / 6) * wide + 1.6 * Math.sin(y / 9 + k * 2)
          p.rect(k % 3 ? '#7a4549' : '#96584f', side < 0 ? face - out : face + out, y, 2)
        }
        p.rect('#c17a63', side < 0 ? from : from + wide - 1, y)
      }
    }
  }

  private room(p: Pixels, storey: Storey, view: Bounds) {
    const { plan, paper } = this
    const material = plan.material as Exclude<Plan['material'], 'cave'>
    const { left, right, top, y } = storey
    const sheathed = material === 'timber' || material === 'plaster' || material === 'ship'
    const reach = sheathed && !storey.under ? wallDepth - 6 : 0
    const wall: Wall = {
      p,
      view,
      left: left - reach,
      right: right + reach,
      top,
      bottom: y,
      seed: this.seed + Math.round(y),
      posts: this.posts.get(storey)!,
      paper,
    }
    if (storey.under) vault(wall)
    else walls[material](wall)
    // The corner lies in shade, and so does the wall under the beams.
    for (const [x, width] of [
      [wall.left, 10],
      [wall.right - 10, 10],
    ])
      p.rect('#160f2838', x, top, width, y - top)
    p.rect('#160f2830', wall.left, top, wall.right - wall.left, 16)
    pier(wall, material, storey.under, left - wallDepth, left)
    pier(wall, material, storey.under, right, right + wallDepth)
    if (material !== 'tree') beam(p, left - wallDepth, top - 1, right - left + 2 * wallDepth)
  }

  private hollow(p: Pixels, c: Palette, storey: Storey, view: Bounds) {
    const { left, right, top, y } = storey
    const bed = this.bedOf(storey)
    const ctx = p.ctx
    ctx.save()
    ctx.beginPath()
    ctx.rect(left - wallDepth - p.originX, top - p.originY, right - left + 2 * wallDepth, y - top + 4)
    ctx.clip()
    this.caverns
      .get(storey)!
      .paint(
        new Pixels(ctx, p.originX),
        c,
        Math.max(view.left, left - wallDepth),
        Math.min(view.right, right + wallDepth),
        y - p.originY,
        (x) => (bed(x) === undefined ? undefined : y - p.originY),
      )
    ctx.restore()
    this.outcrops(p, storey, view)
    // The sides close in unevenly, with a lit ledge here and there.
    for (let at = Math.max(top, view.top); at < Math.min(y + 2, view.bottom); at++)
      for (const side of [-1, 1]) {
        const row = Math.floor(at / 9)
        const t = Math.abs((at - (top + y) / 2) / ((y - top) / 2))
        const out = Math.round(
          6 + 15 * t ** 4 + noise(row, this.seed + side) * 6 + noise(at >> 1, this.seed) * 2,
        )
        const from = side < 0 ? left - wallDepth - 1 : right + wallDepth - out + 1
        p.rect(rock, from, at, out)
        p.rect(c.soil, side < 0 ? from + out : from - 3, at, 3)
        if (at % 9 === 0) p.rect('#ba886e', side < 0 ? from + out : from - 3, at, 3)
      }
  }

  // A cave has no wall, so rock stands up behind whatever needs one: a door, a fire, a tall case.
  private spurs({ top, y }: Storey) {
    const tall = this.fronts.filter((front) => front.bottom === y && y - front.top > 40)
    return tall.map((front) => {
      const [near, far] = [front.left, front.right].map((x) => 20 + noise(x, this.seed + 60) * 26)
      return {
        near,
        far,
        left: Math.round(front.left - near),
        right: Math.round(front.right + far),
        rise: Math.min(y - front.top + 17, y - top),
      }
    })
  }

  private outcrops(p: Pixels, storey: Storey, view: Bounds) {
    const { y } = storey
    for (const { near, far, left, right, rise } of this.spurs(storey)) {
      for (let x = Math.max(left, view.left); x < Math.min(right, view.right); x++) {
        // It slopes away to either side, a ledge at a time.
        const edge = Math.min(1, (x - left + 1) / near, (right - x) / far)
        const grain = noise(x >> 2, this.seed + 61)
        const ledge = Math.ceil(edge * 5) / 5
        const at = y - Math.round(rise * (0.35 * edge + 0.65 * ledge) ** 0.7 - grain * 5)
        p.rect('#07061a', x, at - 1, 1, y - at + 1)
        p.rect(grain > 0.55 ? '#2f2a49' : '#292440', x, at, 1, y - at)
        p.rect(grain > 0.35 ? '#574a6b' : '#8a7284', x, at, 1, 2)
        // Beds of the rock run across it, broken here and there.
        for (let bed = Math.ceil((at + 5) / 13) * 13; bed < y; bed += 13) {
          const sag = Math.round(3 * Math.sin(x / 11 + bed))
          if (bed + sag < at + 3 || noise((x >> 3) + bed, this.seed + 62) < 0.25) continue
          p.rect('#141129', x, bed + sag, 1, 2)
          p.rect('#40395c', x, bed + sag + 2)
        }
      }
    }
  }

  /** The storeys over one another in a column, from the one that holds a level up. */
  private column(x: number, y: number) {
    return this.plan.storeys.filter((storey) => x > storey.left && x < storey.right && storey.top < y)
  }

  /** The top of the roof over a storey in one column. */
  private ridge(storey: Storey, x: number) {
    const { plan } = this
    const { left, right, top } = storey
    if (!storey.crown) return top - 24
    const rise = riseOf(plan, right - left)
    const out = (x - (left + right) / 2) / ((right - left) / 2 + wallDepth)
    if (plan.roof === 'dome') return top - rise * Math.sqrt(1 - out * out)
    if (plan.roof !== 'gable' || plan.material === 'tree') return top - rise
    return (
      top -
      Math.min(rise, ((right - left) / 2 + wallDepth + 14 - Math.abs(x - (left + right) / 2)) * 0.4)
    )
  }

  // Over the tiles, and out of the wind.
  private stack(p: Pixels, view: Bounds) {
    const { flue } = this
    if (!flue) return
    const { x, y, foot: bottom } = flue
    p.rect(ink, x - 13, y + 5, 27, bottom - y - 5)
    blocks(
      p,
      view,
      { left: x - 12, right: x + 13, top: y + 6, bottom },
      hearthstone,
      [12, 7],
      this.seed + 6,
    )
    p.rect(ink, x - 16, y, 33, 8)
    p.rect('#a5594f', x - 15, y + 1, 31, 6)
    p.rect(peach, x - 15, y + 1, 31)
    p.rect(ink, x - 7, y - 4, 15, 5)
    p.rect('#8a4650', x - 6, y - 3, 13, 4)
  }

  // From the mantel up through every floor to the underside of the roof.
  private breast(p: Pixels, view: Bounds) {
    const { chimney } = this.plan
    if (!chimney) return
    const { x, foot } = chimney
    const seed = this.seed + 6
    const over = this.column(x, foot)
    const { material } = this.plan
    // Dry stone in a cave, up into the rock.
    const cave = material === 'cave'
    for (const storey of over) {
      const breast = breastOn(this.plan, storey)
      if (!breast) continue
      const { half: wide, bottom, fire } = breast
      const top = storey.top + (cave ? -2 : 7)
      p.rect(ink, x - wide - 1, top, 2 * wide + 3, bottom - top)
      blocks(
        p,
        view,
        { left: x - wide, right: x + wide + 1, top: top + 1, bottom },
        fire && !cave && material !== 'stone' ? hearthstone : stack,
        [16, 9],
        seed,
      )
      p.rect('#ffbd8040', x - wide, top + 1, 1, bottom - top - 1)
    }
    const loft = over.at(-1)
    if (!loft?.crown || this.plan.roof !== 'gable' || this.plan.material === 'tree') return
    const top = this.ridge(loft, x) + 16
    if (loft.top - top < 8) return
    p.rect(ink, x - 18, top, 37, loft.top - top)
    blocks(p, view, { left: x - 17, right: x + 18, top, bottom: loft.top - 1 }, stack, [16, 9], seed)
  }

  // What keeps the rain off a storey: a roof, or lean-tos beside the storey on top of it.
  private cover(p: Pixels, c: Palette, storey: Storey, view: Bounds) {
    const { storeys } = this.plan
    if (storey.crown) return drawRoof(p, c, this.plan, storey, view, this.seed)
    if (storey.under) return
    const over = storeys.filter(
      ({ y, left, right }) =>
        y < storey.y && storey.top - y <= floorDepth && left < storey.right && right > storey.left,
    )
    const [left, right] = [
      Math.min(...over.map((other) => other.left)) - wallDepth,
      Math.max(...over.map((other) => other.right)) + wallDepth,
    ]
    if (left - storey.left + wallDepth > 24) leanTo(p, left, storey.left - wallDepth, storey.top, view)
    if (storey.right + wallDepth - right > 24)
      leanTo(p, right, storey.right + wallDepth, storey.top, view)
    // An upper storey that stands out rests on knees, or on posts when it reaches far.
    for (const [edge, wall, side] of [
      [left, storey.left - wallDepth, -1],
      [right, storey.right + wallDepth, 1],
    ]) {
      const out = (edge - wall) * side
      if (out < 6) continue
      if (out <= 40) knee(p, wall, storey.top + 2, side, out)
      else
        for (let x = edge - side * 8; (x - wall) * side > 30; x -= side * 90)
          post(p, x, storey.top, this.plan.ground + 3)
    }
  }

  private slab(p: Pixels, storey: Storey, view: Bounds) {
    const { material, storeys, ground } = this.plan
    const { left, right, y, holes } = storey
    if (y - 2 > view.bottom || y + 20 < view.top) return
    const cave = material === 'cave'
    const [from, to] = [left - wallDepth, right + wallDepth]
    const solid = storey === storeys[0] || y + 6 > ground
    if (cave && solid) {
      each(view, from - 4, to + 4, 5, (x, i) => {
        // It runs on under the rock at both ends, into the dark.
        const out = Math.max(left - x - 5, x - right, 0)
        const deep = (7 + noise(i, this.seed + 3) * 7) * (1 - out / 30)
        const at = y + Math.round(out * 0.2 + (out && noise(i, this.seed + 5) * 4))
        p.rect(ink, x, at, 5, deep + 2)
        p.rect(out > 9 ? '#241d3b' : '#3b3555', x, at, 5, deep)
        if (out > 9) return
        p.rect('#574a6b', x, at, 5, 4 + noise(i, this.seed + 4) * 3)
        p.rect(out ? '#8a7284' : '#c9a08a', x, at, 5, 1)
      })
      return
    }
    // Joists run on into the end walls, so no floor stops short of what holds it.
    const cuts = holes.filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0])
    let start = from
    for (const [a, b] of [...cuts, [to, to] as const]) {
      if (a > start)
        floor(p, view, { left: start, right: a, y }, cave ? 'timber' : material, {
          solid: solid && storey.under,
          seed: this.seed + Math.round(y),
        })
      start = Math.max(start, b)
    }
    // The far edge of the opening shows between trimmed joists.
    for (const [a, b] of cuts) {
      p.rect('#160f28', a, y, b - a, 14)
      p.rect('#8a4549', a, y, b - a, 3)
      p.rect(peach, a, y, b - a)
      for (const [x, edge] of [
        [a - 3, a - 1],
        [b, b],
      ]) {
        p.rect(ink, x, y, 4, 17)
        p.rect('#a95a50', x, y + 1, 3, 14)
        p.rect(peach, edge, y, 1, 15)
      }
    }
  }

  // Evenly along the wall, each a little aside where something stands before it.
  private uprights({ left, right, top, y }: Storey) {
    const { climbs, chimney, storeys } = this.plan
    const count = Math.round((right - left) / postSpacing)
    const taken: [number, number][] = this.fronts
      .filter((front) => front.bottom > top && front.bottom <= y + 2 && y - front.top > 34)
      .map((front) => [front.left - 9, front.right + 9])
    if (chimney && chimney.foot > top) taken.push([chimney.x - 38, chimney.x + 38])
    for (const { foot, head } of climbs)
      if (
        Math.min(foot.y, y) - Math.max(head.y, top) > 20 ||
        (Math.abs(head.y - y) <= 2 && storeys.length)
      )
        taken.push(
          Math.abs(head.y - y) <= 2
            ? [head.x - 22, head.x + 22]
            : [Math.min(foot.x, head.x) - 8, Math.max(foot.x, head.x) + 8],
        )
    const posts: number[] = []
    for (let i = 1; i < count; i++) {
      const at = Math.round(left + (i * (right - left)) / count)
      const spot = [0, 8, -8, 16, -16, 24, -24, 32, -32]
        .map((dx) => at + dx)
        .find((x) => !taken.some(([a, b]) => x > a && x < b))
      if (spot !== undefined) posts.push(spot)
    }
    return posts
  }
}
