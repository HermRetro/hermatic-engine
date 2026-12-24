import { seedOf } from '../simulation/environment.ts'
import { footing, type Place } from '../simulation/routes.ts'
import { HZ, type Simulation } from '../simulation/types.ts'
import { defaultRadius, heightAt } from '../world/spatial.ts'
import { natures, speciesOf } from '../world/species.ts'
import { depthOf } from '../world/traits.ts'
import type { Bounds, CompiledWorld, PlacedEntity, World } from '../world/types.ts'
import { cattery, type Cat } from './cats.ts'
import { createClimate, seasonAt, seasons, type Season } from './climate.ts'
import { berths } from './berths.ts'
import { aviary, type Bird } from './flocks.ts'
import {
  footfalls,
  onFoot,
  stage,
  visible,
  type Pose,
  type Resident,
  type Site,
  type Walker,
} from './life.ts'
import { inviting, percher } from './perches.ts'
import { menagerie, type Creature } from './startle.ts'
import type {
  Animal,
  Ecology,
  EcologyAction,
  EcologyFrame,
  EcologyOptions,
  EcologySave,
  HabitatState,
} from './types.ts'

export {
  createClimate,
  seasons,
  type ClimateOptions,
  type Season,
  type SeasonalClimate,
} from './climate.ts'
export type * from './types.ts'

/** How far around its habitat a bird looks for something to land on when it is given no perches. */
const flightRange = 220

/** Animals on the move that have no time for anyone. */
const busy = new Set<Animal['activity']>(['flee', 'fly', 'swim', 'approach'])

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error('Invalid ecology ' + message)
}

function name(id: unknown) {
  return typeof id === 'string' && id.trim().length > 0
}

/** The ecology of a game: what its world says, with the options given in code over it. */
export function ecologyOf({ ecology }: Pick<World, 'ecology'>, options?: EcologyOptions) {
  return ecology || options ? { ...ecology, ...options } : undefined
}

/** What a simulation tells its ecology. Alone, an ecology uses its own climate and a 240 second day. */
export interface Host {
  /** An entity as it looks now, or null while a state hides it and all that lives there. */
  look?: (entity: PlacedEntity) => PlacedEntity | null
  daySeconds?: number
  /** The weather at a number of hours since the first day began. */
  weatherAt?: (hours: number) => string
  /** Where people who follow a story spend their time. Everyone else is found on the map. */
  people?: () => readonly Place[]
}

