import { flightsOf, pace, pointOn, walked, type Flight } from '../world/flights.ts'
import { defaultRadius } from '../world/spatial.ts'
import type { CompiledWorld, PlacedEntity } from '../world/types.ts'
import { joined } from './actions.ts'
import { HZ, type Climb, type Input, type Movement, type Player } from './types.ts'

const verbs = { stairs: 'Go', steps: 'Go', ladder: 'Climb', rope: 'Climb', vine: 'Climb', lift: 'Ride' }

/** The way the player leans on the controls: 1 up, -1 down and 0 for neither or both. */
const lean = ({ up, down }: Input) => Number(!!up) - Number(!!down)

/** The stairs, ladders and lifts the player climbs in place. */
export function climber(
  map: CompiledWorld,
  { speed, jumpSpeed }: Movement,
  look: (entity: PlacedEntity) => PlacedEntity | null,
  /** Why the player may not set off from an end, if they may not. */
  bar: (entity: PlacedEntity) => string | undefined,
) {
  const flights = flightsOf(map)
  const byRegion = new Map<string, Flight[]>()
  for (const flight of flights.values()) {
    const { region } = flight.lower
    if (!byRegion.has(region)) byRegion.set(region, [])
    byRegion.get(region)!.push(flight)
  }
  const stride = speed / HZ

  function way({ id, via }: Flight, input: Climb['input'], end: PlacedEntity, to: string): Climb {
    const reason = bar(end)
    return {
      id,
      from: end.id,
      to,
      via,
      input,
      label: end.label ?? verbs[via] + ' ' + input,
      locked: !!reason,
      ...(reason && { reason }),
    }
  }

  // Every flight that starts within reach, the open ones first and then the nearest.
  function around({ region, ground, x }: Readonly<Player>) {
    const found: { climb: Climb; distance: number }[] = []
    if (ground === null) return []
    for (const flight of byRegion.get(region) ?? [])
      for (const input of ['up', 'down'] as const) {
        if (!flight[input]) continue
        const [near, far] = input === 'up' ? [flight.lower, flight.upper] : [flight.upper, flight.lower]
        const distance = Math.abs(near.x - x)
        if (distance > (near.radius ?? defaultRadius)) continue
        if (near.surface !== ground && !joined(map, near.surface, ground)) continue
        const end = look(near)
        if (end && look(far)) found.push({ climb: way(flight, input, end, far.id), distance })
      }
    return found
      .sort((a, b) => Number(a.climb.locked) - Number(b.climb.locked) || a.distance - b.distance)
      .map(({ climb }) => climb)
  }

  function climbs(player: Readonly<Player>): Climb[] {
    if (!player.climb) {
      const found = around(player)
      return (['up', 'down'] as const).flatMap((input) => found.find((c) => c.input === input) ?? [])
    }
    // Halfway, both ends are open, or nobody could turn back.
    const { id, via, lower, upper } = flights.get(player.climb.link)!
    const label = (input: string) => verbs[via] + ' ' + input
    return [
      { id, via, from: lower.id, to: upper.id, input: 'up', label: label('up'), locked: false },
      { id, via, from: upper.id, to: lower.id, input: 'down', label: label('down'), locked: false },
    ]
  }

  function climbTo(player: Readonly<Player>, id: string): Input | null {
    const open = climbs(player)
    const climb = (player.climb ? open : around(player)).find(({ to, locked }) => to === id && !locked)
    if (!climb) return null
    if (open.some((other) => other.id === climb.id && other.to === id)) return { [climb.input]: true }
    // Another flight starts nearer, so step up to this one first.
    return map.entities.get(climb.from)!.x > player.x ? { right: true } : { left: true }
  }

  /**
   * Climb for one tick. Returns the input that is left for the legs, or null when it is spent.
   * Someone `held` in a conversation stays where they are, and so does the lift under them.
   */
  function step(player: Player, input: Input, held: boolean): Input | null {
    if (!player.climb) {
      const heading = lean(input)
      if (!heading || input.jump) return input
      const climb = climbs(player).find((c) => c.input === (heading > 0 ? 'up' : 'down'))
      if (!climb || climb.locked) return input
      const { x, y } = map.entities.get(climb.from)!
      // Walk the last few pixels to the first step or rung.
      if (Math.abs(x - player.x) > stride) return { ...input, left: x < player.x, right: x > player.x }
      Object.assign(player, { x, y, vx: 0, vy: 0, ground: null, water: null })
      Object.assign(player, { coyote: 0, buffer: 0, landing: 0 })
      player.climb = { link: climb.id, at: heading > 0 ? 0 : 1 }
    }
    const { link, at } = player.climb
    if (input.jump) {
      player.climb = null
      player.vy = -jumpSpeed
      return { ...input, jump: false }
    }
    const flight = flights.get(link)!
    const { via, lower, upper, length } = flight
    const [dx, dy] = [upper.x - lower.x, upper.y - lower.y]
    const sideways = Number(!!input.right) - Number(!!input.left)
    let heading = lean(input)
    if (!heading && walked(via)) heading = sideways * Math.sign(dx)
    // Once it moves, a lift carries on by itself.
    if (!heading && via === 'lift' && !held) heading = -Math.sign(player.vy)
    const rate = (heading * speed * pace[via]) / length
    const next = Math.min(1, Math.max(0, at + rate / HZ))
    Object.assign(player, pointOn(flight, { at: next }))
    // Never -0, which a save would not bring back.
    player.vx = dx * rate || 0
    player.vy = dy * rate || 0
    player.climb = { link, at: next }
    if (walked(via) && player.vx) player.dir = player.vx > 0 ? 1 : -1
    if (heading && next === (heading > 0 ? 1 : 0)) {
      const { x, y, surface } = heading > 0 ? upper : lower
      // Whoever walks off the top step keeps walking.
      Object.assign(player, { x, y, ground: surface, climb: null, vy: 0 })
      if (!walked(via) || !sideways) player.vx = 0
    }
    player.lastFloor = player.y
    return null
  }

  return { climbs, climbTo, step }
}
