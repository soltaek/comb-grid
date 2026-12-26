/**
 * xlsx 만들기 (외부 라이브러리 없음): 표(ExportTable) → 엑셀 파일 바이트.
 * - 시트 하나, 글자는 inlineStr(공유 문자열 표 없음), 숫자는 숫자 칸 + 천 단위 서식, 날짜는 날짜 일련번호 + yyyy-mm-dd
 * - 묶음 머리글·같은 값 병합 → 셀 병합, 틀 고정(머리글 줄 + 고정 칸), 칸 폭, 머리글 색, 합계 행
 * - zip은 직접 쓴다: 브라우저·Node에 CompressionStream('deflate-raw')이 있으면 압축, 없으면 그냥 담음(store)
 */
import { decimalPlaces } from './edit.js'
import { exportPath, type ExportCell, type ExportColumn, type ExportTable } from './export.js'
import { toNumber } from './summary.js'
import { getLocale } from '../i18n/index.js'

// ------------------------------------------------------------------ XML 조각

/**
 * XML에 넣을 글자: 특수 문자 바꾸고, XML이 못 받는 제어 문자는 뺀다. 엑셀 칸 최대 32,767자.
 * 엑셀은 '_x0041_' 꼴을 글자 코드로 읽어 'A'로 바꾼다: 앞의 밑줄을 '_x005F_'로 적어 글자 그대로 보이게 한다
 */
function xmlText(text: string): string {
  return text
    .slice(0, 32767)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/_(?=x[0-9A-Fa-f]{4}_)/g, '_x005F_')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** 0 → A, 26 → AA */
export function columnName(index: number): string {
  let _name = ''
  let _n = index + 1
  while (_n > 0) {
    const _rest = (_n - 1) % 26
    _name = String.fromCharCode(65 + _rest) + _name
    _n = Math.floor((_n - 1) / 26)
  }
  return _name
}

/** 'YYYY-MM-DD[ HH:mm[:ss]]' → 엑셀 날짜 일련번호 (1900 날짜 체계). 없는 날짜와 엑셀이 못 담는 1900년 전은 null */
export function excelDate(text: string): number | null {
  const _match = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})(:\d{2})?)?$/.exec(text)
  if (!_match) return null
  const _iso = `${_match[1]}T${_match[2] ?? '00:00'}${_match[3] ?? ':00'}.000Z`
  const _utc = Date.parse(_iso)
  if (Number.isNaN(_utc) || new Date(_utc).toISOString() !== _iso) return null
  const _days = Math.round(((_utc - Date.UTC(1899, 11, 30)) / 86400000) * 1e8) / 1e8
  // 엑셀은 없는 날 1900-02-29를 60번으로 센다: 그 앞 날짜는 하루씩 당긴다
  const _serial = _days < 61 ? _days - 1 : _days
  return _serial < 1 ? null : _serial
}

/** '#3c4352', 'rgb(60, 67, 82)' → 'FF3C4352' (못 읽으면 null) */
export function argbOf(color: string | undefined): string | null {
  if (!color) return null
  const _hex = /^#([0-9a-f]{6})$/i.exec(color.trim())
  if (_hex) return 'FF' + _hex[1].toUpperCase()
  const _rgb = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?\s*\)$/i.exec(color.trim())
  if (!_rgb) return null
  if (_rgb[4] !== undefined && Number(_rgb[4]) === 0) return null
  return 'FF' + [_rgb[1], _rgb[2], _rgb[3]].map((v) => Number(v).toString(16).padStart(2, '0')).join('').toUpperCase()
}

// ------------------------------------------------------------------ 서식(styles.xml)

interface StyleKey {
  numFmt: string | null
  part: 'head' | 'body' | 'foot'
  align?: string
  wrap?: boolean
  /** 들여쓰기 단계 (트리) */
  indent?: number
}

class Styles {
  private formats: string[] = []
  private xfs: string[] = []
  private index = new Map<string, number>()

  constructor(private headerFill: string, private headerColor: string | null) {
    // 0번은 기본 칸
    this.xfs.push('<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>')
  }