function populate(map: CompiledWorld, options: EcologyOptions) {
  const sites = new Map<string, Site>()
  const ids = new Set<string>()
  const mutable = new Set<string>()
  const ways = { ground: footing(map), water: footing(map, true) }
  function register(id: string, canChange: boolean) {
    check(name(id) && !ids.has(id), 'ID: ' + id)
    ids.add(id)
    if (canChange) mutable.add(id)
  }
  for (const { id, degraded, water, flora } of options.habitats ?? []) {
    register(id, !!degraded)
    const anchor = map.entities.get(id)
    check(anchor && (degraded === undefined || typeof degraded === 'boolean'), 'habitat: ' + id)
    check(depthOf(anchor) === 1, 'habitat in the distance: ' + id)
    const surface = map.surfaces.get(anchor.surface)!
    const radius = anchor.radius ?? defaultRadius
    const left = Math.max(surface.points[0][0], anchor.x - radius)
    const right = Math.min(surface.points.at(-1)![0], anchor.x + radius)
    if (water) {
      check(
        Number.isFinite(water.y) &&
          [water.runoff ?? 0, water.tide ?? 0].every((n) => Number.isFinite(n) && n >= 0),
        'water: ' + id,
      )
    }
    const plants = (flora ?? []).map((plant) => {
      register(plant.id, plant.fruit !== undefined)
      const x = plant.x ?? anchor.x
      const days = plant.regrowDays ?? 2
      check(
        name(plant.species) &&
          Number.isFinite(x) &&
          x >= left &&
          x <= right &&
          (plant.fruit === undefined || seasons.includes(plant.fruit)) &&
          Number.isSafeInteger(days) &&
          days > 0,
        'plant: ' + plant.id,
      )
      return { ...plant, x, y: heightAt(surface, x) }
    })
    sites.set(id, {
      id,
      surface,
      x: anchor.x,
      left,
      right,
      degraded,
      plants,
      water: water && { ...water },
      residents: new Map(),
    })
  }

  // Someone on foot keeps to the open ground of the habitat, and a frog finds the edge of the water.
  function settle(animal: Resident, site: Site, burrow?: PlacedEntity) {
    const { surface } = site
    const swims = animal.kin.body === 'frog'
    const range = ways[swims ? 'water' : 'ground'].stretch(surface.id, site.x, site.left, site.right)
    const [left, right] = range ?? [site.x, site.x]
    let pond: Walker['pond']
    if (swims)
      for (let x = Math.ceil(left); x <= right; x += 4) {
        const y = heightAt(surface, x)
        const at = { left: x, right: x, top: y, bottom: y }
        const pool = map.volumesIn(surface.region, at).find(({ kind }) => kind === 'water')
        if (!pool || y < pool.bounds.top + 6) continue
        if (!pond || Math.abs(x - site.x) < Math.abs(pond.x - site.x)) pond = { x, ...pool.bounds }
      }
    // A burrow beyond a wall or the water is out of reach.
    const den = burrow?.surface === surface.id && burrow.x >= left && burrow.x <= right
    return { ...animal, left, right, ...(den && { den: burrow!.x }), ...(pond && { pond }) }
  }

  const birds: Bird[] = []
  const cats: Omit<Cat, 'nooks'>[] = []
  const walkers: (Resident & { sites: Record<Season, Site>; den?: PlacedEntity })[] = []
  for (const animal of options.fauna ?? []) {
    const { id, species, home, migration, nocturnal, perches, burrow } = animal
    register(id, true)
    check(
      name(species) &&
        sites.has(home) &&
        (nocturnal === undefined || typeof nocturnal === 'boolean') &&
        Object.keys(migration ?? {}).every((s) => seasons.some((key) => key === s)),
      'animal: ' + id,
    )
    const den = burrow === undefined ? undefined : map.entities.get(burrow)
    check(burrow === undefined || den, 'burrow of ' + id + ': ' + burrow)
    const posts = perches?.map((perch) => {
      const post = map.entities.get(perch)
      check(post, 'perch of ' + id + ': ' + perch)
      return post
    })
    const kin = speciesOf(map.world, species)
    const resident: Resident = {
      ...{ id, species, home, nocturnal, burrow, kin },
      seed: seedOf(map.world.seed, id),
    }
    const placed = Object.fromEntries(
      seasons.map((season) => {
        const site = sites.get(migration?.[season] ?? home)
        check(site, 'migration for ' + id)
        return [season, site]
      }),
    ) as Record<Season, Site>
    const stays = new Set(Object.values(placed))
    const anchor = map.entities.get(home)!
    // One without a house of its own gets about like the other animals on foot.
    if (kin.body === 'cat' && map.regions.get(anchor.region)!.kind === 'interior') {
      cats.push({ ...resident, anchor })
    } else if (natures[kin.body].flies) {
      const near = (site: Site) => {
        const { region } = site.surface
        const all = [...map.entities.values()].filter((entity) => entity.region === region)
        const chosen = posts?.filter((post) => post.region === region)
        const found =
          chosen ??
          all
            .filter((entity) => inviting(entity) && Math.abs(entity.x - site.x) < flightRange)
            .sort((a, b) => Math.abs(a.x - site.x) - Math.abs(b.x - site.x))
            .slice(0, 8)
        return den && den.region === region && !found.includes(den) ? [den, ...found] : found
      }
      birds.push({
        ...resident,
        sites: placed,
        posts: new Map([...stays].map((site) => [site, near(site)])),
      })
    } else walkers.push({ ...resident, sites: placed, den })
  }
  for (const season of seasons) {
    const grounds = new Map<string, Parameters<typeof berths>[0][number][]>()
    for (const { sites: placed, den, ...resident } of walkers) {
      const site = placed[season]
      const here = grounds.get(site.surface.id) ?? []
      grounds.set(site.surface.id, [...here, { site, walker: settle(resident, site, den) }])
    }
    for (const here of grounds.values())
      for (const [i, walker] of berths(here).entries()) {
        const { residents } = here[i].site
        residents.set(season, [...(residents.get(season) ?? []), walker])
      }
  }
  return { sites, mutable, ids, birds, cats, walkers, ways }
}

