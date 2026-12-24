import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

export const proofKey = new PluginKey('proofreading')

export const ProofreadingPlugin = Extension.create({
  name: 'proofreading',
  addProseMirrorPlugins() {
    return [new Plugin({
      key: proofKey,
      state: {
        init: () => DecorationSet.empty,
        apply(transaction, decorations) {
          const issues = transaction.getMeta(proofKey)
          if (issues) {
            return DecorationSet.create(transaction.doc, issues.map(issue =>
              Decoration.inline(issue.from, issue.to, {
                class: issue.spelling ? 'proof-spelling' : 'proof-grammar',
                'data-proof': issue.id
              }, issue)
            ))
          }
          return decorations.map(transaction.mapping, transaction.doc)
        }
      },
      props: { decorations: state => proofKey.getState(state) }
    })]
  }
})
