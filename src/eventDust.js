// 장면 가까이에서만 보이는 입자. 천체 반지름 단위의 보기용 모형이고, 시간 막대를 되감아도 자리는 같다.
import { Color, MathUtils, Vector3 } from 'three'
import { createBase, createRandom } from './birth/gas.js'
import { createDust } from './birth/shaders.js'
import { BODY } from './bodies.js'
import { AHEAD, PAST } from './era.js'
import { IMPACT } from './past/clock.js'
import { probeSpan, probeState } from './probes.js'

const smooth = MathUtils.smoothstep
const ice = /* glsl */`
  // 한 무리의 파편이 안쪽부터 앞질러 퍼지며 적도면에 가라앉는다.
  float r = 1.19 + 1.12 * (0.35 * a.x + 0.65 * a.w);
  float lon = 1.8 + a.y * (0.04 + 0.96 * uPhase) + 5.5 * uT * pow(r, -1.5);
  float spread = 1.0 - uPhase;
  r = mix(1.72, r, smoothstep(0.0, 0.45, uPhase)) + 0.14 * spread * sin(lon + a.y);
  vec3 pos = r * along(lon) + vec3(0, a.z * (0.32 * spread * spread + 0.006), 0);
  float size = 0.015 + 0.033 * pow(a.w, 9.0);
  vHeat = a.x;
  vAlpha = 0.20 * uStrength * (0.55 + a.w) * (dot(pos, uLight) < 0.0 && length(cross(pos, uLight)) < 1.0 ? 0.12 : 1.0);`
const gather = /* glsl */`
  // 나선으로 안쪽에 떨어지는 가스와, 위성 주위의 작은 파편 무리.
  float life = fract(a.x + uT * (0.08 + 0.055 * a.w));
  float r = 1.0 + (1.0 - life) * (2.8 + a.w);
  float lon = a.y * 0.19 + 3.14159 * step(0.5, a.w) + 6.0 * life + 0.85 * uT + 0.4 * a.z;
  vec3 pos = r * along(lon) + vec3(0, a.z * r * 0.13, 0);
  float size = 0.066 + 0.14 * a.w;
  vHeat = life;
  vAlpha = 0.036 * uStrength * smoothstep(0.0, 0.23, life);
  if (uPhase > 0.0) {
    pos *= uPhase;
    size *= (uPhase > 4.0 ? 2.35 : 0.77) * uPhase;
    vAlpha *= 11.0;
  }`
const weather = /* glsl */`
  float f = fract(a.x + uT * (0.6 + 0.4 * a.w));
  bool rain = uPhase < 0.5;
  float lon = a.y + (rain ? 0.0 : uT * (0.55 + 0.1 * a.z));
  float y = a.z * 0.95;
  vec3 dir = sqrt(1.0 - y*y) * along(lon) + vec3(0,y,0);
  vec3 pos = dir * (1.0 + (rain ? 0.036 * (1.0 - f) : 0.018 * f));
  float size = rain ? 0.012 : 0.16 + 0.14 * a.w;
  float band = sin(5.0 * lon + 6.0 * y + 1.5 * sin(8.0*y) + uT);
  vHeat = rain ? 0.0 : 1.0;
  vAlpha = uStrength * max(0.0, dot(dir, uLight)) * smoothstep(0.1, 0.9, band) * (rain ? 0.68 : 0.031);`
const plume = /* glsl */`
  // +Y 는 상대 속도 반대쪽. 흩어진 조각과 뜨거운 기체가 뒤로 늘어진다.
  float f = fract(a.x + uT * (0.58 + 0.18 * a.w));
  bool gas = a.w > 0.18;
  float w = (uPhase + f * (0.34 + uStrength * 0.48)) * (0.7 + 0.3 * a.z);
  vec3 pos = w * along(a.y) + vec3(0, (5.0 * f * f - 0.34) * uPhase, 0);
  float size = gas ? uPhase * (0.5 + 0.9 * f) : 0.027;
  vHeat = (1.0 - f) * (gas ? 0.8 : 1.0);
  vAlpha = uStrength * (1.0 - f) * (gas ? 0.065 : 0.86);`

