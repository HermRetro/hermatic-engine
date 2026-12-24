import { createRenderer } from '../art/index.ts'
import type { Simulation, Action, Input, Player } from '../simulation/index.ts'
import type { GamepadOptions } from './gamepad.ts'
import { controls } from './input.ts'
import { fixedClock } from '../../engine/core/clock.js'
import { HZ } from '../simulation/index.ts'
import { frameBudget } from './timing.ts'

export type { GamepadOptions }
export { fixedClock }
export { frameBudget } from './timing.ts'

export interface PlayerOptions {
  root?: HTMLElement
  quality?: 'low' | 'high' | 'auto'
  art?: Parameters<typeof createRenderer>[1]
  gamepad?: false | GamepadOptions
  input?: (tick: number) => Input
  onStep?: (tick: number, input: Input) => void
  onError?: (error: unknown) => void
  onAction?: (action: Action) => void
  onFrame?: (simulation: Simulation) => void
}

/** Mount one active game in this window. Supply a canvas with a fixed pixel resolution. */
export function play(canvas: HTMLCanvasElement, simulation: Simulation, options: PlayerOptions = {}) {
  const lifetime = new AbortController()
  const { signal } = lifetime
  const input = options.input
    ? undefined
    : controls(options.root ?? document.body, signal, options.gamepad, () =>
        simulation.climbs().some(({ input }) => input === 'up'),
      )
  const read = options.input ?? (() => input!.read())
  const clock = fixedClock(HZ)
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const quality = options.quality ?? 'auto'
  const renderer = createRenderer(canvas, {
    ...options.art,
    quality: quality === 'low' ? 'low' : 'high',
    reducedMotion: motion.matches,
  })
  motion.addEventListener('change', () => renderer.setReducedMotion(motion.matches), { signal })
  const overBudget = frameBudget()
  let request = 0
  let paused = false
  let queued: Input | undefined
  let low = quality === 'low'
  const player = simulation.player
  let previousX = player.x,
    previousY = player.y
  let currentX = player.x,
    currentY = player.y,
    currentRegion = player.region
  // Interpolate only the draw position. Saves, prompts and hooks see real ticks.
  const pose: Player = { ...player }
  const scene: Simulation = Object.create(simulation, { player: { value: pose } })

  function render(alpha = 1) {
    // A load or teleport between fixed steps must not blend unrelated scenes.
    if (currentX !== player.x || currentY !== player.y || currentRegion !== player.region) {
      renderer.cancelTravel()
      previousX = currentX = player.x
      previousY = currentY = player.y
      currentRegion = player.region
    }
    Object.assign(pose, player)
    pose.x = previousX + (player.x - previousX) * alpha
    pose.y = previousY + (player.y - previousY) * alpha
    renderer.draw(scene, alpha)
    options.onFrame?.(simulation)
  }
  function frame(now: number) {
    request = 0
    if (paused || document.hidden || signal.aborted) return
    try {
      const start = performance.now()
      if (currentX !== player.x || currentY !== player.y || currentRegion !== player.region)
        renderer.cancelTravel()
      const steps = clock.advance(now)
      input?.poll()
      for (let i = 0; i < steps; i++) {
        const region = player.region
        previousX = player.x
        previousY = player.y
        const tick = simulation.tick
        const buttons = queued ? { ...read(tick), ...queued } : read(tick)
        queued = undefined
        const action = simulation.step(buttons)
        if (
          action?.to ||
          region !== player.region ||
          Math.abs(player.x - previousX) > 16 ||
          Math.abs(player.y - previousY) > 16
        ) {
          previousX = player.x
          previousY = player.y
        }
        currentX = player.x
        currentY = player.y
        currentRegion = player.region
        options.onStep?.(tick, { ...buttons })
        if (action) options.onAction?.(action)
        if (action?.to && !action.locked && !signal.aborted) renderer.travel(simulation, action)
        if (paused || signal.aborted) return
      }
      render(clock.alpha)
      if (quality === 'auto') {
        const next = overBudget(performance.now() - start)
        if (low !== next) {
          low = next
          renderer.setQuality(low ? 'low' : 'high')
        }
      }
      if (!paused && !signal.aborted && !request) request = requestAnimationFrame(frame)
    } catch (error) {
      paused = true
      reschedule()
      if (options.onError) options.onError(error)
      else throw error
    }
  }
  function reschedule() {
    cancelAnimationFrame(request)
    input?.clear()
    clock.reset()
    previousX = player.x
    previousY = player.y
    if (!document.hidden && !paused && !signal.aborted) request = requestAnimationFrame(frame)
  }
  document.addEventListener('visibilitychange', reschedule, { signal })
  try {
    render()
    reschedule()
  } catch (error) {
    lifetime.abort()
    renderer.dispose()
    throw error
  }
  return {
    renderer,
    render,
    get paused() {
      return paused
    },
    pause(value = true) {
      paused = value
      reschedule()
    },
    /** Add to the next tick's input, such as a reply chosen in a conversation. */
    send(input: Input) {
      queued = { ...queued, ...input }
    },
    dispose() {
      lifetime.abort()
      renderer.dispose()
      cancelAnimationFrame(request)
    },
  }
}
