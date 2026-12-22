// Renders the Walleft app icons (PNG) from the logo mark with Playwright's Chromium.
// Run: node scripts/make-icons.mjs  (needs Playwright installed: npx playwright or a global install)
import { mkdirSync } from 'node:fs'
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
  ['icon-192.png', 192, true, 0.72],
  ['icon-512.png', 512, true, 0.72],
  ['maskable-512.png', 512, false, 0.56],
  ['apple-touch-icon.png', 180, false, 0.68],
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
console.log('icons written')
