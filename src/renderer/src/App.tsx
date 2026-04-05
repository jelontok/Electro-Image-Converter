import { useState, useCallback, useEffect, useRef } from 'react'

// ── Types ─────────────────────────────────────────────────────────────────────

type ConvertFormat = 'jpeg' | 'png' | 'webp' | 'avif' | 'tiff' | 'gif'
type FileStatus = 'pending' | 'converting' | 'done' | 'error'

interface FileItem {
  path: string
  name: string
  size: number
  status: FileStatus
  error?: string
  output?: string
  savedBytes?: number
}

interface Options {
  quality: number
  optimize: boolean
  stripMetadata: boolean
  resize: boolean
  useMaxWidth: boolean
  useMaxHeight: boolean
  maxWidth: number
  maxHeight: number
  jpegExtension: 'jpg' | 'jpeg'
}

interface ProgressData {
  current: number
  total: number
  file: string
  percent: number
}

interface ConvertResult {
  file: string
  output: string
  success: boolean
  error?: string
  savedBytes?: number
}

declare global {
  interface Window {
    api: {
      windowMinimize: () => void
      windowMaximize: () => void
      windowClose: () => void
      getPathForFile: (file: File) => string
      selectOutputDir: () => Promise<string | null>
      selectImageFiles: () => Promise<string[]>
      getImageFiles: (paths: string[]) => Promise<Array<{ path: string; size: number }>>
      showInExplorer: (filePath: string) => Promise<void>
      openFolder: (folderPath: string) => Promise<void>
      convertImages: (args: unknown) => Promise<ConvertResult[]>
      readImagePreview: (filePath: string) => Promise<string>
      openExternalUrl: (url: string) => Promise<void>
      onProgress: (cb: (data: ProgressData) => void) => () => void
    }
  }
}

// ── Constants ─────────────────────────────────────────────────────────────────

const FORMATS: Array<{ value: ConvertFormat; label: string; lossy: boolean; desc: string }> = [
  { value: 'webp', label: 'WebP', lossy: true, desc: 'Best for web, great compression' },
  { value: 'avif', label: 'AVIF', lossy: true, desc: 'Modern format, smallest size' },
  { value: 'jpeg', label: 'JPEG', lossy: true, desc: 'Universal compatibility' },
  { value: 'png', label: 'PNG', lossy: false, desc: 'Lossless, supports transparency' },
  { value: 'tiff', label: 'TIFF', lossy: true, desc: 'Print & archival quality' },
  { value: 'gif', label: 'GIF', lossy: false, desc: 'Legacy animated format' }
]

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

const DEPS = [
  'sharp', '@electron-toolkit/preload', '@electron-toolkit/utils',
  '@types/react', '@types/react-dom', '@vitejs/plugin-react',
  'electron', 'electron-builder', 'electron-vite',
  'react', 'react-dom', 'typescript', 'vite'
]

// ── Icons ─────────────────────────────────────────────────────────────────────

function IconSun() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="5"/>
      <line x1="12" y1="1" x2="12" y2="3"/>
      <line x1="12" y1="21" x2="12" y2="23"/>
      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
      <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
      <line x1="1" y1="12" x2="3" y2="12"/>
      <line x1="21" y1="12" x2="23" y2="12"/>
      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
      <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
    </svg>
  )
}

function IconMoon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
    </svg>
  )
}

function IconEye() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
      <circle cx="12" cy="12" r="3"/>
    </svg>
  )
}

function IconQuestion() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10"/>
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/>
      <line x1="12" y1="17" x2="12.01" y2="17" strokeWidth="3"/>
    </svg>
  )
}

// ── App ───────────────────────────────────────────────────────────────────────

