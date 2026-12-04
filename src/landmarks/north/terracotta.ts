/** The red terracotta of the chemistry buildings (Latimer and Hildebrand Halls): square tiles with a raised cross, and above
 * `screen` metres the same tiles pierced, as the railing round the roof. Pimentel Hall has its own, laid round an oval. */
export const TERRACOTTA = 0xa45a49;
export const crossTiles = (size: number, screen: number): string => /* glsl */ `
  if (abs(vLmNormal.y) < 0.5) {
    vec2 c = vec2(ps, py) / ${size.toFixed(3)}, f = fract(c) - 0.5, a = abs(f), id = floor(c);
    float fine = 1.0 - smoothstep(0.06, 0.24, px / ${size.toFixed(3)}), far = 1.0 - smoothstep(0.25, 0.9, px / ${size.toFixed(3)});
    float d = min(max(a.x, a.y * 1.75), max(a.y, a.x * 1.75)), line = 1.0 - smoothstep(0.02, 0.055, abs(d - 0.36)), joint = smoothstep(0.455, 0.49, max(a.x, a.y));
    float lit = 1.0 + (f.y > 0.06 ? 0.4 : -0.42) * line + 0.09 * step(d, 0.36);
    float tile = mix(1.0, 0.9 + 0.2 * wHash12(id + 3.0), far) * mix(1.0, lit * (1.0 - 0.42 * joint), fine) * mix(1.0, 0.94, far - fine * far);
    float hole = mix(0.62, 1.0 - 0.8 * step(d, 0.31) * (1.0 - step(max(a.x, a.y), 0.07)), fine);
    diffuseColor.rgb *= py > ${screen.toFixed(2)} ? hole : tile;
  }
`;
