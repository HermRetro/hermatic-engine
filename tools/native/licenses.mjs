import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const names = /^(un)?licen[cs]e|^copying|^copyright|^notice/i
const line = '='.repeat(80)

function texts(dir) {
  const files = readdirSync(dir, { withFileTypes: true })
  const here = files.filter((file) => file.isFile() && names.test(file.name))
  // Rust packages keep the C code they compile, and its license, in a folder.
  const inside = files
    .filter((file) => file.isDirectory() && existsSync(join(dir, file.name, 'LICENSE')))
    .map((file) => join(file.name, 'LICENSE'))
  return [...here.map((file) => file.name), ...inside].sort().map((file) =>
    readFileSync(join(dir, file), 'utf8')
      .replaceAll(/[^\S\n]+$/gm, '')
      .trim(),
  )
}

/** Everything compiled into a player with its license, for whoever gives a game to others. */
export function licenses(cwd, features) {
  const run = (command, ...args) =>
    execFileSync(command, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28 })
  const host = /^host: (.+)$/m.exec(run('rustc', '-vV'))[1]
  const { packages, resolve } = JSON.parse(
    run(
      'cargo',
      ...['metadata', '--locked', '--format-version', '1', '--filter-platform', host],
      ...['--no-default-features', '--features', 'hermatic-player/' + features],
    ),
  )
  const nodes = new Map(resolve.nodes.map((node) => [node.id, node]))
  // What only builds or tests the player is not in it.
  const used = new Set(packages.filter(({ name }) => name === 'hermatic-player').map(({ id }) => id))
  for (const id of used)
    for (const { pkg, dep_kinds } of nodes.get(id).deps)
      if (dep_kinds.some(({ kind }) => !kind)) used.add(pkg)

  const foreign = packages.filter(({ id, source }) => source && used.has(id))
  const owners = new Map()
  for (const { name, version, manifest_path } of foreign)
    for (const text of texts(dirname(manifest_path)))
      owners.set(text, [...(owners.get(text) ?? []), name + ' ' + version])
  const sections = [
    'This game contains the following software. The licenses follow below.\n',
    ...foreign.map(({ name, version, license, repository }) =>
      [name + ' ' + version, license, repository].filter(Boolean).join(', '),
    ),
    'The Rust standard library, MIT OR Apache-2.0, https://github.com/rust-lang/rust',
    ...[...owners].map(([text, names]) => ['', line, names.join(', '), line, '', text].join('\n')),
  ]
  const v8 = foreign.find(({ name }) => name === 'v8')
  if (v8) {
    // The package of V8 comes without the licenses of its C++ code, so the engine keeps them.
    const text = readFileSync(join(cwd, 'native/player/licenses/v8.txt'), 'utf8')
    if (!text.startsWith('V8 ' + v8.version + '\n'))
      throw Error('Bring native/player/licenses/v8.txt up to V8 ' + v8.version)
    sections.push('', line, text.trimEnd())
  }
  return sections.join('\n') + '\n'
}
