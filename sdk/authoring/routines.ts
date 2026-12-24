import { activities } from '../art/looks.ts'
import { during } from '../simulation/environment.ts'
import { createRoutines, type RoutineOptions } from '../simulation/routines.ts'
import { placeOf, standFor } from '../simulation/stands.ts'
import { HZ } from '../simulation/types.ts'
import { targetsOf, tasksOn } from '../simulation/walks.ts'
import { createStory } from '../story/index.ts'
import type { Job, ScheduleEntry, StoryDefinition } from '../story/types.ts'
import { report } from '../world/diagnostics.ts'
import { compileWorld } from '../world/index.ts'
import { offers } from '../world/furniture.ts'
import { depthOf, holderOf } from '../world/traits.ts'
import type { Diagnostic, World } from '../world/types.ts'

const clockTime = (hour: number) => {
  const minutes = Math.round((((hour % 24) + 24) % 24) * 60) % 1440
  return Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0')
}

const sameJob = (...jobs: [Job, Job]) => {
  const [a, b] = jobs.map(({ kind, entities, radius, set: { hidden, lit, variant } }) =>
    JSON.stringify([kind, entities, radius, hidden, lit, variant]),
  )
  return a === b
}

/**
 * Check that the people of a story can live their days on a map. Takes a world and a story
 * that are valid on their own. Paths into the story start with `story:`.
 */
