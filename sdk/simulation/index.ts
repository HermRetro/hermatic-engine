import type { CompiledWorld } from '../world/types.ts'
import { closed, resolver } from './actions.ts'
import { population, readActors } from './actors.ts'
import { climber } from './climbs.ts'
import { snowLine, type ConditionContext } from './conditions.ts'
import { disturbances } from './disturbances.ts'
import { calendar } from './environment.ts'
import { at, motion } from './motion.ts'
import { readSave, terrainStamp, tuningStamp } from './save.ts'
import { createRoutines, type Forecast } from './routines.ts'
import { appearance } from './states.ts'
import { createEcology, ecologyOf } from '../ecology/index.ts'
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
  const living = ecologyOf(map.world, options.ecology)
  const ecology =
    living &&
    createEcology(map, living, {
      look: (entity) => look(entity),
      daySeconds: options.daySeconds,
      weatherAt: (hours) => forecast(Math.round((hours / 24) * waitTicks(24))).weather,
      people: () => routines?.haunts ?? [],
    })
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
  const habitats = new Set(living?.habitats?.map(({ id }) => id))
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
  const story = options.story && createStory(options.story)
  const routines = options.story?.characters?.some(({ actor }) => actor !== undefined)
    ? createRoutines(map, options.story, {
        period: waitTicks(24),
        seed: map.world.seed,
        forecast,
        appoint: (character, context) => story!.schedule(character, context),
        outlook: () => story!.outlook(),
      })
    : null
  const look = appearance(map, now, routines ? (id) => routines.changes(id, clock) : undefined)
  const { nearby, distant, residents, stations, roams } = population(map, pauses, look, routines, player)
  const resolve = resolver(map, options)
  const emit = options.onEvent
  const opening = story?.save()
  const untouched = ecology?.save()
  const told = new Set<string>()
  let talking = false
  // The entity whose prompt opened the conversation. It stands still until the conversation ends.
  let speaker: string | null = null
  const context = { player, flags, inventory, environment, story }
  const {
    climbs,
    climbTo,
    step: climb,
  } = climber(map, movement, look, (entity) => closed(entity, context))

  const stirred = disturbances(map, () => {
    const sky = ecology?.climate(environment)
    return sky ? sky.snow > 0.1 || sky.wetness > 0.2 : environment.weather === 'snow'
  })

  // The sky at any clock, from the same rules as the live one.
  let ahead: ReturnType<typeof calendar> | undefined
  function forecast(clock: number): ReturnType<Forecast> {
    ahead ??= calendar(map.world.seed, options.daySeconds, options.climate ?? ecology?.climate)
    ahead.update(clock)
    const { hour, weather, night } = ahead.environment
    const sky = ecology?.climate(ahead.environment)
    return {
      hour,
      weather,
      night,
      season: sky?.season,
      snow: sky ? sky.snow > snowLine : weather === 'snow',
    }
  }

  // Time that passes at once leaves nobody running and no wet footprints.
  function calm() {
    ecology?.calm()
    stirred.clear()
  }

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
    if (talking || !(player.ground || player.climb)) return null
    const people = nearby(player.region, player.x, player.x, tick, clock)
    const near = resolve(people, context, checkpoint, users)
    const care = near || !player.ground ? null : ecology?.action(self)
    return care ? { id: care.id, label: tending[care.kind], locked: false, ecology: care.kind } : near
  }

  function users(id: string) {
    const { bounds } = map.regions.get(player.region)!
    return residents(player.region, bounds, clock).filter(({ seat }) => seat?.on === id).length
  }

  const peopleNear = (x: number) =>
    nearby(player.region, x - 360, x + 360, tick, clock).filter(({ kind }) => kind === 'npc')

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
    disturbances: stirred.found,
    action,
    climbs: () => (talking ? [] : climbs(player)),
    climbTo: (id) => (talking ? null : climbTo(player, id)),
    get tick() {
      return tick
    },
    get speaker() {
      return speaker
    },
    actors(bounds, region = player.region) {
      return nearby(region, bounds.left, bounds.right, tick, clock, bounds)
    },
    scenery(bounds, region = player.region) {
      return distant(region, bounds)
    },
    stations(bounds, region = player.region) {
      return stations(region, bounds)
    },
    bark(bounds, region = player.region) {
      if (!routines || talking) return null
      const said = routines.bark(
        tick,
        residents(region, map.regions.get(region)!.bounds, clock),
        (character) => story!.barks(character, now),
      )
      return said && residents(region, bounds, clock).some(({ id }) => id === said.id) ? said : null
    },
    setHour(hour) {
      const before = clock
      clock = setHour(hour)
      routines?.shift(before, clock, speaker)
      calm()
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
      const previousRegion = player.region
      const attempt = input.use ? action() : null
      const effect = attempt?.locked ? null : attempt
      const wait = waitTicks(input.waitHours ?? effect?.rest ?? 0)
      command ??= effect?.story
      // The story sees the same hour and weather as the prompt.
      const tell = () => story?.act(command!, environment).ok
      // Opening or closing a conversation changes nobody's day.
      const heard =
        command &&
        (!routines || command.type === 'talk' || command.type === 'leave'
          ? tell()
          : routines.through(clock, tell))
      if (heard) {
        reflect()
        if (effect?.story) speaker = talking ? effect.id : null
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
        const grounded = player.ground !== null || player.climb !== null
        const canJump = grounded || player.coyote > 0
        const dry = player.water === null
        const left = climb(player, input, talking)
        if (left) move(player, left)
        else if (!player.climb) settle(player)
        if (player.y > map.regions.get(player.region)!.bounds.bottom) {
          respawn()
          event = 'respawn'
        } else if (dry && player.water !== null) event = 'splash'
        else if (!grounded && player.ground !== null) event = 'land'
        // Buoyancy also lifts a wader off the bed, which is no jump.
        else if (dry && canJump && !player.ground && !player.climb && player.vy < 0) event = 'jump'
      }
      tick++
      clock += wait + 1
      if (speaker && roams(speaker)) pauses.set(speaker, (pauses.get(speaker) ?? 0) + 1)
      routines?.advance(clock - wait - 1, clock, player, speaker, pauses)
      if (wait || previousRegion !== player.region) calm()
      if (event === 'splash')
        stirred.add({ kind: 'ripple', x: player.x, y: map.volumes.get(player.water!)!.bounds.top, tick })
      stirred.follow(player, tick)
      ecology?.step({
        tick,
        clock,
        player,
        people: () => peopleNear(player.x),
        disturb: stirred.add,
      })
      if (event) emit?.({ type: event, tick })
      if (previousRegion !== player.region)
        emit?.({ type: 'region', tick, from: previousRegion, to: player.region })
      if (heard) emit?.({ type: 'story', tick, command: command! })
      if (effect?.ecology) emit?.({ type: 'ecology', tick, kind: effect.ecology, id: effect.id })
      return attempt
    },
    save() {
      const strays = routines?.strays() ?? {}
      const astray = Object.keys(strays).length > 0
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
        ...((pauses.size || speaker || astray) && {
          actors: {
            paused: Object.fromEntries(pauses),
            ...(speaker && { speaker }),
            ...(astray && { strays }),
          } satisfies ActorSave,
        }),
      }
    },
    load(data) {
      const migrated = options.migrateSave ? options.migrateSave(data) : data
      const save = readSave(map, movement, migrated)
      const actors = readActors(map, (migrated as { actors?: unknown }).actors, save.tick, save.clock)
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
      speaker = talking ? actors.speaker : null
      routines?.load(actors.strays)
      calm()
    },
  }
  return self
}
