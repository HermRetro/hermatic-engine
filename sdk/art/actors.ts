import type { Simulation } from '../simulation/index.ts'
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
  k: '#241e3a',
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

export function hero(p: Pixels, sim: Simulation, tick: number) {
  const player = sim.player
  const x = Math.round(player.x)
  const y = Math.round(player.y)
  const airborne = player.ground === null
  const moving = Math.abs(player.vx) > 1
  const stride = airborne ? 2 : moving ? frameAt([0, 1, 2, 3], tick, 7) : 0
  const bob = moving ? stride % 2 : Math.floor(tick / 99) % 2
  if (!airborne) p.oval('#211d365b', x, y, 9, 2)
  const end = x - player.dir * (moving ? 14 : 10)
  const flutter = Math.round(Math.sin(tick / 12) * 2)
  p.line('#79233a', x, y - 10, end, y - 10 + flutter)
  p.line('#ff463e', x, y - 11, end, y - 11 + flutter)
  p.line('#ff7641', x, y - 12, end, y - 12 + flutter)
  p.sprite(boots[stride], hood, x - 6, y - 4, player.dir < 0)
  p.sprite(coat, hood, x - 6, y - 20 + bob, player.dir < 0)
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
