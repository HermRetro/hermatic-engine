import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { compileWorld } from '../project.mjs'
import { projectLimit, writeMap } from '../world-file.mjs'
import { createSimulation } from '../../lib/simulation/index.js'
import { createProject, linkProject } from './create.mjs'
import { inspect, measure, nearby, payload } from './report.mjs'
import { runScenario, snapshot } from './scenario.mjs'
import { gameHooks } from './story.mjs'
import { analysisOptions, passes, startOptions, validateProject } from './validate.mjs'

const help = {
  commands: [
    'library help',
    'create <new-directory>',
    'link <project-directory>',
    'validate [--strict] [--config game.mjs]',
    'analyze [baseline.json] [--gap N] [--checks file.json]',
    'journey [entity] [--ticks N] [--attempts N]',
    'inspect [region|surface|entity]',
    'query <region> --x N --y N [--radius N]',
    'shape <surface> [--profile rolling|terrace|dune|cliff-edge] [--amplitude N] [--wavelength N] [--seed N] [--save]',
    'furnish <region> [--purpose home|tavern|shop|workshop|kitchen|bedroom|study|storeroom|chapel|ship-cabin] [--density sparse|lived-in|full] [--surface ID] [--seed N] [--save]',
    'simulate [--ticks N]',
    'playtest <route.json>',
    'explore <entity>',
    'day [person] [--hours N,N] [--route route.json]',
    'forecast [--day N] [--days N] [--hours N,N]',
    'capture <new.png> [--route route.json] [--hour N | --hours N,N | --frames N [--every ticks] | --startle animal] [--low] [--phone|--panorama] [--follow person|animal | --region ID --x N --y N | [--region ID] --whole]',
    'benchmark [--seconds N]',
    'profile [--low] [--phone]',
    'edit',
    'mcp (--project <game-directory> [--config game.mjs | --adapter tools/agent.mjs] | --workspace <directory> | --library <directory> [--manage]) [--read-only] [--http <port>]',
    'export web|portable|pwa|webview|native [--wasm] [--streaming] [--fast]',
  ],
  options:
    'Read ./world.json and the story.json beside it by default. Pass --world <file>, --story <file> or --config <trusted.mjs> for simulation and art hooks.',
}

const string = { type: 'string' },
  boolean = { type: 'boolean' }
const read = async (path) => JSON.parse(await readFile(path, 'utf8'))

const parameters = {
  world: string,
  story: string,
  gap: string,
  checks: string,
  attempts: string,
  config: string,
  route: string,
  profile: string,
  amplitude: string,
  wavelength: string,
  seed: string,
  purpose: string,
  density: string,
  surface: string,
  save: boolean,
  strict: boolean,
  region: string,
  x: string,
  y: string,
  radius: string,
  low: boolean,
  wasm: boolean,
  streaming: boolean,
  fast: boolean,
  hour: string,
  hours: string,
  day: string,
  days: string,
  frames: string,
  every: string,
  follow: string,
  startle: string,
  phone: boolean,
  panorama: boolean,
  whole: boolean,
  ticks: string,
  seconds: string,
  help: boolean,
}

// parseArgs reads a value such as -480 as an option. Attach it to the option it follows.
function attachNegatives(args) {
  const joined = []
  for (const arg of args) {
    const option = joined.at(-1)
    if (
      /^-\.?\d/.test(arg) &&
      /^--[a-z]+$/.test(option) &&
      parameters[option.slice(2)]?.type === 'string'
    )
      joined[joined.length - 1] = option + '=' + arg
    else joined.push(arg)
  }
  return joined
}

