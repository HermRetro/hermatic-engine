import { parseArgs } from 'node:util'
import { initLibrary, openLibrary } from './registry.mjs'
import { batch, catalog, createGame, operate } from './index.mjs'
import { listAssets, readAsset, seedAssets } from './assets.mjs'

const optionsByCommand = {
  init: [],
  list: [],
  studio: ['port'],
  add: ['title', 'description', 'config', 'adapter', 'entry', 'editor'],
  create: ['template', 'version', 'title'],
  test: ['all'],
  benchmark: ['all', 'seconds', 'threshold', 'record'],
  preview: ['all'],
  update: ['all', 'version'],
  upgrade: ['all', 'version'],
  release: ['version', 'publish'],
  remove: [],
  path: [],
  play: [],
  edit: [],
  context: [],
  history: [],
  rollback: [],
  assets: [],
  share: [],
  use: [],
  remote: [],
}

const commands = [
  'init | list | studio [--port N]',
  'add <name> <directory> [--title text] [--config game.mjs | --adapter tools/agent.mjs] [--entry /page.html] [--editor /editor/]',
  'remove <name> (forget registration only)',
  'create <name> [--template shore|grove|summit] [--version latest|x.y.z]',
  'path|play|edit|context|history <name>',
  'test|preview <name> | --all',
  'benchmark <name> | --all [--record] [--seconds N] [--threshold percent]',
  'update|upgrade <name> | --all [--version latest|x.y.z]',
  'rollback <name>',
  'assets [filename] | share <game> <asset.json> <assets/file.json> | use <game> <asset.json>',
  'release <game> [--version x.y.z] [--publish] | remote <game> <owner/repo>',
]
export async function libraryCommand(args) {
  const string = { type: 'string' },
    flag = { type: 'boolean' }
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      library: string,
      template: string,
      title: string,
      entry: string,
      editor: string,
      adapter: string,
      config: string,
      description: string,
      version: string,
      threshold: string,
      seconds: string,
      port: string,
      all: flag,
      record: flag,
      publish: flag,
      help: flag,
    },
  })
  const [action = 'list', name, arg, source] = positionals
  if (action === 'help' || values.help)
    return { commands, root: '--library <directory>, HERMATIC_LIBRARY or ../Hermatic' }
  if (!Object.hasOwn(optionsByCommand, action)) throw Error('Unknown command. See library help')
  for (const key of Object.keys(values)) {
    if (key !== 'library' && !optionsByCommand[action].includes(key))
      throw Error('Invalid option for ' + action + ': --' + key)
  }
  const arity =
    action === 'share'
      ? 4
      : ['add', 'remote', 'use'].includes(action)
        ? 3
        : ['studio', 'init', 'list'].includes(action) || values.all
          ? 1
          : 2
  if (positionals.length > arity || (positionals.length < arity && !['assets', 'list'].includes(action)))
    throw Error('Check the game name and arguments with library help')
  if (action === 'init') {
    const library = initLibrary(values.library)
    seedAssets(library.base)
    return catalog(library)
  }
  const library = openLibrary(values.library)
  if (action === 'path') return { directory: library.resolveGame(name).root }
  if (action === 'list') return catalog(library)
  if (action === 'add') {
    library.add(name, arg, values)
    return { registered: name }
  }
  if (action === 'remove') return library.remove(name)
  if (action === 'assets') return name ? readAsset(library.base, name) : listAssets(library.base)
  if (action === 'create') return createGame(library, name, values)
  if (['studio', 'play', 'edit'].includes(action)) {
    const { startLibrary, launchers } = await import('./studio.mjs')
    if (action !== 'studio') return launchers(library).open(action, name)
    const port = Number(values.port ?? 0)
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('Invalid port')
    return startLibrary(library, port)
  }
  const options = { ...values, repository: arg, name: arg, source }
  for (const key of ['threshold', 'seconds'])
    if (values[key] !== undefined) options[key] = Number(values[key])
  const result = values.all
    ? await batch(library, action, null, options)
    : await operate(library, action, name, options)
  if (result?.ok === false) process.exitCode = 1
  return result
}
