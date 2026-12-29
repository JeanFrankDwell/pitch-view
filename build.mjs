import fs from 'node:fs'
const read = (f) => fs.readFileSync(f, 'utf8')
const src = read('src/handler.mjs')
const parse = Function(src.split('let cache')[0] + ';return parse')()
if (process.argv[2]) {
  let data = parse(JSON.parse(read(process.argv[2])))
  data.at = fs.statSync(process.argv[2]).mtimeMs
  fs.writeFileSync('fixtures/snapshot.json', JSON.stringify(data))
}
const page = read('web/index.html')
  .replace('APP_CODE', () => read('web/app.js'))
  .replace('APP_STYLE', () => read('web/styles.css'))
  .replace('ENGINE_CODE', () => read('src/engine.mjs').replaceAll('export ', ''))
  .replace('PANEL_CODE', () => read('web/panel.js'))
  .replace('REVIEW_CODE', () => read('web/review.js'))
  .replace('LAB_CODE', () => read('web/lab.js'))
  .replace('/* LAB_STYLE */', () => read('web/lab.css'))
  .replace('SEED_DATA', () => read('fixtures/snapshot.json').replaceAll('<', '\\u003c'))
fs.mkdirSync('dist/server', { recursive: true })

fs.writeFileSync('dist/server/index.js', src + '\nconst PAGE=' + JSON.stringify(page))
