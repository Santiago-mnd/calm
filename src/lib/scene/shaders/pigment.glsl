struct Brush {
  float drag;
  float bristle;
  float feather;
  float pool;
};

struct Edge {
  float cover;
  float rim;
};

Brush brushAt(vec2 css) {
  Brush brush;
  brush.pool = noise(css / 150.0 + uNoiseOffset.xw);
  brush.feather = 0.65 * noise(css / 27.0 + uNoiseOffset.xz) + 0.35 * noise(css / 8.0 + uNoiseOffset.wy);
  float sway = css.y + 30.0 * brush.pool + 2.5 * brush.feather;
  brush.drag = noise(vec2(css.x / 150.0, sway / 7.0) + uNoiseOffset.zw);
  brush.bristle = noise(vec2(css.x / 60.0, sway / 3.0) + uNoiseOffset.yx);
  return brush;
}

Edge washEdge(float sdPx, float wet, float dryBrush, PaperSample paper, Brush brush) {
  float dry = 1.0 - wet;
  float peak = 0.5 - paper.valley;
  float patchy = smoothstep(-0.25, 0.2, brush.pool + 0.6 * brush.feather);
  float skip = dry * (peak * 2.0 + dryBrush * patchy * (max(brush.bristle, 0.0) * 16.0 + max(brush.drag, 0.0) * 18.0 + peak * 5.0));
  float d = sdPx + wet * brush.feather * 22.0 + skip;
  float soft = mix(0.85, 7.0, wet * wet);
  float width = max(soft, min(fwidth(d) * 0.7, 5.0));
  Edge edge;
  edge.cover = 1.0 - smoothstep(-width, width, d);
  edge.rim = dry * edge.cover * exp(min(d, 0.0) / 2.8) * (0.7 + 1.2 * max(brush.pool + 0.2, 0.0));
  return edge;
}

float granulate(PaperSample paper, float amount) {
  return max(1.0 + amount * ((paper.valley - 0.42) * 1.2 + paper.grain * 0.5), 0.0);
}

float rectDistance(vec2 point, vec4 rect) {
  vec2 center = (rect.xy + rect.zw) * 0.5;
  vec2 half_ = (rect.zw - rect.xy) * 0.5;
  vec2 q = abs(point - center) - half_;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}

float reserveMask(vec2 css, float valley) {
  float mask = 1.0;
  for (int i = 0; i < RESERVES; i++) {
    if (i >= uReserveCount) break;
    float d = rectDistance(css, uReserves[i]) + (valley - 0.5) * 5.0;
    mask *= smoothstep(0.0, 9.0, d);
  }
  return mask;
}

vec3 tint(float density, float warmth) {
  return density * mix(uPigmentDeep, uPigmentWarm, warmth);
}
