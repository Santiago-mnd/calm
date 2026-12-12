struct PaperSample {
  vec2 slope;
  float valley;
  float fiber;
  float grain;
  float tooth;
};

float fiberAt(vec2 at, float cellSize, float salt) {
  vec2 grid = at / cellSize;
  vec2 cell = floor(grid);
  vec2 local = grid - cell;
  vec2 h = hash22(cell + salt);
  vec2 g = hash22(cell + salt + 91.7);
  if (h.x > 0.38) return 0.0;
  float angle = (g.x - 0.5) * 1.9;
  vec2 axis = vec2(cos(angle), sin(angle));
  vec2 center = vec2(0.5) + (h - 0.19) * 0.5;
  vec2 offset = (local - center) * cellSize;
  float along = dot(offset, axis);
  float across = dot(offset, vec2(-axis.y, axis.x));
  float halfLength = cellSize * (0.16 + 0.22 * g.y);
  across -= (g.y - 0.5) * 0.03 * along * along / max(halfLength, 1.0);
  float taper = 1.0 - smoothstep(halfLength * 0.5, halfLength, abs(along));
  float thickness = 0.55 + 0.35 * g.y;
  return taper * (1.0 - smoothstep(thickness * 0.4, thickness, abs(across))) * (g.y * 2.0 - 0.7);
}

PaperSample paperAt(vec2 css) {
  vec2 at = css + uPaperLight.zw;
  float size = uPaperTooth.x;
  vec2 stretch = vec2(0.58, 1.0);
  vec2 q = at * stretch / size;
  float lay = noise(at / 190.0);
  float tooth = 0.5 + 1.0 * smoothstep(-0.3, 0.3, lay);
  float bend = noise(q * 0.42 + 3.1);
  vec3 a = noised(q + vec2(bend, -bend) * 1.2);
  vec3 b = noised(octaveTurn * q * 2.3 + 11.3);
  vec3 c = noised(q * 3.7 + 29.1);
  float fine = 0.1 * tooth * tooth;
  float height = (0.72 * a.x + 0.28 * b.x + fine * c.x) * tooth;
  PaperSample paper;
  paper.slope = (0.72 * a.yz + 0.644 * (b.yz * octaveTurn) + 3.7 * fine * c.yz) * stretch * (tooth / size);
  paper.valley = smoothstep(0.2, -0.22, height);
  paper.fiber = (fiberAt(at, 52.0, 3.0) + fiberAt(at + 19.0, 83.0, 41.0)) * uPaperTooth.w;
  paper.grain = noise(at * vec2(0.022, 0.27));
  paper.tooth = tooth;
  return paper;
}

vec3 paperColor(PaperSample paper, vec2 css) {
  float relief = -dot(paper.slope, normalize(uPaperLight.xy)) * uPaperTooth.y;
  float cockle = noise(css / 340.0 + uNoiseOffset.xy) * uPaperTooth.z;
  float tone = 0.938 + relief - paper.valley * 0.02 + cockle + paper.grain * 0.014 - paper.fiber * 0.05;
  return uPaper * tone;
}
