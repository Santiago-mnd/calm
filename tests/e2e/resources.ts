import type { Page } from '@playwright/test';

export type ResourceKind = 'shaders' | 'programs' | 'buffers' | 'vertexArrays' | 'textures';

export interface ResourceTally {
  created: number;
  deleted: number;
  live: number;
}

export type Resources = Record<ResourceKind, ResourceTally>;

export async function installResources(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const pairs: Record<string, [string, string]> = {
      shaders: ['createShader', 'deleteShader'],
      programs: ['createProgram', 'deleteProgram'],
      buffers: ['createBuffer', 'deleteBuffer'],
      vertexArrays: ['createVertexArray', 'deleteVertexArray'],
      textures: ['createTexture', 'deleteTexture'],
    };
    const tally: Record<string, { created: number; deleted: number }> = {};
    Object.assign(window, { __resources: tally });
    const proto = WebGL2RenderingContext.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
    for (const [kind, [create, remove]] of Object.entries(pairs)) {
      tally[kind] = { created: 0, deleted: 0 };
      const makeOriginal = proto[create as string] as (...args: unknown[]) => unknown;
      const removeOriginal = proto[remove as string] as (...args: unknown[]) => unknown;
      Object.defineProperty(proto, create as string, {
        value(this: WebGL2RenderingContext, ...args: unknown[]) {
          const entry = tally[kind];
          if (entry) entry.created += 1;
          return makeOriginal.apply(this, args);
        },
      });
      Object.defineProperty(proto, remove as string, {
        value(this: WebGL2RenderingContext, ...args: unknown[]) {
          const entry = tally[kind];
          if (entry && args[0] !== null && args[0] !== undefined) entry.deleted += 1;
          return removeOriginal.apply(this, args);
        },
      });
    }
  });
}

export function resources(page: Page): Promise<Resources> {
  return page.evaluate(() => {
    const tally = (window as unknown as { __resources: Record<string, { created: number; deleted: number }> }).__resources;
    return Object.fromEntries(
      Object.entries(tally).map(([kind, entry]) => [kind, { ...entry, live: entry.created - entry.deleted }]),
    ) as unknown as Resources;
  });
}

export function liveResources(snapshot: Resources): Record<ResourceKind, number> {
  return {
    shaders: snapshot.shaders.live,
    programs: snapshot.programs.live,
    buffers: snapshot.buffers.live,
    vertexArrays: snapshot.vertexArrays.live,
    textures: snapshot.textures.live,
  };
}
