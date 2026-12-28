/**
 * 보기 설정 창 (설정 앱 방식).
 * - 왼쪽 목록 + 오른쪽 내용. 휴대폰은 목록 화면 ↔ 내용 화면 ([‹ 설정 목록])
 * - 모든 설정은 이 표에만 저장된다. 항목마다 맨 앞이 "기본 (지금 기본으로 쓰이는 값)"
 * - 내 세팅: 모양을 이름 붙여 저장해 두고 다른 표에 적용. 하나를 기본값으로 정할 수 있다
 * - 열면 컬럼이 바로 보임. 바꾸면 바로 보이고(미리 보기), 아래에 늘 보이는 [저장]을 눌러야 남음. [취소]·Esc·바깥은 모두 되돌림
 * - 바꾼 것이 있는 묶음은 목록에 점, 맨 위 "설정 찾기"로 모든 묶음에서 찾기
 * <dialog>라 바깥은 막힌다. 휴대폰에서는 화면 가득.
 */
import { COLOR_CHOICES, COLOR_ITEMS, FIT_MAX_CHOICES, FONT_SIZE_CHOICES, FONT_SIZES, fontSizePx, ROW_HEIGHT_CHOICES, SORT_COLORS, SORT_COLOR_CHOICES, sortColorValue, themeOf, type Appearance, type AppearanceKey, type AppearancePreset, type ColorItem, type GridTheme, type SharedAppearance, type SortColor, type TableAppearance } from '../core/appearance.js'
import { ownValue } from '../core/layers.js'
import type { PickableTool, ToolbarStyle, ToolSlot } from '../core/appearance.js'
import type { AnyRow, CombGridTexts, PagingStyle, ToolbarItem } from '../core/types.js'
import { buildColumnPanel, buildElement, type ChooserTarget, type ColumnPanel } from './ColumnChooser.js'
import { closeOnBackdrop } from './popup.js'
import { sortChips } from './sortChips.js'
import { getLocale } from '../i18n/index.js'

/** 설정 창 묶음: 내 세팅 · 컬럼 · 모양 · 글자·값 · 페이지·합계·카드 · 동작 · 일반 */
export type SettingsSection = 'preset' | 'columns' | 'look' | 'text' | 'page' | 'action' | 'more'
/** 처음 열 묶음. 예전 이름 view(→ 모양)·paging·table·card(→ 페이지·합계·카드)도 받음 */
export type SettingsTab = SettingsSection | 'view' | 'paging' | 'table' | 'card'

/** 고른 값(없으면 기본을 따름)과 기본값 */
interface Setting<T> {
  own: T | undefined
  base: T
}
/** 표에만 있는 항목 */
interface TableItems {
  pageSize: number
  tree: boolean
  merge: boolean
  summary: boolean
}

export interface SettingsTarget<R = AnyRow> {
  texts: CombGridTexts
  /** 컬럼 묶음 (없으면 없음) */
  columns?: ChooserTarget<R>
  /** 내 세팅에 담지 않는 이 표의 항목: 쪽 크기·트리·합치기·합계 (이 표에 없는 것은 빠짐. 그릴 때마다 새로 읽음) */
  table?: {
    get(): { [K in keyof TableItems]?: Setting<TableItems[K]> }
    /** 한 쪽 행 수 후보 */
    sizes?: number[]
    /** 바꿀 항목만. undefined = 기본으로 */
    set(patch: Partial<TableItems>): void
  }
  /** 보기 설정 */
  appearance?: {
    /** table = 이 표에서 고른 것, shared = 사용자의 기본값, base = 이 표에서 아무것도 안 골랐을 때, now = 지금 값, uncolored = 이 표의 항목별 색만 뺀 값 */
    state(): { table?: TableAppearance; shared: SharedAppearance; base: Appearance; now: Appearance; uncolored: Appearance }
    themes: GridTheme[]
    /** 개발자 기본 테마 (사용자가 고르지 않았을 때 표시) */
    developerTheme?: string
    /** 개발자가 틀 고정을 켰는지 (껐으면 컬럼·행 고정 줄을 안 보임) */
    freezable: boolean
    /** 합계 줄이 있는 표 (합계 줄 자리 고르기를 보임) */
    hasSummary?: boolean
    /** 개발자가 표 안 스크롤로 정했는지 (스크롤 고르기의 기본) */
    innerScrollByDefault?: boolean
    /** 개발자가 처음 고정 행을 줬는지 (행 고정 켜기의 기본) */
    rowFreezeByDefault?: boolean
    /** 이 표에 카드 보기가 있는지 (있으면 카드 줄을 보임) */
    cardView?: boolean
    /** 보기 단추가 넓은 화면에도 늘 나오는 그리드 */
    hasViews?: boolean
    /** 툴바가 있는 표 (툴바 모양을 보임) */
    hasToolbar?: boolean
    /** 사용자가 보이고 숨길 수 있는 툴바 단추 (놓이는 순서) */
    tools?(): PickableTool[]
    /** 고를 수 있는 툴바 단추와 검색 칸을 그 순서로 ([설정]도 들어 있다). order가 없으면 기본 순서 */
    orderedTools?(order: ToolSlot[] | undefined): ToolSlot[]
    /** 개발자가 툴바에 적은 단추 (안 골랐을 때 보이는 것) */
    listedTools?: (ToolbarItem | PickableTool)[]
    /** 아무도 정하지 않았을 때의 값 (그리드 옵션 → 그리드 기본값) */
    fallback: { striped: boolean; rowNumbers: boolean; sortAlways: boolean; floatingHeader: boolean; pagingStyle: PagingStyle; fitMax: number }
    /** 표를 넣은 자리의 글자 크기 px (잴 수 없으면 0) */
    siteFontSize: number
    change(patch: Partial<Appearance>): void
    /** 쪽 넘김이 있는 표. blockSize = 번호 묶음 크기 */
    paging?: { blockSize: number }
    /** 고칠 수 있는 칸이 있는 표 (Enter 뒤 이동을 보임) */
    editable?: boolean
    /** 묻는 단추가 있는 표 (묻기 끄기를 보임) */
    hasConfirm?: boolean
    /** 내 설정 옮기기: 설정 글 만들기·붙여 넣은 글 적용 (잘못된 글이면 false) */
    mine?: { text(): string; apply(text: string): boolean }
    /** 언어 고르기 (없으면 안 보임). 고르면 지금까지 바꾼 것을 저장하고 창이 그 언어로 다시 열린다 */
    language?: { current: string; choices: { code: string; name: string }[]; pick(code: string): void }
  }
  /** 내 세팅 (모두 바로 저장됨) */
  presets?: {
    get(): { presets: AppearancePreset[]; star?: string }
    isFull(): boolean
    apply(id: string): void
    /** 마지막 적용을 되돌림 */
    undo(): void
    /** 지금 모양 저장. id를 주면 덮어쓰기 */
    save(name: string, id?: string): void
    rename(id: string, name: string): void
    remove(id: string): void
    setDefault(id: string | null): void
  }
  /** 이 표에서 바꾼 것을 모두 지움 */
  resetAll?(): void
  /** 취소: 창을 연 뒤 바꾼 이 표 설정을 되돌림 (바꾸면 바로 보이고, 저장해야 남는다) */
  revert?(): void
  start?: SettingsTab
  closed?(): void
}

/** PC에 깔린 글꼴인지 (글자 폭을 기본 글꼴과 견줌. 웹 글꼴은 안 봄) */
function isFontInstalled(value: string): boolean {
  const _canvas = document.createElement('canvas').getContext('2d')
  if (!_canvas) return true
  const _sample = '가나다라 mmmmlli 0123'
  const _first = value.split(',')[0].trim()
  for (const fallback of ['monospace', 'serif']) {
    _canvas.font = `40px ${fallback}`
    const _base = _canvas.measureText(_sample).width
    _canvas.font = `40px ${_first}, ${fallback}`
    if (Math.abs(_canvas.measureText(_sample).width - _base) > 0.5) return true
  }
  return false
}

