// 화면 확인용: 화면 없는 크롬으로 페이지를 열고 window.__ready 를 기다린 뒤 저장한다.
// 사용: node tools/shot.mjs <url> <out.png> [--size 1280x720] [--wait ms] [--eval "js"] [--before "js"] [--timeout ms]
// --before 는 페이지가 시작하기 전에, --eval 은 준비된 뒤 실행하고 결과를 JSON으로 출력한다. 콘솔 오류가 있으면 종료 코드 1.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const [url, out, ...rest] = process.argv.slice(2)
const opt = (k, d) => { const i = rest.indexOf('--' + k); return i < 0 ? d : rest[i + 1] }
const [w, h] = opt('size', '1280x720').split('x').map(Number)
const timeout = +opt('timeout', 40000)
const sleep = ms => new Promise(r => setTimeout(r, ms))
const dir = mkdtempSync(join(tmpdir(), 'simshot-'))
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--use-angle=metal', '--remote-debugging-port=0', `--user-data-dir=${dir}`,
  '--no-first-run', '--hide-scrollbars', `--window-size=${w},${h}`, 'about:blank'])
let code = 0
try {
  const ws = await new Promise((ok, no) => {
    let s = ''
    chrome.stderr.on('data', d => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) ok(m[0]) })
    setTimeout(() => no(new Error('크롬이 시작되지 않음')), 15000)
  })
  const port = new URL(ws).port
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page')
  const sock = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise(r => { sock.onopen = r })
  let id = 0; const wait = new Map(); const errors = []
  sock.onmessage = e => {
    const m = JSON.parse(e.data)
    if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id) }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text)
    else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) errors.push(m.params.type + ': ' + m.params.args.map(a => a.value ?? a.description).join(' '))
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text + ' ' + (m.params.entry.url ?? ''))
  }
  const send = (method, params = {}) => new Promise(r => { wait.set(++id, r); sock.send(JSON.stringify({ id, method, params })) })
  const evaluate = async js => (await send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true })).result
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
  // 개발 서버의 새로고침 신호를 막는다. 다른 곳에서 파일을 저장하면 측정 중에 페이지가 다시 열리기 때문이다.
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.WebSocket = class { addEventListener() {} send() {} close() {} }' })
  if (opt('before')) await send('Page.addScriptToEvaluateOnNewDocument', { source: opt('before') })
  await send('Page.navigate', { url })
  const t0 = Date.now()
  while ((await evaluate('window.__ready === true'))?.result?.value !== true) {
    if (Date.now() - t0 > timeout) { errors.push(`시간 초과: window.__ready 가 ${timeout}ms 안에 true 가 되지 않음`); break }
    await sleep(100)
  }
  await sleep(+opt('wait', 300))
  if (opt('eval')) { const r = await evaluate(opt('eval')); console.log(JSON.stringify(r?.result?.value ?? r?.exceptionDetails ?? null)) }
  const shot = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(out, Buffer.from(shot.result.data, 'base64'))
  if (errors.length) { console.error(errors.join('\n')); code = 1 }
  sock.close()
} finally {
  const gone = new Promise(r => chrome.on('exit', r)); chrome.kill(); await gone
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
process.exit(code)
