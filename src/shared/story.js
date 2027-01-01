export const chapterPath = /^story\/(?:[^./][^/]*\/)*chapter_(\d+)\.md$/i

export function storyItems(chapters, folders = []) {
  const root = []
  const children = new Map([['story', root]])
  for (const folder of folders) {
    const split = folder.lastIndexOf('/')
    const item = {
      id: folder, path: folder, kind: 'story-folder',
      label: folder.slice(split + 1).replaceAll('_', ' '), children: []
    }
    children.get(folder.slice(0, split)).push(item)
    children.set(folder, item.children)
  }
  for (const chapter of chapters) {
    children.get(chapter.path.slice(0, chapter.path.lastIndexOf('/'))).push(chapter)
  }
  return root
}
