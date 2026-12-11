vec2 skyField(vec2 s) {
  vec2 q = vec2(s.x / uSky.z, s.y);
  float warp = noise(q * 1.4 + uSkyOffset);
  float body = fbm3(q * 2.4 + vec2(warp, -warp) * 1.6 + uSkyOffset * 0.5);
  float masses = 0.0;
  for (int i = 0; i < SKY_MASSES; i++) {
    vec4 mass = uSkyMasses[i];
    vec2 d = (s - mass.xy) * vec2(1.6 / uSky.z, 1.0);
    masses += mass.w * exp(-dot(d, d) / (mass.z * mass.z));
  }
  float density = clamp(uSky.x + 0.8 * body + 0.3 * masses - 0.15, 0.0, 1.0);
  float light = uSky.y * pow(1.0 - density, 1.4);
  return vec2(density, light);
}
