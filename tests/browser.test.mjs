import { test, after, before } from 'node:test'
import assert from 'node:assert/strict'
import { chromium, firefox, webkit } from 'playwright-core'
import { fileURLToPath } from 'node:url'

let browser
before(async () => {
  const engine = process.env.BROWSER ?? 'chromium'
  const type = { chrome: chromium, chromium, firefox, webkit }[engine]
  browser = await type.launch({ executablePath: process.env[engine.toUpperCase() + '_PATH'] })
})
after(async () => {
  await browser?.close()
})

async function openSite(t, width, height, dpr = 1, controlTime = false, touch = false) {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: dpr,
    hasTouch: touch,
    isMobile: touch && browser.browserType() !== firefox,
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  t.after(async () => {
    await page.close()
    assert.deepEqual(errors, [])
  })
  // Serve the production bundle directly from disk, with all external requests blocked.
  await page.route('**/*', async (route) => {
    const { origin, pathname } = new URL(route.request().url())
    if (origin !== 'https://site.test') return route.abort()
    if (pathname === '/')
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Home</title>' })
    try {
      const asset = fileURLToPath(new URL('../dist' + pathname, import.meta.url))
      await route.fulfill({ path: asset })
    } catch {
      errors.push(pathname)
      await route.abort()
    }
  })
  page.setDefaultTimeout(3500)
  if (controlTime)
    await page.addInitScript(() => {
      let frame,
        now = 0
      window.requestAnimationFrame = (callback) => {
        frame = callback
        return 1
      }
      window.advance = (ms = 50) => frame((now += ms))
    })
  await page.goto('https://site.test/')
  await page.evaluate(() => document.fonts.ready)
  assert.deepEqual(errors, [])
  return page
}

test('World 4-04 keeps progress through map, focus and viewport changes until New game', async (t) => {
  const page = await openSite(t, 1280, 800, 1, true)
  await page.goto('https://site.test/404.html')
  const scene = page.locator('#scene')
  const steps = (n) =>
    page.evaluate((n) => {
      for (let i = 0; i < n; i++) window.advance()
    }, n)
  await steps(1)
  await page.keyboard.down('d')
  await page.keyboard.down('Space')
  await steps(18)
  await page.keyboard.up('Space')
  await page.keyboard.up('d')
  await steps(6)
  assert.equal(await page.locator('#counter').textContent(), '1/100')
  await page.keyboard.press('m')
  assert.equal(await scene.getAttribute('data-phase'), 'map')
  const position = await page.locator('#avatar').boundingBox()
  assert.equal(await page.locator('#time').count(), 0)
  await steps(20)
  assert.deepEqual(await page.locator('#avatar').boundingBox(), position)
  await page.keyboard.press('Escape')
  assert.equal(await scene.getAttribute('data-phase'), 'playing')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  assert.equal(await scene.getAttribute('data-phase'), 'paused')
  await steps(20)
  assert.deepEqual(await page.locator('#avatar').boundingBox(), position)
  await page.locator('#resume').click()
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.locator('#counter').textContent(), '1/100')
  await page.locator('#map').click()
  await page.locator('#again').click()
  assert.equal(await scene.getAttribute('data-phase'), 'confirm')
  await page.locator('#again').click()
  assert.equal(await page.locator('#counter').textContent(), '0/100')
})

