import { useEffect, useMemo, useState, useRef } from 'react'
import { imageDirectory, isEncounterImage, parseEncounter, pasteObject, playbackStop, removeFrame, sample, setKey, visibleFrames } from '../../../shared/encounter'
import './encounter.css'

const seconds = tick => (tick / 10).toFixed(1) + 's'
const keyAt = (keys, tick) => keys.find(k => k.tick === tick)

function point(event) {
  const box = event.currentTarget.getBoundingClientRect()
  const percent = n => Math.max(0, Math.min(100, Math.round(n * 1000) / 10))
  return { x: percent((event.clientX - box.left) / box.width), y: percent((event.clientY - box.top) / box.height) }
}

function NumberField({ label, hideLabel, value, min, max, step = 1, commit }) {
  const [draft, setDraft] = useState(null)
  return <label>{!hideLabel && label} <input aria-label={label} title={hideLabel ? label : undefined} type="number" min={min} max={max} step={step} value={draft ?? value}
    onChange={event => setDraft(event.target.value)}
    onKeyDown={event => {
      if (event.key === 'Enter') event.target.blur()
      if (event.key === 'Escape') setDraft(null)
    }}
    onBlur={() => {
      if (draft && Number.isFinite(+draft)) {
        const bounded = Math.min(max, Math.max(min, +draft))
        if (bounded !== value) commit(bounded)
      }
      setDraft(null)
    }} /></label>
}

function MapBoard({ assetUrlForPath, zoom, objects, tick, selected, select, place, move, playing }) {
  const [drag, setDrag] = useState(null)
  return (
    <div className="enc-viewport">
    <div className="enc-world" style={{ width: zoom + '%', height: zoom + '%' }}>
    <div className="enc-map" aria-label="Encounter map"
      onPointerDown={event => {
        if (event.button !== 0 || playing) return
        const id = event.target.closest('[data-id]')?.dataset.id
        if (!id) return place(point(event))
        select(id)
        event.currentTarget.setPointerCapture(event.pointerId)
        setDrag({ id, start: point(event), origin: sample(objects.find(o => o.id === id).positions, tick) })
      }}
      onPointerMove={event => {
        if (!drag || playing) return
        const cursor = point(event)
        const offset = axis => Math.min(100, Math.max(0, +(drag.origin[axis] + cursor[axis] - drag.start[axis]).toFixed(1)))
        setDrag({ ...drag, position: { x: offset('x'), y: offset('y') } })
      }}
      onLostPointerCapture={() => setDrag(null)}
      onPointerUp={() => {
        if (drag?.position && !playing) move(drag.position)
        setDrag(null)
      }}>
      {objects.map(item => {
        const pos = (drag?.id === item.id && drag.position) || sample(item.positions, tick)
        if (!pos) return null
        const name = item.showName === false ? '' : item.name
        return (
          <div key={item.id} data-id={item.id} className={'enc-token ' + item.kind}
            style={{ width: item.width ?? 32, height: item.height ?? 32, zoom: zoom / 100, left: pos.x + '%', top: pos.y + '%', zIndex: selected === item.id ? 2 : 1 }}
            aria-current={selected === item.id} title={name}>
            {item.image && <img key={item.image} src={assetUrlForPath(item.image)} alt="" draggable={false}
              onError={e => { e.currentTarget.hidden = true }} />}
            <b>{name.slice(0, 2)}</b>
            {name && <span style={pos.y > 84 ? { bottom: '110%' } : { top: '110%' }}>
              {name}
            </span>}
          </div>
        )
      })}
    </div>
    </div>
    </div>
  )
}