  id(key: StyleKey): number {
    const _signature = `${key.numFmt}|${key.part}|${key.align ?? ''}|${key.wrap ? 1 : 0}|${key.indent ?? 0}`
    const _found = this.index.get(_signature)
    if (_found !== undefined) return _found
    let _fmtId = 0
    if (key.numFmt) {
      let _at = this.formats.indexOf(key.numFmt)
      if (_at < 0) { this.formats.push(key.numFmt); _at = this.formats.length - 1 }
      _fmtId = 164 + _at
    }
    const _font = key.part === 'body' ? 0 : 1
    const _fill = key.part === 'head' ? 2 : key.part === 'foot' ? 3 : 0
    // 들여쓰기는 왼쪽 맞춤일 때만 엑셀이 보인다
    const _horizontal = key.indent ? ' horizontal="left"' : key.align ? ` horizontal="${key.align}"` : ''
    const _indent = key.indent ? ` indent="${key.indent}"` : ''
    const _xf = `<xf numFmtId="${_fmtId}" fontId="${_font}" fillId="${_fill}" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"${_horizontal}${_indent}${key.wrap ? ' wrapText="1"' : ''}/></xf>`
    this.xfs.push(_xf)
    const _id = this.xfs.length - 1
    this.index.set(_signature, _id)
    return _id
  }

  xml(): string {
    const _formats = this.formats.length
      ? `<numFmts count="${this.formats.length}">${this.formats.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xmlText(f)}"/>`).join('')}</numFmts>`
      : ''
    const _headColor = this.headerColor ? `<color rgb="${this.headerColor}"/>` : ''
    // 기본 글꼴은 언어 파일(excelFont): 한국어 맑은 고딕, 영어 Calibri, 중국어 等线
    const { name: _fontName, charset: _charset } = getLocale().excelFont
    const _font = `<name val="${xmlText(_fontName)}"/><family val="${_charset ? 3 : 2}"/>${_charset ? `<charset val="${_charset}"/>` : ''}`
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      _formats +
      `<fonts count="2"><font><sz val="10"/>${_font}</font><font><b/><sz val="10"/>${_headColor}${_font}</font></fonts>` +
      `<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="${this.headerFill}"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2F3F5"/><bgColor indexed="64"/></patternFill></fill></fills>` +
      '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD4D8DF"/></left><right style="thin"><color rgb="FFD4D8DF"/></right><top style="thin"><color rgb="FFD4D8DF"/></top><bottom style="thin"><color rgb="FFD4D8DF"/></bottom><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      `<cellXfs count="${this.xfs.length}">${this.xfs.join('')}</cellXfs>` +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>'
    )
  }
}

/** 숫자 칸 서식: 정해진 소수 자릿수가 있으면 그만큼, 없으면 값의 자릿수대로(끝에 점이 남지 않게) */
function numberFormat(column: ExportColumn, value: number): string {
  const _comma = column.kind === 'money' || column.comma !== false
  const _base = _comma ? '#,##0' : '0'
  const _decimals = column.decimals ?? Math.min(decimalPlaces(value), 10)
  return _decimals > 0 ? `${_base}.${'0'.repeat(_decimals)}` : _base
}

// ------------------------------------------------------------------ 시트

/** 거르기 단추를 넣을지: 병합한 칸이나 묶음 제목 줄이 있으면 엑셀 거르기와 잘 안 맞아 뺀다 */
const hasFilter = (table: ExportTable): boolean => !table.merges.length && !table.groupRows?.length && table.body.length > 0 && table.columns.length > 0