test('World 4-04 returns to Sunset Lake with only campfire discoveries on reload and Back', async (t) => {
  const page = await openSite(t, 390, 844, 1, true)
  const scene = page.locator('#scene')
  const counter = page.locator('#counter')
  await page.goto('https://site.test/404.html')
  const start = await page.locator('#avatar').boundingBox()
  async function checkStart() {
    assert.equal(await scene.getAttribute('data-region'), 'Sunset Lake')
    assert.equal(await scene.getAttribute('data-phase'), 'playing')
    assert.equal(await page.locator('#scene.playing').count(), 0)
    assert.deepEqual(await page.locator('#avatar').boundingBox(), start)
    assert.equal(await counter.textContent(), saved)
    assert.ok(await page.locator('#journal').isHidden())
  }
  async function walk() {
    await page.evaluate(() => window.advance())
    await page.keyboard.down('d')
    await page.evaluate(() => {
      for (let i = 0; i < 36; i++) window.advance(250)
    })
    assert.equal(await scene.getAttribute('data-region'), 'Twilight Ruins')
    const atFire = await counter.textContent()
    assert.notEqual(atFire, '0/100')
    await page.evaluate(() => {
      for (let i = 0; i < 4; i++) window.advance(250)
    })
    await page.keyboard.up('d')
    assert.notEqual(await counter.textContent(), atFire)
    return atFire
  }
  const saved = await walk()
  await page.reload()
  await checkStart()
  await walk()
  await page.locator('#home').click()
  await page.waitForURL('https://site.test/')
  await page.goBack()
  await checkStart()
  // Browser automation may disable the back/forward cache. Exercise its event explicitly.
  await walk()
  await page.keyboard.press('m')
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })),
  )
  await checkStart()
  await page.keyboard.press('m')
  assert.match(await page.locator('#stats').textContent(), /3\/14 fires/)
  await page.locator('#again').click()
  await page.locator('#resume').click()
  await page.reload()
  await checkStart()
  await page.keyboard.press('m')
  await page.locator('#again').click()
  await page.locator('#again').click()
  await page.reload()
  assert.equal(await counter.textContent(), '0/100')
})

test('Revisiting the starting camp saves the cabin coin, while pausing and respawning do not', async (t) => {
  const page = await openSite(t, 1280, 800, 1, true)
  await page.goto('https://site.test/404.html')
  const counter = page.locator('#counter')
  await page.evaluate(() => window.advance())
  await reachCabin(page)
  await page.keyboard.press('e')
  await page.evaluate(() => window.advance())
  assert.equal(await counter.textContent(), '1/100')
  await page.keyboard.press('m')
  await page.keyboard.press('Escape')
  assert.equal(await page.evaluate(() => localStorage.length), 0)
  await page.keyboard.press('e')
  await page.evaluate(() => window.advance())
  await page.keyboard.down('d')
  await page.evaluate(() => {
    for (let i = 0; i < 37; i++) window.advance()
  })
  await page.keyboard.up('d')
  assert.equal(await counter.textContent(), '2/100')
  await page.keyboard.press('r')
  await page.evaluate(() => window.advance(250))
  await page.evaluate(() => window.advance(250))
  await page.reload()
  assert.equal(await counter.textContent(), '1/100')
})

test('Campfire confirmation rises and expires, stays still with reduced motion and requires a save', async (t) => {
  const page = await openSite(t, 390, 844, 2, true, true)
  const sample = (ms) =>
    page.evaluate((ms) => {
      window.advance(ms)
      const canvas = document.querySelector('#game')
      const { width, height } = canvas
      const { data } = canvas.getContext('2d').getImageData(0, 0, width, height)
      // Read the checkmark and the bright core of the flare from the rendered pixels.
      let checkY = null,
        flare = false
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] !== 255 || data[i + 3] !== 255) continue
        if (data[i + 1] === 218 && data[i + 2] === 86) checkY = Math.floor(i / (4 * width))
        if (data[i + 1] === 248 && data[i + 2] === 188) flare = true
      }
      return { checkY, flare }
    }, ms)
  const arrive = async () => {
    await page.keyboard.down('d')
    await page.evaluate(() => {
      for (let i = 0; i < 17; i++) window.advance(250)
    })
    await page.keyboard.up('d')
    return sample(200)
  }
  const idle = { checkY: null, flare: false }
  await page.goto('https://site.test/404.html')
  assert.deepEqual(await sample(50), idle)
  const lit = await arrive()
  assert.ok(lit.flare && lit.checkY !== null)
  await sample(250)
  const rising = await sample(250)
  assert.ok(!rising.flare && rising.checkY !== null && rising.checkY < lit.checkY)
  await sample(250)
  assert.deepEqual(await sample(250), idle)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload()
  assert.deepEqual(await sample(50), idle)
  const still = await arrive()
  assert.ok(!still.flare && still.checkY !== null)
  assert.deepEqual(await sample(250), still)

  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.reload()
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Full', 'QuotaExceededError')
    }
    window.advance()
  })
  assert.deepEqual(await arrive(), idle)
})

