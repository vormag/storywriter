import { useState } from 'react'
import { Alert, Box, Button, ButtonBase, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Paper, Stack, TextField, Tooltip, Typography } from '@mui/material'
import { FiPlus } from 'react-icons/fi'
import { hasExtraPointDescriptions, parseStructurePlan, resizeStructurePoints, serializeStructurePlan, STRUCTURE_POINTS, subtreeEnd } from '../../../shared/structurePlanner'

function readPlan(content) {
  try {
    return { structures: parseStructurePlan(content) }
  } catch (error) {
    return { structures: [], error: error.message }
  }
}

const POINT_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']
const PHASE_COLORS = ['#41679f', '#855e2c', '#306e60']
const SEVEN_POINT_PHASES = [0, 0, 1, 1, 1, 2, 2]

function structureLanes(structures) {
  const ranges = new Map()
  let columns = 0

  // Each leaf occupies a column. A parent spans the columns occupied by its descendants.
  structures.forEach((item, index) => {
    if ((structures[index + 1]?.depth ?? 0) <= item.depth) {
      ranges.set(item.id, { start: columns, end: columns + 1 })
      columns++
    }
  })
  for (const item of [...structures].reverse()) {
    if (!item.parentId) continue
    const range = ranges.get(item.id)
    const parent = ranges.get(item.parentId)
    ranges.set(item.parentId, { start: range.start, end: parent?.end ?? range.end })
  }

  const rows = []
  let minWidth = 0
  structures.forEach((item, index) => {
    const { start, end } = ranges.get(item.id)
    rows[item.depth] ??= []
    rows[item.depth].push({ item, index, start, end })
    const minBarWidth = item.size === 3 ? 120 : 218
    minWidth = Math.max(minWidth, columns * (minBarWidth + 12) / (end - start))
  })
  return { rows, columns, minWidth }
}

