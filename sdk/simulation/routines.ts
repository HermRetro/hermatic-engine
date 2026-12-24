import { shareFlight } from '../world/flights.ts'
import { heightAt } from '../world/spatial.ts'
import type { CompiledWorld, PlacedEntity, Seat } from '../world/types.ts'
import type { Appointment, Job, StoryContext, StoryDefinition } from '../story/types.ts'
import { mix } from './environment.ts'
import { keyOf, lengthOf, pointAt, wayfinder, type Place } from './routes.ts'
import { seat, standFor, type Cast, type Stand } from './stands.ts'
import { HZ, type Player, type Station } from './types.ts'
import {
  errand,
  lastOf,
  setOff,
  targetsOf,
  ticksFor,
  type Deed,
  type Position,
  type Walk,
} from './walks.ts'

/** People look at the sky, the clock and their plans four times an hour. */
const looks = 96
/** How near the player must come to be greeted, and for how long someone in a hurry will stop. */
const near = 40
const manners = 4 * HZ
/** Ground this far above or below the player's own belongs to another floor. */
const floor = 16
/** Two people this close can talk to each other. */
const company = 48
/** A bark comes this often and stays up for half of it. */
const chatter = 6 * HZ

/** Where someone was when their day changed under them. They walk on from here. */
export interface Stray extends Place {
  dir: 1 | -1
  clock: number
  /** They had set off early for the appointment that starts at this clock. */
  toward?: number
  /** What their jobs had done by then. */
  deeds?: Deed[]
}

/** The sky and the season at a clock. */
export type Forecast = (clock: number) => Required<Pick<StoryContext, 'hour' | 'weather'>> & StoryContext

export interface RoutineOptions {
  /** Ticks in a day. */
  period: number
  seed: number
  forecast: Forecast
  appoint: (character: string, context: StoryContext) => Appointment | null
  /** What the story's progress makes of the schedules. While it stays the same, so does every plan. */
  outlook: () => string
}

interface Mark {
  clock: number
  context: StoryContext
}

/** What someone means to do from a clock on, until the next one starts. */
export interface Stint {
  start: number
  stand: Stand
  location?: string
  activity?: string
  job?: Job
}

interface Outing extends Walk {
  stint: Stint
}

/** Everything one person does from a place and clock through the end of a day. */
interface Log {
  day: number
  outings: Outing[]
  deeds: Deed[]
}

interface Person extends Cast {
  entity: PlacedEntity
  /** Whether they have jobs, and whether every day of theirs is alike until the story changes. */
  works: boolean
  steady: boolean
  days: Map<number, Stint[]>
  /** The day they came to where a day opens, for the last one asked about. */
  settled?: { day: number; since: number }
  usual?: Log
  strayed?: Log
}

export interface Whereabouts extends Position {
  activity?: string
  location?: string
  /** The furniture they have settled at. */
  seat?: Seat
}

/** What a day can bring that the one before it did not. */
const sky = ['weather', 'season', 'snow', 'night'] as const

/** The days from one through another. */
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

const placed = ({ surface, x, climb }: Place): Place => ({ surface, x, ...(climb && { climb }) })

const same = (a: Job['set'], b?: Job['set']) =>
  a.lit === b?.lit && a.hidden === b?.hidden && a.variant === b?.variant

const sameDeeds = (a: Map<string, Deed>, b: Map<string, Deed>) =>
  a.size === b.size && [...a].every(([id, { set }]) => same(set, b.get(id)?.set))

/**
 * Where each person bound to a story character is. Everything follows from the clock, the
 * story and the seed. Only someone kept from their plan is remembered, until they catch up.
 */