export default function App() {
  const [files, setFiles] = useState<FileItem[]>([])
  const [outputDir, setOutputDir] = useState('')
  const [format, setFormat] = useState<ConvertFormat>('webp')
  const [options, setOptions] = useState<Options>({
    quality: 82,
    optimize: true,
    stripMetadata: true,
    resize: false,
    useMaxWidth: true,
    useMaxHeight: true,
    maxWidth: 1920,
    maxHeight: 1080,
    jpegExtension: 'jpg'
  })
  const [converting, setConverting] = useState(false)
  const [progress, setProgress] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const [done, setDone] = useState(false)
  const [toast, setToast] = useState<{ success: number; error: number; saved: number } | null>(null)
  const [darkMode, setDarkMode] = useState(false)
  const [previewFile, setPreviewFile] = useState<FileItem | null>(null)
  const [previewSrc, setPreviewSrc] = useState<string | null>(null)
  const [previewError, setPreviewError] = useState(false)
  const [showAbout, setShowAbout] = useState(false)
  const dragCounter = useRef(0)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const selectedFormat = FORMATS.find(f => f.value === format)!

  // Apply theme to <html>
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', darkMode ? 'dark' : 'light')
  }, [darkMode])

  // Listen to progress events
  useEffect(() => {
    const cleanup = window.api.onProgress((data) => {
      setProgress(data.percent)
      setFiles(prev =>
        prev.map(f => f.path === data.file && f.status === 'pending' ? { ...f, status: 'converting' } : f)
      )
    })
    return cleanup
  }, [])

  // Prevent browser from opening dropped files
  useEffect(() => {
    const prevent = (e: DragEvent) => e.preventDefault()
    document.addEventListener('dragover', prevent)
    document.addEventListener('drop', prevent)
    return () => {
      document.removeEventListener('dragover', prevent)
      document.removeEventListener('drop', prevent)
    }
  }, [])

  // Close preview on Escape
  useEffect(() => {
    if (!previewFile) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewFile(null)
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [previewFile])

  // Close about modal on Escape
  useEffect(() => {
    if (!showAbout) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowAbout(false)
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [showAbout])

  const addFiles = useCallback(async (paths: string[]) => {
    const entries = await window.api.getImageFiles(paths)
    const existingPaths = new Set(files.map(f => f.path))
    const newFiles: FileItem[] = entries
      .filter(e => !existingPaths.has(e.path))
      .map(e => ({
        path: e.path,
        name: e.path.split(/[\\/]/).pop() || e.path,
        size: e.size,
        status: 'pending'
      }))
    if (newFiles.length > 0) {
      setFiles(prev => [...prev, ...newFiles])
      setDone(false)
    }
  }, [files])

  const handleDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault()
    dragCounter.current = 0
    setIsDragging(false)
    const paths = Array.from(e.dataTransfer.files).map(f => window.api.getPathForFile(f))
    if (paths.length > 0) await addFiles(paths)
  }, [addFiles])

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    dragCounter.current++
    setIsDragging(true)
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    dragCounter.current--
    if (dragCounter.current === 0) setIsDragging(false)
  }, [])

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
  }, [])

  const handleDropAreaDoubleClick = useCallback(async (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button')) return
    const paths = await window.api.selectImageFiles()
    if (paths.length > 0) await addFiles(paths)
  }, [addFiles])

  const handleSelectOutputDir = async () => {
    const dir = await window.api.selectOutputDir()
    if (dir) setOutputDir(dir)
  }

  const handleConvert = async () => {
    if (!outputDir || files.length === 0 || converting) return
    setConverting(true)
    setProgress(0)
    setDone(false)
    setFiles(prev => prev.map(f => ({ ...f, status: 'pending', error: undefined, output: undefined })))

    const results = await window.api.convertImages({
      files: files.map(f => f.path),
      outputDir,
      format,
      options
    })

    setFiles(prev =>
      prev.map(f => {
        const r = results.find(r => r.file === f.path)
        if (!r) return f
        return { ...f, status: r.success ? 'done' : 'error', error: r.error, output: r.output, savedBytes: r.savedBytes }
      })
    )
    setConverting(false)
    setProgress(100)
    setDone(true)

    const sc = results.filter(r => r.success).length
    const ec = results.filter(r => !r.success).length
    const ts = results.reduce((acc, r) => acc + (r.savedBytes && r.savedBytes > 0 ? r.savedBytes : 0), 0)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    setToast({ success: sc, error: ec, saved: ts })
    toastTimer.current = setTimeout(() => setToast(null), 5000)
  }

  const clearFiles = () => {
    setFiles([])
    setProgress(0)
    setDone(false)
  }

  const removeFile = (filePath: string) => {
    setFiles(prev => prev.filter(f => f.path !== filePath))
  }

  const openPreview = async (file: FileItem) => {
    setPreviewError(false)
    setPreviewSrc(null)
    setPreviewFile(file)
    try {
      const src = await window.api.readImagePreview(file.output!)
      setPreviewSrc(src)
    } catch {
      setPreviewError(true)
    }
  }

  const opt = <K extends keyof Options>(key: K, val: Options[K]) =>
    setOptions(o => ({ ...o, [key]: val }))

  const successCount = files.filter(f => f.status === 'done').length
  const errorCount = files.filter(f => f.status === 'error').length
  const totalSaved = files.reduce((acc, f) => acc + (f.savedBytes && f.savedBytes > 0 ? f.savedBytes : 0), 0)

  return (
    <div className="app">
      {/* ── Title bar ── */}
      <div className="titlebar">
        <div className="titlebar-left">
          <span className="app-logo">⚡</span>
          <span className="app-name">Electro Image Converter</span>
        </div>
        <div className="wc">
          <button className="about-btn wc-btn" onClick={() => setShowAbout(true)} title="About">
            <IconQuestion />
          </button>
          <button className="theme-btn wc-btn" onClick={() => setDarkMode(d => !d)} title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}>
            {darkMode ? <IconSun /> : <IconMoon />}
          </button>
          <button className="wc-btn" onClick={() => window.api.windowMinimize()} title="Minimize">
            <svg width="10" height="1" viewBox="0 0 10 1"><rect width="10" height="1" fill="currentColor"/></svg>
          </button>
          <button className="wc-btn" onClick={() => window.api.windowMaximize()} title="Maximize">
            <svg width="10" height="10" viewBox="0 0 10 10"><rect width="9" height="9" x=".5" y=".5" fill="none" stroke="currentColor"/></svg>
          </button>
          <button className="wc-btn wc-close" onClick={() => window.api.windowClose()} title="Close">
            <svg width="10" height="10" viewBox="0 0 10 10">
              <line x1="0" y1="0" x2="10" y2="10" stroke="currentColor" strokeWidth="1.2"/>
              <line x1="10" y1="0" x2="0" y2="10" stroke="currentColor" strokeWidth="1.2"/>
            </svg>
          </button>
        </div>
      </div>

      {/* ── Main layout ── */}
      <div className="layout">

        {/* ── Drop zone + file list ── */}
        <div
          className={`drop-panel ${isDragging ? 'dragging' : ''}`}
          onDrop={handleDrop}
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onDragOver={handleDragOver}
          onDoubleClick={handleDropAreaDoubleClick}
        >
          {files.length === 0 ? (
            <div className="drop-empty">
              <div className="drop-icon">🖼️</div>
              <p className="drop-title">Drop images or folders here</p>
              <p className="drop-hint">JPEG · PNG · WebP · AVIF · TIFF · BMP · GIF</p>
              <p className="drop-click-hint">or double-click to browse</p>
            </div>
          ) : (
            <div className="file-list">
              <div className="file-list-header">
                <span className="file-count">{files.length} file{files.length !== 1 ? 's' : ''}</span>
                <button className="btn-ghost" onClick={clearFiles}>Clear all</button>
              </div>
              <div className="file-list-body">
                {files.map(file => (
                  <div key={file.path} className={`file-row ${file.status}`}>
                    <div className="file-status-icon">
                      {file.status === 'pending'    && <span className="dot gray">●</span>}
                      {file.status === 'converting' && <span className="dot blue spin">◌</span>}
                      {file.status === 'done'       && <span className="dot green">✓</span>}
                      {file.status === 'error'      && <span className="dot red">✗</span>}
                    </div>
                    <div className="file-meta">
                      <span className="file-name" title={file.path}>{file.name}</span>
                      <span className="file-details">
                        {fmtSize(file.size)}
                        {file.status === 'done' && file.output && (
                          <span className="out-name"> → {file.output.split(/[\\/]/).pop()}</span>
                        )}
                        {file.status === 'done' && file.savedBytes != null && file.savedBytes > 0 && (
                          <span className="saved"> · saved {fmtSize(file.savedBytes)}</span>
                        )}
                        {file.status === 'error' && file.error && (
                          <span className="err-msg"> · {file.error}</span>
                        )}
                      </span>
                    </div>
                    <div className="file-actions">
                      {file.status === 'done' && file.output && (
                        <>
                          <button className="icon-btn" title="Preview" onClick={() => openPreview(file)}>
                            <IconEye />
                          </button>
                          <button className="icon-btn" title="Show in Explorer" onClick={() => window.api.showInExplorer(file.output!)}>
                            📂
                          </button>
                        </>
                      )}
                      {file.status !== 'converting' && (
                        <button className="icon-btn" title="Remove" onClick={() => removeFile(file.path)}>✕</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div className="drop-more">Drop more files here</div>
            </div>
          )}

          {isDragging && (
            <div className="drag-overlay">
              <div className="drag-box">
                <div className="drag-icon">+</div>
                <p>Release to add files</p>
              </div>
            </div>
          )}
        </div>

        {/* ── Settings panel ── */}
        <div className="settings-panel">
          {/* Format */}
          <section className="settings-section">
            <h4 className="section-label">Output Format</h4>
            <div className="format-grid">
              {FORMATS.map(f => (
                <button
                  key={f.value}
                  className={`format-btn ${format === f.value ? 'active' : ''}`}
                  onClick={() => setFormat(f.value)}
                  title={f.desc}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <p className="format-desc">{selectedFormat.desc}</p>
          </section>

          {/* JPEG extension choice */}
          {format === 'jpeg' && (
            <section className="settings-section">
              <h4 className="section-label">File Extension</h4>
              <div className="ext-options">
                {(['jpg', 'jpeg'] as const).map(ext => (
                  <label key={ext} className={`ext-btn ${options.jpegExtension === ext ? 'active' : ''}`}>
                    <input type="radio" name="jpeg-ext" value={ext} checked={options.jpegExtension === ext} onChange={() => opt('jpegExtension', ext)} />
                    .{ext}
                  </label>
                ))}
              </div>
            </section>
          )}

          {/* Quality */}
          {selectedFormat.lossy && (
            <section className="settings-section">
              <h4 className="section-label">
                Quality
                <input
                  type="number" min="1" max="100"
                  value={options.quality}
                  onChange={e => {
                    const v = Math.min(100, Math.max(1, Number(e.target.value)))
                    if (!isNaN(v)) opt('quality', v)
                  }}
                  className="quality-input"
                />
                <span className="badge-pct">%</span>
              </h4>
              <input
                type="range" min="1" max="100"
                value={options.quality}
                onChange={e => opt('quality', Number(e.target.value))}
                className="slider"
              />
              <div className="slider-labels">
                <span>Smaller file</span>
                <span>Better quality</span>
              </div>
            </section>
          )}

          {/* Optimization */}
          <section className="settings-section">
            <h4 className="section-label">Optimization</h4>
            <label className="toggle-label">
              <span>Optimize compression</span>
              <input type="checkbox" checked={options.optimize} onChange={e => opt('optimize', e.target.checked)} />
              <span className="toggle" />
            </label>
            <label className="toggle-label">
              <span>Strip EXIF metadata</span>
              <input type="checkbox" checked={options.stripMetadata} onChange={e => opt('stripMetadata', e.target.checked)} />
              <span className="toggle" />
            </label>
          </section>

          {/* Resize */}
          <section className="settings-section">
            <h4 className="section-label">Resize</h4>
            <label className="toggle-label">
              <span>Limit max dimensions</span>
              <input type="checkbox" checked={options.resize} onChange={e => opt('resize', e.target.checked)} />
              <span className="toggle" />
            </label>
            {options.resize && (
              <div className="resize-fields">
                <div className="field-row">
                  <input type="checkbox" id="use-w" className="dim-check" checked={options.useMaxWidth} onChange={e => opt('useMaxWidth', e.target.checked)} />
                  <label htmlFor="use-w">Max Width</label>
                  <input
                    type="number" min="1" className="num-input"
                    value={options.maxWidth}
                    disabled={!options.useMaxWidth}
                    onChange={e => opt('maxWidth', Number(e.target.value))}
                  />
                  <span className="unit">px</span>
                </div>
                <div className="field-row">
                  <input type="checkbox" id="use-h" className="dim-check" checked={options.useMaxHeight} onChange={e => opt('useMaxHeight', e.target.checked)} />
                  <label htmlFor="use-h">Max Height</label>
                  <input
                    type="number" min="1" className="num-input"
                    value={options.maxHeight}
                    disabled={!options.useMaxHeight}
                    onChange={e => opt('maxHeight', Number(e.target.value))}
                  />
                  <span className="unit">px</span>
                </div>
                <p className="resize-note">Keeps aspect ratio, won't enlarge</p>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* ── Toast notification ── */}
      {toast && (
        <div className={`toast ${toast.error > 0 && toast.success === 0 ? 'toast-error' : 'toast-success'}`}>
          <div className="toast-body">
            {toast.success > 0 && (
              <span className="toast-ok">✓ {toast.success} image{toast.success !== 1 ? 's' : ''} converted{toast.saved > 0 ? ` · ${fmtSize(toast.saved)} saved` : ''}</span>
            )}
            {toast.error > 0 && (
              <span className="toast-fail">✗ {toast.error} failed</span>
            )}
          </div>
          <button className="toast-close" onClick={() => setToast(null)}>✕</button>
        </div>
      )}

      {/* ── Bottom bar ── */}
      <div className="bottom-bar">
        {converting && (
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${progress}%` }} />
          </div>
        )}
        <div className="bottom-content">
          <div className="output-row">
            <span className="output-label">Output</span>
            <span className="output-path" title={outputDir}>{outputDir || 'No folder selected'}</span>
            <button className="btn-secondary" onClick={handleSelectOutputDir}>Browse…</button>
            {outputDir && done && (
              <button className="btn-secondary" onClick={() => window.api.openFolder(outputDir)}>Open folder</button>
            )}
          </div>

          <div className="bottom-right">
            {done && (
              <div className="summary">
                {successCount > 0 && <span className="ok">✓ {successCount} done{totalSaved > 0 ? ` · ${fmtSize(totalSaved)} saved` : ''}</span>}
                {errorCount > 0 && <span className="fail">✗ {errorCount} failed</span>}
              </div>
            )}
            <button
              className="btn-convert"
              onClick={handleConvert}
              disabled={converting || files.length === 0 || !outputDir}
            >
              {converting
                ? `Converting… ${progress}%`
                : `Convert ${files.length > 0 ? files.length + ' ' : ''}Image${files.length !== 1 ? 's' : ''} → ${format.toUpperCase()}`}
            </button>
          </div>
        </div>
      </div>

      {/* ── Preview modal ── */}
      {previewFile && previewFile.output && (
        <div className="preview-overlay" onClick={() => setPreviewFile(null)}>
          <div className="preview-box" onClick={e => e.stopPropagation()}>
            <div className="preview-header">
              <span className="preview-title">{previewFile.output.split(/[\\/]/).pop()}</span>
              <button className="preview-close" onClick={() => setPreviewFile(null)}>✕</button>
            </div>
            <div className="preview-img-wrap">
              {previewError ? (
                <div className="preview-error">Could not load preview for this file.</div>
              ) : previewSrc ? (
                <img
                  className="preview-img"
                  src={previewSrc}
                  alt={previewFile.name}
                  onError={() => setPreviewError(true)}
                />
              ) : (
                <div className="preview-error">Loading…</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── About modal ── */}
      {showAbout && (
        <div className="about-overlay" onClick={() => setShowAbout(false)}>
          <div className="about-box" onClick={e => e.stopPropagation()}>
            <div className="about-header">
              <span className="about-title">About</span>
              <button className="preview-close" onClick={() => setShowAbout(false)}>✕</button>
            </div>
            <div className="about-body">
              <p className="about-desc">
                App developed by{' '}
                <button className="about-link" onClick={() => window.open('https://jelontok.com', '_blank')}>@jelontok</button>
                {' '}in{' '}
                <button className="about-link" onClick={() => window.open('https://www.electronjs.org', '_blank')}>Electron</button>
                {' '}using{' '}
                <button className="about-link" onClick={() => window.open('https://claude.ai/code', '_blank')}>Claude Code</button>
                .
              </p>
            </div>
            <div className="about-deps">
              <span className="deps-label">Dependencies</span>
              <div className="marquee-wrap">
                <div className="marquee-track">
                  {[...DEPS, ...DEPS].map((dep, i) => (
                    <span key={i} className="dep-item">{dep}</span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
