import { Dialect, LocalLinter, SuggestionKind } from 'harper.js'
import { binaryInlined as binary } from 'harper.js/binaryInlined'
import { punctuationIssues } from './proofreading.js'

const linter = new LocalLinter({ binary, dialect: Dialect.American })
const configured = linter.setLintConfig({ AvoidCurses: false })

export async function checkProse(text) {
  await configured
  // Game notifications deliberately use one space inside each square bracket.
  const padding = new Set()
  for (const match of text.matchAll(/\[ ([^[\]\n]+) \]/gu)) {
    if (match[1].trim() !== match[1]) continue
    padding.add(match.index + 1)
    padding.add(match.index + match[0].length - 2)
  }
  const issues = []
  const lints = await linter.lint(text, { language: 'plaintext' })
  for (const lint of lints) {
    const span = lint.span()
    const { start, end } = span
    const original = text.slice(start, end)
    const kind = lint.lint_kind()
    const intentionalSpace = original === ' ' && padding.has(start)
    if (!intentionalSpace && original && original === lint.get_problem_text() && !['Style', 'Readability', 'Enhancement'].includes(kind)) {
      const suggestions = lint.suggestions().map(suggestion => {
        const value = suggestion.get_replacement_text()
        const replacement = suggestion.kind() === SuggestionKind.InsertAfter ? original + value : value
        suggestion.free()
        return replacement
      })
      issues.push({ start, end, kind, message: lint.message(), suggestions })
    }
    span.free()
    lint.free()
  }
  for (const issue of punctuationIssues(text)) {
    if (!issues.some(other => other.start < issue.end && other.end > issue.start)) issues.push(issue)
  }
  return issues.sort((a, b) => a.start - b.start)
}
