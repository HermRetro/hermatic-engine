import type { Simulation } from '../simulation/types.ts'
import { heightAt } from '../world/spatial.ts'
import type { Bounds, Surface } from '../world/types.ts'
import { seasonAt, type Season } from './climate.ts'
import type { Animal, EcologyFrame, Fauna, Flora, Habitat, HabitatState, Plant } from './types.ts'

export interface Site extends Pick<Habitat, 'degraded' | 'water'> {
  surface: Surface
  x: number
  left: number
  right: number
  plants: (Flora & { x: number; y: number })[]
  residents: Map<Season, (Fauna & { seed: number })[]>
}

export function visible(bounds: Bounds, x: number, y: number) {
  return x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom
}

export function stage(
  plant: Flora,
  season: Season,
  degraded: boolean,
  sinceHarvest: number,
): Plant['stage'] {
  if (degraded) return 'wilted'
  if (plant.fruit === season) return sinceHarvest < (plant.regrowDays ?? 2) ? 'picked' : 'fruit'
  if (season === 'winter') return 'dormant'
  return season === 'spring' ? 'bloom' : 'leaf'
}

// Each two-hour excursion starts and ends under cover at the same edge.
// Reconstructing previous footfalls never needs a history of rendered frames.
export function trip(site: Site, animal: Fauna & { seed: number }, day: number, hour: number) {
  const { seed } = animal
  const inset = ((site.right - site.left) * ((seed >>> 8) % 16)) / 100
  const nest = seed % 2 ? site.left + inset : site.right - inset
  const daylight = hour >= 6 && hour < 18
  const active = daylight !== !!animal.nocturnal
  const visit = day * 6 + Math.floor(hour / 2) + (seed >>> 1)
  const plant = site.plants[visit % (site.plants.length + 1)]
  const target = plant?.x ?? site.x
  const delay = (seed % 41) / 100
  const phase = active ? (hour % 2) - delay : 0
  const distance = target === nest ? 1 : Math.max(0, Math.min(1, phase * 2, (1.6 - phase) * 2))
  const dir: 1 | -1 = target >= nest !== phase > 1.1 ? 1 : -1
  return { x: nest + (target - nest) * distance, dir, plant, distance, active }
}

export function wildlife(
  frame: EcologyFrame,
  site: Site,
  patch: HabitatState,
  sim: Simulation,
  changes: ReadonlyMap<string, number>,
  bounds: Bounds,
  seasonDays: number,
) {
  const { day, hour } = sim.environment
  const { player } = sim
  const { season, snow, wetness } = frame.climate
  const material = snow > 0.1 ? 'snow' : wetness > 0.2 ? 'mud' : null
  const surface = site.surface.id
  for (const animal of site.residents.get(season) ?? []) {
    const { id, species } = animal
    const { x, dir, plant, distance, active } = trip(site, animal, day, hour)
    const y = heightAt(site.surface, x)
    if (visible(bounds, x, y)) {
      const friendly = changes.has(id)
      const nearby = player.ground === surface && Math.hypot(player.x - x, player.y - y) <= 24
      let activity: Animal['activity'] = 'walk'
      if (!active) activity = 'rest'
      else if (nearby) activity = friendly ? 'greet' : 'alert'
      else if (distance === 0) activity = 'idle'
      else if (distance === 1) {
        if (plant) {
          const state = stage(plant, season, false, day - (changes.get(plant.id) ?? -Infinity))
          activity = state === 'picked' || state === 'dormant' ? 'idle' : 'forage'
        } else activity = patch.water && !patch.water.frozen ? 'drink' : 'idle'
      }
      frame.fauna.push({
        id,
        species,
        surface,
        x,
        y,
        habitat: patch.id,
        away: patch.id !== animal.home,
        friendly,
        dir: active && nearby ? (player.x < x ? -1 : 1) : dir,
        activity,
      })
    }
  }
  if (!material) return
  // Reconstruct each print at the site occupied on that day. Overnight
  // migration leaves yesterday's last few tracks at the old habitat.
  const now = hour * 10
  for (let i = Math.floor(now); i > now - 6; i--) {
    const then = i < 0 ? day - 1 : day
    if (then < 0) break
    const residents = site.residents.get(i < 0 ? seasonAt(then, seasonDays) : season)
    if (!residents) continue
    for (const animal of residents) {
      const foot = trip(site, animal, then, (i < 0 ? i + 240 : i) / 10)
      if (!foot.active || foot.distance === 1 || foot.distance === 0) continue
      const y = heightAt(site.surface, foot.x)
      if (visible(bounds, foot.x, y))
        frame.tracks.push({
          id: animal.id,
          surface,
          x: foot.x,
          y,
          dir: foot.dir,
          material,
          freshness: 1 - (now - i) / 6,
        })
    }
  }
}
