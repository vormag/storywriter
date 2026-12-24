// ProseMirror positions and JavaScript string offsets both count UTF-16 code units.
// Keep formatting spans together, but never offer an edit across a link or code.
export function proseRanges(doc) {
  const ranges = []
  doc.descendants((node, pos, parent) => {
    if (!node.isTextblock) return
    if (node.type.spec.code) return false
    let range
    node.forEach((child, offset) => {
      if (!child.isText || child.marks.some(mark => mark.type.spec.code || mark.type.name === 'link')) {
        range = null
        return
      }
      if (!range) {
        range = { from: pos + 1 + offset, text: '' }
        ranges.push(range)
      }
      range.text += child.text
    })
    if (range && range.text === node.textContent && node.type.name === 'paragraph' &&
        ['doc', 'blockquote'].includes(parent.type.name)) range.paragraph = true
    return false
  })
  return ranges
}

export function punctuationIssues(text) {
  const issues = []
  const protectedSpans = [...text.matchAll(/(?:https?:\/\/|www\.)\S+|\S+@\S+/giu)]
  function check(pattern, message, replace) {
    for (const match of text.matchAll(pattern)) {
      const start = match.index
      const end = start + match[0].length
      if (protectedSpans.some(span => span.index < end && span.index + span[0].length > start)) continue
      issues.push({ start, end, kind: 'Punctuation', message, suggestions: [replace(match[0])] })
    }
  }
  check(/(?<=[\p{L}\p{N}”’»)])[ \t]+[,.;:!?]/gu, 'Remove the space before this punctuation mark.', value => value.trim())
  check(/[,;:](?=\p{L})|[!?](?=\p{L})|(?<=\p{Ll})\.(?=\p{Lu})/gu, 'Add a space after this punctuation mark.', value => value + ' ')
  check(/([,;:])\1+|(?<!\.)\.\.(?!\.)/gu, 'Check this repeated punctuation mark.', value => value[0])
  return issues
}

// Limit terminal punctuation to sentence-like paragraphs, not headings or fragments.
export function missingEnding(text) {
  const last = text.match(/[\p{L}’']+(?=["”]?\s*$)/u)
  if (!last || !/^["“]?\p{Lu}/u.test(text) || text.trim().split(/\s+/).length < 3) return
  const word = last[0]
  if (!/\p{Ll}$/u.test(word) || /(?:https?:\/\/|www\.|@)\S+\s*$/i.test(text)) return
  return {
    start: last.index, end: last.index + word.length, kind: 'Punctuation',
    message: 'Does this sentence need ending punctuation?',
    suggestions: ['.', '?', '!'].map(mark => word + mark)
  }
}

// Preserve existing marks on unchanged words when a suggestion adds punctuation.
export function correctionEdit(from, original, replacement) {
  let left = 0
  while (left < original.length && original[left] === replacement[left]) left++
  let right = 0
  while (right < Math.min(original.length, replacement.length) - left &&
    original[original.length - right - 1] === replacement[replacement.length - right - 1]) right++
  return {
    from: from + left,
    to: from + original.length - right,
    text: replacement.slice(left, replacement.length - right)
  }
}
