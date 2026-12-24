import type { Mount } from '../authoring/build.ts'
import type { CompiledWorld, PlacedEntity } from '../world/types.ts'
import { authored } from '../world/traits.ts'
import { chain, ink, stake, strut, trim, wood } from './buildings.ts'
import { trace } from './outline.ts'
import { overhead } from './pillars.ts'
import type { Pixels } from './pixels.ts'
import { groundFor } from './support.ts'
import { isWindow } from './windows.ts'

/** What a mount draws to hold its art, in world pixels. */
export interface Fixing {
  as: Mount['as']
  /** Chains or ropes, each from the art up to its support. */
  chains: { x: number; top: number; bottom: number }[]
  /** Posts and legs, from their top down to the ground. */
  posts: { x: number; top: number; bottom: number }[]
  /** Arms and shelves. A shelf on a wall is strutted from below. */
  beams: { x: number; y: number; width: number; struts?: boolean }[]
}

/** Where things that hang go when a world only says which room they are in. */
const usual: Record<string, Mount> = {
  shelf: { as: 'wall', lift: 40 },
  mirror: { as: 'wall', lift: 22 },
  painting: { as: 'wall', lift: 36 },
  'coat-hooks': { as: 'wall', lift: 26 },
  window: { as: 'wall', lift: 26 },
  'tall-window': { as: 'wall', lift: 16 },
  'round-window': { as: 'wall', lift: 36 },
  porthole: { as: 'wall', lift: 34 },
  skylight: { as: 'hang', lift: Infinity },
  'hanging-herbs': { as: 'hang', lift: 62 },
  'hanging-pots': { as: 'hang', lift: 62 },
  'washing-line': { as: 'hang', lift: 56 },
}
export const mountOf = (entity: PlacedEntity): Mount | undefined =>
  authored(entity)?.mount ?? (Object.hasOwn(usual, entity.kind) ? usual[entity.kind] : undefined)

const reach = 96
const tall = 192

/** The shape of painted art, where a mount finds the eave or branch that holds it. */
export class Silhouette {
  private cells: Uint8Array
  /** The outermost painted columns, found once since scenery asks for them on every frame. */
  readonly span: readonly [number, number]
  readonly height: number

  /** Trace a painter that draws on the point (x, y). */
  constructor(x: number, y: number, paint: (p: Pixels) => void) {
    const wide = 2 * reach
    this.cells = trace(wide, tall, x - reach, y - tall, paint)
    const { cells } = this
    const painted = cells.indexOf(1)
    this.height = painted < 0 ? 0 : tall - Math.floor(painted / wide)
    // Search whole rows at a time. Asking for each empty column in turn is slow enough to drop frames.
    let left = wide
    let right = 0
    for (let row = (tall - this.height) * wide; row < cells.length; row += wide) {
      const first = cells.indexOf(1, row)
      if (first < 0) break
      if (first < row + wide) {
        left = Math.min(left, first - row)
        right = Math.max(right, cells.lastIndexOf(1, row + wide - 1) - row)
      }
    }
    this.span = painted < 0 ? [0, 0] : [left - reach, right - reach]
  }

  /** Whether the art covers a column at a height above its base. Row 1 rests on the base. */
  at(dx: number, up: number) {
    return (
      dx >= -reach &&
      dx < reach &&
      up >= 1 &&
      up <= tall &&
      this.cells[(tall - up) * 2 * reach + dx + reach] === 1
    )
  }

  /** Height of the art in one column, 0 where it is empty. */
  top(dx: number) {
    for (let up = tall; up > 0; up--) if (this.at(dx, up)) return up
    return 0
  }

  /** The first painted row at or above a height. */
  above(dx: number, up: number) {
    for (let row = Math.max(1, up); row <= tall; row++) if (this.at(dx, row)) return row
  }
}

/** Another entity's painted outline and the level it stands on. */
export interface Holder {
  x: number
  level: number
  shape?: Silhouette
  /** Height of the eave, above which there is roof and no wall to fix to. */
  eave?: number
}

function walled(map: CompiledWorld, actor: PlacedEntity, y: number) {
  if (map.regions.get(actor.region)!.kind === 'interior') return true
  const spot = { left: actor.x, right: actor.x, top: y, bottom: y }
  return map.volumesIn(actor.region, spot).some(({ kind }) => kind === 'solid')
}