export function createRoutines(
  map: CompiledWorld,
  definition: StoryDefinition,
  { period, seed, forecast, appoint, outlook }: RoutineOptions,
) {
  const ways = wayfinder(map)
  const people = new Map<string, Person>()
  for (const cast of seat(map, definition, ways)) {
    const { schedule = [] } = cast.character
    people.set(cast.actor, {
      ...cast,
      entity: map.entities.get(cast.actor)!,
      works: schedule.some(({ affects }) => affects),
      steady: schedule.every(({ when = {} }) => sky.every((key) => when[key] === undefined)),
      days: new Map(),
    })
  }
  const actorOf = new Map([...people.values()].map(({ character, actor }) => [character.id, actor]))
  const strays = new Map<string, Stray>()

  const edges = new Set(Array.from({ length: looks }, (_, i) => (i / looks) * 24))
  for (const { character } of people.values())
    for (const { when } of character.schedule ?? [])
      for (const hour of when?.hours ?? []) if (hour < 24) edges.add(hour)
  const hours = [...edges].sort((a, b) => a - b)

  const almanac = new Map<number, Mark[]>()
  /** When people look up during a day, and what they see. */
  function marks(day: number): Mark[] {
    const known = almanac.get(day)
    if (known) return known
    let found: Mark[]
    // The day before the first is another like it, so evening work is done by the first morning.
    if (day < 0) found = marks(day + 1).map((mark) => ({ ...mark, clock: mark.clock - period }))
    else {
      found = []
      for (const hour of hours) {
        let clock = day * period + Math.ceil((hour / 24) * period)
        let context = forecast(clock)
        // Rounding can leave the first tick a hair before the hour.
        if (context.hour < hour) context = forecast(++clock)
        if (clock < (day + 1) * period && clock > (found.at(-1)?.clock ?? -1))
          found.push({ clock, context })
      }
    }
    almanac.set(day, found)
    if (almanac.size > 8) almanac.delete(almanac.keys().next().value!)
    return found
  }

  const regionOf = ({ surface }: Place) => map.surfaces.get(surface)!.region
  const dayOf = (clock: number) => Math.floor(clock / period)

  function weather(clock: number) {
    const day = dayOf(clock)
    const today = marks(day)
    const next = today.findIndex((mark) => mark.clock > clock)
    const { context } = today.at(next === -1 ? -1 : Math.max(0, next - 1))!
    return {
      wet: context.weather === 'rain',
      until: next === -1 ? (day + 1) * period : today[next].clock,
    }
  }

  function stintAt(person: Person, { clock, context }: Mark): Stint {
    const { own, stands, character } = person
    const plan = appoint(character.id, context)
    const spot = plan && stands.get(plan.location)
    if (!plan || !spot) return { start: clock, stand: own }
    const { location, affects } = plan
    let { activity } = plan
    // Nobody lies down in the street, so only a home indoors is slept in.
    if (
      activity === undefined &&
      location === character.home &&
      context.night &&
      map.regions.get(map.surfaces.get(spot.surface)!.region)!.kind === 'interior'
    )
      activity = 'sleep'
    const stand = standFor(person, location, activity)!
    return { start: clock, stand, location, activity, job: affects }
  }

  const alike = (a: Stint | undefined, b: Stint) =>
    a?.stand === b.stand && a.activity === b.activity && a.job === b.job

  function planOf(person: Person, day: number) {
    let plan = person.days.get(day)
    if (!plan) {
      plan = []
      for (const mark of marks(day)) {
        const stint = stintAt(person, mark)
        if (!alike(plan.at(-1), stint)) plan.push(stint)
      }
      person.days.set(day, plan)
      if (person.days.size > 8) person.days.delete(person.days.keys().next().value!)
    }
    return plan
  }

  function stints(person: Person, days: Iterable<number>) {
    const plan: Stint[] = []
    for (const day of days)
      for (const stint of planOf(person, day)) if (!alike(plan.at(-1), stint)) plan.push(stint)
    return plan
  }

  // Someone who stays in one place all day came there on an earlier one, and the work done on the
  // way there still holds.
  function sinceOf(person: Person, day: number) {
    if (!person.works) return day
    let since = day
    while (since > 0) {
      if (person.settled?.day === since) {
        since = person.settled.since
        break
      }
      const [first, next] = planOf(person, since)
      if (next || !alike(planOf(person, since - 1).at(-1), first)) break
      since = person.steady ? 0 : since - 1
    }
    person.settled = { day, since }
    return since
  }

  // Follow the plan from a place and clock. The two days after are read too, since a long
  // walk to a short appointment starts before its hour.
  function follow(person: Person, day: number, stray?: Stray): Log {
    const origin = stray?.clock ?? sinceOf(person, day - 1) * period
    // Nothing changes on the days between the first of a long stay and the last.
    const first = dayOf(origin)
    const next = stray ? first + 1 : Math.max(first + 1, day - 1)
    const plan = stints(person, [first, ...range(next, day + 2)])
    // The story may have dropped the appointment they had set off early for.
    const toward = plan.find(({ start }) => start === stray?.toward)?.start ?? -Infinity
    const outings: Outing[] = []
    const deeds: Deed[] = [...(stray?.deeds ?? [])]
    for (const [i, stint] of plan.entries()) {
      const end = plan[i + 1]?.start ?? Infinity
      if (end <= origin || stint.start < toward) continue
      const last = outings.at(-1)
      let depart = origin
      if (last) {
        // A change of work at the same place does not turn anyone round on the way there.
        if (stint.stand === last.stint.stand && stint.start < last.arrive && !stint.job) {
          outings.push({ ...last, depart: stint.start, stint })
          continue
        }
        // Be there for half of a short appointment, without cutting the last walk short.
        const way = ways.route(last.stint.stand, stint.stand) ?? []
        const leave = plan.slice(i).find(({ stand }) => stand !== stint.stand)?.start ?? Infinity
        const { stretches } = errand(map, way, stint.stand, stint.job)
        const late = ticksFor(lengthOf(stretches)) - (leave - stint.start) / 2
        const early = late > 0 ? Math.ceil(stint.start - late) : stint.start
        depart = Math.min(stint.start, Math.max(early, last.arrive))
      }
      const here = last?.at(depart) ?? stray ?? { ...stint.stand, dir: stint.stand.dir ?? 1 }
      const start = placed(here)
      const settled = last && depart >= last.arrive
      const route = ways.route(start, stint.stand, settled) ?? []
      const walk = setOff(map, route, {
        depart,
        start,
        facing: here.dir,
        end: stint.stand,
        job: stint.job,
        weather,
      })
      // Whatever was not reached before turning round is left undone.
      while (deeds.length && last && deeds.at(-1)!.clock > depart) deeds.pop()
      deeds.push(...walk.deeds)
      outings.push({ ...walk, stint })
    }
    return { day, outings, deeds }
  }

  function usual(person: Person, clock: number) {
    const day = dayOf(clock)
    if (person.usual?.day !== day) person.usual = follow(person, day)
    return person.usual
  }

  function logOf(person: Person, clock: number) {
    const stray = strays.get(person.actor)
    if (!stray) return usual(person, clock)
    const day = dayOf(clock)
    if (person.strayed?.day !== day) person.strayed = follow(person, day, stray)
    return person.strayed
  }

  const outingAt = ({ outings }: Log, clock: number) =>
    lastOf(outings, ({ depart }) => depart <= clock) ?? outings[0]

  function read(log: Log, clock: number): Whereabouts {
    const outing = outingAt(log, clock)
    const { activity, location, stand } = outing.stint
    const seat = clock >= outing.arrive ? stand.seat : undefined
    return { ...outing.at(clock), activity, location, ...(seat && { seat }) }
  }

  function where(person: Person, clock: number): Whereabouts {
    const stray = strays.get(person.actor)
    // Someone held back this very tick is still where they were.
    if (stray && stray.clock >= clock) {
      return { ...placed(stray), dir: stray.dir, walking: false }
    }
    return read(logOf(person, clock), clock)
  }

  function stray(
    person: Person,
    at: Position,
    clock: number,
    deeds: Map<string, Deed>,
    toward?: number,
  ) {
    strays.set(person.actor, {
      ...placed(at),
      dir: at.dir,
      clock,
      ...(toward !== undefined && toward > clock && { toward }),
      ...(deeds.size && { deeds: [...deeds.values()] }),
    })
    person.strayed = undefined
  }

  /**
   * What the jobs in a log have done by a clock. An effect lasts as long as the entry behind it,
   * and through the next day otherwise.
   */
  function done(log: Log, clock: number) {
    const { deeds } = log
    const since = Math.min((dayOf(clock) - 1) * period, outingAt(log, clock).depart)
    const now = new Map<string, Deed>()
    for (const deed of deeds)
      if (deed.clock >= since && deed.clock <= clock)
        now.set(deed.id, { ...deed, set: { ...now.get(deed.id)?.set, ...deed.set } })
    return now
  }
  const deedsAt = (person: Person, clock: number) => done(logOf(person, clock), clock)

  function meetOnFlight(at: Whereabouts, player: Readonly<Player>) {
    const { climb, surface } = at
    if (!shareFlight(map, { climb, floor: surface }, { ...player, floor: player.ground })) return false
    const { x, y } = pointAt(map, at)
    return Math.abs(x - player.x) <= near && Math.abs(y - player.y) <= near
  }

  function greets(at: Whereabouts, player: Readonly<Player>) {
    if (at.climb || player.climb)
      return (
        !at.absent &&
        (at.walking || at.activity !== 'sleep') &&
        regionOf(at) === player.region &&
        meetOnFlight(at, player)
      )
    const surface = map.surfaces.get(at.surface)!
    return (
      !at.absent &&
      (at.walking || at.stop || at.activity !== 'sleep') &&
      surface.region === player.region &&
      Math.abs(at.x - player.x) <= near &&
      // Someone who jumps on the spot has not left.
      (player.ground === at.surface ||
        (player.ground === null && Math.abs(heightAt(surface, player.x) - player.lastFloor) < floor))
    )
  }

  /** Let the people beside the player and the one speaking wait, and forget who caught up. */
  function advance(
    from: number,
    to: number,
    player: Readonly<Player>,
    speaker: string | null,
    pauses: Map<string, number>,
  ) {
    for (const person of people.values()) {
      const { actor } = person
      const now = where(person, from)
      const speaking = actor === speaker
      const met = greets(now, player)
      if (!met) pauses.delete(actor)
      // After hours of waiting everyone has long moved on.
      if (to - from === 1 && (met || speaking) && !now.absent) {
        const stood = pauses.get(actor) ?? 0
        if (stood < manners || speaking) {
          pauses.set(actor, Math.min(manners, stood + 1))
          const held = strays.get(actor)
          if (held?.clock === from) {
            held.clock = to
            person.strayed = undefined
            continue
          }
          const next = where(person, to)
          if (next.walking || next.absent || keyOf(next) !== keyOf(now)) {
            const heading = outingAt(logOf(person, to), to).stint.start
            stray(person, now, to, deedsAt(person, from), heading)
            continue
          }
        }
      }
      if (strays.has(actor)) rejoin(person, to)
    }
  }

  // Back at the place the plan has them, with the same work done, nobody needs remembering.
  function rejoin(person: Person, clock: number) {
    const now = where(person, clock)
    const plan = usual(person, clock)
    const meant = read(plan, clock)
    if (now.walking || now.absent || meant.walking || meant.absent) return
    if (keyOf(now) !== keyOf(meant) || now.dir !== meant.dir) return
    if (sameDeeds(deedsAt(person, clock), done(plan, clock))) release(person)
  }

  function release(person: Person) {
    strays.delete(person.actor)
    person.strayed = undefined
  }

  /** Forget every plan made before the story changed. */
  function reset() {
    for (const person of people.values()) {
      person.days.clear()
      person.usual = person.strayed = person.settled = undefined
    }
  }

  const stintNow = (person: Person, clock: number) =>
    lastOf(planOf(person, dayOf(clock)), ({ start }) => start <= clock)

  /** Run a story command. Anyone it sends elsewhere walks there from where they are. */
  function through<T>(clock: number, change: () => T): T {
    const progress = outlook()
    const before = [...people.values()].map((person) => ({
      person,
      now: where(person, clock),
      deeds: deedsAt(person, clock),
      stint: stintNow(person, clock),
    }))
    const result = change()
    if (outlook() === progress) return result
    reset()
    for (const { person, now, deeds, stint } of before) {
      // New orders for this hour come before an appointment they had set off early for.
      const held = strays.get(person.actor)
      if (held && !alike(stint, stintNow(person, clock)!)) delete held.toward
      const next = where(person, clock)
      if (keyOf(next) !== keyOf(now) || !sameDeeds(deeds, deedsAt(person, clock)))
        stray(person, now, clock, deeds)
    }
    return result
  }

  /** The clock was set. Everyone is where the new hour has them, except whoever is speaking. */
  function shift(from: number, to: number, speaker: string | null) {
    const speaking = speaker === null ? undefined : people.get(speaker)
    const now = speaking && where(speaking, from)
    strays.clear()
    for (const person of people.values()) person.strayed = undefined
    if (speaking) stray(speaking, now!, to, done(usual(speaking, to), to))
  }

  /** A person as they appear now, or null while they pass through a door. */
  function show(
    person: Person,
    clock: number,
    player: Readonly<Player>,
    pauses: ReadonlyMap<string, number>,
  ) {
    const at = where(person, clock)
    const { surface: id, dir, walking, stop, activity, climb, seat } = at
    if (at.absent) return null
    const surface = map.surfaces.get(id)!
    const { x, y } = pointAt(map, at)
    const greeting = (!walking || (pauses.get(person.actor) ?? 0) < manners) && greets(at, player)
    // Nobody starts on the next piece of work before getting there. A load stays in the arms.
    const midway = stop || (walking && greeting)
    return {
      surface: id,
      region: surface.region,
      x,
      y,
      dir: greeting && player.x !== x ? (player.x > x ? 1 : -1) : dir,
      ...(activity !== undefined && (!midway || activity === 'carry') && { activity }),
      ...(walking && !greeting && { walking }),
      ...(stop && !greeting && { working: stop }),
      ...(greeting && { greeting }),
      ...(climb && { climb }),
      ...(seat && { seat }),
    } satisfies Partial<PlacedEntity>
  }

  const workers = [...people.values()].filter(({ works }) => works)
  const worked = new Set(
    workers.flatMap(({ character }) =>
      character.schedule!.flatMap(({ affects }) =>
        affects ? targetsOf(map, affects).map(({ id }) => id) : [],
      ),
    ),
  )
  // One for each activity at each place, however many entries lead there.
  const stations: Station[] = []
  for (const person of people.values()) {
    const { actor, character } = person
    for (const { location, activity } of character.schedule ?? []) {
      const stand = standFor(person, location, activity)
      if (!stand || activity === undefined) continue
      const { surface: id, x } = stand
      const surface = map.surfaces.get(id)!
      const known = stations.some(
        (other) =>
          other.id === actor && other.activity === activity && other.surface === id && other.x === x,
      )
      if (!known)
        stations.push({
          id: actor,
          activity,
          region: surface.region,
          surface: id,
          x,
          y: heightAt(surface, x),
        })
    }
  }

  /** What jobs have done to an entity by now. The latest one wins. */
  function changes(id: string, clock: number): Job['set'] | undefined {
    if (!worked.has(id)) return
    const deeds = workers
      .flatMap((person) => deedsAt(person, clock).get(id) ?? [])
      .sort((a, b) => a.clock - b.clock)
    return deeds.length ? Object.assign({}, ...deeds.map(({ set }) => set)) : undefined
  }

  /**
   * The one person in a region with something to say, chosen by the time and the seed. Who is in
   * view has no say in it, so nobody is cut off by someone who walks in.
   */
  function bark(
    tick: number,
    present: PlacedEntity[],
    lines: (character: string) => { text: string; with?: string }[],
  ) {
    if (tick % chatter >= chatter / 2) return null
    const turn = mix(seed, Math.floor(tick / chatter))
    const here = new Map(present.map((entity) => [entity.id, entity]))
    let speaker: { entity: PlacedEntity; said: ReturnType<typeof lines> } | undefined
    let best = -1
    for (const [i, { character, actor }] of [...people.values()].entries()) {
      const entity = here.get(actor)
      if (!entity || (entity.activity === 'sleep' && !entity.walking)) continue
      const rank = mix(turn, i)
      if (rank <= best) continue
      const said = lines(character.id)
      if (!said.length) continue
      best = rank
      speaker = { entity, said }
    }
    if (!speaker) return null
    const { entity, said } = speaker
    const [line] = said
      .map((line, i) => ({ ...line, rank: mix(best, i) }))
      .filter((line) => {
        if (line.with === undefined) return true
        const partner = here.get(actorOf.get(line.with) ?? '')
        return partner && Math.abs(partner.x - entity.x) <= company
      })
      .sort((a, b) => b.rank - a.rank)
    return line ? { id: entity.id, text: line.text } : null
  }

  return {
    people,
    /** Everywhere the people of the story spend their time. */
    haunts: [...people.values()].flatMap(({ own, stands, seats }) => [
      own,
      ...stands.values(),
      ...seats.values(),
    ]),
    has: (id: string) => people.has(id),
    stations,
    show,
    changes,
    bark,
    advance,
    through,
    shift,
    /** Each stay of a day, with when the person arrives and leaves again. */
    survey(actor: string, day: number) {
      const { outings } = follow(people.get(actor)!, day)
      return outings.flatMap(({ stint, arrive }, i) => {
        // Another activity at the same place is the same stay.
        if (outings[i - 1]?.stint.stand === stint.stand) return []
        const next = outings.slice(i).find((outing) => outing.stint.stand !== stint.stand)
        return dayOf(stint.start) === day
          ? [{ stint, arrive, leave: next?.depart ?? Infinity, next: next?.stint.location }]
          : []
      })
    },
    /** What each job really reaches on the walks of a day and those around it. */
    work(actor: string, day: number) {
      const { outings } = follow(people.get(actor)!, day)
      return outings.flatMap(({ stint: { job, location }, deeds }, i) => {
        const leave = outings[i + 1]?.depart ?? Infinity
        const reached = deeds.filter(({ clock }) => clock <= leave).map(({ id }) => id)
        return job ? [{ job, location, reached }] : []
      })
    },
    ways,
    /** Each person who is away from their plan, for the save. */
    strays: () => Object.fromEntries([...strays].map(([id, stray]) => [id, { ...stray }])),
    load(saved: ReadonlyMap<string, Stray>) {
      reset()
      strays.clear()
      for (const [id, stray] of saved) if (people.has(id)) strays.set(id, { ...stray })
    },
  }
}

export type Routines = ReturnType<typeof createRoutines>
