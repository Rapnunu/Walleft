// Generates simple PNG app icons (no dependencies): a green rounded square with a white wallet.
import { writeFileSync, mkdirSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

function crc32(buf) {
  let c, crc = 0xffffffff
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    crc = (crc >>> 8) ^ c
  }
  return (crc ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
function png(size, maskable) {
  const px = Buffer.alloc(size * (size * 4 + 1))
  const r = maskable ? 0 : size * 0.22
  const inRound = (x, y) => {
    const cx = Math.min(Math.max(x, r), size - r), cy = Math.min(Math.max(y, r), size - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r
  }
  const s = maskable ? 0.62 : 0.74 // wallet scale (maskable keeps a safe zone)
  const w0 = size * (1 - s) / 2, w1 = size - w0, h0 = size * 0.5 - size * s * 0.36, h1 = size * 0.5 + size * s * 0.36
  const wr = size * 0.06
  const inBox = (x, y, x0, y0, x1, y1, rr) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false
    const cx = Math.min(Math.max(x, x0 + rr), x1 - rr), cy = Math.min(Math.max(y, y0 + rr), y1 - rr)
    return (x - cx) ** 2 + (y - cy) ** 2 <= rr * rr
  }
  const flap0 = w1 - size * s * 0.34, fy0 = size * 0.5 - size * s * 0.11, fy1 = size * 0.5 + size * s * 0.11
  const dotX = flap0 + size * s * 0.1, dotR = size * s * 0.045
  for (let y = 0; y < size; y++) {
    px[y * (size * 4 + 1)] = 0
    for (let x = 0; x < size; x++) {
      const i = y * (size * 4 + 1) + 1 + x * 4
      let c = [0, 0, 0, 0]
      if (inRound(x + 0.5, y + 0.5)) {
        const t = y / size
        c = [Math.round(5 + t * 8), Math.round(150 - t * 30), Math.round(105 + t * 5), 255] // emerald → teal
        if (inBox(x, y, w0, h0, w1, h1, wr)) c = [255, 255, 255, 255]
        if (inBox(x, y, flap0, fy0, w1, fy1, wr * 0.6)) c = [209, 250, 229, 255]
        if ((x - dotX) ** 2 + (y - size * 0.5) ** 2 <= dotR * dotR) c = [5, 150, 105, 255]
      }
      px.set(c, i)
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(px)), chunk('IEND', Buffer.alloc(0))])
}
mkdirSync('public/icons', { recursive: true })
writeFileSync('public/icons/icon-192.png', png(192, false))
writeFileSync('public/icons/icon-512.png', png(512, false))
writeFileSync('public/icons/maskable-512.png', png(512, true))
writeFileSync('public/icons/apple-touch-icon.png', png(180, true))
console.log('icons written')