export default function EncounterEditor({ editingLocked, content, onChange, saveStatus, assets = [], assetUrlForPath, onImportImage }) {
  const data = useMemo(() => {
    try { return parseEncounter(content) } catch { return null }
  }, [content])
  const [tick, setTick] = useState(0)
  const [stopAt, setStopAt] = useState(null)
  const playing = stopAt !== null && tick < stopAt
  const [selected, setSelected] = useState('')
  const [tool, setTool] = useState('')
  const [zoom, setZoom] = useState(100)
  const [past, setPast] = useState([])
  const [future, setFuture] = useState([])
  const group = useRef(null)
  const clipboard = useRef(null)
  const last = data?.frames.at(-1).tick ?? 0
  const end = data?.duration ?? (last || 100)

  function restore(redo) {
    const stack = redo ? future : past
    const entry = stack.at(-1)
    if (!entry) return
    const here = { content, tick, selected }
    setPast(redo ? [...past, here] : past.slice(0, -1))
    setFuture(redo ? future.slice(0, -1) : [...future, here])
    group.current = null
    seek(entry.tick)
    select(entry.selected)
    onChange(entry.content)
  }

  useEffect(() => {
    if (editingLocked) return
    function shortcut(event) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.isComposing) return
      if (event.target.closest?.('input, textarea, [contenteditable]') && !event.target.closest('.encounter')) return
      const key = event.key.toLowerCase()
      if (key === 'c' || key === 'v') {
        if (!data || playing || event.shiftKey || event.defaultPrevented) return
        if (event.target.closest?.('textarea, [contenteditable], input:not([type=range]):not([type=checkbox])')) return
        if (event.target !== document.body && !event.target.closest?.('.encounter')) return
        if (key === 'c') {
          if (!position) return
          clipboard.current = { source: item, copiedAt: tick, count: 0 }
        } else {
          const copy = clipboard.current
          if (!copy) return
          const pasted = pasteObject(copy.source, copy.copiedAt, tick, ++copy.count)
          edit({ objects: [...objects, pasted] })
          select(pasted.id)
        }
        event.preventDefault()
        return
      }
      if (key !== 'z' && key !== 'y') return
      event.preventDefault()
      restore(key === 'y' || event.shiftKey)
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  })

  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => setTick(t => Math.min(stopAt, t + 1)), 100)
    return () => clearInterval(timer)
  }, [playing, stopAt])

  if (!data) return <p role="alert">Cannot read this encounter. Check the JSON format and reopen the file.</p>
  const { frames, objects } = data
  const frame = keyAt(frames, tick)
  const notes = frames.filter(f => f.notes || f.pause)
  const note = playing ? notes.findLast(f => f.tick <= tick) : frame
  function editNote(changes) {
    edit({ frames: setKey(frames, { tick, notes: '', ...frame, ...changes }) })
  }
  const item = objects.find(o => o.id === selected)
  const images = item ? assets.filter(asset => isEncounterImage(asset.path, item.kind)) : []
  const markers = visibleFrames(data, item)
  const marker = keyAt(markers, tick)
  const position = item && sample(item.positions, tick)
  const positionKey = item && keyAt(item.positions, tick)
  const onlyPosition = positionKey && item.positions.length === 1
  function save(value) {
    const duration = Math.max(value.duration ?? end, value.frames.at(-1).tick)
    const serialized = JSON.stringify({ ...value, duration }, null, 2) + '\n'
    if (serialized === content) return
    const field = document.activeElement
    const typing = field?.matches('textarea, input:not([type])') && field.closest('.encounter')
    if (!typing || group.current !== field) {
      setPast([...past.slice(-99), { content, tick, selected }])
    }
    group.current = typing ? field : null
    setFuture([])
    onChange(serialized)
  }
  function updateObject(changes) {
    save({ ...data, objects: objects.map(o => o === item ? { ...o, ...changes } : o) })
  }
  function edit(changes) {
    save({ ...data, frames: frame ? frames : setKey(frames, { tick, notes: '' }), ...changes })
  }
  function update(changes) {
    edit({ objects: objects.map(o => o === item ? { ...o, ...changes } : o) })
  }
  function select(id) {
    setSelected(id)
    setTool('')
  }
  function seek(time) {
    setStopAt(null)
    setTick(time)
  }
  function move(value, linear = positionKey?.linear ?? true) {
    update({ positions: setKey(item.positions, { tick, value, linear }) })
  }
  function place(value) {
    if (!tool) return position ? move(value) : select('')
    const id = crypto.randomUUID()
    const name = (tool === 'participant' ? 'Participant ' : 'Obstacle ') + (objects.filter(o => o.kind === tool).length + 1)
    edit({ objects: [...objects, { id, kind: tool, name, positions: [{ tick, value, linear: true }], properties: [] }] })
    select(id)
  }
  return (
    <section className="encounter" inert={editingLocked} onBlur={() => { group.current = null }}>
      <header className="enc-row"><strong>{data.name}</strong><small>{editingLocked ? 'Agent working · Editing paused' : saveStatus}</small>
        <div>
          <button disabled={!past.length} onClick={() => restore(false)}>Undo</button>
          <button disabled={!future.length} onClick={() => restore(true)}>Redo</button>
        </div>
      </header>
      <div className="enc-row">
        {['participant', 'obstacle'].map(kind =>
          <button key={kind} disabled={playing} aria-pressed={tool === kind}
            onClick={() => setTool(tool === kind ? '' : kind)}>+ {kind === 'participant' ? 'Participant' : 'Obstacle'}</button>)}
        <div>
          <button aria-label="Zoom out" disabled={zoom <= 50} onClick={() => setZoom(zoom - 25)}>−</button>
          <button title="Reset zoom" onClick={() => setZoom(100)}>{zoom}%</button>
          <button aria-label="Zoom in" disabled={zoom >= 400} onClick={() => setZoom(zoom + 25)}>+</button>
        </div>
        <small>{tool ? 'Click the map to place a ' + tool : 'Drag a token or click to move the selection.'}</small>
      </div>
      <div className="enc-layout">
        <MapBoard {...{ assetUrlForPath, zoom, objects, tick, selected, select, place, move, playing }} />
        <fieldset disabled={playing}>
          <select aria-label="Map objects" value={selected} onChange={e => select(e.target.value)}>
            <option value="">Select an object</option>
            {objects.map(o => <option key={o.id} value={o.id}>{o.name} · {seconds(o.positions[0].tick)}</option>)}
          </select>
          {item && <>
            <label>{item.kind} name
              <input value={item.name} onChange={e => updateObject({ name: e.target.value })} />
            </label>
            <label><input type="checkbox" checked={item.showName !== false}
              onChange={e => updateObject({ showName: e.target.checked })} /> Show name</label>
            <label htmlFor="enc-image">Image</label>
            <div className="enc-row">
              <select id="enc-image" value={item.image ?? ''} onChange={event => updateObject({ image: event.target.value || undefined })}>
                <option value="">Default shape</option>
                {item.image && !images.some(asset => asset.path === item.image) &&
                  <option value={item.image}>Missing · {item.image.split('/').pop()}</option>}
                {images.map(asset => <option key={asset.path} value={asset.path}>
                  {asset.path.slice(imageDirectory(item.kind).length + 1)}
                </option>)}
              </select>
              <button className="enc-import" title="Import PNG or SVG" aria-label="Import PNG or SVG"
                onClick={async () => {
                  const image = await onImportImage(item.kind)
                  if (image) updateObject({ image })
                }}>+</button>
            </div>
            <div className="enc-row" key={item.id}>
              <NumberField label="Width" min={12} max={512} value={item.width ?? 32} commit={v => updateObject({ width: Math.round(v) })} />
              <NumberField label="Height" min={12} max={512} value={item.height ?? 32} commit={v => updateObject({ height: Math.round(v) })} />
            </div>
            {position ? <>
              {positionKey && item.positions[0] !== positionKey &&
                <label><input type="checkbox" checked={positionKey.linear} onChange={e => move(position, e.target.checked)} /> Glide</label>}
              <strong>Properties</strong>
              {item.properties.map(p => {
                const key = keyAt(p.keys, tick)
                const value = sample(p.keys, tick)
                const change = changes => update({ properties: item.properties.map(prop => prop === p ? { ...p, ...changes } : prop) })
                const write = (value, linear = key?.linear ?? false) => change({ keys: setKey(p.keys, { tick, value, linear }) })
                return <div key={p.id}>
                  <div className="enc-row">
                    <input aria-label="Property name" placeholder="HP" value={p.name} onChange={e => change({ name: e.target.value })} />
                    <input aria-label={p.name + ' value'} placeholder="Value" value={value ?? ''} onChange={e => write(e.target.value)} />
                    {key && p.keys[0] !== key && (
                      <button className="enc-interpolation" aria-pressed={key.linear}
                        aria-label={`Gradual numeric change for ${p.name || 'property'}`}
                        title={key.linear ? 'Gradual · Switch to instant' : 'Instant · Switch to gradual numeric change'}
                        onClick={() => write(value, !key.linear)}>
                        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                          <path d={key.linear ? 'M2 13 L14 3' : 'M2 13 H10 V3 H14'}
                            fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                        </svg>
                      </button>
                    )}
                    <button title="Remove property at all times" onClick={() => {
                      update({ properties: item.properties.filter(prop => prop !== p) })
                    }}>×</button>
                  </div>
                </div>
              })}
              <button onClick={() => update({ properties: [...item.properties, {
                id: crypto.randomUUID(), name: '', keys: [{ tick, value: '', linear: false }]
              }] })}>+ Property</button>
            </> : <button onClick={() => seek(item.positions[0].tick)}>Appears at {seconds(item.positions[0].tick)}</button>}
            <button onClick={() => {
              if (window.confirm('Remove this object from the entire encounter?')) {
                save({ ...data, objects: objects.filter(o => o !== item) })
                select('')
              }
            }}>Remove object</button>
          </>}
        </fieldset>
      </div>
      <div className="enc-row">
        <button disabled={!end} onClick={() => {
          if (tick >= end) setTick(0)
          setTool('')
          setStopAt(playing ? null : playbackStop(frames, tick >= end ? 0 : tick, end))
        }}>{playing ? 'Pause' : 'Play'}</button>
        <NumberField label="Time (s)" min={0} max={end / 10} step={0.1} value={tick / 10}
          commit={v => seek(Math.round(v * 10))} />
        <button className={marker ? 'enc-frame-action delete' : 'enc-frame-action'}
          disabled={playing || tick === 0 || onlyPosition || (!!item && !position)}
          aria-label={marker ? 'Delete keyframe' : 'Add keyframe'}
          title={onlyPosition ? 'An object needs at least one position' : tick === 0 ? 'The starting keyframe is required' : (marker ? 'Delete' : 'Add') + ' keyframe at ' + seconds(tick)}
          onClick={() => {
            if (!marker) return item ? move(position) : edit({})
            save(removeFrame(data, tick, item))
            seek(markers[markers.indexOf(marker) - 1]?.tick ?? 0)
          }}>
          {marker ? '−' : '+'}
        </button>
      </div>
      <div className="enc-row enc-playback">
        <div className="enc-timeline">
          <div className="enc-markers">
            {markers.map(f => (
              <button key={f.tick} style={{ left: (100 * f.tick / end) + '%' }}
                aria-label={'Keyframe at ' + seconds(f.tick)}
                aria-current={f === frame}
                title={[seconds(f.tick), f.notes].filter(Boolean).join(' · ')}
                onClick={() => seek(f.tick)}>◆</button>
            ))}
          </div>
          <input type="range" aria-label="Playback time" min="0" max={end} value={tick}
            aria-valuetext={seconds(tick)} onChange={e => seek(+e.target.value)} />
          {notes.length > 0 && <div className="enc-markers enc-notes">
            {notes.map(f => (
              <button key={f.tick} style={{ left: (100 * f.tick / end) + '%' }}
                aria-label={(f.pause ? 'Pause at ' : 'Note at ') + seconds(f.tick)}
                aria-current={f === frame}
                title={[seconds(f.tick), f.pause && 'Pause', f.notes].filter(Boolean).join(' · ')}
                onClick={() => seek(f.tick)}>{f.pause ? 'Ⅱ' : '●'}</button>
            ))}
          </div>}
        </div>
        <NumberField label="Duration (s)" hideLabel min={Math.max(1, last) / 10} max={Number.MAX_SAFE_INTEGER / 10}
          step={0.1} value={end / 10} commit={v => {
            const duration = Math.round(v * 10)
            save({ ...data, duration })
            seek(Math.min(tick, duration))
          }} />
      </div>
      <div className="enc-row">
        <label htmlFor="enc-notes">Notes · {seconds(note?.tick ?? tick)}</label>
        <label><input type="checkbox" checked={!!note?.pause} disabled={playing}
          onChange={e => editNote({ pause: e.target.checked })} /> Pause here</label>
      </div>
      <textarea id="enc-notes" rows={3} readOnly={playing} value={note?.notes ?? ''}
        placeholder="What happens here?" onChange={e => editNote({ notes: e.target.value })} />
    </section>
  )
}
