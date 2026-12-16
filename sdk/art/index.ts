import { passageLayer, type Passage } from './transition.ts'
export type { TransitionStyle, TransitionFrame, Passage } from './transition.ts'
import type { Action, Simulation } from '../simulation/index.ts'
import type { Animal, EcologyFrame, Plant } from '../ecology/types.ts'
import {
  heightAt,
  type Bounds,
  type CompiledWorld,
  type PlacedEntity,
  type Region,
  type Volume,
} from '../world/index.ts'
import { ArtCache, type Canvas } from './cache.ts'
import { hero } from './actors.ts'
import { critter, prints, shrub, snowcap, snowfall } from './ecology.ts'
import { landmark, marker } from './landmarks.ts'
import { paletteFor, type Palette } from './palette.ts'
import { noise, Pixels } from './pixels.ts'
import { room, undergrowth, vista, waters, type Backdrop, type Interior } from './scenery.ts'
import { terrain } from './terrain.ts'
import { placeArt, type Placement } from './placement.ts'

export * from './footing.ts'
export * from './placement.ts'
export { groundFor, footprint, bearings, inspectSupport } from './support.ts'

export { hero, villager, wildlife } from './actors.ts'
export { landmark, marker } from './landmarks.ts'
export { createAudio, type Cue, type CueOptions } from './audio.ts'
export { palettes, type Palette } from './palette.ts'
export { backdrops, interiors, type Backdrop, type Interior } from './scenery.ts'
export { noise, frameAt, Pixels, type Sprite } from './pixels.ts'

export type Quality = 'low' | 'high'
export interface View {
  x: number
  y: number
  region?: string
}
export interface ArtFrame {
  pixels: Pixels
  sim: Simulation
  region: Region
  camera: Readonly<Required<View>>
  palette: Palette
  quality: Quality
  /** Ambient seconds. Held at zero for reduced motion. */
  time: number
  /** The season, ground cover, plants, animals and tracks in view, when the game has an ecology. */
  ecology?: EcologyFrame
}
export interface CameraFrame {
  sim: Simulation
  region: Region
  target: Readonly<Required<View>>
  previous: Readonly<Required<View>> | null
  elapsedTicks: number
}
type Artist = ((frame: ArtFrame, entity: PlacedEntity, placement?: Placement | null) => void) & {
  footingFrames?: readonly (readonly string[])[]
}

export interface RendererOptions {
  quality?: Quality
  reducedMotion?: boolean
  seed?: number
  palette?: Partial<Palette>
  markers?: boolean
  passage?: (action: Readonly<Action>, sim: Simulation) => Passage | undefined
  /** Override automatic tracking. Explicit setView positions take priority. */
  camera?: (frame: CameraFrame) => Pick<View, 'x' | 'y'>
  artists?: Record<string, Artist>
  /** Override a single actor by ID before looking up its kind. */
  entityArtists?: Record<string, Artist>
  /** Draw a single actor's light after the night overlay, replacing its default glow. */
  entityLights?: Record<string, Artist>
  /** Draw the plants of an ecology by species, in place of the built-in shrub. */
  flora?: Record<string, (frame: ArtFrame, plant: Plant) => void>
  /** Draw the animals of an ecology by species, in place of the built-in hare. */
  fauna?: Record<string, (frame: ArtFrame, animal: Animal) => void>
  hero?: (frame: ArtFrame) => void
  background?: (frame: ArtFrame) => void
  foreground?: (frame: ArtFrame) => void
}

function clamp(n: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, n))
}

function light(cache: ArtCache, p: Pixels, x: number, y: number, size: number) {
  cache.stamp(p, 'light' + size, x - size, y - size, 2 * size, 2 * size, (b) => {
    const cx = size - b.originX
    const cy = size - b.originY
    const g = b.ctx.createRadialGradient(cx, cy, 0, cx, cy, size)
    g.addColorStop(0, '#fffecf')
    g.addColorStop(0.25, '#ffbd5375')
    g.addColorStop(1, '#ff9e2900')
    b.ctx.fillStyle = g
    b.ctx.fillRect(-b.originX, -b.originY, size * 2, size * 2)
  })
}

function checkView(view: Pick<View, 'x' | 'y'>) {
  if (!(Math.abs(view.x) <= 2e9 && Math.abs(view.y) <= 2e9))
    throw new RangeError('Camera coordinates must be within two billion pixels of the origin')
}

