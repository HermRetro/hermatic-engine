import { settle, snowInks } from './snow.ts'
import type { Animal, Disturbance, Plant, Track } from '../ecology/types.ts'
import { heightAt, type Body, type Bounds, type CompiledWorld } from '../world/index.ts'
import { limits } from '../simulation/disturbances.ts'
import { natures, type Kin } from '../world/species.ts'
import { poolsIn } from '../world/traits.ts'
import type { ArtCache } from './cache.ts'
import { creature, type CreaturePose } from './creatures.ts'
import type { Ground } from './footing.ts'
import type { Light } from './light.ts'
import type { Palette } from './palette.ts'
import { noise, Pixels } from './pixels.ts'

const bush = [
  '......kkkkk.......',
  '....kkglggkkkk....',
  '..kkglgggbgglgkk..',
  '.kglggbgglgggggbk.',
  'kglgggggggbglgggdk',
  'kggbglggdggggdggdk',
  'kdggggdgggbggdgddk',
  '.kdgdggbgdggddgdk.',
  '..kddgdddgdddddk..',
  '...kkkdkkskkdkk...',
  '......k.ksk.k.....',
]
const twigs = [
  '..s.....s.....s...',
  '...s...s..s..s....',
  '.s..s..s.s..s..s..',
  '..s.ss.ss.ss.s....',
  '...ss.sssss.ss....',
  '.....ssskss.......',
  '.......kssk.......',
  '.......kssk.......',
]
const outline = '#1c2733'
const blossom = '#ffe4ef'
const berry = '#e0344d'
const dry = { k: outline, g: '#8f8150', l: '#ab9a62', d: '#6d5f3e', s: '#4a3a2c', b: '#8f8150' }

/** A shrub that flowers, fruits, is picked bare of berries, drops its leaves or wilts, and carries deep snow. */
export function shrub(p: Pixels, c: Palette, { x, y, stage }: Plant, snowed = false) {
  const spot = stage === 'bloom' ? blossom : stage === 'fruit' ? berry : c.leaf
  const ink =
    stage === 'wilted' ? dry : { k: outline, g: c.leaf, l: c.grass, d: c.moss, s: c.soil, b: spot }
  const rows = stage === 'dormant' ? twigs : bush
  const [left, top] = [Math.round(x) - 9, Math.round(y) - rows.length]
  const paint = (p: Pixels) => p.sprite(rows, ink, left, top)
  paint(p)
  if (snowed) settle(p, left, top, rows[0].length, rows.length, paint)
}

const heart = ['r.r', 'rrr', '.r.']

/** How long an animal keeps to one way of standing about, in ticks. */
const spell = 420

/** What an animal is drawn doing. Whatever is not here has a picture of its own name. */
const poses: Partial<Record<Animal['activity'], CreaturePose>> = {
  rest: 'sleep',
  forage: 'eat',
  approach: 'walk',
  greet: 'idle',
  alert: 'look',
  fly: 'flap',
  flee: 'run',
}

/** The picture of an animal now. One at ease looks about and sits down now and then. */
function poseOf(
  { activity, leap, flown }: Wanderer,
  body: Body,
  seed: number,
  tick: number,
): CreaturePose {
  const { flies } = natures[body]
  if (flown !== undefined) {
    if (flown < 0.1) return 'takeoff'
    if (flown > 0.85) return 'land'
    // Broad wings carry a bird a while between beats.
    return body !== 'songbird' && (tick + seed) % 240 > 110 ? 'glide' : 'flap'
  }
  if (flies && activity === 'flee') return 'takeoff'
  if (leap) return 'run'
  if (activity !== 'idle' && activity !== 'perch') return poses[activity] ?? (activity as CreaturePose)
  const mood = noise(Math.floor((tick + seed) / spell), seed)
  if (mood < 0.25) return 'look'
  return activity === 'idle' && mood > 0.65 ? 'sit' : activity
}

/** What the art needs to know of an animal, wherever it comes from. */
type Wanderer = Pick<
  Animal,
  'id' | 'surface' | 'species' | 'x' | 'y' | 'dir' | 'activity' | 'on' | 'leap'
> &
  Partial<Pick<Animal, 'friendly' | 'flown'>>

