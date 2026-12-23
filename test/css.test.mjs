// 빌드한 CSS의 단추 방어 시험. 실행: npm test
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { GUARD, guardSelector, readButtonClasses } from '../scripts/build-css.mjs'

const source = readFileSync(new URL('../src/comb-grid.css', import.meta.url), 'utf8')
const built = readFileSync(new URL('../dist/comb-grid.css', import.meta.url), 'utf8')
const classes = readButtonClasses(source)

test('단추 선택자만 우선순위를 올린다', () => {
  assert.equal(guardSelector('.cg-sort', classes), `.cg-sort${GUARD}`)
  assert.equal(guardSelector('.cg-sort[data-dir]::after', classes), `.cg-sort[data-dir]${GUARD}::after`)
  assert.equal(guardSelector('.cg-th:hover .cg-head-menu', classes), `.cg-th:hover .cg-head-menu${GUARD}`)
  assert.equal(guardSelector(':where(.cg-chooser) button:hover', classes), `:where(.cg-chooser) button:hover${GUARD}`)
  for (const _other of ['.cg-td', '.cg-tool svg', '.cg-toolbar', '.cg-wrap .cg-tree-leaf', '.cg-th:has(> .cg-head-menu)', '.cg-set-panel',':where(.cg-sheet) button']) {
    assert.equal(guardSelector(_other, classes), _other)
  }
})

test('빌드한 CSS에 방어가 들어 있고 단추 초기화가 맨 앞에 온다', () => {
  assert.ok(built.includes(`.cg-sort${GUARD} {`))
  assert.ok(built.includes('all: revert;'))
  assert.ok(!built.includes('/*'))
})

test('단추를 꾸미는 규칙은 초기화 규칙보다 약하지 않다', () => {
  // 초기화는 button:where(…)라 요소 하나만큼 세다. 대상이 :where(.cg-단추)뿐이면 져서 브라우저 기본 모양이 된다
  const _weak = built.split('\n').filter((line) => /(^|[\s>+~]):where\([^)]*\)(:[\w-]+)*:not\(\.cg-x\.cg-x\.cg-x\)(,| \{)$/.test(line))
  assert.deepEqual(_weak, [])
  assert.ok(built.includes(`button:where(.cg-sheet-cancel, .cg-sheet-apply)${GUARD}`))
})

test('표 쪽 코드가 만드는 단추 클래스는 모두 CSS 단추 목록에 있다', () => {
  const _folder = new URL('../src/view/', import.meta.url)
  const _missing = []
  for (const _file of readdirSync(_folder)) {
    const _lines = readFileSync(new URL(_file, _folder), 'utf8').split('\n')
    _lines.forEach((line, index) => {
      if (!/(create|build)Element\('button'/.test(line)) return
      // 같은 줄이나 바로 아래 몇 줄의 className 첫 클래스
      const _name = _lines.slice(index, index + 4).join('\n').match(/className(?: =|:)[^'`\n]*['`](cg-[\w-]+)/)?.[1]
      if (_name && !classes.has(_name)) _missing.push(`${_file}:${index + 1} ${_name}`)
    })
  }
  assert.deepEqual(_missing, [])
})
