// Écrit une image de l'essai dans les annotations GitHub, en petits morceaux de texte : node apercu.mjs 3-manette
import { execFileSync } from 'node:child_process'; import path from 'node:path';
const name = process.argv[2], file = path.join(import.meta.dirname, 'images', name + '.png');
for (const [width, quality] of [[900, 45], [720, 35], [560, 30]]) {
  const text = execFileSync('convert', [file, '-resize', width + 'x', '-quality', String(quality), 'webp:-'], { maxBuffer: 1 << 24 }).toString('base64'), parts = text.match(/.{1,3600}/g);
  if (parts.length > 9) continue;
  parts.forEach((p, i) => console.log(`::notice title=image ${name} ${i + 1} sur ${parts.length}::${p}`)); break;
}
