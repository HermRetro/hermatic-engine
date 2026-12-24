import type { Simulation } from '../simulation/index.ts'
import type { HeroArt, HeroPose } from '../authoring/build.ts'
import { heroSprite } from '../authoring/kinds.ts'
import { inksOf } from './kinds.ts'
import type { Palette } from './palette.ts'
import { frameAt, Pixels } from './pixels.ts'

const coat = [
  '....kkkkk....',
  '...kwwwwwk...',
  '..kwhhhhwhk..',
  '..khhhhhhhhk.',
  '.khhhkkkkkkk.',
  '.khhksstttk..',
  '.khhksstktk..',
  '.khhksstttk..',
  '..krrrkkkkrk.',
  '..krroooork..',
  '..kdbbbwwk...',
  '.kadkbbhhk...',
  '.kadkhhbhdk..',
  '.kddksgbbbk..',
  '..kkkbbbdkk..',
  '...kdddddk...',
]
const boots = [
  ['...kddkddk...', '...kddkddk...', '...ksskkssk..', '...kkkkkkkk..'],
  ['...kddkddk...', '..kddk.kddk..', '..ksk..kssk..', '..kkk..kkkk..'],
  ['..kddkkdddk..', '.kddk..kkddk.', 'kssk.....kssk', 'kkk......kkkk'],
  ['...kddkddk...', '...kddkddk...', '...ksk.kssk..', '.......kkkk..'],
]
const hood = {
  k: '#242038',
  s: '#be6b4e',
  t: '#ffcd8d',
  r: '#d22e3e',
  o: '#ff7641',
  w: '#fff4b7',
  h: '#eaa752',
  b: '#48808d',
  d: '#3c405e',
  a: '#984941',
  g: '#ffc656',
}
const sailor = { ...hood, h: '#6c91af', w: '#bad0cb', b: '#8e495d', r: '#335172', o: '#57aeac' }

// Feet tuck on the way up, reach on the way down and spread to absorb a landing.
const tucked = ['...kddkddk...', '...ksskssk...', '...kkkkkkk...']
const braced = ['..kddk.kddk..', '.kssk...kssk.', '.kkkk...kkkk.']

export function hero(p: Pixels, sim: Simulation, tick: number) {
  const player = sim.player
  const x = Math.round(player.x)
  const y = Math.round(player.y)
  const airborne = player.ground === null
  const swimming = airborne && !!player.water
  const rising = airborne && !swimming && player.vy < 0
  const landed = !airborne && player.landing > 0
  const moving = Math.abs(player.vx) > 1
  // A swimmer kicks slowly instead of holding the leap.
  const stride = swimming
    ? frameAt([1, 2, 3, 2], tick, 18)
    : airborne
      ? 2
      : moving
        ? frameAt([0, 1, 2, 3], tick, 7)
        : 0
  const bob = landed ? 2 : moving ? stride % 2 : Math.floor(tick / 99) % 2
  if (!airborne) p.oval('#211d365b', x, y, landed ? 11 : 9, 2)
  const end = x - player.dir * (moving ? 14 : 10)
  // The scarf trails behind the motion, so it hangs low in a rise and lifts in a fall.
  const trail = airborne && !swimming ? Math.max(-6, Math.min(6, Math.round(-player.vy / 40))) : 0
  const flutter = Math.round(Math.sin(tick / 12) * 2) + trail
  p.line('#79233a', x, y - 10, end, y - 10 + flutter)
  p.line('#ff463e', x, y - 11, end, y - 11 + flutter)
  p.line('#ff7641', x, y - 12, end, y - 12 + flutter)
  if (rising) p.sprite(tucked, hood, x - 6, y - 5, player.dir < 0)
  else if (landed) p.sprite(braced, hood, x - 6, y - 3, player.dir < 0)
  else p.sprite(boots[stride], hood, x - 6, y - 4, player.dir < 0)
  p.sprite(coat, hood, x - 6, y - 20 + bob, player.dir < 0)
}

/** The light line around the hero, as World 4-04 draws it. */
export const heroOutline = '#fff3ce'

function poseOf({ player }: Simulation, reaching: boolean): HeroPose {
  if (player.ground === null) return player.water ? 'swim' : player.vy < 0 ? 'jump' : 'fall'
  if (player.landing > 0) return 'land'
  if (Math.abs(player.vx) > 1) return 'run'
  return reaching ? 'reach' : 'idle'
}

/** Draw a hero from world data, standing on the middle of its bottom row. */
export function figure(
  p: Pixels,
  c: Palette,
  art: HeroArt,
  sim: Simulation,
  tick: number,
  reaching: boolean,
) {
  const { player } = sim
  const sprite = heroSprite(art, poseOf(sim, reaching))
  const rows = frameAt(sprite.frames, tick, sprite.ticks ?? 12)
  const x = Math.round(player.x)
  const y = Math.round(player.y)
  if (player.ground !== null) p.oval('#211d365b', x, y, Math.max(3, Math.round(rows[0].length * 0.4)), 2)
  p.sprite(rows, inksOf(sprite, c), x - Math.floor(rows[0].length / 2), y - rows.length, player.dir < 0)
}

export function villager(p: Pixels, x: number, y: number, time: number, dir = -1) {
  p.sprite(boots[0], sailor, x - 6, y - 4, dir < 0)
  p.sprite(coat, sailor, x - 6, y - 20 + (Math.floor(time * 1.4) % 2), dir < 0)
  p.rect('#242038', x - 9, y - 17, 17, 2)
  p.rect('#2d3048', x - 5, y - 23, 10, 6)
  p.rect('#fbb663', x - 5, y - 20, 10, 2)
}

const rabbit = [
  '.......w.w.',
  '.......w.w.',
  '.......wwr.',
  '..wwwwwwww.',
  '.wwwwwwwkw.',
  'wwwwwwwwww.',
  '..sswssw...',
]
export function wildlife(p: Pixels, x: number, y: number, time: number, dir = 1) {
  p.sprite(
    rabbit,
    { w: '#fff3ce', k: '#271d34', s: '#c9957c', r: '#f59379' },
    x - 5,
    y - 7 - Math.max(0, Math.sin(time * 5) * 3),
    dir < 0,
  )
}
