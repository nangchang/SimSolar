// 탐사선 모형 public/probes/<이름>.glb 를 받아, 붙이는 순간 화면이 멈추지 않게 셰이더와 그림을 미리 준비한다.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { patchCraft } from './shading.js'

export function createCraft({ renderer, scene, camera, baseUrl }) {
  const files = new Map(), loader = new GLTFLoader()
  async function load(name) {
    const model = (await loader.loadAsync(`${baseUrl}${name}.glb`)).scene, materials = new Set()
    model.traverse(o => { if (o.isMesh) materials.add(o.material) })
    materials.forEach(patchCraft)
    await renderer.compileAsync(model, camera, scene)
    for (const map of new Set([...materials].flatMap(m => [m.map, m.normalMap]).filter(Boolean))) {
      await new Promise(requestAnimationFrame) // 화면 한 번에 한 장씩
      renderer.initTexture(map)
    }
    return model
  }
  // 두 대가 한 파일을 쓰므로(보이저, 파이어니어) 형상과 재질을 나눠 쓰는 복제본을 준다. 실패하면 다음에 고를 때 다시 받는다.
  return async name => {
    if (!files.has(name)) files.set(name, load(name))
    return (await files.get(name).catch(e => { files.delete(name); throw e })).clone()
  }
}
