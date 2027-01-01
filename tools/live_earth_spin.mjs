// 실시간 지구의 바다를 평년의 바람으로 150년 돌려 출발 상태를 만든다. tools/live_earth.py 가 부른다: node tools/live_earth_spin.mjs <임시 폴더>
import { readFileSync, writeFileSync } from 'node:fs'
import { createSea } from '../src/live/earth/sea.js'

const dir = process.argv[2], file = name => { const b = readFileSync(`${dir}/${name}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }
const head = JSON.parse(readFileSync(`${dir}/sea.json`)), n = head.nx * head.ny, pull = new Float32Array(file('pull.bin'))
const sea = createSea(head, { wet: new Uint8Array(file('wet.bin')), tx: pull.subarray(0, n), ty: pull.subarray(n) })
while (sea.days < 150 * 365) sea.step()
writeFileSync(`${dir}/spin.bin`, Buffer.concat([sea.h, sea.u, sea.v].map(a => Buffer.from(a.buffer))))
