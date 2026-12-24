import { Gallery } from '../../../lib/art/kinds.js'
import { palettes } from '../../../lib/art/palette.js'
import { isEarth } from '../../../lib/art/plans.js'
import { Setting } from '../../../lib/art/setting.js'
import { bearings, footprint, groundFor, inspectSupport } from '../../../lib/art/support.js'
import { heightAt } from '../../../lib/world/index.js'
import { depthOf, indoors, spans, statesOf } from '../../../lib/world/traits.js'

// A post or chain is drawn at any length. Past this one it no longer looks like it bears weight.
export const reach = 160
// A foundation or a cut bank covers this much slope. Beyond it a base hangs or sinks.
const footing = 16
// How far along its surface to look for a better place.
const search = 320

const where = (e) => `"${e.id}" in "${e.region}"`
const px = (n) => Math.ceil(Math.abs(n)) + ' px'
const endsOf = ({ points }) => [points[0], points.at(-1)]

function touches(surface, [x, y]) {
  const [from, to] = endsOf(surface)
  return x >= from[0] && x <= to[0] && Math.abs(heightAt(surface, x) - y) <= 1
}

// Solid earth, a block or the bottom of the view that a post could stand on.
function under(map, region, { left, right }, y, from) {
  const { bottom } = map.regions.get(region).bounds
  const below = { left, right, top: from, bottom }
  let gap = Math.max(0, bottom - y((left + right) / 2))
  let on = null
  const consider = (id, depth) => {
    if (depth >= 0 && depth < gap) [gap, on] = [depth, id]
  }
  for (const s of map.surfacesIn(region, below)) {
    if (spans(s)) continue
    const start = Math.max(left, s.points[0][0]),
      end = Math.min(right, s.points.at(-1)[0])
    for (const x of [start, (start + end) / 2, end]) consider(s.id, heightAt(s, x) - y(x))
  }
  for (const { id, kind, bounds } of map.volumesIn(region, below)) {
    const x = Math.max(left, Math.min(right, (bounds.left + bounds.right) / 2))
    consider(id, (kind === 'solid' ? bounds.top : bounds.bottom) - y(x))
  }
  return { gap, on }
}

// A block bears a deck that lies on its top or runs into its side.
function bears(deck, block) {
  const [[left], [right]] = endsOf(deck)
  const x = Math.max(left, block.left)
  if (x > Math.min(right, block.right)) return false
  const y = heightAt(deck, x)
  return y >= block.top - 1 && y <= block.bottom
}

/** Whether a deck or ledge meets land, a block or the side of its region, itself or through
 * the decks it joins, or has something below it within reach of a post. */
export function heldUp(map, deck) {
  const { bounds } = map.regions.get(deck.region)
  const queue = [deck]
  const seen = new Set(queue)
  for (const current of queue) {
    const ends = endsOf(current)
    const [[left], [right]] = ends
    if (left <= bounds.left || right >= bounds.right) return true
    const heights = current.points.map(([, y]) => y)
    const box = { left, right, top: Math.min(...heights) - 1, bottom: Math.max(...heights) + 1 }
    for (const { kind, bounds: block } of map.volumesIn(deck.region, { ...bounds, left, right }))
      if (kind === 'solid' && bears(current, block)) return true
    if (under(map, deck.region, { left, right }, (x) => heightAt(current, x), box.top).gap <= reach)
      return true
    for (const other of map.surfacesIn(deck.region, box)) {
      if (seen.has(other)) continue
      const joined =
        ends.some((point) => touches(other, point)) ||
        endsOf(other).some((point) => touches(current, point))
      if (!joined) continue
      if (!spans(other)) return true
      seen.add(other)
      queue.push(other)
    }
  }
  return false
}

