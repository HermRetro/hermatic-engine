import saved from './design.json' with { type: 'json' }
import { regions as originals } from './regions/index.js'
import { span, column } from '../../engine/core/geometry.js'

// The editor owns an isolated frame per revision. Production only reads the checked-in map.
export const preview =
  import.meta.env?.DEV && typeof window !== 'undefined'
    ? window.frameElement?.['worldPreview']
    : undefined
export const design = preview?.document ?? saved

export function compose(doc) {
  const regions = structuredClone(originals)
  const at = (x) => regions.find((r) => x >= r.start * span && x < (r.start + r.profile.length) * span)
  for (const trail of doc.trails) at(trail.from * column).trails.push(trail)
  for (const link of doc.links) at(link.from * column).passages.push(link)
  for (const p of doc.props) {
    if (p.kind === 'stag') at(p.x).stags.push(p.x)
    if (p.kind === 'bird') at(p.x).kingfishers.push(p.x)
  }
  return regions
}
