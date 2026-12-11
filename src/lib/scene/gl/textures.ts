import type { OGLRenderingContext, Texture } from 'ogl';

export class TextureRegistry {
  readonly #gl: OGLRenderingContext;
  readonly #live = new Set<Texture>();

  constructor(gl: OGLRenderingContext) {
    this.#gl = gl;
  }

  track(texture: Texture): Texture {
    this.#live.add(texture);
    return texture;
  }

  release(texture: Texture): void {
    if (!this.#live.delete(texture)) return;
    this.#gl.deleteTexture(texture.texture);
  }

  releaseAll(): void {
    for (const texture of this.#live) this.#gl.deleteTexture(texture.texture);
    this.#live.clear();
  }

  get size(): number {
    return this.#live.size;
  }
}
