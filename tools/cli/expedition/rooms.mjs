import { climbsIn } from '../../../lib/art/flights.js'
import { planOf } from '../../../lib/art/plans.js'
import { walked } from '../../../lib/world/flights.js'
import { heightAt } from '../../../lib/world/index.js'
import { isHearth, offers } from '../../../lib/world/furniture.js'
import { authored, depthOf, statesOf } from '../../../lib/world/traits.js'
import {
  boxOf,
  doorsOf,
  flightsOn,
  flueOn,
  headroom,
  inCellar,
  isWindow,
  lampKinds,
  mountOf,
  pieceOf,
  roofedAt,
  stands,
  storeysOf,
  tread,
  walledAt,
} from '../rooms.mjs'

// Pieces drawn this far into each other still read as two pieces side by side.
const touch = 4
// Anything lower than this is stepped over.
const flat = 4
// A landing shorter than this is lit from the floor it belongs to.
const landing = 96
// A chimney takes the smoke of a fire this near.
const hood = 24

const where = (e) => `"${e.id}" in "${e.region}"`
const px = (n) => Math.ceil(Math.abs(n)) + ' px'
const across = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left)
const upright = (a, b) => Math.min(a.top, b.top) - Math.max(a.bottom, b.bottom)

const tops = new Set(['table', 'desk', 'workbench', 'bar', 'piano', 'loom', 'counter', 'stall'])
const hung = (spec) => spec.place === 'wall' || spec.place === 'ceiling'
// A seat goes under a table or up to a counter, and a rug under anything.
const together = (a, b) =>
  a.kind === 'rug' ||
  b.kind === 'rug' ||
  (offers(a, 'sit') && tops.has(b.kind)) ||
  (offers(b, 'sit') && tops.has(a.kind))

// What stands or hangs in a room, with the space each piece fills.
function piecesIn(map, region) {
  const pieces = []
  for (const e of map.entities.values()) {
    if (e.region !== region.id || depthOf(e) < 1) continue
    const spec = pieceOf(e.kind, map.world.art)
    if (spec) pieces.push({ e, spec, box: boxOf(map, e) })
  }
  return pieces
}

/** The shortest move along its own floor that leaves a piece clear of everything else there. */
function clearPlace(storey, piece, blocks) {
  const { box, e } = piece
  const solid = [
    ...storey.pieces.filter((other) => other !== piece && !together(e, other.e)).map(({ box }) => box),
    ...blocks,
  ]
  const free = (dx) => {
    const moved = { ...box, left: box.left + dx, right: box.right + dx }
    return (
      moved.left >= storey.left &&
      moved.right <= storey.right &&
      solid.every((other) => across(moved, other) <= 0 || upright(moved, other) <= 0)
    )
  }
  for (let step = 1; step <= storey.right - storey.left; step++)
    for (const dx of [-step, step]) if (free(dx)) return dx
}

function moveBy(e, dx) {
  if (dx === undefined) return `Take it out, or give the room a longer floor.`
  return `Move it ${px(dx)} ${dx < 0 ? 'left' : 'right'} to x ${Math.round(e.x + dx)}.`
}

