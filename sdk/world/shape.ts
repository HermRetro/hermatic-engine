import { report, truncated } from './diagnostics.ts'
import schema from './schema.json' with { type: 'json' }
import type { Diagnostic, World } from './types.ts'

// Only the keywords used in the bundled v1 schema. No external references.
interface Rule {
  $ref?: string
  enum?: unknown[]
  type?: string
  properties?: Record<string, Rule>
  required?: string[]
  items?: Rule
  minItems?: number
  maxItems?: number
  uniqueItems?: boolean
  minimum?: number
  maximum?: number
  pattern?: string
}

const gameId = new RegExp(schema.properties.id.pattern)
const definitions: Record<string, Rule> = schema.$defs

function record(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === null || proto === Object.prototype
}

// Programmatic authors can pass non-JSON values or cyclic data.
function json(value: unknown, ancestors = new Set<unknown>()): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if ((!Array.isArray(value) && !record(value)) || ancestors.has(value) || ancestors.size >= 64)
    return false
  ancestors.add(value)
  for (const item of Array.isArray(value) ? value : Object.values(value)) {
    if (!json(item, ancestors)) return false
  }
  ancestors.delete(value)
  return true
}

export function matchesSchema(input: unknown, errors: Diagnostic[]): input is World {
  function visit(rule: Rule, value: unknown, path: string) {
    if (rule.$ref) rule = definitions[rule.$ref.slice('#/$defs/'.length)]
    const fail = (message: string, code = 'invalid-value', at = path) => {
      report(errors, { severity: 'error', code, message, path: at })
    }
    if (rule.enum) {
      if (!rule.enum.includes(value)) fail('Expected ' + rule.enum.join(' or '))
    } else if (rule.type === 'object') {
      if (!record(value)) return fail('Expected a JSON object')
      if (!rule.properties) {
        if (!json(value)) fail('Expected acyclic JSON data with at most 64 levels of nesting')
        return
      }
      for (const key of rule.required ?? []) {
        if (!Object.hasOwn(value, key)) fail('Provide ' + key, 'missing-field', path + '.' + key)
      }
      for (const key of Object.keys(value)) {
        if (truncated(errors)) return
        const field = path + '.' + key
        if (Object.hasOwn(rule.properties, key)) visit(rule.properties[key], value[key], field)
        else fail('Remove unknown field ' + key, 'unknown-field', field)
      }
    } else if (rule.type === 'array') {
      if (!Array.isArray(value)) return fail('Expected an array')
      if (rule.minItems && value.length < rule.minItems)
        fail('Expected at least ' + rule.minItems + ' items')
      if (rule.maxItems && value.length > rule.maxItems)
        return fail('Expected at most ' + rule.maxItems + ' items')
      const seen = rule.uniqueItems ? new Set() : null
      for (let i = 0; i < value.length; i++) {
        if (truncated(errors)) return
        if (!Object.hasOwn(value, i)) return fail('Expected a dense JSON array')
        if (seen?.has(value[i])) fail('Remove duplicate flag', 'duplicate-flag', path + '[' + i + ']')
        seen?.add(value[i])
        visit(rule.items!, value[i], path + '[' + i + ']')
      }
    } else if (rule.type === 'number' || rule.type === 'integer') {
      if (
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        (rule.type === 'integer' && !Number.isInteger(value)) ||
        value < rule.minimum! ||
        value > rule.maximum!
      ) {
        fail(`Expected a finite ${rule.type} between ${rule.minimum} and ${rule.maximum}`)
      }
    } else if (rule.type === 'string' && rule.pattern) {
      if (typeof value !== 'string' || !value.trim()) fail('Expected a non-blank string')
      else if (rule === schema.properties.id && !gameId.test(value))
        fail(
          'Start with a lowercase letter. Use lowercase letters, digits and hyphens.',
          'invalid-game-id',
        )
    } else if (typeof value !== rule.type) fail('Expected a ' + rule.type)
  }
  visit(schema, input, '$')
  return errors.length === 0
}