function nearestBank(map, deck) {
  let best
  for (const other of map.surfaces.values()) {
    if (other.region !== deck.region || spans(other)) continue
    for (const [side, [x, y]] of [
      ['left', deck.points[0]],
      ['right', deck.points.at(-1)],
    ]) {
      const [from, to] = endsOf(other)
      const at = Math.max(from[0], Math.min(to[0], x))
      const point = [Math.round(at), Math.round(heightAt(other, at))]
      const distance = Math.hypot(point[0] - x, point[1] - y)
      if (!best || distance < best.distance) best = { side, point, distance, id: other.id }
    }
  }
  return best
}

function checkDecks(map, report) {
  for (const deck of map.surfaces.values()) {
    if (!spans(deck) || heldUp(map, deck)) continue
    const [[left], [right]] = endsOf(deck)
    const top = Math.min(...deck.points.map(([, y]) => y))
    const { gap, on } = under(map, deck.region, { left, right }, (x) => heightAt(deck, x), top)
    const bank = nearestBank(map, deck)
    const lower = Math.ceil(gap - reach)
    const fix =
      bank && bank.distance <= lower
        ? `Run its ${bank.side} end to ${bank.point.join(', ')} to meet "${bank.id}"`
        : `Lower it ${px(lower)} so its posts can reach ${on ? `"${on}"` : 'the bottom of the region'}`
    report('floating-deck', {
      id: deck.id,
      surface: deck.id,
      region: deck.region,
      message: `The ${deck.style} "${deck.id}" in "${deck.region}" joins no bank and has nothing within ${reach} px below it for a post to stand on. ${fix}.`,
    })
  }
}

// Earth that runs up to, over or under a block, or a sound neighbor, holds it in place.
function blockHeld(map, block) {
  const region = map.regions.get(block.region)
  const queue = [block]
  const seen = new Set(queue)
  for (const { bounds: b } of queue) {
    const { left, right, top, bottom } = region.bounds
    if (b.left <= left || b.right >= right || b.top <= top || b.bottom >= bottom) return true
    // An interior always has a roof, and a chain can hang from it.
    if (region.kind === 'interior' && b.top - top <= reach) return true
    if (under(map, block.region, b, () => b.bottom, b.bottom - 1).gap <= reach) return true
    const around = { left: b.left - 1, right: b.right + 1, top: b.top - 1, bottom: b.bottom + 1 }
    for (const s of map.surfacesIn(block.region, { ...around, top: b.top - reach })) {
      const start = Math.max(around.left, s.points[0][0]),
        end = Math.min(around.right, s.points.at(-1)[0])
      const beside = [start, end].some(
        (x) => heightAt(s, x) > b.top + 1 && heightAt(s, x) <= around.bottom,
      )
      const joins = endsOf(s).some(
        ([x, y]) => (Math.abs(x - b.left) <= 1 || Math.abs(x - b.right) <= 1) && y >= around.top,
      )
      if (spans(s) ? heightAt(s, start) < b.top - 1 && heldUp(map, s) : beside || joins) return true
    }
    for (const other of map.volumesIn(block.region, { ...around, top: b.top - reach })) {
      if (other.kind !== 'solid' || seen.has(other)) continue
      seen.add(other)
      queue.push(other)
    }
  }
  return false
}

function checkBlocks(map, report) {
  for (const block of map.volumes.values()) {
    if (block.kind !== 'solid' || blockHeld(map, block)) continue
    const { bounds } = block
    const { gap, on } = under(map, block.region, bounds, () => bounds.bottom, bounds.bottom)
    report('floating-solid', {
      id: block.id,
      region: block.region,
      message: `The block "${block.id}" in "${block.region}" has nothing under it, over it or beside it that could hold it. Lower it ${px(gap - reach)} so a pillar can reach ${on ? `"${on}"` : 'the bottom of the region'}, or widen it until it meets a wall or a bank.`,
    })
  }
}

