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
  bool onStone = insideBox(p, uStoneBounds);
  bool onPuddle = insideBox(p, uPuddleBounds);
  bool touched = dropsTouch(css);
  if (onStone || onPuddle || touched) {
    Brush brush = brushAt(css);
    Ripples rip = Ripples(vec2(0.0), 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
    if (touched) rip = ripplesAt(css, paper, brush);
    float stoneCover = 0.0;
    float waterCover = 0.0;
    if (onStone) {
      vec4 stone = stonePigment(p, css, paper, brush);
      k += stone.rgb;
      stoneCover = stone.a;
    }
    if (onPuddle) {
      Brush wet = brush;
      if (rip.energy > 0.0004) wet = brushAt(css + rip.shift * 0.4);
      k += puddlePigment(p, css, paper, wet, stoneCover, rip, waterCover);
    }
    if (touched) k += markPigment(rip, paper) * (1.0 - waterCover) * (1.0 - stoneCover);
    k *= reserveMask(css, paper.valley);
  }
  vec3 color = paperColor(paper, css) * exp(-k);
  fragColor = vec4(linearToSrgb(color), 1.0);
}
