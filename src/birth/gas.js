// 무너지는 구름, 기체 원반, 분출류를 시각에 맞춰 그린다. 탄생 모드와 본 화면의 옛 시대가 함께 쓴다.
import * as THREE from 'three'
import { CLOUD, DISK, cavity, envelope, gapOf, holeRadius, jet, snowLine, spread, starMass } from './model.js'
import { createCloud, createDisk, createJet } from './shaders.js'

const number = v => ({ value: v }), smooth = THREE.MathUtils.smoothstep
export const createBase = () => ({ uT: number(0), uTurn: number(0), uPx: number(1), uView: number(500), uPow: number(.5) })
export function createRandom(seed = 7) { return () => (seed = seed * 16807 % 2147483647) / 2147483647 }

export function createGas(random, base) {
  const cloudU = { ...base, uStart: number(CLOUD.start), uInflow: number(CLOUD.inflow), uRadius: number(CLOUD.radius), uCentrifugal: number(36.7), uEnvelope: number(1), uCavity: number(.5) }
  const diskU = { ...base, uSpread: number(1), uGas: number(0), uReach: number(60), uHole: number(0), uInner: number(1), uSnow: number(3), uJupiter: number(5.6), uGaps: { value: Array.from({ length: 5 }, () => new THREE.Vector3()) } }
  const jetU = { ...base, uJet: number(0), uCavity: number(.5), uLength: number(3000) }
  const cloud = createCloud(60000, random, cloudU), disk = createDisk(70000, random, diskU), outflow = createJet(9000, random, jetU)
  return {
    parts: [cloud, disk, outflow],
    // giants: 거대 행성마다 [태양 거리(AU), 지구질량]. 첫째가 목성이다
    update(t, giants, jetGain = 1) {
      cloudU.uEnvelope.value = envelope(t)
      cloudU.uCavity.value = jetU.uCavity.value = cavity(t)
      cloud.visible = t < CLOUD.fade
      jetU.uJet.value = jet(t) * jetGain
      outflow.visible = jet(t) > 0
      disk.visible = t > -.15 && t < DISK.outer + .3
      diskU.uSpread.value = spread(t)
      diskU.uGas.value = smooth(t, -.15, 0) * (1 - smooth(t, DISK.outer, DISK.outer + .3) * .7)
      diskU.uReach.value = t < 0 ? 18 * Math.cbrt(Math.max(starMass(t), .001) / .1) * 1.4 : 46 + 20 * Math.min(t, 4)
      diskU.uHole.value = holeRadius(t)
      diskU.uInner.value = 1 - smooth(t, DISK.inner, DISK.inner + .3)
      diskU.uSnow.value = snowLine(Math.max(t, 0))
      giants.forEach(([a, m], k) => diskU.uGaps.value[k].set(m > 1 ? a : 0, ...(m > 1 ? Object.values(gapOf(m, a)) : [1, 1])))
      diskU.uJupiter.value = giants[0][0]
    },
  }
}
