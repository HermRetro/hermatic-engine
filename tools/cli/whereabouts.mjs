// Room round a region for what flies over it.
const sky = 400

/** The story's people with an entity to stand for them, in the order they are written. */
export const cast = (story) => (story?.characters ?? []).filter(({ actor }) => actor !== undefined)

/** Everything alive in a region at this moment. */
export function lifeIn(sim, region) {
  const { left, top, right, bottom } = sim.map.regions.get(region).bounds
  const wide = { left: left - sky, top: top - sky, right: right + sky, bottom: bottom + sky }
  return sim.ecology?.sample(wide, region)
}

/** Where a person, an animal or any other entity is right now, in whichever region its day has taken it, or null while it is out of sight. */
export function whereabouts(sim, id) {
  const home = sim.map.entities.get(id)
  const near = (region) => {
    if (home)
      return sim.actors(sim.map.regions.get(region).bounds, region).find((entity) => entity.id === id)
    const animal = lifeIn(sim, region)?.fauna.find((animal) => animal.id === id)
    return animal && { ...animal, region }
  }
  const regions = [...sim.map.regions.keys()]
  if (home) regions.unshift(home.region)
  for (const region of regions) {
    const found = near(region)
    if (found) return found
  }
  return null
}
