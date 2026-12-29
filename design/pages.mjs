// Planche d'écrans : node pages.mjs sortie.png colonnes largeur image...
import { createRequire } from 'node:module'; import path from 'node:path';
const sharp = createRequire(path.resolve(import.meta.dirname, '../../ultimate-simulator/package.json'))('sharp');
const [out, cols, width, ...files] = process.argv.slice(2), c = Number(cols), w = Number(width); const imgs = await Promise.all(files.map(async (f) => { const b = await sharp(f).resize({ width: w }).png().toBuffer(); return { b, h: (await sharp(b).metadata()).height }; }));
let y = 8; const cells = []; for (let i = 0; i < imgs.length; i += c) { const row = imgs.slice(i, i + c); row.forEach((x, k) => cells.push({ input: x.b, left: 8 + k * (w + 8), top: y })); y += Math.max(...row.map((x) => x.h)) + 8; }
await sharp({ create: { width: c * (w + 8) + 8, height: y, channels: 3, background: '#555' } }).composite(cells).png().toFile(out);
