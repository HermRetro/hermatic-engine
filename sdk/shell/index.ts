import type { RendererOptions } from '../art/index.ts'
import { projectOptions } from '../authoring/build.ts'
import { play, type GamepadOptions } from '../player/index.ts'
import {
  createSimulation,
  HZ,
  type Action,
  type Simulation,
  type SimulationOptions,
} from '../simulation/index.ts'
import type { EcologyOptions } from '../ecology/types.ts'
import type { StoryDefinition } from '../story/types.ts'
import { buildWorld, type World } from '../world/index.ts'
import { menuPad } from './pad.ts'
import { soundtrack, type Soundtrack } from './sound.ts'
import { button, createView } from './view.ts'

export { actionCue, groundAt, soundtrack, type Material, type Soundtrack } from './sound.ts'

export interface ShellOptions {
  /** Shown on the start card. Defaults to the page title. */
  title?: string
  simulation?: SimulationOptions
  art?: RendererOptions
  /** Quests, conversations and counted items. Entities offer its commands through `data.hermatic.story`. */
  story?: StoryDefinition
  /** Seasons, weather, habitats, plants and animals. */
  ecology?: EcologyOptions
  gamepad?: false | GamepadOptions
  /** Browser storage key, or false to keep progress for this visit only. */
  save?: string | false
  /** Skip the start card, for embeds that begin from their own menu. */
  start?: boolean
  /** One line under the place name. Defaults to the current step of the first quest under way. */
  objective?: (simulation: Simulation) => string | undefined
  /** One paragraph in the pause menu. */
  hint?: (simulation: Simulation) => string | undefined
  /** Runs after the built-in sound, message and save for each use of a prompt. */
  onAction?: (action: Action, shell: Shell) => void
}

export interface Shell {
  readonly simulation: Simulation
  /** Show a line until it times out or the player reaches a different prompt. */
  say(text: string, about?: string, seconds?: number): void
  save(): boolean
  pause(): void
  dispose(): void
}

const clockTime = (hour: number) =>
  Math.floor(hour) + ':' + String(Math.floor((hour % 1) * 60)).padStart(2, '0')

