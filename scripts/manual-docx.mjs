// 사용자 매뉴얼 MD → 워드(.docx). SI 산출물에 붙여 쓰는 용도 (사용자 12-20)
//   node scripts/manual-docx.mjs [입력 md] [출력 docx]   (기본: docs/manual/ko.md → docs/manual/ko.docx)
// 매뉴얼에 쓰는 MD만 다룬다: 제목(# ## ###), 문단, 목록(- / 1. , 두 칸 들여 한 단계 더), 표, 코드 칸(```), 인용(>), 가로줄(---),
// 글 안의 **굵게**·`코드`·\* 이스케이프. 목차는 워드 목차 필드(워드에서 열어 F9 또는 저장 스크립트가 채움)
import { readFileSync, writeFileSync } from 'node:fs'
import {
  AlignmentType, BorderStyle, Document, Footer, Header, HeadingLevel, LevelFormat, Packer, PageNumber, Paragraph,
  ShadingType, Table, TableCell, TableOfContents, TableRow, TextRun, WidthType,
} from 'docx'

const [, , inputPath = 'docs/manual/ko.md', outputPath = 'docs/manual/ko.docx'] = process.argv
const FONT = '맑은 고딕'
const MONO = '굴림체' // 한글·영문 모두 고정폭이라 그림 글자(┌─┐)가 맞는다
const PAGE = { width: 11906, height: 16838, margin: 1247 } // A4, 여백 2.2cm
const CONTENT_WIDTH = PAGE.width - PAGE.margin * 2
const BODY_SIZE = 21 // 10.5pt (반 포인트 단위)

const lines = readFileSync(inputPath, 'utf8').replace(/\r\n/g, '\n').split('\n')
const title = (lines.find((l) => l.startsWith('# ')) ?? '# 사용 설명서').slice(2).trim()

