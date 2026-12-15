import { terrainPhysics } from '../../engine/physics/terrain.js'
import { floorAt, nearest, paths } from './atlas.js'
import { places } from './interiors/places.js'
import { sanctuaries } from './nature/secrets.js'

export const moveOnTerrain = terrainPhysics({
  floorAt,
  nearest,
  paths,
  places: [...places, ...sanctuaries],
})
