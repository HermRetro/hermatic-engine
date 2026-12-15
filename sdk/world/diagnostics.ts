import type { Diagnostic } from './types.ts'

// Keep CLI and MCP responses usable even when every row fails the same check.
const limit = 100

export function report(list: Diagnostic[], issue: Diagnostic) {
  if (list.length < limit) {
    list.push(issue)
    return
  }
  const last = list[limit - 1]
  if (last.code === 'diagnostic-limit') return
  list[limit - 1] = {
    severity: issue.severity,
    code: 'diagnostic-limit',
    path: '$',
    message: 'More diagnostics omitted. Fix the reported issues and validate again.',
  }
}

export function truncated(list: Diagnostic[]) {
  return list.length === limit && list[limit - 1].code === 'diagnostic-limit'
}
