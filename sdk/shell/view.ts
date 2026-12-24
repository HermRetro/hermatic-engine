import { css } from './style.ts'

const WIDE = 480
const NARROW = 280
const HEIGHT = 270
// What a person and the tail that points at them take up over and under the ground they stand on.
const HEAD = 34
const FOOT = 6
// Chunky 12 by 12 pixel icons. The arrow and the climb point left and turn.
const icons = {
  arrow: ['M8 2v8H7V9H6V8H5V7H4V5h1V4h1V3h1V2z'],
  climb: ['M4 1h2v2H5v2H4v2h1v2h1v2H4V9H3V7H2V5h1V3h1z', 'M8 1h2v2H9v2H8v2h1v2h1v2H8V9H7V7H6V5h1V3h1z'],
  pause: ['M3 2h2v8H3zM7 2h2v8H7z'],
  sound: ['M1 5h2V4h1V3h1V2h1v8H5V9H4V8H3V7H1z', 'M8 4h1v4H8zM10 3h1v6h-1z'],
}

let sheet: CSSStyleSheet | undefined
function adopt() {
  if (sheet) return
  sheet = new CSSStyleSheet()
  sheet.replaceSync(css)
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, name: string, parent: Element, text = '') {
  const node = document.createElement(tag)
  if (name) node.className = name
  if (text) node.textContent = text
  parent.append(node)
  return node
}

function button(parent: Element, name: string, label: string, icon?: keyof typeof icons) {
  const node = make('button', name, parent, icon ? '' : label)
  node.type = 'button'
  if (!icon) return node
  node.setAttribute('aria-label', label)
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 12 12')
  svg.setAttribute('aria-hidden', 'true')
  for (const d of icons[icon]) {
    const path = document.createElementNS(svg.namespaceURI, 'path')
    path.setAttribute('d', d)
    svg.append(path)
  }
  node.append(svg)
  return node
}

export type View = ReturnType<typeof createView>
export { button }

