import { limits } from '../../paint/limits';
import dropsChunk from './drops.glsl?raw';
import fullscreenVertex from './fullscreen.vert?raw';
import noiseChunk from './noise.glsl?raw';
import paintFragment from './paint.frag?raw';
import paperChunk from './paper.glsl?raw';
import pigmentChunk from './pigment.glsl?raw';
import skyChunk from './sky.glsl?raw';
import stoneChunk from './stone.glsl?raw';
import uniformsChunk from './uniforms.glsl?raw';
import waterChunk from './water.glsl?raw';

const header = ['#version 300 es', 'precision highp float;', 'precision highp int;'].join('\n');

const defines = [
  `#define STONE_POINTS ${limits.stonePoints}`,
  `#define STONE_PLANES ${limits.stonePlanes}`,
  `#define PUDDLE_LOBES ${limits.puddleLobes}`,
  `#define PUDDLE_ISLETS ${limits.puddleIslets}`,
  `#define SKY_MASSES ${limits.skyMasses}`,
  `#define RESERVES ${limits.reserves}`,
  `#define DROPS ${limits.drops}`,
].join('\n');

export const paintVertexSource = [header, fullscreenVertex].join('\n');

export const paintFragmentSource = [
  header,
  defines,
  uniformsChunk,
  noiseChunk,
  paperChunk,
  pigmentChunk,
  dropsChunk,
  skyChunk,
  stoneChunk,
  waterChunk,
  paintFragment,
].join('\n');