test('World 4-04 can run and jump with two independent touches', async (t) => {
  if (browser.browserType() !== chromium) return t.skip('Multi-touch injection uses Chromium CDP')
  const page = await openSite(t, 390, 844, 2, true, true)
  await page.goto('https://site.test/404.html')
  const client = await page.context().newCDPSession(page)
  const point = async (key, id) => {
    const box = await page.locator('[data-key=' + key + ']').boundingBox()
    return { id, x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  const touch = (type, ...touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints })
  const right = await point('right', 1)
  const jump = await point('jump', 2)
  await page.evaluate(() => window.advance())
  await touch('touchStart', right)
  await touch('touchStart', right, jump)
  await page.evaluate(() => {
    for (let i = 0; i < 18; i++) window.advance()
  })
  await touch('touchEnd', jump)
  assert.equal(await page.locator('.down').getAttribute('data-key'), 'right')
  await touch('touchEnd', right)
  await page.evaluate(() => {
    for (let i = 0; i < 6; i++) window.advance()
  })
  assert.equal(await page.locator('.down').count(), 0)
  assert.equal(await page.locator('#counter').textContent(), '1/100')
  await page.keyboard.press('r')
  assert.equal(await page.locator('#counter').textContent(), '1/100')
  assert.equal(await page.locator('#scene.playing').count(), 1)
})

async function reachCabin(page) {
  await page.keyboard.down('a')
  await page.evaluate(() => {
    for (let i = 0; i < 18; i++) window.advance()
  })
  await page.keyboard.up('a')
  await page.evaluate(() => window.advance())
}

test('World 4-04 ignores scenery clicks and E only interacts in range', async (t) => {
  const page = await openSite(t, 1280, 800, 1, true)
  await page.goto('https://site.test/404.html')
  await page.evaluate(() => window.advance())
  assert.equal(await page.getByRole('button', { name: 'Explore' }).count(), 0)
  await page.mouse.click(980, 470)
  await page.keyboard.press('e')
  await page.evaluate(() => {
    for (let i = 0; i < 10; i++) window.advance()
  })
  assert.equal(await page.locator('#scene.playing').count(), 0)
  await reachCabin(page)
  assert.ok(await page.locator('[data-key=use]').isHidden())
  await page.keyboard.press('e')
  await page.evaluate(() => window.advance())
  assert.equal(await page.locator('#counter').textContent(), '1/100')
  await page.keyboard.press('e')
  await page.evaluate(() => window.advance())
  // The camera tracks the player. The next coin marks the crossing back to the bridge.
  await page.keyboard.down('d')
  await page.evaluate(() => {
    for (let i = 0; i < 36; i++) window.advance()
  })
  await page.keyboard.up('d')
  assert.equal(await page.locator('#counter').textContent(), '2/100')
  for (const [width, height] of [
    [390, 844],
    [568, 320],
    [3440, 1440],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => window.dispatchEvent(new Event('resize')))
    const boxes = await page
      .locator('.pad button:visible,#avatar')
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()))
    for (const a of boxes) {
      assert.ok(
        a.left >= 0 && a.right <= width && a.top >= 0 && a.bottom <= height,
        JSON.stringify({ width, height, a }),
      )
      for (const b of boxes)
        if (a !== b)
          assert.ok(
            a.left >= b.right || a.right <= b.left || a.bottom <= b.top || a.top >= b.bottom,
            JSON.stringify({ width, height, a, b }),
          )
    }
  }
})
test('Touch actions replace the down arrow only beside an object and scenery taps do nothing', async (t) => {
  const page = await openSite(t, 390, 844, 2, true, true)
  await page.goto('https://site.test/404.html')
  const use = page.locator('[data-key=use]')
  const drop = page.locator('[data-key=drop]')
  const jump = page.locator('[data-key=jump]')
  const position = await jump.boundingBox()
  assert.ok(await use.isHidden())
  assert.ok(await drop.isVisible())
  await page.evaluate(() => window.advance())
  await page.touchscreen.tap(330, 530)
  await page.evaluate(() => window.advance(250))
  assert.equal(await page.locator('#scene.playing').count(), 0)
  await reachCabin(page)
  assert.ok(await drop.isHidden())
  assert.deepEqual(await jump.boundingBox(), position)
  await page.getByRole('button', { name: 'Enter', exact: true }).tap()
  await page.evaluate(() => window.advance())
  assert.equal(await page.locator('#counter').textContent(), '1/100')
  await page.setViewportSize({ width: 568, height: 320 })
  await page.evaluate(() => window.dispatchEvent(new Event('resize')))
  await page.getByRole('button', { name: 'Leave', exact: true }).tap()
  await page.evaluate(() => window.advance())
  assert.equal(await use.textContent(), 'Enter')
  await page.keyboard.press('r')
  assert.ok(await use.isHidden())
  assert.ok(await drop.isVisible())
})

