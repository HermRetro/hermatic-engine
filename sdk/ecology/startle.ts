import type { footing } from '../simulation/routes.ts'
import { HZ, type Player } from '../simulation/types.ts'
import { heightAt } from '../world/spatial.ts'
import { natures } from '../world/species.ts'
import type { CompiledWorld, PlacedEntity } from '../world/types.ts'
import type { Cat, Cattery, Outing } from './cats.ts'
import { airborne, flight, type Bird, type Flight, type Landing } from './flocks.ts'
import { standing, type Pose, type Walker } from './life.ts'
import type { Disturbance } from './types.ts'

/** An animal as the player finds it. One of `walker`, `bird` and `cat` says how it gets about. */
export interface Creature {
  id: string
  plan(clock: number): Pose | null
  friendly(): boolean
  /** Whether it is ever between two columns of a region, when nobody disturbs it. */
  roams(region: string, from: number, to: number): boolean
  walker?: () => Walker | undefined
  bird?: {
    of: Bird
    landings: () => Landing[]
    settle: (landing: Landing) => Pose
    /** The landing its plan has it at, or on its way to. */
    bound: (clock: number) => Landing
  }
  cat?: Cat
}

type Mode = 'flee' | 'away' | 'back' | 'wait' | 'approach'

/** An animal that has left its plan for a while. */
interface Live {
  creature: Creature
  pose: Pose
  mode: Mode
  since: number
  /** Where it runs to, and whether it is out of sight there. */
  goal?: { x: number; hides?: boolean; splashes?: boolean }
  flight?: { way: Flight; start: number }
  way?: Outing
}

/** What the animals notice in one tick. */
export interface Moment {
  tick: number
  clock: number
  player: Readonly<Player>
  /** Everyone else on their feet near the player. */
  people: () => PlacedEntity[]
  disturb: (event: Disturbance) => void
}

/** At most this many animals are away from their plan. */
export const crowd = 12
/** Animals further from the player than this are out of sight, even where the view stops at the edge of a region. */
const sight = 480
/** Nobody comes nearer to a person than this. */
const berth = 16
/** A fled animal runs this far when it has no cover. */
const refuge = 280
const absence = 8 * HZ
const patience = 1.5 * HZ
/** People and animals are looked at this often. */
const glance = 6
/** The share of its nerve that an animal which is not shy keeps. */
const bold = 0.35
/** Height counts for this much, so a small bird on a treetop minds someone running by below. */
const overhead = 0.5
/** Shy birds this close to one that takes off go with it. */
const flock = 48

