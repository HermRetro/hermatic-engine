// Furnish a room as plain entities, so the world file needs no generator to load it.
import { ecologyOf } from '../../lib/ecology/index.js'
import { holderOf, statesOf } from '../../lib/world/traits.js'
import { compileWorld } from '../project.mjs'
import { ProjectError } from '../problem.mjs'
import { checkRooms } from './expedition/rooms.mjs'
import { groupsOf, planOf, purposeOf, purposes } from './furnish/plans.mjs'
import {
  flueOn,
  headroom,
  inCellar,
  isWindow,
  lampKinds,
  obstaclesOn,
  pieceOf,
  storeysOf,
} from './rooms.mjs'

export { purposes }

// The columns over a fire that its flue takes up on the way to the roof.
const flues = { hearth: [-24, 24], stove: [5, 18] }
// The share of the clear floor that furniture takes up, and the bare wall between two windows.
const fills = {
  sparse: { floor: 0.4, wall: 90 },
  'lived-in': { floor: 0.65, wall: 30 },
  full: { floor: 0.8, wall: 18 },
}
export const densities = Object.keys(fills)

// Pixels between pieces of one group, between groups and between things on a wall.
const near = 3
const aisle = 12
// The narrowest stretch of floor worth using, and how far a wall stands in from the end of a floor.
const nook = 16
const wall = 4
// Air between a piece and what hangs on the wall above it, and under the joists.
const air = 7
// Where things hang on the wall when nothing stands below them. A picture meets the eye.
const sills = { window: 26, 'tall-window': 18, 'round-window': 34, 'coat-hooks': 28 }
const eye = 40
// How high a lamp hangs, clear of anyone walking under it, how far one lights to either
// side, and how near another would crowd it.
const low = 46
const high = 60
const glow = 150
const crowd = 48
// How far from the middle of its chimney a fire may burn.
const hood = 20
// Tries before the best arrangement is taken.
const tries = 400