/** Mount a complete game page: scaled stage, prompts, messages, pause menu, saves, sound and touch. */
export function mount(root: HTMLElement, world: World, options: ShellOptions = {}): Shell {
  const lifetime = new AbortController()
  const { signal } = lifetime
  const view = createView(root, options.title ?? (document.title || world.id))
  const project = projectOptions(world, options)
  let sound: Soundtrack | undefined
  let context: AudioContext | undefined
  let sounding = false
  const sim = createSimulation(buildWorld(world), {
    ...project.simulation,
    onEvent(event) {
      project.simulation.onEvent?.(event)
      if (sounding) sound?.event(event)
      if (event.type === 'story') told()
    },
  })
  const beginning = sim.save()
  const { story } = sim
  const quests = options.story?.quests ?? []
  const slot = options.save === false ? null : (options.save ?? world.id + '.save.v1')
  let saved = 0
  let until = 0
  let speaker: string | undefined
  let asked: HTMLElement | undefined
  let started = options.start === false
  let talking = false
  // Whether the conversation has found its place beside the speaker.
  let seated = false
  let carried: Record<string, number> = {}

  function write(node: HTMLElement, text: string) {
    if (node.textContent !== text) node.textContent = text
  }
  function show(node: HTMLElement, visible: boolean) {
    if (node.hidden === visible) node.hidden = !visible
  }

  function label(node: HTMLElement, text: string) {
    if (node.getAttribute('aria-label') !== text) node.setAttribute('aria-label', text)
  }

  function say(text: string, about?: string, seconds = 6) {
    speaker = about
    write(view.message, text)
    until = sim.tick + seconds * HZ
  }

  function save() {
    saved = sim.tick
    if (!slot) return false
    try {
      localStorage.setItem(slot, JSON.stringify({ format: 1, simulation: sim.save() }))
      return true
    } catch {
      return false
    }
  }

  function resume() {
    const text = slot && localStorage.getItem(slot)
    if (!text) return false
    try {
      sim.load(JSON.parse(text).simulation)
      return true
    } catch {
      // Keep the unreadable document. The next save replaces only the live slot.
      localStorage.setItem(slot + '.unreadable', text)
      say('Unable to resume. Starting a new game.')
      return false
    }
  }

  let resumed = false
  try {
    resumed = resume()
  } catch {
    /* Storage is blocked. Play continues without saves. */
  }

  function acted(action: Action) {
    if (sounding) sound?.action(action)
    if (action.locked) say(action.reason ?? 'Locked', action.id)
    else {
      // Success ends the explanation of why this prompt was locked.
      if (speaker === action.id) until = 0
      if (action.rest) say('It is ' + clockTime(sim.environment.hour) + ' now.', action.id)
      save()
    }
    options.onAction?.(action, shell)
  }

  function quest() {
    for (const { id, steps } of quests) {
      const stage = story!.quest(id)
      const step = steps.find((step) => step.id === stage)
      if (step) return step.label
    }
  }
  const words = (id: string) => id.replace(/[-_]+/g, ' ')
  function carrying() {
    const items = Object.entries(carried).filter(([, count]) => count)
    if (!items.length) return ''
    return (
      'Carrying ' + items.map(([id, count]) => (count > 1 ? count + ' × ' : '') + words(id)).join(', ')
    )
  }

  function reply() {
    view.replies.querySelector<HTMLElement>('button:enabled')?.focus()
  }
  // Show the open conversation. A line nobody can answer gets a way on.
  function converse() {
    const line = story?.line(sim.environment) ?? null
    show(view.story, !!line)
    if (!line) {
      if (talking && !view.menu.open) view.canvas.focus()
      talking = false
      view.talk.className = 'hm-talk'
      return
    }
    talking = true
    write(view.name, line.name ?? '')
    write(view.line, line.text)
    view.replies.replaceChildren()
    let open = false
    for (const { label, blocked, command } of line.choices) {
      const choice = button(view.replies, '', label)
      choice.disabled = !!blocked
      open ||= !blocked
      if (command.type === 'choose') choice.onclick = () => game.send({ choose: command.choice })
    }
    if (!open)
      button(view.replies, '', line.choices.length ? 'Leave' : 'Continue').onclick = () =>
        game.send({ leave: true })
    seated = false
    if (!view.menu.open) reply()
  }
  // Runs after each story command, and after a load replaces the story's progress.
  function told(quiet = false) {
    const { items } = story!.save()
    const gained = Object.entries(items)
      .map(([id, count]) => [id, count - (carried[id] ?? 0)] as const)
      .filter(([, more]) => more > 0)
    carried = items
    if (gained.length && !quiet)
      say(
        'Received ' + gained.map(([id, more]) => (more > 1 ? more + ' × ' : '') + words(id)).join(', '),
      )
    converse()
    if (!quiet) save()
  }

  const actors = new Map(options.story?.characters?.map(({ id, actor }) => [id, actor]))
  // The tail of the prompt and the conversation points at whoever they are about, even as they walk.
  function point(id: string | null) {
    const { region, x, y } = sim.player
    const { width, height } = view.canvas
    const near = { left: x - width, right: x + width, top: y - height, bottom: y + height }
    const target = id && sim.actors(near, region).find((entity) => entity.id === id)
    const at = target && game.renderer.worldToScreen(target.x, target.y)
    // A reply must not move from under a finger, so the panel settles once for each line.
    if (talking && !seated) view.seat(at ? at.y : -1)
    seated = talking
    const seen = !!at && at.x >= 0 && at.x <= width
    view.talk.classList.toggle('hm-pointing', seen)
    if (seen) view.talk.style.setProperty('--hm-at', String(Math.round(at.x - width / 2)))
  }

  function hud() {
    write(view.place, sim.map.regions.get(sim.player.region)!.name)
    write(view.objective, options.objective?.(sim) ?? (story && quest()) ?? '')
    const prompt = sim.action()
    // A line about one prompt ends when the player turns to another.
    show(view.message, sim.tick < until && (!speaker || !prompt || prompt.id === speaker))
    show(view.action, !!prompt)
    const climbs = sim.climbs()
    const down = climbs.find(({ input }) => input === 'down')
    show(
      view.rise,
      climbs.some(({ input }) => input === 'up'),
    )
    show(view.dive, !!sim.player.water || !!down)
    label(view.dive, down ? 'Down' : 'Dive')
    // On the way up or down there is nothing left to explain.
    view.guide(
      sim.player.climb
        ? []
        : climbs.map(({ input, label, reason }) => ({ input, text: reason ?? label })),
    )
    if (prompt) {
      view.action.classList.toggle('hm-locked', prompt.locked)
      write(view.prompt, prompt.label)
    }
    if (talking) {
      const speaking = story!.line(sim.environment)?.speaker
      point((speaking && actors.get(speaking)) || sim.speaker)
    } else if (prompt) point(prompt.id)
    if (sim.tick - saved >= 10 * HZ) save()
    // A redraw while paused, such as after a resize, keeps the soundscape silent.
    if (sounding && !game.paused) sound?.update()
  }

  const game = play(view.canvas, sim, {
    root,
    art: project.art,
    gamepad: options.gamepad,
    onAction: acted,
    onFrame: hud,
  })
  if (story) told(true)
  if (started) view.canvas.focus()
  else {
    game.pause()
    view.play.focus()
  }

  async function setSound(on: boolean) {
    try {
      sounding = on
      if (on) {
        context ??= new AudioContext()
        await context.resume()
        sound ??= soundtrack(sim, context)
      } else {
        sound?.stop()
        await context?.suspend()
      }
    } catch {
      sounding = false
      say('Sound is unavailable in this browser.')
    }
    view.sound.setAttribute('aria-pressed', String(sounding))
    try {
      if (slot) localStorage.setItem(slot + '.sound', sounding ? 'on' : 'off')
    } catch {
      /* The preference lasts for this visit. */
    }
  }
  function wantsSound() {
    try {
      return !slot || localStorage.getItem(slot + '.sound') !== 'off'
    } catch {
      return true
    }
  }

  function begin() {
    started = true
    show(view.start, false)
    // The click that starts the game also unlocks audio.
    if (wantsSound()) void setSound(true)
    game.pause(false)
    if (talking) reply()
    else view.canvas.focus()
  }
  // Starting over erases progress, so each button asks once before it acts.
  function restart(button: HTMLElement) {
    if (asked !== button) {
      asked = button
      write(button, 'Erase progress?')
      return false
    }
    sim.load(beginning)
    until = 0
    if (story) told(true)
    save()
    game.render()
    return true
  }
  function pause() {
    if (!started || view.menu.open) return
    game.pause()
    sound?.stop()
    asked = undefined
    write(view.restart, 'New game')
    write(view.hint, options.hint?.(sim) ?? '')
    write(view.items, carrying())
    write(
      view.status,
      !slot ? '' : save() ? 'Progress saved on this device.' : 'Saving is unavailable on this device.',
    )
    view.menu.showModal()
  }
  // The dialog reports its close in a later task, after play may have resumed.
  function unpause() {
    if (!view.menu.open && !game.paused) return
    view.menu.close()
    game.pause(false)
    if (talking) reply()
    else view.canvas.focus()
  }

  show(view.start, !started)
  if (resumed) {
    write(view.play, 'Continue')
    show(view.fresh, true)
  }
  view.play.addEventListener('click', begin, { signal })
  view.fresh.addEventListener('click', () => restart(view.fresh) && begin(), { signal })
  // A touch on a laptop or tablet with a mouse attached still needs the pad.
  root.addEventListener(
    'pointerdown',
    (event) => event.pointerType === 'touch' && root.classList.add('hm-touch'),
    { signal, capture: true },
  )
  view.pause.addEventListener('click', pause, { signal })
  view.resume.addEventListener('click', unpause, { signal })
  view.restart.addEventListener('click', () => restart(view.restart) && unpause(), { signal })
  view.menu.addEventListener('close', unpause, { signal })
  view.sound.addEventListener(
    'click',
    () => {
      // A browser can hold a controller's start silent. The switch turns on whatever it shows as off.
      void setSound(view.sound.getAttribute('aria-pressed') !== 'true')
      view.canvas.focus()
    },
    { signal },
  )
  document.addEventListener(
    'keydown',
    (event) => {
      if (view.menu.open || event.repeat) return
      if (event.key === 'Escape') {
        event.preventDefault()
        if (talking) game.send({ leave: true })
        else pause()
      } else if (talking && event.key >= '1' && event.key <= '9')
        view.replies.querySelectorAll('button')[Number(event.key) - 1]?.click()
    },
    { signal },
  )
  view.replies.addEventListener(
    'keydown',
    (event) => {
      // The key that started the conversation must not answer it by repeating.
      if (event.repeat) return event.preventDefault()
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        focusNext(view.replies, event.key === 'ArrowDown' ? 1 : -1)
      }
    },
    { signal },
  )
  function focusNext(card: Element, step: -1 | 1) {
    const buttons = [...card.querySelectorAll<HTMLElement>('button:enabled:not([hidden])')]
    const at = buttons.indexOf(document.activeElement as HTMLElement)
    const next = at < 0 && step < 0 ? buttons.length - 1 : at + step
    buttons[(next + buttons.length) % buttons.length]?.focus()
  }
  if (options.gamepad !== false) {
    const card = () =>
      view.menu.open ? view.menu : !started ? view.start : talking ? view.replies : null
    menuPad(signal, options.gamepad?.index, {
      move(step) {
        const open = card()
        if (open) focusNext(open, step)
      },
      confirm() {
        const focused = document.activeElement
        if (focused instanceof HTMLElement && card()?.contains(focused)) focused.click()
      },
      back() {
        if (view.menu.open) unpause()
        else if (talking) game.send({ leave: true })
      },
      menu() {
        if (view.menu.open) unpause()
        else pause()
      },
    })
  }
  document.addEventListener(
    'visibilitychange',
    () => {
      if (!document.hidden || !started) return
      sound?.stop()
      save()
    },
    { signal },
  )
  window.addEventListener('pagehide', () => started && save(), { signal })

  function fit() {
    seated = false
    if (view.layout()) game.render()
  }
  const resize = new ResizeObserver(fit)
  resize.observe(root)
  window.addEventListener('resize', fit, { signal })

  const shell: Shell = {
    simulation: sim,
    say,
    save,
    pause,
    dispose() {
      lifetime.abort()
      resize.disconnect()
      game.dispose()
      sound?.dispose()
      void context?.close()
      view.remove()
    },
  }
  return shell
}
