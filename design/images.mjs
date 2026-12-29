// Prépare les images de l'application à partir des rendus Blender et du logo.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'), sharp = createRequire(path.resolve(root, '../ultimate-simulator/package.json'))('sharp'), src = path.join(root, 'design/rendus'), out = path.join(root, 'mobile/app/img');
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(src).filter((f) => f.endsWith('.png'))) { let i = sharp(path.join(src, f)); if (f.startsWith('manette-')) i = sharp(await i.trim({ threshold: 2 }).toBuffer()).resize(960); await i.webp({ quality: 88, alphaQuality: 92, effort: 6 }).toFile(path.join(out, f.replace('.png', '.webp'))); }
const logo = (r, k) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2e35"/><stop offset="1" stop-color="#101215"/></linearGradient></defs><rect width="512" height="512" rx="${r}" fill="url(#f)"/><g transform="translate(256 256) scale(${k}) translate(-11.700 -12)"><path d="M18.300 6.200A8.600 8.600 0 1 0 20.600 12H15.500" fill="none" stroke="#f2f4f7" stroke-width="3.200" stroke-linejoin="round"/><path d="M9.300 7.900v8.200a.6.6 0 0 0 .9.500l7-4.100a.6.6 0 0 0 0-1l-7-4.100a.6.6 0 0 0-.9.500z" fill="#ffb020"/></g></svg>`;
fs.writeFileSync(path.join(out, 'icone.svg'), logo(112, 16));
for (const n of [180, 192, 512]) await sharp(Buffer.from(logo(0, 14.500)), { density: 300 }).resize(n, n).png().toFile(path.join(out, `icone-${n}.png`));
fs.writeFileSync(path.join(root, 'design/icone.svg'), logo(112, 16));
console.log(fs.readdirSync(out).map((f) => `${f} ${Math.round(fs.statSync(path.join(out, f)).size / 1024)} Ko`).join('\n'));
