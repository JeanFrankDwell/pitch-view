import { settings as s } from './src/config.mjs'
const headers = s.token
  ? { Authorization: 'Basic ' + Buffer.from('muse:' + s.token).toString('base64') }
  : {}
const r = await fetch('http://127.0.0.1:' + s.port + '/api/health', {
  headers,
  signal: AbortSignal.timeout(5000),
})
if (!r.ok) throw Error('Health status ' + r.status)
console.log(await r.json())
