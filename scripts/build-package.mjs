// npm에 올릴 폴더 두 개를 만든다.  node scripts/build-package.mjs
//   package/latest  기본 판: 압축한 JS·CSS, 타입 (버전 x.y.z)
//   package/debug   전부 담은 판: 압축 안 한 JS, 주석, 소스맵, TS 원본 (버전 x.y.z-debug.0, 태그 debug)
// 두 판은 진입점(exports)과 기능이 같다. 개발 중에 쓰는 dist/는 건드리지 않는다.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'
import { buildCss } from './build-css.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'package')
const SOURCE = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
const TSC = join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc')

/** 진입점의 원본 파일: exports의 ./dist/x/index.js → src/x/index.ts(x) */
const ENTRIES = Object.values(SOURCE.exports)
  .map((e) => (typeof e === 'string' ? null : e.default.replace('./dist/', '').replace(/\.js$/, '')))
  .filter(Boolean)
  .map((name) => ['ts', 'tsx'].map((ext) => `src/${name}.${ext}`).find((path) => existsSync(join(ROOT, path))))
/** 스크립트 태그용 파일: 이름 → 원본 (원본이 있는 것만) */
const SCRIPTS = Object.entries({ 'comb-grid': 'src/iife.ts', 'comb-grid.debug': 'src/debug/iife.ts', 'comb-grid.edit': 'src/edit/iife.ts', 'comb-grid.list': 'src/list/iife.ts', 'comb-grid.slicer': 'src/slicer/iife.ts' })
  .filter(([, source]) => existsSync(join(ROOT, source)))

const files = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name))

/** package.json: 설치하는 쪽에 필요 없는 것(개발 도구, 명령)은 뺀다 */
function writeManifest(dir, version, extraFiles = []) {
  const { devDependencies: _dev, scripts: _scripts, ..._rest } = SOURCE
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ ..._rest, version, files: [...SOURCE.files, ...extraFiles] }, null, 2) + '\n')
  for (const name of ['README.md', 'CHANGELOG.md', 'LICENSE']) cpSync(join(ROOT, name), join(dir, name))
}

/** 원본을 그 폴더에 복사하고 거기서 tsc를 돌린다 (소스맵의 원본 경로가 폴더 안을 가리키게) */
function compile(dir, options) {
  cpSync(join(ROOT, 'src'), join(dir, 'src'), { recursive: true })
  const _base = JSON.parse(readFileSync(join(ROOT, 'tsconfig.json'), 'utf8'))
  writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ ..._base, compilerOptions: { ..._base.compilerOptions, removeComments: false, ...options } }))
  execFileSync(process.execPath, [TSC, '-p', join(dir, 'tsconfig.json')], { stdio: 'inherit' })
  rmSync(join(dir, 'tsconfig.json'))
}

const script = (name, source, dir, minify) => buildSync({
  entryPoints: [join(ROOT, source)], bundle: true, format: 'iife', target: 'es2020', minify, legalComments: 'none', charset: 'utf8',
  outfile: join(dir, 'dist', name),
})

function buildLatest() {
  const _dir = join(OUT, 'latest')
  mkdirSync(_dir, { recursive: true })
  compile(_dir, { emitDeclarationOnly: true })
  rmSync(join(_dir, 'src'), { recursive: true })
  // 타입의 설명은 편집기에서 보이므로 남기고, 밖에서 못 쓰는 private 줄의 설명만 뺀다
  for (const path of files(join(_dir, 'dist'))) {
    if (/iife\.d\.ts$/.test(path)) rmSync(path)
    else writeFileSync(path, readFileSync(path, 'utf8').replace(/^[ \t]*\/\*\*(?:(?!\*\/)[\s\S])*\*\/\r?\n(?=[ \t]*private )/gm, ''))
  }
  buildSync({
    entryPoints: ENTRIES.map((path) => join(ROOT, path)), outbase: join(ROOT, 'src'), outdir: join(_dir, 'dist'),
    bundle: true, splitting: true, format: 'esm', target: 'es2022', jsx: 'automatic', minify: true, legalComments: 'none', charset: 'utf8',
    external: Object.keys(SOURCE.peerDependencies).flatMap((name) => [name, `${name}/*`]), chunkNames: 'chunks/[hash]',
  })
  for (const [name, source] of SCRIPTS) script(`${name}.iife${name === 'comb-grid' ? '.min' : ''}.js`, source, _dir, true)
  // 단추 규칙을 지키는 처리를 먼저 하고 줄인다
  const _css = buildCss(readFileSync(join(ROOT, 'src/comb-grid.css'), 'utf8'))
  buildSync({ stdin: { contents: _css, loader: 'css' }, minify: true, legalComments: 'none', charset: 'utf8', outfile: join(_dir, 'dist/comb-grid.css') })
  writeManifest(_dir, SOURCE.version)
}

function buildDebug() {
  const _dir = join(OUT, 'debug')
  mkdirSync(_dir, { recursive: true })
  compile(_dir, { sourceMap: true, declarationMap: true })
  for (const [name, source] of SCRIPTS) {
    script(`${name}.iife.js`, source, _dir, false)
    if (name === 'comb-grid') script(`${name}.iife.min.js`, source, _dir, true)
  }
  writeFileSync(join(_dir, 'dist/comb-grid.css'), buildCss(readFileSync(join(ROOT, 'src/comb-grid.css'), 'utf8')))
  writeManifest(_dir, `${SOURCE.version}-debug.0`, ['src'])
}

rmSync(OUT, { recursive: true, force: true })
buildLatest()
buildDebug()
for (const name of ['latest', 'debug']) {
  const _files = files(join(OUT, name))
  console.log(`package/${name}: ${_files.length} files, ${Math.round(_files.reduce((sum, path) => sum + readFileSync(path).length, 0) / 1024)} KB`)
}
