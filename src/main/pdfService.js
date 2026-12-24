import { BrowserWindow, ipcMain } from 'electron'
import { promises as fs } from 'node:fs'
import { assemblePdf } from './pdfAssembly.js'
import { prepareExport } from './exportService.js'

let exportInProgress = false

function waitForExportView(pdfWindow) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => finish(new Error('PDF export view timed out.')), 20000)
    const onReady = (event, error) => {
      if (event.sender.id !== pdfWindow.webContents.id) return
      finish(error ? new Error(error) : null)
    }
    const onClosed = () => finish(new Error('PDF export view closed unexpectedly.'))
    const finish = error => {
      clearTimeout(timeout)
      ipcMain.removeListener('export:pdfReady', onReady)
      pdfWindow.removeListener('closed', onClosed)
      if (error) reject(error)
      else resolve()
    }
    ipcMain.on('export:pdfReady', onReady)
    pdfWindow.once('closed', onClosed)
  })
}

async function loadExportView(pdfWindow, rendererUrl, rendererHtml) {
  if (rendererUrl) {
    const url = new URL(rendererUrl)
    url.searchParams.set('pdf-export', '1')
    await pdfWindow.loadURL(url.toString())
  } else {
    await pdfWindow.loadFile(rendererHtml, { query: { 'pdf-export': '1' } })
  }
}

export async function exportStoryPdf({ parent, preloadPath, rendererUrl, rendererHtml }) {
  if (exportInProgress) throw new Error('A PDF export is already running.')
  exportInProgress = true
  let pdfWindow
  try {
    const selection = await prepareExport(parent, 'PDF')
    if (!selection) return null
    const { data } = selection
    const { options } = data

    pdfWindow = new BrowserWindow({
      parent,
      show: false,
      backgroundColor: '#ffffff',
      webPreferences: {
        backgroundThrottling: false,
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    })
    const ready = waitForExportView(pdfWindow)
    await Promise.all([loadExportView(pdfWindow, rendererUrl, rendererHtml), ready])

    const pdf = await assemblePdf(data, options, async part => {
      const rendered = waitForExportView(pdfWindow)
      pdfWindow.webContents.send('export:part', {
        page: data.page, typography: data.typography, title: options.title, ...part
      })
      await rendered
      return pdfWindow.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true })
    })
    await fs.writeFile(selection.filePath, pdf)
    return selection.filePath
  } finally {
    if (pdfWindow && !pdfWindow.isDestroyed()) pdfWindow.destroy()
    exportInProgress = false
  }
}
