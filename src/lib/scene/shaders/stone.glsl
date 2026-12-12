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
  return s * sqrt(d) - 0.015;
}

float planeSide(int index, vec2 q, vec2 wobble) {
  float turn = float(index) * 2.4;
  return dot(uStonePlanes[index].xy, q) - uStonePlanes[index].z + uStonePlaneStyle[index].y * dot(wobble, vec2(cos(turn), sin(turn)));
}

Edge glazeEdge(int index, float side, float unitPx, vec2 wobble, float dryBrush, PaperSample paper, Brush brush) {
  float turn = float(index) * 1.9 + 0.7;
  float wet = smoothstep(0.4, 0.6, uStonePlaneStyle[index].x + 1.2 * dot(wobble, vec2(sin(turn), cos(turn))));
  return washEdge(-side * unitPx + 14.0 * brush.feather, wet, dryBrush, paper, brush);
}

vec4 stonePigment(vec2 p, vec2 css, PaperSample paper, Brush brush) {
  vec2 q = stoneLocal(p);
  float unitPx = uStoneFrame.z * uUnit;
  vec2 low = vec2(noise(q * 1.7 + uNoiseOffset.zx), noise(q * 1.7 + uNoiseOffset.wy + 31.0));
  float mid = noise(q * 5.5 + uNoiseOffset.xy);
  vec2 wobble = low + 0.55 * vec2(mid, -mid);
  float sd = outlineSd(q) + 0.02 * mid;
  float crown = smoothstep(0.45, 0.8, q.y);
  float sdPx = sd * unitPx + uStoneFrame.w * brush.feather * 5.0;
  Edge silhouette = washEdge(sdPx, 0.0, (0.08 + 0.3 * crown) * min(unitPx / 360.0, 1.0), paper, brush);
  float cover = silhouette.cover;
  if (cover <= 0.001) return vec4(0.0);

  float ridge = planeSide(0, q, wobble);
  float facet = planeSide(1, q, wobble);
  float foot = planeSide(2, q, wobble);
  float cap = planeSide(3, q, wobble);
  float flank = smoothMin(planeSide(4, q, wobble), -ridge, 0.1);
  float hollowSide = smoothMin(ridge, facet, 0.2);

  float strokeUnit = sqrt(unitPx * 360.0);
  vec2 s = (q + 0.08 * wobble * min(unitPx / 360.0, 1.0)) * strokeUnit;
  vec2 slopeAxis = vec2(0.95, 0.31);
  vec2 strokeAt = vec2(dot(s, slopeAxis), dot(s, vec2(-slopeAxis.y, slopeAxis.x)));
  float flake = noise(strokeAt * vec2(0.013, 0.06) + 5.0);
  float dab = noise(strokeAt * vec2(0.055, 0.19) + 17.0);

  Edge shade = glazeEdge(0, ridge, unitPx, wobble, 0.35, paper, brush);
  Edge hollow = glazeEdge(1, hollowSide, unitPx, wobble, 0.2, paper, brush);
  Edge footing = glazeEdge(2, foot, unitPx, wobble, 0.0, paper, brush);
  Edge capping = glazeEdge(3, cap, unitPx, wobble, 0.3, paper, brush);
  Edge flanking = glazeEdge(4, flank, unitPx, wobble, 0.2, paper, brush);

  float open = (1.0 - shade.cover) * (1.0 - capping.cover) * (1.0 - 0.3 * flanking.cover) * smoothstep(-2.0, -9.0, sdPx);
  float peak = 0.5 - paper.valley;
  float bare = crisp(0.13, 0.8 * flake + 0.5 * dab + 0.3 * peak + 0.35 * low.y, 0.025);
  float marks = smoothstep(-0.05, 0.4, dab + 0.6 * flake);

  float body = 1.0 + 0.16 * dab + 0.5 * brush.pool + 0.25 * mid + 0.2 * flake;
  float wash = uStoneTone.x * body * (1.0 - uStoneTone.y * open) * (1.0 - 0.75 * bare * open);
  float core = 1.0 + 0.5 * exp(-max(ridge, 0.0) / 0.13);
  float g0 = uStonePlanes[0].w * (shade.cover + 0.55 * shade.rim);
  float g1 = uStonePlanes[1].w * (hollow.cover + 0.4 * hollow.rim) * core;
  float g2 = uStonePlanes[2].w * footing.cover;
  float g3 = uStonePlanes[3].w * (capping.cover + 0.5 * capping.rim);
  float g4 = uStonePlanes[4].w * (flanking.cover + 0.4 * flanking.rim);
  float glaze = (g0 + g1 + g2 + g3 + g4) * body * (1.0 + 0.22 * marks);
  float heat = g0 * uStonePlaneStyle[0].z + g1 * uStonePlaneStyle[1].z + g2 * uStonePlaneStyle[2].z + g3 * uStonePlaneStyle[3].z + g4 * uStonePlaneStyle[4].z;
  float contact = uStoneTone.z * smoothstep(0.09, 0.0, q.y) * (0.8 + 0.8 * mid);

  float density = (wash + glaze + contact) * (cover + 0.3 * silhouette.rim);
  float warmth = clamp(0.3 + 0.5 * low.x + heat / max(glaze + wash, 0.05), 0.0, 1.0);
  float amount = mix(0.1, 0.22, smoothstep(0.15, 0.6, density));
  return vec4(tint(density * granulate(paper, amount), warmth), cover);
}
