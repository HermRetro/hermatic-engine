import type { CompiledWorld } from '../world/types.ts'
import { resolver } from './actions.ts'
import { population } from './actors.ts'
import { calendar } from './environment.ts'
import { at, motion } from './motion.ts'
import { readSave, terrainStamp, tuningStamp } from './save.ts'
import type { Simulation, SimulationOptions } from './types.ts'

export { HZ } from './types.ts'
export type * from './types.ts'

export function createSimulation(map: CompiledWorld, options: SimulationOptions = {}): Simulation {
  const { environment, setHour, update, waitTicks } = calendar(
    map.world.seed,
    options.daySeconds,
    options.climate,
  )
  const { move, movement, settle } = motion(map, options.movement)
  let tick = 0
  let clock = setHour(options.hour ?? 8)
  let checkpoint = map.world.spawn
  const player = at(map.entities.get(checkpoint)!)
  settle(player)
  const flags = new Set<string>()
  const inventory = new Set<string>()
  const nearby = population(map, inventory)
  const resolve = resolver(map, options)
  const emit = options.onEvent
  const context = { player, flags, inventory, environment }

  function action() {
    if (!player.ground) return null
    return resolve(nearby(player.region, player.x, player.x, tick), context, checkpoint)
  }

  function respawn() {
    Object.assign(player, at(map.entities.get(checkpoint)!))
    settle(player)
  }

  return {
    map,
    player,
    flags,
    inventory,
    environment,
    action,
    get tick() {
      return tick
    },
    actors(bounds, region = player.region) {
      return nearby(region, bounds.left, bounds.right, tick, bounds)
    },
    setHour(hour) {
      clock = setHour(hour)
      emit?.({ type: 'hour', tick, hour: environment.hour })
    },
    step(input) {
      // Use the prompt at the start of the tick, even at a weather boundary
      // or if movement would take us outside the interaction radius.
      const wait = input.waitHours === undefined ? 0 : waitTicks(input.waitHours)
      const previousRegion = player.region
      const attempt = input.use ? action() : null
      const effect = attempt?.locked ? null : attempt
      update(clock + wait + 1)
      if (effect) {
        for (const key of effect.grants ?? []) flags.add(key)
        for (const item of effect.items ?? []) {
          inventory.add(item)
          flags.add(item)
        }
        if (map.entities.get(effect.id)!.kind === 'checkpoint') checkpoint = effect.id
      }
      let event: 'jump' | 'land' | 'respawn' | 'splash' | undefined
      if (effect?.to) {
        checkpoint = effect.to
        respawn()
      } else {
        const grounded = player.ground !== null
        const canJump = grounded || player.coyote > 0
        const dry = player.water === null
        move(player, input)
        if (player.y > map.regions.get(player.region)!.bounds.bottom) {
          respawn()
          event = 'respawn'
        } else if (dry && player.water !== null) event = 'splash'
        else if (!grounded && player.ground !== null) event = 'land'
        // Buoyancy also lifts a wader off the bed, which is no jump.
        else if (dry && canJump && !player.ground && player.vy < 0) event = 'jump'
      }
      tick++
      clock += wait + 1
      if (event) emit?.({ type: event, tick })
      if (previousRegion !== player.region)
        emit?.({ type: 'region', tick, from: previousRegion, to: player.region })
      return attempt
    },
    save() {
      return {
        version: 1,
        terrain: terrainStamp(map),
        tuning: tuningStamp(movement),
        world: map.world.id,
        seed: map.world.seed,
        tick,
        clock,
        checkpoint,
        player: { ...player },
        flags: [...flags],
        inventory: [...inventory],
      }
    },
    load(data) {
      const save = readSave(map, movement, options.migrateSave ? options.migrateSave(data) : data)
      update(save.clock)
      tick = save.tick
      clock = save.clock
      checkpoint = save.checkpoint
      Object.assign(player, save.player)
      settle(player)
      flags.clear()
      for (const key of save.flags) flags.add(key)
      inventory.clear()
      for (const key of save.inventory) inventory.add(key)
    },
  }
}