function checkFloor(map, region, storey, report) {
  const { pieces, surface, y } = storey
  const tall = (box) => ({ bottom: 0, top: 1e6, ...box })
  const doors = doorsOf(map, region)
    .filter((e) => e.surface === surface)
    .map((door) => ({ door, ...boxOf(map, door) }))
  const flights = flightsOn(map, region, surface).map(tall)
  const blocks = [...doors, ...flights]
  const known = new Set(pieces.map(({ e }) => e))
  // Lamps, doors and anything else that shows, which only the stairs have to keep clear of.
  const others = [...map.entities.values()]
    .filter((e) => e.surface === surface && Math.abs(e.y - y) <= 2 && depthOf(e) === 1)
    .filter((e) => stands(e) && !known.has(e))
    .map((e) => ({ e, box: boxOf(map, e) }))
  const told = new Set()
  const tell = (code, piece, message) => {
    if (told.has(piece)) return
    told.add(piece)
    const { e } = piece
    report(code, { id: e.id, surface, region: region.id, message })
  }
  const inTheWay = ({ box, e }, other) =>
    e.kind !== 'rug' && box.top > flat && across(box, other) > touch / 2 && upright(box, other) > flat
  // The stairs run in front of whatever is fixed to the wall behind them.
  const inFlight = (piece) =>
    piece.spec?.place !== 'wall' &&
    mountOf(piece.e)?.as !== 'wall' &&
    flights.find(
      (other) => ![other.climb.foot, other.climb.head].includes(piece.e) && inTheWay(piece, other),
    )

  for (const piece of [...pieces, ...others]) {
    const { e } = piece
    const fix = () => moveBy(e, clearPlace(storey, piece, blocks))
    const flight = inFlight(piece)
    const door = known.has(e) && doors.find((other) => other.door !== e && inTheWay(piece, other))
    if (flight) {
      const { climb, open } = flight
      tell(
        'blocked-stairs',
        piece,
        `${where(e)} stands in the ${open ? 'opening' : 'flight'} of the ${climb.via} "${climb.id}". ${fix()}`,
      )
    } else if (door)
      tell(
        'blocked-door',
        piece,
        `${where(e)} stands across the way through "${door.door.id}". ${fix()}`,
      )
  }
  for (const [i, a] of pieces.entries())
    for (const b of pieces.slice(i + 1)) {
      if (together(a.e, b.e) || across(a.box, b.box) <= touch || upright(a.box, b.box) <= touch) continue
      if (told.has(a) || told.has(b)) continue
      const moves = [a, b].map((piece) => ({ piece, dx: clearPlace(storey, piece, blocks) }))
      const [{ piece, dx }] = moves.sort(
        (a, b) => Math.abs(a.dx ?? Infinity) - Math.abs(b.dx ?? Infinity),
      )
      const other = piece === a ? b : a
      tell(
        'furniture-overlap',
        piece,
        `${where(piece.e)} and "${other.e.id}" fill the same ${px(across(a.box, b.box))}. ${moveBy(piece.e, dx).replace('it', `"${piece.e.id}"`)}`,
      )
    }
}

// How high a flight is in one column, as the rows it fills there.
function rowsAt({ via, foot, head }, x) {
  if (!walked(via)) return Math.abs(x - head.x) <= tread ? [head.y, foot.y] : null
  const t = (x - foot.x) / (head.x - foot.x)
  if (!(t >= 0 && t <= 1)) return null
  const y = foot.y + (head.y - foot.y) * t
  return [y, y]
}

/** Flights that run through each other, or through a floor with no opening for them. */
function checkFlights(map, region, report) {
  const climbs = climbsIn(map, region.id)
  const tell = (climb, floor, message) =>
    report('crossed-stairs', { id: climb.id, surface: floor, region: region.id, message })
  const named = ({ via, id }) => `${via} "${id}"`
  for (const [i, climb] of climbs.entries()) {
    const { foot, head, via } = climb
    // Away from the landings, where one flight may well start beside the end of another.
    const open = (y) => [foot, head].every((end) => Math.abs(y - end.y) >= landing / 4)
    const [from, to] = [Math.min(foot.x, head.x) - tread, Math.max(foot.x, head.x) + tread]
    const crossed = climbs.slice(0, i).find((other) => {
      for (let x = from; x <= to; x++) {
        const [a, b] = [rowsAt(climb, x), rowsAt(other, x)]
        if (!a || !b) continue
        const [top, bottom] = [Math.max(a[0], b[0]) - flat, Math.min(a[1], b[1]) + flat]
        if (top > bottom) continue
        const y = (top + bottom) / 2
        if (open(y) && Math.min(Math.abs(y - other.foot.y), Math.abs(y - other.head.y)) >= landing / 4)
          return true
      }
    })
    if (crossed)
      tell(
        climb,
        foot.surface,
        `The ${named(climb)} in "${region.id}" run through the ${named(crossed)}. Start them further along the floor, or lead them the other way.`,
      )
    const well = flightsOn(map, region, foot.surface).find(
      (other) => other.open && other.climb !== climb && across(other, beside(foot)) > touch,
    )
    if (well)
      tell(
        climb,
        foot.surface,
        `The ${named(climb)} in "${region.id}" start in the opening of the ${named(well.climb)}. Move "${foot.id}" to x ${Math.round(foot.x < (well.left + well.right) / 2 ? well.left - tread : well.right + tread)}.`,
      )
    for (const { id, points } of map.surfaces.values()) {
      if (map.surfaces.get(id).region !== region.id || id === foot.surface || id === head.surface)
        continue
      const [[left, y], [right]] = [points[0], points.at(-1)]
      if (y <= head.y + landing / 4 || y >= foot.y - landing / 4) continue
      const x = walked(via) ? foot.x + ((head.x - foot.x) * (foot.y - y)) / (foot.y - head.y) : head.x
      if (x < left || x > right) continue
      tell(
        climb,
        id,
        `The ${named(climb)} in "${region.id}" run past the floor "${id}", which has no opening for them. End them on "${id}" and lead another flight on from there.`,
      )
    }
  }
}