/** Build the stage, heads-up display, touch pad and menus inside the game's root element. */
export function createView(root: HTMLElement, title: string) {
  adopt()
  root.classList.add('hermatic')
  root.classList.toggle('hm-touch', matchMedia('(any-pointer: coarse)').matches)
  const stage = make('div', 'hm-stage', root)
  const canvas = make('canvas', '', stage)
  canvas.height = HEIGHT
  canvas.tabIndex = -1
  canvas.setAttribute(
    'aria-label',
    title +
      '. Move with A and D or the arrow keys, Space to jump, W and S to climb, S to dive, E to interact.',
  )

  const top = make('div', 'hm-top', stage)
  const plaque = make('div', 'hm-plaque', top)
  const place = make('strong', 'hm-place', plaque)
  const objective = make('span', 'hm-objective', plaque)
  const tools = make('div', 'hm-tools', top)
  const sound = button(tools, 'hm-sound', 'Sound', 'sound')
  sound.setAttribute('aria-pressed', 'false')
  const pause = button(tools, 'hm-pause', 'Pause', 'pause')

  const talk = make('div', 'hm-talk', stage)
  const message = make('output', 'hm-message', talk)
  message.hidden = true
  const story = make('section', 'hm-story', talk)
  story.setAttribute('aria-label', 'Conversation')
  story.setAttribute('aria-live', 'polite')
  story.hidden = true
  const name = make('strong', 'hm-speaker', story)
  const line = make('p', 'hm-line', story)
  const replies = make('div', 'hm-replies', story)
  const action = button(talk, 'hm-action', '')
  action.dataset.control = 'use'
  action.hidden = true
  make('kbd', '', action, 'E')
  const prompt = make('span', 'hm-prompt', action)
  const climb = make('p', 'hm-climb', talk)
  climb.hidden = true

  const pad = make('nav', 'hm-pad', root)
  pad.setAttribute('aria-label', 'Movement')
  for (const [control, label] of [
    ['left', 'Left'],
    ['right', 'Right'],
    ['up', 'Up'],
    ['down', 'Dive'],
    ['jump', 'Jump'],
  ])
    button(pad, 'hm-' + control, label, control === 'up' ? 'climb' : 'arrow').dataset.control = control
  const dive = pad.querySelector<HTMLElement>('.hm-down')!
  const rise = pad.querySelector<HTMLElement>('.hm-up')!
  dive.hidden = rise.hidden = true

  const start = make('div', 'hm-start', stage)
  make('h1', '', start, title)
  const begin = make('div', 'hm-choices', start)
  const play = button(begin, 'hm-play', 'Play')
  const fresh = button(begin, 'hm-fresh', 'New game')
  fresh.hidden = true

  const menu = make('dialog', 'hm-menu', root)
  make('h2', '', menu, 'Paused')
  const hint = make('p', 'hm-hint', menu)
  const items = make('p', 'hm-items', menu)
  const status = make('p', 'hm-status', menu)
  make(
    'p',
    'hm-keys',
    menu,
    'Move with A and D or the arrow keys. Space jumps and swims up, S dives. W and S climb. E interacts.',
  )
  const choices = make('div', 'hm-choices', menu)
  const resume = button(choices, 'hm-resume', 'Resume')
  resume.autofocus = true
  const restart = button(choices, 'hm-restart', 'New game')

  // The keys that climb from here, with where each leads or why it does not.
  function guide(ways: { input: 'up' | 'down'; text: string }[]) {
    climb.hidden = !ways.length
    const text = ways.map(({ input, text }) => input + text).join()
    if (climb.dataset.ways === text) return
    climb.dataset.ways = text
    climb.replaceChildren()
    for (const { input, text } of ways) {
      const way = make('span', '', climb)
      make('kbd', '', way, input === 'up' ? 'W' : 'S')
      way.append(text)
    }
  }

  // Whole device pixels per game pixel keep every pixel the same size. A narrow page shows less of the scene.
  function layout() {
    const { clientWidth, clientHeight } = root
    const fit = Math.min(clientWidth / NARROW, clientHeight / HEIGHT)
    const ratio = window.devicePixelRatio || 1
    const scale = fit * ratio >= 1 ? Math.floor(fit * ratio) / ratio : fit
    const width = Math.max(NARROW, Math.min(WIDE, Math.floor(clientWidth / scale)))
    stage.style.width = width * scale + 'px'
    stage.style.height = HEIGHT * scale + 'px'
    root.style.setProperty('--hm-scale', String(scale))
    if (canvas.width === width) return false
    canvas.width = width
    return true
  }
  layout()

  // Keep an open conversation off the person it is with: over the foot of the scene when they stand
  // clear of it, under the plaques when their head does, or else below the scene if the page has room.
  function seat(feet: number) {
    const scale = stage.clientHeight / HEIGHT
    const talks = ['', 'hm-above', 'hm-below']
    const clear = (spot: string) => {
      talk.className = 'hm-talk ' + spot
      const { top, bottom } = story.getBoundingClientRect()
      if (spot === 'hm-below') return bottom <= root.getBoundingClientRect().bottom
      const at = stage.getBoundingClientRect().top + feet * scale
      return top >= at + FOOT * scale || bottom <= at - HEAD * scale
    }
    if (!talks.some(clear)) talk.className = 'hm-talk'
  }

  return {
    canvas,
    place,
    objective,
    talk,
    message,
    story,
    name,
    line,
    replies,
    action,
    prompt,
    sound,
    pause,
    dive,
    rise,
    guide,
    start,
    play,
    fresh,
    menu,
    hint,
    items,
    status,
    resume,
    restart,
    layout,
    seat,
    remove() {
      stage.remove()
      pad.remove()
      menu.remove()
      root.classList.remove('hermatic', 'hm-touch')
      root.style.removeProperty('--hm-scale')
    },
  }
}
