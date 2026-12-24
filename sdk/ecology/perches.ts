import { chimneys } from '../art/buildings.ts'
import { Gallery } from '../art/kinds.ts'
import { palettes } from '../art/palette.ts'
import { Setting } from '../art/setting.ts'
import { authored, depthOf } from '../world/traits.ts'
import type { CompiledWorld, PlacedEntity } from '../world/types.ts'

/** A place to stand on top of something. */
export interface Perch {
  x: number
  y: number
  on: string
}

/** Things whose top moves, burns, is taken away or opens. */
const unfit = new Set([
  ...['spawn', 'habitat', 'npc', 'wildlife', 'pickup', 'crystal', 'flag', 'checkpoint'],
  ...['campfire', 'windmill', 'portal', 'flower', 'mushroom', 'cactus', 'entrance', 'bridge', 'tent'],
])
/** A pennant flies above this height of a tower. */
const parapets: Record<string, number> = { tower: 137, beacon: 137 }
/** Columns to either side of a bird, how much they may slope, and how far apart two birds sit. */
const feet = 2
const slope = 5
const elbow = 12
/** A crown is wide enough for birds on its shoulders too, where the leaves are thick and close to level. */
const branches = 4
const shoulder = { reach: 5, slope: 2, depth: 8 }
/** Smoke rises for this many columns to either side of the middle of a chimney. */
const flue = 10

/** Whether birds settle on something without being told to. */
export const inviting = (entity: PlacedEntity) => !unfit.has(entity.kind) && depthOf(entity) === 1

/** Finds where birds can stand on an entity, from the shape of its art. Nobody sits on a chimney. */
export function percher(map: CompiledWorld) {
  // Compiling the pictures of a world can wait for the first bird.
  let known: { setting: Setting; perches: WeakMap<PlacedEntity, Perch[]> } | undefined
  function scene() {
    if (known) return known
    const gallery = new Gallery(map.world)
    const setting = new Setting(
      map,
      palettes.coast,
      map.world.seed,
      (entity) => (authored(entity)?.sprite ?? gallery.picture(entity))?.frames,
    )
    return (known = { setting, perches: new WeakMap() })
  }

  // The top of each column, or 0 where there is smoke or something thin goes on past the parapet.
  function skyline(setting: Setting, entity: PlacedEntity, left: number, right: number) {
    const shape = setting.shape(entity)
    const cap = parapets[entity.kind] ?? shape.height
    const look = setting.variant(entity) ?? entity.kind
    const stack = Object.hasOwn(chimneys, look) ? chimneys[look][0] : Infinity
    return Array.from({ length: right - left + 1 }, (_, i) => {
      const dx = left + i
      if (Math.abs(dx - stack) <= flue || shape.at(dx, cap + 1)) return 0
      let up = cap
      while (up > 0 && !shape.at(dx, up)) up--
      return up
    })
  }

  /** The top of its art, with room for a bird, or for a few of them on a level one. */
  function tops(entity: PlacedEntity): Perch[] {
    const { setting, perches: all } = scene()
    const found = all.get(entity)
    if (found) return found
    const [left, right] = setting.shape(entity).span
    const ups = skyline(setting, entity, left, right)
    const holds = (i: number) =>
      ups[i] > 0 &&
      ups.slice(Math.max(0, i - feet), i + feet + 1).every((top) => Math.abs(top - ups[i]) <= slope) &&
      i >= feet &&
      i + feet < ups.length
    const fit = ups.flatMap((_, i) => (holds(i) ? [i] : []))
    const top = Math.max(0, ...fit.map((i) => ups[i]))
    const perches: Perch[] = []
    if (top && !unfit.has(entity.kind)) {
      let from = 0
      let to = -1
      for (let i = 0; i < ups.length; i++) {
        let end = i
        while (fit.includes(end) && ups[end] === top) end++
        if (end - i > to - from + 1) [from, to] = [i, end - 1]
        i = Math.max(i, end)
      }
      const level = setting.place(entity)?.level ?? Math.round(entity.y)
      const places = Math.min(3, 1 + Math.floor((to - from) / elbow))
      const middle = Math.round(entity.x) + left + (from + to) / 2
      for (let i = 0; i < places; i++) {
        const x = Math.round(middle + (i - (places - 1) / 2) * elbow)
        perches.push({ x, y: level - top, on: entity.id })
      }
      const shape = setting.shape(entity)
      const leafy = (i: number) =>
        i >= shoulder.reach &&
        i + shoulder.reach < ups.length &&
        shape.at(left + i, ups[i] - shoulder.depth) &&
        ups
          .slice(i - shoulder.reach, i + shoulder.reach + 1)
          .every((up) => Math.abs(up - ups[i]) <= shoulder.slope)
      const shoulders = entity.kind === 'tree' ? fit.filter(leafy) : []
      for (const i of shoulders.sort((a, b) => ups[b] - ups[a])) {
        if (perches.length >= branches) break
        const x = Math.round(entity.x) + left + i
        if (perches.every((perch) => Math.abs(perch.x - x) >= elbow))
          perches.push({ x, y: level - ups[i], on: entity.id })
      }
    }
    all.set(entity, perches)
    return perches
  }

  return { map, tops, height: (entity: PlacedEntity) => scene().setting.shape(entity).height }
}
