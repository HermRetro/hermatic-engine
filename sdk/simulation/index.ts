import type { CompiledWorld } from '../world/types.ts'
import { resolver } from './actions.ts'
import { population, readActors } from './actors.ts'
import { snowLine, type ConditionContext } from './conditions.ts'
import { calendar } from './environment.ts'
import { at, motion } from './motion.ts'
import { readSave, terrainStamp, tuningStamp } from './save.ts'
import { appearance } from './states.ts'
import { createEcology } from '../ecology/index.ts'
import { createStory } from '../story/index.ts'
import type { StoryCommand } from '../story/types.ts'
import type { ActorSave } from './actors.ts'
import type { Action, Input, Simulation, SimulationOptions } from './types.ts'

export { HZ } from './types.ts'
export { meets, type Condition, type ConditionContext } from './conditions.ts'
export type * from './types.ts'

const idle: Input = {}
const tending = { restore: 'Restore', harvest: 'Pick', feed: 'Feed' }

export function createSimulation(map: CompiledWorld, options: SimulationOptions = {}): Simulation {
  // A hidden habitat rests with everything that lives in it.
  const ecology =
    options.ecology && createEcology(map, options.ecology, (anchor) => look(anchor) !== null)
  const { environment, setHour, update, waitTicks } = calendar(
    map.world.seed,
    options.daySeconds,
    options.climate ?? ecology?.climate,
  )
  const { move, movement, settle } = motion(map, options.movement)
  let tick = 0
  let clock = setHour(options.hour ?? 8)
  let checkpoint = map.world.spawn
  const player = at(map.entities.get(checkpoint)!)
  settle(player)
  const flags = new Set<string>()
  const inventory = new Set<string>()
  const pauses = new Map<string, number>()
  const restored = new Set<string>()
  const habitats = new Set(options.ecology?.habitats?.map(({ id }) => id))
  const now: ConditionContext = {
    flags,
    items: inventory,
    restored,
    get hour() {
      return environment.hour
    },
    get weather() {
      return environment.weather
    },
    get night() {
      return environment.night
    },
    get season() {
      return ecology?.climate(environment).season
    },
    get snow() {
      return ecology ? ecology.climate(environment).snow > snowLine : environment.weather === 'snow'
    },
  }
  const look = appearance(map, now)
  const { nearby, distant, roams } = population(map, pauses, look)
  const resolve = resolver(map, options)
  const emit = options.onEvent
  const story = options.story && createStory(options.story)
  const opening = story?.save()
  const untouched = ecology?.save()
  const told = new Set<string>()
  let talking = false
  // The actor whose prompt opened the conversation stands still until it ends.
  let speaker: string | null = null
  const context = { player, flags, inventory, environment, story }

  // Story flags and carried items count as simulation flags, so an entity can require them.
  function reflect() {
    const { flags: raised, items, conversation } = story!.save()
    for (const key of told) {
      flags.delete(key)
      inventory.delete(key)
    }
    told.clear()
    for (const [key, count] of Object.entries(items)) {
      if (!count) continue
      inventory.add(key)
      raised.push(key)
    }
    for (const key of raised) {
      flags.add(key)
      told.add(key)
    }
    talking = conversation !== null
  }

  // Repaired story locations and habitats, for the states that wait on them.
  function mend() {
    restored.clear()
    for (const id of story?.save().restored ?? []) restored.add(id)
    for (const [id] of ecology?.save().changes ?? []) if (habitats.has(id)) restored.add(id)
  }

  // An entity's prompt comes first. Then the nearest habitat, plant or animal that needs tending.
  function action(): Action | null {
    if (!player.ground || talking) return null
    const near = resolve(nearby(player.region, player.x, player.x, tick), context, checkpoint)
    const care = near ? null : ecology?.action(self)
    return care ? { id: care.id, label: tending[care.kind], locked: false, ecology: care.kind } : near
  }

  function respawn() {
    Object.assign(player, at(map.entities.get(checkpoint)!))
    settle(player)
  }

  const self: Simulation = {
    map,
    player,
    flags,
    inventory,
    environment,
    story,
    ecology: ecology && { sample: (bounds, region) => ecology.sample(self, bounds, region) },
    action,
    get tick() {
      return tick
    },
    actors(bounds, region = player.region) {
      return nearby(region, bounds.left, bounds.right, tick, bounds)
    },
    scenery(bounds, region = player.region) {
      return distant(region, bounds)
    },
    setHour(hour) {
      clock = setHour(hour)
      emit?.({ type: 'hour', tick, hour: environment.hour })
    },
    step(input) {
      // Use the prompt at the start of the tick, even at a weather boundary
      // or if movement would take us outside the interaction radius.
      let command: StoryCommand | undefined
      if (talking) {
        // The player stands still while a conversation is open. Time still passes.
        if (input.choose !== undefined)
          command = { type: 'choose', ...story!.save().conversation!, choice: input.choose }
        else if (input.leave) command = { type: 'leave' }
        input = idle
      }
      const wait = input.waitHours === undefined ? 0 : waitTicks(input.waitHours)
      const previousRegion = player.region
      const attempt = input.use ? action() : null
      const effect = attempt?.locked ? null : attempt
      command ??= effect?.story
      // The story sees the same hour and weather as the prompt.
      const heard = command && story?.act(command, environment).ok
      if (heard) {
        reflect()
        if (effect?.story) speaker = talking && roams(effect.id) ? effect.id : null
        else if (!talking) speaker = null
      }
      if (effect?.ecology) ecology!.interact(self, effect.id)
      if (heard || effect?.ecology) mend()
      update(clock + wait + 1)
      if (effect) {
        for (const key of effect.grants ?? []) flags.add(key)
        for (const item of effect.items ?? []) {
          inventory.add(item)
          flags.add(item)
        }
        if (map.entities.get(effect.id)?.kind === 'checkpoint') checkpoint = effect.id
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
      if (speaker) pauses.set(speaker, (pauses.get(speaker) ?? 0) + 1)
      if (event) emit?.({ type: event, tick })
      if (previousRegion !== player.region)
        emit?.({ type: 'region', tick, from: previousRegion, to: player.region })
      if (heard) emit?.({ type: 'story', tick, command: command! })
      if (effect?.ecology) emit?.({ type: 'ecology', tick, kind: effect.ecology, id: effect.id })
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
        flags: [...flags].filter((key) => !told.has(key)),
        inventory: [...inventory].filter((key) => !told.has(key)),
        ...(story && { story: story.save() }),
        ...(ecology && { ecology: ecology.save() }),
        ...((pauses.size || speaker) && {
          actors: {
            paused: Object.fromEntries(pauses),
            ...(speaker && { speaker }),
          } satisfies ActorSave,
        }),
      }
    },
    load(data) {
      const migrated = options.migrateSave ? options.migrateSave(data) : data
      const save = readSave(map, movement, migrated)
      const actors = readActors(map, (migrated as { actors?: unknown }).actors, save.tick)
      // Each part checks itself before replacing any progress. An older save starts it afresh.
      const chapter = story?.save()
      story?.load(save.story ?? opening)
      try {
        ecology?.load(save.ecology ?? untouched)
      } catch (error) {
        story?.load(chapter)
        throw error
      }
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
      told.clear()
      if (story) reflect()
      mend()
      pauses.clear()
      for (const [id, ticks] of actors.pauses) pauses.set(id, ticks)
      speaker = talking && actors.speaker && roams(actors.speaker) ? actors.speaker : null
    },
  }
  return self
}
