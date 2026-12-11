out vec4 fragColor;

bool insideBox(vec2 p, vec4 box) {
  return p.x >= box.x && p.y >= box.y && p.x <= box.z && p.y <= box.w;
}

vec3 linearToSrgb(vec3 color) {
  vec3 c = clamp(color, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

void main() {
  vec2 css = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y) / uDpr;
  vec2 p = css / uUnit;
  PaperSample paper = paperAt(css);
  vec3 k = vec3(0.0);
  float stoneCover = 0.0;
  if (insideBox(p, uStoneBounds)) k += stonePigment(p, css, paper, stoneCover);
  if (insideBox(p, uPuddleBounds)) k += puddlePigment(p, css, paper, stoneCover);
  k *= reserveMask(css, paper.valley);
  vec3 color = paperColor(paper, css) * exp(-k);
  fragColor = vec4(linearToSrgb(color), 1.0);
}
