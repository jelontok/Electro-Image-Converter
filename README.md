# Electro Image Converter

A fast, native Windows desktop app for batch image conversion and optimization.

Built with Electron 33, React 18, and Sharp.

## Features

- Drag & drop images or folders (or double-click the drop zone to browse)
- Batch convert to **WebP, AVIF, JPEG, PNG, TIFF, GIF**
- Quality slider (only shown for lossy formats)
- JPEG file extension choice: `.jpg` or `.jpeg`
- Optimize compression and strip EXIF metadata
- Resize with max width / max height constraints (independently toggleable, aspect ratio preserved, never upscales)
- **Preview converted images** — click the eye icon on any done file to open a lightbox (press Esc to close)
- Per-file "Show in Explorer" button and individual remove button
- Toast notification on completion with bytes saved
- Post-conversion summary (success count + total bytes saved) in the bottom bar
- Open output folder directly after conversion
- **Light / dark mode toggle** in the title bar (light is the default)
- Frameless UI with custom window controls

## Supported Input Formats

JPEG, PNG, WebP, AVIF, TIFF, BMP, GIF

## Development

```bash
npm install
npm run dev       # Start with hot reload
```

## Build

```bash
npm run build     # Compile TypeScript + bundle (output: out/)
npm run dist      # Package to portable .exe (output: dist/)
```

Produces a single artifact in `dist/`:
- `ElectroImgConverter.exe` — single-file portable executable, no installation required

## Stack

| Layer | Technology |
|---|---|
| Shell | Electron 33 |
| Bundler | electron-vite + Vite 5 |
| UI | React 18 + TypeScript |
| Image processing | Sharp 0.33 (prebuilt native binaries) |
| Packaging | electron-builder 25 |

## Notes

- Sharp native binaries are unpacked from ASAR (`asarUnpack`) so they run correctly in packaged builds.
- Image preview reads the output file via IPC and renders it as a base64 data URL — no `file://` protocol issues.
- Code signing is handled via `sign.js` (no-op by default — add your certificate there for production releases).