test('Every camp renders and lights in one uninterrupted walk across the world', async (t) => {
  const page = await openSite(t, 844, 390, 1, true)
  const { camps, left, right, start } = await import('../games/world-404/atlas.js')
  const { speed } = await import('../games/world-404/game.js')
  await page.goto('https://site.test/404.html')
  await page.evaluate(() => window.advance())
  for (const [key, distance] of [
    ['a', start.x - left],
    ['d', right - left],
  ]) {
    await page.keyboard.down(key)
    await page.evaluate(
      (frames) => {
        for (let i = 0; i < frames; i++) window.advance(250)
      },
      Math.ceil((distance * 4) / speed) + 1,
    )
    await page.keyboard.up(key)
    await page.keyboard.press('r')
    assert.ok(await page.locator('#avatar').isVisible())
    assert.equal(await page.locator('#scene').getAttribute('data-phase'), 'playing')
  }
  await page.keyboard.press('m')
  assert.ok(
    (await page.locator('#stats').textContent()).endsWith(`${camps.length}/${camps.length} fires`),
  )
})

async function playRoom(page) {
  const tick = (ms = 50) =>
    page.evaluate((ms) => {
      for (; ms > 250; ms -= 250) window.advance(250)
      window.advance(ms)
    }, ms)
  const move = async (distance) => {
    const key = distance > 0 ? 'd' : 'a'
    await page.keyboard.down(key)
    await tick((Math.abs(distance) * 1000) / 196)
    await page.keyboard.up(key)
    await tick(300)
  }
  const press = async (key = 'e', ms = 50) => {
    await page.keyboard.press(key)
    await tick(ms)
  }
  await page.goto('https://site.test/404.html')
  await tick()
  return { tick, move, press }
}

test('Touch interior controls open the bookcase, descend and return without a save', async (t) => {
  const page = await openSite(t, 320, 568, 2, true, true)
  const { tick, move } = await playRoom(page)
  const tap = async (label, ms = 50) => {
    await page.getByRole('button', { name: label, exact: true }).tap()
    await tick(ms)
  }
  await reachCabin(page)
  await tap('Enter')
  assert.equal(await page.locator('#area').textContent(), 'Keeper’s Cabin')
  await move(-118)
  await tap('Pull')
  await tap('Down', 1200)
  assert.equal(await page.locator('#area').textContent(), 'Root Cellar')
  await page.setViewportSize({ width: 568, height: 320 })
  await page.evaluate(() => window.dispatchEvent(new Event('resize')))
  await tap('Climb', 1200)
  await move(118)
  await tap('Leave')
  assert.equal(await page.evaluate(() => localStorage.length), 0)
  assert.equal(await page.locator('#area').textContent(), 'Sunset Lake')
})

test('All interiors render from the trail and the telescope pans, pauses and closes', async (t) => {
  const page = await openSite(t, 1280, 720, 1, true)
  const { move, press, tick } = await playRoom(page)
  const { places } = await import('../games/world-404/interiors/places.js')
  const { spawnX } = await import('../games/world-404/atlas.js')
  const area = page.locator('#area')
  let position = spawnX
  for (const place of places.toSorted((a, b) => a.doors[0].outside - b.doors[0].outside)) {
    const door = place.doors[0]
    await move(door.outside - position)
    await press()
    assert.equal(await area.textContent(), door.floor.name)
    assert.ok(await page.locator('#avatar').isVisible())
    if (place.id === 'observatory') break
    await press()
    position = door.outside
  }
  await move(263)
  await press('w', 1200)
  assert.equal(await area.textContent(), 'Star Dome')
  await move(-205)
  await press()
  assert.equal(await area.textContent(), 'Whispering Pines')
  assert.ok(await page.locator('#avatar').isHidden())
  await press('d', 900)
  assert.equal(await area.textContent(), 'Keeper’s Cabin')
  await page.keyboard.press('m')
  assert.ok(await page.locator('#journal').isVisible())
  await page.keyboard.press('Escape')
  await tick()
  await page.setViewportSize({ width: 3440, height: 1440 })
  await page.evaluate(() => window.dispatchEvent(new Event('resize')))
  await press()
  assert.equal(await area.textContent(), 'Star Dome')
  assert.ok(await page.locator('#avatar').isVisible())
  await press('r')
  assert.equal(await area.textContent(), 'Observatory')
})

