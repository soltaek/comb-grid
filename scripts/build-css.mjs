// src/comb-grid.css → dist/comb-grid.css (주석 없음). 그리드 단추를 꾸미는 선택자에는 GUARD를 붙여
// 호스트의 전역 button 규칙(button:hover, .content button 등)이 이기지 못하게 한다.
// 단추 규칙 모두에 같은 만큼 붙이므로 그리드 규칙끼리의 앞뒤는 그대로다.
import { readFileSync, writeFileSync } from 'node:fs'
import { transformSync } from 'esbuild'

/** 아무것도 거르지 않고 우선순위만 클래스 3개만큼 올린다 */
export const GUARD = ':not(.cg-x.cg-x.cg-x)'

/** 소스의 단추 목록 규칙에서 클래스를 읽는다 */
export function readButtonClasses(source) {
  const _list = source.match(/^button:where\(([^)]*)\),/m)
  if (!_list) throw new Error('comb-grid.css에서 단추 목록 규칙(button:where(...))을 찾지 못했다')
  return new Set(_list[1].split(',').map((name) => name.trim().slice(1)))
}

/** 마지막 조각(꾸밈을 받는 요소)이 시작하는 자리. 괄호·대괄호 안의 빈칸은 건너뛴다 */
function subjectStart(selector) {
  let _depth = 0
  for (let i = selector.length - 1; i >= 0; i--) {
    const _char = selector[i]
    if (_char === ')' || _char === ']') _depth++
    else if (_char === '(' || _char === '[') _depth--
    else if (_depth === 0 && /[\s>+~]/.test(_char)) return i + 1
  }
  return 0
}

export function guardSelector(selector, buttonClasses) {
  const _start = subjectStart(selector)
  const _subject = selector.slice(_start)
  // :not()·:has() 안의 클래스는 대상이 아니다
  const _names = _subject.replace(/:(not|has)\([^)]*\)/g, '').match(/\.cg-[\w-]+/g) ?? []
  const _isListed = _names.some((name) => buttonClasses.has(name.slice(1)))
  const _isPlainButton = /^button(?![\w-])/.test(_subject) && !selector.startsWith(':where(.cg-sheet) ')
  if (!_isListed && !_isPlainButton) return selector
  const _pseudo = _subject.indexOf('::')
  const _at = _pseudo < 0 ? selector.length : _start + _pseudo
  return selector.slice(0, _at) + GUARD + selector.slice(_at)
}

export function buildCss(source) {
  const _classes = readButtonClasses(source)
  // esbuild가 선택자를 한 줄에 하나씩, 선언을 한 줄에 하나씩 써 주므로 줄 단위로 읽는다
  const _lines = transformSync(source, { loader: 'css', legalComments: 'none' }).code.split('\n')
  let _inRule = false
  let _inKeyframes = false
  return _lines.map((line) => {
    if (/^@keyframes/.test(line)) _inKeyframes = true
    else if (line === '}') _inKeyframes = false
    if (_inKeyframes) return line
    if (/^\s*}/.test(line)) { _inRule = false; return line }
    if (_inRule || /^\s*(@|$)/.test(line)) return line
    const _match = line.match(/^(\s*)(.*?)(,| \{)$/)
    if (!_match) throw new Error(`읽지 못한 선택자 줄: ${line}`)
    if (_match[3] === ' {') _inRule = true
    return _match[1] + guardSelector(_match[2], _classes) + _match[3]
  }).join('\n')
}

if (process.argv[2]) writeFileSync(process.argv[3], buildCss(readFileSync(process.argv[2], 'utf8')))