const beside = ({ x }) => ({ left: x - tread, right: x + tread })

/** Fires and floors that the building does not hold where the author thinks it does. */
function checkShell(map, region, report) {
  const { room, id } = region
  if (!room) return
  const at = { region: id }
  const fires = [...map.entities.values()].filter((e) => e.region === id && isHearth(e))
  const { chimney } = room
  const away = ({ x }) => Math.abs(x - chimney)
  const [fire] = fires.sort((a, b) => away(a) - away(b))
  if (chimney !== undefined && fire && away(fire) >= hood)
    report('hearth-off-chimney', {
      ...at,
      id: fire.id,
      surface: fire.surface,
      message: `${where(fire)} burns ${px(away(fire))} from the chimney at x ${chimney}, with no flue of its own. Set the chimney of "${id}" to ${Math.round(fire.x)}, or move "${fire.id}" to x ${chimney}.`,
    })
  for (const surface of map.surfaces.values()) {
    const { points } = surface
    const [[left], [right]] = [points[0], points.at(-1)]
    const heights = points.map(([, y]) => y)
    if (surface.region !== id || right - left < landing) continue
    if (Math.max(...heights) - Math.min(...heights) <= 2) continue
    const x = (left + right) / 2
    if (walledAt(map, region, x, heightAt(surface, x))) continue
    report('floor-without-walls', {
      ...at,
      id: surface.id,
      surface: surface.id,
      message: `"${surface.id}" in "${id}" is not level, so the building has no walls around it and whatever is over it hangs in the air. Set every point of "${surface.id}" to one height, such as ${Math.max(...heights)}.`,
    })
  }
}

function checkHeld(map, region, { e, spec, box }, storey, report) {
  const mount = mountOf(e)
  const at = { id: e.id, surface: e.surface, region: e.region }
  if (spec.place === 'floor') {
    const { as, lift = 0, on } = mount ?? {}
    if (!mount || (as === 'stand' && (on || !lift))) return
    return report('off-the-floor', {
      ...at,
      message: `${where(e)} is a ${e.kind}, which stands on the floor, but it ${as === 'hang' ? 'hangs' : as === 'wall' ? 'is fixed to the wall' : 'is held'} ${lift} px up. Take away its mount.`,
    })
  }
  if (!hung(spec) || !storey || (mount?.as === 'stand' && mount.on)) return
  const say = (why, fix) =>
    report('wall-item-without-wall', { ...at, message: `${where(e)} ${why}. ${fix}.` })
  if (spec.place === 'wall' && region.room?.material === 'cave')
    return say('is fixed to bare rock', 'Take it out, or give the room walls of timber or stone')
  if (isWindow(e.kind) && inCellar(map, region, storey.y))
    return say('looks out on bare earth', 'Move it to a floor above the ground')
  if (e.kind === 'skylight' && !roofedAt(map, region, storey.y))
    return say('has no roof over it to open', 'Move it to the top floor, or use a window')
  const flue = isWindow(e.kind) && flueOn(map, region, storey.y)
  if (flue && across(box, flue) > 0 && upright(box, flue) > 0) {
    const half = (box.right - box.left) / 2
    const x = e.x < (flue.left + flue.right) / 2 ? flue.left - half : flue.right + half
    return say('opens into the chimney', `Move it to x ${Math.round(x)}`)
  }
  const past = Math.max(storey.left - box.left, box.right - storey.right)
  if (past > 0) {
    const x = box.left < storey.left ? Math.ceil(e.x + past) : Math.floor(e.x - past)
    return say(`runs ${px(past)} past the end of the wall`, `Move it to x ${x}`)
  }
  const over = box.top - headroom(map, region, e.x, storey.y)
  if (over > 0)
    say(
      `reaches ${px(over)} above the wall`,
      `Set lift to ${Math.max(0, Math.floor(box.bottom - over))}`,
    )
}

