import { execFile } from 'node:child_process'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { ProjectError } from '../problem.mjs'
import { bundleGame } from './bundle.mjs'
import { installedPlayer } from './export.mjs'

const exec = promisify(execFile)
export async function probeNative({ world, config, story, route, capture }) {
  if (route.reduce((total, item) => total + item.frames, 0) > 3600)
    throw new ProjectError('Use at most 3600 native frames.')
  const dir = await mkdtemp(join(tmpdir(), 'hermatic-probe-'))
  try {
    const game = join(dir, 'game.hpk'),
      replay = join(dir, 'input.json'),
      image = join(dir, 'frame.png')
    await writeFile(game, await bundleGame({ world, config, story, id: world.id }))
    await writeFile(replay, JSON.stringify(route))
    const args = ['--game', game, '--replay', replay]
    if (capture) args.push('--capture', image)
    const { stdout } = await exec(installedPlayer(), args, {
      timeout: 30000,
      maxBuffer: 4 * 1024 * 1024,
    }).catch((error) => {
      if (error.code === 'ENOENT')
        throw new ProjectError('Run npm run build:native in the engine checkout first.')
      if (error.killed || error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER')
        throw new ProjectError('Native replay exceeded its time or trace limit. Shorten the route.')
      throw new ProjectError(
        'Native player failed during replay. Check the game locally using the same route.',
      )
    })
    if (capture) return { png: (await readFile(image)).toString('base64') }
    return JSON.parse(stdout)
  } finally {
    if ((await readdir(dir)).every((file) => ['input.json', 'game.hpk', 'frame.png'].includes(file)))
      await rm(dir, { recursive: true })
  }
}