test('Lantern Hollow streams between the lake, waterfall and wharf without a warp or early save', async (t) => {
  const page = await openSite(t, 1280, 720, 1, true)
  const { move, press, tick } = await playRoom(page)
  const area = page.locator('#area')
  await move(308)
  await press('s', 1800)
  assert.equal(await area.textContent(), 'Lantern Hollow')
  await move(350)
  await press()
  await move(128)
  await press('s', 1800)
  assert.equal(await area.textContent(), 'Sunken Wharf')
  await press('w', 1800)
  await move(321)
  await press('w', 1400)
  assert.equal(await area.textContent(), 'Sunset Lake')
  assert.equal(await page.evaluate(() => localStorage.length), 0)
  await move(-211)
  await tick(100)
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem('hermretro.world404.camp.v2')))
  for (const id of ['roots', 'boards', 'well', 'falls'])
    assert.ok(state.discoveries.includes('hollow:' + id))
  await page.reload()
  await tick()
  assert.equal(await page.locator('#scene').getAttribute('data-region'), 'Sunset Lake')
  await move(308)
  await press('s', 1800)
  await move(439)
  await press('e', 1800)
  assert.equal(await area.textContent(), 'Sunken Wharf')
})

test('Lantern Hollow touch controls survive rotation, a dive, a map visit and a reset', async (t) => {
  const page = await openSite(t, 390, 844, 2, true, true)
  const { tick, move } = await playRoom(page)
  await move(308)
  const tap = async (label) => {
    await page.getByRole('button', { name: label, exact: true }).tap()
    await tick(1900)
  }
  await tap('Down')
  await move(-147)
  await tap('Down')
  const area = page.locator('#area')
  assert.equal(await area.textContent(), 'The Blue Cistern')
  await page.setViewportSize({ width: 568, height: 320 })
  await page.evaluate(() => window.dispatchEvent(new Event('resize')))
  await move(-172)
  const dive = await page.locator('[data-key=drop]').boundingBox()
  await page.mouse.move(dive.x + dive.width / 2, dive.y + dive.height / 2)
  await page.mouse.down()
  await tick(1150)
  await move(-215)
  await page.mouse.up()
  await page.keyboard.press('m')
  assert.match(await page.locator('#location').textContent(), /The Blue Cistern/)
  await page.keyboard.press('Escape')
  await tick()
  await page.keyboard.press('r')
  assert.equal(await page.evaluate(() => localStorage.length), 0)
  assert.equal(await page.locator('#scene').getAttribute('data-region'), 'Sunset Lake')
  assert.ok(await page.locator('#avatar').isVisible())
  await tick()
  await move(105)
  await move(-128)
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem('hermretro.world404.camp.v2')))
  assert.ok(state.discoveries.includes('hollow:pearl'))
})

test('Canvas renderer keeps water moving, cellar lights hidden and the ladder clear', async (t) => {
  const page = await openSite(t, 960, 320, 1, true)
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, options) {
      return type === 'webgl2' ? null : get.call(this, type, options)
    }
  })
  const { move, press, tick } = await playRoom(page)
  const layer = page.locator('.optics:visible')
  assert.equal(await page.locator('#game').getAttribute('data-renderer'), 'canvas')
  const pixels = (x, y, w, h) =>
    layer.evaluate(
      (el, [x, y, w, h]) => {
        const data = el.getContext('2d').getImageData(x, y, w, h).data
        return data.reduce((total, n) => total + n, 0)
      },
      [x, y, w, h],
    )
  const water = await pixels(435, 258, 143, 45)
  assert.ok(water > 0)
  await tick(500)
  assert.notEqual(await pixels(435, 258, 143, 45), water)
  await move(-178)
  await press('e', 800)
  assert.equal(await page.locator('#area').textContent(), 'Keeper’s Cabin')
  // A locked room must not emit through the solid bricks underneath the shelves.
  assert.equal(await pixels(350, 262, 30, 30), 0)
  await move(-118)
  await press('e', 500)
  assert.ok((await pixels(350, 262, 30, 30)) > 0)
  await move(118)
  await press('e', 600)
  await move(5160)
  await press('e', 800)
  assert.equal(await page.locator('#area').textContent(), 'Crystal Caverns')
  // The lake spans both sides of the ladder. The rails and rungs are in front.
  const x = await page
    .locator('#avatar')
    .evaluate((el) => Math.round(parseFloat(el.style.left) * 9.6) + 514 - 68)
  assert.ok((await pixels(x - 40, 254, 20, 34)) > 0)
  assert.equal(await pixels(x - 11, 254, 22, 34), 0)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await tick(100)
  const quiet = await pixels(0, 0, 960, 320)
  await tick(1200)
  assert.equal(await pixels(0, 0, 960, 320), quiet)
})

