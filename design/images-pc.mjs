// Images de la fenêtre Windows : manettes en PNG (WPF ne lit pas le WebP partout) et icône du programme.
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'), sharp = createRequire(path.resolve(root, '../ultimate-simulator/package.json'))('sharp'), out = path.join(root, 'windows/res');
for (const n of ['xbox', 'ps']) { const i = await sharp(path.join(root, `design/rendus/manette-${n}.png`)).trim({ threshold: 2 }).toBuffer(); const m = await sharp(i).resize(900).png({ palette: true, quality: 92, effort: 9 }).toFile(path.join(out, `manette-${n}.png`)); console.log(n, m.width, m.height, Math.round(m.size / 1024) + ' Ko'); }
// ICO : plusieurs tailles PNG dans un seul fichier
const svg = fs.readFileSync(path.join(root, 'design/icone.svg')), sizes = [16, 20, 24, 32, 48, 64, 256], png = await Promise.all(sizes.map((s) => sharp(svg, { density: 400 }).resize(s, s).png().toBuffer()));
const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4); let at = head.length;
sizes.forEach((s, i) => { const o = 6 + i * 16; head[o] = s % 256; head[o + 1] = s % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(png[i].length, o + 8); head.writeUInt32LE(at, o + 12); at += png[i].length; });
fs.writeFileSync(path.join(out, 'icone.ico'), Buffer.concat([head, ...png]));
