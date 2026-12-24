import { closeHistory } from '@tiptap/pm/history'
import { useEffect, useRef, useState } from 'react'
import { Box, Button, Chip, Divider, FormControlLabel, IconButton, Popover, Stack, Switch, Tooltip, Typography } from '@mui/material'
import { FiChevronLeft, FiChevronRight, FiCheckCircle } from 'react-icons/fi'
import { correctionEdit, missingEnding, proseRanges } from '../editor/proofreading'
import { proofKey } from '../editor/proofreadingPlugin'
import ProofreaderWorker from '../editor/proofreader.worker?worker'

const dictionaryKey = 'storywriter-dictionary-en-US'
const enabledKey = 'storywriter-proofreading'
const spellingKinds = new Set(['Spelling', 'Typo', 'Regionalism'])

function findings(editor) {
  return proofKey.getState(editor.state).find().sort((a, b) => a.from - b.from)
}

function displayText(text) {
  return text.replace(/^ +| +$/g, spaces => '␣'.repeat(spaces.length))
}

export default function Proofreading({ editor }) {
  const [enabled, setEnabled] = useState(() => localStorage.getItem(enabledKey) !== 'off')
  const [words, setWords] = useState(() => JSON.parse(localStorage.getItem(dictionaryKey) || '[]'))
  const [status, setStatus] = useState('Checking…')
  const [count, setCount] = useState(0)
  const [panel, setPanel] = useState(null)
  const recheck = useRef(null)
  const button = useRef(null)
  const ignored = useRef(new Set())
  const dictionary = useRef(words)

  useEffect(() => {
    if (!editor || !enabled) return
    const worker = new ProofreaderWorker()
    let timer
    let generation = 0
    let ranges
    const schedule = () => {
      clearTimeout(timer)
      const id = ++generation
      setPanel(null)
      setStatus('Checking…')
      timer = setTimeout(() => {
        ranges = proseRanges(editor.state.doc)
        worker.postMessage({ id, texts: ranges.map(range => range.text) })
      }, 500)
    }
    const fail = () => {
      if (editor.isDestroyed) return
      setStatus('Proofreading failed. Switch it off and on to retry.')
      editor.view.dom.setAttribute('spellcheck', 'true')
      editor.view.dispatch(editor.state.tr.setMeta(proofKey, []))
      setCount(0)
    }
    worker.onerror = fail
    worker.onmessage = ({ data: { id, results, error } }) => {
      if (id !== generation || editor.isDestroyed) return
      if (error) return fail()
      const issues = []
      results.forEach((items, i) => {
        const { from, text, paragraph } = ranges[i]
        const ending = paragraph && missingEnding(text)
        if (ending && !items.some(item => item.end > ending.start)) items = [...items, ending]
        for (const item of items) {
          const original = text.slice(item.start, item.end)
          const spelling = spellingKinds.has(item.kind)
          const key = JSON.stringify([i, item.start, original, item.message])
          if (ignored.current.has(key) || (spelling && dictionary.current.includes(original))) continue
          issues.push({ ...item, original, spelling, key, id: String(issues.length),
            from: from + item.start, to: from + item.end })
        }
      })
      editor.view.dom.setAttribute('spellcheck', 'false')
      editor.view.dispatch(editor.state.tr.setMeta(proofKey, issues))
      setCount(issues.length)
      setStatus('')
    }
    const open = event => {
      const target = event.target.closest('[data-proof]')
      if (!target) return
      const index = findings(editor).findIndex(entry => entry.spec.id === target.dataset.proof)
      if (index < 0) return
      event.preventDefault()
      // ProseMirror may replace the underline when the selection changes.
      const rect = target.getBoundingClientRect()
      const position = event.clientX || event.clientY
        ? { left: event.clientX, top: event.clientY }
        : { left: rect.left, top: rect.bottom }
      setPanel({ position, index })
    }
    const dom = editor.view.dom
    dom.addEventListener('contextmenu', open)
    recheck.current = schedule
    editor.on('update', schedule)
    timer = setTimeout(schedule, 0)
    return () => {
      clearTimeout(timer)
      recheck.current = null
      worker.terminate()
      editor.off('update', schedule)
      dom.removeEventListener('contextmenu', open)
    }
  }, [editor, enabled])

  useEffect(() => {
    if (!panel || panel.index < 0 || !editor) return
    const id = findings(editor)[panel.index]?.spec.id
    const targets = editor.view.dom.querySelectorAll(`[data-proof="${id}"]`)
    targets.forEach(target => target.classList.add('proof-active'))
    return () => targets.forEach(target => target.classList.remove('proof-active'))
  }, [editor, panel])

  if (!editor) return null
  const entries = panel && enabled ? findings(editor) : []
  const indicator = status === 'Checking…' ? '…' : status ? '!' : count
  const current = entries[panel?.index]
  const issue = current?.spec

  const toggle = () => {
    localStorage.setItem(enabledKey, enabled ? 'off' : 'on')
    setEnabled(!enabled)
    setCount(0)
    setStatus(enabled ? '' : 'Checking…')
    setPanel(null)
    editor.view.dom.setAttribute('spellcheck', 'false')
    editor.view.dispatch(editor.state.tr.setMeta(proofKey, []))
  }

  const navigate = index => {
    if (!entries.length) return
    const next = (index + entries.length) % entries.length
    const element = editor.view.dom.querySelector(`[data-proof="${entries[next].spec.id}"]`)
    element?.scrollIntoView({ block: 'center' })
    setPanel({ anchor: button.current, index: next })
  }

  const apply = replacement => {
    setPanel(null)
    const { from, to } = current
    if (editor.state.doc.textBetween(from, to) !== issue.original) return
    const edit = correctionEdit(from, issue.original, replacement)
    editor.view.dispatch(closeHistory(editor.state.tr).insertText(edit.text, edit.from, edit.to))
    editor.commands.focus()
  }

  const saveWords = next => {
    dictionary.current = next
    setWords(next)
    localStorage.setItem(dictionaryKey, JSON.stringify(next))
  }

  const dismiss = learn => {
    if (learn) saveWords([...words, issue.original])
    else ignored.current.add(issue.key)
    const remaining = entries.filter(entry => learn
      ? !entry.spec.spelling || entry.spec.original !== issue.original
      : entry !== current)
    editor.view.dispatch(editor.state.tr.setMeta(proofKey, remaining.map(({ spec, from, to }) => ({ ...spec, from, to }))))
    setCount(remaining.length)
    setPanel(null)
  }

  return <>
    <Tooltip title="Spelling and punctuation · US English">
      <Button ref={button} size="small" aria-label="Proofreading" color={enabled ? 'primary' : 'inherit'}
        sx={{ minWidth: 36, gap: 0.5, flexShrink: 0, textTransform: 'none' }}
        onClick={() => setPanel({ anchor: button.current, index: -1 })}>
        <FiCheckCircle size={16} />{enabled ? indicator : 'Off'}
      </Button>
    </Tooltip>
    <Popover open={!!panel} onClose={() => setPanel(null)}
      anchorReference={panel?.position ? 'anchorPosition' : 'anchorEl'}
      anchorPosition={panel?.position} anchorEl={panel?.anchor}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }} disableScrollLock>
      <Stack spacing={1} sx={{ p: 2, width: 330, maxWidth: '90vw', overflowWrap: 'anywhere' }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Typography variant="subtitle2">{issue?.kind || 'Proofreading'} · US English</Typography>
          {issue && <Box>
            <IconButton size="small" aria-label="Previous issue" onClick={() => navigate(panel.index - 1)}><FiChevronLeft /></IconButton>
            <Typography variant="caption">{panel.index + 1}/{entries.length}</Typography>
            <IconButton size="small" aria-label="Next issue" onClick={() => navigate(panel.index + 1)}><FiChevronRight /></IconButton>
          </Box>}
        </Stack>
        {issue ? <>
          <Typography variant="body2">{issue.message}</Typography>
          <Typography variant="body2" fontWeight={600}>{displayText(issue.original)}</Typography>
          <Stack direction="row" flexWrap="wrap" gap={1}>
            {issue.suggestions.map((value, i) => <Button key={i} size="small" variant="outlined"
              sx={{ textTransform: 'none' }} onClick={() => apply(value)}>{displayText(value) || 'Delete'}</Button>)}
          </Stack>
          <Divider />
          <Stack direction="row">
            <Button size="small" onClick={() => dismiss(false)}>Ignore</Button>
            {issue.spelling && /^\p{L}[\p{L}’'-]*$/u.test(issue.original) &&
              <Button size="small" onClick={() => dismiss(true)}>Add to dictionary</Button>}
          </Stack>
        </> : <>
          <FormControlLabel control={<Switch size="small" checked={enabled} onChange={toggle} />} label="Check as I type" />
          {enabled && <Typography variant="body2">{status || (count
            ? 'Right-click an underline to review a suggestion. Red marks spelling, blue marks punctuation and grammar.'
            : 'No issues found.')}</Typography>}
          {enabled && !status && !!entries.length && <Button variant="outlined" size="small" onClick={() => navigate(0)}>Review suggestions ({count})</Button>}
          {!!words.length && <details>
            <summary>Personal dictionary ({words.length})</summary>
            <Stack direction="row" flexWrap="wrap" gap={0.5} mt={1}>
              {words.map(word => <Chip size="small" key={word} label={word} onDelete={() => {
                saveWords(words.filter(value => value !== word))
                recheck.current?.()
              }} />)}
            </Stack>
          </details>}
        </>}
      </Stack>
    </Popover>
  </>
}