/** 글 안의 꾸밈: **굵게**, `코드`, \* */
function inlineRuns(text, base = {}) {
  const _runs = []
  const _pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g
  let _last = 0
  const _plain = (s) => s.replace(/\\([*_`|\\])/g, '$1')
  for (const _match of text.matchAll(_pattern)) {
    if (_match.index > _last) _runs.push(new TextRun({ text: _plain(text.slice(_last, _match.index)), ...base }))
    const _token = _match[0]
    if (_token.startsWith('**')) _runs.push(new TextRun({ text: _plain(_token.slice(2, -2)), bold: true, ...base }))
    else _runs.push(new TextRun({ text: _token.slice(1, -1), font: MONO, shading: { type: ShadingType.CLEAR, fill: 'F1F3F5', color: 'auto' }, ...base }))
    _last = _match.index + _token.length
  }
  if (_last < text.length) _runs.push(new TextRun({ text: _plain(text.slice(_last)), ...base }))
  return _runs
}

/** 표: 칸 너비는 글 길이에 비례(최소 비율), 머리글 줄 회색 */
function buildTable(rows) {
  const _cells = rows.map((r) => r.replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim()))
  const _head = _cells[0]
  const _body = _cells.slice(2) // 둘째 줄은 |---|
  const _count = _head.length
  const _lengthOf = (s) => [...s].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x2e80 ? 2 : 1), 0)
  const _weights = _head.map((_, i) => Math.max(6, ...[_head, ..._body].map((r) => Math.min(60, _lengthOf(r[i] ?? '')))))
  const _sum = _weights.reduce((a, b) => a + b, 0)
  const _widths = _weights.map((w) => Math.floor((w / _sum) * CONTENT_WIDTH))
  _widths[_widths.length - 1] += CONTENT_WIDTH - _widths.reduce((a, b) => a + b, 0)
  const _border = { style: BorderStyle.SINGLE, size: 4, color: 'C9CED6' }
  const _borders = { top: _border, bottom: _border, left: _border, right: _border }
  const _row = (cells, head) => new TableRow({
    tableHeader: head,
    cantSplit: true,
    children: Array.from({ length: _count }, (_, i) => new TableCell({
      width: { size: _widths[i], type: WidthType.DXA },
      borders: _borders,
      shading: head ? { type: ShadingType.CLEAR, fill: 'EDF1F6', color: 'auto' } : undefined,
      margins: { top: 60, bottom: 60, left: 100, right: 100 },
      children: [new Paragraph({ spacing: { before: 0, after: 0 }, children: inlineRuns(cells[i] ?? '', head ? { bold: true } : {}) })],
    })),
  })
  return new Table({ width: { size: CONTENT_WIDTH, type: WidthType.DXA }, columnWidths: _widths, rows: [_row(_head, true), ..._body.map((r) => _row(r, false))] })
}

const children = []
let listInstance = 0
let tocPending = false
let inList = false
for (let i = 0; i < lines.length; i++) {
  const _line = lines[i]
  const _trim = _line.trim()
  const _isListLine = /^\s*([-*]|\d+\.)\s/.test(_line)
  if (!_isListLine && _trim) inList = false
  if (!_trim) continue
  // 코드 칸
  if (_trim.startsWith('```')) {
    const _code = []
    for (i++; i < lines.length && !lines[i].trim().startsWith('```'); i++) _code.push(lines[i])
    _code.forEach((text, n) => children.push(new Paragraph({
      spacing: { before: n === 0 ? 120 : 0, after: n === _code.length - 1 ? 160 : 0, line: 240 },
      shading: { type: ShadingType.CLEAR, fill: 'F6F8FA', color: 'auto' },
      children: [new TextRun({ text: text || ' ', font: MONO, size: 18 })],
    })))
    continue
  }
  // 표
  if (_trim.startsWith('|')) {
    const _rows = []
    for (; i < lines.length && lines[i].trim().startsWith('|'); i++) _rows.push(lines[i].trim())
    i--
    children.push(buildTable(_rows), new Paragraph({ spacing: { before: 0, after: 120 }, children: [] }))
    continue
  }
  // 제목
  const _heading = /^(#{1,4})\s+(.*)$/.exec(_trim)
  if (_heading) {
    const _level = _heading[1].length
    if (_level === 1) {
      children.push(new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(_heading[2])] }))
      tocPending = true // 첫 장(##) 앞에 목차: 제목 아래 안내(인용)가 먼저 오게
      continue
    }
    if (_level === 2 && tocPending) {
      tocPending = false
      children.push(new Paragraph({ spacing: { before: 360, after: 160 }, keepNext: true, children: [new TextRun({ text: '목차', bold: true, size: 28, color: '2457C5' })] }))
      children.push(new TableOfContents('목차', { hyperlink: true, headingStyleRange: '1-2' }))
    }
    const _style = _level === 2 ? HeadingLevel.HEADING_1 : _level === 3 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3
    children.push(new Paragraph({ heading: _style, pageBreakBefore: _level === 2, children: inlineRuns(_heading[2]) }))
    continue
  }
  // 가로줄: 장 사이 구분은 쪽 넘김으로 대신하므로 건너뜀
  if (/^-{3,}$/.test(_trim)) continue
  // 인용 (> 여러 줄 → 테두리 문단 하나씩)
  if (_trim.startsWith('>')) {
    for (; i < lines.length && lines[i].trim().startsWith('>'); i++) {
      const _text = lines[i].trim().replace(/^>\s?/, '')
      if (!_text) continue
      children.push(new Paragraph({
        spacing: { before: 40, after: 40 },
        indent: { left: 200 },
        border: { left: { style: BorderStyle.SINGLE, size: 18, color: 'B8C2D0', space: 8 } },
        children: inlineRuns(_text, { color: '4A5363' }),
      }))
    }
    i--
    continue
  }
  // 목록
  const _list = /^(\s*)([-*]|\d+\.)\s+(.*)$/.exec(_line)
  if (_list) {
    if (!inList) { listInstance++; inList = true }
    const _level = Math.min(2, Math.floor(_list[1].length / 2))
    const _numbered = /\d/.test(_list[2])
    children.push(new Paragraph({
      numbering: { reference: _numbered ? 'numbers' : 'bullets', level: _level, ...(_numbered ? { instance: listInstance } : {}) },
      spacing: { before: 20, after: 20 },
      children: inlineRuns(_list[3]),
    }))
    continue
  }
  // 문단 (이어지는 줄은 한 문단으로)
  const _parts = [_trim]
  while (i + 1 < lines.length && lines[i + 1].trim() && !/^(#|\||>|```|\s*([-*]|\d+\.)\s|-{3,}$)/.test(lines[i + 1].trim())) _parts.push(lines[++i].trim())
  children.push(new Paragraph({ spacing: { before: 60, after: 100 }, children: inlineRuns(_parts.join(' ')) }))
}

const heading = (size, before, after, color = '1F2530') => ({ run: { font: FONT, size, bold: true, color }, paragraph: { spacing: { before, after }, keepNext: true, keepLines: true } })
const doc = new Document({
  creator: 'CombGrid',
  title,
  styles: {
    default: {
      document: { run: { font: FONT, size: BODY_SIZE }, paragraph: { spacing: { line: 300 } } },
      title: heading(40, 0, 360),
      heading1: heading(32, 0, 200, '2457C5'),
      heading2: heading(26, 280, 120),
      heading3: heading(22, 200, 80),
    },
    paragraphStyles: [
      // 목차 줄 글꼴
      { id: 'TOC1', name: 'toc 1', basedOn: 'Normal', next: 'Normal', run: { font: FONT, size: BODY_SIZE, bold: true }, paragraph: { spacing: { before: 80, after: 0 } } },
      { id: 'TOC2', name: 'toc 2', basedOn: 'Normal', next: 'Normal', run: { font: FONT, size: BODY_SIZE }, paragraph: { indent: { left: 360 }, spacing: { before: 0, after: 0 } } },
    ],
  },
  numbering: {
    config: [
      { reference: 'bullets', levels: [0, 1, 2].map((level) => ({ level, format: LevelFormat.BULLET, text: ['•', '◦', '▪'][level], alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 400 + level * 360, hanging: 280 } } } })) },
      { reference: 'numbers', levels: [0, 1, 2].map((level) => ({ level, format: LevelFormat.DECIMAL, text: `%${level + 1}.`, alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 400 + level * 360, hanging: 320 } } } })) },
    ],
  },
  sections: [{
    properties: { page: { size: { width: PAGE.width, height: PAGE.height }, margin: { top: PAGE.margin, bottom: PAGE.margin, left: PAGE.margin, right: PAGE.margin } } },
    headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: title, size: 16, color: '8A93A3' })] })] }) },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: ['- ', PageNumber.CURRENT, ' -'], size: 16, color: '8A93A3' })] })] }) },
    children,
  }],
})

writeFileSync(outputPath, await Packer.toBuffer(doc))
console.log(`${outputPath} (${children.length} blocks)`)