/** Lets the player disturb the animals nearby. Everything here is forgotten with the region. */
export function menagerie(
  map: CompiledWorld,
  creatures: Creature[],
  { ground, water }: Record<'ground' | 'water', ReturnType<typeof footing>>,
  cats: Cattery,
  /** Looks again at whatever birds sit on. Returns whether any of it has changed. */
  renew: () => boolean,
) {
  const astray = new Map<string, Live>()
  let region = ''
  let still = 0
  let around: { x: number; y: number }[] = []

  const natureOf = ({ walker, bird, cat }: Creature) => (cat ?? bird?.of ?? walker?.())!.kin

  const apart = (player: Readonly<Player>, { x, y, on }: Pose) =>
    Math.hypot(player.x - x, (player.y - y) * (on ? overhead : 1))

  /** Whether someone stands between an animal and a place, or just past it. */
  function barred({ x, y }: Pose, to: number) {
    const dir = Math.sign(to - x)
    return around.some((person) => {
      const ahead = (person.x - x) * dir
      return Math.abs(person.y - y) < 30 && ahead > 0 && ahead < Math.abs(to - x) + berth
    })
  }

  // A bird of its kind has just taken off beside it.
  const alarmed = (creature: Creature, pose: Pose, tick: number) =>
    [...astray.values()].some(
      (live) =>
        live.mode === 'flee' &&
        live.flight &&
        tick - live.since <= glance &&
        natureOf(live.creature).body === natureOf(creature).body &&
        Math.hypot(live.pose.x - pose.x, live.pose.y - pose.y) < flock,
    )

  function startled(creature: Creature, pose: Pose, { player, tick }: Moment) {
    if (creature.friendly() || pose.hidden || pose.activity === 'fly' || pose.region !== player.region)
      return false
    // Up on a bed or a sill a cat feels safe.
    if (creature.cat && (pose.on || pose.leap || pose.climbing)) return false
    const { body, temperament } = natureOf(creature)
    const shy = temperament === 'shy'
    if (creature.bird && shy && !astray.has(creature.id) && alarmed(creature, pose, tick)) return true
    const nerve = natures[body].nerve * (shy ? 1 : bold)
    return Math.abs(player.vx) > 60 && apart(player, pose) < nerve
  }

  function flee(creature: Creature, pose: Pose, moment: Moment): Live | null {
    const { player, tick, disturb } = moment
    const dir = pose.x >= player.x ? 1 : -1
    // A swimmer makes off through the water.
    const activity = pose.activity === 'swim' && !creature.bird ? 'swim' : 'flee'
    const live: Live = { creature, pose: { ...pose, dir, activity }, mode: 'flee', since: tick }
    delete live.pose.resting
    if (creature.bird) {
      const { landings, of } = creature.bird
      const [to] = landings()
        .filter(
          (landing) =>
            landing.region === pose.region &&
            Math.hypot(landing.x - player.x, landing.y - player.y) > 90 &&
            Math.hypot(landing.x - pose.x, landing.y - pose.y) > 40 &&
            free(landing, creature),
        )
        .map((landing) => ({ landing, cost: costOf(landing, pose, dir) }))
        .sort((a, b) => a.cost - b.cost)
      if (!to) return null
      live.flight = {
        way: flight(map, { ...pose }, to.landing, natures[of.kin.body].haste),
        start: tick,
      }
    } else {
      const walker = creature.walker?.()
      const swims = walker?.pond !== undefined
      const [left, right] = (swims ? water : ground).stretch(pose.surface, pose.x) ?? [pose.x, pose.x]
      const { den, pond } = walker ?? {}
      const cover =
        den !== undefined && den >= left && den <= right
          ? { x: den, hides: true }
          : pond && { x: pond.x, hides: true, splashes: true }
      if (cover && !barred(pose, cover.x)) live.goal = cover
      else {
        const x = Math.min(right, Math.max(left, pose.x + dir * refuge))
        const someone = around
          .filter((person) => Math.abs(person.y - pose.y) < 30 && (person.x - pose.x) * dir > 0)
          .map((person) => person.x - dir * berth)
        const stop = dir > 0 ? Math.min(x, ...someone) : Math.max(x, ...someone)
        const cornered = (stop - pose.x) * dir <= 0
        // An animal that has already bolted and can go no further stands and waits.
        if (cornered && astray.has(creature.id)) return null
        live.goal = { x: cornered ? pose.x : stop }
      }
    }
    disturb({ kind: 'flush', id: creature.id, x: pose.x, y: pose.y, tick, dir })
    return live
  }

  const costOf = ({ x, y }: Landing, pose: Pose, dir: number) =>
    Math.hypot(x - pose.x, y - pose.y) + ((x - pose.x) * dir < 0 ? 400 : 0)

  // A landing nobody else has fled to.
  const free = (landing: Landing, creature: Creature) =>
    [...astray.values()].every(
      ({ creature: other, flight }) =>
        other === creature || !flight || Math.abs(flight.way.to.x - landing.x) >= 10,
    )

  const meets = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(a.x - b.x, a.y - b.y) < 4

  /** Move along the ground, or swim. Returns whether it has arrived. */
  function walk({ creature, pose }: Live, to: number, speed: number, activity: Pose['activity']) {
    const dx = to - pose.x
    const stride = speed / HZ
    if (dx) pose.dir = dx > 0 ? 1 : -1
    pose.x = Math.abs(dx) <= stride ? to : pose.x + pose.dir * stride
    const { y, wet } = standing(map.surfaces.get(pose.surface)!, pose.x, creature.walker?.()?.pond)
    pose.y = y
    pose.activity = wet ? 'swim' : activity
    return pose.x === to
  }

  /** One tick of an animal away from its plan. Returns whether it is back on it. */
  function carryOn(live: Live, moment: Moment): boolean {
    const { creature, pose } = live
    const { tick, clock, player, disturb } = moment
    const { body } = natureOf(creature)
    const { walk: stroll, haste } = natures[body]
    const change = (mode: Mode) => {
      live.mode = mode
      live.since = tick
    }
    if (live.mode !== 'flee' && startled(creature, pose, moment)) {
      const next = flee(creature, pose, moment)
      if (next) Object.assign(live, { goal: undefined, way: undefined, flight: undefined }, next)
    }
    if (live.flight) {
      const { way, start } = live.flight
      const t = (tick - start) / way.ticks
      if (t < 1) {
        delete pose.on
        delete pose.hidden
        Object.assign(pose, airborne(way, t))
        return false
      }
      live.flight = undefined
      if (way.to.kind === 'water') disturb({ kind: 'ripple', x: way.to.x, y: way.to.y, tick })
      const next = creature.plan(clock)
      // Its plan may have taken it elsewhere in the meantime.
      if (live.mode === 'back' && next && meets(next, way.to)) return true
      live.pose = creature.bird!.settle(way.to)
      change(live.mode === 'back' ? 'wait' : 'away')
      return false
    }
    const plan = creature.plan(clock)
    if (!plan) return true
    const unseen = ({ region, x }: Pose) => region !== player.region || Math.abs(x - player.x) > sight
    if (live.mode === 'flee') {
      const { x, hides, splashes } = live.goal!
      if (!walk(live, x, haste, 'flee')) return false
      if (splashes) disturb({ kind: 'ripple', x, y: creature.walker!()!.pond!.top, tick })
      pose.activity = 'alert'
      if (hides) pose.hidden = true
      change('away')
      return false
    }
    if (live.mode === 'approach') {
      if (!still) change('wait')
      else {
        const side = pose.x < player.x ? -1 : 1
        const x = player.x + side * berth
        const near = (pose.x - x) * side <= 0 || walk(live, x, stroll, 'approach')
        pose.dir = side < 0 ? 1 : -1
        if (near) pose.activity = 'sit'
        return false
      }
    }
    if (unseen(pose) && unseen(plan)) return true
    if (live.mode === 'away' || live.mode === 'wait') {
      const worry = natures[body].nerve + 30
      const watched = apart(player, plan) < worry && !still
      if (live.mode === 'away' && (tick - live.since < absence || watched)) return false
      if (creature.bird) {
        // It goes back once the plan has it down somewhere.
        if (plan.activity === 'fly' || plan.region !== pose.region) return false
        if (meets(plan, pose)) return true
        live.flight = { way: flight(map, { ...pose }, creature.bird.bound(clock), haste), start: tick }
        change('back')
        return false
      }
      const heading = creature.cat ? pose.x + pose.dir * berth : wayBack(pose, plan, player)
      if (barred(pose, heading)) {
        if (!pose.hidden) pose.activity = 'idle'
        return false
      }
      delete pose.hidden
      change('back')
    }
    return creature.cat ? homeward(live, moment) : returned(live, plan, stroll, player)
  }

  const joined = (pose: Pose, plan: Pose) => plan.surface === pose.surface && plan.region === pose.region

  // Where an animal on foot goes to take up its plan. When a season has moved that to ground it cannot
  // walk to, it heads away from the player, and is there once nobody can see it.
  function wayBack(pose: Pose, plan: Pose, player: Readonly<Player>) {
    if (joined(pose, plan)) return plan.x
    const [left, right] = ground.stretch(pose.surface, pose.x) ?? [pose.x, pose.x]
    return pose.x < player.x ? left : right
  }

  function returned(live: Live, plan: Pose, stroll: number, player: Readonly<Player>) {
    const { pose } = live
    const to = wayBack(pose, plan, player)
    const step = pose.x + Math.sign(to - pose.x) * 4
    if (barred(pose, Math.abs(to - pose.x) < 4 ? to : step)) {
      live.mode = 'wait'
      pose.activity = 'idle'
      return false
    }
    if (!walk(live, to, stroll * 1.7, 'walk')) return false
    if (joined(pose, plan)) return true
    pose.activity = 'idle'
    return false
  }

  // A cat finds its way over stairs and through doors.
  function homeward(live: Live, { clock }: Moment) {
    const { cat } = live.creature
    const { surface, x, dir } = live.pose
    live.way ??= cats.rejoin(cat!, { surface, x, dir, up: 0 }, clock)
    const next = cats.show(cat!, live.way, clock)
    if (next.activity === 'walk' && !next.leap && !next.climbing && !next.hidden) {
      if (barred(next, next.x + next.dir * 4)) {
        live.way = undefined
        live.mode = 'wait'
        live.pose = { ...next, activity: 'idle' }
        return false
      }
    }
    live.pose = next
    if (clock < live.way.arrive) return false
    if (cats.meant(cat!, live.way, clock)) return true
    live.way = undefined
    return false
  }

  // A bird whose perch goes, or that is offered a better one, flies there from where it was.
  function displaced(creature: Creature, was: Pose, { tick, clock }: Moment) {
    const now = creature.plan(clock)
    if (!now || now.region !== was.region || meets(now, was) || (now.hidden && was.hidden)) return
    const way = flight(map, was, creature.bird!.bound(clock), natures[natureOf(creature).body].haste)
    astray.set(creature.id, {
      creature,
      pose: { ...was },
      mode: 'back',
      since: tick,
      flight: { way, start: tick },
    })
  }

  // Whoever is still on their plan may take fright, come closer or find someone in the way.
  function notice(creature: Creature, moment: Moment): Live | null {
    const pose = creature.plan(moment.clock)
    const { player, tick } = moment
    if (!pose || pose.region !== player.region || Math.abs(pose.x - player.x) > sight) return null
    if (startled(creature, pose, moment)) return flee(creature, pose, moment)
    if (creature.bird || pose.hidden || pose.on || pose.leap || pose.climbing || pose.resting)
      return null
    const live = (mode: Mode): Live => ({ creature, pose: { ...pose }, mode, since: tick })
    if (pose.activity === 'walk' && barred(pose, pose.x + pose.dir * 4)) return live('wait')
    const distance = Math.abs(pose.x - player.x)
    if (
      natureOf(creature).temperament === 'curious' &&
      still >= patience &&
      player.ground === pose.surface &&
      distance > berth + 8 &&
      distance < 130 &&
      ground.clear(pose.surface, pose.x, player.x) &&
      !around.slice(1).some((person) => (person.x - pose.x) * (person.x - player.x) < 0)
    )
      return live('approach')
    return null
  }

  return {
    /** Where an animal is, if it is away from its plan. */
    find: (id: string) => astray.get(id)?.pose,
    ids: () => astray.keys(),
    calm() {
      astray.clear()
      still = 0
    },
    step(moment: Moment) {
      if (!creatures.length) return
      const { player, tick } = moment
      if (player.region !== region) {
        astray.clear()
        region = player.region
        around = []
      }
      still = player.ground && !player.vx ? still + 1 : 0
      const looking = tick % glance === 0
      if (looking) around = [player, ...moment.people().filter(({ seat, climb }) => !seat && !climb)]
      for (const [id, live] of astray) if (carryOn(live, moment)) astray.delete(id)
      if (!looking) return
      const near = creatures.filter(
        ({ id, roams }) => !astray.has(id) && roams(region, player.x - sight, player.x + sight),
      )
      const birds = near.flatMap((creature) => {
        const pose = creature.bird && creature.plan(moment.clock)
        return pose ? [{ creature, pose }] : []
      })
      if (renew()) for (const { creature, pose } of birds) displaced(creature, pose, moment)
      for (const creature of near) {
        if (astray.size >= crowd) return
        if (astray.has(creature.id)) continue
        const live = notice(creature, moment)
        if (live) astray.set(creature.id, live)
      }
    },
  }
}
