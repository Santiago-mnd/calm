struct PaperSample {
  float height;
  vec2 slope;
  float valley;
  float fiber;
  float grain;
};

float fiberAt(vec2 css, float cellSize, float salt) {
  vec2 grid = css / cellSize;
  vec2 cell = floor(grid);
  vec2 local = grid - cell;
  vec2 h = hash22(cell + salt);
  vec2 g = hash22(cell + salt + 91.7);
  if (h.x > 0.42) return 0.0;
  float angle = g.x * 3.14159;
  vec2 axis = vec2(cos(angle), sin(angle));
  vec2 center = vec2(0.5) + (h - 0.21) * 0.5;
  vec2 offset = (local - center) * cellSize;
  float along = dot(offset, axis);
  float across = dot(offset, vec2(-axis.y, axis.x));
  float halfLength = cellSize * (0.18 + 0.2 * g.y);
  across -= (g.y - 0.5) * 0.02 * along * along / max(halfLength, 1.0);
  float taper = 1.0 - smoothstep(halfLength * 0.6, halfLength, abs(along));
  float thickness = 0.45 + 0.35 * g.y;
  return taper * (1.0 - smoothstep(thickness * 0.4, thickness, abs(across)));
}

PaperSample paperAt(vec2 css) {
  float size = uPaperTooth.x;
  vec2 stretch = vec2(0.58, 1.0);
  vec2 q = (css + uPaperLight.zw) * stretch / size;
  vec2 warp = vec2(noise(q * 0.6 + 3.1), noise(q * 0.6 + 7.7)) * 0.7;
  vec3 a = noised(q + warp);
  vec3 b = noised(q * 2.1 + warp * 1.7 + 11.3);
  vec3 c = noised(q * 0.33 + 5.0);
  vec3 d = noised(octaveTurn * q * 4.3 + 23.7);
  float height = 0.55 * a.x + 0.3 * b.x + 0.3 * c.x + 0.12 * d.x;
  vec2 slope = (0.55 * a.yz + 0.63 * b.yz + 0.099 * c.yz + 0.516 * (d.yz * octaveTurn)) * stretch / size;
  float fiber = max(fiberAt(css + uPaperLight.zw, 46.0, 3.0), fiberAt(css + uPaperLight.zw + 19.0, 71.0, 41.0));
  PaperSample paper;
  paper.height = height;
  paper.slope = slope * uPaperTooth.y;
  paper.valley = smoothstep(0.22, -0.32, height);
  paper.fiber = fiber * uPaperTooth.w;
  paper.grain = noise(css * vec2(0.22, 0.75) + uPaperLight.zw) * 0.6 + noise(css * vec2(0.12, 0.38) - uPaperLight.wz) * 0.4;
  return paper;
}

vec3 paperColor(PaperSample paper, vec2 css) {
  vec2 light = normalize(uPaperLight.xy);
  float relief = -dot(paper.slope, light) * 0.2;
  float cockle = fbm3(css / 420.0 + uNoiseOffset.xy) * uPaperTooth.z;
  float sizing = noise(css / 75.0 + uNoiseOffset.zw);
  float tone = 0.94 + relief - paper.valley * 0.05 + cockle * 0.035 + sizing * 0.008 - paper.fiber * 0.018;
  return uPaper * tone;
}
