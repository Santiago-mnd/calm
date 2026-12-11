import sharp from 'sharp';

interface Region {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

const regions: readonly Region[] = [
  { name: 'Charco claro', x: 900, y: 640, size: 30 },
  { name: 'Charco', x: 640, y: 705, size: 40 },
  { name: 'Reflejo', x: 1230, y: 775, size: 40 },
  { name: 'Piedra en sombra', x: 1235, y: 610, size: 40 },
  { name: 'Pie de la piedra', x: 1200, y: 670, size: 24 },
  { name: 'Luz de la piedra', x: 1300, y: 450, size: 24 },
  { name: 'Papel', x: 420, y: 300, size: 80 },
];

function toLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function oklchFromLinear(lr: number, lg: number, lb: number): { l: number; c: number; h: number } {
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const hue = ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360;
  return { l: lightness, c: Math.hypot(a, bb), h: hue };
}

const files = process.argv.slice(2);
if (files.length === 0) files.push('capturas/desktop-1440x900.png');

for (const file of files) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== 1440 || info.height !== 900) throw new Error(`se esperaba 1440x900 a DPR 1 y llegó ${info.width}x${info.height}`);
  const rows: string[] = [file];
  for (const region of regions) {
    const half = region.size / 2;
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    for (let y = region.y - half; y < region.y + half; y += 1) {
      for (let x = region.x - half; x < region.x + half; x += 1) {
        const at = (y * info.width + x) * 3;
        r += toLinear(data[at] ?? 0);
        g += toLinear(data[at + 1] ?? 0);
        b += toLinear(data[at + 2] ?? 0);
        count += 1;
      }
    }
    const encode = (value: number) => {
      const v = value / count;
      return Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255);
    };
    const color = oklchFromLinear(r / count, g / count, b / count);
    rows.push(`${region.name.padEnd(18)} L ${color.l.toFixed(3)}  C ${color.c.toFixed(4)}  h ${color.h.toFixed(0)}  rgb(${encode(r)}, ${encode(g)}, ${encode(b)})`);
  }
  console.log(rows.join('\n'));
}
