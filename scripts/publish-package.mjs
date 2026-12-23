// package/latest·package/debug를 npm에 올린다.
//   node scripts/publish-package.mjs            확인만 (--dry-run)
//   node scripts/publish-package.mjs --publish  실제로 올림. GitHub Actions의 main에서만 된다 (출처 증명이 붙어야 하므로)
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const _isReal = process.argv.includes('--publish')
const read = (path) => readFileSync(join(ROOT, path), 'utf8')
const { name: NAME, version: VERSION } = JSON.parse(read('package.json'))

function stop(message) {
  console.error(`Not published: ${message}`)
  process.exit(1)
}

if (_isReal) {
  if (process.env.GITHUB_ACTIONS !== 'true' || process.env.GITHUB_REF !== 'refs/heads/main') stop('run the "Publish to npm" workflow on the main branch.')
  const _heading = read('CHANGELOG.md').split(/\r?\n/).find((line) => line.startsWith(`## ${VERSION} `))
  if (!_heading) stop(`CHANGELOG.md has no section for ${VERSION}.`)
  if (!/\(\d{4}-\d{2}-\d{2}\)/.test(_heading)) stop(`CHANGELOG.md has no release date for ${VERSION}: "${_heading}"`)
}

/** npm에 이미 있는 버전들 */
const _published = [JSON.parse(execSync(`npm view ${NAME} versions --json`, { encoding: 'utf8' }))].flat()
// latest를 마지막에 올리므로, latest가 있으면 그 버전은 끝난 것이다. 옛 버전 번호로 지금 소스를 올리지 않게 멈춘다
if (_isReal && _published.includes(VERSION)) stop(`${VERSION} is already on npm. Raise the version in package.json first.`)

// debug를 먼저: 여기서 막히면 모두가 받는 latest는 그대로다. 하나만 올라간 채 멈췄으면 다시 실행할 때 나머지만 올린다
for (const tag of ['debug', 'latest']) {
  const { version: _version } = JSON.parse(read(`package/${tag}/package.json`))
  if (_published.includes(_version)) {
    console.log(`${NAME}@${_version} is already on npm, skipped`)
    continue
  }
  execSync(`npm publish ./package/${tag} --tag ${tag} --access public ${_isReal ? '--provenance' : '--dry-run'}`, { cwd: ROOT, stdio: 'inherit' })
  console.log(`${NAME}@${_version} ${_isReal ? 'published' : 'checked (nothing was published)'}`)
}
