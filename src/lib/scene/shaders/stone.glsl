vec2 stoneLocal(vec2 p) {
  return vec2(p.x - uStoneFrame.x, uStoneFrame.y - p.y) / uStoneFrame.z;
}

float outlineSd(vec2 q) {
  vec2 first = uStoneOutline[0];
  float d = dot(q - first, q - first);
  float s = 1.0;
  for (int i = 0; i < STONE_POINTS; i++) {
    int j = i == 0 ? STONE_POINTS - 1 : i - 1;
    vec2 vi = uStoneOutline[i];
    vec2 vj = uStoneOutline[j];
    vec2 e = vj - vi;
    vec2 w = q - vi;
    vec2 b = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    d = min(d, dot(b, b));
    bvec3 c = bvec3(q.y >= vi.y, q.y < vj.y, e.x * w.y > e.y * w.x);
    if (all(c) || all(not(c))) s *= -1.0;
  }
  return s * sqrt(d);
}

float stoneSd(vec2 q) {
  float d = outlineSd(q);
  d += 0.032 * noise(q * 2.6 + uNoiseOffset.xz) + 0.012 * noise(q * 8.5 + uNoiseOffset.yw);
  return d - 0.015;
}

vec3 stoneTint(float density, float warmth) {
  vec3 k = density * mix(uPigmentDeep, uPigmentWarm, warmth);
  return mix(k, vec3(dot(k, vec3(0.3333))), 0.35);
}

float planeSide(int index, vec2 q) {
  vec4 plane = uStonePlanes[index];
  vec4 style = uStonePlaneStyle[index];
  float salt = float(index) * 7.3;
  float bend = noise(q * 1.7 + salt + uNoiseOffset.zx) + 0.45 * noise(q * 5.2 + salt) + 0.18 * noise(q * 14.0 + salt);
  return dot(plane.xy, q) - plane.z + style.y * 1.6 * bend;
}

vec3 stonePigment(vec2 p, vec2 css, PaperSample paper, out float cover) {
  vec2 q = stoneLocal(p);
  float unitPx = uStoneFrame.z * uUnit;
  float roughness = uStoneFrame.w * 1.4 * noise(css / 3.4 + 4.0);
  float sdPx = stoneSd(q) * unitPx + roughness;
  float top = smoothstep(0.35, 0.8, q.y);
  float patch_ = smoothstep(-0.15, 0.25, noise(q * 3.6 + uNoiseOffset.wz));
  float edgeWet = clamp(0.05 + 0.2 * smoothstep(0.3, 0.0, q.y) * patch_, 0.0, 1.0);
  Edge silhouette = washEdge(sdPx, edgeWet, paper.valley, 0.35 + 0.6 * top * patch_, css, 7.0);
  cover = silhouette.cover;
  if (cover <= 0.001 && silhouette.rim <= 0.001) return vec3(0.0);

  float pool = pooling(css, 3.0);
  float mottle = noise(q * 6.5 + uNoiseOffset.wy);
  mat2 strokeTurn = mat2(0.9, -0.44, 0.44, 0.9);
  vec2 strokeSpace = strokeTurn * css + 30.0 * vec2(noise(q * 2.2 + 40.0), noise(q * 2.2 + 47.0));
  float stroke = noise(strokeSpace * vec2(0.02, 0.2)) * 0.6 + noise(strokeSpace * vec2(0.05, 0.45) + 9.0) * 0.4;

  float shadeSide = planeSide(0, q) * unitPx;
  float topSide = smoothstep(-8.0, 14.0, -shadeSide);
  float base = uStoneTone.x * (1.0 + 0.18 * pool + 0.1 * mottle + 0.3 * stroke);
  base += 0.08 * smoothstep(0.9, 0.15, q.y);
  float bounce = smoothstep(0.16, 0.0, -stoneSd(q) - 0.02) * smoothstep(0.05, 0.25, q.y) * smoothstep(0.7, 0.2, q.x);
  base *= 1.0 - uStoneTone.y * topSide * 0.7;
  float skipped = smoothstep(0.05, 0.3, stroke + (0.5 - paper.valley) * 0.35);
  base *= 1.0 - 0.85 * skipped * topSide * patch_;
  vec3 k = stoneTint(base, 0.3) * 0.55 + stoneTint(base * 0.42, 0.5);
  k *= cover + silhouette.rim * 0.35;
  float lighten = 1.0 - 0.35 * bounce;

  for (int i = 0; i < STONE_PLANES; i++) {
    vec4 plane = uStonePlanes[i];
    vec4 style = uStonePlaneStyle[i];
    if (plane.w <= 0.0) continue;
    float sidePx = -planeSide(i, q) * unitPx;
    float wet = smoothstep(0.35, 0.65, style.x + 0.5 * noise(q * 2.0 + float(i) * 3.1 + 20.0));
    Edge edge = washEdge(sidePx, wet, paper.valley, 0.4, css, float(i) * 5.0 + 1.0);
    float d = plane.w * (1.0 + 0.3 * noise(q * 3.2 + float(i) * 1.7) + 0.15 * pool + 0.5 * stroke);
    d *= 1.0 - 0.6 * (1.0 - wet) * smoothstep(0.15, 0.4, stroke + (0.5 - paper.valley) * 0.3);
    k += stoneTint(d * (edge.cover + edge.rim * 0.9) * cover * lighten, style.z);
  }

  float contact = uStoneTone.z * smoothstep(0.13, 0.0, q.y) * (0.7 + 0.3 * mottle);
  k += stoneTint(contact * cover, 0.3);

  float settleField = smoothstep(-0.2, 0.35, noise(q * 2.8 + uNoiseOffset.xy + 13.0));
  float amount = mix(0.05, 0.3, settleField) * mix(1.0, 0.6, topSide);
  return k * granulate(1.0, paper, amount);
}

float stoneReflectionMask(vec2 p, float ripple) {
  float waterline = uPuddleEdge.w;
  float below = p.y - waterline;
  if (below < 0.0) return 0.0;
  vec2 mirrored = vec2(p.x + ripple, waterline - below / uReflection.w);
  float sdPx = stoneSd(stoneLocal(mirrored)) * uStoneFrame.z * uUnit;
  return 1.0 - smoothstep(-10.0, 8.0, sdPx);
}
