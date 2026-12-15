import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compile } from '../editor/model.js'
import { writeMap } from './world-file.mjs'
const target = fileURLToPath(new URL('../games/world-404/design.json', import.meta.url))
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const path = process.argv[2]
if (!path) throw Error('Expected a map file')
writeMap(target, read(path), read(target), compile)
console.log('Applied World 4-04 map')
