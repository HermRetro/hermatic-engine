import { createHash } from 'node:crypto'
import { chmod, copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { bundleGame, engineRoot, gameTitle } from './bundle.mjs'
import { ProjectError } from '../problem.mjs'
import { replaceBuild } from '../publish-build.mjs'

const suffix = (host) => (host === 'win32' ? '.exe' : '')
// The fast player compiles the scripts instead of interpreting them, at five times the size.
export const installedPlayer = (fast = false) =>
  resolve(
    engineRoot,
    'target/release/hermatic-player' + (fast ? '-fast' : '') + suffix(process.platform),
  )
export const missingPlayer = (fast = false) =>
  'Build the native player in the engine checkout with npm run build:' +
  (fast ? 'fast' : 'native') +
  ' first.'

function plist(id, title) {
  const escaped = title.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>${id}</string>
<key>CFBundleIdentifier</key><string>games.hermatic.${id}</string>
<key>CFBundleName</key><string>${escaped}</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
<key>CFBundleVersion</key><string>1</string>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>`
}

// An explicitly supplied cross-built player is a trusted local build input.
export async function exportNative(options) {
  const {
    root = process.cwd(),
    id,
    title = gameTitle(id),
    platform = process.platform,
    fast = false,
    player,
  } = options
  if (!['linux', 'darwin', 'win32'].includes(platform) || (!player && platform !== process.platform))
    throw new ProjectError('Provide a compiled native player for the requested platform.')
  if (options.wasm)
    throw new ProjectError('WASM is a web export option. Native games already use Rust traversal.')
  const binary = player ?? installedPlayer(fast)
  if (!(await stat(binary).catch(() => null))?.isFile()) throw new ProjectError(missingPlayer(fast))
  const image = await readFile(binary)
  const magic = image.subarray(0, 4).toString('hex')
  const matches =
    platform === 'linux'
      ? magic === '7f454c46'
      : platform === 'win32'
        ? magic.startsWith('4d5a')
        : [
            'feedface',
            'feedfacf',
            'cefaedfe',
            'cffaedfe',
            'cafebabe',
            'bebafeca',
            'cafebabf',
            'bfbafeca',
          ].includes(magic)
  if (!matches || !image.includes('hermatic-runtime-1'))
    throw new ProjectError('Incompatible native player. Rebuild the host for the selected platform.')
  const game = await bundleGame(options)
  const mac = platform === 'darwin'
  const base = mac ? id + '.app/Contents/MacOS/' : ''
  const resources = mac ? id + '.app/Contents/Resources/' : ''
  const executable = base + id + suffix(platform)
  return replaceBuild(root, async (stage) => {
    const out = join(stage, 'dist')
    await mkdir(join(out, base), { recursive: true })
    if (mac) await mkdir(join(out, resources), { recursive: true })
    await copyFile(binary, join(out, executable))
    await chmod(join(out, executable), 0o755)
    await writeFile(join(out, resources + 'game.hpk'), game)
    const paths = [executable, resources + 'game.hpk']
    if (mac) {
      const info = id + '.app/Contents/Info.plist'
      await writeFile(join(out, info), plist(id, title))
      paths.push(info)
    }
    const files = {}
    for (const path of paths)
      files[path] = createHash('sha256')
        .update(await readFile(join(out, path)))
        .digest('hex')
    const manifest = { format: 1, id, entry: executable, platform, files }
    await writeFile(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
    return manifest
  })
}
