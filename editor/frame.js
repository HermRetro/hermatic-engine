import { setTime } from '../games/world-404/nature/simulation.js'
import html from '../404.html?raw'
import { preview } from '../games/world-404/design.js'
import { newGame } from '../games/world-404/game.js'
import { floorAt, nearest, regionAt } from '../games/world-404/atlas.js'
import { hollow, floors } from '../games/world-404/regions/lantern-hollow.js'

if (preview) {
  const source = new DOMParser().parseFromString(html, 'text/html')
  document.body.append(source.querySelector('#fallback'), source.querySelector('#scene'))
  document.querySelector('#fallback').hidden = true
  const game = newGame()
  if (preview.play) {
    const { start } = preview
    if (start) {
      const { x, trail } = start
      const ground = trail === hollow ? floors.find((p) => p.id === start.floor) : nearest(x, trail)
      const y = trail === hollow ? ground.surface(x) : floorAt(x, trail)
      Object.assign(game.hero, { ground, x, y, lastFloor: y })
      Object.assign(game, { trail, region: regionAt(x), started: true, atCamp: null })
    }
    setTime(game.world, preview.settings)
    preview.game = game
    const local = new Map()
    preview.storage = {
      getItem: (k) => local.get(k) ?? null,
      setItem: (k, v) => local.set(k, v),
      removeItem: (k) => local.delete(k),
    }
    document.querySelector('#home').onclick = (e) => {
      e.preventDefault()
      preview.stop()
    }
    await import('../games/world-404/main.js')
    preview.ready()
  } else {
    const { paintMap } = await import('../games/world-404/render.js')
    document.querySelector('#scene').hidden = false
    for (const node of document.querySelectorAll('#scene > :not(#F, #game)')) node.hidden = true
    game.trail = 'editor'
    game.hero.x = -20000
    preview.ready((...args) => paintMap(game, ...args))
  }
}