// Earth above an object's feet, or a block across them, hides or swallows it.
function buriedIn(map, e) {
  const box = { left: e.x, right: e.x, top: map.regions.get(e.region).bounds.top, bottom: e.y - 8 }
  for (const s of map.surfacesIn(e.region, box))
    if (s.id !== e.surface && isEarth(map, s)) return { id: s.id, depth: e.y - heightAt(s, e.x) }
  const base = footprint(e.kind, indoors(map.regions.get(e.region)), e.state?.variant) ?? [0, 0]
  const feet = { left: e.x + base[0] + 2, right: e.x + base[1] - 2, top: e.y - 6, bottom: e.y - 6 }
  if (feet.left > feet.right) feet.left = feet.right = e.x
  for (const { id, kind, bounds } of map.volumesIn(e.region, feet))
    if (kind === 'solid') return { id, depth: e.y - bounds.top }
}

const sound = (map, e) => {
  const support = inspectSupport(map, e)
  return (
    !(support && (support.unsupported || support.cut > footing || support.fill > footing)) &&
    !buriedIn(map, e)
  )
}

// The shortest walk along its own surface to a place where the object stands well.
function nearestPlace(map, e) {
  const surface = map.surfaces.get(e.surface)
  const [[left], [right]] = endsOf(surface)
  for (let step = 1; step <= search; step++)
    for (const x of [Math.round(e.x) - step, Math.round(e.x) + step])
      if (x >= left && x <= right && sound(map, { ...e, x, y: heightAt(surface, x) })) return x
}

function moveTo(map, e, otherwise) {
  const x = nearestPlace(map, e)
  return x === undefined ? otherwise : `Move it ${px(x - e.x)} ${x < e.x ? 'left' : 'right'} to x ${x}.`
}

// Only describe the built-in art. An outdoor door includes a house, and a
// missing corner of that house need not imply a gap under its doorway.
function missingContacts(map, entity) {
  if (entity.data?.hermatic?.sprite) return []
  const ground = groundFor(map, entity)
  const x = Math.round(entity.x)
  const contacts = []
  function check(part, [start, end]) {
    const columns = []
    for (let at = x + start; at <= x + end; at++) if (ground(at) === undefined) columns.push(at)
    if (columns.length) contacts.push({ part, columns })
  }
  if (entity.kind === 'bridge') {
    const [left, right] = bearings(entity, false)
    check('left-post', left)
    check('right-post', right)
  } else if (['house', 'door', 'beacon', 'tower'].includes(entity.kind)) {
    check('doorway', footprint('door', true))
  }
  return contacts
}

function checkFooting(map, e, report) {
  const support = inspectSupport(map, e)
  if (!support) return
  const at = { id: e.id, surface: e.surface, region: e.region }
  if (support.unsupported) {
    const contacts = missingContacts(map, e)
    report('floating-object', {
      ...at,
      ...support,
      ...(contacts.length && { contacts }),
      message: `${where(e)} hangs ${px(support.unsupported)} past the end of "${e.surface}". ${moveTo(map, e, `Extend "${e.surface}" under it.`)}`,
    })
  } else if (support.cut > footing || support.fill > footing)
    report('steep-footing', {
      ...at,
      ...support,
      message: `${where(e)} stands on a slope that ${
        support.fill >= support.cut
          ? `drops ${px(support.fill)} below its base, so part of it hangs`
          : `rises ${px(support.cut)} above its base, so part of it sinks`
      }. ${moveTo(map, e, `Level "${e.surface}" under it.`)}`,
    })
  // A collectible may fly, as a firefly does.
  if (support.padding && e.kind !== 'pickup')
    report('sprite-padding', {
      ...at,
      padding: support.padding,
      message: `The bottom ${px(support.padding)} of the sprite of ${where(e)} are transparent, so it hovers. Trim those rows, or keep them only for something in flight.`,
    })
}

// Every way an entity shows as the story goes on. The first state that applies wins,
// so nothing after one without a condition is ever seen.
function looksOf(e) {
  const states = statesOf(e) ?? []
  const always = states.findIndex(({ when }) => !Object.keys(when).length)
  const seen = always < 0 ? states : states.slice(0, always + 1)
  const looks = seen.map(({ set }) => ({ ...e, state: set }))
  return (always < 0 ? [e, ...looks] : looks).filter(({ state }) => !state?.hidden)
}

