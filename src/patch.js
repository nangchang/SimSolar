// MeshStandardMaterial 셰이더를 여러 모듈이 함께 고칠 수 있게 onBeforeCompile 을 이어 붙인다.
// fn(shader) 는 shader.uniforms / vertexShader / fragmentShader 를 고친다. key 는 모듈마다 다른 문자열.
export function addPatch(material, key, fn) {
  const patches = (material.userData.patches ??= new Map())
  patches.set(key, fn)
  material.onBeforeCompile = (shader, renderer) => { for (const f of patches.values()) f(shader, renderer) }
  material.customProgramCacheKey = () => [...patches.keys()].join('|')
  material.needsUpdate = true
}
