import { heightAt, spatialIndex } from './spatial.ts'
import type { CompiledWorld, PlacedEntity, Region, Surface, World } from './types.ts'

export function linkIndex(world: World) {
  const exits = new Map<string, string[]>()
  function connect(from: string, to: string) {
    if (!exits.has(from)) exits.set(from, [])
    exits.get(from)!.push(to)
  }
  for (const { from, to, bidirectional } of world.links) {
    connect(from, to)
    if (bidirectional) connect(to, from)
  }
  return exits
}

/** Fast path for shipping data already checked at build time. */
export function buildWorld(world: World): CompiledWorld {
  return assemble(
    world,
    new Map(world.regions.map((r) => [r.id, r])),
    new Map(world.surfaces.map((s) => [s.id, s])),
    linkIndex(world),
  )
}

export function assemble(
  world: World,
  regions: Map<string, Region>,
  surfaces: Map<string, Surface>,
  exits: Map<string, string[]>,
): CompiledWorld {
  const entities = new Map<string, PlacedEntity>()
  for (const entity of world.entities) {
    const surface = surfaces.get(entity.surface)!
    entities.set(entity.id, { ...entity, region: surface.region, y: heightAt(surface, entity.x) })
  }
  const none: readonly string[] = Object.freeze([])
  for (const ids of exits.values()) Object.freeze(ids)
  return {
    world,
    regions,
    surfaces,
    entities,
    volumes: new Map(world.volumes?.map((v) => [v.id, v])),
    ...spatialIndex(world.surfaces, entities.values(), world.volumes),
    connections: (id) => exits.get(id) ?? none,
  }
}