/** 글꼴 후보는 언어 파일마다 다르다(한국어 맑은 고딕…, 중국어 微软雅黑…): 언어별로 한 번만 잰다 */
const installedFonts = new Map<string, { name: string; value: string }[]>()
const fontsOnThisPc = () => {
  const _locale = getLocale()
  let _fonts = installedFonts.get(_locale.code)
  if (!_fonts) installedFonts.set(_locale.code, (_fonts = _locale.fonts.filter((f) => isFontInstalled(f.value))))
  return _fonts
}

const SORT_SAMPLE = '<svg viewBox="0 0 7 11" aria-hidden="true"><path d="M3.5 0 7 4.2H0z"/><path d="M3.5 11 0 6.8h7z" fill-opacity=".28"/></svg>'

export function openSettingsDialog<R = AnyRow>(target: SettingsTarget<R>): { close(): void } {
  const _texts = target.texts
  const _a = target.appearance
  const _t = target.table
  const _p = target.presets
  const _tableHas = _t?.get() ?? {}
  const _hasPage = !!(_tableHas.pageSize || _tableHas.summary || _a?.paging || _a?.hasSummary || _a?.cardView)
  const _hasMore = !!(target.resetAll || _a?.mine || _a?.language)
  const _sections: SettingsSection[] = [
    ...(target.columns ? ['columns' as const] : []),
    ...(_a ? ['look' as const, 'text' as const] : []),
    ...(_a || _hasPage || _tableHas.tree || _tableHas.merge ? ['page' as const] : []),
    ...(_p ? ['preset' as const] : _hasMore ? ['more' as const] : []),
  ]
  const _oldNames: Partial<Record<SettingsTab, SettingsSection>> = { view: 'look', paging: 'page', table: 'page', card: 'page', action: 'page', ...(_p ? { more: 'preset' as const } : {}) }
  const _wanted = target.start && (_oldNames[target.start] ?? (target.start as SettingsSection))
  let _section: SettingsSection = _wanted && _sections.includes(_wanted) ? _wanted : target.columns ? 'columns' : _sections[0]
  const _hasNav = _sections.length > 1
  /** 휴대폰: 목록 화면을 보는 중 (PC에서는 늘 목록과 내용이 같이 보임) */
  let _atList = false
  let _query = ''
  const _columnPanel: ColumnPanel | null = target.columns ? buildColumnPanel(target.columns) : null
  const _sectionLabel: Record<SettingsSection, string> = {
    preset: _texts.secPreset, columns: _texts.tabColumns, look: _texts.secLook, text: _texts.secText, page: _texts.secView, action: _texts.secAction, more: _texts.secManage,
  }
  const _isPhone = () => typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 560px)').matches

  const _dialog = buildElement('dialog', { className: `cg-chooser cg-settings${_hasNav ? ' cg-set-has-nav' : ''}`, 'aria-label': _texts.settingsTitle })
  const _body = buildElement('div', { className: 'cg-chooser-body' })
  const _head = buildElement('div', { className: 'cg-set-head' })
  const _main = buildElement('div', { className: 'cg-set-main' })
  const _nav = buildElement('nav', { className: 'cg-set-nav', 'aria-label': _texts.settingsTitle })
  const _content = buildElement('div', { className: 'cg-set-content' })
  /** 내용 머리: 지금 연 화면의 이름과 그 화면만 되돌리는 [초기화] */
  const _contentHead = buildElement('div', { className: 'cg-set-content-head' })
  const _contentTitle = buildElement('h3', { className: 'cg-set-content-title' })
  const _panel = buildElement('div', { className: 'cg-set-panel', role: 'region' })
  const _foot = buildElement('div', { className: 'cg-chooser-foot' })
  const _search = buildElement('input', { type: 'search', className: 'cg-set-search', placeholder: _texts.settingsSearch, 'aria-label': _texts.settingsSearch, 'data-key': 'search' })
  _content.append(_contentHead, _panel)
  _main.append(...(_hasNav ? [_nav] : []), _content)
  _body.append(_head, _main, _foot)
  _dialog.append(_body)

  let _isClosed = false
  /** save = 저장 (컬럼 적용, 바꾼 것 남김) · 아니면 취소 (컬럼을 버리고 이 표 설정을 연 때로 되돌림) */
  const _close = (save: boolean) => {
    if (_isClosed) return
    _isClosed = true
    if (save && _columnPanel?.isDirty()) _columnPanel.apply()
    else _columnPanel?.cancel()
    if (!save) target.revert?.()
    if (_dialog.open) _dialog.close()
    _dialog.remove()
    target.closed?.()
  }

  const _button = (text: string, onclick: () => void, className?: string, key?: string) => buildElement('button', { type: 'button', className, text, onclick, ...(key ? { 'data-key': key } : {}) })

  // ------------------------------------------------------------------ 값 고르기 줄

  const _change = (patch: Partial<Appearance>) => {
    _a!.change(patch)
    _draw()
  }
  const _setTable = (patch: Partial<TableItems>) => {
    _t!.set(patch)
    _draw()
  }
  const _settingOf = <K extends AppearanceKey>(key: K, fallback: NonNullable<Appearance[K]>): Setting<NonNullable<Appearance[K]>> => {
    const _state = _a!.state()
    return { own: ownValue(key, _state.table, _state.shared, _state.now, fallback) as NonNullable<Appearance[K]> | undefined, base: (_state.base[key] ?? fallback) as NonNullable<Appearance[K]> }
  }
  const _defaultText = (text: string) => _texts.valueDefault.replace('{v}', text)

  /** 이 표에서 바꾼 항목인지 */
  const _hasOwn = (key: AppearanceKey) => {
    const _state = _a!.state()
    return _state.table?.[key] !== undefined || (!!_state.table?.dev?.includes(key) && _state.shared[key] !== undefined)
  }

  /** 한 줄: 이름, 고르는 것들, 바꾼 것이 있으면 되돌리기 */
  const _line = (label: string, controls: HTMLElement[], keys: AppearanceKey[], tableKeys: (keyof TableItems)[] = [], note?: string): HTMLElement => {
    const _isOwn = keys.some(_hasOwn) || tableKeys.some((key) => _t?.get()[key]?.own !== undefined)
    const _undo = buildElement('button', {
      type: 'button', className: 'cg-set-undo', title: _texts.undoTitle, 'aria-label': _texts.undoLabel.replace('{name}', label), 'data-key': `undo:${keys[0] ?? tableKeys[0]}`,
      onclick: () => {
        if (tableKeys.length) _t!.set(Object.fromEntries(tableKeys.map((key) => [key, undefined])))
        if (keys.length) _a!.change(Object.fromEntries(keys.map((key) => [key, undefined])))
        _draw()
      },
    })
    _undo.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>'
    return buildElement('div', { className: 'cg-set-row cg-set-line' }, [
      buildElement('span', { className: 'cg-set-label', text: label }),
      buildElement('div', { className: 'cg-set-controls' }, controls),
      ...(_isOwn ? [_undo] : []),
      ...(note ? [buildElement('p', { className: 'cg-set-note', text: note })] : []),
    ])
  }
  /** 버튼 여럿 중 하나. 기본값과 같은 것을 고르면 바꾼 것을 지운다 */
  const _seg = <T extends string | number | boolean>(key: string, label: string, choices: { value: T; text: string }[], setting: Setting<T>, pick: (value: T | undefined) => void): HTMLElement =>
    buildElement('div', { className: 'cg-set-seg', role: 'group', 'aria-label': label }, choices.map((c) => buildElement('button', {
      type: 'button', 'aria-pressed': String((setting.own ?? setting.base) === c.value), 'data-key': `${key}:${c.value}`, text: c.text, ...(c.value === setting.base ? { title: _texts.defaultMark } : {}), onclick: () => pick(c.value === setting.base ? undefined : c.value),
    })))
  /** 켜고 끄기 스위치 */
  const _switch = (key: string, label: string, setting: Setting<boolean>, pick: (value: boolean | undefined) => void, text?: string): HTMLElement => {
    const _isOn = setting.own ?? setting.base
    return buildElement('button', {
      type: 'button', className: 'cg-set-switch', role: 'switch', 'aria-checked': String(_isOn), 'aria-label': text ? `${label} ${text}` : label, 'data-key': `${key}:switch`, onclick: () => pick(!_isOn === setting.base ? undefined : !_isOn),
    }, [buildElement('i', { 'aria-hidden': 'true' }), ...(text ? [buildElement('span', { text })] : [])])
  }
  /** 줄 옆에 붙는 작은 고르기 */
  const _pickBox = <T extends string | number>(key: string, label: string, choices: { value: T; text: string }[], setting: Setting<T>, pick: (value: T | undefined) => void, before = ''): HTMLElement => {
    const _select = buildElement('select', { className: 'cg-set-select cg-set-mini', 'aria-label': label, 'data-key': key }, choices.map((c) => buildElement('option', { value: String(c.value), text: c.text })))
    _select.value = String(setting.own ?? setting.base)
    _select.addEventListener('change', () => { const _value = choices.find((c) => String(c.value) === _select.value)!.value; pick(_value === setting.base ? undefined : _value) })
    return before ? buildElement('label', { className: 'cg-set-beside' }, [buildElement('span', { text: before }), _select]) : _select
  }
  type Choices<K extends AppearanceKey> = { value: NonNullable<Appearance[K]> & (string | number); text: string }[]
  const _patchOf = <K extends AppearanceKey>(key: K) => (value: unknown) => _change({ [key]: value } as Partial<Appearance>)
  const _segOf = <K extends AppearanceKey>(key: K, label: string, choices: Choices<K>, fallback: NonNullable<Appearance[K]>) => _seg(key, label, choices as { value: string | number; text: string }[], _settingOf(key, fallback) as Setting<string | number>, _patchOf(key))
  const _pickOf = <K extends AppearanceKey>(key: K, label: string, choices: Choices<K>, fallback: NonNullable<Appearance[K]>, before = '') => _pickBox(key, label, choices as { value: string | number; text: string }[], _settingOf(key, fallback) as Setting<string | number>, _patchOf(key), before)
  const _switchOf = (key: 'striped' | 'currentRow' | 'negativeRed' | 'headWrap' | 'oneLine' | 'floatingHeader' | 'freezable' | 'rightFreeze' | 'rowFreeze' | 'askConfirm' | 'viewSwitch' | 'cardLabel' | 'rowNumbers', label: string, fallback: boolean, text?: string) => _switch(key, label, _settingOf(key, fallback), _patchOf(key), text)
  const _choice = <K extends AppearanceKey>(key: K, label: string, choices: Choices<K>, fallback: NonNullable<Appearance[K]>) => _line(label, [_segOf(key, label, choices, fallback)], [key])
  const _onOff = (key: Parameters<typeof _switchOf>[0], label: string, fallback: boolean) => _line(label, [_switchOf(key, label, fallback)], [key])

  /** 가끔 쓰는 항목: 묶음마다 접어 둔다. 찾기에서는 모두 펼쳐서 찾는다 */
  const _opened = new Set<SettingsSection>()
  let _isSearch = false
  const _more = (section: SettingsSection, names: string, keys: AppearanceKey[], rows: HTMLElement[]): HTMLElement[] => {
    if (!rows.length || _isSearch) return rows
    const _isOpen = _opened.has(section), _count = keys.filter(_hasOwn).length
    return [buildElement('button', {
      type: 'button', className: 'cg-set-more', 'aria-expanded': String(_isOpen), 'data-key': `more:${section}`, onclick: () => { _isOpen ? _opened.delete(section) : _opened.add(section); _draw() },
    }, [_isOpen ? _texts.moreClose : _texts.moreOpen, ...(_isOpen ? [] : [buildElement('span', { text: names })]), ...(!_isOpen && _count ? [buildElement('span', { text: `· ${_texts.moreChanged.replace('{n}', String(_count))}` })] : []), buildElement('i', { 'aria-hidden': 'true' })]), ...(_isOpen ? rows : [])]
  }

  /** 행 번호: 컬럼 화면 위쪽에서 고른다 */
  const _numberSetting = (): Setting<string> => {
    const _on = _settingOf('rowNumbers', _a!.fallback.rowNumbers), _mark = _settingOf('rowMark', 'plain')
    const _isOn = _on.own ?? _on.base
    return { own: _on.own === undefined && _mark.own === undefined ? undefined : _isOn ? _mark.own ?? _mark.base : 'off', base: _on.base ? _mark.base : 'off' }
  }
  const _setNumber = (value: string | undefined) => {
    const _on = _settingOf('rowNumbers', _a!.fallback.rowNumbers).base, _mark = _settingOf('rowMark', 'plain').base, _want = value ?? (_on ? _mark : 'off')
    _change({ rowNumbers: (_want !== 'off') === _on ? undefined : _want !== 'off', rowMark: _want === 'off' || _want === _mark ? undefined : (_want as Appearance['rowMark']) })
  }
  const _numberBox = () => _pickBox('rowNumbers', _texts.viewRowNumbers, [{ value: 'off', text: _texts.numberOff }, { value: 'plain', text: _texts.numberPlain }, { value: 'check', text: _texts.numberCheck }, { value: 'box', text: _texts.numberBox }], _numberSetting(), _setNumber)
  const _rowNumbersRow = () => _line(_texts.viewRowNumbers, [_numberBox()], ['rowNumbers', 'rowMark'])
  const _numberCheck = _a && _columnPanel ? buildElement('label', { className: 'cg-set-check' }) : null
  if (_numberCheck) _columnPanel!.addCheck(_numberCheck)
  const _now = () => _a!.state().now

  /** 묶음마다 맡는 항목 (바꾼 표시·묶음 기본으로) */
  const _keysOf: Partial<Record<SettingsSection, AppearanceKey[]>> = {
    look: ['theme', 'colors', 'gridLines', 'lineTone', 'radius', 'sortIcon', 'sortIndicator', 'sortColor', 'striped', ...(_numberCheck ? [] : ['rowNumbers' as const, 'rowMark' as const]), 'currentRow', 'toolbarStyle', 'toolbarLabel', 'tools', 'toolOrder'],
    text: ['fontSize', 'font', 'density', 'rowHeight', 'oneLine', 'fitMax', 'cellText', 'emptyMark', 'dateFormat', 'negativeRed', 'headFont', 'headFontSize', 'headWeight', 'headWrap', 'bodyWeight'],
    page: ['scrollMode', 'floatingHeader', 'freezable', 'rightFreeze', 'rowFreeze', 'handleSize', 'summaryPosition', 'pagingStyle', 'pagerPosition', 'viewSwitch', 'cardSize', 'cardLabel', 'enterMove', 'askConfirm'],
  }
  const _tableKeysOf: Partial<Record<SettingsSection, (keyof TableItems)[]>> = { page: ['pageSize', 'summary', 'tree', 'merge'] }
  const _isChanged = (section: SettingsSection) => {
    const _items = _t?.get() ?? {}
    if (_tableKeysOf[section]?.some((key) => _items[key]?.own !== undefined)) return true
    if (!_a) return false
    return (section === 'columns' && _numberCheck ? ['rowNumbers' as const, 'rowMark' as const] : _keysOf[section] ?? []).some(_hasOwn)
  }
  const _resetSection = (section: SettingsSection) => {
    if (section === 'columns') {
      _columnPanel?.reset()
      if (_numberCheck) _change({ rowNumbers: undefined, rowMark: undefined })
      return
    }
    const _tableKeys = (_tableKeysOf[section] ?? []).filter((key) => _t?.get()[key]?.own !== undefined)
    if (_tableKeys.length) _t!.set(Object.fromEntries(_tableKeys.map((key) => [key, undefined])))
    if (_a) _a.change(Object.fromEntries((_keysOf[section] ?? []).map((key) => [key, undefined])))
    _draw()
  }

  // ------------------------------------------------------------------ 내 세팅

  /** 세팅 줄에서 하는 중인 일 (이름 바꾸기, 덮어쓰기·지우기 묻기) */
  let _presetTask: { id: string; kind: 'rename' | 'overwrite' | 'remove' } | null = null
  let _applied: string | null = null
  const _setTask = (task: typeof _presetTask) => {
    _presetTask = task
    _draw()
  }
  const _presetRow = (preset: AppearancePreset, isStarred: boolean): HTMLElement => {
    const _done = (run: () => void) => () => {
      run()
      _setTask(null)
    }
    const _key = (name: string) => `preset:${name}:${preset.id}`
    const _cancel = _button(_texts.chooserCancel, () => _setTask(null), undefined, _key('cancel'))
    if (_presetTask?.id === preset.id && _presetTask.kind === 'rename') {
      const _input = buildElement('input', { type: 'text', className: 'cg-set-input', maxlength: '40', 'aria-label': _texts.presetName, 'data-key': _key('name') })
      _input.value = preset.name
      const _save = _done(() => _p!.rename(preset.id, _input.value))
      _input.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); _save() } })
      return buildElement('li', { className: 'cg-set-preset' }, [_input, _button(_texts.chooserApply, _save, undefined, _key('ok')), _cancel])
    }
    if (_presetTask?.id === preset.id) {
      const _isRemove = _presetTask.kind === 'remove'
      const _ask = !_isRemove ? _texts.presetOverwriteAsk : isStarred ? _texts.presetRemoveStarAsk : _texts.presetRemoveAsk
      return buildElement('li', { className: 'cg-set-preset cg-set-preset-ask' }, [
        buildElement('span', { text: `${preset.name}: ${_ask}` }),
        _button(_isRemove ? _texts.presetRemove : _texts.presetOverwrite, _done(() => (_isRemove ? _p!.remove(preset.id) : _p!.save(preset.name, preset.id))), undefined, _key('ok')),
        _cancel,
      ])
    }
    const _starLabel = isStarred ? _texts.presetUnstar : _texts.presetStar
    return buildElement('li', { className: 'cg-set-preset' }, [
      buildElement('button', {
        type: 'button', className: 'cg-set-star', 'aria-pressed': String(isStarred), title: _starLabel, 'aria-label': `${preset.name} ${_starLabel}`, 'data-key': _key('star'), text: isStarred ? '★' : '☆',
        onclick: _done(() => _p!.setDefault(isStarred ? null : preset.id)),
      }),
      buildElement('button', {
        type: 'button', className: 'cg-set-preset-apply', title: _texts.presetApply, 'data-key': _key('apply'),
        onclick: _done(() => {
          _p!.apply(preset.id)
          _applied = preset.name
        }),
      }, [preset.name, ...(isStarred ? [buildElement('span', { className: 'cg-set-preset-mark', text: _texts.presetStarred })] : [])]),
      _button(_texts.presetOverwrite, () => _setTask({ id: preset.id, kind: 'overwrite' }), 'cg-set-link', _key('overwrite')),
      _button(_texts.presetRename, () => _setTask({ id: preset.id, kind: 'rename' }), 'cg-set-link', _key('rename')),
      _button(_texts.presetRemove, () => _setTask({ id: preset.id, kind: 'remove' }), 'cg-set-link', _key('remove')),
    ])
  }
  const _presetPanel = (): HTMLElement[] => {
    const { presets: _list, star: _star } = _p!.get()
    const _name = buildElement('input', { type: 'text', className: 'cg-set-input', maxlength: '40', placeholder: _texts.presetDefaultName.replace('{n}', String(_list.length + 1)), 'aria-label': _texts.presetName, 'data-key': 'preset:new' })
    const _save = () => {
      _p!.save(_name.value)
      _draw()
    }
    _name.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); _save() } })
    return [
      buildElement('p', { className: 'cg-set-scope', text: _texts.presetHelp }),
      buildElement('div', { className: 'cg-set-preset-status', role: 'status' }, _applied === null ? [] : [
        _texts.presetApplied.replace('{name}', _applied),
        _button(_texts.presetUndo, () => {
          _p!.undo()
          _applied = null
          _draw()
        }, 'cg-set-link', 'preset:undo'),
      ]),
      _list.length
        ? buildElement('ul', { className: 'cg-set-presets' }, _list.map((p) => _presetRow(p, p.id === _star)))
        : buildElement('p', { className: 'cg-set-empty', text: _texts.presetEmpty }),
      _p!.isFull()
        ? buildElement('p', { className: 'cg-set-scope', text: _texts.presetFull })
        : buildElement('div', { className: 'cg-set-preset-new' }, [_name, _button(_texts.presetSave, _save, undefined, 'preset:save')]),
    ]
  }

  // ------------------------------------------------------------------ 모양

  const _themeRow = (): HTMLElement => {
    const _state = _a!.state()
    const _own = ownValue('theme', _state.table, _state.shared, _state.now, _a!.developerTheme)
    const _baseName = _state.base.theme ?? _a!.developerTheme
    const _nameOf = (theme: GridTheme) => getLocale().themes[theme.name] ?? theme.label
    const _sample = (theme: GridTheme | undefined) => buildElement('span', { className: 'cg-set-theme-sample', 'aria-hidden': 'true' },
      (theme ? [theme.colors.head, '#fff', theme.colors.even, theme.colors.selected] : ['#fff', '#fff', '#fff', '#fff']).map((color) => buildElement('i', { style: `background:${color}` })))
    const _item = (name: string | undefined, theme: GridTheme | undefined, text: string) => buildElement('button', {
      type: 'button', className: 'cg-set-theme', 'aria-pressed': String(_own === name), 'data-key': `theme:${name ?? 'default'}`, title: text,
      onclick: () => _change({ theme: name, colors: undefined }),
    }, [_sample(theme), text])
    const _base = _baseName ? themeOf(_baseName, _a!.themes) : undefined
    return buildElement('div', { className: 'cg-set-row cg-set-col' }, [
      buildElement('span', { className: 'cg-set-label', text: _texts.viewTheme }),
      buildElement('div', { className: 'cg-set-themes', role: 'group', 'aria-label': _texts.viewTheme }, [
        _item(undefined, _base, _defaultText(_base ? _nameOf(_base) : _texts.themeSite)),
        ..._a!.themes.map((theme) => _item(theme.name, theme, _nameOf(theme))),
      ]),
    ])
  }

  /** 항목별 색: 테마에 어울리는 묶음만. 맨 앞은 기본(테마대로) */
  const _colorsRow = (): HTMLElement => {
    const { table: _table, now: _shown, uncolored: _uncolored } = _a!.state()
    const _themeName = _shown.theme ?? _a!.developerTheme
    const _theme = themeOf(_themeName, _a!.themes)
    const _itemLabel: Record<ColorItem, string> = { head: _texts.colorHead, even: _texts.colorEven, hover: _texts.colorHover, current: _texts.colorCurrent, selected: _texts.colorSelected }
    const _colorNames = getLocale().colors
    const _set = (item: ColorItem, value: string | undefined) => {
      const _colors = { ..._table?.colors, [item]: value }
      if (value === undefined) delete _colors[item]
      _change({ colors: Object.keys(_colors).length ? _colors : undefined })
    }
    const _rows = COLOR_ITEMS.filter((item) => item !== 'current' || _shown.currentRow).map((item) => {
      const _own = _table?.colors?.[item]
      const _base = _uncolored.colors?.[item] ?? (_themeName ? _theme.colors[item] : undefined)
      const _nameOf = (value: string) => {
        const _choice = COLOR_CHOICES[item].find((c) => c.value === value)
        return _choice ? _colorNames[_choice.name] ?? _choice.name : value
      }
      const _swatch = (value: string | undefined, isPressed: boolean, label: string, key: string, text?: string) => buildElement('button', {
        type: 'button', className: `cg-set-swatch${text ? ' cg-set-swatch-default' : ''}`, style: text ? '' : `background:${value}`, title: label, 'aria-label': `${_itemLabel[item]} ${label}`,
        'aria-pressed': String(isPressed), 'data-key': `color:${item}:${key}`, onclick: () => _set(item, key === 'default' ? undefined : value),
      }, text ? [buildElement('i', { style: value ? `background:${value}` : '', 'aria-hidden': 'true' }), text] : [])
      const _choices = COLOR_CHOICES[item].filter((c) => _theme.families.includes(c.family) || c.value === _own)
      return buildElement('div', { className: 'cg-set-color-row' }, [
        buildElement('span', { className: 'cg-set-color-name', text: _itemLabel[item] }),
        buildElement('div', { className: 'cg-set-swatches', role: 'group', 'aria-label': _itemLabel[item] }, [
          _swatch(_base, !_own, _defaultText(_base ? _nameOf(_base) : _texts.themeSite), 'default', _texts.colorDefault),
          ..._choices.map((c) => _swatch(c.value, c.value === _own, _nameOf(c.value), c.value)),
        ]),
      ])
    })
    return buildElement('div', { className: 'cg-set-row cg-set-col' }, [buildElement('span', { className: 'cg-set-label', text: _texts.viewColors }), ..._rows])
  }

  /** 정렬 표시 색: 단추마다 ▲▼ 견본 + 직접 고르기 */
  const _sortColorRow = (): HTMLElement => {
    const _names = getLocale().sortColors
    const { own: _own, base: _base } = _settingOf('sortColor', 'text')
    const _nameOf = (color: SortColor) => (color.startsWith('#') ? color : _names[color as keyof typeof _names])
    const _colorStyle = (color: SortColor) => (sortColorValue(color) ? `color:${sortColorValue(color)}` : '')
    const _item = (value: SortColor | undefined, label: string, color: SortColor, text = '') => {
      const _element = buildElement('button', {
        type: 'button', className: `cg-set-sortcolor${text ? ' cg-set-sortcolor-default' : ''}`, title: label, 'aria-label': `${_texts.viewSortColor} ${label}`,
        'aria-pressed': String(_own === value), 'data-key': `sortColor:${value ?? 'default'}`, style: _colorStyle(color), onclick: () => _change({ sortColor: value }),
      })
      _element.innerHTML = SORT_SAMPLE
      if (text) _element.append(buildElement('span', { text }))
      return _element as HTMLElement
    }
    const _custom = _own?.startsWith('#') ? _own : ''
    const _picker = buildElement('label', { className: 'cg-set-sortcolor cg-set-sortcolor-custom', title: _texts.sortColorCustom, 'aria-pressed': String(!!_custom), style: _custom ? `color:${_custom}` : '' })
    _picker.innerHTML = SORT_SAMPLE
    const _input = buildElement('input', { type: 'color', 'aria-label': `${_texts.viewSortColor} ${_texts.sortColorCustom}`, 'data-key': 'sortColor:custom' })
    _input.value = _custom || '#4a7cf7'
    _input.addEventListener('change', () => _change({ sortColor: _input.value.toLowerCase() as SortColor }))
    _picker.append(_input, buildElement('span', { className: 'cg-set-sortcolor-plus', 'aria-hidden': 'true', text: '+' }))
    return _line(_texts.viewSortColor, [
      buildElement('div', { className: 'cg-set-swatches', role: 'group', 'aria-label': _texts.viewSortColor }, [
        _item(undefined, _nameOf(_base), _base, _nameOf(_base)),
        ...SORT_COLORS.filter((c) => c.name !== _base && (SORT_COLOR_CHOICES.includes(c.name) || c.name === _own)).map((c) => _item(c.name, _names[c.name], c.name)),
        _picker,
      ]),
    ], ['sortColor'])
  }

  /** 툴바 모양과 보일 단추. 글자 단추 모양은 개발자가 처음 값으로 정한 표에서만 고를 수 있다 */
  const _toolbarRows = (): HTMLElement[] => {
    if (!_a?.hasToolbar) return []
    const _styles: { value: ToolbarStyle; text: string }[] = [{ value: 'bar', text: _texts.toolbarStyleBar }, { value: 'icons', text: _texts.toolbarStyleIcons }, { value: 'none', text: _texts.toolbarStyleNone }]
    const _state = _a.state()
    if ([_state.base.toolbarStyle, _state.now.toolbarStyle].includes('buttons')) _styles.push({ value: 'buttons', text: _texts.toolbarStyleButtons })
    const _tools = _a.tools?.() ?? []
    const _rows = [_line(_texts.viewToolbarStyle, [_segOf('toolbarStyle', _texts.viewToolbarStyle, _styles, 'bar')], ['toolbarStyle'], [], _state.now.toolbarStyle === 'none' ? _texts.toolbarNoneHelp : undefined)]
    // 글자 버튼은 늘 글자가 있고, 숨긴 툴바에는 버튼이 없다
    if (['bar', 'icons'].includes(_state.now.toolbarStyle ?? 'bar')) _rows.push(_choice('toolbarLabel', _texts.viewToolbarLabel, [{ value: 'hover', text: _texts.toolbarLabelHover }, { value: 'always', text: _texts.toolbarLabelAlways }], 'hover'))
    if (!_tools.length) return _rows
    const _names: Record<PickableTool, string> = { search: _texts.searchPlaceholder, filter: _texts.toolbarFilter, oneLine: _texts.toolbarOneLine, expand: _texts.toolbarExpandAll, columns: _texts.toolbarColumns, goRow: _texts.toolbarGoRow, excel: _texts.toolbarExcel, csv: _texts.toolbarCsv }
    const _shownIn = (tools: Appearance['tools'], item: PickableTool) => tools?.[item] ?? !!_a!.listedTools?.includes(item)
    const _toggle = (item: PickableTool) => {
      const _next = Object.fromEntries(_tools.map((t) => [t, t === item ? !_shownIn(_state.now.tools, t) : _shownIn(_state.now.tools, t)])) as NonNullable<Appearance['tools']>
      // 기본과 똑같아지면 고른 것을 지운다 (기본이 바뀌면 따라가게)
      _change({ tools: _tools.every((t) => _next[t] === _shownIn(_state.base.tools, t)) ? undefined : _next })
    }
    const _toolButton = (item: PickableTool) => buildElement('button', {
      type: 'button', 'aria-pressed': String(_shownIn(_state.now.tools, item)), 'data-key': `tools:${item}`, 'data-sort': item, text: _names[item], onclick: () => _toggle(item),
    })
    // [설정]은 옮길 수만 있다 (숨기면 되돌릴 길이 없다)
    const _order = _a.orderedTools?.(_state.now.toolOrder) ?? []
    const _box = buildElement('div', { className: 'cg-set-toggles cg-set-tools', role: 'group', 'aria-label': _texts.viewTools },
      _order.map((item) => (item !== 'settings' ? _toolButton(item) : buildElement('button', { type: 'button', 'aria-pressed': 'true', 'aria-disabled': 'true', 'data-key': 'tool-settings', 'data-sort': item, text: _texts.toolbarSettings }))))
    // 기본과 같은 순서가 되면 정한 것을 지운다
    sortChips(_box, (order) => _change({ toolOrder: order.join() === _a!.orderedTools!(_state.base.toolOrder).join() ? undefined : order as ToolSlot[] }), _draw)
    _rows.push(_line(_texts.viewTools, [_box], ['tools', 'toolOrder'], [], _texts.viewToolsHelp))
    return _rows
  }

  const _lookPanel = (): HTMLElement[] => {
    const _sort = _settingOf('sortIndicator', _a!.fallback.sortAlways ? 'always' : 'active')
    const _always: Setting<boolean> = { own: _sort.own === undefined ? undefined : _sort.own === 'always', base: _sort.base === 'always' }
    return [
      _themeRow(),
      _line(_texts.viewGridLines, [
        _segOf('gridLines', _texts.viewGridLines, [{ value: 'all', text: _texts.lineAll }, { value: 'inner', text: _texts.lineInner }, { value: 'ticks', text: _texts.lineTicks }, { value: 'rows', text: _texts.lineRows }], 'all'),
        _pickOf('lineTone', _texts.viewLineTone, [{ value: 'light', text: _texts.lineToneLight }, { value: 'normal', text: _texts.lineToneNormal }, { value: 'strong', text: _texts.lineToneStrong }], 'normal'),
      ], ['gridLines', 'lineTone']),
      _choice('radius', _texts.viewRadius, [{ value: 0, text: _texts.radiusSquare }, { value: 4, text: _texts.radiusNormal }, { value: 8, text: _texts.radiusRound }], 4),
      _line(_texts.viewSortIcon, [
        _segOf('sortIcon', _texts.viewSortIcon, [{ value: 'arrow', text: _texts.sortIconArrow }, { value: 'tri', text: _texts.sortIconTriangle }, { value: 'both', text: _texts.sortIconBoth }], 'arrow'),
        _switch('sortIndicator', _texts.viewSortIcon, _always, (value) => _change({ sortIndicator: value === undefined ? undefined : value ? 'always' : 'active' }), _texts.sortIconEvery),
      ], ['sortIcon', 'sortIndicator']),
      _onOff('striped', _texts.viewStriped, _a!.fallback.striped),
      ...(_numberCheck ? [] : [_rowNumbersRow()]),
      _onOff('currentRow', _texts.viewCurrentRow, false),
      ..._more('look', _a!.hasToolbar ? _texts.moreLookTools : _texts.moreLook, ['colors', 'sortColor', 'toolbarStyle', 'toolbarLabel', 'tools', 'toolOrder'], [_colorsRow(), _sortColorRow(), ..._toolbarRows()]),
    ]
  }

  // ------------------------------------------------------------------ 글자·값

  const _fontRow = (key: 'font' | 'headFont', label: string): HTMLElement => {
    const { own: _own, base: _base } = _settingOf(key, key === 'font' ? '' : 'same')
    const _fonts = fontsOnThisPc()
    // 다른 언어일 때 고른 글꼴은 지금 언어 후보에 없으니 글꼴 이름을 그대로 보인다
    const _nameOf = (value: string) => (value === 'same' ? _texts.fontSameAsList : value === '' ? _texts.fontSite : _fonts.find((f) => f.value === value)?.name ?? value.split(',')[0].replace(/"/g, ''))
    const _values = [...new Set([...(key === 'headFont' ? ['same'] : []), '', ..._fonts.map((f) => f.value), _own ?? _base])]
    const _select = buildElement('select', { className: 'cg-set-select', 'aria-label': label, 'data-key': key },
      _values.map((value) => buildElement('option', { value, text: _nameOf(value), ...(value && value !== 'same' ? { style: `font-family:${value}` } : {}) })))
    _select.value = _own ?? _base
    _select.addEventListener('change', () => _change({ [key]: _select.value === _base ? undefined : _select.value } as Partial<Appearance>))
    return _line(label, [_select], [key])
  }
  /** 글자 크기: 숫자만 보인다. 고르지 않았으면 목록은 사이트 크기, 머리글은 목록 크기를 따라간다 */
  const _sizeRow = (key: 'fontSize' | 'headFontSize', label: string): HTMLElement => {
    const _site = _a!.siteFontSize || FONT_SIZES.normal
    const _list = _settingOf('fontSize', 'site')
    const _listBase = fontSizePx(_list.base) ?? _site
    const _setting: Setting<number> = { own: undefined, base: _listBase }
    if (key === 'fontSize') _setting.own = _list.own === undefined ? undefined : fontSizePx(_list.own) ?? _site
    else {
      const _head = _settingOf('headFontSize', 'same')
      const _listNow = (_list.own === undefined ? undefined : fontSizePx(_list.own) ?? _site) ?? _listBase
      _setting.own = _head.own === undefined ? undefined : _head.own === 'same' ? _listNow : _head.own
      _setting.base = _head.base === 'same' ? _listNow : _head.base
    }
    const _choices = [...new Set([...FONT_SIZE_CHOICES, _setting.base, _setting.own ?? _setting.base])].sort((a, b) => a - b).map((n) => ({ value: n, text: String(n) }))
    const _buttons = _seg(key, label, _choices, _setting, _patchOf(key))
    _buttons.classList.add('cg-set-sizes')
    return _line(label, [_buttons], [key])
  }
  const _boldRow = (key: 'headWeight' | 'bodyWeight', label: string, fallback: 'bold' | 'normal'): HTMLElement => {
    const _weight = _settingOf(key, fallback)
    return _line(label, [_switch(key, label, { own: _weight.own === undefined ? undefined : _weight.own === 'bold', base: _weight.base === 'bold' }, (value) => _change({ [key]: value === undefined ? undefined : value ? 'bold' : 'normal' } as Partial<Appearance>))], [key])
  }
  /** 머리글과 목록을 나눠 보인다. 찾기 결과에는 제목이 없으므로 줄 이름 앞에 붙인다 */
  const _textPanel = (): HTMLElement[] => {
    const _part = (name: string) => buildElement('h4', { className: 'cg-set-part cg-set-scope', text: name })
    const _name = (part: string, label: string) => (_isSearch ? `${part} ${label}` : label)
    return [
      _part(_texts.partHead),
      _fontRow('headFont', _name(_texts.partHead, _texts.viewFont)),
      _sizeRow('headFontSize', _name(_texts.partHead, _texts.viewFontSize)),
      _boldRow('headWeight', _name(_texts.partHead, _texts.viewBold), 'bold'),
      _onOff('headWrap', _name(_texts.partHead, _texts.viewTitleWrap), false),
      _part(_texts.partList),
      _fontRow('font', _name(_texts.partList, _texts.viewFont)),
      _sizeRow('fontSize', _name(_texts.partList, _texts.viewFontSize)),
      _boldRow('bodyWeight', _name(_texts.partList, _texts.viewBold), 'normal'),
      _line(_texts.viewDensity, [
        _segOf('density', _texts.viewDensity, [{ value: 'compact', text: _texts.densityCompact }, { value: 'normal', text: _texts.densityNormal }, { value: 'comfortable', text: _texts.densityComfortable }], 'normal'),
        _pickOf('rowHeight', _texts.viewRowHeight, ROW_HEIGHT_CHOICES.map((n) => ({ value: n, text: n ? `${n}px` : _texts.rowHeightNone })), 0, _texts.rowHeightMin),
      ], ['density', 'rowHeight']),
      _choice('cellText', _texts.viewCellText, [{ value: 'wrap', text: _texts.cellThreeLines }, { value: 'clip', text: _texts.cellOneLine }], 'wrap'),
      _line(_texts.viewOneLine, [
        _switchOf('oneLine', _texts.viewOneLine, false),
        ...(_now().oneLine || _isSearch ? [_pickOf('fitMax', _texts.viewFitMax, FIT_MAX_CHOICES.map((n) => ({ value: n, text: `${n}px` })), _a!.fallback.fitMax, _texts.viewFitMax)] : []),
      ], ['oneLine', 'fitMax'], [], _texts.oneLineNote),
      ..._more('text', _texts.moreText, ['dateFormat', 'emptyMark', 'negativeRed'], [
        _choice('dateFormat', _texts.viewDateFormat, [{ value: 'iso', text: '2026-12-20' }, { value: 'dot', text: '2026.12.20' }, { value: 'slash', text: '2026/12/20' }, { value: 'short', text: '26.12.20' }], 'iso'),
        _choice('emptyMark', _texts.viewEmptyMark, [{ value: 'blank', text: _texts.emptyBlank }, { value: 'dash', text: '-' }, { value: 'none', text: _texts.emptyNone }], 'blank'),
        _onOff('negativeRed', _texts.viewNegativeRed, false),
      ]),
    ]
  }

  // ------------------------------------------------------------------ 보기

  const _tableSwitch = (key: 'tree' | 'merge' | 'summary', label: string, beside: HTMLElement[] = [], keys: AppearanceKey[] = []): HTMLElement[] => {
    const _setting = _t?.get()[key]
    return _setting ? [_line(label, [_switch(key, label, _setting, (value) => _setTable({ [key]: value })), ...beside], keys, [key])] : []
  }
  /** 한 번에 볼지 페이지로 나눌지, 나누면 몇 행씩인지. 후보에 전체(0)가 없으면 행 수만 */
  const _pageRows = (size: Setting<number>, sizes: number[]): HTMLElement[] => {
    const _counts = sizes.filter((n) => n > 0)
    const _modeOf = (n: number) => (n ? 'pages' : 'scroll')
    const _isPicked = _counts.length > 0 && sizes.includes(0)
    const _isOtherMode = _isPicked && size.own !== undefined && _modeOf(size.own) !== _modeOf(size.base)
    const _rows: HTMLElement[] = []
    if (_isPicked) {
      const _mode = _seg('pageMode', _texts.viewPageMode, [{ value: 'scroll', text: _texts.pageModeScroll }, { value: 'pages', text: _texts.pageModePages }],
        { own: size.own === undefined ? undefined : _modeOf(size.own), base: _modeOf(size.base) }, (value) => {
          if ((value ?? _modeOf(size.base)) !== _modeOf(size.own ?? size.base)) _setTable({ pageSize: value === undefined ? undefined : value === 'scroll' ? 0 : _counts[0] })
        })
      _rows.push(_line(_texts.viewPageMode, [_mode], [], _isOtherMode ? ['pageSize'] : []))
      if (!(size.own ?? size.base)) return _rows
    }
    _rows.push(_line(_texts.pagingSize, [_seg('pageSize', _texts.pagingSize, (_isPicked ? _counts : sizes).map((n) => ({ value: n, text: n ? String(n) : _texts.pagerSizeAll })), size, (value) => _setTable({ pageSize: value }))], [], _isOtherMode ? [] : ['pageSize']))
    return _rows
  }
  const _pagePanel = (): HTMLElement[] => {
    const { pageSize: _size, summary: _summary } = _t?.get() ?? {}
    const _rows: HTMLElement[] = []
    if (_size) _rows.push(..._pageRows(_size, _t!.sizes ?? []))
    if (_a) {
      const _scrollDefault = _a.innerScrollByDefault ? 'inner' : 'page'
      const _rowFreezeDefault = !!_a.rowFreezeByDefault
      _rows.push(_choice('scrollMode', _texts.viewScroll, [{ value: 'inner', text: _texts.scrollInTable }, { value: 'page', text: _texts.scrollWholePage }], _scrollDefault))
      _rows.push(_onOff('floatingHeader', _texts.viewFloatingHeader, _a.fallback.floatingHeader))
      if (_a.freezable) {
        const _isAny = (_now().freezable ?? true) || (_now().rowFreeze ?? _rowFreezeDefault)
        _rows.push(_line(_texts.viewFreezeColumns, [
          _switchOf('freezable', _texts.viewFreezeColumns, true, _texts.freezeLeft), _switchOf('rightFreeze', _texts.viewFreezeColumns, true, _texts.freezeRight),
          ...(_isAny ? [_pickOf('handleSize', _texts.viewHandleSize, [{ value: 'small', text: _texts.fontSmall }, { value: 'normal', text: _texts.fontNormal }, { value: 'large', text: _texts.fontLarge }], 'normal', _texts.handleShort)] : []),
        ], ['freezable', 'rightFreeze', 'handleSize']))
        _rows.push(_onOff('rowFreeze', _texts.viewFreezeRows, _rowFreezeDefault))
      }
    }
    const _place = _a?.hasSummary && (_summary?.own ?? _summary?.base ?? true) ? [_pickOf('summaryPosition', _texts.viewSummaryPosition, [{ value: 'stick', text: _texts.summaryStick }, { value: 'end', text: _texts.summaryEnd }], 'stick', _texts.positionShort)] : []
    _rows.push(...(_summary ? _tableSwitch('summary', _texts.viewSummary, _place, _place.length ? ['summaryPosition'] : []) : _place.length ? [_line(_texts.viewSummary, _place, ['summaryPosition'])] : []))
    _rows.push(..._tableSwitch('merge', _texts.mergeShort), ..._tableSwitch('tree', _texts.viewTree))
    if (!_a) return _rows
    const _rest = [
      ...(_a.paging ? [
        _choice('pagingStyle', _texts.pagingStyle, [{ value: 'block', text: _texts.pagingBlock.replace('{n}', String(_a.paging.blockSize)) }, { value: 'slide', text: _texts.pagingSlide }, { value: 'ellipsis', text: _texts.pagingEllipsis }], _a.fallback.pagingStyle),
        _choice('pagerPosition', _texts.viewPagerPosition, [{ value: 'bottom', text: _texts.pagerBottom }, { value: 'top', text: _texts.pagerTop }], 'bottom'),
      ] : []),
      // 카드 너비는 켠 스위치 옆에 붙인다 (줄이 늘어 [더 보기]로 접히면 누른 스위치가 사라진다)
      ...(_a.cardView ? [_line(_a.hasViews ? _texts.viewCardSize : _texts.viewPcCard, [
        ...(_a.hasViews ? [] : [_switchOf('viewSwitch', _texts.viewWideSwitch, false, _texts.pcCardButton)]),
        ...(_a.hasViews || _now().viewSwitch || _isSearch ? [_pickOf('cardSize', _texts.viewCardSize, [{ value: 'narrow', text: _texts.cardNarrow }, { value: 'normal', text: _texts.fontNormal }, { value: 'wide', text: _texts.cardWide }], 'normal', _a.hasViews ? '' : _texts.viewCardSize)] : []),
      ], ['viewSwitch', 'cardSize']), _onOff('cardLabel', _texts.viewCardLabel, true)] : []),
      ...(_a.editable ? [_choice('enterMove', _texts.viewEnterMove, [{ value: 'down', text: _texts.enterDown }, { value: 'right', text: _texts.enterRight }, { value: 'stay', text: _texts.enterStay }], 'down')] : []),
      ...(_a.hasConfirm ? [_onOff('askConfirm', _texts.viewAskConfirm, true)] : []),
    ]
    // 접을 것이 하나뿐이면 접지 않는다
    return [..._rows, ...(_rest.length > 1 ? _more('page', _texts.morePage, ['pagingStyle', 'pagerPosition', 'viewSwitch', 'cardSize', 'cardLabel', 'enterMove', 'askConfirm'], _rest) : _rest)]
  }

  // ------------------------------------------------------------------ 일반

  const _languageRow = (): HTMLElement[] => {
    const _l = _a?.language
    if (!_l || _l.choices.length < 2) return []
    // 언어는 모든 표가 같이 쓴다 (각 언어는 자기 말로: 한국어 · English · 中文)
    const _select = buildElement('select', { className: 'cg-set-select', 'aria-label': _texts.viewLanguage, 'data-key': 'language' },
      _l.choices.map((c) => buildElement('option', { value: c.code, text: c.name })))
    _select.value = _l.current
    _select.addEventListener('change', () => {
      _close(true)
      _l.pick(_select.value)
    })
    return [buildElement('div', { className: 'cg-set-row' }, [buildElement('span', { className: 'cg-set-label', text: _texts.viewLanguage }), _select])]
  }

  /** 설정 옮기기: 글로 복사해 다른 PC·동료 창에 붙여 넣기 (http 사이트에서도 되게 클립보드 API 대신 글 상자) */
  const _mineRow = (): HTMLElement[] => {
    const _m = _a?.mine
    if (!_m) return []
    const _status = buildElement('span', { className: 'cg-set-mine-status', role: 'status' })
    const _area = buildElement('textarea', { 'aria-label': _texts.secMine, 'data-key': 'mine:text', spellcheck: 'false' })
    _area.value = _m.text()
    const _copy = _button(_texts.mineCopy, () => {
      _area.select()
      let _isCopied = false
      try {
        _isCopied = document.execCommand('copy')
      } catch {
        _isCopied = false
      }
      if (!_isCopied && navigator.clipboard) void navigator.clipboard.writeText(_area.value).then(() => { _status.textContent = _texts.mineCopied }).catch(() => {})
      if (_isCopied) _status.textContent = _texts.mineCopied
    }, undefined, 'mine:copy')
    const _apply = _button(_texts.mineApply, () => {
      if (!_m.apply(_area.value.trim())) {
        _status.textContent = _texts.mineInvalid
        return
      }
      _draw()
      const _shown = _dialog.querySelector('.cg-set-mine-status')
      if (_shown) _shown.textContent = _texts.mineApplied
    }, undefined, 'mine:apply')
    return [buildElement('div', { className: 'cg-set-row cg-set-col cg-set-mine' }, [
      buildElement('span', { className: 'cg-set-label', text: _texts.secMine }),
      buildElement('p', { className: 'cg-chooser-help', text: _texts.mineHelp }),
      _area,
      buildElement('div', { className: 'cg-set-mine-buttons' }, [_copy, _apply, _status]),
    ])]
  }

  const _resetAllRow = (): HTMLElement[] => {
    if (!target.resetAll) return []
    const _status = buildElement('p', { className: 'cg-set-scope', role: 'status' })
    return [buildElement('div', { className: 'cg-set-row cg-set-col cg-set-reset-all' }, [
      buildElement('span', { className: 'cg-set-label', text: _texts.resetAll }),
      buildElement('p', { className: 'cg-chooser-help', text: _texts.resetAllHelp }),
      buildElement('div', {}, [_button(_texts.resetAll, () => {
        _columnPanel?.reset()
        target.resetAll!()
        _applied = null
        _draw()
        const _shown = _dialog.querySelector('.cg-set-reset-all [role="status"]')
        if (_shown) _shown.textContent = _texts.resetAllDone
      }, undefined, 'reset-all')]),
      _status,
    ])]
  }

  const _morePanel = (): HTMLElement[] => _hasMore ? [buildElement('hr', { className: 'cg-set-split' }), ..._languageRow(), ..._resetAllRow(), ..._more(_p ? 'preset' : 'more', _texts.moreMine, [], _mineRow())] : []

  const _build: Record<SettingsSection, () => HTMLElement[]> = {
    preset: () => [..._presetPanel(), ..._morePanel()], columns: () => [_columnPanel!.element], look: _lookPanel, text: _textPanel, page: _pagePanel, action: () => [], more: () => _morePanel(),
  }

  /** 설정 찾기: 내 세팅과 컬럼 목록 밖의 모든 줄에서 글자가 맞는 것만 (묶음 이름을 붙여 보임) */
  const _searchResults = (): HTMLElement[] => {
    const _needle = _query.trim().toLowerCase()
    const _found: HTMLElement[] = []
    _isSearch = true
    for (const section of _sections) {
      const _rows = (section === 'columns' ? (_numberCheck ? [_rowNumbersRow()] : []) : section === 'preset' ? _morePanel() : _build[section]()).filter((part) => !part.classList.contains('cg-set-scope') && (part.textContent ?? '').toLowerCase().includes(_needle))
      if (!_rows.length) continue
      _found.push(_button(`${_sectionLabel[section]} ›`, () => _go(section), 'cg-set-result-head', `go:${section}`), ..._rows)
    }
    _isSearch = false
    return _found.length ? [buildElement('div', { className: 'cg-set-results' }, _found)] : [buildElement('p', { className: 'cg-set-empty', text: _texts.searchNone })]
  }

  const _go = (section: SettingsSection) => {
    _section = section
    _query = ''
    _search.value = ''
    _atList = false
    _presetTask = null
    _panel.scrollTop = 0
    _draw()
  }

  _search.addEventListener('input', () => {
    _query = _search.value
    _panel.scrollTop = 0
    _draw()
  })

  const _drawNav = (searching: boolean) => {
    const _item = (section: SettingsSection) => buildElement('button', {
      type: 'button', className: 'cg-set-nav-item', 'data-key': `nav:${section}`,
      'aria-current': String(!searching && section === _section),
      onclick: () => _go(section),
    }, [
      buildElement('span', { className: 'cg-set-nav-name', text: _sectionLabel[section] }),
      ...(_isChanged(section) ? [buildElement('i', { className: 'cg-set-dot', title: _texts.changedMark, 'aria-label': _texts.changedMark })] : []),
      buildElement('span', { className: 'cg-set-nav-arrow', 'aria-hidden': 'true', text: '›' }),
    ])
    // 휴대폰 목록 화면에서 찾으면 결과를 목록 자리에 (넓은 화면에서는 오른쪽 내용 자리에)
    // 찾기 칸은 떼지 않고 그 아래만 바꾼다 (떼면 커서가 나가고 한글 조합이 끊긴다)
    if (_search.parentNode !== _nav) _nav.replaceChildren(_search)
    while (_search.nextSibling) _search.nextSibling.remove()
    _nav.append(...(searching && _isPhone() ? _searchResults() : _sections.map(_item)))
  }

  const _draw = () => {
    if (_isClosed) return
    // 다시 그려도 누른 단추에 포커스가 남게
    const _focusKey = (document.activeElement as HTMLElement | null)?.closest?.('[data-key]')?.getAttribute('data-key')
    const _scroll = _panel.scrollTop
    const _searching = _query.trim() !== ''
    _dialog.classList.toggle('cg-set-at-list', _hasNav && _atList)
    // 머리: 휴대폰 내용 화면이면 [‹ 설정 목록] (넓은 화면에서는 CSS로 숨김)
    _head.replaceChildren(
      ...(_hasNav ? [_button(`‹ ${_texts.navBack}`, () => { _atList = true; _draw() }, 'cg-set-back', 'back')] : []),
      buildElement('h2', { className: 'cg-chooser-title', text: !_hasNav && _section === 'columns' ? _texts.chooserTitle : _texts.settingsTitle }),
    )
    if (_hasNav) _drawNav(_searching)
    _numberCheck?.replaceChildren(buildElement('span', { text: _texts.viewRowNumbers }), _numberBox())
    const _showResults = _searching && !_isPhone()
    _contentTitle.textContent = _showResults ? `${_texts.settingsSearch}: ${_query.trim()}` : _sectionLabel[_section]
    const _isListOnly = _atList && _isPhone()
    const _canReset = !_searching && _section !== 'more' && _section !== 'preset' && !_isListOnly
    const _resetButton = _canReset ? [_button(_section === 'columns' ? _texts.chooserReset : _texts.tabReset, () => _resetSection(_section), 'cg-chooser-reset', 'reset')] : []
    // 화면이 하나뿐인 창은 창 제목이 곧 화면 이름이라, 내용 머리 없이 [초기화]를 발에 둔다
    _contentHead.hidden = !_hasNav
    if (_hasNav) {
      _resetButton[0]?.setAttribute('aria-label', `${_resetButton[0].textContent}: ${_sectionLabel[_section]}`)
      _contentHead.replaceChildren(_contentTitle, ..._resetButton)
    }
    _panel.classList.toggle('cg-set-panel-columns', !_showResults && _section === 'columns')
    if (_showResults) _panel.replaceChildren(..._searchResults())
    else if (_section === 'columns') {
      if (_panel.firstChild !== _columnPanel!.element) _panel.replaceChildren(_columnPanel!.element)
    } else _panel.replaceChildren(..._build[_section]())
    if (_section !== 'columns' || _showResults) _panel.scrollTop = _scroll
    // 발: 늘 보임 (스크롤 밖). 창 전체의 취소 · 저장
    // 내 세팅에서 한 일은 바로 저장되므로 거기서는 안내를 빼 둔다
    const _hasHint = _hasNav && (_searching || _isListOnly || _section !== 'preset')
    _foot.replaceChildren(
      ...(_hasNav ? [] : _resetButton),
      _hasHint ? buildElement('p', { className: 'cg-set-save-hint', text: _texts.saveHint }) : buildElement('span', { className: 'cg-chooser-space' }),
      _button(_texts.chooserCancel, () => _close(false), undefined, 'cancel'),
      _button(_hasNav ? _texts.settingsSave : _texts.chooserApply, () => _close(true), 'cg-chooser-apply', 'save'),
    )
    if (_presetTask?.kind === 'rename') _dialog.querySelector<HTMLInputElement>('.cg-set-preset .cg-set-input')?.select()
    else if (_focusKey && _focusKey !== 'search') _dialog.querySelector<HTMLElement>(`[data-key="${CSS.escape(_focusKey)}"]`)?.focus({ preventScroll: true })
  }

  // 바깥(배경)을 누르면 취소
  closeOnBackdrop(_dialog, () => _close(false))
  // Esc: 찾는 중이면 찾기만 지움, 아니면 취소
  _dialog.addEventListener('cancel', (event) => {
    if (_query) {
      event.preventDefault()
      _query = ''
      _search.value = ''
      _draw()
    }
  })
  _dialog.addEventListener('close', () => _close(false))

  _draw()
  document.body.appendChild(_dialog)
  if (typeof _dialog.showModal === 'function') _dialog.showModal()
  else _dialog.setAttribute('open', '')
  return { close: () => _close(false) }
}

/** 컬럼 고르기 창만 (예전 이름, 칸 탭 하나) */
export function openColumnChooser<R = AnyRow>(target: ChooserTarget<R>): { close(): void } {
  return openSettingsDialog<R>({ texts: target.texts, columns: target, closed: target.closed })
}
