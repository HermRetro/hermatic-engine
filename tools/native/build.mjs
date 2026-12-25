import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { installedPlayer, licensesOf } from './installed.mjs'
import { licenses } from './licenses.mjs'

// Rust panic locations normally include absolute checkout and Cargo registry
// paths even when symbols are stripped. Keep them out of distributable builds.
const cwd = fileURLToPath(new URL('../../', import.meta.url))
const env = { ...process.env }
const maps = [
  [homedir(), 'user'],
  [resolve(env.CARGO_HOME || resolve(homedir(), '.cargo')), 'cargo'],
  [resolve(cwd), 'hermatic'],
]
const flags =
  env.CARGO_ENCODED_RUSTFLAGS?.split('\x1f') ?? env.RUSTFLAGS?.split(/\s+/).filter(Boolean) ?? []
if (flags.some((flag) => flag.includes('target-cpu=native')))
  console.warn('Host-specific CPU flags can make this game incompatible with other computers.')
env.CARGO_ENCODED_RUSTFLAGS = [
  ...flags,
  ...maps.map(([from, to]) => '--remap-path-prefix=' + from + '=' + to),
].join('\x1f')
// QuickJS also embeds C __FILE__ strings in assertion messages.
env.CC_SHELL_ESCAPED_FLAGS = '1'
const quoteFlag = (arg) => "'" + arg.replaceAll("'", "'\\''") + "'"
env.CFLAGS = [env.CFLAGS, ...maps.map(([from, to]) => quoteFlag('-ffile-prefix-map=' + from + '=' + to))]
  .filter(Boolean)
  .join(' ')
const parts = {
  wasm: ['-p', 'hermatic-traverse', '--target', 'wasm32-unknown-unknown'],
  // The player that compiles its scripts. The first build downloads V8 as a static library.
  fast: ['-p', 'hermatic-player', '--no-default-features', '--features', 'fast'],
}
const part = process.argv[2]
const args = parts[part] ?? ['-p', 'hermatic-player']
const result = spawnSync(
  'cargo',
  ['build', '--locked', '--release', '--target-dir', resolve(cwd, 'target'), ...args],
  { cwd, env, stdio: 'inherit' },
)
process.exitCode = result.status ?? 1
if (result.error) console.error('Install a Rust toolchain with Cargo before building native components.')
else if (result.status === 0 && part !== 'wasm') {
  const fast = part === 'fast'
  writeFileSync(licensesOf(installedPlayer(fast)), licenses(cwd, fast ? 'fast' : 'small'))
}