test('WebGL2 renderer draws the lake and recovers from context loss without restarting', async (t) => {
  const page = await openSite(t, 800, 480, 1, true)
  if (
    !(await page.evaluate(
      () => !!document.createElement('canvas').getContext('webgl2')?.getExtension('WEBGL_lose_context'),
    ))
  )
    return t.skip('WebGL2 context loss is unavailable on this browser')
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, options) {
      if (type === 'webgl2')
        options = { ...options, preserveDrawingBuffer: true, failIfMajorPerformanceCaveat: false }
      return get.call(this, type, options)
    }
  })
  const { move, tick } = await playRoom(page)
  const scene = page.locator('#game')
  assert.equal(await scene.getAttribute('data-renderer'), 'webgl2')
  const layer = page.locator('.optics:visible')
  await move(170)
  const check = () =>
    layer.evaluate((el) => {
      const gl = el.getContext('webgl2')
      const data = new Uint8Array(el.width * el.height * 4)
      gl.readPixels(0, 0, el.width, el.height, gl.RGBA, gl.UNSIGNED_BYTE, data)
      return gl.getError() === gl.NO_ERROR && data.subarray(0, el.width * 4 * 55).some((v) => v)
    })
  assert.ok(await check())
  const avatar = page.locator('#avatar')
  const x = await avatar.evaluate((el) => el.style.left)
  await layer.evaluate((el) => {
    window.loss = el.getContext('webgl2').getExtension('WEBGL_lose_context')
    window.loss.loseContext()
  })
  await page.locator('#game[data-renderer=canvas]').waitFor()
  assert.ok(
    await layer.evaluate((el) =>
      el
        .getContext('2d')
        .getImageData(0, 0, el.width, el.height)
        .data.some((v) => v),
    ),
  )
  assert.equal(await avatar.evaluate((el) => el.style.left), x)
  await page.evaluate(() => window.loss.restoreContext())
  await page.locator('#game[data-renderer=webgl2]').waitFor()
  await tick(50)
  assert.ok(await check())
  assert.equal(await avatar.evaluate((el) => el.width), 104)
})

test('Moonstep Pool on touch keeps its exit at sunset and only persists at a camp', async (t) => {
  const page = await openSite(t, 390, 844, 2, true, true)
  const { move, tick } = await playRoom(page)
  const tap = async (id) => {
    await page.locator(id).tap()
    await tick(550)
  }
  const use = '[data-key="use"]'
  await tap('#night')
  await move(183)
  assert.equal(await page.locator(use).textContent(), 'Enter')
  await tap(use)
  assert.equal(await page.locator('#area').textContent(), 'Moonstep Pool')
  await tap('#night')
  await page.setViewportSize({ width: 844, height: 390 })
  await page.evaluate(() => window.dispatchEvent(new Event('resize')))
  await tap(use)
  assert.equal(await page.locator(use).textContent(), 'Enter')
  const save = () => page.evaluate(() => JSON.parse(localStorage.getItem('hermretro.world404.camp.v2')))
  assert.equal(await save(), null)
  await move(-206)
  assert.ok((await save()).discoveries.includes('nature:tide'))
  await page.reload()
  await tick()
  await move(183)
  assert.equal(await page.locator('#scene.night').count(), 0)
  assert.equal(await page.locator(use).textContent(), 'Enter')
})
