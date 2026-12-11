export const limits = {
  stonePoints: 20,
  stonePlanes: 5,
  puddleLobes: 10,
  puddleIslets: 6,
  skyMasses: 5,
  reserves: 4,
  drops: 8,
} as const;

export type Limits = typeof limits;