// Out of doors a picture or a string of herbs needs a building to hang on.
function checkOutside(map, report) {
  for (const e of map.entities.values()) {
    const region = map.regions.get(e.region)
    const spec = pieceOf(e.kind, map.world.art)
    if (region.kind !== 'outdoor' || !spec || !hung(spec) || depthOf(e) < 1) continue
    if (mountOf(e)?.on) continue
    const { x, y } = e
    const spot = { left: x, right: x, top: y - 60, bottom: y - 1 }
    if (map.volumesIn(e.region, spot).some(({ kind }) => kind === 'solid')) continue
    const [house] = [...map.entities.values()]
      .filter((other) => other.surface === e.surface && ['house', 'tavern'].includes(other.kind))
      .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))
    report('wall-item-without-wall', {
      id: e.id,
      surface: e.surface,
      region: e.region,
      message: `${where(e)} hangs in the open with no wall behind it. ${house ? `Move it to x ${Math.round(house.x)} and set "on" of its mount to "${house.id}".` : 'Move it indoors, or stand a building behind it.'}`,
    })
  }
}

const isLamp = (e) =>
  lampKinds.has(e.kind) ||
  !!authored(e)?.light ||
  !!statesOf(e)?.some(({ set }) => set.lit !== undefined)

function checkLight(map, region, storeys, report) {
  // The plain wall and a cavern bring lights of their own.
  if (!region.room) return
  for (const { surface, left, right, y } of storeys) {
    if (right - left < landing) continue
    const here = [...map.entities.values()].filter((e) => e.surface === surface)
    if (here.some(isLamp)) continue
    const daylight = here.some(({ kind }) => isWindow(kind))
    const x = Math.round((left + right) / 2)
    const lift = Math.max(24, Math.min(60, Math.floor(headroom(map, region, x, y)) - 26))
    report('room-without-light', {
      id: region.id,
      surface,
      region: region.id,
      message: `Nothing lights "${surface}" in "${region.id}"${daylight ? ' after dark' : ''}. Hang a lantern at x ${x} with the mount {"as":"hang","lift":${lift}}, or add a hearth.`,
    })
  }
}

function checkExit(map, region, storeys, report) {
  if (map.regions.size === 1) return
  const regionOf = (id) => map.entities.get(id).region
  const leaves = [...map.entities.values()].some(
    (e) => e.region === region.id && map.connections(e.id).some((to) => regionOf(to) !== region.id),
  )
  if (leaves) return
  const way = map.world.links.find(
    ({ from, to }) => regionOf(to) === region.id && regionOf(from) !== region.id,
  )
  const [ground] = storeys
  const fix = way
    ? `Set bidirectional on the link "${way.id}".`
    : `Stand a door on ${ground ? `"${ground.surface}" at x ${Math.round(ground.left + 40)}` : 'its floor'} and link it both ways to a building outside.`
  report('room-without-exit', {
    id: region.id,
    region: region.id,
    message: `No door leads out of "${region.id}". ${fix}`,
  })
}

