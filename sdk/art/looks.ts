import type { Entity } from '../world/types.ts'
import { authored } from '../world/traits.ts'

/** The build of a person. Each has a height and width of its own. */
export const bodies = ['slim', 'stout', 'tall', 'child', 'elder'] as const
/** Hair. `beard` is short hair with a full beard. */
export const hairs = ['short', 'bob', 'long', 'curly', 'bun', 'tail', 'beard', 'bald'] as const
export const outfits = ['tunic', 'vest', 'coat', 'dress', 'apron', 'robe', 'overalls', 'cloak'] as const
export const hats = ['cap', 'straw', 'brim', 'hood', 'knit', 'kerchief', 'tophat'] as const
/** Things a person carries in the hand between jobs. A job that needs a tool of its own takes its place. */
export const props = [
  'lantern',
  'staff',
  'basket',
  'broom',
  'rod',
  'hammer',
  'axe',
  'book',
  'mug',
  'bucket',
  'sack',
  'lute',
] as const
/** Activities with a pose of their own. Any other stands. */
export const activities = [
  'stand',
  'sit',
  'sleep',
  'fish',
  'mend',
  'sweep',
  'cook',
  'serve',
  'read',
  'play-music',
  'lean',
  'carry',
  'chop',
  'tend',
  'paint',
  'wave',
] as const

export type Body = (typeof bodies)[number]
export type Hair = (typeof hairs)[number]
export type Outfit = (typeof outfits)[number]
export type Hat = (typeof hats)[number]
export type Prop = (typeof props)[number]
export type Activity = (typeof activities)[number]

/** The colors of a look, each as #RRGGBB. */
export interface Dyes {
  skin: string
  hair: string
  top: string
  bottom: string
  accent: string
}

export interface Look {
  body: Body
  hair: Hair
  outfit: Outfit
  hat?: Hat
  prop?: Prop
  palette?: Partial<Dyes>
}

/** A look in full, or a number that picks one. */
export type LookChoice = Look | { seed: number }

const skins = ['#ffd9a8', '#f3b983', '#d98f63', '#b06a4c', '#94553f', '#7a4740']
const locks = ['#4a2b33', '#8a4a35', '#d98a3d', '#f0c25e', '#b8433a', '#332a4a']
const greys = ['#d9d0cf', '#a59fb0', '#fff5d9']
const cloth = [
  '#4a9392',
  '#c2483f',
  '#efa855',
  '#6c91af',
  '#8e495d',
  '#6b8a4b',
  '#c5b6b1',
  '#7a5a96',
  '#e17c50',
]
const trousers = ['#3c405e', '#603449', '#30546a', '#5b4a3f']

// Every table is walked in steps that share no factor, so seeds side by side
// never agree on a build, an outfit or a hat.
const builds: readonly Body[] = [
  'slim',
  'stout',
  'tall',
  'elder',
  'slim',
  'child',
  'stout',
  'tall',
  'elder',
]
const headwear = [undefined, ...hats.slice(0, 3), undefined, ...hats.slice(3)]
const pick = <T>(list: readonly T[], at: number) => list[at % list.length]

/** The look a seed stands for. Seeds next to each other differ in build and outfit, and mostly in hat. */
export function lookFrom(seed: number): Look {
  const n = Number.isFinite(seed) ? Math.abs(Math.floor(seed)) : 0
  const body = pick(builds, n)
  const hat = pick(headwear, n * 5 + Math.floor(n / 9))
  return {
    body,
    hair: pick(hairs, n * 3),
    outfit: pick(outfits, n * 5 + Math.floor(n / 72)),
    ...(hat && { hat }),
    palette: {
      skin: pick(skins, n * 5 + 1),
      hair: pick(body === 'elder' ? greys : locks, n),
      top: pick(cloth, n * 2),
      bottom: pick(trousers, n * 3),
      accent: pick(cloth, n * 4 + 3),
    },
  }
}

/** The sailor every villager was before looks. */
const sailor: Look = {
  body: 'slim',
  hair: 'short',
  outfit: 'coat',
  hat: 'brim',
  palette: { skin: '#ffcd8d', hair: '#4a3a4d', top: '#6c91af', bottom: '#3c405e', accent: '#57aeac' },
}

const plain: Dyes = {
  skin: skins[1],
  hair: locks[0],
  top: cloth[0],
  bottom: trousers[0],
  accent: cloth[2],
}

export type Dressed = Look & { palette: Dyes }
const dressed = new WeakMap<object, Dressed>()

const known = <T extends string>(names: readonly T[], name: unknown): T | undefined =>
  names.find((item) => item === name)

/** The look an entity gives itself, with everything it leaves out filled in. The map is read as written, checked or not. */
export function lookOf(entity: Entity): Dressed {
  const given: LookChoice | undefined = authored(entity)?.look
  const choice = given && typeof given === 'object' ? given : sailor
  let look = dressed.get(choice)
  if (!look) {
    const full = 'seed' in choice ? lookFrom(choice.seed) : choice
    look = {
      body: known(bodies, full.body) ?? 'slim',
      hair: known(hairs, full.hair) ?? 'short',
      outfit: known(outfits, full.outfit) ?? 'tunic',
      hat: known(hats, full.hat),
      prop: known(props, full.prop),
      palette: { ...plain, ...full.palette },
    }
    dressed.set(choice, look)
  }
  return look
}

/** The pose an activity takes. */
export const activityOf = (name?: string): Activity => known(activities, name) ?? 'stand'
