import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createProject } from '../cli/create.mjs'
import { ProjectError } from '../problem.mjs'
import { checkName } from './registry.mjs'
import shore from './templates/shore.json' with { type: 'json' }
import grove from './templates/grove.json' with { type: 'json' }
import summit from './templates/summit.json' with { type: 'json' }

const starters = [shore, grove, summit]
export const templates = starters.map(({ id, title, description }) => ({ id, title, description }))

function instructions(name, starter) {
  return `# ${name}

- Read MEMORY.md for the current design and play through route.json before changing progression.
- Keep this game's code, assets and decisions in this repository. Shared engine changes belong in the engine checkout.
- Discuss changes with the owner before editing. A question alone does not authorize edits.
- Update world.json, story.json and route.json together when changing the quest or anyone’s day. Run \`npm test\` before pushing.
- Keep MEMORY.md concise. Record design decisions and unfinished work separately from ideas. Never store credentials there.
- Keep generated builds and local state out of Git. Publish only with explicit approval.

The starting quest comes from ${starter.title}. ${starter.description}
`
}

function memory(name, starter) {
  return `# ${name} development notes

## Current route

${starter.notes}

## Idea to discuss

${starter.idea}
`
}

function readme(name, starter) {
  return `# ${name}

${starter.description}

## Play

Move with A/D or the arrow keys, jump with Space and interact with E. Touch controls appear on phones.

## Develop

Run \`npm ci\` on a fresh checkout with a lockfile, or \`npm install\` for the first install.
If the engine dependency still uses \`file:.hermatic/engine\`, restore the ignored link first
by running \`node tools/cli/main.mjs link /path/to/${name}\` from a built engine checkout.

- \`npm run dev\` starts the game.
- \`npm run edit\` opens the world editor.
- \`npm test\` strictly validates world.json with story.json and plays route.json.
- \`npx hermatic day\` lists where each person is through the day.
- \`npm run build\` replaces the local web export in dist/.

See MEMORY.md for the quest design and AGENTS.md for working agreements.
`
}

export async function scaffold(root, name, template = 'shore') {
  checkName(name)
  const starter = starters.find(({ id }) => id === template)
  if (!starter) throw new ProjectError('Unknown game template')
  const project = await createProject(root, name)
  const file = (path) => join(project.directory, path)
  const html = await readFile(file('index.html'), 'utf8')
  const { id } = JSON.parse(await readFile(file('world.json'), 'utf8'))
  const world = { ...starter.world, id }
  await writeFile(
    file('index.html'),
    html.replace('<title>First Light</title>', `<title>${name}</title>`),
  )
  await writeFile(file('README.md'), readme(name, starter))
  await writeFile(file('AGENTS.md'), instructions(name, starter), { flag: 'wx' })
  await writeFile(file('MEMORY.md'), memory(name, starter), { flag: 'wx' })
  await writeFile(file('route.json'), JSON.stringify(starter.route, null, 2) + '\n')
  await writeFile(file('story.json'), JSON.stringify(starter.story, null, 2) + '\n')
  await writeFile(file('world.json'), JSON.stringify(world, null, 2) + '\n')
  return project
}
