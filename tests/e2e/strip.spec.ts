import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { canvasShown, drops, openFrozen, runFrames, watchDrops } from './support';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });

const stageHeight = 700;

async function withStrip(page: Page): Promise<void> {
  await page.addStyleTag({ content: `[data-stage]{height:${stageHeight}px !important}` });
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await runFrames(page, 4, 16);
  await page.waitForTimeout(300);
}

async function changeCentroid(before: Buffer, after: Buffer): Promise<{ y: number; changed: number }> {
  const a = await sharp(before).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const b = await sharp(after).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = a.info;
  let sum = 0;
  let changed = 0;
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      const offset = (row * width + column) * channels;
      if (a.data[offset] !== b.data[offset] || a.data[offset + 1] !== b.data[offset + 1] || a.data[offset + 2] !== b.data[offset + 2]) {
        sum += row;
        changed += 1;
      }
    }
  }
  return { y: changed > 0 ? sum / changed : 0, changed };
}

for (const { row, pixels } of [
  { row: 720, pixels: true },
  { row: 735, pixels: true },
  { row: 770, pixels: false },
]) {
  test(`un toque en la franja entre el stage y el lienzo, a ${row} px, cae en su fila y no en y = 1`, async ({ page }) => {
    test.setTimeout(300_000);
    await openFrozen(page);
    await canvasShown(page);
    await withStrip(page);
    const geometry = await page.evaluate(() => ({
      stage: document.querySelector('[data-stage]')!.getBoundingClientRect().height,
      canvas: document.querySelector('[data-stage] canvas')!.getBoundingClientRect().height,
    }));
    expect(geometry).toEqual({ stage: stageHeight, canvas: 844 });
    await watchDrops(page);

    const reference = await page.screenshot({ type: 'png' });
    await page.touchscreen.tap(195, row);
    await runFrames(page, 4, 16);
    await page.waitForTimeout(300);
    const moved = await changeCentroid(reference, await page.screenshot({ type: 'png' }));

    const seen = await drops(page);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.y).toBeCloseTo(row / stageHeight, 3);
    expect(seen[0]?.y).toBeGreaterThan(1);
    expect(seen[0]?.y).toBeLessThan(844 / stageHeight);
    if (!pixels) return;
    expect(moved.changed).toBeGreaterThan(100);
    expect(Math.abs(moved.y - row)).toBeLessThan(8);
  });
}

test('dentro del stage la fila es la de siempre', async ({ page }) => {
  await openFrozen(page);
  await canvasShown(page);
  await withStrip(page);
  await watchDrops(page);
  await page.touchscreen.tap(195, 350);
  const seen = await drops(page);
  expect(seen).toHaveLength(1);
  expect(seen[0]?.y).toBeCloseTo(0.5, 3);
  expect(seen[0]?.x).toBeCloseTo(195 / 390, 3);
});