const walls = ['timber', 'plaster', 'stone', 'brick']
// What a visitor would believe is behind each front: floors one over another, the length of the
// longest in pixels, and what it is built of.
const fronts = {
  house: { storeys: 2, length: 560, made: walls },
  door: { storeys: 2, length: 560, made: walls },
  tavern: { storeys: 3, length: 760, made: walls },
  tower: { storeys: 6, length: 420, made: walls },
  beacon: { storeys: 6, length: 420, made: walls },
  windmill: { storeys: 4, length: 420, made: walls },
  tent: { storeys: 1, length: 240, made: ['timber', 'plaster'] },
  stall: { storeys: 1, length: 200, made: walls },
  // The built-in boat is a dinghy with one cabin at most.
  boat: { storeys: 1, length: 240, made: ['ship'], bigger: 'a ship drawn in the art of the world' },
  tree: { storeys: 3, length: 440, made: ['tree'] },
}
const barn = ['timber']
const roomy = 'a tavern or a tower'

function checkFront(map, link, front, inside, report) {
  const region = map.regions.get(inside.region)
  const plan = planOf(map, region)
  const known = fronts[front.kind]
  if (!plan || !known) return
  const { storeys, length, bigger = roomy } = known
  const shape = statesOf(front)?.find(({ set }) => set.variant)?.set.variant
  const made = shape === 'barn' ? barn : known.made
  const name = front.kind === 'tree' ? 'tree' : (shape ?? front.kind)
  // A cellar does not show from the street.
  const above = plan.storeys.filter(({ under }) => !under)
  const floors = new Set(above.map(({ y }) => y)).size
  const longest = Math.max(0, ...above.map(({ left, right }) => right - left))
  const problems = []
  if (floors > storeys)
    problems.push([
      `has ${floors} floors behind the ${storeys} of a ${name}`,
      storeys < 3 ? `Make "${front.id}" ${bigger}` : `Take out a floor`,
    ])
  if (longest > length)
    problems.push([
      `is ${Math.round(longest)} px long, too much for a ${name}`,
      `Shorten its floors to ${length} px`,
    ])
  if (!made.includes(plan.material))
    problems.push([
      `is made of ${plan.material}, which a ${name} is not`,
      `Set the room's material to ${made.join(', ')}`,
    ])
  if (front.kind === 'tree' && shape && shape !== 'hollow')
    problems.push([
      `lies behind a tree with no way in`,
      `Set the variant of "${front.id}" to hollow, or leave it out`,
    ])
  if (!problems.length) return
  report('interior-mismatch', {
    id: region.id,
    region: region.id,
    link: link.id,
    front: front.id,
    message: `"${region.id}" ${problems.map(([what]) => what).join(' and ')}, as "${front.id}" in "${front.region}" shows from outside. ${problems.map(([, fix]) => fix).join('. ')}.`,
  })
}

/** Heuristics for furniture nobody would put there, and for rooms that do not fit their buildings. */
export function checkRooms(map, report) {
  checkOutside(map, report)
  for (const region of map.regions.values()) {
    if (region.kind !== 'interior') continue
    const pieces = piecesIn(map, region)
    const levels = storeysOf(map, region).map((storey) => ({ ...storey, pieces: [] }))
    const on = ({ e }) =>
      levels.find(
        (s) => s.surface === e.surface && e.x >= s.left && e.x <= s.right && Math.abs(e.y - s.y) <= 2,
      )
    for (const piece of pieces) on(piece)?.pieces.push(piece)
    for (const piece of pieces) checkHeld(map, region, piece, on(piece), report)
    for (const level of levels) checkFloor(map, region, level, report)
    checkFlights(map, region, report)
    checkShell(map, region, report)
    checkLight(map, region, levels, report)
    checkExit(map, region, levels, report)
  }
  for (const link of map.world.links) {
    const [a, b] = [map.entities.get(link.from), map.entities.get(link.to)]
    const outdoor = (e) => map.regions.get(e.region).kind === 'outdoor'
    if (outdoor(a) !== outdoor(b)) checkFront(map, link, ...(outdoor(a) ? [a, b] : [b, a]), report)
  }
}
