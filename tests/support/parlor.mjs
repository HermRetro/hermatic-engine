import { chamber } from './interiors.mjs'

/** A cat that lives by the hearth. */
export const ecology = {
  habitats: [{ id: 'basket' }],
  fauna: [{ id: 'tib', species: 'cat', home: 'basket' }],
}

/** A furnished room with a cat in it. */
export function parlor() {
  const world = chamber('timber')
  world.entities.push({ id: 'basket', kind: 'habitat', surface: 'floor', x: 190, radius: 60 })
  return world
}
