import { existsSync } from 'node:fs'
import { installedPlayer, missingPlayer } from '../../tools/native/installed.mjs'

// Both desktop players promise the same. The fast one is only built when somebody asks for it.
export const players = [false, true].map((fast) => ({
  fast,
  name: fast ? 'the fast player' : 'the small player',
  file: installedPlayer(fast),
  skip: fast && !existsSync(installedPlayer(true)) && missingPlayer(true),
}))
