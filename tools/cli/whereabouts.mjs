/** The story's people with an entity to stand for them, in the order they are written. */
export const cast = (story) => (story?.characters ?? []).filter(({ actor }) => actor !== undefined)

/** Where an entity is right now, in whichever region its day has taken it, or null while it is out of sight. */
export function whereabouts(sim, id) {
  const home = sim.map.entities.get(id)
  if (!home) return null
  const near = (region) =>
    sim.actors(sim.map.regions.get(region).bounds, region).find((entity) => entity.id === id)
  const here = near(home.region)
  if (here) return here
  for (const region of sim.map.regions.keys())
    if (region !== home.region) {
      const found = near(region)
      if (found) return found
    }
  return null
}
