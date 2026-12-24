import { mix } from '../simulation/environment.ts'
import type { Simulation } from '../simulation/types.ts'
import { defaultRadius, heightAt } from '../world/spatial.ts'
import { depthOf } from '../world/traits.ts'
import type { Bounds, CompiledWorld, PlacedEntity } from '../world/types.ts'
import { createClimate, seasonAt, seasons } from './climate.ts'
import { stage, trip, visible, wildlife, type Site } from './life.ts'
import type {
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

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error('Invalid ecology ' + message)
}

function name(id: string) {
  return typeof id === 'string' && id.trim().length > 0
}

function populate(map: CompiledWorld, options: EcologyOptions) {
  const sites = new Map<string, Site>()
  const ids = new Set<string>()
  const mutable = new Set<string>()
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

  for (const animal of options.fauna ?? []) {
    const { id, species, home, migration, nocturnal } = animal
    register(id, true)
    check(
      name(species) &&
        sites.has(home) &&
        (nocturnal === undefined || typeof nocturnal === 'boolean') &&
        Object.keys(migration ?? {}).every((s) => seasons.some((key) => key === s)),
      'animal: ' + id,
    )
    let seed = map.world.seed
    for (const c of id) seed = mix(seed, c.codePointAt(0)!)
    const resident = { id, species, home, nocturnal, seed }
    for (const season of seasons) {
      const site = sites.get(migration?.[season] ?? home)
      check(site, 'migration for ' + id)
      if (!site.residents.has(season)) site.residents.set(season, [])
      site.residents.get(season)!.push(resident)
    }
  }
  return { sites, mutable, ids }
}

/** `present` tells whether a habitat's anchor is there now. One that is not offers and shows nothing. */
export function createEcology(
  map: CompiledWorld,
  options: EcologyOptions = {},
  present: (anchor: PlacedEntity) => boolean = () => true,
): Ecology {
  const { seed, id: world } = map.world
  const climate = createClimate(seed, options)
  const seasonDays = options.seasonDays ?? 7
  const { sites, mutable, ids } = populate(map, options)
  let changes = new Map<string, number>()

  function sample(sim: Simulation, bounds: Bounds, region = sim.player.region) {
    check(sim.map === map, 'simulation map')
    const { day } = sim.environment
    const sky = climate(sim.environment)
    const frame: EcologyFrame = { climate: sky, habitats: [], flora: [], fauna: [], tracks: [] }
    // A steep path can carry a resident well above or below the anchor's radius.
    const strip = { ...bounds, top: -Infinity, bottom: Infinity }
    for (const anchor of map.entitiesIn(region, strip)) {
      const { id, surface, x, y } = anchor
      const site = sites.get(id)
      if (!site || site.left > bounds.right || site.right < bounds.left || !present(anchor)) continue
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
        if (!visible(bounds, plant.x, plant.y)) continue
        frame.flora.push({
          id: plant.id,
          species: plant.species,
          habitat: id,
          surface,
          x: plant.x,
          y: plant.y,
          stage: stage(plant, sky.season, degraded, day - (changes.get(plant.id) ?? -Infinity)),
        })
      }
      if (!degraded) wildlife(frame, site, patch, sim, changes, bounds, seasonDays)
    }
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
    for (const anchor of nearby) {
      if (anchor.surface !== ground) continue
      const site = sites.get(anchor.id)!
      if (site.left > x + r || site.right < x - r || !present(anchor)) continue
      if (site.degraded && !changes.has(anchor.id)) {
        offer('restore', anchor.id, anchor.x, anchor.y)
        continue
      }
      for (const plant of site.plants) {
        if (
          plant.fruit === season &&
          stage(plant, season, false, day - (changes.get(plant.id) ?? -Infinity)) === 'fruit'
        )
          offer('harvest', plant.id, plant.x, plant.y)
      }
      const residents = site.residents.get(season)
      if (!residents) continue
      for (const animal of residents) {
        if ((target !== undefined && target !== animal.id) || changes.has(animal.id)) continue
        const position = trip(site, animal, day, hour)
        if (position.active && Math.abs(position.x - x) <= r)
          offer('feed', animal.id, position.x, heightAt(site.surface, position.x))
      }
    }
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
