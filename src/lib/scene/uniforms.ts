import { limits } from '../paint/limits';
import type { ActIIScene, Box, Lobe, Vec2 } from '../paint/types';

export type UniformValue = number | Float32Array | number[];
export type UniformValues = Record<string, UniformValue>;

function vec(...values: number[]): Float32Array {
  return new Float32Array(values);
}

function boxVec(box: Box): Float32Array {
  return vec(box.min[0], box.min[1], box.max[0], box.max[1]);
}

function packed<T>(items: readonly T[], size: number, stride: number, write: (item: T) => readonly number[]): number[] {
  const out = Array.from({ length: size * stride }, () => 0);
  items.slice(0, size).forEach((item, index) => {
    write(item).forEach((value, offset) => {
      out[index * stride + offset] = value;
    });
  });
  return out;
}

function lobeValues(lobe: Lobe): readonly number[] {
  return [lobe.center[0], lobe.center[1], lobe.radius[0], lobe.radius[1]];
}

function pointValues(point: Vec2): readonly number[] {
  return [point[0], point[1]];
}

export function packScene(scene: ActIIScene): UniformValues {
  const { paper, pigments, stone, puddle, sky, reflection } = scene;
  return {
    uUnit: scene.unit,
    uAspect: scene.aspect,
    uNoiseOffset: vec(...scene.noiseOffset),
    uPaper: vec(...paper.color),
    uPaperTooth: vec(paper.toothSize, paper.toothDepth, paper.cockle, paper.fiber),
    uPaperLight: vec(paper.light[0], paper.light[1], paper.offset[0], paper.offset[1]),
    uPigmentDeep: vec(...pigments.deep),
    uPigmentLight: vec(...pigments.light),
    uPigmentWarm: vec(...pigments.warm),
    uStoneFrame: vec(stone.origin[0], stone.origin[1], stone.scale, stone.roughness),
    uStoneTone: vec(stone.baseDensity, stone.topLift, stone.occlusion, 0),
    uStoneBounds: boxVec(stone.bounds),
    uStoneOutline: packed(stone.outline, limits.stonePoints, 2, pointValues),
    uStonePlanes: packed(stone.planes, limits.stonePlanes, 4, (plane) => [plane.normal[0], plane.normal[1], plane.offset, plane.density]),
    uStonePlaneStyle: packed(stone.planes, limits.stonePlanes, 4, (plane) => [plane.wetness, plane.bend, plane.warmth, 0]),
    uPuddleBounds: boxVec(puddle.bounds),
    uPuddleLobes: packed(puddle.lobes, limits.puddleLobes, 4, lobeValues),
    uPuddleIslets: packed(puddle.islets, limits.puddleIslets, 4, lobeValues),
    uPuddleTone: vec(puddle.shallowDensity, puddle.deepDensity, puddle.depthReach, puddle.granulation),
    uPuddleEdge: vec(puddle.wetness, puddle.rim, puddle.dryBrush, puddle.waterline),
    uSkyMasses: packed(sky.masses, limits.skyMasses, 4, (mass) => [mass.center[0], mass.center[1], mass.radius, mass.density]),
    uSky: vec(sky.baseDensity, sky.light, sky.stretch, reflection.ripple),
    uSkyOffset: vec(sky.offset[0], sky.offset[1]),
    uReflection: vec(reflection.skyLoad, reflection.skyScale, reflection.stoneStrength, reflection.stoneSquash),
    uReserves: packed(scene.reserves, limits.reserves, 4, (rect) => [rect.x0, rect.y0, rect.x1, rect.y1]),
    uReserveCount: Math.min(scene.reserves.length, limits.reserves),
  };
}
