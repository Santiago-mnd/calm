import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';

const [out = 'capturas/grises.png', ...entries] = process.argv.slice(2);
if (entries.length === 0) throw new Error('uso: node scripts/crop-compare.ts <salida.png> "<etiqueta>=<archivo>"...');

const crop = { left: 740, top: 500, width: 700, height: 400 };
const scale = 2;
const bar = 44;

function label(text: string, width: number, height: number): Buffer {
  const size = Math.round(height * 0.6);
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#272f34"/><text x="${width / 2}" y="${height * 0.72}" font-family="sans-serif" font-size="${size}" fill="#f0f1e5" text-anchor="middle">${text}</text></svg>`,
  );
}

const cellWidth = crop.width * scale;
const cellHeight = crop.height * scale;
const layers: OverlayOptions[] = [];
for (const [index, entry] of entries.entries()) {
  const separator = entry.indexOf('=');
  const text = entry.slice(0, separator);
  const file = entry.slice(separator + 1);
  const image = await sharp(file).extract(crop).resize(cellWidth, cellHeight, { kernel: 'lanczos3' }).png().toBuffer();
  layers.push({ input: label(text, cellWidth, bar), left: index * cellWidth, top: 0 });
  layers.push({ input: image, left: index * cellWidth, top: bar });
}
await mkdir(dirname(out), { recursive: true });
await sharp({ create: { width: cellWidth * entries.length, height: cellHeight + bar, channels: 3, background: '#272f34' } })
  .composite(layers)
  .png()
  .toFile(out);
console.log(out);
