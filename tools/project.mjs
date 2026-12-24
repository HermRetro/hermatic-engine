// Every authoring surface uses the same validation and composition rules.
import {
  compileWorld as compile,
  validateWorld as validate,
  WorldValidationError,
} from '../lib/world/index.js'
import { validateAuthored } from '../lib/authoring/index.js'

export { WorldValidationError }
export function validateWorld(doc) {
  const diagnostics = validate(doc)
  if (!diagnostics.some((d) => d.severity === 'error')) diagnostics.push(...validateAuthored(doc))
  return diagnostics
}

export function compileWorld(doc) {
  const map = compile(doc)
  const errors = validateAuthored(map.world).filter(({ severity }) => severity === 'error')
  if (errors.length) throw new WorldValidationError(errors)
  return map
}
