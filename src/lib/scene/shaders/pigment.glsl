struct Edge {
  float cover;
  float rim;
};

Edge washEdge(float sdPx, float wet, float valley, float dryBrush, vec2 css, float salt) {
  float dry = 1.0 - wet;
  float feather = wet * (fbm3(css / 9.0 + salt) * 12.0 + fbm3(css / 34.0 + salt * 1.7) * 14.0);
  float soft = mix(1.1, 11.0, wet);
  float band = smoothstep(-16.0, 0.0, sdPx);
  float drag = noise(vec2(css.x / 42.0 + 0.08 * css.y, css.y / 2.3) + salt);
  float skip = dry * dryBrush * band * ((0.55 - valley) * 8.0 + max(drag, 0.0) * 11.0);
  float d = sdPx + feather + skip;
  Edge edge;
  edge.cover = 1.0 - smoothstep(-soft * 0.5, soft * 0.5, d);
  float rimDry = dry * exp(min(d, 0.0) / 2.4) * smoothstep(0.8, -0.6, d);
  float tide = wet * wet * 0.35 * exp(-abs(d - soft * 0.42) / 1.2);
  edge.rim = rimDry + tide;
  return edge;
}

float granulate(float density, PaperSample paper, float amount) {
  float settle = 1.0 + amount * ((paper.valley - 0.4) * 1.0 + paper.grain * 0.5);
  return density * max(settle, 0.0);
}

float pooling(vec2 css, float salt) {
  return fbm3(css / 140.0 + salt);
}

float dryBrushCoverage(float valley, float strength, float reach) {
  return mix(1.0, smoothstep(reach - 0.2, reach + 0.2, valley), strength);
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
