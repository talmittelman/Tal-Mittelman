// Copies the text reader (Tesseract, WebAssembly) and its English digits model into public/ocr/,
// so reading dimension numbers works with no outside server. Runs before dev and build.
import fs from 'fs'
import path from 'path'
import { createRequire } from 'module'
const require = createRequire(import.meta.url)
const out = path.resolve('public/ocr')
fs.mkdirSync(out, { recursive: true })
const tjs = path.dirname(require.resolve('tesseract.js/package.json'))
const core = path.dirname(require.resolve('tesseract.js-core/package.json'))
const lang = path.dirname(require.resolve('@tesseract.js-data/eng/package.json'))
const copy = (from, name) => {
  const to = path.join(out, name ?? path.basename(from))
  if (!fs.existsSync(to) || fs.statSync(to).size !== fs.statSync(from).size) fs.copyFileSync(from, to)
}
copy(path.join(tjs, 'dist/worker.min.js'))
for (const f of fs.readdirSync(core)) if (/^tesseract-core.*-lstm\.(js|wasm|wasm\.js)$/.test(f)) copy(path.join(core, f))
copy(path.join(lang, '4.0.0_best_int/eng.traineddata.gz'))