// Numbers from 0 to 1 that repeat for a seed.
function dice(seed) {
  let n = seed >>> 0
  return () => {
    n = (n + 0x6d2b79f5) >>> 0
    let t = Math.imul(n ^ (n >>> 15), n | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Rooms alike in size still differ, each in its own way for a seed.
const scramble = (seed, id, storey) =>
  [...id].reduce((n, c) => Math.imul(n ^ c.codePointAt(0), 0x01000193), seed ^ 0x811c9dc5) + storey

// A lantern is a landmark, and the only thing here that the furniture table leaves out.
const sizeOf = (kind) => pieceOf(kind) ?? { width: 13, height: 16 }
const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left)

// A group as one row of pieces, with their places from its left end.
function measure(group) {
  let x = 0
  const row = group.row.map((item) => {
    const { width } = sizeOf(item.kind)
    const piece = { ...item, left: x, width }
    x += width + near
    return piece
  })
  const main = row.reduce((a, b) => (b.width > a.width ? b : a))
  return { ...group, row, main, width: x - near }
}

const trimmed = (group) => measure({ ...group, row: group.row.filter(({ spare }) => !spare) })

// Share what is left of a stretch of floor between the groups on it. Stores go right up to a wall.
function spread(span, row) {
  if (!row.length) return []
  const { left, right, walls } = span
  const flush = (group, side) => walls[side] && group.likes.corner >= 2
  const ends = [flush(row[0], 0) ? 0 : 0.5, flush(row.at(-1), 1) ? 0 : 0.5]
  const spare = right - left - row.reduce((sum, { width }) => sum + width, 0)
  const gap = spare / Math.max(0.5, ends[0] + ends[1] + row.length - 1)
  let x = left + gap * ends[0]
  return row.map((group) => {
    const at = { group, left: Math.round(x) }
    x += group.width + gap
    return at
  })
}

const middle = ({ group, left }) => left + group.main.left + group.main.width / 2

function pull(placed, { storey, doors, chimney }) {
  const wide = storey.right - storey.left
  const fire = placed.find(({ group }) => group.main.kind === 'hearth')
  let cost = 0
  for (const at of placed) {
    const x = middle(at)
    const door = Math.min(...doors.map((door) => Math.abs(door - x)))
    const near = {
      chimney: chimney === undefined ? 0 : Math.abs(x - chimney),
      middle: Math.abs(x - (storey.left + storey.right) / 2),
      corner: Math.min(at.left - storey.left, storey.right - at.left - at.group.width),
      fire: fire ? Math.abs(x - middle(fire)) : 0,
      door: doors.length ? door : 0,
      far: doors.length ? wide - door : 0,
    }
    for (const [wish, weight] of Object.entries(at.group.likes)) cost += (weight * near[wish]) / wide
    // Two of the same side by side look stocked, not lived in.
    for (const other of placed)
      if (other !== at && other.group.id === at.group.id && at.group.id !== 'pew')
        cost += Math.max(0, 0.6 - Math.abs(middle(other) - x) / wide)
  }
  return cost
}

const fireOf = ({ row }) => row.find(({ kind }) => Object.hasOwn(flues, kind))

// A fire burns under its chimney, whatever else has to move for it.
function underChimney(spans, groups, chimney) {
  const wanted = groups.find(fireOf)
  if (!wanted || chimney === undefined) return { fixed: [], spans, groups }
  // As near the middle of it as the floor allows, without the chairs if they are in the way.
  const [place] = [wanted, trimmed(wanted)].flatMap((group) => {
    const fire = fireOf(group)
    const under = Math.floor(chimney - fire.left - fire.width / 2)
    return spans
      .map((span) => {
        const last = Math.floor(span.right) - group.width
        const left = Math.max(Math.ceil(span.left), Math.min(last, under))
        return { group, span, left, fits: left <= last, off: Math.abs(left - under) }
      })
      .filter(({ fits, off }) => fits && off <= hood)
      .sort((a, b) => a.off - b.off)
  })
  if (!place) return { fixed: [], spans, groups }
  const { group, span, left } = place
  const right = left + group.width
  const sides = [
    { ...span, right: left - aisle, walls: [span.walls[0], false] },
    { ...span, left: right + aisle, walls: [false, span.walls[1]] },
  ]
  return {
    fixed: [{ group, left }],
    spans: spans.flatMap((s) => (s === span ? sides.filter(({ left, right }) => right > left) : [s])),
    groups: groups.filter((other) => other !== wanted),
  }
}

/** The best of many ways to share the groups out over the clear floor, or undefined when they do not fit. */
function arrange(spans, groups, room, roll) {
  let best
  for (let n = 0; n < tries; n++) {
    const rows = spans.map(() => [])
    const left = spans.map((span) => span.right - span.left)
    const order = [...groups]
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(roll() * (i + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
    const fits = order.every((group) => {
      const open = spans
        .map((_, i) => i)
        .filter((i) => left[i] >= group.width + (rows[i].length ? aisle : 0))
      if (!open.length) return false
      const i = open[Math.floor(roll() * open.length)]
      left[i] -= group.width + (rows[i].length ? aisle : 0)
      rows[i].push(group)
      return true
    })
    if (!fits) continue
    const placed = [...room.fixed, ...spans.flatMap((span, i) => spread(span, rows[i]))]
    const cost = pull(placed, room) + roll() * 0.2
    if (!best || cost < best.cost) best = { cost, placed }
  }
  return best?.placed
}

// Take the groups a storey needs, then more of them until it is as full as it was asked to be.
function choose(plan, spans, room, density, roll, stocked) {
  const wanted = new Map(stocked)
  // Whoever cooks at a hearth that is there already needs no stove as well.
  const cold = (group) => {
    const whole = measure(group)
    if (!room.burning || Object.hasOwn(flues, whole.main.kind)) return whole
    return measure({ ...group, row: group.row.filter(({ kind }) => !Object.hasOwn(flues, kind)) })
  }
  // What the author already put there counts toward the plan.
  const fresh = (groups) =>
    groups.map(cold).filter(({ main }) => {
      const kind = roleOf(main.kind)
      const there = wanted.get(kind) ?? 0
      if (there) wanted.set(kind, there - 1)
      return !there
    })
  const total = spans.reduce((sum, { left, right }) => sum + right - left, 0)
  const attempt = (groups) => {
    const under = underChimney(spans, groups, room.chimney)
    return arrange(under.spans, under.groups, { ...room, fixed: under.fixed }, roll)
  }
  let chosen = []
  const left = []
  let placed = []
  const used = () => chosen.reduce((sum, { width }) => sum + width, 0)
  for (const group of fresh(plan.must)) {
    // In a small room a group goes without its extra seat or barrel, so that what matters still fits.
    const versions = [[...chosen, group], [...chosen, trimmed(group)], [...chosen, group].map(trimmed)]
    let next
    const version = versions.find((groups) => (next = attempt(groups)))
    if (version) [chosen, placed] = [version, next]
    else left.push(group)
  }
  // The seed settles which of the extras come first, with the likelier ones still ahead.
  const more = fresh(plan.more)
    // One fire has the chimney, and those over it would have none.
    .filter((group) => !room.taken || !fireOf(group))
    .map((group, i) => [i + roll() * 3, group])
    .sort(([a], [b]) => a - b)
  for (const [, group] of more) {
    if (used() + group.width > total * fills[density].floor) continue
    const next = attempt([...chosen, group])
    if (!next) continue
    chosen.push(group)
    placed = next
  }
  return { placed, left }
}

// What it would take to fit what was left out, with everything else in its place.
function tight(left, storey, placed) {
  const needs = left.map(({ id, width }) => `${id} takes ${width} px`).join(' and ')
  const filled = placed.map(({ group, left }) => ({
    left,
    right: left + group.width,
    bottom: 0,
    top: Infinity,
  }))
  const free = clearings({ ...storey, obstacles: [...storey.obstacles, ...filled] })
  const clear = free.map((span) => `${Math.round(span.left)} to ${Math.round(span.right)}`).join(', ')
  const names = [...new Set(placed.map(({ group }) => group.id))].join(', ')
  return `${needs}, but ${names ? `with ${names} in place ` : ''}the clear floor that is left lies at x ${clear || 'nowhere'}. Lengthen the floor, or bring together what splits it, such as a door, the stairs or a piece of your own.`
}

// A room with a bunk needs no bed as well.
const roleOf = (kind) => (kind === 'bunk' ? 'bed' : kind)

const mounted = (as, lift, on) => ({ hermatic: { mount: { as, lift, ...(on && { on }) } } })
const looking = (variant) => ({ hermatic: { states: [{ when: {}, set: { variant } }] } })

// What the wall of a storey can hold. Rock holds nothing. There is no daylight
// under the earth, and a picture would rot there.
function fitting({ room }, { cellar }, kind) {
  if (!room || room.material === 'cave') return
  if (cellar && (isWindow(kind) || kind === 'painting')) return
  if (!isWindow(kind)) return kind
  return { ship: 'porthole', tree: 'round-window' }[room.material] ?? kind
}

// Stand the chosen groups on the floor, hang what goes with them, then fill the wall and light the room.
function dress(map, region, storey, placed, plan, density, roll) {
  const { y } = storey
  // Heights count up from the floor.
  const taken = [...storey.obstacles, ...storey.flues]
  const layers = { rug: [], wall: [], floor: [], held: [] }
  const roof = (from, to) =>
    Math.min(...[from, (from + to) / 2, to].map((x) => headroom(map, region, x, y)))
  const clear = (box, gap = 0) =>
    taken.every(
      (other) =>
        overlap(box, other) + gap <= 0 || box.bottom >= other.top + air || box.top + air <= other.bottom,
    )
  function claim(layer, piece, box) {
    layers[layer].push(piece)
    taken.push(box)
    return piece
  }
  function boxAt(kind, x, bottom) {
    const { width, height } = sizeOf(kind)
    return { left: x - width / 2, right: x + width / 2, bottom, top: bottom + height }
  }
  const inside = ({ left, right, top }) =>
    left >= storey.left + wall && right <= storey.right - wall && top + air <= roof(left, right)

  function onWall(name, x, lowest, gap) {
    const kind = fitting(region, storey, name)
    if (!kind) return false
    const box = boxAt(kind, x, Math.max(lowest, sills[kind] ?? eye))
    if (!inside(box) || !clear(box, gap)) return false
    return claim('wall', { kind, x, data: mounted('wall', box.bottom) }, box)
  }
  function fromCeiling(kind, x, above = 0) {
    const lift = Math.min(high, Math.floor(roof(x, x)) - sizeOf(kind).height - 10)
    const box = boxAt(kind, x, lift)
    // Nobody walks under a lamp over a table.
    if (lift < (above ? above + 12 : low) || !inside(box) || !clear(box)) return false
    return claim('held', { kind, x, data: mounted('hang', lift) }, box)
  }

  const hung = []
  for (const { group, left } of placed)
    for (const {
      kind,
      variant,
      top,
      front = [],
      rug,
      hang,
      over = [],
      aside = 0,
      ...item
    } of group.row) {
      const x = Math.round(left + item.left + item.width / 2)
      const { height } = sizeOf(kind)
      const cloth = { ...boxAt('rug', x, 0), top: 1 }
      if (
        rug &&
        inside(cloth) &&
        storey.obstacles.every((box) => box.bottom || overlap(cloth, box) <= 0)
      )
        layers.rug.push({ kind: 'rug', x })
      const base = { kind, x, ...(variant && { data: looking(variant) }) }
      claim('floor', base, boxAt(kind, x, 0))
      const flue = flues[kind]
      if (flue) taken.push({ left: x + flue[0], right: x + flue[1], bottom: height, top: Infinity })
      for (const i of front.keys())
        layers.floor.push({
          kind: front[i],
          x: Math.round(left + item.left + (item.width * (i + 1)) / (front.length + 1)),
        })
      if (top) claim('held', { kind: top, x, data: mounted('stand', 0, base) }, boxAt(top, x, height))
      over.some((kind) => onWall(kind, x, height + air))
      if (hang) hung.push([hang, x + aside, height])
    }

  const bare = plan.walls.filter((kind) => fitting(region, storey, kind))
  // Daylight comes first, beside the lamps rather than behind them where there is room.
  const pane = bare.find((kind) => isWindow(kind))
  if (pane && !layers.wall.some(({ kind }) => isWindow(kind))) {
    const wide = storey.right - storey.left
    const from = Math.floor(roll() * wide)
    const spots = Array.from({ length: Math.ceil(wide / 4) }, (_, i) =>
      Math.round(storey.left + ((from + i * 4) % wide)),
    )
    const shaded = (x) => hung.some(([, at]) => Math.abs(at - x) < 30)
    spots.sort((a, b) => shaded(a) - shaded(b)).some((x) => onWall(pane, x, 0))
  }
  const lamps = () => [...storey.lamps, ...Object.values(layers).flat().filter(isLamp)]
  const dark = (x, reach) => lamps().every((lamp) => Math.abs(lamp.x - x) > reach)
  for (const [kind, x, above] of hung)
    if (!isLamp({ kind }) || dark(x, crowd)) fromCeiling(kind, x, above)
  // Windows and pictures take turns along the rest of the wall.
  let turn = 0
  for (let x = Math.round(storey.left + 24 + roll() * 20); bare.length && x < storey.right; x += 4)
    if (onWall(bare[turn % bare.length], x, 0, fills[density].wall)) turn++
  for (const kind of plan.ceiling ?? [])
    for (let x = storey.left + 30, n = 0; n < 2 && x < storey.right; x += 6)
      if (fromCeiling(kind, x)) [x, n] = [x + 90, n + 1]
  // Hang another lamp wherever the floor would still be dark. The plain wall has lamps of its own.
  for (let x = storey.left + glow / 2; region.room && x < storey.right; x += 8)
    if (dark(x, glow)) fromCeiling('lantern', Math.round(x))
  return [...layers.rug, ...layers.wall, ...layers.floor, ...layers.held]
}

const isLamp = ({ kind }) => lampKinds.has(kind)

// The clear stretches between doors, stairs, walls and whatever the author put on the floor.
function clearings({ left, right, obstacles }) {
  const spans = []
  let start = left + wall
  const end = right - wall
  let walled = true
  for (const box of [...obstacles].sort((a, b) => a.left - b.left)) {
    // Something flat or high up is in nobody's way.
    if (box.top < 4 || box.bottom > 30) continue
    if (box.left - near - start >= nook)
      spans.push({ left: start, right: box.left - near, walls: [walled, false] })
    if (box.right + near > start) [start, walled] = [box.right + near, false]
  }
  if (end - start >= nook) spans.push({ left: start, right: end, walls: [walled, true] })
  return spans
}

const ours = new Set(['id', 'surface', 'x', 'kind', 'data'])

// A piece of an earlier run belongs to the author once the game has come to depend on it.
function adopted(world, { story, ecology }, e, mine) {
  const { habitats, fauna } = ecologyOf(world, ecology) ?? {}
  return (
    Object.keys(e).some((key) => !ours.has(key)) ||
    Object.keys(e.data ?? {}).some((key) => key !== 'hermatic') ||
    Object.keys(e.data?.hermatic ?? {}).some((key) => key !== 'mount' && key !== 'states') ||
    statesOf(e)?.some(({ when }) => Object.keys(when).length) ||
    e.id === world.spawn ||
    world.links.some(({ from, to }) => from === e.id || to === e.id) ||
    world.entities.some((other) => holderOf(other) === e.id && !mine(other)) ||
    habitats?.some(({ id }) => id === e.id) ||
    fauna?.some((a) => a.burrow === e.id || a.perches?.includes(e.id)) ||
    !!story?.locations?.some(({ spot }) => spot?.entity === e.id) ||
    !!story?.characters?.some(({ actor }) => actor === e.id)
  )
}

/** Furnish the storeys of one region, or only the one named by `surface`. Returns a report and the candidate world. */
export function furnishWorld(world, id, options = {}) {
  const { purpose = 'home', density = 'lived-in', surface } = options
  const seed = Number(options.seed ?? world.seed)
  if (!purposes.includes(purpose)) throw new ProjectError('Expected a purpose of ' + purposes.join(', '))
  if (!densities.includes(density))
    throw new ProjectError('Expected a density of ' + densities.join(', '))
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295)
    throw new ProjectError('Expected a whole number for seed')
  const whole = compileWorld(world)
  const region = whole.regions.get(id)
  if (!region) throw new ProjectError(`No region "${id}"`)
  if (region.kind !== 'interior')
    throw new ProjectError(`"${id}" is out of doors. Furnish an interior region.`)
  const levels = [...new Set(storeysOf(whole, region).map(({ y }) => y))]
  const chosen = storeysOf(whole, region).filter((s) => surface === undefined || s.surface === surface)
  if (!chosen.length)
    throw new ProjectError(
      surface === undefined
        ? `"${id}" has no level floor to furnish`
        : `"${id}" has no level floor "${surface}"`,
    )

  const floors = new Set(chosen.map((s) => s.surface))
  const mine = ({ id, surface }) => floors.has(surface) && id.startsWith(surface + '/')
  const removed = world.entities.filter((e) => mine(e) && !adopted(world, options, e, mine))
  const gone = new Set(removed)
  const rest = world.entities.filter((e) => !gone.has(e))
  const used = new Set(rest.map(({ id }) => id))
  const entities = []
  const storeys = chosen.map((level, i) => {
    // The chimney of a fire on one floor passes through the floors over it.
    const map = compileWorld({ ...world, entities: [...rest, ...entities] })
    const roll = dice(scramble(seed, id, i))
    const here = [...map.entities.values()].filter((e) => e.surface === level.surface)
    const flue = flueOn(map, region, level.y)
    // Things may stand under the breast where the fire would be, but nothing hangs on it.
    const flues = flue ? [flue] : []
    const storey = {
      ...level,
      cellar: inCellar(map, region, level.y),
      obstacles: [...obstaclesOn(map, region, level), ...(flue?.fire ? [] : flues)],
      flues,
      lamps: here.filter(isLamp),
    }
    const spans = clearings(storey)
    // Under the house go its stores, unless there is nothing but a cellar.
    const cellar = levels.length > 1 && inCellar(map, region, levels[0])
    const purposeHere =
      surface === undefined ? purposeOf(purpose, levels.indexOf(level.y) - cellar) : purpose
    const plan = {
      ...planOf(purposeHere),
      ...groupsOf(purposeHere, { storeys: levels.length - cellar }),
    }
    const stocked = new Map()
    for (const { kind } of here) stocked.set(roleOf(kind), (stocked.get(roleOf(kind)) ?? 0) + 1)
    const room = {
      storey,
      doors: storey.obstacles.filter(({ door }) => door).map(({ door }) => door.x),
      chimney: region.room?.chimney,
      taken: !!flue && !flue.fire,
      burning: !!fireOf({ row: here }),
    }
    const { placed, left } = choose(plan, spans, room, density, roll, stocked)
    const pieces = dress(map, region, storey, placed, plan, density, roll)
    const count = {}
    const names = new Map()
    for (const piece of [...pieces].sort((a, b) => a.x - b.x)) {
      let name
      do name = `${level.surface}/${piece.kind}-${(count[piece.kind] = (count[piece.kind] ?? 0) + 1)}`
      while (used.has(name))
      used.add(name)
      names.set(piece, name)
    }
    for (const piece of pieces) {
      const { kind, x, data } = piece
      const mount = data?.hermatic.mount
      const held = mount?.on && { hermatic: { mount: { ...mount, on: names.get(mount.on) } } }
      entities.push({
        id: names.get(piece),
        surface: level.surface,
        x,
        kind,
        ...(data && { data: held || data }),
      })
    }
    return {
      surface: level.surface,
      purpose: purposeHere,
      groups: placed.sort((a, b) => a.left - b.left).map(({ group }) => group.id),
      ...(left.length && {
        noRoomFor: left.map(({ id }) => id),
        hint: tight(left, storey, placed),
      }),
    }
  })
  const furnished = { ...world, entities: [...rest, ...entities] }
  const findings = []
  checkRooms(compileWorld(furnished), (code, details) => {
    // Asked for one floor, say nothing about the others.
    const here = surface === undefined || !details.surface || floors.has(details.surface)
    if (details.region === id && here) findings.push({ code, ...details })
  })
  return {
    report: {
      region: id,
      density,
      seed,
      storeys,
      entities,
      removed: removed.map(({ id }) => id),
      kept: rest.filter(mine).map(({ id }) => id),
      ...(!region.room && {
        hint: `"${id}" has no room field, so it keeps its painted wall and gets nothing to hang on it. Set room to give it walls, a roof and windows.`,
      }),
      findings,
    },
    world: furnished,
  }
}
