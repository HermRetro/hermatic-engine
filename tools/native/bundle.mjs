import { build } from 'vite'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ProjectError } from '../problem.mjs'
import { compileWorld } from '../project.mjs'

export const engineRoot = fileURLToPath(new URL('../../', import.meta.url))

export function gameTitle(id) {
  return typeof id === 'string'
    ? id
        .split('-')
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ')
    : ''
}

// World data is always a quoted JSON value. Only the local author or host
// chooses executable modules, never a remote client.
export async function bundleGame({
  root = process.cwd(),
  id,
  title = gameTitle(id),
  width = 480,
  height = 270,
  world,
  entry,
  config,
  story,
}) {
  if (
    typeof id !== 'string' ||
    !/^[a-z][a-z0-9-]{0,95}$/.test(id ?? '') ||
    typeof title !== 'string' ||
    !title.trim() ||
    /\p{Cc}/u.test(title) ||
    ![width, height].every((x) => Number.isInteger(x) && x >= 1 && x <= 2048)
  )
    throw new ProjectError('Invalid native game ID, title or frame dimensions')
  if (entry ? [world, config, story].some((part) => part !== undefined) : !world)
    throw new ProjectError('Provide one native entry or a world with optional configuration.')
  if (!entry) compileWorld(world)
  const quote = JSON.stringify
  const boot = quote(resolve(engineRoot, 'tools/native/runtime.mjs'))
  const runtime = quote(resolve(engineRoot, 'tools/native/standard.mjs'))
  const custom = entry
    ? 'import create from ' + quote(resolve(root, entry))
    : `import { standard } from ${runtime}
    ${config ? 'import * as config from ' + quote(resolve(root, config)) : 'const config={}'}
    const story=${story ? 'JSON.parse(' + quote(quote(story)) + ')' : 'undefined'}
    const create=standard(JSON.parse(${quote(quote(world))}),{...config,story:story??config.story})`
  const script = `import {start} from ${boot}
    ${custom}
    start(create,${width},${height})`
  const virtual = '\0hermatic-player'
  const { output } = await build({
    root,
    configFile: false,
    envDir: false,
    publicDir: false,
    logLevel: 'silent',
    plugins: [
      {
        name: 'hermatic-player',
        resolveId: (id) => (id === virtual ? id : null),
        load: (id) => (id === virtual ? script : null),
      },
    ],
    build: {
      write: false,
      target: 'es2022',
      modulePreload: false,
      sourcemap: false,
      rolldownOptions: { input: virtual, output: { format: 'iife', codeSplitting: false } },
    },
  })
  if (output.length !== 1 || output[0].type !== 'chunk' || output[0].imports.length)
    throw new ProjectError('The native entry must bundle into one self-contained game script.')
  return JSON.stringify({ format: 1, id, title, width, height, source: output[0].code })
}
