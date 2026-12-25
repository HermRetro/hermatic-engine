import { z } from 'zod'
import { bounded, document, projectName, settingsOf } from './contracts.mjs'
import { probeNative } from '../native/probe.mjs'

export function registerNative(tool, store, { workspace, ...options }) {
  const settings = settingsOf(store, options)
  const fields = {
    name: projectName(workspace),
    world: document.optional(),
    route: z
      .array(
        z.strictObject({ frames: z.int().min(1).max(3600), keys: z.int().min(0).max(4095).default(0) }),
      )
      .min(1)
      .max(64)
      .default([{ frames: 1, keys: 0 }])
      .describe(
        '60 fps. Add left 1, right 2, jump 4, up 8, down 16, use 32, reset 64, map 128, pause 256, time 512, enter 1024, blur 2048. Release with 0.',
      ),
    fast: z.boolean().optional().describe('Compile the scripts with V8, like an export with fast.'),
  }
  for (const capture of [false, true]) {
    tool(
      capture ? 'native_capture' : 'native_profile',
      'Run a fresh native player with isolated saves, up to 3600 frames. ' +
        (capture
          ? 'Return the final PNG.'
          : 'Return segment checkpoints, CPU frame time and pixel buffer size.'),
      fields,
      async ({ name, world, route, fast }) => {
        const { config, story } = await settings(name)
        const doc = world ? bounded(world) : (await store.read(name)).world
        return probeNative({ world: doc, config, story, route, capture, fast })
      },
    )
  }
}
