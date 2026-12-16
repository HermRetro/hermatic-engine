import { spawn } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { isAbsolute, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stat } from '../registry.mjs'

const worker = fileURLToPath(new URL('./benchmark.mjs', import.meta.url))

function command({ root, kind, adapter, config }, action, seconds) {
  if (!isAbsolute(root) || !stat(root)?.isDirectory() || realpathSync(root) !== root)
    throw Error('Missing game directory')
  if (action === 'test') {
    // Don't let npm walk up to another package.
    if (!stat(join(root, 'package.json'))?.isFile()) throw Error('Missing package')
    return ['npm', 'test']
  }
  const hook = kind === 'custom' ? adapter : config
  if (hook && (!hook.startsWith(root + sep) || !stat(hook)?.isFile() || realpathSync(hook) !== hook))
    throw Error('Invalid hook')
  if (kind === 'custom' && adapter)
    return [process.execPath, worker, 'adapter', adapter, String(seconds)]
  if (kind !== 'standard' || !stat(join(root, 'world.json'))?.isFile()) throw Error('Missing world')
  return [
    process.execPath,
    worker,
    'benchmark',
    '--seconds',
    String(seconds),
    ...(config ? ['--config', config] : []),
  ]
}

export async function run(game, action, { seconds, timeoutMs }) {
  const [file, ...args] = command(game, action, seconds)
  const benchmark = action === 'benchmark'
  return new Promise((resolve) => {
    const child = spawn(file, args, {
      cwd: game.root,
      detached: true,
      stdio: benchmark ? ['ignore', 'ignore', 'ignore', 'pipe'] : 'ignore',
    })
    const channel = child.stdio[3]
    let timing = ''
    let invalid = false
    let expired = false
    const timer = setTimeout(() => {
      expired = true
      // npm and playtest tools can start their own children. On Linux and
      // macOS the detached child's PID also identifies its process group.
      try {
        process.kill(-child.pid, 'SIGKILL')
      } catch {
        child.kill('SIGKILL')
      }
      channel?.destroy()
    }, timeoutMs)
    channel?.once('error', () => {
      invalid = true
    })
    channel?.on('data', (chunk) => {
      if (timing.length + chunk.length > 32) invalid = true
      else timing += chunk.toString()
    })
    child.once('error', () => {
      clearTimeout(timer)
      resolve({ error: 'Could not start check' })
    })
    child.once('close', (code) => {
      clearTimeout(timer)
      if (expired) return resolve({ error: 'Check timed out' })
      if (!benchmark) return resolve(code === 0 ? {} : { error: 'npm test failed' })
      const elapsedMs = Number(timing)
      if (code !== 0 || invalid || !Number.isFinite(elapsedMs) || elapsedMs <= 0)
        return resolve({ error: 'Benchmark failed' })
      resolve({
        workload: game.kind === 'standard' ? 'simulation' : 'adapter',
        ticks: seconds * 120,
        elapsedMs,
      })
    })
  })
}