function particles(count, body, cold, hot) {
  const random = createRandom(417)
  const u = { ...createBase(), uPhase: { value: 0 }, uStrength: { value: 0 }, uLight: { value: new Vector3() } }
  return createDust(count, [['a', 4, () => [random(), random() * 6.283185, 2 * random() - 1, random()]]], u,
    `attribute vec4 a; uniform float uPhase, uStrength; uniform vec3 uLight; void main() { ${body}`,
    `gl_FragColor = vec4(mix(vec3(${cold}), vec3(${hot}), vHeat), soft * vAlpha);`, true)
}
// GLB의 금속 부품과 접시를 상대풍에 따라 분리한다. 자세와 가열·분해는 관측 영상이 아닌 상상도다.
const hotMetal = new Color(1.9, .32, .035)
export function cassiniParts(model) {
  const parts = [], materials = new Map()
  model.traverse(m => {
    if (!m.isMesh) return
    parts.push({ m, position: m.position.clone(), scale: m.scale.clone(), rotation: m.rotation.clone() })
    materials.set(m.material, m.material.emissive.clone())
  })
  return (left, wind) => {
    const heat = 1 - smooth(left, 3, 48)
    for (const [material, cold] of materials) material.emissive.copy(cold).lerp(hotMetal, heat * heat)
    parts.forEach(({ m, position, scale, rotation }, i) => {
      const broken = 1 - smooth(left, 0, 10 + i * 1.3)
      m.position.copy(position).addScaledVector(wind, broken * (.08 + i * .085))
      m.position.x += .16 * broken * Math.sin(i * 4)
      m.rotation.copy(rotation)
      m.rotation.z += broken * (i % 2 ? -1 : 1) * 2.2
      m.scale.copy(scale).multiplyScalar(1 - broken ** 3)
    })
  }
}
const up = new Vector3(0, 1, 0)
export function createEventDust(items) {
  const clouds = new Map()
  return (era, t, ms, px, view) => {
    for (const list of clouds.values()) for (const p of Object.values(list)) p.visible = false
    const seconds = era?.secondsAt(t)
    function show(id, type, strength, phase, time = seconds) {
      const it = items[id]
      if (!it.here || strength <= 0 || it.screen.r * Math.max(phase, 1) < (type === gather ? 1 : 2)) return
      // 지구는 과거의 비와 미래의 유출 기체에 서로 다른 셰이더를 쓴다.
      if (!clouds.has(type)) clouds.set(type, {})
      const p = clouds.get(type)[id] ??= type === ice ? particles(16000, ice, '.46,.56,.74', '1.,.91,.71')
        : type === gather ? particles(id === 'jupiter' ? 8600 : 950, gather, '.26,.22,.21', '1.,.57,.24')
        : type === weather ? particles(6500, weather, '.48,.73,1.', '.94,.42,.12') : particles(1800, plume, '.56,.046,.003', '1.8,.78,.23')
      if (!p.parent) it.group.add(p)
      p.visible = true
      p.scale.setScalar(it.r)
      if (type === ice || type === weather) p.quaternion.copy(it.spin.quaternion)
      const u = p.material.uniforms
      u.uPx.value = px; u.uView.value = view; u.uT.value = time
      u.uPhase.value = phase; u.uStrength.value = strength
      if (it.sun) u.uLight.value.copy(it.sun.value)
      return p
    }
    if (era === PAST) {
      if (t >= 4400 && t < 4410) {
        const f = (t - 4400) / 10
        show('saturn', ice, smooth(f, 0, .12) * (1 - smooth(f, .52, 1)), f, f * 7)
      }
      if (t < 4) show('jupiter', gather, smooth(t, .1, .23) * (1 - smooth(t, 3.6, 4)), 0)
      if (t >= 4 && t < 9) for (const id of ['io', 'europa', 'ganymede', 'callisto', 'charon']) {
        const m = PAST.massAt(id, t)
        // 원시 목성은 지금의 두 배로 커서 그 위성은 한 화소보다 작다. 주변의 파편까지 함께 그린다.
        if (m > 0 && m < 1) {
          const extent = id === 'charon' ? .68 : 5.2
          show(id, gather, smooth(m, 0, .05) * (1 - smooth(m, .45, 1)), extent / PAST.sizeAt(id, t))
        }
      }
      if (t > IMPACT + 1 && t < IMPACT + 8) show('earth', weather, smooth(t, IMPACT + 1, IMPACT + 3) * (1 - smooth(t, IMPACT + 5, IMPACT + 8)), 0)
      if (t > 800 && t < 1300) show('mars', weather, smooth(t, 800, 1000) * (1 - smooth(t, 1050, 1300)), 1)
    } else if (era === AHEAD) {
      for (const id of ['mercury', 'venus', 'earth']) {
        const left = era.secondsAt(era.goneAt(id)) - seconds
        if (left < 0 || left > 3.5) continue
        const p = show(id, plume, 1 - smooth(left, .85, 3.5), 1)
        if (p) {
          const out = items[id].group.position.clone().sub(items.sun.group.position).normalize()
          p.quaternion.setFromUnitVectors(up, out.clone().cross(up).addScaledVector(out, .58).normalize())
        }
      }
    } else if (items.cassini.here && ms >= BODY.cassini.events.at(-1).ms) {
      const left = (probeSpan('cassini').endMs - ms) / 1000, heat = 1 - smooth(left, 5, 55)
      const p = show('cassini', plume, heat, .24, -left / 10)
      const [x, y, z] = probeState('cassini', ms).near.vel
      const wind = new Vector3(-x, -z, y).normalize()
      p?.quaternion.setFromUnitVectors(up, wind)
      items.cassini.entry?.(left, wind.applyQuaternion(items.cassini.spin.quaternion.clone().invert()))
    } else if (items.cassini.here) items.cassini.entry?.(Infinity, up)
  }
}
