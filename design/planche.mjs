// Assemble des images sur une planche pour les regarder d'un coup : node planche.mjs sortie.png taille image...
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(path.resolve(import.meta.dirname, '../../ultimate-simulator/package.json')), sharp = require('sharp');
const [out, size, ...files] = process.argv.slice(2), s = Number(size), cols = Math.min(5, files.length), rows = Math.ceil(files.length / cols);
const cells = await Promise.all(files.map(async (f, i) => ({ input: await sharp(f).resize(s, s, { fit: 'contain', background: '#0000' }).png().toBuffer(), left: (i % cols) * (s + 12) + 12, top: Math.floor(i / cols) * (s + 12) + 12 })));
await sharp({ create: { width: cols * (s + 12) + 12, height: rows * (s + 12) + 12, channels: 4, background: '#1a1c20' } }).composite(cells).png().toFile(out);
