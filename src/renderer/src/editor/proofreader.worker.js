import { checkProse } from './proofreader.js'

// Keep only the current document's paragraphs, rechecking just the edited ones.
let cache = new Map()
self.onmessage = async ({ data: { id, texts } }) => {
  try {
    const next = new Map()
    const results = []
    for (const text of texts) {
      const issues = next.get(text) ?? cache.get(text) ?? await checkProse(text)
      next.set(text, issues)
      results.push(issues)
    }
    cache = next
    self.postMessage({ id, results })
  } catch (error) {
    self.postMessage({ id, error: error.message || 'Could not check this document.' })
  }
}
