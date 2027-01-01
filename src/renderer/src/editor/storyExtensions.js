import { Extension, Node, nodeInputRule } from '@tiptap/core'
import { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table'
import { copyright, ellipsis, emDash, registeredTrademark, trademark } from '@tiptap/extension-typography'

// Leave quotes and apostrophes exactly as typed.
export const StoryTypography = Extension.create({
  name: 'storyTypography',
  addInputRules() {
    return [emDash(), ellipsis(), copyright(), registeredTrademark(), trademark()]
  }
})

const alignedCell = extension => extension.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      align: {
        default: null,
        parseHTML: element => element.style.textAlign || null,
        renderHTML: attributes => attributes.align ? { style: `text-align: ${attributes.align}` } : {}
      }
    }
  }
})

export const StoryTableExtensions = [Table, TableRow, alignedCell(TableCell), alignedCell(TableHeader)]

export const StorySceneBreak = Node.create({
  name: 'storySceneBreak',
  // Handle *** before StarterKit's horizontal rule input rule.
  priority: 110,
  group: 'block',
  atom: true,
  parseHTML: () => [{ tag: 'div.story-scene-break' }],
  renderHTML: () => ['div', { class: 'story-scene-break', role: 'separator', 'aria-label': 'Scene break' }, '* * *'],
  renderText: () => '***',
  addInputRules() {
    return [nodeInputRule({ find: /^\*{3}\s$/, type: this.type })]
  }
})

export const StoryPageBreak = Node.create({
  name: 'storyPageBreak',
  group: 'block',
  atom: true,
  selectable: true,
  parseHTML: () => [{ tag: 'div[data-story-page-break]' }],
  renderHTML: () => ['div', { 'data-story-page-break': '', class: 'story-page-break' }]
})

export const StoryImage = Node.create({
  name: 'storyImage',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      src: { default: '' },
      markdownSrc: { default: '' },
      alt: { default: '' },
      title: { default: '' },
      width: { default: '' },
      height: { default: '' },
      align: { default: 'center' }
    }
  },
  parseHTML: () => [{ tag: 'figure[data-story-image]' }, { tag: 'img[data-story-image]' }],
  renderHTML: ({ HTMLAttributes }) => [
    'figure',
    {
      'data-story-image': '',
      class: 'story-image',
      'data-align': HTMLAttributes.align || 'center'
    },
    [
      'img',
      {
        src: HTMLAttributes.src || HTMLAttributes.markdownSrc || '',
        alt: HTMLAttributes.alt || '',
        width: HTMLAttributes.width || null,
        height: HTMLAttributes.height || null
      }
    ]
  ]
})
