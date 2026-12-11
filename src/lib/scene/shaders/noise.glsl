const mat2 octaveTurn = mat2(0.8, -0.6, 0.6, 0.8);

uvec2 pcg2d(uvec2 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v = v ^ (v >> 16u);
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v = v ^ (v >> 16u);
  return v;
}

vec2 hash22(vec2 cell) {
  uvec2 h = pcg2d(uvec2(ivec2(cell) + 1048576));
  return vec2(h) * (1.0 / 4294967295.0);
}

vec2 gradientAt(vec2 cell) {
  return hash22(cell) * 2.0 - 1.0;
}

vec3 noised(vec2 x) {
  vec2 i = floor(x);
  vec2 f = x - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec2 ga = gradientAt(i);
  vec2 gb = gradientAt(i + vec2(1.0, 0.0));
  vec2 gc = gradientAt(i + vec2(0.0, 1.0));
  vec2 gd = gradientAt(i + vec2(1.0, 1.0));
  float va = dot(ga, f);
  float vb = dot(gb, f - vec2(1.0, 0.0));
  float vc = dot(gc, f - vec2(0.0, 1.0));
  float vd = dot(gd, f - vec2(1.0, 1.0));
  float k = va - vb - vc + vd;
  float value = va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * k;
  vec2 slope = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (u.yx * k + vec2(vb, vc) - va);
  return vec3(value, slope);
}

float noise(vec2 x) {
  vec2 i = floor(x);
  vec2 f = x - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float va = dot(gradientAt(i), f);
  float vb = dot(gradientAt(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float vc = dot(gradientAt(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float vd = dot(gradientAt(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return mix(mix(va, vb, u.x), mix(vc, vd, u.x), u.y);
}

float fbm3(vec2 p) {
  float sum = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 3; i++) {
    sum += amplitude * noise(p);
    p = octaveTurn * p * 2.03 + 17.1;
    amplitude *= 0.5;
  }
  return sum;
}

float crisp(float threshold, float value, float softness) {
  float width = max(softness, min(fwidth(value) * 0.75, 0.25));
  return smoothstep(threshold - width, threshold + width, value);
}

float smoothMin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
