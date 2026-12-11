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

float hash12(vec2 cell) {
  return hash22(cell).x;
}

vec2 gradientAt(vec2 cell) {
  float angle = hash12(cell) * 6.2831853;
  return vec2(cos(angle), sin(angle));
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
  return noised(x).x;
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

float fbm4(vec2 p) {
  float sum = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += amplitude * noise(p);
    p = octaveTurn * p * 2.03 + 17.1;
    amplitude *= 0.5;
  }
  return sum;
}

vec4 cellular(vec2 x) {
  vec2 cell = floor(x);
  vec2 local = x - cell;
  float f1 = 8.0;
  float f2 = 8.0;
  vec2 toNearest = vec2(0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 offset = vec2(float(i), float(j));
      vec2 point = offset + 0.15 + 0.7 * hash22(cell + offset) - local;
      float d = dot(point, point);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        toNearest = point;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return vec4(sqrt(f1), sqrt(f2), toNearest);
}
