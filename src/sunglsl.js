// 본 화면의 태양(sun.js)과 실시간 태양(live/sun/look.js)이 함께 쓰는 셰이더 조각
export const NOISE = /* glsl */`vec3 hash3(vec3 c) {
  uvec3 v = uvec3(ivec3(c)) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3(v) / 4294967296.0;
}
float noise(vec3 p) {
  vec3 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(0, 1);
  return mix(mix(mix(hash3(i).x, hash3(i + e.yxx).x, f.x), mix(hash3(i + e.xyx).x, hash3(i + e.yyx).x, f.x), f.y),
             mix(mix(hash3(i + e.xxy).x, hash3(i + e.yxy).x, f.x), mix(hash3(i + e.xyy).x, hash3(i + e.yyy).x, f.x), f.y), f.z);
}
`
export const DRIFT = /* glsl */`// 차등 자전(reference/README.md 12번): 카링턴 좌표에 대한 하루 이동각(라디안)
float drift(float sinLat) { float s = sinLat * sinLat; return radians(14.42 - 2.00 * s - 2.09 * s * s - 14.1844); }
`
// uPhase.x: 0~1 로 되감은 시각(40분 주기)
export const GRANULES = /* glsl */`// 쌀알무늬: 세포마다 크기와 위치가 5~10분 주기로 변하는 보로노이 무늬. 1.0 이 평균 밝기.
float granules(vec3 p) {
  p += 0.3 * (vec3(noise(p * 2.3), noise(p * 2.3 + 31.0), noise(p * 2.3 + 67.0)) - 0.5);
  vec3 c = floor(p), f = p - c; float a = 9.0, b = 9.0, tone = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(x, y, z), h = hash3(c + o), h2 = hash3(c + o + 77.0);
    vec3 r = o + 0.5 + 0.38 * sin(PI2 * (h + uPhase.x * floor(4.0 + 5.0 * h2))) - f;
    float d = dot(r, r) + 0.22 * sin(PI2 * (h2.x + uPhase.x * floor(4.0 + 5.0 * h.y)));
    if (d < a) { b = a; a = d; tone = h2.y; } else b = min(b, d);
  }
  return 0.83 + 0.24 * smoothstep(-0.12, 0.45, b - a) + 0.12 * (tone - 0.5) + 0.1 * (0.35 - a);
}
`
// 여기까지의 색은 화면용 값이다. 선형으로 바꾼 뒤 렌더러가 정한 출력 색공간으로 넘긴다.
export const OUT = /* glsl */`
  gl_FragColor = sRGBTransferEOTF(clamp(gl_FragColor, 0.0, 1.0));
  #include <colorspace_fragment>
`
