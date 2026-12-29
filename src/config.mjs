import path from 'node:path'
function number(name, fallback, min, max) {
  const n = Number(process.env[name] || fallback)
  if (!Number.isInteger(n) || n < min || n > max) throw Error('Invalid ' + name)
  return n
}
export const settings = {
  host: process.env.HOST || '127.0.0.1',
  port: number('PORT', 4188, 1, 65535),
  interval: number('SYNC_MINUTES', 5, 2, 120),
  data: path.resolve(process.env.DATA_DIR || '.'),
  allowed: (process.env.ALLOWED_HOSTS || '')
    .split(',')
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean),
  token: process.env.VIEW_TOKEN || '',
}
