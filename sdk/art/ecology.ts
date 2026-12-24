import type { Animal, EcologyFrame, Plant, Track } from '../ecology/types.ts'
import { heightAt, type Bounds, type CompiledWorld } from '../world/index.ts'
import { poolsIn } from '../world/traits.ts'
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

/** A shrub that flowers, fruits, is picked bare of berries, drops its leaves or wilts. */
export function shrub(p: Pixels, c: Palette, { x, y, stage }: Plant) {
  if (stage === 'dormant') return p.sprite(twigs, { k: outline, s: c.soil }, x - 9, y - 8)
  const spot = stage === 'bloom' ? blossom : stage === 'fruit' ? berry : c.leaf
  const ink =
    stage === 'wilted' ? dry : { k: outline, g: c.leaf, l: c.grass, d: c.moss, s: c.soil, b: spot }
  p.sprite(bush, ink, x - 9, y - 11)
}

const sitting = [
  '.......w.w.',
  '.......w.w.',
  '.......wwr.',
  '..wwwwwwww.',
  '.wwwwwwwkw.',
  'wwwwwwwwww.',
  '..sswssw...',
]
const grazing = [
  '...........',
  '...........',
  '......ww...',
  '..wwwwwwrw.',
  '.wwwwwwwwww',
  'wwwwwwwwwkw',
  '..sswssw.ww',
]
const curled = [
  '...........',
  '...........',
  '...........',
  '...wwwww...',
  '.wwwwwwwrw.',
  'wwwwwwwwwww',
  '.sswwwwwss.',
]
const heart = ['r.r', 'rrr', '.r.']
const fur = { w: '#fff3ce', k: '#271d34', s: '#c9957c', r: '#f59379' }

/** A small animal that hops, grazes, curls up asleep and warms to a friend. */
export function critter(p: Pixels, { x, y, dir, activity, friendly }: Animal, time: number) {
  const pose =
    activity === 'rest' ? curled : activity === 'forage' || activity === 'drink' ? grazing : sitting
  const hop = activity === 'walk' ? Math.max(0, Math.sin(time * 9) * 3) : 0
  p.sprite(pose, fur, x - 5, y - 7 - hop, dir < 0)
  if (activity === 'greet' && friendly)
    p.sprite(heart, { r: '#ff6f7d' }, x - 1, y - 13 - Math.round(Math.sin(time * 4)))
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
      p.rect('#f3f9ff', x, y - depth + 1, 2, depth)
      p.rect('#c9d8ea', x, y + 1, 2)
    }
  }
}

export function snowfall(p: Pixels, frame: EcologyFrame, time: number, seed: number, high: boolean) {
  const { width, height } = p.ctx.canvas
  const { snowIntensity, wind } = frame.climate
  const flakes = Math.round((high ? 110 : 30) * (0.35 + 0.65 * snowIntensity))
  for (let i = 0; i < flakes; i++) {
    const sway = Math.sin(time * 1.3 + i) * 4
    const drift = time * (10 + wind * 34)
    const x = (((noise(i, seed + 5) * width + drift + sway) % width) + width) % width
    const y = (noise(i, seed + 77) * height + time * (22 + (i % 3) * 9)) % height
    const size = i % 5 ? 1 : 2
    p.rect(i % 3 ? '#f3f9ff' : '#d5e4f5', x, y, size, size)
  }
}
