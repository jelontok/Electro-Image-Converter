import { app, shell, BrowserWindow, ipcMain, dialog } from 'electron'
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import sharp from 'sharp'
import * as fs from 'fs'
import * as path from 'path'

const IMAGE_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.webp', '.gif',
  '.tiff', '.tif', '.bmp', '.avif'
])

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 820,
    minHeight: 580,
    show: false,
    autoHideMenuBar: true,
    frame: false,
    backgroundColor: '#0a0f0c',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow.show())

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

// ── Window controls ────────────────────────────────────────────────────────────
ipcMain.on('window-minimize', () => BrowserWindow.getFocusedWindow()?.minimize())
ipcMain.on('window-maximize', () => {
  const win = BrowserWindow.getFocusedWindow()
  win?.isMaximized() ? win.unmaximize() : win?.maximize()
})
ipcMain.on('window-close', () => BrowserWindow.getFocusedWindow()?.close())

// ── Select output directory ────────────────────────────────────────────────────
ipcMain.handle('select-output-dir', async () => {
  const result = await dialog.showOpenDialog({ properties: ['openDirectory'] })
  return result.canceled ? null : result.filePaths[0]
})

// ── Select image files via dialog ──────────────────────────────────────────────
ipcMain.handle('select-image-files', async () => {
  const result = await dialog.showOpenDialog({
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'avif', 'tiff', 'tif', 'bmp', 'gif'] }]
  })
  return result.canceled ? [] : result.filePaths
})

// ── Scan dropped paths for image files ────────────────────────────────────────
ipcMain.handle('get-image-files', async (_, paths: string[]) => {
  const files: Array<{ path: string; size: number }> = []

  function scanDir(dirPath: string) {
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
      const fullPath = path.join(dirPath, entry.name)
      if (entry.isDirectory()) {
        scanDir(fullPath)
      } else if (IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        files.push({ path: fullPath, size: fs.statSync(fullPath).size })
      }
    }
  }

  for (const p of paths) {
    try {
      const stat = fs.statSync(p)
      if (stat.isDirectory()) {
        scanDir(p)
      } else if (IMAGE_EXTENSIONS.has(path.extname(p).toLowerCase())) {
        files.push({ path: p, size: stat.size })
      }
    } catch {
      // skip inaccessible paths
    }
  }

  return files
})

// ── Convert images ─────────────────────────────────────────────────────────────
interface ConvertOptions {
  quality: number
  optimize: boolean
  stripMetadata: boolean
  resize: boolean
  useMaxWidth?: boolean
  useMaxHeight?: boolean
  maxWidth: number
  maxHeight: number
  jpegExtension?: 'jpg' | 'jpeg'
}

interface ConvertArgs {
  files: string[]
  outputDir: string
  format: string
  options: ConvertOptions
}

interface ConvertResult {
  file: string
  output: string
  success: boolean
  error?: string
  savedBytes?: number
}

ipcMain.handle('convert-images', async (event, args: ConvertArgs) => {
  const { files, outputDir, format, options } = args
  const results: ConvertResult[] = []

  fs.mkdirSync(outputDir, { recursive: true })

  for (let i = 0; i < files.length; i++) {
    const file = files[i]
    const basename = path.basename(file, path.extname(file))
    const ext = format === 'jpeg' ? (options.jpegExtension ?? 'jpg') : format
    let outputFile = path.join(outputDir, `${basename}.${ext}`)

    // Avoid overwriting existing files
    let counter = 1
    while (fs.existsSync(outputFile)) {
      outputFile = path.join(outputDir, `${basename}_${counter}.${ext}`)
      counter++
    }

    try {
      const originalSize = fs.statSync(file).size
      let pipeline = sharp(file)

      if (options.resize) {
        const w = options.useMaxWidth !== false ? (options.maxWidth || undefined) : undefined
        const h = options.useMaxHeight !== false ? (options.maxHeight || undefined) : undefined
        if (w || h) {
          pipeline = pipeline.resize({ width: w, height: h, fit: 'inside', withoutEnlargement: true })
        }
      }

      if (options.stripMetadata) {
        pipeline = pipeline.withMetadata({})
      }

      switch (format) {
        case 'jpeg':
          pipeline = pipeline.jpeg({
            quality: options.quality,
            mozjpeg: options.optimize
          })
          break
        case 'png':
          pipeline = pipeline.png({
            compressionLevel: options.optimize ? 9 : 6,
            quality: options.quality
          })
          break
        case 'webp':
          pipeline = pipeline.webp({
            quality: options.quality,
            effort: options.optimize ? 6 : 4
          })
          break
        case 'avif':
          pipeline = pipeline.avif({
            quality: options.quality,
            effort: options.optimize ? 7 : 4
          })
          break
        case 'tiff':
          pipeline = pipeline.tiff({
            quality: options.quality,
            compression: options.optimize ? 'lzw' : 'none'
          })
          break
        case 'gif':
          pipeline = pipeline.gif()
          break
      }

      const info = await pipeline.toFile(outputFile)
      const savedBytes = originalSize - info.size

      results.push({ file, output: outputFile, success: true, savedBytes })
    } catch (err) {
      results.push({
        file,
        output: outputFile,
        success: false,
        error: String(err).replace('Error: ', '')
      })
    }

    event.sender.send('conversion-progress', {
      current: i + 1,
      total: files.length,
      file,
      percent: Math.round(((i + 1) / files.length) * 100)
    })
  }

  return results
})

// ── Show file in Explorer ─────────────────────────────────────────────────────
ipcMain.handle('show-in-explorer', async (_, filePath: string) => {
  shell.showItemInFolder(filePath)
})

// ── Open output folder ────────────────────────────────────────────────────────
ipcMain.handle('open-folder', async (_, folderPath: string) => {
  shell.openPath(folderPath)
})

// ── Read image as base64 data URL for preview ─────────────────────────────────
ipcMain.handle('read-image-preview', async (_, filePath: string) => {
  const data = fs.readFileSync(filePath)
  const ext = path.extname(filePath).toLowerCase().slice(1)
  const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg'
    : ext === 'png'  ? 'image/png'
    : ext === 'webp' ? 'image/webp'
    : ext === 'avif' ? 'image/avif'
    : ext === 'gif'  ? 'image/gif'
    : ext === 'tiff' || ext === 'tif' ? 'image/tiff'
    : ext === 'bmp'  ? 'image/bmp'
    : 'image/jpeg'
  return `data:${mime};base64,${data.toString('base64')}`
})

// ── Open external URL in system browser ───────────────────────────────────────
ipcMain.handle('open-external-url', async (_, url: string) => {
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      await shell.openExternal(url)
    }
  } catch {
    // ignore malformed or non-http(s) URLs
  }
})