export async function main() {
  if (process.argv[2] === 'library') {
    const { libraryCommand } = await import('../library/cli.mjs')
    return libraryCommand(process.argv.slice(3))
  }
  const { positionals, values } = parseArgs({
    args: attachNegatives(process.argv.slice(2)),
    allowPositionals: true,
    options: parameters,
  })
  const [command, target] = positionals
  if (!command || values.help || command === 'help') return help
  if (positionals.length > 2) throw Error('Unexpected arguments')
  if (command === 'link') return linkProject(target)
  if (command === 'create') return createProject(target)
  if (command === 'edit') {
    const { startEditor } = await import('./edit.mjs')
    return startEditor(values)
  }
  if (!help.commands.some((line) => line.split(' ')[0] === command))
    throw Error('Unknown command ' + command)
  const file = resolve(values.world ?? 'world.json')
  const world = await read(file)
  const hooks = await gameHooks(
    dirname(file),
    values.config && resolve(values.config),
    values.story && resolve(values.story),
  )
  if (command === 'validate') {
    const diagnostics = validateProject(world, hooks)
    // Without --config the artists, ecology and climate are out of sight.
    const ok = passes(diagnostics, { strict: values.strict, hooked: !!values.config })
    if (!ok) process.exitCode = 1
    return { ok, diagnostics }
  }
  if (command === 'shape') {
    if (!target) throw Error('Expected shape <surface>')
    const { shapeWorld } = await import('./shape.mjs')
    const maxSlope = hooks.simulation?.movement?.maxSlope
    const { report, world: shaped } = shapeWorld(world, target, { ...values, maxSlope })
    if (values.save) writeMap(file, shaped, world, compileWorld, projectLimit)
    return { ...report, saved: !!values.save }
  }
  if (command === 'furnish') {
    if (!target) throw Error('Expected furnish <region>')
    const { furnishWorld } = await import('./furnish.mjs')
    const { story, ecology } = hooks
    const { report, world: furnished } = furnishWorld(world, target, { ...values, story, ecology })
    if (values.save) writeMap(file, furnished, world, compileWorld, projectLimit)
    return { ...report, saved: !!values.save }
  }
  const map = compileWorld(world)
  if (command === 'export') {
    if (!target || values.world)
      throw Error('Select an export target from the project root with world.json')
    if (target === 'native') {
      if (values.streaming) throw Error('Streaming requires a browser export')
      const { exportNative } = await import('../native/export.mjs')
      return exportNative({
        wasm: values.wasm,
        fast: values.fast,
        id: world.id,
        world,
        config: values.config,
        story: hooks.story,
      })
    }
    if (values.story)
      throw Error('A browser export builds the project’s own main.js. Save the story as story.json')
    if (values.fast) throw Error('The fast player belongs to native exports')
    const { exportWeb } = await import('../web.mjs')
    const { files, wasm, stats } = await exportWeb({
      streaming: values.streaming,
      id: world.id,
      target,
      wasm: values.wasm,
      logLevel: 'error',
    })
    return {
      files,
      ...(stats ? { stats } : {}),
      ...(values.wasm ? { wasm } : {}),
      ...payload(files, '.', target),
    }
  }
  // A story that cannot start yet stops neither a look at the map nor its analysis.
  const lenient = ['analyze', 'inspect', 'query'].includes(command)
  const options = lenient ? analysisOptions(world, hooks) : startOptions(world, hooks)
  if (command === 'inspect') return inspect(map, target, options)
  if (command === 'query') return nearby(map, target, values, options)
  if (command === 'analyze' || command === 'journey') {
    const { expedition } = await import('./expedition.mjs')
    return expedition(command, map, options, target, { ...values, art: hooks.art })
  }
  if (command === 'explore') {
    const { explore } = await import('./explore.mjs')
    return explore(map, target, options)
  }
  if (command === 'forecast') {
    const { forecast } = await import('./forecast.mjs')
    const { hoursOf } = await import('./day.mjs')
    return forecast(map, options, { ...values, hours: hoursOf(values.hours) })
  }
  if (command === 'benchmark') return measure(map, options, Number(values.seconds ?? 30))
  if (command === 'playtest' && !target) throw Error('Expected playtest <route.json>')
  const route = command === 'playtest' ? target : values.route
  const { sim, events } = route
    ? runScenario(map, await read(route), options)
    : { sim: createSimulation(map, options), events: [] }
  if (values.hour !== undefined) {
    const hour = Number(values.hour)
    if (!(hour >= 0 && hour < 24)) throw Error('Expected hour in [0, 24)')
    sim.setHour(hour)
  }
  const ticks = Number(values.ticks ?? 0)
  if (!Number.isInteger(ticks) || ticks < 0 || ticks > 432000) throw Error('Expected 0–432000 ticks')
  for (let i = 0; i < ticks; i++) sim.step({})
  if (command === 'profile') {
    const { profile } = await import('./capture.mjs')
    return profile(sim, { ...values, story: hooks.story })
  }
  if (command === 'day') {
    const { dayView, hoursOf } = await import('./day.mjs')
    return dayView(map, options, { save: sim.save(), who: target, hours: hoursOf(values.hours) })
  }
  if (command === 'capture') {
    const { capture } = await import('./capture.mjs')
    return capture(target, sim, { ...values, story: hooks.story, ecology: hooks.ecology })
  }
  return { ...snapshot(sim), events }
}
