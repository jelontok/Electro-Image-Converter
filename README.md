# Electro Image Converter

A fast, native Windows desktop app for batch image conversion and optimization.

Built with Electron 33, React 18, and Sharp. Created with [Claude Code](https://claude.com/product/claude-code).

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

## License

This project is released under the **MIT License**.

### Third-party licenses

Runtime dependencies shipped in the packaged executable:

| Package | License |
|---|---|
| Electron | MIT |
| React & React DOM | MIT |
| @electron-toolkit/preload, @electron-toolkit/utils | MIT |
| sharp | Apache-2.0 |

Sharp ships prebuilt native binaries (`@img/sharp-win32-x64`) that bundle the following C libraries:

| Library | Version | License |
|---|---|---|
| libvips | 8.15.3 | LGPL-2.1+ |
| cairo | 1.18.0 | LGPL-2.1 |
| glib | 2.81.1 | LGPL-2.1 |
| pango | 1.54.0 | LGPL-2.1 |
| fribidi | 1.0.15 | LGPL-2.1 |
| libexif | 0.6.24 | LGPL-2.1 |
| librsvg | 2.58.93 | LGPL-2.1 |
| proxy-libintl | 0.4 | LGPL-2.1 |
| libheif | 1.18.2 | LGPL-3.0 |
| libwebp | 1.4.0 | BSD-3-Clause |
| libaom | 3.9.1 | BSD-2-Clause |
| libarchive | 3.7.4 | BSD-2-Clause |
| libspng | 0.7.4 | BSD-2-Clause |
| libimagequant | 2.4.1 | BSD-2-Clause |
| mozjpeg | 4.1.5 | BSD / IJG / zlib |
| libpng | 1.6.43 | libpng License |
| libtiff | 4.6.0 | libtiff License |
| highway | 1.2.0 | Apache-2.0 |
| lcms2 | 2.16 | MIT |
| harfbuzz | 9.0.0 | MIT |
| pixman | 0.43.4 | MIT |
| expat | 2.6.2 | MIT |
| libxml2 | 2.13.3 | MIT |
| cgif | 0.4.1 | MIT |
| freetype | 2.13.2 | FTL / GPL-2.0 |
| libffi | 3.4.6 | MIT |
| fontconfig | 2.15.0 | fontconfig License (MIT-like) |
| zlib-ng | 2.2.1 | zlib License |

**LGPL compliance note:** All LGPL-licensed libraries are distributed as separate `.dll` files (unpacked from ASAR via `asarUnpack`), satisfying the LGPL requirement that end users can replace the library components.