/** Draw an animal where it is and return its open eyes. `kin` is its species, and `ground` what it stands on. */
export function critter(
  p: Pixels,
  cache: ArtCache,
  animal: Wanderer,
  { body, size, palette }: Kin,
  tick: number,
  ground: Ground,
) {
  const { id, x, dir, activity, friendly } = animal
  const seed = [...id].reduce((n, letter) => (n * 31 + letter.codePointAt(0)!) % 9973, 7)
  const level = ground(Math.round(x)) ?? Math.round(animal.y)
  const pose = poseOf(animal, body, seed, tick)
  const carried = !animal.leap && !['fly', 'swim'].includes(activity) && animal.flown === undefined
  const y = carried ? level : animal.y
  const eyes = creature(
    p,
    { body, pose, x, y, dir, size, palette, seed },
    tick,
    carried ? ground : undefined,
    cache,
  )
  if (activity === 'greet' && friendly) {
    const top = Math.min(y - 12, ...eyes.map(([, eye]) => eye - 7))
    p.sprite(heart, { r: '#ff6f7d' }, x - 1, top - Math.round(Math.sin(tick / 30)))
  }
  return eyes
}

const eyeshine: Partial<Record<Body, string>> = {
  cat: '#c9f59a',
  fox: '#c9f59a',
  deer: '#ffe9a8',
  owl: '#ffc65c',
}

/** Eyes that catch a lamp in the dark. */
export function shine(
  p: Pixels,
  body: Body,
  eyes: readonly (readonly [number, number])[],
  lights: readonly Light[],
) {
  for (const [x, y] of eyes)
    if (lights.some((light) => Math.hypot(light.x - x, light.y - y) < light.radius * 1.1))
      p.rect(eyeshine[body] ?? '#fff3bb', x, y)
}

export function prints(p: Pixels, tracks: readonly Track[]) {
  const { ctx } = p
  for (const { x, y, material, freshness } of tracks) {
    ctx.globalAlpha = Math.max(0.15, Math.min(1, freshness))
    p.rect(material === 'snow' ? '#8fa3bd' : '#3b2a25', x - 1, y - 1, 2)
  }
  ctx.globalAlpha = 1
}

/** Lay settled snow along the top of every surface in view. It thickens and evens out as cover builds. */
export function snowcap(
  p: Pixels,
  map: CompiledWorld,
  region: string,
  view: Bounds,
  cover: number,
  seed: number,
) {
  // Snow that falls on water melts, so the bed of a pool stays bare.
  const pools = poolsIn(map, region, view)
  for (const surface of map.surfacesIn(region, view)) {
    const left = Math.max(view.left, surface.points[0][0])
    const right = Math.min(view.right, surface.points.at(-1)![0])
    for (let x = Math.floor(left / 2) * 2; x < right; x += 2) {
      const patch = noise(x >> 1, seed + 311)
      // Thin cover is patchy. Deep cover hides the ground.
      if (patch > cover * 2.5) continue
      const depth = 1 + Math.round(cover * 2 + patch)
      const y = Math.round(heightAt(surface, x + 1))
      if (pools.some(({ bounds: b }) => x >= b.left && x < b.right && y > b.top)) continue
      p.rect(snowInks.lit, x, y - depth + 1, 2, depth)
      p.rect(snowInks.shade, x, y + 1, 2)
    }
  }
}

/**
 * What a foot or a wing has just done to the ground and the air. `litter` has the colors of what lies
 * loose at a place. Rings in water belong to the air's own.
 */
export function traces(
  p: Pixels,
  disturbances: readonly Disturbance[],
  tick: number,
  still: boolean,
  litter: (x: number, y: number) => readonly string[] | undefined,
) {
  for (const { kind, x, y, tick: from, dir = 1 } of disturbances) {
    const age = (tick - from) / limits[kind].ticks
    if (age < 0 || age >= 1) continue
    if (kind === 'print') {
      p.ctx.globalAlpha = 0.6 * (1 - age)
      p.rect('#2a2438', x - 1, y - 1, 3)
      p.rect('#2a2438', x + dir * 2, y - 1)
      p.ctx.globalAlpha = 1
    } else if (kind === 'flush' && !still) {
      const colors = litter(x, y)
      if (!colors) continue
      const fall = Math.min(1, age * 2.4)
      for (let i = 0; i < 3; i++) {
        const drift = Math.sin(fall * 9 + i * 2) * 4 * (1 - fall) + (i - 1) * 6
        p.rect(colors[i % 2], x + drift, y - 1 - (1 - fall) * (9 + i * 3), 2)
      }
    }
  }
}
