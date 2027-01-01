import { chapterPath } from '../../../shared/story'
import { useEffect, useRef, useState } from 'react'
import { Box, ButtonBase, IconButton, InputBase, Tooltip, Typography } from '@mui/material'
import { FiCheck, FiEdit2, FiX } from 'react-icons/fi'
import { isStructureDocument, STRUCTURE_EXTENSION } from '../../../shared/structurePlanner'

export default function HeaderFilename({ path, onRename }) {
  const chapter = chapterPath.exec(path)
  const suffix = path.slice(isStructureDocument(path) ? -STRUCTURE_EXTENSION.length : path.lastIndexOf('.'))
  const prefix = path.slice(0, chapter ? -suffix.length - chapter[1].length : path.lastIndexOf('/') + 1)
  const name = path.slice(prefix.length, -suffix.length)
  const [value, setValue] = useState(name)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const inputRef = useRef(null)
  useEffect(() => {
    if (editing) inputRef.current?.select()
  }, [editing])
  const label = chapter ? 'Change chapter number' : 'Rename file'
  const cancel = () => {
    setValue(name)
    setEditing(false)
  }
  const submit = async event => {
    event.preventDefault()
    if (busy || !value.trim()) return
    if (value.trim() === name) return cancel()
    setBusy(true)
    try {
      if (await onRename(value.trim())) cancel()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Typography component="div" variant="caption" color="text.secondary" noWrap sx={{ ml: 1 }}>
      {path === 'TIMELINE.md' ? `— ${path}` : editing ? (
        <Box component="form" onSubmit={submit} sx={{ display: 'flex', alignItems: 'center' }}
          onKeyDown={event => {
            if (event.key === 'Escape' && !busy) cancel()
            event.stopPropagation()
          }}
          onBlur={event => {
            if (!busy && !event.currentTarget.contains(event.relatedTarget)) cancel()
          }}>
          — {prefix}
          <InputBase autoFocus inputRef={inputRef} value={value} readOnly={busy}
            onChange={event => setValue(event.target.value)}
            inputProps={{ 'aria-label': label, inputMode: chapter ? 'numeric' : 'text', pattern: chapter ? '[0-9]+' : undefined }}
            sx={{ mx: 0.25, width: chapter ? '7ch' : '20ch', font: 'inherit', borderBottom: 1, borderColor: 'primary.main' }}
          />
          {suffix}
          <IconButton type="submit" size="small" aria-label="Apply rename" disabled={busy || !value.trim()}><FiCheck size={14} /></IconButton>
          <IconButton size="small" aria-label="Cancel rename" disabled={busy} onClick={cancel}><FiX size={14} /></IconButton>
        </Box>
      ) : (
        <Tooltip title={chapter ? 'Change chapter number. An occupied number shifts that chapter and later chapters down.' : label}>
          <ButtonBase onClick={() => setEditing(true)} aria-label={`${label}: ${path}`}
            sx={{ maxWidth: '100%', gap: 0.75, '&:hover, &:focus-visible': { color: 'primary.main' } }}>
            <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>— {path}</Box>
            <FiEdit2 size={12} />
          </ButtonBase>
        </Tooltip>
      )}
    </Typography>
  )
}
