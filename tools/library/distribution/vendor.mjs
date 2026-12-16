// The engine packer uses Git in its working directory. Keep that directory
// private to this child, even when Studio creates multiple games concurrently.
import { packEngine } from '../../../scripts/release/engine.mjs'

const [out, revision] = process.argv.slice(2)
packEngine(out, '0.0.0-local.' + revision, revision)
