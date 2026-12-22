// Renders the Walleft app icons (PNG) from the logo mark with Playwright's Chromium.
// Run: node scripts/make-icons.mjs  (needs Playwright installed: npx playwright or a global install)
import { mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
let playwright
try { playwright = require('playwright') } catch { playwright = createRequire('/usr/local/lib/node_modules/')('playwright') }

const MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0.35 -1.7 24 24" fill="none" width="100%" height="100%">
  <path d="M3.6 7.6 7.4 16.4 11 10.6 14.6 16.4 16.5 12.6" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M16.5 12.6 19 7.6" stroke="#22c55e" stroke-width="3" stroke-linecap="round"/>
  <path d="M15.9 6.9 20.9 4.2 21.1 9.9Z" fill="#22c55e" stroke="#22c55e" stroke-width="0.8" stroke-linejoin="round"/>
</svg>`

// [file, size, rounded corners, mark scale]. Maskable and Apple icons are full-bleed squares (the OS rounds them).
const ICONS = [
  ['walleft-192.png', 192, true, 0.72],
  ['walleft-512.png', 512, true, 0.72],
  ['walleft-maskable-512.png', 512, false, 0.56],
  ['walleft-apple-180.png', 180, false, 0.68],
  ['fav-32.png', 32, true, 0.76],
  ['fav-48.png', 48, true, 0.76],
]

mkdirSync('public/icons', { recursive: true })
const browser = await playwright.chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
const page = await browser.newPage()
for (const [file, size, rounded, scale] of ICONS) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<html><body style="margin:0;background:transparent">
    <div style="width:${size}px;height:${size}px;background:#18181b;border-radius:${rounded ? size * 0.23 : 0}px;display:flex;align-items:center;justify-content:center">
      <div style="width:${size * scale}px;height:${size * scale}px">${MARK}</div>
    </div></body></html>`)
  await page.screenshot({ path: `public/icons/${file}`, omitBackground: true })
}
await browser.close()

// favicon.ico for browsers and tools that ask for it directly (PNG images inside an ICO wrapper).
const pngs = ['fav-32.png', 'fav-48.png'].map((f) => readFileSync(`public/icons/${f}`))
const header = Buffer.alloc(6); header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(pngs.length, 4)
let offset = 6 + 16 * pngs.length
const entries = pngs.map((png, i) => {
  const size = [32, 48][i]
  const e = Buffer.alloc(16)
  e.writeUInt8(size, 0); e.writeUInt8(size, 1); e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6)
  e.writeUInt32LE(png.length, 8); e.writeUInt32LE(offset, 12)
  offset += png.length
  return e
})
writeFileSync('public/favicon.ico', Buffer.concat([header, ...entries, ...pngs]))
for (const f of ['fav-32.png', 'fav-48.png']) unlinkSync(`public/icons/${f}`)
console.log('icons written')
