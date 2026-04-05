import { contextBridge, ipcRenderer, webUtils } from 'electron'

export type FileEntry = { path: string; size: number }
export type ProgressData = { current: number; total: number; file: string; percent: number }
export type ConvertResult = { file: string; output: string; success: boolean; error?: string; savedBytes?: number }

contextBridge.exposeInMainWorld('api', {
  // Window controls
  windowMinimize: () => ipcRenderer.send('window-minimize'),
  windowMaximize: () => ipcRenderer.send('window-maximize'),
  windowClose: () => ipcRenderer.send('window-close'),

  // File path from drag-and-drop (Electron 32+ requires webUtils instead of file.path)
  getPathForFile: (file: File): string => webUtils.getPathForFile(file),

  // File system
  selectOutputDir: (): Promise<string | null> => ipcRenderer.invoke('select-output-dir'),
  selectImageFiles: (): Promise<string[]> => ipcRenderer.invoke('select-image-files'),
  getImageFiles: (paths: string[]): Promise<FileEntry[]> => ipcRenderer.invoke('get-image-files', paths),
  showInExplorer: (filePath: string): Promise<void> => ipcRenderer.invoke('show-in-explorer', filePath),
  openFolder: (folderPath: string): Promise<void> => ipcRenderer.invoke('open-folder', folderPath),

  // Conversion
  convertImages: (args: unknown): Promise<ConvertResult[]> => ipcRenderer.invoke('convert-images', args),
  readImagePreview: (filePath: string): Promise<string> => ipcRenderer.invoke('read-image-preview', filePath),
  openExternalUrl: (url: string): Promise<void> => ipcRenderer.invoke('open-external-url', url),

  // Progress events
  onProgress: (cb: (data: ProgressData) => void): (() => void) => {
    const handler = (_: Electron.IpcRendererEvent, data: ProgressData) => cb(data)
    ipcRenderer.on('conversion-progress', handler)
    return () => ipcRenderer.removeListener('conversion-progress', handler)
  }
})