function weather(p: Pixels, time: number, seed: number, high: boolean) {
  const { width, height } = p.ctx.canvas
  p.rect('#22345350', 0, 0, width, height)
  for (let i = 0; i < (high ? 115 : 32); i++) {
    const x = width - ((noise(i, seed) * width + time * 54) % width)
    const y = (noise(i, seed + 42) * height + time * (i % 2 ? 248 : 196)) % height
    p.rect('#c7faff80', x, y, 1, 3)
    p.rect('#c7faff80', x - 1, y + 3, 1, 3)
  }
}

function tidalWater(p: Pixels, line: number, time: number, c: Palette) {
  const { width, height } = p.ctx.canvas
  if (line >= height) return
  p.rect('#15395893', 0, line, width, height - line)
  for (let x = -4; x < width; x += 4) {
    const y = line + Math.round(1.5 * Math.sin(x / 13 + time * 2))
    p.rect(c.sea, x, y, 4, 5)
    if (Math.sin(x / 21 - time) > -0.3) p.rect(c.foam, x, y, 4)
  }
}

// Standing water tints whatever is in it, the swimmer included. Each column
// stops at the bed, so the banks of a pool stay dry.
function pool(p: Pixels, map: CompiledWorld, volume: Volume, view: Bounds, time: number, c: Palette) {
  const { bounds, region } = volume
  const left = Math.max(Math.ceil(bounds.left), view.left - 4)
  const right = Math.min(Math.ceil(bounds.right), view.right + 4)
  const bottom = Math.min(bounds.bottom, view.bottom)
  if (left >= right || bounds.top >= bottom) return
  const beds = map
    .surfacesIn(region, { left, right, top: bounds.top, bottom: bounds.bottom })
    .filter(({ style }) => !style || style === 'ground')
  const depth = (x: number) => {
    let floor = bottom
    for (const bed of beds)
      if (x >= bed.points[0][0] && x < bed.points.at(-1)![0])
        floor = Math.min(floor, Math.round(heightAt(bed, x)))
    return floor
  }
  for (let x = left; x < right;) {
    const floor = depth(x)
    let end = x + 1
    while (end < right && depth(end) === floor) end++
    if (floor > bounds.top) p.rect('#15395893', x, bounds.top, end - x, floor - bounds.top)
    x = end
  }
  for (let x = Math.floor(left / 4) * 4; x < right; x += 4) {
    const start = Math.max(x, left)
    const width = Math.min(x + 4, right) - start
    if (depth(start) <= bounds.top + 2) continue
    const y = bounds.top + Math.round(1.5 * Math.sin(x / 13 + time * 2))
    p.rect(c.sea, start, y, width, 3)
    if (Math.sin(x / 21 - time) > -0.3) p.rect(c.foam, start, y, width)
  }
}

/** Artist hooks get world coordinates. They cannot leak canvas state into another layer. */
function isolated(p: Pixels, paint: () => void) {
  p.ctx.save()
  try {
    paint()
  } finally {
    p.ctx.restore()
  }
}

