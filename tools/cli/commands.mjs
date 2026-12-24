import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { compileWorld } from '../project.mjs'
import { projectLimit, writeMap } from '../world-file.mjs'
import { createSimulation } from '../../lib/simulation/index.js'
import { createProject, linkProject } from './create.mjs'
import { inspect, measure, nearby, payload } from './report.mjs'
import { runScenario, snapshot } from './scenario.mjs'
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
    'simulate [--ticks N]',
    'playtest <route.json>',
    'explore <entity>',
    'capture <new.png> [--route route.json] [--hour N | --hours N,N | --frames N [--every ticks]] [--low] [--phone|--panorama] [--region ID --x N --y N]',
    'benchmark [--seconds N]',
    'profile [--low] [--phone]',
    'edit',
    'mcp (--project <game-directory> [--config game.mjs | --adapter tools/agent.mjs] | --workspace <directory> | --library <directory> [--manage]) [--read-only] [--http <port>]',
    'export web|portable|pwa|webview|native [--wasm] [--streaming]',
  ],
  options:
    'Read ./world.json by default. Pass --world <file> or --config <trusted.mjs> for simulation and art hooks.',
}

const string = { type: 'string' },
  boolean = { type: 'boolean' }
const read = async (path) => JSON.parse(await readFile(path, 'utf8'))

const parameters = {
  world: string,
  gap: string,
  checks: string,
  attempts: string,
  config: string,
  route: string,
  profile: string,
  amplitude: string,
  wavelength: string,
  seed: string,
  save: boolean,
  strict: boolean,
  region: string,
  x: string,
  y: string,
  radius: string,
  low: boolean,
  wasm: boolean,
  streaming: boolean,
  hour: string,
  hours: string,
  frames: string,
  every: string,
  phone: boolean,
  panorama: boolean,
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
  const world = await read(values.world ?? 'world.json')
  const hooks = values.config ? await import(pathToFileURL(resolve(values.config))) : undefined
  if (command === 'validate') {
    const diagnostics = validateProject(world, hooks)
    // Without --config the artists, story, ecology and climate are out of sight.
    const ok = passes(diagnostics, { strict: values.strict, hooked: !!hooks })
    if (!ok) process.exitCode = 1
    return { ok, diagnostics }
  }
  if (command === 'shape') {
    if (!target) throw Error('Expected shape <surface>')
    const { shapeWorld } = await import('./shape.mjs')
    const maxSlope = hooks?.simulation?.movement?.maxSlope
    const { report, world: shaped } = shapeWorld(world, target, { ...values, maxSlope })
    if (values.save)
      writeMap(resolve(values.world ?? 'world.json'), shaped, world, compileWorld, projectLimit)
    return { ...report, saved: !!values.save }
  }
  const map = compileWorld(world)
  if (command === 'inspect') return inspect(map, target)
  if (command === 'query') return nearby(map, target, values)
  if (command === 'export') {
    if (!target || values.world)
      throw Error('Select an export target from the project root with world.json')
    if (target === 'native') {
      if (values.streaming) throw Error('Streaming requires a browser export')
      const { exportNative } = await import('../native/export.mjs')
      return exportNative({ wasm: values.wasm, id: world.id, world, config: values.config })
    }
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
  const options = command === 'analyze' ? analysisOptions(world, hooks) : startOptions(world, hooks)
  if (command === 'analyze' || command === 'journey') {
    const { expedition } = await import('./expedition.mjs')
    return expedition(command, map, options, target, { ...values, art: hooks?.art })
  }
  if (command === 'explore') {
    const { explore } = await import('./explore.mjs')
    return explore(map, target, options)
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
    return profile(sim, values)
  }
  if (command === 'capture') {
    const { capture } = await import('./capture.mjs')
    return capture(target, sim, values)
  }
  return { ...snapshot(sim), events }
}