function sheetXml(table: ExportTable, styles: Styles): string {
  const _columns = table.columns
  const _headerRows = table.headerRows
  const _rows: string[] = []
  const _merges: string[] = []
  const _ref = (row: number, col: number) => `${columnName(col)}${row + 1}`

  const _alignOf = (column: ExportColumn) => (column.align === 'center' || column.align === 'right' || column.align === 'left' ? column.align : undefined)
  const _cell = (row: number, col: number, cell: ExportCell | null, style: number): string => {
    const _at = _ref(row, col)
    if (!cell || cell.value === null) return `<c r="${_at}" s="${style}"/>`
    if (typeof cell.value === 'number') return `<c r="${_at}" s="${style}"><v>${cell.value}</v></c>`
    return `<c r="${_at}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xmlText(cell.value)}</t></is></c>`
  }

  // 머리글: 묶음 단계 수 + 1줄 (묶음 = 가로 병합, 칸 제목은 자기 묶음 아래 줄부터 맨 아래까지 세로 병합)
  const _headStyle = styles.id({ numFmt: null, part: 'head', align: 'center', wrap: true })
  const _paths = _columns.map(exportPath)
  const _bottom = _headerRows - 1
  for (let r = 0; r < _headerRows; r++) {
    const _cells: string[] = []
    _columns.forEach((column, c) => {
      const _path = _paths[c]
      const _text = r < _path.length ? _path[r] : r === _path.length ? column.title : ''
      _cells.push(_cell(r, c, _text ? { value: _text, text: _text } : null, _headStyle))
    })
    _rows.push(`<row r="${r + 1}" ht="${_headerRows > 1 ? 18 : 22}" customHeight="1">${_cells.join('')}</row>`)
  }
  const _same = (a: string[], b: string[], length: number) => a.length >= length && b.length >= length && a.slice(0, length).every((x, i) => x === b[i])
  for (let level = 0; level < _bottom; level++) {
    let c = 0
    while (c < _columns.length) {
      if (_paths[c].length <= level) { c++; continue }
      let _end = c
      while (_end + 1 < _columns.length && _same(_paths[_end + 1], _paths[c], level + 1)) _end++
      if (_end > c) _merges.push(`${_ref(level, c)}:${_ref(level, _end)}`)
      c = _end + 1
    }
  }
  _paths.forEach((path, c) => {
    if (path.length < _bottom) _merges.push(`${_ref(path.length, c)}:${_ref(_bottom, c)}`)
  })

  // 본문·합계
  const _levels = table.rowLevels
  const _maxLevel = Math.min(7, (_levels ?? []).reduce((max, n) => Math.max(max, n), 0)) // 행이 많을 수 있어 인자로 펼치지 않는다
  const _groupRows = new Set(table.groupRows)
  const _write = (cells: ExportCell[][], offset: number, part: 'body' | 'foot') => {
    cells.forEach((rowCells, i) => {
      const _r = offset + i
      const _isGroup = part === 'body' && _groupRows.has(i) // 묶음 제목 줄: 합계 줄과 같은 모양
      const _out = rowCells.map((cell, c) => {
        const _column = _columns[c]
        let _value: ExportCell = cell
        let _fmt: string | null = null
        if (typeof cell.value === 'number') {
          // 합계 칸은 화면에 보인 자릿수로 (평균 66.67이 66.6666666667로 나오지 않게)
          const _shown = _isGroup || part === 'foot' ? toNumber(cell.text) : null
          _fmt = numberFormat(_column, _shown !== null && Math.abs(_shown - cell.value) < 1 ? _shown : cell.value)
        }
        else if (cell.date && typeof cell.value === 'string') {
          const _serial = excelDate(cell.value)
          if (_serial !== null) {
            _value = { value: _serial, text: cell.text }
            _fmt = cell.value.length > 10 ? (cell.value.length > 16 ? 'yyyy-mm-dd hh:mm:ss' : 'yyyy-mm-dd hh:mm') : 'yyyy-mm-dd'
          }
        }
        // 묶음 이름은 숫자 칸에 들어가도 왼쪽부터 (옆 빈 칸으로 넘쳐 보이게)
        const _align = _isGroup && typeof cell.value === 'string' ? 'left' : _alignOf(_column) ?? (cell.date ? 'center' : undefined)
        const _wrap = !_isGroup && typeof _value.value === 'string' && _value.value.includes('\n')
        const _indent = (part === 'body' && c === table.treeColumn) || (_isGroup && typeof cell.value === 'string') ? Math.min(15, _levels?.[i] ?? 0) : 0
        return _cell(_r, c, _value, styles.id({ numFmt: _fmt, part: _isGroup ? 'foot' : part,align: _align, wrap: _wrap, ...(_indent ? { indent: _indent } : {}) }))
      })
      // 트리: 자식 행을 엑셀 개요(행 묶기)로 — 왼쪽 [-]/[+]로 접고 펼침
      const _level = part === 'body' ? Math.min(7, _levels?.[i] ?? 0) : 0
      _rows.push(`<row r="${_r + 1}"${_level ? ` outlineLevel="${_level}"` : ''}>${_out.join('')}</row>`)
    })
  }
  _write(table.body, _headerRows, 'body')
  _write(table.foot, _headerRows + table.body.length, 'foot')
  for (const merge of table.merges) _merges.push(`${_ref(_headerRows + merge.row, merge.col)}:${_ref(_headerRows + merge.row + merge.rowSpan - 1, merge.col)}`)

  // 칸 폭: 화면 px → 엑셀 글자 폭 (맑은 고딕 10pt 기준 약 7px = 1)
  const _cols = _columns.map((column, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.max(4, Math.round((column.width / 7) * 100) / 100)}" customWidth="1"/>`).join('')

  // 틀 고정: 머리글 줄 + 왼쪽 고정 칸
  const _xSplit = Math.min(table.freeze, _columns.length)
  const _ySplit = _headerRows
  const _pane =
    `<pane${_xSplit ? ` xSplit="${_xSplit}"` : ''} ySplit="${_ySplit}" topLeftCell="${_ref(_ySplit, _xSplit)}" activePane="${_xSplit ? 'bottomRight' : 'bottomLeft'}" state="frozen"/>` +
    `<selection pane="${_xSplit ? 'bottomRight' : 'bottomLeft'}" activeCell="${_ref(_ySplit, _xSplit)}" sqref="${_ref(_ySplit, _xSplit)}"/>`
  const _last = _headerRows + table.body.length + table.foot.length
  const _dimension = `A1:${_ref(Math.max(0, _last - 1), Math.max(0, _columns.length - 1))}`
  const _filter = hasFilter(table) ? `<autoFilter ref="${_ref(_headerRows - 1, 0)}:${_ref(_headerRows + table.body.length - 1, _columns.length - 1)}"/>` : ''

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    // 트리: 부모 행이 자식 위에 있으므로 개요 단추를 위쪽에
    (_maxLevel ? '<sheetPr><outlinePr summaryBelow="0"/></sheetPr>' : '') +
    `<dimension ref="${_dimension}"/>` +
    `<sheetViews><sheetView workbookViewId="0">${_columns.length ? _pane : ''}</sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="16.5"${_maxLevel ? ` outlineLevelRow="${_maxLevel}"` : ''}/>` +
    (_cols ? `<cols>${_cols}</cols>` : '') +
    `<sheetData>${_rows.join('')}</sheetData>` +
    _filter +
    (_merges.length ? `<mergeCells count="${_merges.length}">${_merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '') +
    '</worksheet>'
  )
}

/** 시트 이름: 엑셀이 못 받는 글자 빼고 31자. 작은따옴표로 시작하거나 끝나면 엑셀이 파일을 열지 못한다 */
function sheetNameOf(name: string): string {
  const _clean = name.replace(/[\\/?*[\]:]/g, ' ').replace(/^['\s]+/, '').slice(0, 31).replace(/['\s]+$/, '')
  return _clean || 'Sheet1'
}

/** 표 → xlsx 파일 안의 파일들 */
export function xlsxParts(table: ExportTable): Record<string, string> {
  const _styles = new Styles(argbOf(table.headerFill) ?? 'FFEEF1F5', argbOf(table.headerColor))
  const _sheet = sheetXml(table, _styles)
  const _sheetName = sheetNameOf(table.sheetName)
  const _filterName = hasFilter(table)
    ? `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${xmlText(_sheetName.replace(/'/g, "''"))}'!$A$${table.headerRows}:$${columnName(table.columns.length - 1)}$${table.headerRows + table.body.length}</definedName></definedNames>`
    : ''
  return {
    '[Content_Types].xml':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '</Types>',
    '_rels/.rels':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>',
    'xl/workbook.xml':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      `<sheets><sheet name="${xmlText(_sheetName)}" sheetId="1" r:id="rId1"/></sheets>${_filterName}</workbook>`,
    'xl/_rels/workbook.xml.rels':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>',
    'xl/styles.xml': _styles.xml(),
    'xl/worksheets/sheet1.xml': _sheet,
  }
}

/** 표 → xlsx 파일 바이트 */
export async function toXlsx(table: ExportTable): Promise<Uint8Array> {
  return zip(xlsxParts(table))
}

// ------------------------------------------------------------------ zip

let crcTable: Uint32Array | null = null
export function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      crcTable[n] = c >>> 0
    }
  }
  let _crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) _crc = crcTable[(_crc ^ bytes[i]) & 0xff] ^ (_crc >>> 8)
  return (_crc ^ 0xffffffff) >>> 0
}

/** deflate-raw 압축 (없으면 null → 그냥 담음) */
async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
  const _Stream = (globalThis as { CompressionStream?: new (format: string) => TransformStream<Uint8Array, Uint8Array> }).CompressionStream
  if (!_Stream) return null
  try {
    const _compressed = new Blob([bytes as BlobPart]).stream().pipeThrough(new _Stream('deflate-raw'))
    return new Uint8Array(await new Response(_compressed).arrayBuffer())
  } catch {
    return null
  }
}

/** 파일들 → zip 바이트 (파일 이름 UTF-8) */
export async function zip(files: Record<string, string>): Promise<Uint8Array> {
  const _encoder = new TextEncoder()
  const _locals: Uint8Array[] = []
  const _centrals: Uint8Array[] = []
  let _offset = 0
  // 날짜: 1980-01-01 00:00 (DOS 시각, 고정 → 같은 표면 같은 파일)
  const _time = 0
  const _date = (0 << 9) | (1 << 5) | 1
  for (const [name, text] of Object.entries(files)) {
    const _name = _encoder.encode(name)
    const _data = _encoder.encode(text)
    const _crc = crc32(_data)
    const _deflated = await deflateRaw(_data)
    const _useDeflate = !!_deflated && _deflated.length < _data.length
    const _body = _useDeflate ? _deflated! : _data
    const _method = _useDeflate ? 8 : 0

    const _local = new Uint8Array(30 + _name.length)
    const _lv = new DataView(_local.buffer)
    _lv.setUint32(0, 0x04034b50, true)
    _lv.setUint16(4, 20, true)
    _lv.setUint16(6, 0x0800, true) // 파일 이름 UTF-8
    _lv.setUint16(8, _method, true)
    _lv.setUint16(10, _time, true)
    _lv.setUint16(12, _date, true)
    _lv.setUint32(14, _crc, true)
    _lv.setUint32(18, _body.length, true)
    _lv.setUint32(22, _data.length, true)
    _lv.setUint16(26, _name.length, true)
    _local.set(_name, 30)

    const _central = new Uint8Array(46 + _name.length)
    const _cv = new DataView(_central.buffer)
    _cv.setUint32(0, 0x02014b50, true)
    _cv.setUint16(4, 20, true)
    _cv.setUint16(6, 20, true)
    _cv.setUint16(8, 0x0800, true)
    _cv.setUint16(10, _method, true)
    _cv.setUint16(12, _time, true)
    _cv.setUint16(14, _date, true)
    _cv.setUint32(16, _crc, true)
    _cv.setUint32(20, _body.length, true)
    _cv.setUint32(24, _data.length, true)
    _cv.setUint16(28, _name.length, true)
    _cv.setUint32(42, _offset, true)
    _central.set(_name, 46)

    _locals.push(_local, _body)
    _centrals.push(_central)
    _offset += _local.length + _body.length
  }
  const _centralSize = _centrals.reduce((n, c) => n + c.length, 0)
  const _end = new Uint8Array(22)
  const _ev = new DataView(_end.buffer)
  _ev.setUint32(0, 0x06054b50, true)
  _ev.setUint16(8, _centrals.length, true)
  _ev.setUint16(10, _centrals.length, true)
  _ev.setUint32(12, _centralSize, true)
  _ev.setUint32(16, _offset, true)
  const _all = [..._locals, ..._centrals, _end]
  const _result = new Uint8Array(_all.reduce((n, c) => n + c.length, 0))
  let _at = 0
  for (const part of _all) { _result.set(part, _at); _at += part.length }
  return _result
}