// What the renderer would draw to hold a mount: a post of its own means that
// nothing in the world does.
const loose = {
  wall: ['fixed', 'with no wall behind it', 'Name the building in "on", or move it against a wall'],
  hang: [
    'hung',
    'with no beam, branch or roof above it',
    'Name what holds it in "on", or move it under a beam',
  ],
  stand: ['lifted', 'with nothing under it', 'Set lift to 0, or name what it stands on in "on"'],
}

function checkMount(map, setting, e, { as, lift, on }, report) {
  const holder = map.entities.get(on)
  const looks = holder ? looksOf(holder) : [undefined]
  const present = (look) => (id) => (id === on ? look : map.entities.get(id))
  const held = (at) => looks.every((look) => !setting.place(at, present(look))?.mount?.posts.length)
  if (held(e)) return
  const surface = map.surfaces.get(e.surface)
  const [how, why, fix] = loose[as]
  let move
  // Its holder is known, so walk toward it, or bring the art down to where the holder is solid.
  for (let step = 1; holder && step <= search && !move; step++) {
    const x = Math.round(e.x) + step * Math.sign(holder.x - e.x)
    if (held({ ...e, x, y: heightAt(surface, x) }))
      move = `Move it ${px(step)} ${x < e.x ? 'left' : 'right'} to x ${x}`
    else if (step <= lift) {
      const mount = { as, lift: lift - step, on }
      if (held({ ...e, data: { hermatic: { ...e.data.hermatic, mount } } }))
        move = `Set lift to ${lift - step}`
    }
  }
  report('floating-object', {
    id: e.id,
    surface: e.surface,
    region: e.region,
    lift,
    message: `${where(e)} is ${how} ${lift} px up ${on ? `where "${on}" does not reach it` : why}, so it is drawn on a post of its own. ${move ?? fix}.`,
  })
}

/** Art given to a kind bears weight where an entity's own sprite would. */
export function asDrawn(gallery, e) {
  const sprite = !e.data?.hermatic?.sprite && gallery.picture(e)
  return sprite ? { ...e, data: { hermatic: { sprite } } } : e
}

function checkLook(map, gallery, setting, entity, report) {
  const mount = entity.data?.hermatic?.mount
  if (mount && (mount.as !== 'stand' || mount.on || mount.lift))
    return checkMount(map, setting, entity, mount, report)
  if (setting.place(entity)?.afloat) return
  const e = asDrawn(gallery, entity)
  checkFooting(map, e, report)
  if (e.kind === 'spawn' || e.kind === 'habitat') return
  const buried = buriedIn(map, e)
  if (buried)
    report('buried-object', {
      id: e.id,
      surface: e.surface,
      region: e.region,
      message: `${where(e)} is ${px(buried.depth)} deep inside "${buried.id}". ${moveTo(map, e, `Move it to another surface, or make "${buried.id}" a deck.`)}`,
    })
}

/** Heuristics for anything the player would see floating, sunk or hung from nothing. */
export function checkSupports(map, report) {
  checkDecks(map, report)
  checkBlocks(map, report)
  const gallery = new Gallery(map.world)
  const framesOf = (e) => (e.data?.hermatic?.sprite ?? gallery.picture(e))?.frames
  const setting = new Setting(map, palettes.coast, map.world.seed, framesOf)
  for (const entity of map.entities.values()) {
    // Distant scenery rests on a painted ridge.
    if (depthOf(entity) < 1) continue
    const found = new Set()
    // Two looks with the same fault need one fix.
    const once = (code, finding) => {
      if (!found.has(code)) report(code, finding)
      found.add(code)
    }
    for (const look of looksOf(entity)) checkLook(map, gallery, setting, look, once)
  }
}
