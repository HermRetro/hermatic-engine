import { ProjectError } from '../problem.mjs'
import { chromium } from 'playwright-core'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { rangeOf } from '../../lib/art/plans.js'
import { ecologyOf } from '../../lib/ecology/index.js'
import { startle } from './startle.mjs'
import { cast } from './whereabouts.mjs'

// Bundle precisely the same renderer and simulation used by the player. The
// capture document never serves a port, runs a game loop, or touches a save.
export async function capture(file, sim, options) {
  if (!file?.endsWith('.png')) throw new ProjectError('Expected capture <new-file.png>')
  const number = (value) => (value === undefined ? undefined : value.trim() ? Number(value) : NaN)
  const { width, height } = frameOf(sim, options)
  const strip = stripOf({
    hour: options.hour,
    hours: options.hours?.split(',').map(number),
    frames: number(options.frames),
    every: number(options.every),
    startle: options.startle,
  })
  const { png, cells, ...size } = strip
    ? await renderStrip(sim, { ...options, ...strip })
    : { png: await renderFrame(sim, options), width, height }
  await writeFile(file, Buffer.from(png, 'base64'), { flag: 'wx' })
  return { file: resolve(file), ...size, tick: sim.tick, ...(cells && { cells }) }
}

// The largest picture that shows a region whole.
const largest = { width: 1920, height: 1080 }

/** The size of the view, and where it lies when it shows a region whole. */
export function frameOf({ map, player }, { whole, panorama, phone, region, x, y, follow }) {
  const view = { width: panorama ? 1920 : phone ? 280 : 480, height: 270 }
  if (!whole) return view
  if (panorama || phone || follow !== undefined || x !== undefined || y !== undefined)
    throw new ProjectError('A whole region sets its own view. Leave out the camera, panorama and phone')
  const at = region ?? player.region
  if (!map.regions.has(at)) throw new ProjectError('Unknown region ' + at)
  const { left, top, right, bottom } = rangeOf(map, map.regions.get(at), view)
  const [width, height] = [Math.ceil(right - left), Math.ceil(bottom - top)]
  if (width > largest.width || height > largest.height)
    throw new ProjectError(
      `"${at}" is ${width} by ${height} pixels, and a picture holds up to 1920 by 1080. Capture it in parts with panorama`,
    )
  return { width, height, view: { region: at, x: left, y: top } }
}

/**
 * A strip shows one place at each listed hour, or a number of frames a fixed
 * number of ticks apart. Startling an animal takes a burst of frames from the
 * moment it leaves. Returns null for a single frame.
 */
export function stripOf({ hour, hours, frames, every, startle }) {
  if (startle !== undefined) {
    if (hours !== undefined) throw new ProjectError('Startle an animal at one hour, not several')
    frames ??= 12
    if (frames < 5) throw new ProjectError('Expected 5–24 frames to startle an animal')
    every ??= 12
  }
  if (hours !== undefined) {
    if (hour !== undefined || frames !== undefined)
      throw new ProjectError('Choose one of hour, hours or frames')
    if (every !== undefined) throw new ProjectError('Set every with frames, not hours')
    if (!(hours.length >= 1 && hours.length <= 12 && hours.every((h) => h >= 0 && h < 24)))
      throw new ProjectError('Expected 1–12 hours in [0, 24)')
    return { hours }
  }
  if (frames === undefined) {
    if (every !== undefined) throw new ProjectError('Set frames with every')
    return null
  }
  if (!(Number.isInteger(frames) && frames >= 2 && frames <= 24))
    throw new ProjectError('Expected 2–24 frames')
  every ??= 30
  if (!(Number.isInteger(every) && every >= 1 && every <= 7200))
    throw new ProjectError('Expected every 1–7200 ticks')
  return { frames, every, ...(startle !== undefined && { startle }) }
}

export async function renderFrame(sim, options) {
  return browserScene(sim, options)
}

/** Draw a labelled grid of frames. Each cell is the same view as renderFrame. */
export async function renderStrip(sim, options) {
  return browserScene(sim, options, 'strip')
}

