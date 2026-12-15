import { ProjectError } from '../problem.mjs'
import { chromium } from 'playwright-core'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

// Bundle precisely the same renderer and simulation used by the player. The
// capture document never serves a port, runs a game loop, or touches a save.
export async function capture(file, sim, options) {
  if (!file?.endsWith('.png')) throw new ProjectError('Expected capture <new-file.png>')
  const image = await renderFrame(sim, options)
  await writeFile(file, Buffer.from(image, 'base64'), { flag: 'wx' })
  return {
    file: resolve(file),
    width: options.panorama ? 1920 : options.phone ? 280 : 480,
    height: 270,
    tick: sim.tick,
  }
}

export async function renderFrame(sim, options) {
  return browserScene(sim, options)
}

export async function profile(sim, options) {
  return browserScene(sim, options, true)
}

async function browserScene(sim, { x, y, region, low, config, phone, panorama }, measure = false) {
  if (region && !sim.map.regions.has(region)) throw new ProjectError('Unknown region ' + region)
  if ((x !== undefined || y !== undefined || region) && ![Number(x), Number(y)].every(Number.isFinite))
    throw new ProjectError('Specify both x and y for a free camera')
  const modulePath = (name) => fileURLToPath(new URL('../../lib/' + name + '/index.js', import.meta.url))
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
    const width = panorama ? 1920 : phone ? 280 : 480
    const image = page.evaluate(
      ({ world, save, view, width, quality, measure }) => {
        const { buildWorld, createSimulation, createRenderer, projectOptions, settings } =
          window.Hermatic
        const { simulation, art } = projectOptions(world, settings)
        const scene = createSimulation(buildWorld(world), simulation)
        scene.load(save)
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = 270
        const renderer = createRenderer(canvas, { ...art, quality })
        if (view) renderer.setView(view)
        if (measure) {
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
            height: 270,
          }
        }
        renderer.draw(scene)
        return canvas.toDataURL('image/png').split(',')[1]
      },
      {
        world: sim.map.world,
        save: sim.save(),
        width,
        measure,
        quality: low ? 'low' : 'high',
        view: x === undefined ? null : { x: +x, y: +y, region: region ?? sim.player.region },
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
