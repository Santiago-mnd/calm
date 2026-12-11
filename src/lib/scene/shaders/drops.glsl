struct Ripples {
  vec2 shift;
  float height;
  float front;
  float clear;
  float rim;
  float mark;
  float markRim;
  float energy;
};

float dropScale() {
  return uStoneFrame.z * uUnit;
}

float dropSquash() {
  return max(uReflection.w, 0.2);
}

bool dropsTouch(vec2 css) {
  float scale = dropScale();
  float squash = dropSquash();
  for (int i = 0; i < DROPS; i++) {
    if (i >= uDropCount) break;
    vec4 at = uDropAt[i];
    vec4 shape = uDropShape[i];
    vec2 d = css - at.xy * uUnit;
    float dist = length(vec2(d.x, d.y / squash));
    float reach = max(max(at.z + 0.13, shape.x + 0.045), shape.z + 0.045) * scale;
    bool alive = at.w > 0.0004 || shape.y > 0.002 || shape.w > 0.002;
    if (alive && dist < reach) return true;
  }
  return false;
}

Ripples ripplesAt(vec2 css, PaperSample paper, Brush brush) {
  Ripples r = Ripples(vec2(0.0), 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  float scale = dropScale();
  float squash = dropSquash();
  float lambda = 0.05 * scale;
  float lineBase = 0.0075 * scale + 0.8;
  float lineWidth = lineBase * (1.0 + 0.55 * brush.drag);
  float jitter = brush.feather * 0.022 * scale;
  for (int i = 0; i < DROPS; i++) {
    if (i >= uDropCount) break;
    vec4 at = uDropAt[i];
    vec4 shape = uDropShape[i];
    vec2 d = css - at.xy * uUnit;
    vec2 ds = vec2(d.x, d.y / squash);
    float dist = length(ds);

    float u = dist - at.z * scale + jitter;
    if (at.w > 0.0004 && u < 2.5 * lambda && u > -4.0 * lambda) {
      float w = (u < 0.0 ? 0.8 : 0.5) * lambda;
      float env = exp(-(u * u) / (w * w));
      float phase = 6.2831853 * u / lambda;
      float c = cos(phase);
      float s = sin(phase);
      float slope = at.w * env * (-s * 6.2831853 / lambda - 2.0 * u / (w * w) * c);
      vec2 n = ds / max(dist, 1.0);
      r.shift += n * vec2(1.0, squash) * slope * (0.09 * scale);
      r.height += at.w * env * c;
      float ul = u + 0.2 * lambda;
      float side = mix(0.12, 1.0, smoothstep(-0.5, 0.7, n.y));
      r.front += at.w * side * exp(-(ul * ul) / (lineWidth * lineWidth));
      r.energy += at.w * env;
    }

    float bloomPx = shape.x * scale;
    if (shape.y > 0.002 && dist < bloomPx + 0.045 * scale) {
      float sd = dist - bloomPx + brush.feather * 0.03 * scale + brush.drag * 0.008 * scale;
      Edge e = washEdge(sd, 0.6, 0.12, paper, brush);
      r.clear += shape.y * e.cover;
      r.rim += shape.y * e.rim * (1.0 + 2.5 * smoothstep(0.03 * scale, 0.0, bloomPx));
    }

    float markPx = shape.z * scale;
    if (shape.w > 0.002 && dist < markPx + 0.045 * scale) {
      float sd = dist - markPx + brush.feather * 0.012 * scale;
      Edge e = washEdge(sd, 0.8, 0.2, paper, brush);
      r.mark += shape.w * e.cover;
      r.markRim += shape.w * e.rim;
    }
  }
  r.clear = min(r.clear, 1.0);
  return r;
}

vec3 markPigment(Ripples rip, PaperSample paper) {
  float density = 0.075 * rip.mark + 0.06 * rip.markRim;
  return density * granulate(paper, 0.5) * uPigmentLight;
}
