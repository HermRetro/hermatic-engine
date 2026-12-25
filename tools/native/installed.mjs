import { fileURLToPath } from 'node:url'

// The build scripts import this before the SDK in lib exists, so it must not import that.
const release = fileURLToPath(new URL('../../target/release/', import.meta.url))
export const suffix = (host) => (host === 'win32' ? '.exe' : '')
// The fast player compiles the scripts instead of interpreting them, at five times the size.
export const installedPlayer = (fast = false) =>
  release + 'hermatic-player' + (fast ? '-fast' : '') + suffix(process.platform)
export const missingPlayer = (fast = false) =>
  'Build the native player in the engine checkout with npm run build:' +
  (fast ? 'fast' : 'native') +
  ' first.'
// The build writes the licenses of everything in a player beside it.
export const licensesOf = (player) => player.replace(/\.exe$/, '') + '.licenses.txt'
