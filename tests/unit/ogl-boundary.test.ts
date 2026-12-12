import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../../src', import.meta.url));
const allowed = join('lib', 'scene', 'gl') + sep;
const importsOgl = /(?:from\s*|import\s*\(\s*|import\s+)['"]ogl(?:\/[^'"]*)?['"]/;

function sources(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|astro|svelte|js|mjs)$/.test(entry) ? [path] : [];
  });
}

describe('frontera de OGL', () => {
  it('solo src/lib/scene/gl importa ogl', () => {
    const offenders = sources(root)
      .filter((path) => importsOgl.test(readFileSync(path, 'utf8')))
      .map((path) => relative(root, path))
      .filter((path) => !path.startsWith(allowed));
    expect(offenders).toEqual([]);
  });

  it('la frontera sí encuentra los imports de gl', () => {
    const inside = sources(join(root, allowed)).filter((path) => importsOgl.test(readFileSync(path, 'utf8')));
    expect(inside.length).toBeGreaterThan(0);
  });
});
