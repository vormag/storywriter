import { useState } from 'react'
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Divider, MenuItem, Stack, TextField, Typography } from '@mui/material'
import { FiImage, FiPlus } from 'react-icons/fi'

export default function ExportOptions({ project, assets, assetUrl, onImport, onSave, onClose }) {
  const chapters = project.tree.story
  const saved = project.marker.exportOptions ?? project.marker.pdfExport
  const [title, setTitle] = useState(saved?.title || project.title)
  const [cover, setCover] = useState(saved?.cover || '')
  const [images, setImages] = useState(saved?.images || [])
  const [picker, setPicker] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const exists = path => assets.some(asset => asset.path === path)
  const missing = [...new Set(images.map(item => item.chapter))].filter(path => !chapters.some(c => c.path === path))
  const validPage = value => value === null || (Number.isInteger(value) && value > 0)
  const valid = title.trim() && (!cover || exists(cover)) && !missing.length &&
    images.every(item => exists(item.image) && validPage(item.after))

  const run = async action => {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (reason) {
      setError(reason.message || 'Could not update export options.')
    } finally {
      setBusy(false)
    }
  }

  const choose = paths => {
    if (!paths.length) return
    if (picker.cover) setCover(paths[0])
    else if (picker.index != null) {
      setImages(images.map((item, i) => i === picker.index ? { ...item, image: paths[0] } : item))
    } else {
      setImages([...images, ...paths.map(image => ({ image, chapter: picker.path, after: null }))])
    }
    setPicker(null)
    setError('')
  }

  const preview = (path, height) => (
    <Box sx={{ width: height * 0.75, height, flexShrink: 0, display: 'grid', placeItems: 'center', bgcolor: 'action.hover', borderRadius: 1 }}>
      {exists(path)
        ? <Box component="img" src={assetUrl(path)} alt={path.split('/').pop()} sx={{ width: '100%', height, objectFit: 'contain' }} />
        : <FiImage size={24} />}
    </Box>
  )

  return (
    <Dialog open fullWidth maxWidth="sm" onClose={busy ? undefined : onClose}>
      <DialogTitle>Export options</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.5}>
          <Stack direction="row" spacing={2} alignItems="center">
            {preview(cover, 128)}
            <Stack spacing={1} flex={1} minWidth={0}>
              <TextField size="small" label="Book title" value={title} onChange={event => setTitle(event.target.value)} />
              <Typography variant="body2" color={cover && !exists(cover) ? 'error' : 'text.secondary'} noWrap>
                {cover ? `${exists(cover) ? 'Cover' : 'Missing cover'} · ${cover.split('/').pop()}` : 'No cover selected'}
              </Typography>
              <Stack direction="row" spacing={1}>
                <Button variant="outlined" size="small" onClick={() => setPicker({ cover: true })}>{cover ? 'Change cover' : 'Choose cover'}</Button>
                {cover && <Button size="small" onClick={() => setCover('')}>Remove</Button>}
              </Stack>
            </Stack>
          </Stack>
          <Box>
            <Typography variant="subtitle1" fontWeight={600}>Chapter illustrations</Typography>
            <Typography variant="body2" color="text.secondary">
              PDF counts text pages from 1 in each chapter. EPUB counts manual page breaks and places images at the chapter end if the selected break is missing.
            </Typography>
          </Box>
          {!chapters.length && <Typography variant="body2">Add a chapter to place illustrations.</Typography>}
          <Stack divider={<Divider />}>
            {[...chapters, ...missing.map(path => ({ path, label: path, missing: true }))].map(chapter => (
              <Stack key={chapter.path} spacing={1} py={1}>
                <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
                  <Typography variant="subtitle2" color={chapter.missing ? 'error' : 'text.primary'}>
                    {chapter.missing ? 'Missing chapter' : chapter.index} · {chapter.label}
                  </Typography>
                  {!chapter.missing && <Button size="small" startIcon={<FiPlus />} sx={{ flexShrink: 0 }}
                    onClick={() => setPicker({ path: chapter.path, label: chapter.label })}>Add image</Button>}
                </Stack>
                {images.map((item, index) => {
                  if (item.chapter !== chapter.path) return null
                  const place = after => setImages(images.map((row, i) => i === index ? { ...row, after } : row))
                  return (
                    <Stack key={index} direction="row" spacing={1.5} alignItems="center">
                      {preview(item.image, 88)}
                      <Stack spacing={1} flex={1} minWidth={0}>
                        <Stack direction="row" alignItems="center">
                          <Typography variant="body2" flex={1} noWrap color={exists(item.image) ? 'text.primary' : 'error'}>
                            {!exists(item.image) && 'Missing · '}{item.image.split('/').pop()}
                          </Typography>
                          <Button size="small" onClick={() => setPicker({ ...chapter, index })}>Change</Button>
                          <Button size="small" color="error" onClick={() => setImages(images.filter((_, i) => i !== index))}>Remove</Button>
                        </Stack>
                        <Stack direction="row" spacing={1}>
                          <TextField select size="small" label="Placement" value={item.after === null ? 'end' : 'page'}
                            sx={{ flex: 1 }} onChange={event => place(event.target.value === 'end' ? null : 1)}>
                            <MenuItem value="end">End of chapter</MenuItem>
                            <MenuItem value="page">After page</MenuItem>
                          </TextField>
                          {item.after !== null && <TextField size="small" type="number" label="Page" value={item.after}
                            error={!validPage(item.after)} sx={{ width: 100 }} slotProps={{ htmlInput: { min: 1, step: 1 } }}
                            onChange={event => place(event.target.value === '' ? '' : Number(event.target.value))} />}
                        </Stack>
                      </Stack>
                    </Stack>
                  )
                })}
              </Stack>
            ))}
          </Stack>
          {error && !picker && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={onClose}>Cancel</Button>
        <Button disabled={busy || !valid} variant="contained"
          onClick={() => run(() => onSave({ title: title.trim(), cover, images }))}>Save options</Button>
      </DialogActions>
      {picker && <Dialog open fullWidth maxWidth="sm" onClose={busy ? undefined : () => setPicker(null)}>
        <DialogTitle>{picker.cover ? 'Choose cover' : `Choose an image for ${picker.label}`}</DialogTitle>
        <DialogContent dividers>
          {error && <Alert severity="error">{error}</Alert>}
          {!assets.length && <Typography>Import an image from your computer to add it to this project.</Typography>}
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 1 }}>
            {assets.map(asset => (
              <Button key={asset.path} disabled={busy} title={asset.path} onClick={() => choose([asset.path])}
                sx={{ flexDirection: 'column', textTransform: 'none', gap: 1 }}>
                {preview(asset.path, 120)}
                <Typography variant="caption" noWrap maxWidth="100%">{asset.label}</Typography>
              </Button>
            ))}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => { setError(''); setPicker(null) }}>Cancel</Button>
          <Button disabled={busy} variant="contained" onClick={() => run(async () => {
            const imported = await onImport(Boolean(picker.cover || picker.index != null))
            choose(imported.map(asset => asset.path))
          })}>Import from computer</Button>
        </DialogActions>
      </Dialog>}
    </Dialog>
  )
}