export function createRenderer(canvas: Canvas, options: RendererOptions = {}) {
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw Error('Canvas 2D is unavailable')
  const p = new Pixels(context)
  const cache = new ArtCache()
  const transition = passageLayer(canvas)
  function travel(sim: Simulation, action: Action) {
    if (free || reduced || action.locked || !action.to || !options.passage) return
    transition.clear()
    const source = sim.map.entities.get(action.id)
    const effect = options.passage(action, sim)
    if (!source || !effect || camera.region !== source.region) return
    transition.start(action, effect, sim.tick, source.x - camera.x, source.y - camera.y - 16)
  }
  let placements = new WeakMap<PlacedEntity, Placement | null>()
  function placement(map: CompiledWorld, actor: PlacedEntity, paint?: Artist) {
    if (paint && !paint.footingFrames) return undefined
    if (actor.kind === 'npc' || actor.kind === 'wildlife') return null
    const known = placements.get(actor)
    if (known !== undefined) return known
    const plan = placeArt(map, actor, paint?.footingFrames)
    placements.set(actor, plan)
    return plan
  }
  const artists = new Map(Object.entries(options.artists ?? {}))
  const entityArtists = new Map(Object.entries(options.entityArtists ?? {}))
  const entityLights = new Map(Object.entries(options.entityLights ?? {}))
  let quality = options.quality ?? 'high'
  let reduced = !!options.reducedMotion
  let free: View | null = null
  let camera: Required<View> = { x: 0, y: 0, region: '' }
  let lastTick: number | undefined
  let cachedMap: CompiledWorld | undefined
  let cachedSize = ''
  let palette: Palette

  function clearScenery() {
    lastTick = undefined
    cachedMap = undefined
    cache.clear()
    placements = new WeakMap()
  }
  function draw(sim: Simulation) {
    const { player, map, environment } = sim
    const { width, height } = canvas
    if (!width || !height) return transition.clear()
    if (cachedMap !== map || (lastTick !== undefined && lastTick > sim.tick)) transition.clear()
    if (transition.departing(sim.tick)) return isolated(p, () => transition.draw(p, sim.tick, 0, 0))
    const id = free?.region ?? player.region
    const region = map.regions.get(id)
    if (!region) throw Error('Unknown camera region ' + id)
    const { left, top, right, bottom } = region.bounds
    const size = width + '/' + height
    if (cachedMap !== map || id !== camera.region || size !== cachedSize) {
      clearScenery()
      cachedMap = map
      cachedSize = size
      palette = { ...paletteFor(region.theme), ...options.palette }
    }
    const follow = Math.min(player.lastFloor, player.y + height * 0.45)
    const target = {
      x: clamp(player.x - width / 2, left, right - width),
      y: clamp(follow - height * 0.73, top, bottom - height),
      region: id,
    }
    const previous = lastTick === undefined || sim.tick < lastTick ? null : camera
    const view =
      free ??
      options.camera?.({
        target,
        sim,
        region,
        previous,
        elapsedTicks: previous ? sim.tick - lastTick! : 0,
      }) ??
      target
    checkView(view)
    const x = Math.round(view.x)
    const y = Math.round(view.y)
    const high = quality === 'high'
    const interior = region.kind === 'interior'
    cache.begin(width, height, high, interior, previous ? x - previous.x : 0)
    camera = { x, y, region: id }
    lastTick = free ? undefined : sim.tick
    const time = reduced ? 0 : sim.tick / 120
    const world = new Pixels(p.ctx, x, y)
    const life = sim.ecology?.sample(
      { left: x - 24, top: y - 24, right: x + width + 24, bottom: y + height + 24 },
      id,
    )
    const frame: ArtFrame = {
      pixels: world,
      sim,
      region,
      camera,
      palette,
      quality,
      time,
      ecology: life,
    }
    const seed = options.seed ?? map.world.seed
    const { hour, tide } = environment
    const naturalNight = hour < 6 || hour >= 18
    const night =
      naturalNight === environment.night
        ? clamp((Math.abs(hour - 12) - 5) / 2)
        : Number(environment.night)
    const rain = !interior && environment.weather === 'rain' ? clamp(environment.rainIntensity) : 0
    const actors = sim.actors(
      { left: x - 70, top: y - 15, right: x + width + 70, bottom: y + height + 170 },
      id,
    )
    const action = id === player.region ? sim.action() : null
    const ctx = p.ctx
    ctx.imageSmoothingEnabled = false
    if (interior) {
      room(
        p,
        cache,
        palette,
        x,
        y,
        Math.round(bottom - 70),
        (region.backdrop ?? 'cabin') as Interior,
        seed,
      )
    } else {
      const backdrop = (region.backdrop ?? 'lake') as Backdrop
      const water = waters[backdrop]
      const horizon = Math.round(height * 0.56 - (water === 'open' ? (tide - 0.5) * 12 : 0))
      vista(
        { p, strips: cache, c: palette, seed, cx: x, horizon, time, hour, high, night },
        backdrop,
        region.theme === 'forest',
      )
      if (water !== 'none') tidalWater(p, bottom - y - 35 - Math.round(tide * 24), time, palette)
    }
    if (options.background) isolated(p, () => options.background!(frame))
    terrain(p, cache, map, region, palette, seed, x, y, high)
    const seen = { left: x, top: y, right: x + width, bottom: y + height }
    isolated(p, () => {
      if (life) {
        if (!interior && life.climate.snow > 0.04) snowcap(world, map, id, seen, life.climate.snow, seed)
        prints(world, life.tracks)
        for (const plant of life.flora) {
          const paint = options.flora?.[plant.species]
          if (paint) isolated(p, () => paint(frame, plant))
          else shrub(world, palette, plant)
        }
      }
      for (const actor of actors) {
        const paint = entityArtists.get(actor.id) ?? artists.get(actor.kind)
        const plan = placement(map, actor, paint)
        if (paint) isolated(p, () => paint(frame, actor, plan))
        else landmark(world, palette, actor, time, interior, seed, cache, plan)
      }
      for (const animal of life?.fauna ?? []) {
        const paint = options.fauna?.[animal.species]
        if (paint) isolated(p, () => paint(frame, animal))
        else critter(world, animal, time)
      }
      if (night > 0 && night < 1) {
        ctx.globalAlpha = Math.sin(Math.PI * night) * 0.3
        p.rect('#f67753', 0, 0, width, height)
      }
      if (night > 0) {
        ctx.globalAlpha = night * (interior ? 0.28 : 0.63)
        if (interior) p.rect('#0e0c3d', 0, 0, width, height)
        else {
          const shade = ctx.createLinearGradient(0, height * 0.12, 0, height * 0.33)
          shade.addColorStop(0, '#0e0c3d00')
          shade.addColorStop(1, '#0e0c3d')
          ctx.fillStyle = shade
          ctx.fillRect(0, 0, width, height)
        }
      }
      ctx.globalAlpha = 1
      if (night || entityLights.size)
        for (const actor of actors) {
          const glow = entityLights.get(actor.id)
          if (glow) {
            isolated(p, () => glow(frame, actor, placements.get(actor)))
            continue
          }
          if (!night || entityArtists.has(actor.id) || artists.has(actor.kind)) continue
          ctx.globalAlpha = night
          const base = placements.get(actor)?.level ?? actor.y
          const tower = actor.kind === 'tower' || actor.kind === 'beacon'
          if (tower || actor.kind === 'lamp')
            light(cache, p, actor.x - x, base - y - (tower ? 108 : 40), tower ? 49 : 28)
          if (actor.kind === 'house' || (actor.kind === 'door' && !interior))
            light(cache, p, actor.x - x, base - y - 57, 23)
          if (actor.kind === 'pickup') light(cache, p, actor.x - x, actor.y - y - 16, 11)
          if (actor.kind === 'campfire') light(cache, p, actor.x - x, base - y - 10, 34)
          ctx.globalAlpha = 1
        }
      if (id === player.region) {
        if (options.hero) isolated(p, () => options.hero!(frame))
        else hero(world, sim, reduced ? 0 : sim.tick)
      }
      for (const volume of map.volumesIn(id, seen))
        if (volume.kind === 'water') pool(world, map, volume, seen, time, palette)
      if (high && !interior && y + height >= bottom - 36) {
        cache.paint(p, 'plants', Math.round(x * 1.25), bottom - y - 40, 40, (b, l, r) =>
          undergrowth(b, palette, l, r, seed),
        )
      }
      if (options.foreground) isolated(p, () => options.foreground!(frame))
      if (rain) {
        ctx.globalAlpha = rain
        weather(p, time, seed, high)
        ctx.globalAlpha = 1
      }
      if (life && !interior && life.climate.snowIntensity > 0) snowfall(p, life, time, seed, high)
      if (options.markers !== false)
        for (const actor of actors) {
          const near = action?.id === actor.id
          if (
            near ||
            actor.label ||
            actor.grants?.length ||
            actor.kind === 'pickup' ||
            actor.kind === 'checkpoint' ||
            map.connections(actor.id).length
          )
            marker(world, actor, near, near && !!action?.locked, time, placements.get(actor)?.level)
        }
      // An ecology prompt points at the plant, animal or habitat it would tend.
      if (action?.ecology && life && options.markers !== false) {
        const { id } = action
        const target = [...life.flora, ...life.fauna, ...life.habitats].find((item) => item.id === id)
        if (target) marker(world, target, true, false, time, target.y + 14)
      }
    })
    if (options.passage) isolated(p, () => transition.draw(p, sim.tick, player.x - x, player.y - y - 16))
  }

  function invalidate() {
    transition.clear()
    clearScenery()
  }
  return {
    travel,
    cancelTravel: transition.clear,
    draw,
    stats: () => cache.stats(),
    get camera(): Readonly<Required<View>> {
      return camera
    },
    setView(view: View | null) {
      if (view) checkView(view)
      transition.clear()
      free = view && { ...view }
    },
    worldToScreen(x: number, y: number) {
      return { x: x - camera.x, y: y - camera.y }
    },
    screenToWorld(x: number, y: number) {
      return { x: x + camera.x, y: y + camera.y }
    },
    setQuality(value: Quality) {
      if (quality !== value) cache.clearEffects()
      quality = value
    },
    setReducedMotion(value: boolean) {
      if (value) transition.clear()
      reduced = value
    },
    invalidate,
    dispose: invalidate,
  }
}