/** Seasons, habitats and everything that lives in them, for one compiled world. */
export function createEcology(
  map: CompiledWorld,
  given: EcologyOptions = {},
  { look = (entity) => entity, daySeconds = 240, weatherAt, people = () => [] }: Host = {},
): Ecology {
  const options = ecologyOf(map.world, given)!
  const { seed, id: world } = map.world
  const climate = createClimate(seed, options)
  const seasonDays = options.seasonDays ?? 7
  const { sites, mutable, ids, birds, cats, walkers, ways } = populate(map, options)
  const present = (id: string) => look(map.entities.get(id)!) !== null
  const hourTicks = (daySeconds * HZ) / 24
  const seasonOf = (hours: number) => seasonAt(Math.max(0, Math.floor(hours / 24)), seasonDays)
  const clockOf = ({ day, hour }: { day: number; hour: number }) => (day * 24 + hour) * hourTicks

  const timeAt = (clock: number) => {
    const hours = clock / hourTicks
    return { day: Math.floor(hours / 24), hour: hours % 24 }
  }

  const wet = new Map<number, boolean>()
  const weather = weatherAt ?? ((hours: number) => climate(timeAt(hours * hourTicks)).weather)
  /** Whether rain falls at any quarter of an hour from one time to another. */
  function rain(from: number, to: number) {
    for (let quarter = Math.max(0, Math.floor(from * 4)); quarter <= to * 4; quarter++) {
      let falls = wet.get(quarter)
      if (falls === undefined) {
        falls = weather(quarter / 4) === 'rain'
        if (wet.size > 512) wet.clear()
        wet.set(quarter, falls)
      }
      if (falls) return true
    }
    return false
  }

  const flock = aviary(map, birds, { hourTicks, perches: percher(map), look, rain, seasonOf, people })
  const house = cattery(map, { hourTicks, look, rain })
  const household: Cat[] = cats.map((cat) => ({ ...cat, nooks: house.nooksOf(cat.anchor) }))
  let changes = new Map<string, number>()

  const inhabited = ({ id, degraded }: Site) => present(id) && !(degraded && !changes.has(id))
  const stageOf = (plant: Site['plants'][number], season: Season, day: number, degraded = false) =>
    stage(plant, season, degraded, day - (changes.get(plant.id) ?? -Infinity))

  /** Where an animal on foot would be if nobody disturbed it. */
  function stroll(site: Site, animal: Walker, now: { day: number; hour: number }) {
    const season = seasonAt(now.day, seasonDays)
    const frozen = !!site.water && climate(now).ice >= 0.65
    return onFoot(
      site,
      animal,
      now,
      rain,
      (plant) => ['picked', 'dormant'].includes(stageOf(plant, season, now.day)),
      frozen,
    )
  }

  const friendly = (id: string) => () => changes.has(id)
  /** Animals that are not always at their habitat, which every query has to ask after. */
  const roamers: Creature[] = [
    ...birds.map((of, i): Creature => {
      const siteAt = (clock: number) => of.sites[seasonOf(clock / hourTicks)]
      let site = of.sites.spring
      return {
        id: of.id,
        friendly: friendly(of.id),
        plan(clock) {
          site = siteAt(clock)
          return inhabited(site) ? flock.plan(i, clock).pose : null
        },
        roams: (region, from, to) => flock.roams(i, region, from, to),
        bird: {
          of,
          landings: () => flock.landings(of, site),
          settle: (landing) => flock.settled(of, landing, true, site),
          bound: (clock) => flock.plan(i, clock).to,
        },
      }
    }),
    ...household.map((cat): Creature => ({
      id: cat.id,
      friendly: friendly(cat.id),
      plan: (clock) => (inhabited(sites.get(cat.home)!) ? house.pose(cat, clock) : null),
      roams: (region) => house.reaches(cat, region),
      cat,
    })),
  ]
  const strollers = walkers.map(({ id, sites }): Creature => {
    let found: Walker | undefined
    return {
      id,
      friendly: friendly(id),
      plan(clock) {
        const now = timeAt(clock)
        const season = seasonAt(now.day, seasonDays)
        const site = sites[season]
        found = site.residents.get(season)!.find((animal) => animal.id === id)!
        return inhabited(site) ? stroll(site, found, now) : null
      },
      roams: (region, from, to) =>
        Object.values(sites).some(
          ({ surface, left, right }) => surface.region === region && left <= to && right >= from,
        ),
      walker: () => found,
    }
  })
  const wild = menagerie(map, [...strollers, ...roamers], ways, house, flock.renew)
  const kin = new Map([...birds, ...household, ...walkers].map((animal) => [animal.id, animal]))

  /** An animal in view as the renderer gets it. Someone near by has its attention. */
  function show(id: string, pose: Pose, { player }: Simulation): Animal {
    const { species, home, kin: of } = kin.get(id)!
    const { region: _, resting, hidden: __, climbing: ___, ...animal } = pose
    const known = changes.has(id)
    const nearby =
      player.ground === pose.surface && Math.hypot(player.x - pose.x, player.y - pose.y) <= 24
    const attentive = nearby && !resting && !pose.leap && !busy.has(pose.activity)
    return {
      id,
      species,
      body: of.body,
      ...animal,
      away: pose.habitat !== home,
      friendly: known,
      ...(attentive && {
        dir: player.x < pose.x ? -1 : 1,
        // Someone sitting has seen the player already.
        activity: known
          ? ('greet' as const)
          : pose.activity === 'sit'
            ? ('sit' as const)
            : ('alert' as const),
      }),
    }
  }

  function sample(sim: Simulation, bounds: Bounds, region = sim.player.region) {
    check(sim.map === map, 'simulation map')
    const { day, hour } = sim.environment
    const sky = climate(sim.environment)
    const frame: EcologyFrame = { climate: sky, habitats: [], flora: [], fauna: [], tracks: [] }
    const add = (id: string, plan: () => Pose | null) => {
      const pose = wild.find(id) ?? plan()
      if (pose && !pose.hidden && pose.region === region && visible(bounds, pose.x, pose.y))
        frame.fauna.push(show(id, pose, sim))
    }
    // A steep path can carry a resident well above or below the anchor's radius.
    const strip = { ...bounds, top: -Infinity, bottom: Infinity }
    for (const anchor of map.entitiesIn(region, strip)) {
      const { id, surface, x, y } = anchor
      const site = sites.get(id)
      if (!site || site.left > bounds.right || site.right < bounds.left || !present(id)) continue
      const { left, right, water } = site
      const degraded = !!site.degraded && !changes.has(id)
      const patch: HabitatState = {
        id,
        surface,
        x,
        y,
        left,
        right,
        degraded,
        water: water
          ? {
              y: water.y - sky.tide * (water.tide ?? 0) - sky.wetness * (water.runoff ?? 0),
              frozen: sky.ice >= 0.65,
            }
          : null,
      }
      frame.habitats.push(patch)
      for (const plant of site.plants) {
        const { id: plantId, species, x, y } = plant
        if (!visible(bounds, x, y)) continue
        frame.flora.push({
          ...{ id: plantId, species, habitat: id, surface, x, y },
          stage: stageOf(plant, sky.season, day, degraded),
        })
      }
      if (degraded) continue
      for (const animal of site.residents.get(sky.season) ?? [])
        add(animal.id, () => stroll(site, animal, sim.environment))
      footfalls(frame, site, { day, hour }, rain, bounds, seasonDays)
    }
    const clock = clockOf(sim.environment)
    for (const { id, plan, roams } of roamers)
      if (roams(region, bounds.left, bounds.right)) add(id, () => plan(clock))
    // An animal put to flight can be in view while its habitat is not.
    for (const id of wild.ids()) if (!frame.fauna.some((animal) => animal.id === id)) add(id, () => null)
    return frame
  }

  // Reuse a padded horizontal query while walking. Only inspect the player's
  // floor and the current animal positions. A prompt never paints a scene.
  let region = ''
  let center = Infinity
  let nearby: ReturnType<typeof map.entitiesIn> = []
  function action(sim: Simulation, target?: string): EcologyAction | null {
    check(sim.map === map, 'simulation map')
    const { x, y, ground } = sim.player
    if (!ground) return null
    const r = defaultRadius
    if (region !== sim.player.region || Math.abs(center - x) > 64) {
      region = sim.player.region
      center = x
      nearby = map
        .entitiesIn(region, { left: x - 64 - r, right: x + 64 + r, top: -Infinity, bottom: Infinity })
        .filter((a) => sites.has(a.id))
    }
    const { day, hour } = sim.environment
    const season = seasonAt(day, seasonDays)
    let choice: EcologyAction | null = null
    let distance = r * r
    function offer(kind: EcologyAction['kind'], id: string, ax: number, ay: number) {
      if (target !== undefined && id !== target) return
      const d = (ax - x) ** 2 + (ay - y) ** 2
      if (d > distance || (d === distance && choice && id >= choice.id)) return
      choice = { kind, id }
      distance = d
    }
    // Whoever has run off is fed where it is, and one asleep or out of sight is left alone.
    function meet(id: string, pose: Pose | null) {
      if ((target !== undefined && target !== id) || changes.has(id) || !pose) return
      if (pose.surface !== ground || pose.region !== region || pose.on || pose.leap) return
      if (!pose.resting && !pose.hidden && !busy.has(pose.activity) && Math.abs(pose.x - x) <= r)
        offer('feed', id, pose.x, pose.y)
    }
    for (const anchor of nearby) {
      if (anchor.surface !== ground) continue
      const site = sites.get(anchor.id)!
      if (site.left > x + r || site.right < x - r || !present(anchor.id)) continue
      if (site.degraded && !changes.has(anchor.id)) {
        offer('restore', anchor.id, anchor.x, anchor.y)
        continue
      }
      for (const plant of site.plants)
        if (plant.fruit === season && stageOf(plant, season, day) === 'fruit')
          offer('harvest', plant.id, plant.x, plant.y)
      for (const animal of site.residents.get(season) ?? [])
        if (!wild.find(animal.id)) meet(animal.id, stroll(site, animal, { day, hour }))
    }
    const clock = clockOf(sim.environment)
    for (const id of wild.ids()) meet(id, wild.find(id)!)
    for (const { id, plan, roams } of roamers)
      if (roams(region, x - r, x + r) && !wild.find(id)) meet(id, plan(clock))
    return choice
  }

  return {
    climate,
    sample,
    action,
    interact(sim, id) {
      const effect = action(sim, id)
      if (effect) changes.set(effect.id, sim.environment.day)
      return effect
    },
    step: (moment) => wild.step(moment),
    calm() {
      wild.calm()
      flock.forget()
    },
    save() {
      return { version: 1, world, seed, changes: [...changes] }
    },
    load(data) {
      const save = data as EcologySave
      check(
        save?.version === 1 && save.world === world && save.seed === seed && Array.isArray(save.changes),
        'save',
      )
      const next = new Map<string, number>()
      const dropped = new Set<string>()
      for (const entry of save.changes) {
        check(Array.isArray(entry) && entry.length === 2, 'save entry')
        const [id, day] = entry
        check(
          name(id) && !next.has(id) && !dropped.has(id) && Number.isSafeInteger(day) && day >= 0,
          'save change',
        )
        if (!ids.has(id)) dropped.add(id)
        else {
          check(mutable.has(id), 'save change')
          next.set(id, day)
        }
      }
      changes = next
      return { dropped: [...dropped] }
    },
  }
}