function StructureView({ structures, onOpenField }) {
  const { rows, columns, minWidth } = structureLanes(structures)
  return (
    <Paper variant="outlined" sx={{ overflowX: 'auto', borderRadius: 2 }}>
      <Stack spacing={2.5} sx={{ boxSizing: 'content-box', minWidth, p: { xs: 1.5, sm: 2 } }}>
        {rows.map((row, depth) => (
          <Box key={depth} sx={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
            {row.map(({ item, index, start, end }) => {
              const title = item.title || 'Untitled structure'
              return (
                <Box key={item.id} sx={{ gridColumn: `${start + 1} / ${end + 1}`, minWidth: 0, mx: 0.75 }}>
                  <Typography component="h2" variant={depth === 0 ? 'h6' : 'subtitle2'} sx={{ mb: 0.75 }}>
                    <Tooltip title={`Open summary for ${title}`}>
                      <ButtonBase
                        aria-label={`Summary for ${title}`}
                        onClick={() => onOpenField(index, null)}
                        sx={{
                          display: 'block', maxWidth: '100%', textAlign: 'left', borderRadius: 0.5,
                          font: 'inherit', letterSpacing: 'inherit', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                          '&:hover': { color: 'primary.main' },
                          '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 }
                        }}
                      >
                        {title}
                      </ButtonBase>
                    </Tooltip>
                  </Typography>
                  <Box sx={{ display: 'grid', gridTemplateColumns: item.size === 3 ? '1fr 2fr 1fr' : 'repeat(7, minmax(0, 1fr))', gap: '2px' }}>
                    {STRUCTURE_POINTS[item.size].map((label, point) => {
                      const description = item.points[point].trim()
                      const missing = !description
                      const phase = item.size === 3 ? point : SEVEN_POINT_PHASES[point]
                      const status = missing ? ' · Needs description' : ''
                      return (
                        <Tooltip
                          key={label}
                          describeChild
                          title={description || 'Needs description'}
                          slotProps={{ tooltip: { sx: { bgcolor: 'grey.800', fontSize: '0.8125rem', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } } }}
                        >
                          <ButtonBase
                            aria-label={`${title}, ${label}${status}`}
                            onClick={() => onOpenField(index, point)}
                            sx={{
                              position: 'relative', minWidth: 0, height: 52, borderRadius: 0.75,
                              bgcolor: PHASE_COLORS[phase], color: '#fff', fontSize: 13, fontWeight: 700,
                              fontVariantNumeric: 'tabular-nums',
                              '&:hover': { boxShadow: 'inset 0 0 0 2px rgb(255 255 255 / 55%)' },
                              '&.Mui-focusVisible': { boxShadow: 'inset 0 0 0 2px #fff', outline: '2px solid', outlineColor: 'text.primary', zIndex: 1 }
                            }}
                          >
                            {POINT_NUMERALS[point]}
                            {missing && <Box aria-hidden="true" sx={{ position: 'absolute', bottom: 6, width: 5, height: 5, border: '1px solid currentColor', borderRadius: '50%' }} />}
                          </ButtonBase>
                        </Tooltip>
                      )
                    })}
                  </Box>
                </Box>
              )
            })}
          </Box>
        ))}
      </Stack>
    </Paper>
  )
}

function StructureFieldDialog({ field, structure, editingLocked, onClose, onSave }) {
  const { point, value } = field
  const [draft, setDraft] = useState(value)
  const label = point === null ? 'Summary' : STRUCTURE_POINTS[structure.size][point]
  const canSave = !editingLocked && draft !== value

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="structure-field-title">
      <Box component="form" onSubmit={event => {
        event.preventDefault()
        if (canSave) onSave(draft)
      }}>
        <DialogTitle id="structure-field-title">
          <Typography component="span" variant="overline" color="text.secondary" sx={{ display: 'block', lineHeight: 1.5 }}>
            {structure.title || 'Untitled structure'}
          </Typography>
          {label}
        </DialogTitle>
        <DialogContent sx={{ pt: '8px !important' }}>
          <TextField
            autoFocus
            fullWidth
            multiline
            minRows={4}
            maxRows={12}
            label={point === null ? 'Summary (optional)' : 'Description'}
            value={draft}
            onChange={event => setDraft(event.target.value)}
            slotProps={{ input: { readOnly: editingLocked } }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>{editingLocked ? 'Close' : 'Cancel'}</Button>
          {!editingLocked && <Button variant="contained" type="submit" disabled={!canSave}>Save</Button>}
        </DialogActions>
      </Box>
    </Dialog>
  )
}

function StructureFields({ structure, parent, focusTitle, onUpdate, onResize, onAdd, onRemove }) {
  const { title, size, summary, points } = structure
  const completed = points.filter(point => point.trim()).length
  return (
    <Stack spacing={2} component="fieldset" sx={{ border: 0, m: 0, p: 0, minWidth: 0 }}>
      {parent && <Typography variant="caption" color="text.secondary">Substructure of {parent.title || 'Untitled structure'}</Typography>}
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
        <TextField autoFocus={focusTitle} fullWidth size="small" label="Structure name" value={title} onChange={event => onUpdate({ title: event.target.value })} />
        <TextField select size="small" label="Format" value={size} onChange={event => onResize(Number(event.target.value))} sx={{ minWidth: 112 }}>
          <MenuItem value={3}>3-point</MenuItem>
          <MenuItem value={7}>7-point</MenuItem>
        </TextField>
      </Stack>
      <TextField multiline minRows={2} maxRows={8} size="small" label="Summary (optional)" value={summary} onChange={event => onUpdate({ summary: event.target.value })} />
      <Typography variant="caption" color="text.secondary">{completed} of {size} point descriptions complete</Typography>
      {STRUCTURE_POINTS[size].map((label, index) => (
        <TextField
          key={label}
          required
          multiline
          minRows={2}
          maxRows={8}
          size="small"
          label={label}
          value={points[index]}
          onChange={event => onUpdate({ points: points.map((point, position) => position === index ? event.target.value : point) })}
        />
      ))}
      <Stack direction="row" spacing={1} justifyContent="space-between">
        <Button size="small" onClick={onAdd} startIcon={<FiPlus size={14} />}>Add substructure</Button>
        <Button size="small" color="error" onClick={onRemove}>Delete</Button>
      </Stack>
    </Stack>
  )
}

export default function StructurePlanner({
  content, mode, onModeChange, onChange, saveStatus, editingLocked,
  onRemoveDocument
}) {
  const [plan, setPlan] = useState(() => readPlan(content))
  const [newStructure, setNewStructure] = useState(null)
  const [addedId, setAddedId] = useState(null)
  const [field, setField] = useState(null)
  const { structures, error } = plan
  const parents = new Map(structures.map(item => [item.id, item]))
  const editing = mode === 'edit' && !editingLocked

  const commit = next => {
    setPlan({ structures: next })
    const wordCount = next.flatMap(item => [item.title, item.summary, ...item.points]).join(' ').match(/\S+/g)?.length ?? 0
    onChange(serializeStructurePlan(next), wordCount)
  }

  const update = (index, change) => commit(structures.map((item, position) => position === index ? { ...item, ...change } : item))

  const openField = (index, point) => {
    const structure = structures[index]
    setField({ index, point, value: point === null ? structure.summary : structure.points[point] })
  }

  const saveField = value => {
    const { index, point } = field
    const change = point === null
      ? { summary: value }
      : { points: structures[index].points.map((current, position) => position === point ? value : current) }
    update(index, change)
    setField(null)
  }

  const startAdd = index => setNewStructure({ index, title: '', size: 3 })

  const add = event => {
    event.preventDefault()
    const { index, title, size } = newStructure
    if (!title.trim() || editingLocked) return
    const parent = structures[index]
    const item = {
      id: crypto.randomUUID(),
      parentId: parent.id,
      depth: parent.depth + 1,
      title: title.trim(),
      size,
      summary: '',
      points: Array(size).fill('')
    }
    const next = [...structures]
    next.splice(subtreeEnd(structures, index), 0, item)
    setNewStructure(null)
    setAddedId(item.id)
    commit(next)
  }

  const resize = (index, size) => {
    const { points } = structures[index]
    if (points.length === size) return
    if (size === 3 && hasExtraPointDescriptions(points) &&
        !window.confirm('Switch to 3 points and delete the descriptions outside Hook, Midpoint, and Resolution?')) return
    update(index, {
      size,
      points: resizeStructurePoints(points, size)
    })
  }

  const remove = index => {
    const end = subtreeEnd(structures, index)
    const title = structures[index].title || 'Untitled structure'
    const descendants = end - index - 1
    const detail = descendants ? ` and its ${descendants} substructure(s)` : ''
    if (window.confirm(`Delete “${title}”${detail}?`)) {
      if (index === 0) onRemoveDocument()
      else commit([...structures.slice(0, index), ...structures.slice(end)])
    }
  }

  return (
    <Box sx={{ height: '100%', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
      <Box className="document-toolbar">
        <Button size="small" variant={mode === 'view' ? 'contained' : 'text'} onClick={() => onModeChange('view')}>View</Button>
        <Button size="small" variant={mode === 'edit' ? 'contained' : 'text'} disabled={Boolean(error) || editingLocked} onClick={() => onModeChange('edit')}>Edit</Button>
        <Box sx={{ flex: 1 }} />
        <Typography variant="caption" color="text.secondary" sx={{ px: 1 }}>{saveStatus}</Typography>
      </Box>
      <Stack spacing={2} useFlexGap sx={{ overflow: 'auto', p: 2, flex: 1 }}>
        {editingLocked && <Alert severity="info">Editing is paused while the agent works on the structure plans.</Alert>}
        {error && <Alert severity="error">{error}</Alert>}
        {!editing && structures.length > 0 && <StructureView structures={structures} onOpenField={openField} />}
        {editing && structures.map((structure, index) => (
          <Paper key={structure.id} variant="outlined" sx={{ ml: Math.min(structure.depth, 4) * 2, p: 2, borderLeft: structure.depth ? 3 : undefined, borderLeftColor: 'primary.main' }}>
            <StructureFields
              structure={structure}
              parent={parents.get(structure.parentId)}
              onUpdate={change => update(index, change)}
              onResize={size => resize(index, size)}
              focusTitle={structure.id === addedId}
              onAdd={() => startAdd(index)}
              onRemove={() => remove(index)}
            />
          </Paper>
        ))}
      </Stack>
      {field && (
        <StructureFieldDialog
          field={field}
          structure={structures[field.index]}
          editingLocked={editingLocked}
          onClose={() => setField(null)}
          onSave={saveField}
        />
      )}
      {newStructure && !editingLocked && (
        <Dialog open onClose={() => setNewStructure(null)} fullWidth maxWidth="xs">
          <Box component="form" onSubmit={add}>
            <DialogTitle>Add substructure</DialogTitle>
            <DialogContent sx={{ display: 'grid', gap: 2, pt: '8px !important' }}>
              <TextField
                autoFocus
                required
                label="Structure name"
                value={newStructure.title}
                onChange={event => setNewStructure({ ...newStructure, title: event.target.value })}
              />
              <TextField
                select
                label="Format"
                value={newStructure.size}
                onChange={event => setNewStructure({ ...newStructure, size: Number(event.target.value) })}
              >
                <MenuItem value={3}>3-point</MenuItem>
                <MenuItem value={7}>7-point</MenuItem>
              </TextField>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setNewStructure(null)}>Cancel</Button>
              <Button variant="contained" type="submit" disabled={!newStructure.title.trim()}>Add</Button>
            </DialogActions>
          </Box>
        </Dialog>
      )}
    </Box>
  )
}