export function validateRoutines(
  world: World,
  story: StoryDefinition,
  { daySeconds = 240 }: { daySeconds?: number } = {},
): Diagnostic[] {
  const found: Diagnostic[] = []
  const warn = (path: string, code: string, message: string) =>
    report(found, { path, code, message, severity: 'warning' })
  const fail = (path: string, code: string, message: string) =>
    report(found, { path, code, message, severity: 'error' })
  const map = compileWorld(world)
  const { characters = [], locations = [] } = story
  const actors = new Set(characters.flatMap(({ actor }) => actor ?? []))

  for (const [i, { id, actor, schedule = [], barks }] of characters.entries()) {
    const path = `story:$.characters[${i}]`
    if (actor !== undefined && !map.entities.has(actor))
      fail(path + '.actor', 'unknown-actor', `Create the entity "${actor}" or correct the actor.`)
    if (actor === undefined && (barks?.length || schedule.some(({ affects }) => affects)))
      warn(
        path,
        'unbound-character',
        `"${id}" has barks or work to do but nobody on the map. Bind an entity with "actor".`,
      )
    for (const [j, { activity, affects }] of schedule.entries()) {
      const at = `${path}.schedule[${j}]`
      if (actor !== undefined && activity !== undefined && !activities.some((name) => name === activity))
        warn(
          at + '.activity',
          'unknown-activity',
          `Nobody knows how to "${activity}", so "${id}" just stands there. Use ${activities.join(', ')}.`,
        )
      for (const [k, target] of (affects?.entities ?? []).entries())
        if (!map.entities.has(target))
          fail(
            `${at}.affects.entities[${k}]`,
            'unknown-target',
            `Create the entity "${target}" or correct the job.`,
          )
    }
  }
  for (const [i, { id, spot }] of locations.entries())
    if (spot && !placeOf(map, spot))
      fail(
        `story:$.locations[${i}].spot`,
        'unknown-spot',
        'entity' in spot
          ? `Name an entity on the path. "${spot.entity}" is missing or in the distance.`
          : `Name a surface and an x on it. "${id}" is not on the map.`,
      )

  for (const [i, entity] of world.entities.entries()) {
    const holder = holderOf(entity)
    if (holder !== undefined && actors.has(holder))
      warn(
        `$.entities[${i}].data.hermatic.mount.on`,
        'mount-roams',
        `"${holder}" walks about and would leave this behind. Name something that stands still.`,
      )
    if (!actors.has(entity.id)) continue
    if (entity.data?.roam)
      warn(
        `$.entities[${i}].data.roam`,
        'ignored-roam',
        `"${entity.id}" follows a schedule in the story, so roam does nothing. Remove it.`,
      )
    if (depthOf(entity) < 1)
      warn(
        `$.entities[${i}].data.hermatic.mount.depth`,
        'distant-actor',
        `"${entity.id}" walks the path as a person of the story. Remove the depth.`,
      )
  }
  if (!actors.size || found.some(({ severity }) => severity === 'error')) return found

  const period = Math.round(daySeconds * HZ)
  const options: Omit<RoutineOptions, 'appoint' | 'outlook'> = {
    period,
    seed: world.seed,
    forecast(clock) {
      const hour = ((clock % period) / period) * 24
      return { hour, weather: 'clear', night: during([18, 6], hour) }
    },
  }
  // Follow the day the story opens with, and then one for each entry that waits for something
  // to happen, as if it had.
  const waits = characters.map(({ schedule = [] }) =>
    schedule.filter(({ when = {} }) =>
      Object.keys(when).some((key) => key !== 'hours' && key !== 'night'),
    ),
  )
  const later = Array.from({ length: Math.max(...waits.map(({ length }) => length)) }, (_, turn) => ({
    ...story,
    characters: characters.map((character, i) => {
      const entry = waits[i][turn]
      if (!entry) return character
      const { hours, night } = entry.when!
      const when = { ...(hours && { hours }), ...(night !== undefined && { night }) }
      return { ...character, schedule: [{ ...entry, when }, ...character.schedule!] }
    }),
  }))
  const days = [story, ...later].map((definition) => {
    const { schedule, outlook } = createStory(definition)
    return createRoutines(map, definition, { ...options, appoint: schedule, outlook })
  })
  const [{ people, ways }] = days
  const placed = new Set(locations.filter(({ spot }) => spot).map(({ id }) => id))

  for (const [i, character] of characters.entries()) {
    const person = people.get(character.actor ?? '')
    if (!person) continue
    const { id, home, schedule = [] } = character
    const path = `story:$.characters[${i}]`
    const entries = schedule.map((entry, j) => ({ ...entry, at: `${path}.schedule[${j}]` }))
    const visits: (Partial<ScheduleEntry> & { location: string; at: string })[] = [
      ...entries.map((entry) => ({ ...entry, at: entry.at + '.location' })),
      ...(home !== undefined ? [{ location: home, at: path + '.home' }] : []),
    ]
    const seen = new Set<string>()
    for (const { location, at } of visits) {
      if (seen.has(location)) continue
      seen.add(location)
      if (!placed.has(location))
        warn(
          at,
          'unplaced-location',
          `"${location}" has no spot on the map, so "${id}" waits at their entity instead. Give it a spot.`,
        )
      else if (person.cut.includes(location))
        warn(
          at,
          'unreachable-spot',
          `No walk leads "${id}" to "${location}" and back. Join it with a path, a door or a stair, or move the spot.`,
        )
      else if (person.stands.get(location)?.crowded)
        warn(
          at,
          'crowded-spot',
          `"${location}" has no room left for "${id}". Give some of its visitors other hours or a spot nearby.`,
        )
    }

    for (const { location, activity, at } of entries) {
      const spot = locations.find((place) => place.id === location)?.spot
      const bed = spot && 'entity' in spot ? map.entities.get(spot.entity) : undefined
      const stand = standFor(person, location, activity)
      if (activity === 'sleep' && bed && offers(bed, 'sleep') && stand && !stand.seat)
        warn(
          at + '.location',
          'shared-bed',
          `Someone else has "${bed.id}", so "${id}" sleeps on the floor beside it. Give "${id}" a bed of their own.`,
        )
    }

    const late = new Set<string>()
    for (const day of days)
      for (const { stint, arrive, leave, next } of day.survey(character.actor!, 1)) {
        const { location, activity, start } = stint
        if (arrive < leave || location === undefined) continue
        const entry = entries.find((e) => e.location === location && e.activity === activity)
        const at = entry?.at ?? path + '.home'
        if (late.has(at)) continue
        late.add(at)
        const time = (clock: number) => clockTime((clock / period) * 24)
        warn(
          at,
          'unwalkable-schedule',
          `"${id}" never gets to "${location}" for ${time(start)}. The walk there ends at ${time(arrive)}, and the one to ${next ? `"${next}"` : 'the next place'} has to begin at ${time(leave)}. Allow more time at both or bring the places closer.`,
        )
      }

    for (const { location, affects, activity, at } of entries) {
      const stand = standFor(person, location, activity)
      if (!affects || !stand) continue
      const targets = targetsOf(map, affects)
      // Targets on the way here from anywhere the person goes, and those the days really pass.
      const near = new Set(
        [...(home === undefined ? [person.own] : []), ...person.stands.values()].flatMap((from) =>
          tasksOn(map, ways.route(from, stand) ?? [], stand, affects, targets).map((task) => task.id),
        ),
      )
      const rounds = days
        .flatMap((day) => day.work(character.actor!, 1))
        .filter((round) => round.location === location && sameJob(round.job, affects))
      const reached = rounds.length ? new Set(rounds.flatMap((round) => round.reached)) : near
      const missed = affects.entities ?? [...near].filter((target) => !reached.has(target))
      if (!reached.size)
        warn(
          at + '.affects',
          'idle-job',
          targets.length
            ? `"${id}" passes none of these on the way to "${location}". Move the spot past them or raise the radius.`
            : `There is no "${affects.kind}" on the map for "${id}" to work on.`,
        )
      else
        for (const [k, target] of missed.entries())
          if (!reached.has(target))
            warn(
              `${at}.affects` + (affects.entities ? `.entities[${k}]` : ''),
              'idle-job',
              `"${id}" does not pass "${target}" on the way to "${location}" from where the day has them before. Move the spot past it or raise the radius.`,
            )
    }
  }
  return found
}
