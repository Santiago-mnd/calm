export type Vec2 = readonly [number, number];
export type Rgb = readonly [number, number, number];

export type Orientation = 'landscape' | 'portrait';

export interface Viewport {
  readonly width: number;
  readonly height: number;
  readonly orientation: Orientation;
}

export interface Rect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export interface PaintInput {
  readonly seed: number;
  readonly progress: number;
  readonly viewport: Viewport;
  readonly reserves?: readonly Rect[];
}

export interface Box {
  readonly min: Vec2;
  readonly max: Vec2;
}

export interface Paper {
  readonly color: Rgb;
  readonly toothSize: number;
  readonly toothDepth: number;
  readonly cockle: number;
  readonly fiber: number;
  readonly light: Vec2;
  readonly offset: Vec2;
}

export interface Pigments {
  readonly deep: Rgb;
  readonly light: Rgb;
  readonly warm: Rgb;
}

export interface StonePlane {
  readonly normal: Vec2;
  readonly offset: number;
  readonly density: number;
  readonly wetness: number;
  readonly bend: number;
  readonly warmth: number;
}

export interface Stone {
  readonly origin: Vec2;
  readonly scale: number;
  readonly bounds: Box;
  readonly outline: readonly Vec2[];
  readonly planes: readonly StonePlane[];
  readonly baseDensity: number;
  readonly topLift: number;
  readonly occlusion: number;
  readonly roughness: number;
}

export interface Lobe {
  readonly center: Vec2;
  readonly radius: Vec2;
}

export interface Puddle {
  readonly bounds: Box;
  readonly waterline: number;
  readonly lobes: readonly Lobe[];
  readonly islets: readonly Lobe[];
  readonly shallowDensity: number;
  readonly deepDensity: number;
  readonly depthReach: number;
  readonly granulation: number;
  readonly wetness: number;
  readonly rim: number;
  readonly dryBrush: number;
}

export interface CloudMass {
  readonly center: Vec2;
  readonly radius: number;
  readonly density: number;
}

export interface Sky {
  readonly masses: readonly CloudMass[];
  readonly baseDensity: number;
  readonly light: number;
  readonly stretch: number;
  readonly offset: Vec2;
}

export interface Reflection {
  readonly skyLoad: number;
  readonly skyScale: number;
  readonly stoneStrength: number;
  readonly stoneSquash: number;
  readonly ripple: number;
}

export interface ActIIScene {
  readonly viewport: Viewport;
  readonly unit: number;
  readonly aspect: number;
  readonly progress: number;
  readonly paper: Paper;
  readonly pigments: Pigments;
  readonly stone: Stone;
  readonly puddle: Puddle;
  readonly sky: Sky;
  readonly reflection: Reflection;
  readonly reserves: readonly Rect[];
  readonly noiseOffset: readonly [number, number, number, number];
}
