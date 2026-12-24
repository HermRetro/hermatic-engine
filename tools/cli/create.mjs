import { cp, mkdir, writeFile, lstat, realpath, symlink, readFile, readdir, rm } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import engine from '../../package.json' with { type: 'json' }

const root = fileURLToPath(new URL('../../', import.meta.url))
const dependency = 'file:.hermatic/engine'

// Keep the real checkout path in an ignored local link, even when the
// workspace and engine are on different volumes or under different accounts.
export async function linkProject(directory) {
  if (!directory) throw Error('Expected link <project-directory>')
  const target = resolve(directory)
  const pkg = JSON.parse(await readFile(resolve(target, 'package.json'), 'utf8'))
  if (pkg.dependencies?.[engine.name] !== dependency)
    throw Error('Expected a generated Hermatic project')
  const dir = resolve(target, '.hermatic')
  await mkdir(dir, { recursive: true })
  if (!(await lstat(dir)).isDirectory()) throw Error('Expected a regular .hermatic directory')
  const path = resolve(dir, 'engine')
  try {
    await symlink(root, path, 'dir')
  } catch (error) {
    if (error.code !== 'EEXIST' || (await realpath(path)) !== (await realpath(root))) throw error
  }
  return { linked: true }
}

export async function createProject(directory, gameName) {
  if (!directory) throw Error('Expected create <new-directory>')
  const target = resolve(directory)
  await mkdir(target)
  const slug = (gameName || basename(target))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 90)
    .replace(/^-+|-+$/g, '')
  const name = (slug || 'first-light').replace(/^(?=\d)/, 'game-')
  const project = {
    name,
    type: 'module',
    private: true,
    scripts: {
      dev: 'vite',
      edit: 'hermatic edit',
      test: 'hermatic validate --strict && hermatic playtest route.json',
      build: 'hermatic export web',
      'export:native': 'hermatic export native',
      'build:portable': 'hermatic export portable',
      'build:pwa': 'hermatic export pwa',
      'build:webview': 'hermatic export webview',
    },
    dependencies: { [engine.name]: dependency },
    devDependencies: {
      vite: engine.devDependencies.vite,
    },
  }
  // Publish world.json last so an incomplete project is never listed.
  const starter = new URL('../starter/', import.meta.url)
  const files = ['game.css', 'index.html', 'main.js', 'README.md', 'route.json', 'story.json']
  const generated = [...files, 'package.json', '.gitignore', '.hermatic', 'world.json']
  try {
    for (const file of files)
      await cp(new URL(file, starter), resolve(target, file), { force: false, errorOnExist: true })
    const title = name.replace(/(^|-)(.)/g, (_, dash, letter) => (dash && ' ') + letter.toUpperCase())
    for (const file of ['index.html', 'README.md']) {
      const page = await readFile(resolve(target, file), 'utf8')
      await writeFile(
        resolve(target, file),
        page.replaceAll('First Light', title).replaceAll('../first-light', '../' + name),
      )
    }
    await writeFile(resolve(target, 'package.json'), JSON.stringify(project, null, 2) + '\n', {
      flag: 'wx',
    })
    await writeFile(
      resolve(target, '.gitignore'),
      'node_modules/\ndist/\n.hermatic-build-*/\n.hermatic/\n*.hermatic-lock*\n*.tmp\n.env*\n.mcp.json\n.mcp/\n*.local.json\n*.key\n*.pem\n*.p12\n*.pfx\n',
      { flag: 'wx' },
    )
    await linkProject(target)
    const world = JSON.parse(await readFile(new URL('world.json', starter), 'utf8'))
    world.id = name
    await writeFile(resolve(target, 'world.json'), JSON.stringify(world, null, 2) + '\n', { flag: 'wx' })
  } catch (error) {
    if ((await readdir(target)).every((file) => generated.includes(file)))
      await rm(target, { recursive: true })
    throw error
  }
  return { directory: target, next: ['npm install', 'npm test', 'npm run dev'] }
}
