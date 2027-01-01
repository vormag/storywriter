import { useMemo, useState } from 'react'
import { chapterPath, storyItems } from '../../../shared/story'
import { FiBookOpen, FiClock, FiCompass, FiFolder, FiImage, FiMap, FiUsers, FiMoreVertical, FiPlus, FiRefreshCw } from 'react-icons/fi'
import { TreeItem } from '@mui/x-tree-view/TreeItem'
import { isStructureDocument } from '../../../shared/structurePlanner'
import { RichTreeView } from '@mui/x-tree-view/RichTreeView'
import {
  Box,
  Divider,
  IconButton,
  Menu,
  MenuItem,
  Tooltip
} from '@mui/material'

const sectionIcons = {
  'section:story': FiBookOpen,
  'TIMELINE.md': FiClock,
  'section:encounters': FiMap,
  'section:lore': FiCompass,
  'section:assets': FiImage,
  'section:agents': FiUsers
}

function ProjectItem({ dropTarget, ...props }) {
  const { itemId, label } = props
  const chapter = chapterPath.test(itemId)
  const Icon = sectionIcons[itemId] || (itemId.startsWith('story/') && !chapter ? FiFolder : null)
  const content = Icon ? (
    <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: 0.9, fontWeight: sectionIcons[itemId] ? 600 : 400 }}>
      <Icon aria-hidden size={15} style={{ flexShrink: 0 }} />{label}
    </Box>
  ) : label
  return <TreeItem {...props} data-project-item={itemId} slotProps={{
    label: { children: content },
    content: chapter ? {
      draggable: true,
      onDragStart: event => {
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('application/x-storywriter-chapter', itemId)
      }
    } : { sx: dropTarget && (itemId === 'section:story' ? 'story' : itemId) === dropTarget ? { bgcolor: 'action.selected' } : {} }
  }} />
}

function chapterFolder(item) {
  if (item?.kind === 'story-folder') return item.path
  if (item?.kind === 'chapter') return item.path.slice(0, item.path.lastIndexOf('/'))
  return 'story'
}

function dropFolder(event) {
  if (!event.dataTransfer.types.includes('application/x-storywriter-chapter')) return null
  const id = event.target.closest('[data-project-item]')?.dataset.projectItem
  if (id === 'section:story') return 'story'
  return id?.startsWith('story/') && !chapterPath.test(id) ? id : null
}

const treeSlots = { item: ProjectItem }

function canEdit(item) {
  return item && !['section', 'timeline'].includes(item.kind) &&
    !['assets/participants', 'assets/obstacles'].includes(item.path)
}

function buildItems(project) {
  if (!project) return []
  return [
    {
      id: 'section:story',
      label: 'Story',
      kind: 'section',
      children: storyItems(project.tree.story, project.tree.storyFolders)
    },
    project.tree.timeline,
    {
      id: 'section:encounters',
      label: 'Encounters',
      kind: 'section',
      children: project.tree.encounters || []
    },
    {
      id: 'section:lore',
      label: 'Lore',
      kind: 'section',
      children: project.tree.lore
    },
    {
      id: 'section:assets',
      label: 'Assets',
      kind: 'section',
      children: project.tree.assets || []
    },
    {
      id: 'section:agents',
      label: 'Agents',
      kind: 'section',
      children: project.tree.agents
    }
  ]
}

const iconSize = 16

function findItem(items, id) {
  for (const item of items) {
    if (item.id === id) return item
    const child = findItem(item.children || [], id)
    if (child) return child
  }
  return null
}

