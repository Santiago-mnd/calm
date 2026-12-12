import { limits } from './limits';
import { absorptionFor, deepNeutrality, hexToLinear, lightNeutrality, neutralize, palette, scaleRgb, warmShift } from './palette';
import { createRandom, spread, type Random } from './random';
import type {
  ActIIScene,
  Box,
  CloudMass,
  Lobe,
  Orientation,
  PaintInput,
  Paper,
  Pigments,
  Puddle,
  Rect,
  Reflection,
  Sky,
  Stone,
  StonePlane,
  Vec2,
  Viewport,
} from './types';

interface Frame {
  readonly aspect: number;
  readonly stoneOrigin: Vec2;
  readonly stoneScale: number;
  readonly puddleLeft: number;
  readonly puddleRight: number;
}

interface LobeRecipe {
  readonly along: number;
  readonly drop: number;
  readonly width: number;
  readonly depth: number;
}

interface PlaneRecipe {
  readonly from: Vec2;
  readonly to: Vec2;
  readonly density: number;
  readonly wetness: number;
  readonly bend: number;
  readonly warmth: number;
}

const stoneOutline: readonly Vec2[] = [
  [0.03, 0.03],
  [-0.005, 0.15],
  [0.012, 0.28],
  [0.055, 0.4],
  [0.125, 0.53],
  [0.2, 0.64],
  [0.28, 0.73],
  [0.4, 0.815],
  [0.57, 0.885],
  [0.76, 0.945],
  [0.97, 0.985],
  [1.18, 0.99],
  [1.38, 0.93],
  [1.55, 0.75],
  [1.62, 0.45],
  [1.62, 0.05],
  [1.3, -0.03],
  [0.95, -0.03],
  [0.55, -0.02],
  [0.18, 0],
];

const stonePlanes: readonly PlaneRecipe[] = [
  { from: [-0.1, 0.34], to: [1.1, 0.585], density: 0.13, wetness: 0.3, bend: 0.16, warmth: 0.3 },
  { from: [0.12, 0], to: [0.32, 0.45], density: 0.19, wetness: 0.45, bend: 0.14, warmth: 0.1 },
  { from: [-0.1, 0.2], to: [0.75, 0], density: 0.3, wetness: 0.9, bend: 0.1, warmth: 0 },
  { from: [0.72, 0.87], to: [0.2, 0.57], density: 0.1, wetness: 0.35, bend: 0.06, warmth: 0.4 },
  { from: [0.62, 0.45], to: [0.8, 0.95], density: 0.08, wetness: 0.55, bend: 0.2, warmth: 0.2 },
];

const puddleLobes: readonly LobeRecipe[] = [
  { along: 0.5, drop: 0.12, width: 0.3, depth: 0.22 },
  { along: 0.83, drop: 0.12, width: 0.2, depth: 0.17 },
  { along: 0.22, drop: 0.08, width: 0.16, depth: 0.12 },
  { along: 0.07, drop: 0.15, width: 0.075, depth: 0.05 },
  { along: 0.55, drop: -0.17, width: 0.14, depth: 0.085 },
  { along: 0.58, drop: 0.32, width: 0.15, depth: 0.1 },
  { along: 0.8, drop: 0.25, width: 0.13, depth: 0.11 },
  { along: 0.34, drop: 0.24, width: 0.1, depth: 0.08 },
  { along: 0.36, drop: -0.05, width: 0.13, depth: 0.07 },
  { along: 0.97, drop: 0.1, width: 0.1, depth: 0.12 },
];

const puddleIslets: readonly LobeRecipe[] = [
  { along: -0.035, drop: 0.17, width: 0.02, depth: 0.012 },
  { along: 0.12, drop: 0.27, width: 0.03, depth: 0.015 },
  { along: 0.45, drop: 0.43, width: 0.035, depth: 0.014 },
  { along: 0.7, drop: -0.25, width: 0.03, depth: 0.012 },
  { along: 0.3, drop: -0.11, width: 0.025, depth: 0.01 },
  { along: 0.92, drop: 0.4, width: 0.03, depth: 0.015 },
];