/** Work out where mounted art goes and what holds it there, always reaching something solid. */
export function hold(
  map: CompiledWorld,
  actor: PlacedEntity,
  mount: Mount,
  shape: Silhouette,
  holder?: Holder,
): { level: number; mount: Fixing } {
  const { as, lift } = mount
  const x = Math.round(actor.x)
  const base = Math.round(actor.y)
  const [left, right] = shape.span
  const width = right - left + 1
  const fixing: Fixing = { as, chains: [], posts: [], beams: [] }
  const ground = groundFor(map, actor)
  const foot = (at: number) => ground(at) ?? base
  // Every upright runs a little into the ground, so no slope opens a gap under it.
  const upright = (at: number, top: number) => {
    fixing.posts.push({ x: at, top, bottom: Math.max(foot(at - 2), foot(at + 2)) + 3 })
  }

  if (as === 'stand') {
    const seats: number[] = []
    if (holder?.shape)
      for (let dx = left; dx <= right; dx++) {
        if (!shape.at(dx, 1)) continue
        const top = holder.shape.top(x + dx - holder.x)
        seats.push(top)
      }
    const top = Math.max(0, ...seats)
    if (top) {
      const level = holder!.level - top
      // A board carries whatever overhangs a narrow or uneven top.
      if (seats.some((seat) => seat !== top)) {
        fixing.beams.push({ x: x + left - 2, y: level - 2, width: width + 4 })
        return { level: level - 2, mount: fixing }
      }
      return { level, mount: fixing }
    }
    const level = base - lift
    fixing.beams.push({ x: x + left - 3, y: level, width: width + 6 })
    for (const at of [x + left, x + right]) upright(at, level)
    return { level, mount: fixing }
  }

  let level = base - lift
  if (isWindow(actor.kind)) return pane(map, actor, base, lift, fixing)
  if (as === 'wall') {
    const backed = holder
      ? !holder.shape || holder.shape.at(x - holder.x, holder.level - level + 3)
      : walled(map, actor, level - 3)
    const points = hooks(left, right)
    const high = Math.max(...points.map((dx) => shape.top(dx)))
    const top = level - high
    const eave = holder?.eave === undefined ? undefined : holder.level - holder.eave
    // An arm that would land on the roof gives way to a hook under the eave.
    if (backed && eave !== undefined && suspended.has(actor.kind) && top - 5 < eave) {
      const lowered = Math.max(level, eave + 3 + high)
      fixing.chains = points.map((dx) => ({ x: x + dx, top: eave, bottom: lowered - shape.top(dx) }))
      return { level: lowered, mount: fixing }
    }
    if (!backed) upright(x, top - 6)
    // Lanterns and signs hang from a short arm. Anything else rests on a shelf.
    if (suspended.has(actor.kind)) {
      const [start, end] = [points[0] - 4, points.at(-1)! + 4]
      fixing.beams.push({ x: x + start, y: top - 5, width: end - start + 1 })
      for (const dx of points)
        fixing.chains.push({ x: x + dx, top: top - 1, bottom: level - shape.top(dx) })
    } else if (!nailed.has(actor.kind))
      fixing.beams.push({ x: x + left - 2, y: level, width: width + 4, struts: true })
    return { level, mount: fixing }
  }

  const points = hooks(left, right)
  // A room too low for the usual height lifts it up under its beams.
  const beam = authored(actor)?.mount ? undefined : ceiling(map, actor, base - 20)
  if (beam !== undefined) level = Math.max(level, beam + shape.height + 6)
  const chains = points.map((dx) => {
    const bottom = level - shape.top(dx)
    let top = overhead(map, map.regions.get(actor.region)!, x + dx, bottom)
    if (holder?.shape) {
      const up = holder.shape.above(x + dx - holder.x, holder.level - bottom)
      if (up !== undefined) top = holder.level - up
    }
    return { x: x + dx, top, bottom }
  })
  if (chains.every(({ top }) => top !== undefined))
    fixing.chains = chains.map(({ x, top, bottom }) => ({
      x,
      top: Math.min(top!, bottom - 4),
      bottom,
    }))
  else {
    // Nothing overhead, so a gallows stands beside it and carries the arm.
    const top = level - shape.top(points[0]) - 12
    const side = actor.dir ?? 1
    const at = side > 0 ? x + left - 8 : x + right + 8
    upright(at, top)
    const end = side > 0 ? x + points.at(-1)! + 3 : x + points[0] - 3
    fixing.beams.push({ x: Math.min(at, end), y: top + 2, width: Math.abs(end - at) + 1 })
    fixing.chains = chains.map(({ x, bottom }) => ({ x, top: top + 6, bottom }))
  }
  return { level, mount: fixing }
}

const ceiling = (map: CompiledWorld, actor: PlacedEntity, from: number) =>
  overhead(map, map.regions.get(actor.region)!, Math.round(actor.x), from)

// A window is part of its wall. A skylight sits right under the roof.
function pane(map: CompiledWorld, actor: PlacedEntity, base: number, lift: number, fixing: Fixing) {
  const roof = actor.kind === 'skylight' ? ceiling(map, actor, base - 20) : undefined
  if (roof !== undefined) return { level: roof + 18, mount: fixing }
  return { level: base - (Number.isFinite(lift) ? lift : 60), mount: fixing }
}

const suspended = new Set(['lantern', 'lamp', 'sign'])
// These bring a nail, hooks or brackets of their own.
const nailed = new Set(['shelf', 'mirror', 'painting', 'coat-hooks'])
// Narrow art hangs from its middle and wide art from both ends.
const hooks = (left: number, right: number) => (right - left < 16 ? [0] : [left + 3, right - 3])

export function drawFixing(p: Pixels, { as, chains, posts, beams }: Fixing) {
  for (const { x, top, bottom } of posts) stake(p, x, top, 2, bottom - top)
  for (const { x, y, width, struts } of beams) {
    // Struts brace a gallows arm and the ends of a shelf.
    const run = Math.min(8, Math.floor(width / 2))
    if (struts) {
      strut(p, x + run + 1, y + run + 2, -1, run, 3)
      strut(p, x + width - run - 2, y + run + 2, 1, run, 3)
    }
    if (as === 'hang' && posts.length) {
      const [post] = posts
      const side = post.x < x + width / 2 ? 1 : -1
      strut(p, post.x + side * 3, y + 12, side, 8, 3)
    }
    p.rect(ink, x, y, width, 4)
    p.rect(wood, x + 1, y + 1, width - 2, 2)
    p.rect(trim, x + 1, y, width - 2)
  }
  for (const { x, top, bottom } of chains) chain(p, x, top, bottom)
}
