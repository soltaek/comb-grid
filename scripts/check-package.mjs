// npm에 올릴 두 판을 설치한 것처럼 풀어서 써 본다.  node scripts/check-package.mjs  (먼저 build-package.mjs)
// 들어가면 안 되는 파일, 진입점, 그리기·정렬·고치기·디버그, React·Vue 부품, 스크립트 태그용 파일, 타입을 본다.
import assert from 'node:assert/strict'
import { execFileSync, execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
const SPECIFIERS = Object.keys(SOURCE.exports).filter((key) => typeof SOURCE.exports[key] === 'object').map((key) => key.replace('.', 'comb-grid'))

/** 설치한 쪽에서 도는 코드 (jsdom) */
const USE = `
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only' })
for (const name of Object.getOwnPropertyNames(dom.window)) if (!(name in globalThis)) Object.defineProperty(globalThis, name, { value: dom.window[name], configurable: true, writable: true })
for (const name of ['window', 'document', 'localStorage', 'sessionStorage', 'Event', 'MouseEvent', 'CustomEvent']) Object.defineProperty(globalThis, name, { value: dom.window[name], configurable: true, writable: true })
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }
globalThis.matchMedia = dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
globalThis.CSS ??= { escape: String }
globalThis.IS_REACT_ACT_ENVIRONMENT = true

for (const name of ${JSON.stringify(SPECIFIERS)}) assert.ok(Object.keys(await import(name)).length, name)
const { CombGrid } = await import('comb-grid')
const { debug } = await import('comb-grid/debug')
const host = () => document.body.appendChild(document.createElement('div'))
const columns = [{ key: 'id', title: 'No' }, { key: 'name', title: 'Name', editable: true }]
const rows = () => [{ id: 1, name: 'b' }, { id: 2, name: 'a' }]
const cells = (el) => [...el.querySelectorAll('tbody tr[data-key]')].map((tr) => tr.dataset.key).join()

const box = host()
const grid = new CombGrid(box, { rowKey: 'id', rows: rows(), columns, settings: false, sortMode: 'client', plugins: [debug()] })
assert.equal(cells(box), '1,2')
grid.setSort([{ key: 'name', direction: 'ASC' }])
assert.equal(cells(box), '2,1')
grid.setCellText({ rowKey: '1', colKey: 'name' }, 'edited')
assert.equal(grid.getRows()[0].name, 'edited')
grid.undo()
assert.equal(grid.getRows()[0].name, 'b')
assert.ok(grid.hasPlugin('debug'))
grid.destroy()

// 진입점이 본체를 나눠 쓰는지: 부품이 만든 그리드도 같은 CombGrid
const React = await import('react')
const { createRoot } = await import('react-dom/client')
const { CombGrid: ReactGrid } = await import('comb-grid/react')
const reactBox = host()
let made
await React.act(async () => createRoot(reactBox).render(React.createElement(ReactGrid, { rowKey: 'id', rows: rows(), columns, settings: false, gridRef: (x) => { made ??= x } })))
assert.equal(cells(reactBox), '1,2')
assert.ok(made instanceof CombGrid)
const { createApp, h } = await import('vue')
const { CombGrid: VueGrid } = await import('comb-grid/vue')
const vueBox = host()
createApp({ render: () => h(VueGrid, { rowKey: 'id', rows: rows(), columns, settings: false }) }).mount(vueBox)
assert.equal(cells(vueBox), '1,2')

// 슬라이서 부품의 SlicerSet은 따로 불러온 것과 같은 클래스
const { SlicerSet } = await import('comb-grid/slicer')
assert.equal((await import('comb-grid/slicer/react')).SlicerSet, SlicerSet)
assert.equal((await import('comb-grid/slicer/vue')).SlicerSet, SlicerSet)

// 스크립트 태그용 파일
dom.window.ResizeObserver = globalThis.ResizeObserver
dom.window.eval(readFileSync(new URL('./node_modules/comb-grid/dist/comb-grid.iife.min.js', import.meta.url), 'utf8'))
dom.window.eval(readFileSync(new URL('./node_modules/comb-grid/dist/comb-grid.debug.iife.js', import.meta.url), 'utf8'))
const scriptBox = host()
new dom.window.CombGrid(scriptBox, { rowKey: 'id', rows: rows(), columns, settings: false, plugins: [dom.window.CombGridDebug.debug()] })
assert.equal(cells(scriptBox), '1,2')

// 편집 모드: 불러온 것과 스크립트 태그용 파일
dom.window.eval(readFileSync(new URL('./node_modules/comb-grid/dist/comb-grid.edit.iife.js', import.meta.url), 'utf8'))
for (const [Grid, entry] of [[CombGrid, await import('comb-grid/edit')], [dom.window.CombGrid, dom.window.CombGridEdit]]) {
  const saved = []
  const editGrid = new Grid(host(), { rowKey: 'id', rows: rows(), columns, settings: false, plugins: [entry.edit({ onSave: (changes) => { saved.push(changes) } })] })
  const mode = entry.editOf(editGrid)
  assert.ok(mode.start())
  editGrid.setCellText({ rowKey: '1', colKey: 'name' }, 'edited')
  assert.ok(await mode.save())
  assert.equal(saved[0].modified[0].cells[0].oldValue, 'b')
  assert.equal(saved[0].modified[0].cells[0].value, 'edited')
}
process.exit(0)
`

/** 타입을 쓰는 쪽 */
const TYPED = `
import { CombGrid, type CombGridColumn, type CombGridOptions } from 'comb-grid'
import { CombGrid as ReactGrid } from 'comb-grid/react'
import { CombGrid as VueGrid } from 'comb-grid/vue'
import { debug } from 'comb-grid/debug'
import { edit, editOf, type EditChanges } from 'comb-grid/edit'
interface Row { id: number; name: string }
const columns: CombGridColumn<Row>[] = [{ key: 'name', title: 'Name', value: (row) => row.name.toUpperCase() }]
const options: CombGridOptions<Row> = { rowKey: 'id', rows: [], columns, plugins: [debug()] }
new CombGrid<Row>(document.body, options)
const save = async (changes: EditChanges<Row>) => changes.modified.every((m) => m.row.name !== m.oldRow.name)
const editing = new CombGrid<Row>(document.body, { ...options, plugins: [debug(), edit<Row>({ rowEdit: true, onSave: save })], onRowsRemove: (rows) => rows.every((r) => !r.isNew) })
editOf(editing)?.start()
// @ts-expect-error 없는 옵션
const wrong: CombGridOptions<Row> = { ...options, sortMode: 'nothing' }
export { ReactGrid, VueGrid, wrong }
`

for (const name of ['latest', 'debug']) {
  const _isDebug = name === 'debug'
  const _pack = JSON.parse(execSync('npm pack --json', { cwd: join(ROOT, 'package', name), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
  const _info = Array.isArray(_pack) ? _pack[0] : Object.values(_pack)[0]
  // 저장소의 node_modules(react·vue·jsdom)를 위 폴더로 찾게 package/ 안에 푼다
  const _app = join(ROOT, 'package', `check-${name}`)
  const _installed = join(_app, 'node_modules', 'comb-grid')
  rmSync(_app, { recursive: true, force: true })
  mkdirSync(_installed, { recursive: true })
  // 파일 이름만 넘긴다: 윈도우의 tar는 드라이브 글자(C:)를 다른 컴퓨터 이름으로 읽는다
  renameSync(join(ROOT, 'package', name, _info.filename), join(_installed, 'package.tgz'))
  execFileSync('tar', ['-xzf', 'package.tgz', '--strip-components=1'], { cwd: _installed })
  rmSync(join(_installed, 'package.tgz'))

  const _paths = _info.files.map((f) => f.path)
  const _manifest = JSON.parse(readFileSync(join(_installed, 'package.json'), 'utf8'))
  assert.equal(_manifest.version, SOURCE.version + (_isDebug ? '-debug.0' : ''))
  assert.deepEqual(_manifest.repository, SOURCE.repository)
  for (const target of Object.values(_manifest.exports).flatMap((e) => (typeof e === 'string' ? [e] : Object.values(e)))) assert.ok(existsSync(join(_installed, target)), target)
  assert.equal(_paths.some((path) => /\.map$|^src\//.test(path)), _isDebug, '소스맵·원본은 debug 판에만')
  assert.ok(!_paths.some((path) => /^(docs|test|scripts|examples)\/|\.tgz$|tsconfig/.test(path)), '올리지 않을 파일')
  assert.ok(_paths.includes('CHANGELOG.md'), '바뀐 내역')
  assert.match(readFileSync(join(_installed, 'dist/core/types.d.ts'), 'utf8'), /\/\*\*/, '타입 설명')
  if (_isDebug) {
    const _map = JSON.parse(readFileSync(join(_installed, 'dist/CombGrid.js.map'), 'utf8'))
    assert.ok(existsSync(join(_installed, 'dist', _map.sourceRoot ?? '', _map.sources[0])), '소스맵이 가리키는 원본')
  } else {
    assert.ok(_info.size < 560 * 1024, `기본 판이 너무 큼: ${_info.size}`)
    // 줄여도 단추 규칙의 우선순위가 그대로인지
    assert.match(readFileSync(join(_installed, 'dist/comb-grid.css'), 'utf8'), /:not\(\.cg-x\.cg-x\.cg-x\)/)
    // react·vue가 섞여 들어가지 않았는지
    for (const file of readdirSync(join(_installed, 'dist'), { recursive: true }).filter((f) => f.endsWith('.js'))) assert.ok(!/react\.dev\/errors|__VUE_/.test(readFileSync(join(_installed, 'dist', file), 'utf8')), file)
  }

  writeFileSync(join(_app, 'package.json'), '{ "type": "module", "private": true }')
  writeFileSync(join(_app, 'use.mjs'), USE)
  execFileSync(process.execPath, ['use.mjs'], { cwd: _app, stdio: 'inherit' })
  writeFileSync(join(_app, 'typed.ts'), TYPED)
  for (const [module, moduleResolution] of [['esnext', 'bundler'], ['nodenext', 'nodenext']]) {
    writeFileSync(join(_app, 'tsconfig.json'), JSON.stringify({ compilerOptions: { target: 'es2022', lib: ['ES2022', 'DOM', 'DOM.Iterable'], module, moduleResolution, strict: true, noEmit: true, skipLibCheck: false, types: [] }, files: ['typed.ts'] }))
    execFileSync(process.execPath, [join(ROOT, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json'], { cwd: _app, stdio: 'inherit' })
  }
  rmSync(_app, { recursive: true })
  console.log(`ok ${_info.id}: ${_info.files.length} files, ${Math.round(_info.size / 1024)} KB packed, ${Math.round(_info.unpackedSize / 1024)} KB unpacked`)
}