export async function profile(sim, options) {
  return browserScene(sim, options, 'profile')
}

async function browserScene(sim, options, mode = 'frame') {
  const { x, y, region, low, config, story, hours, frames, every } = options
  const { width, height, view } = frameOf(sim, options)
  let { follow } = options
  if (region && !sim.map.regions.has(region)) throw new ProjectError('Unknown region ' + region)
  if (
    !view &&
    (x !== undefined || y !== undefined || region) &&
    ![Number(x), Number(y)].every(Number.isFinite)
  )
    throw new ProjectError('Specify both x and y for a free camera')
  const animals = ecologyOf(sim.map.world, options.ecology)?.fauna?.map(({ id }) => id) ?? []
  if (follow !== undefined) {
    if (x !== undefined) throw new ProjectError('Follow someone or place a free camera, not both')
    follow = cast(story).find(({ id }) => id === follow)?.actor ?? follow
    if (!sim.map.entities.has(follow) && !animals.includes(follow))
      throw new ProjectError((animals.length ? 'Unknown entity or animal ' : 'Unknown entity ') + follow)
  }
  if (options.startle !== undefined && !animals.includes(options.startle))
    throw new ProjectError(
      animals.length
        ? `No animal "${options.startle}". Name one of ` + animals.join(', ')
        : 'This world has no animals. Add them to its ecology',
    )
  const burst = options.startle === undefined ? null : startle(sim, options.startle, { frames, every })
  const modulePath = (name) => fileURLToPath(new URL('../../lib/' + name + '/index.js', import.meta.url))
  const wherePath = fileURLToPath(new URL('./whereabouts.mjs', import.meta.url))
  const entry = resolve('virtual-hermatic-capture.mjs')
  const result = await build({
    configFile: false,
    envDir: false,
    publicDir: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'capture',
        resolveId: (id) => (id === entry ? id : undefined),
        load(id) {
          if (id !== entry) return
          const modules = ['simulation', 'world', 'art', 'authoring'].map(
            (name) => 'export * from ' + JSON.stringify(modulePath(name)),
          )
          modules.push('export { whereabouts } from ' + JSON.stringify(wherePath))
          if (config) modules.push('export * as settings from ' + JSON.stringify(resolve(config)))
          return modules.join('\n')
        },
      },
    ],
    build: {
      write: false,
      lib: { entry, name: 'Hermatic', formats: ['iife'], fileName: 'frame' },
    },
  })
  const { output } = Array.isArray(result) ? result[0] : result
  const browser = await chromium.launch().catch(() => {
    throw new ProjectError(
      'Chromium did not launch. Run npm run setup on the engine host and verify browser dependencies.',
    )
  })
  let timeout
  try {
    const page = await browser.newPage({ offline: true })
    await page.addScriptTag({ content: output.find((item) => item.type === 'chunk').code })
    const image = page.evaluate(
      ({ world, save, view, follow, width, height, quality, mode, strip, story, stage }) => {
        const {
          buildWorld,
          createSimulation,
          createRenderer,
          projectOptions,
          rangeOf,
          settings,
          whereabouts,
        } = window.Hermatic
        const { simulation, art } = projectOptions(world, {
          ...settings,
          story: story ?? settings?.story,
        })
        const scene = createSimulation(buildWorld(world), simulation)
        scene.load(save)
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const renderer = createRenderer(canvas, { ...art, quality })
        if (view) renderer.setView(view)
        const clamp = (value, low, high) => Math.max(low, Math.min(high, value))
        // Frame someone as the game frames the player. While they are out of sight the view holds.
        function track() {
          const person = follow && whereabouts(scene, follow)
          look(person)
          return person
        }
        function look(person) {
          if (person) {
            const { left, top, right, bottom } = rangeOf(
              scene.map,
              scene.map.regions.get(person.region),
              canvas,
            )
            renderer.setView({
              region: person.region,
              x: clamp(person.x - width / 2, left, right - width),
              y: clamp(person.y - height * 0.73, top, bottom - height),
            })
          }
        }
        // A view that stays put shows how far an animal goes.
        if (!view) look(stage)
        if (mode === 'profile') {
          const samples = []
          const context = canvas.getContext('2d')
          for (let i = 0; i < 180; i++) {
            const start = performance.now()
            scene.step({ right: true })
            scene.step({ right: true })
            renderer.draw(scene)
            context.getImageData(0, 0, 1, 1)
            samples.push(performance.now() - start)
          }
          const coldMs = samples.shift()
          samples.sort((a, b) => a - b)
          return {
            workload:
              'Headless Chromium, 180 frames, two physics steps and one canvas readback per frame',
            coldMs,
            medianMs: samples[89],
            p95Ms: samples[170],
            maxMs: samples.at(-1),
            cache: renderer.stats(),
            quality,
            width,
            height,
          }
        }
        if (mode === 'frame') {
          track()
          renderer.draw(scene)
          return canvas.toDataURL('image/png').split(',')[1]
        }
        // Compose the strip here, so a capture needs no image library.
        const count = strip.hours?.length ?? strip.steps?.length ?? strip.frames
        const columns = Math.min(count, Math.max(1, Math.floor(1920 / width)))
        const band = 14,
          gap = 2
        const sheet = document.createElement('canvas')
        sheet.width = columns * width + (columns - 1) * gap
        sheet.height = Math.ceil(count / columns) * (band + height + gap) - gap
        const ink = sheet.getContext('2d')
        ink.fillStyle = '#14112b'
        ink.fillRect(0, 0, sheet.width, sheet.height)
        ink.font = '10px monospace'
        ink.textBaseline = 'middle'
        const cells = []
        const clock = (hour) => {
          const minutes = Math.floor(hour * 60)
          const pad = (n) => String(n).padStart(2, '0')
          return pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60)
        }
        for (let i = 0; i < count; i++) {
          if (strip.hours) {
            scene.load(save)
            scene.setHour(strip.hours[i])
          } else if (strip.steps) {
            for (const { input, ticks } of strip.steps[i].moves)
              for (let t = 0; t < ticks; t++) scene.step(input)
          } else if (i) for (let t = 0; t < strip.every; t++) scene.step({})
          const person = track()
          renderer.draw(scene)
          const time = strip.hours
            ? clock(strip.hours[i])
            : (strip.steps?.[i].label ??
              '+' + ((i * strip.every) / 120).toFixed(2) + ' s · tick ' + scene.tick)
          const place = person ? scene.map.regions.get(person.region).name : 'out of sight'
          const doing = person && !scene.map.entities.has(follow) ? ' · ' + person.activity : ''
          const label = follow ? time + ' · ' + follow + ' · ' + place + doing : time
          const left = (i % columns) * (width + gap)
          const top = Math.floor(i / columns) * (band + height + gap)
          ink.fillStyle = '#f4e2c0'
          ink.fillText(label, left + 4, top + band / 2)
          ink.drawImage(canvas, left, top + band)
          cells.push({
            label,
            tick: scene.tick,
            hour: Math.round(scene.environment.hour * 100) / 100,
            ...(person && { region: person.region, x: Math.round(person.x), y: Math.round(person.y) }),
          })
        }
        return {
          png: sheet.toDataURL('image/png').split(',')[1],
          width: sheet.width,
          height: sheet.height,
          cells,
        }
      },
      {
        world: sim.map.world,
        save: burst?.save ?? sim.save(),
        stage: burst?.stage,
        width,
        height,
        mode,
        story,
        follow,
        strip: { hours, frames, every, steps: burst?.steps },
        quality: low ? 'low' : 'high',
        view: view ?? (x === undefined ? null : { x: +x, y: +y, region: region ?? sim.player.region }),
      },
    )
    const deadline = new Promise((_, reject) => {
      timeout = setTimeout(
        () => reject(new ProjectError('Capture exceeded 60 seconds. Check game rendering hooks.')),
        60000,
      )
    })
    return await Promise.race([image, deadline])
  } finally {
    clearTimeout(timeout)
    await browser.close()
  }
}