export default function ProjectTree({
  project,
  activePath,
  onOpen,
  onCreateChapter,
  onMoveChapter,
  onCreateLore,
  onCreateStructure,
  onCreateCategory,
  onCreateEncounter,
  onCreateAgent,
  onImportAssets,
  onRename,
  onDelete,
  onRefresh
}) {
  const folders = project.tree.storyFolders ?? []
  const items = useMemo(() => buildItems(project), [project])
  const [selectedId, setSelectedId] = useState(activePath)
  const [previousActivePath, setPreviousActivePath] = useState(activePath)
  const [addAnchor, setAddAnchor] = useState(null)
  const [context, setContext] = useState(null)
  const [moving, setMoving] = useState(null)
  const [dragOver, setDragOver] = useState(null)
  const [expanded, setExpanded] = useState(() => [...Object.keys(sectionIcons).filter(id => id.startsWith('section:')), ...folders])
  const [moreAnchor, setMoreAnchor] = useState(null)

  if (activePath !== previousActivePath) {
    setPreviousActivePath(activePath)
    setSelectedId(activePath)
    const parents = folders.filter(folder => activePath?.startsWith(folder + '/'))
    if (parents.length) setExpanded([...new Set([...expanded, 'section:story', ...parents])])
  }
  const selected = findItem(items, selectedId)
  const editable = canEdit(selected)
  const target = context ? findItem(items, context.id) : selected
  const actions = []
  if (context && target) {
    const section = target.path?.split('/')[0] || target.id.slice('section:'.length)
    const folder = target.kind === 'section' ? section
      : target.children ? target.path : target.path.slice(0, target.path.lastIndexOf('/'))
    if (section === 'story') actions.push(['New chapter', () => onCreateChapter(folder)])
    if (section === 'agents') actions.push(['New agent', onCreateAgent])
    if (section === 'encounters') actions.push(['New encounter', onCreateEncounter])
    if (section === 'assets') actions.push(['New asset…', () => onImportAssets(folder)])
    if (section === 'lore') {
      const lore = ['New lore page', () => onCreateLore(folder)]
      const structure = ['New structure page', () => onCreateStructure(folder)]
      if (isStructureDocument(target.path)) actions.push(structure)
      else if (target.kind === 'lore') actions.push(lore)
      else actions.push(lore, structure)
    }
    if (['story', 'lore', 'assets'].includes(section)) {
      actions.push(['New folder', () => onCreateCategory(folder)])
    }
  }

  if (target?.kind === 'chapter' && folders.length) {
    actions.push(['Move to folder…', () => setMoving({ item: target, position: context?.position, anchor: moreAnchor })])
  }

  const closeMenu = () => {
    setContext(null)
    setMoreAnchor(null)
  }

  const showMenu = event => {
    const id = event.target.closest('[data-project-item]')?.dataset.projectItem
    if (!id || id === 'TIMELINE.md') return
    event.preventDefault()
    setContext({ id, position: { left: event.clientX, top: event.clientY } })
  }

  const select = (_event, id) => {
    setSelectedId(id)
    const item = findItem(items, id)
    if (/\.(md|json|jpe?g|png|gif|webp|avif|svg)$/i.test(item?.path || '')) onOpen(item.path)
  }

  return (
    <Box sx={{ height: '100%', minWidth: 0, display: 'flex', flexDirection: 'column', bgcolor: 'background.paper' }}>
      <Box className="panel-toolbar">
        <Tooltip title="New">
          <IconButton size="small" onClick={event => setAddAnchor(event.currentTarget)}><FiPlus size={iconSize} /></IconButton>
        </Tooltip>
        <Tooltip title="Refresh">
          <IconButton size="small" onClick={onRefresh}><FiRefreshCw size={iconSize} /></IconButton>
        </Tooltip>
        <Box sx={{ flex: 1 }} />
        <Tooltip title="Rename or delete">
          <span>
            <IconButton size="small" disabled={!editable} onClick={event => setMoreAnchor(event.currentTarget)}>
              <FiMoreVertical size={iconSize} />
            </IconButton>
          </span>
        </Tooltip>
      </Box>
      <Divider />
      <Box sx={{ flex: 1, overflow: 'auto', py: 0.5 }}
        onDragOver={event => {
          const folder = dropFolder(event)
          if (folder) event.preventDefault()
          setDragOver(folder)
        }}
        onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDragOver(null) }}
        onDragEnd={() => setDragOver(null)}
        onDrop={event => {
          setDragOver(null)
          const folder = dropFolder(event)
          if (!folder) return
          event.preventDefault()
          const source = findItem(items, event.dataTransfer.getData('application/x-storywriter-chapter'))
          if (source?.kind === 'chapter' && chapterFolder(source) !== folder) onMoveChapter(source.path, folder)
        }}>
        <RichTreeView
          slots={treeSlots}
          onContextMenu={showMenu}
          items={items}
          selectedItems={selectedId || null}
          onSelectedItemsChange={select}
          expandedItems={expanded}
          onExpandedItemsChange={(_, ids) => setExpanded(ids)}
          slotProps={{ item: { dropTarget: dragOver } }}
          sx={{ minWidth: 0, '& .MuiTreeItem-label': { fontSize: 13 } }}
        />
      </Box>
      <Menu open={Boolean(moving)} onClose={() => setMoving(null)}
        anchorReference={moving?.position ? 'anchorPosition' : 'anchorEl'}
        anchorPosition={moving?.position} anchorEl={moving?.anchor}>
        {moving && ['story', ...folders].map(folder => (
          <MenuItem key={folder} disabled={chapterFolder(moving.item) === folder}
            onClick={() => { setMoving(null); onMoveChapter(moving.item.path, folder) }}>
            {folder === 'story' ? 'Story' : folder.slice(6).replaceAll('_', ' ').replaceAll('/', ' / ')}
          </MenuItem>
        ))}
      </Menu>
      <Menu anchorEl={addAnchor} open={Boolean(addAnchor)} onClose={() => setAddAnchor(null)}>
        <MenuItem onClick={() => { setAddAnchor(null); onCreateChapter(chapterFolder(selected)) }}>Chapter</MenuItem>
        <MenuItem onClick={() => { setAddAnchor(null); onCreateCategory(chapterFolder(selected)) }}>Story folder</MenuItem>
        <MenuItem onClick={() => { setAddAnchor(null); onCreateLore(selected?.kind === 'folder' ? selected.path : null) }}>Lore page</MenuItem>
        <MenuItem onClick={() => { setAddAnchor(null); onCreateStructure(selected?.kind === 'folder' ? selected.path : 'lore') }}>Structure page</MenuItem>
        <MenuItem onClick={() => { setAddAnchor(null); onCreateCategory() }}>Lore category</MenuItem>
        <MenuItem onClick={() => { setAddAnchor(null); onCreateEncounter() }}>Encounter</MenuItem>
        <MenuItem onClick={() => { setAddAnchor(null); onCreateAgent() }}>Agent</MenuItem>
      </Menu>
      <Menu
        anchorReference={context ? 'anchorPosition' : 'anchorEl'}
        anchorPosition={context?.position}
        anchorEl={moreAnchor}
        open={Boolean(target && (context || moreAnchor))}
        onClose={closeMenu}
      >
        {actions.map(([label, run]) => (
          <MenuItem key={label} onClick={() => { closeMenu(); run() }}>{label}</MenuItem>
        ))}
        {actions.length > 0 && canEdit(target) && <Divider />}
        {canEdit(target) && <MenuItem onClick={() => { closeMenu(); onRename(target) }}>Rename</MenuItem>}
        {canEdit(target) && <MenuItem sx={{ color: 'error.main' }} onClick={() => { closeMenu(); onDelete(target) }}>Delete</MenuItem>}
      </Menu>
    </Box>
  )
}
