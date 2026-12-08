export const STRUCTURE_EXTENSION = '.structure.md'

export function isStructureDocument(relativePath) {
  return /^lore\/(?:[^/]+\/)*[^/]+\.structure\.md$/i.test(relativePath || '')
}

export function structureTitle(markdown) {
  return markdown.match(/^# ([^\r\n]*)/)?.[1]?.trim() || ''
}

export const STRUCTURE_POINTS = {
  3: ['Beginning', 'Middle', 'End'],
  7: ['Hook', 'Plot Turn 1', 'Pinch Point 1', 'Midpoint', 'Pinch Point 2', 'Plot Turn 2', 'Resolution']
}

export function subtreeEnd(structures, index) {
  let end = index + 1
  while (end < structures.length && structures[end].depth > structures[index].depth) end++
  return end
}

export function hasExtraPointDescriptions(points) {
  return points.length === 7 && [1, 2, 4, 5].some(index => points[index].trim())
}

export function resizeStructurePoints(points, size) {
  if (points.length === size) return [...points]
  if (size === 3) return [points[0], points[3], points[6]]
  return [points[0], '', '', points[1], '', '', points[2]]
}

function quote(text) {
  return text.replace(/\r\n?/g, '\n').split('\n').map(line => `> ${line}`).join('\n')
}

export function serializeStructurePlan(structures) {
  const sections = structures.map(({ id, depth, title, size, summary, points }) => [
    `${depth ? '##' : '#'} ${title}`,
    `<!-- structure ${id} ${depth} ${size} -->`,
    ...['Summary', ...STRUCTURE_POINTS[size]].map((label, index) =>
      `### ${label}\n\n${quote(index === 0 ? summary : points[index - 1])}`)
  ].join('\n\n'))
  return sections.join('\n\n') + '\n'
}

export function parseStructurePlan(markdown) {
  const sections = markdown.replace(/\r\n?/g, '\n').split(/\n(?=## )/)
  const invalid = () => { throw new Error('The structure document has an invalid planner section.') }

  const ids = new Set()
  const parents = []
  return sections.map((section, index) => {
    const [heading, marker, ...fields] = section.replace(/\n+$/, '').split(/\n\n+/)
    const match = marker?.match(/^<!-- structure ([a-z0-9-]+) (\d+) (3|7) -->$/)
    const prefix = index === 0 ? '# ' : '## '
    if (!heading.startsWith(prefix) || heading.includes('\n') || !match || ids.has(match[1])) invalid()
    const title = heading.slice(prefix.length)
    const [, id, level, count] = match
    const depth = Number(level)
    const size = Number(count)
    if ((depth === 0) !== (index === 0) || depth > parents.length) invalid()
    const parentId = depth ? parents[depth - 1] : null
    parents.length = depth
    parents.push(id)
    ids.add(id)

    const labels = ['Summary', ...STRUCTURE_POINTS[size]]
    if (fields.length !== labels.length * 2) invalid()
    const [summary, ...points] = labels.map((label, index) => {
      const lines = fields[index * 2 + 1].split('\n')
      if (fields[index * 2] !== `### ${label}` || lines.some(line => !/^>( |$)/.test(line))) invalid()
      return lines.map(line => line.replace(/^> ?/, '')).join('\n')
    })
    return { id, parentId, depth, title, size, summary, points }
  })
}
