import { Mesh, Program, Renderer, Triangle } from 'ogl';
import { noDrops, type DropUniforms } from '../../paint/drops';
import type { ActIIScene } from '../../paint/types';
import { paintFragmentSource, paintVertexSource } from '../shaders/source';
import { packScene, type UniformValue } from '../uniforms';
import { TextureRegistry } from './textures';

export interface PainterStats {
  readonly frames: number;
  readonly drawCallsPerFrame: number;
  readonly fullscreenPasses: number;
  readonly renderTargets: number;
  readonly liveTextures: number;
  readonly drawingBuffer: readonly [number, number];
}

export interface Painter {
  paint(scene: ActIIScene, drops?: DropUniforms): void;
  resize(width: number, height: number, dpr: number): void;
  stats(): PainterStats;
  destroy(): void;
}

type UniformSlots = Record<string, { value: UniformValue }>;

const contextAttributes = {
  alpha: false,
  depth: false,
  stencil: false,
  antialias: false,
  premultipliedAlpha: false,
  preserveDrawingBuffer: false,
  powerPreference: 'default',
} as const;

function releaseCssSize(canvas: HTMLCanvasElement): void {
  canvas.style.removeProperty('width');
  canvas.style.removeProperty('height');
}

function linked(gl: Gl, program: Program): boolean {
  return Boolean(program.program) && gl.getProgramParameter(program.program, gl.LINK_STATUS) === true;
}

type Gl = WebGL2RenderingContext | WebGLRenderingContext;

function releaseShaders(gl: Gl, program: Program): void {
  for (const shader of [program.vertexShader, program.fragmentShader]) {
    if (!shader) continue;
    if (program.program) gl.detachShader(program.program, shader);
    gl.deleteShader(shader);
  }
}

export function createPainter(canvas: HTMLCanvasElement): Painter | null {
  if (!canvas.getContext('webgl2', contextAttributes)) return null;
  const renderer = new Renderer({ canvas, webgl: 2, dpr: 1, autoClear: false, ...contextAttributes });
  if (!renderer.isWebgl2) return null;
  releaseCssSize(canvas);
  const gl = renderer.gl;
  const textures = new TextureRegistry(gl);
  const geometry = new Triangle(gl);
  const uniforms: UniformSlots = {
    uResolution: { value: new Float32Array(2) },
    uDpr: { value: 1 },
  };
  const program = new Program(gl, {
    vertex: paintVertexSource,
    fragment: paintFragmentSource,
    uniforms,
    depthTest: false,
    depthWrite: false,
    cullFace: false,
  });
  const ok = linked(gl, program);
  releaseShaders(gl, program);
  if (!ok) {
    program.remove();
    geometry.remove();
    return null;
  }
  let frames = 0;
  let drawCalls = 0;
  let lastFrameDrawCalls = 0;
  const mesh = new Mesh(gl, { geometry, program, frustumCulled: false }).onAfterRender(() => {
    drawCalls += 1;
  });

  function assign(values: Record<string, UniformValue>): void {
    for (const [name, value] of Object.entries(values)) {
      const slot = uniforms[name];
      if (slot) slot.value = value;
      else uniforms[name] = { value };
    }
  }

  function upload(scene: ActIIScene, drops: DropUniforms): void {
    assign(packScene(scene));
    assign({ ...drops });
  }

  return {
    paint(scene, drops = noDrops) {
      upload(scene, drops);
      drawCalls = 0;
      renderer.render({ scene: mesh, sort: false, frustumCull: false });
      lastFrameDrawCalls = drawCalls;
      frames += 1;
    },
    resize(width, height, dpr) {
      renderer.dpr = dpr;
      renderer.setSize(width, height);
      releaseCssSize(canvas);
      const resolution = uniforms.uResolution?.value;
      if (resolution instanceof Float32Array) resolution.set([gl.drawingBufferWidth, gl.drawingBufferHeight]);
      if (uniforms.uDpr) uniforms.uDpr.value = gl.drawingBufferHeight / height;
    },
    stats() {
      return {
        frames,
        drawCallsPerFrame: lastFrameDrawCalls,
        fullscreenPasses: lastFrameDrawCalls,
        renderTargets: 0,
        liveTextures: textures.size,
        drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      };
    },
    destroy() {
      textures.releaseAll();
      program.remove();
      geometry.remove();
    },
  };
}
