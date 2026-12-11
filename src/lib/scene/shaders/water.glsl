float ellipseSd(vec2 p, vec4 lobe) {
  vec2 q = p - lobe.xy;
  vec2 r = lobe.zw;
  float k0 = length(q / r);
  float k1 = length(q / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 1e-5);
}

float smoothUnion(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

float puddleSd(vec2 p) {
  vec2 wp = p;
  wp.x += 0.03 * noise(p * vec2(2.2, 3.4) + uNoiseOffset.xy);
  wp.y += 0.016 * noise(p * vec2(1.6, 4.5) + uNoiseOffset.zw);
  float d = 1e3;
  for (int i = 0; i < PUDDLE_LOBES; i++) {
    vec4 lobe = uPuddleLobes[i];
    if (lobe.z <= 0.0) continue;
    d = smoothUnion(d, ellipseSd(wp, lobe), 0.07);
  }
  d += 0.0065 * noise(vec2(p.x * 5.0, p.y * 70.0) + uNoiseOffset.yx);
  d += 0.0035 * noise(vec2(p.x * 14.0, p.y * 150.0) + uNoiseOffset.wz);
  return d;
}

float isletSd(vec2 p) {
  vec2 wp = p + 0.006 * vec2(noise(p * 28.0 + 3.0), noise(p * 28.0 + 8.0));
  float d = 1e3;
  for (int i = 0; i < PUDDLE_ISLETS; i++) {
    vec4 lobe = uPuddleIslets[i];
    if (lobe.z <= 0.0) continue;
    d = min(d, ellipseSd(wp, lobe));
  }
  return d + 0.002 * noise(vec2(p.x * 20.0, p.y * 120.0));
}

float puddleDepthField(vec2 p) {
  vec2 wp = p + 0.025 * vec2(noise(p * 3.0 + 41.0), noise(p * 3.0 + 47.0));
  float field = 0.0;
  for (int i = 0; i < PUDDLE_LOBES; i++) {
    vec4 lobe = uPuddleLobes[i];
    if (lobe.z <= 0.0) continue;
    vec2 q = (wp - lobe.xy) / lobe.zw;
    field += exp(-dot(q, q) * 1.7) * clamp(lobe.w / 0.075, 0.3, 1.25);
  }
  return field;
}

vec3 waterTint(float density, float coolness) {
  vec3 k = density * mix(uPigmentDeep, uPigmentLight * 2.7, coolness * 0.6);
  return mix(k, vec3(dot(k, vec3(0.3333))), 0.3);
}

vec3 puddlePigment(vec2 p, vec2 css, PaperSample paper, float stoneCover) {
  float body = puddleSd(p);
  float sd = min(body, isletSd(p));
  float sdPx = sd * uUnit;
  if (sdPx > 45.0) return vec3(0.0);

  float lower = smoothstep(0.02, 0.16, p.y - uPuddleEdge.w);
  float wet = smoothstep(0.38, 0.62, uPuddleEdge.x + 0.6 * noise(p * 2.6 + uNoiseOffset.wx + 3.0) + 0.32 * lower);
  Edge edge = washEdge(sdPx, wet, paper.valley, uPuddleEdge.z, css, 23.0);
  float hidden = smoothstep(0.4, 0.95, stoneCover) * 0.92;
  if (edge.cover <= 0.001 && edge.rim <= 0.001) return vec3(0.0);

  float field = puddleDepthField(p);
  float depth = smoothstep(0.0, uPuddleTone.z, -body) * smoothstep(0.1, 0.85, field);
  float pool = pooling(css, 13.0);
  float streak = noise(vec2(p.x * 2.6, p.y * 38.0) + uNoiseOffset.xw);
  float brush = noise(vec2(css.x / 95.0, css.y / 2.6) + uNoiseOffset.zw) * 0.6 + noise(vec2(css.x / 40.0, css.y / 1.4) + 13.0) * 0.4;
  float density = mix(uPuddleTone.x, uPuddleTone.y * 0.55, depth * 0.45) * (1.0 + 0.22 * pool + 0.12 * streak + 0.38 * brush);
  float innerSd = (0.62 - field + 0.3 * fbm3(p * vec2(3.4, 8.5) + 31.0) + 0.08 * noise(p * vec2(12.0, 34.0) + 7.0)) * 75.0;
  float innerWet = smoothstep(0.42, 0.58, 0.4 + 0.8 * noise(p * 4.2 + 17.0));
  Edge inner = washEdge(innerSd, innerWet, paper.valley, 0.25, css, 41.0);
  density += uPuddleTone.y * 0.24 * (inner.cover + inner.rim * 0.8) * (1.0 + 0.2 * brush);

  vec2 skyPoint = vec2(p.x * 0.85, (p.y - uPuddleEdge.w + 0.1) * uReflection.y);
  vec2 sky = skyField(skyPoint);
  density += uReflection.x * depth * ((sky.x - 0.5) * 0.3 - sky.y * 0.16);

  float lift = smoothstep(0.1, 0.3, fbm3(p * vec2(3.0, 7.5) + uNoiseOffset.yz + 9.0)) * depth;
  float sheen = smoothstep(0.5, 0.72, noise(vec2(p.x * 1.6, p.y * 26.0) + uNoiseOffset.xz + 4.0)) * depth;
  density *= (1.0 - 0.36 * lift) * (1.0 - 0.42 * sheen);
  density = max(density, 0.035);

  float amount = mix(0.55, 0.18, depth) * mix(1.0, 0.6, wet);
  float pigment = granulate(density * (edge.cover + edge.rim * uPuddleEdge.y), paper, amount);
  vec3 k = waterTint(pigment, 0.5 + 0.25 * sky.y);

  float ripple = uSky.w * (noise(vec2(p.y * 190.0, p.x * 3.0)) + 0.5 * noise(vec2(p.y * 520.0, p.x * 8.0)));
  float mirror = stoneReflectionMask(p, ripple);
  if (mirror > 0.001) {
    float belowPx = max(p.y - uPuddleEdge.w, 0.0) * uUnit;
    float fade = exp(-belowPx / (uStoneFrame.z * uUnit * 0.3));
    float breaks = 1.0 - smoothstep(0.42, 0.5, noise(vec2(p.x * 2.4, p.y * 34.0) + uNoiseOffset.zy)) * 0.75;
    float glint = smoothstep(0.86, 0.97, noise(vec2(p.x * 1.2, p.y * 210.0) + 3.0)) * 0.8;
    float drags = 0.8 + 0.35 * noise(vec2(p.x * 7.0 + 1.5 * noise(p * 5.0), p.y * 3.0) + 5.0);
    float reach = uStoneFrame.z * (0.42 + 0.12 * noise(vec2(p.x * 6.0, 2.0)) + 0.05 * noise(vec2(p.x * 22.0, 7.0)));
    float lengthCut = 1.0 - smoothstep(-3.0, 3.0, (p.y - uPuddleEdge.w - reach) * uUnit);
    float reflected = uReflection.z * mirror * mix(0.55, 1.0, fade) * lengthCut * breaks * drags * (1.0 - glint);
    float contact = uStoneTone.z * mirror * exp(-belowPx / 7.0) * 1.2;
    k += waterTint(granulate(reflected + contact, paper, 0.15) * edge.cover, 0.3);
  }

  return k * (1.0 - hidden);
}
