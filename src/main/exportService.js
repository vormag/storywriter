import { dialog } from 'electron'
import path from 'node:path'
import { getStoryExportData } from './projectService.js'

function safeFilename(value) {
  return [...String(value || 'story')]
    .map(character => character.charCodeAt(0) < 32 ? '_' : character)
    .join('')
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/[. ]+$/g, '') || 'story'
}

export async function prepareExport(parent, format) {
  const data = await getStoryExportData()
  if (!data.chapters.length) throw new Error('The project has no story chapters to export.')
  if (data.options.images.some(item => !data.chapters.some(chapter => chapter.path === item.chapter))) {
    throw new Error('An illustration refers to a missing chapter. Choose another chapter.')
  }
  const extension = format.toLowerCase()
  const selection = await dialog.showSaveDialog(parent, {
    title: `Export story as ${format}`,
    defaultPath: path.join(data.root, `${safeFilename(data.options.title)}.${extension}`),
    filters: [{ name: `${format} document`, extensions: [extension] }]
  })
  return selection.canceled || !selection.filePath ? null : { data, filePath: selection.filePath }
}
