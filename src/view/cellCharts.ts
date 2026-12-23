import { sparkShapeOf, sparkText, sparkTitle, sparkValues, type BarOptions, type BarSpan, type SparkOptions } from '../core/cellCharts.js'
import type { ColumnTypeDefinition } from '../core/types.js'

/** 기본 제공 타입 spark: 값은 숫자 배열. 정렬은 끄고(켜려면 컬럼에 sortable: true와 compare를 준다) 글자처럼 자르지 않는다 */
export const SPARK_TYPE: ColumnTypeDefinition<any> = {
  type: 'data',
  spark: {},
  sortable: false,
  noClip: true,
}

const SVG_NS = 'http://www.w3.org/2000/svg'
const svgNode = (name: string, attributes: Record<string, string | number>): SVGElement => {
  const _node = document.createElementNS(SVG_NS, name) as SVGElement
  for (const [key, value] of Object.entries(attributes)) _node.setAttribute(key, String(value))
  return _node
}

/** 작은 선·기둥 그리기. 그릴 값이 없으면 아무것도 안 넣는다 */
export function fillSpark(node: HTMLElement, value: unknown, options: SparkOptions): void {
  const _shape = sparkShapeOf(sparkValues(value), options)
  if (!_shape) return
  const _svg = svgNode('svg', { class: 'cg-spark', width: _shape.width, height: _shape.height, viewBox: `0 0 ${_shape.width} ${_shape.height}`, role: 'img', 'aria-label': sparkText(value) })
  if (options.color) _svg.style.setProperty('--cg-spark', options.color)
  const _title = svgNode('title', {})
  _title.textContent = sparkTitle(value, options)
  _svg.appendChild(_title)
  // 선 위가 아니라 그림 어디에 올려도 설명이 나오게
  _svg.appendChild(svgNode('rect', { class: 'cg-spark-hit', width: _shape.width, height: _shape.height }))
  for (const { x, y, width, height, negative, last } of _shape.bars) {
    _svg.appendChild(svgNode('rect', { class: ['cg-spark-bar', negative ? 'cg-spark-negative' : '', last ? 'cg-spark-last' : ''].filter(Boolean).join(' '), x, y, width, height }))
  }
  if (_shape.path) _svg.appendChild(svgNode('path', { class: 'cg-spark-line', d: _shape.path }))
  if (_shape.dot) _svg.appendChild(svgNode('circle', { class: 'cg-spark-dot', cx: _shape.dot.x, cy: _shape.dot.y, r: 3 }))
  node.appendChild(_svg)
}

/** 칸 막대 깔기: 칸 배경 그림이라 글자·선택·마우스 올림 색을 건드리지 않는다 */
export function paintBar(td: HTMLElement, span: BarSpan | null, options: BarOptions): void {
  if (!span) return
  td.classList.add('cg-bar')
  if (span.negative) td.classList.add('cg-bar-negative')
  // background-position의 %는 "남는 폭"에 대한 비율이다
  td.style.setProperty('--cg-bar-size', `${span.width.toFixed(2)}%`)
  td.style.setProperty('--cg-bar-at', `${(span.width >= 100 ? 0 : (span.left / (100 - span.width)) * 100).toFixed(2)}%`)
  if (options.color && !span.negative) td.style.setProperty('--cg-bar', options.color)
}
