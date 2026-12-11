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

float puddleSd(vec2 p, Brush brush) {
  float bend = noise(p * vec2(2.2, 3.4) + uNoiseOffset.xy);
  vec2 wp = p + vec2(0.034, -0.015) * bend;
  float d = 1e3;
  for (int i = 0; i < PUDDLE_LOBES; i++) {
    vec4 lobe = uPuddleLobes[i];
    if (lobe.z <= 0.0) continue;
    d = smoothUnion(d, ellipseSd(wp, lobe), 0.07);
  }
  d += 0.011 * noise(vec2(p.x * 5.0, p.y * 70.0) + uNoiseOffset.yx);
  return d + (9.0 * brush.drag) / uUnit;
}

float isletSd(vec2 p, Brush brush) {
  float d = 1e3;
  for (int i = 0; i < PUDDLE_ISLETS; i++) {
    vec4 lobe = uPuddleIslets[i];
    if (lobe.z <= 0.0) continue;
    d = min(d, ellipseSd(p, lobe));
  }
  return d + (5.0 * brush.feather + 3.0 * brush.drag) / uUnit;
}

float puddleDepthField(vec2 p) {
  float field = 0.0;
  for (int i = 0; i < PUDDLE_LOBES; i++) {
    vec4 lobe = uPuddleLobes[i];
    if (lobe.z <= 0.0) continue;
    vec2 q = (p - lobe.xy) / lobe.zw;
    field += exp(-dot(q, q) * 1.7) * clamp(lobe.w / 0.075, 0.3, 1.25);
  }
  return field;
}

vec3 puddlePigment(vec2 p, vec2 css, PaperSample paper, Brush brush, float stoneCover, Ripples rip, out float cover) {
  cover = 0.0;
  float body = puddleSd(p, brush);
  float sdPx = min(body, isletSd(p, brush)) * uUnit;
  if (sdPx > 40.0) return vec3(0.0);

  float below = p.y - uPuddleEdge.w;
  float damp = noise(p * 2.6 + uNoiseOffset.wx + 3.0);
  float wet = smoothstep(0.45, 0.6, uPuddleEdge.x + 0.8 * damp);
  Edge edge = washEdge(sdPx, wet, uPuddleEdge.z, paper, brush);
  cover = edge.cover;
  if (edge.cover <= 0.001) return vec3(0.0);
  vec2 lift = rip.shift / uUnit;

  float field = puddleDepthField(p);
  float depth = smoothstep(0.0, uPuddleTone.z, -body) * smoothstep(0.1, 0.85, field);
  float strokes = 1.0 + 0.36 * brush.drag + 0.12 * brush.bristle + 0.4 * brush.pool;
  float wash = uPuddleTone.x * strokes * (edge.cover + edge.rim * uPuddleEdge.y);

  float innerSd = (0.62 - field) * 70.0 + brush.drag * 34.0 + damp * 30.0;
  Edge inner = washEdge(innerSd, smoothstep(0.0, 0.25, damp), 0.45, paper, brush);
  float glaze = uPuddleTone.y * 0.2 * (inner.cover + 0.5 * inner.rim) * strokes;

  vec2 sky = skyField(vec2((p.x + lift.x) * 0.85, (below + lift.y + 0.1) * uReflection.y));
  glaze += uPuddleTone.y * uReflection.x * depth * ((sky.x - 0.5) * 0.3 - sky.y * 0.16);
  float reach = (p.x - uStoneFrame.x) / uStoneFrame.z;
  glaze += uPuddleTone.y * 0.12 * depth * smoothstep(-1.3, 0.1, reach);

  float unitPx = uStoneFrame.z * uUnit;
  float belowPx = max(below, 0.0) * uUnit;
  float ripple = uSky.w * (2.4 * brush.drag + brush.bristle);
  vec2 mirrored = vec2(p.x + ripple + lift.x, uPuddleEdge.w - max(below + lift.y, 0.0) / uReflection.w);
  float mirrorPx = max(outlineSd(stoneLocal(mirrored)) * unitPx + 9.0 * brush.feather, -below * uUnit);
  Edge mirror = washEdge(mirrorPx, smoothstep(0.1, 0.35, damp), 0.6, paper, brush);
  float fade = exp(-belowPx / (unitPx * 0.3));
  float scratch = crisp(0.34, brush.bristle - 0.6 * abs(brush.drag + 0.1), 0.03) * smoothstep(3.0, 9.0, belowPx);
  float reflected = uReflection.z * mix(0.6, 1.0, fade) * (mirror.cover + 0.35 * mirror.rim) * (1.0 + 0.5 * brush.drag) * (1.0 - 0.7 * scratch);
  float contact = uStoneTone.z * mirror.cover * exp(-belowPx / 6.0);
  glaze += (reflected + contact) * edge.cover;

  float amount = uPuddleTone.w * mix(0.5, 0.25, depth);
  float settle = granulate(paper, amount);
  vec3 k = max(wash, 0.0) * settle * uPigmentLight + tint(max(glaze, 0.0) * settle, 0.25 + 0.5 * brush.pool);

  float swell = clamp(rip.height, -1.0, 1.0);
  k *= (1.0 - 0.5 * max(swell, 0.0) + 0.6 * max(-swell, 0.0)) * (1.0 - 0.7 * rip.clear);
  float pooled = 0.5 + 0.5 * smoothstep(0.0, 0.8, 1.2 * paper.valley + 0.6 * max(brush.pool + 0.2, 0.0));
  k += tint((0.5 * rip.front * pooled + 0.4 * rip.rim) * settle, 0.35) * edge.cover;
  return k * (1.0 - smoothstep(0.4, 0.95, stoneCover) * 0.94);
}
