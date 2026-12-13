// design/tokens.json -> src/design/theme.css (Tailwind @theme) and src/design/tokens.gen.ts (for SVG and 3D).
// Run: npm run tokens
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const T = JSON.parse(readFileSync(new URL('../design/tokens.json', import.meta.url)))
const get = (path) => path.split('.').reduce((o, k) => o[k], T)
const val = (v) => (typeof v === 'string' && v.startsWith('{') ? val(get(v.slice(1, -1)).$value) : v)
const font = (v) => val(v).map((f) => (/\s/.test(f) ? `"${f}"` : f)).join(', ')
const c = T.semantic.color, r = T.semantic.radius, f = T.semantic.font
const lines = [
  '/* Generated from design/tokens.json by scripts/tokens.mjs. Do not edit by hand. */',
  '@theme {',
  `  --font-sans: ${font(f.sans.$value)};`,
  `  --font-display: ${font(f.display.$value)};`,
  ...Object.entries(c).map(([k, t]) => `  --color-${k}: ${val(t.$value)};`),
  ...Object.entries(r).map(([k, t]) => `  --radius-${k}: ${val(t.$value)};`),
  '}',
  '',
]
mkdirSync(new URL('../src/design/', import.meta.url), { recursive: true })
writeFileSync(new URL('../src/design/theme.css', import.meta.url), lines.join('\n'))
const flat = (o, pre = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && '$value' in v ? [[pre + k, val(v.$value)]] : k.startsWith('$') ? [] : flat(v, `${pre}${k}.`)))
const color = Object.fromEntries(Object.entries(c).map(([k, t]) => [k, val(t.$value)]))
const comp = Object.fromEntries(flat(T.component).filter(([, v]) => typeof v === 'string' && v.startsWith('#')))
writeFileSync(
  new URL('../src/design/tokens.gen.ts', import.meta.url),
  `// Generated from design/tokens.json by scripts/tokens.mjs. Do not edit by hand.\nexport const color = ${JSON.stringify(color, null, 2)} as const\nexport const component = ${JSON.stringify(comp, null, 2)} as const\n`,
)
console.log('tokens: wrote src/design/theme.css and src/design/tokens.gen.ts')