const reserveMargin = 18;
const puddleMarginFromReserve = 0.05;

export const stillProgress = 0;

export const tramo = {
  puddleShallow: 0.6,
  puddleDeep: 0.52,
  stonePigment: 0.8,
  stoneReflection: 0.62,
  skyLoad: 0.55,
  puddleWetness: [0.3, 0.78],
  planeWetness: 0.22,
} as const;

export function describeViewport(width: number, height: number): Viewport {
  const orientation: Orientation = width >= height ? 'landscape' : 'portrait';
  return { width, height, orientation };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function liftAt(progress: number): number {
  const t = clamp01(progress);
  return t * t * (3 - 2 * t);
}

function frameFor(viewport: Viewport, reserves: readonly Rect[]): Frame {
  const aspect = viewport.width / viewport.height;
  const landscape = viewport.orientation === 'landscape';
  const stoneScale = landscape ? 0.41 : 0.3;
  const stoneOrigin: Vec2 = landscape ? [aspect - 0.405, 0.77] : [aspect * 0.5, 0.7];
  const preferredLeft = landscape ? aspect * 0.21 : aspect * 0.05;
  const puddleTop = stoneOrigin[1] - stoneScale * 0.3;
  const puddleBottom = stoneOrigin[1] + stoneScale * 0.5;
  const unit = viewport.height;
  const blockingRight = reserves
    .filter((reserve) => reserve.y1 / unit > puddleTop && reserve.y0 / unit < puddleBottom)
    .reduce((right, reserve) => Math.max(right, (reserve.x1 + reserveMargin) / unit), 0);
  const puddleLeft = Math.max(preferredLeft, blockingRight > 0 ? blockingRight + puddleMarginFromReserve : 0);
  const puddleRight = aspect + 0.05;
  return { aspect, stoneOrigin, stoneScale, puddleLeft, puddleRight };
}

function toScene(frame: Frame, local: Vec2): Vec2 {
  return [frame.stoneOrigin[0] + local[0] * frame.stoneScale, frame.stoneOrigin[1] - local[1] * frame.stoneScale];
}

function boxAround(points: readonly Vec2[], margin: number): Box {
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  return {
    min: [Math.min(...xs) - margin, Math.min(...ys) - margin],
    max: [Math.max(...xs) + margin, Math.max(...ys) + margin],
  };
}

function lobeBox(lobes: readonly Lobe[], margin: number): Box {
  const corners = lobes.flatMap((lobe): Vec2[] => [
    [lobe.center[0] - lobe.radius[0], lobe.center[1] - lobe.radius[1]],
    [lobe.center[0] + lobe.radius[0], lobe.center[1] + lobe.radius[1]],
  ]);
  return boxAround(corners, margin);
}

function composeStone(frame: Frame, lift: number, random: Random): Stone {
  const outline = stoneOutline.map((point) => [point[0] + spread(random, 0.012), point[1] + spread(random, 0.012)] as const);
  const planes = stonePlanes.map((recipe): StonePlane => {
    const dx = recipe.to[0] - recipe.from[0];
    const dy = recipe.to[1] - recipe.from[1];
    const length = Math.hypot(dx, dy);
    const normal: Vec2 = [dy / length, -dx / length];
    const offset = normal[0] * recipe.from[0] + normal[1] * recipe.from[1] + spread(random, 0.015);
    return {
      normal,
      offset,
      density: recipe.density * (1 + spread(random, 0.08)) * mix(1, tramo.stonePigment, lift),
      wetness: clamp01(recipe.wetness + spread(random, 0.05) + tramo.planeWetness * lift),
      bend: recipe.bend,
      warmth: recipe.warmth,
    };
  });
  const scenePoints = outline.map((point) => toScene(frame, point));
  return {
    origin: frame.stoneOrigin,
    scale: frame.stoneScale,
    bounds: boxAround(scenePoints, 0.04),
    outline,
    planes,
    baseDensity: 0.2 * mix(1, tramo.stonePigment, lift),
    topLift: 0.3,
    occlusion: 0.3,
    roughness: 0.5,
  };
}

function placeLobe(frame: Frame, recipe: LobeRecipe, random: Random, wobble: number): Lobe {
  const span = frame.puddleRight - frame.puddleLeft;
  const scale = frame.stoneScale;
  return {
    center: [
      frame.puddleLeft + (recipe.along + spread(random, 0.015 * wobble)) * span,
      frame.stoneOrigin[1] + (recipe.drop + spread(random, 0.02 * wobble)) * scale,
    ],
    radius: [recipe.width * span * (1 + spread(random, 0.06 * wobble)), recipe.depth * scale * (1 + spread(random, 0.06 * wobble))],
  };
}

function composePuddle(frame: Frame, lift: number, random: Random): Puddle {
  const lobes = puddleLobes.map((recipe) => placeLobe(frame, recipe, random, 1));
  const islets = puddleIslets.map((recipe) => placeLobe(frame, recipe, random, 0.5));
  return {
    bounds: lobeBox([...lobes, ...islets], 0.07),
    waterline: frame.stoneOrigin[1],
    lobes,
    islets,
    shallowDensity: 0.34 * mix(1, tramo.puddleShallow, lift),
    deepDensity: 0.46 * mix(1, tramo.puddleDeep, lift),
    depthReach: 0.065,
    granulation: 0.55,
    wetness: mix(tramo.puddleWetness[0], tramo.puddleWetness[1], lift),
    rim: 0.5,
    dryBrush: 1.1,
  };
}

function composeSky(frame: Frame, random: Random): Sky {
  const masses = Array.from({ length: limits.skyMasses }, (_, index): CloudMass => {
    const along = (index + 0.5) / limits.skyMasses;
    return {
      center: [frame.aspect * along + spread(random, 0.12), 0.25 + random() * 0.55],
      radius: 0.18 + random() * 0.22,
      density: 0.45 + random() * 0.45,
    };
  });
  return {
    masses,
    baseDensity: 0.42,
    light: 0.6,
    stretch: 2.4,
    offset: [random() * 40, random() * 40],
  };
}

function composeReflection(lift: number): Reflection {
  return {
    skyLoad: mix(1, tramo.skyLoad, lift),
    skyScale: 3.2,
    stoneStrength: 0.36 * mix(1, tramo.stoneReflection, lift),
    stoneSquash: 0.45,
    ripple: 0.008,
  };
}

function composePaper(random: Random): Paper {
  const light: Vec2 = [-0.35, -0.94];
  return {
    color: hexToLinear(palette.paper),
    toothSize: 7,
    toothDepth: 0.21,
    cockle: 0.02,
    fiber: 0.5,
    light,
    offset: [random() * 500, random() * 500],
  };
}

function composePigments(paper: Paper): Pigments {
  const deep = neutralize(absorptionFor(hexToLinear(palette.washDeep), paper.color), deepNeutrality);
  const light = neutralize(absorptionFor(hexToLinear(palette.washLight), paper.color), lightNeutrality);
  return { deep, light, warm: scaleRgb(deep, warmShift) };
}

function expandReserves(reserves: readonly Rect[]): Rect[] {
  return reserves.slice(0, limits.reserves).map((reserve) => ({
    x0: reserve.x0 - reserveMargin,
    y0: reserve.y0 - reserveMargin,
    x1: reserve.x1 + reserveMargin,
    y1: reserve.y1 + reserveMargin,
  }));
}

export function composeActII(input: PaintInput): ActIIScene {
  const progress = clamp01(input.progress);
  const reserves = input.reserves ?? [];
  const frame = frameFor(input.viewport, reserves);
  const random = createRandom(input.seed);
  const paper = composePaper(random);
  const lift = liftAt(progress);
  const stone = composeStone(frame, lift, random);
  const puddle = composePuddle(frame, lift, random);
  const sky = composeSky(frame, random);
  return {
    viewport: input.viewport,
    unit: input.viewport.height,
    aspect: frame.aspect,
    progress,
    paper,
    pigments: composePigments(paper),
    stone,
    puddle,
    sky,
    reflection: composeReflection(lift),
    reserves: expandReserves(reserves),
    noiseOffset: [random() * 100, random() * 100, random() * 100, random() * 100],
  };
}
