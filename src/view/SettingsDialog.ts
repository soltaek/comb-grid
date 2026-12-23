/**
 * 보기 설정 창 (설정 앱 방식).
 * - 왼쪽 목록 + 오른쪽 내용. 휴대폰은 목록 화면 ↔ 내용 화면 ([‹ 설정 목록])
 * - 모든 설정은 이 표에만 저장된다. 항목마다 맨 앞이 "기본 (지금 기본으로 쓰이는 값)"
 * - 내 세팅: 모양을 이름 붙여 저장해 두고 다른 표에 적용. 하나를 기본값으로 정할 수 있다
 * - 열면 컬럼이 바로 보임. 바꾸면 바로 보이고(미리 보기), 아래에 늘 보이는 [저장]을 눌러야 남음. [취소]·Esc·바깥은 모두 되돌림
 * - 바꾼 것이 있는 묶음은 목록에 점, 맨 위 "설정 찾기"로 모든 묶음에서 찾기
 * <dialog>라 바깥은 막힌다. 휴대폰에서는 화면 가득.
 */
import { COLOR_CHOICES, COLOR_ITEMS, FIT_MAX_CHOICES, FONT_SIZES, ROW_HEIGHT_CHOICES, SORT_COLORS, sortColorValue, themeOf, type Appearance, type AppearanceKey, type AppearancePreset, type ColorItem, type GridTheme, type SharedAppearance, type SortColor, type TableAppearance } from '../core/appearance.js'
import { ownValue } from '../core/layers.js'
import type { PickableTool, ToolbarStyle } from '../core/appearance.js'
import type { AnyRow, CombGridTexts, PagingStyle, ToolbarItem } from '../core/types.js'
import { buildColumnPanel, buildElement, type ChooserTarget, type ColumnPanel } from './ColumnChooser.js'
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
    tools?: PickableTool[]
    /** 개발자가 툴바에 적은 단추 (안 골랐을 때 보이는 것) */
    listedTools?: ToolbarItem[]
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
  const _sections: SettingsSection[] = [
    ...(_p ? ['preset' as const] : []),
    ...(target.columns ? ['columns' as const] : []),
    ...(_a || _tableHas.tree || _tableHas.merge ? ['look' as const] : []),
    ...(_a ? ['text' as const] : []),
    ...(_hasPage ? ['page' as const] : []),
    ...(_a ? ['action' as const] : []),
    ...(target.resetAll || _a?.mine || _a?.language ? ['more' as const] : []),
  ]
  const _oldNames: Partial<Record<SettingsTab, SettingsSection>> = { view: 'look', paging: 'page', table: 'page', card: 'page' }
  const _wanted = target.start && (_oldNames[target.start] ?? (target.start as SettingsSection))
  let _section: SettingsSection = _wanted && _sections.includes(_wanted) ? _wanted : target.columns ? 'columns' : _sections[0]
  const _hasNav = _sections.length > 1
  /** 휴대폰: 목록 화면을 보는 중 (PC에서는 늘 목록과 내용이 같이 보임) */
  let _atList = false
  let _query = ''
  const _columnPanel: ColumnPanel | null = target.columns ? buildColumnPanel(target.columns) : null
  const _sectionLabel: Record<SettingsSection, string> = {
    preset: _texts.secPreset, columns: _texts.tabColumns, look: _texts.secLook, text: _texts.secText, page: _texts.secPage, action: _texts.secAction, more: _texts.secManage,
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

  /** 단추 여럿 중 하나 고르기. 맨 앞은 늘 "기본 (값)" */
  const _choiceRow = <T extends string | number | boolean>(key: string, label: string, choices: { value: T; text: string }[], setting: Setting<T>, pick: (value: T | undefined) => void): HTMLElement => {
    const _item = (value: T | undefined, text: string) => buildElement('button', {
      type: 'button', 'aria-pressed': String(setting.own === value), 'data-key': `${key}:${value ?? 'default'}`, text, onclick: () => pick(value),
    })
    const _baseText = choices.find((c) => c.value === setting.base)?.text ?? String(setting.base)
    return buildElement('div', { className: 'cg-set-row' }, [
      buildElement('span', { className: 'cg-set-label', text: label }),
      buildElement('div', { className: 'cg-set-seg', role: 'group', 'aria-label': label }, [_item(undefined, _defaultText(_baseText)), ...choices.map((c) => _item(c.value, c.text))]),
    ])
  }
  const _choice = <K extends AppearanceKey>(key: K, label: string, choices: { value: NonNullable<Appearance[K]> & (string | number | boolean); text: string }[], fallback: NonNullable<Appearance[K]>) =>
    _choiceRow(key, label, choices, _settingOf(key, fallback) as Setting<NonNullable<Appearance[K]> & (string | number | boolean)>, (value) => _change({ [key]: value } as Partial<Appearance>))
  const _onOffChoices = [{ value: true, text: _texts.valueOn }, { value: false, text: _texts.valueOff }]
  const _onOff = (key: 'striped' | 'currentRow' | 'negativeRed' | 'headWrap' | 'oneLine' | 'floatingHeader' | 'freezable' | 'askConfirm' | 'viewSwitch' | 'rowNumbers', label: string, fallback: boolean) => _choice(key, label, _onOffChoices, fallback)
  const _rowNumbersRow = () => _onOff('rowNumbers', _texts.viewRowNumbers, _a!.fallback.rowNumbers)
  /** 행 번호: 컬럼 화면이 있으면 그 화면의 체크 하나로, 없으면 스타일 화면의 줄로 */
  const _numberCheck = _a && _columnPanel ? buildElement('input', { type: 'checkbox', 'data-key': 'rowNumbers' }) : null
  if (_numberCheck) {
    _numberCheck.addEventListener('change', () => {
      const _base = _settingOf('rowNumbers', _a!.fallback.rowNumbers).base
      _change({ rowNumbers: _numberCheck.checked === _base ? undefined : _numberCheck.checked })
    })
    _columnPanel!.addCheck(buildElement('label', { className: 'cg-set-check' }, [_numberCheck, ' ', _texts.viewRowNumbers]))
  }
  const _tableOnOff = (key: 'tree' | 'merge' | 'summary', label: string): HTMLElement[] => {
    const _setting = _t?.get()[key]
    return _setting ? [_choiceRow(key, label, _onOffChoices, _setting, (value) => _setTable({ [key]: value }))] : []
  }
  const _now = () => _a!.state().now

  /** 묶음마다 맡는 항목 (바꾼 표시·묶음 기본으로) */
  const _keysOf: Partial<Record<SettingsSection, AppearanceKey[]>> = {
    look: ['theme', 'colors', 'gridLines', 'lineTone', 'sortColor', 'striped', ...(_numberCheck ? [] : ['rowNumbers' as const]), 'currentRow', 'sortIndicator', 'toolbarStyle', 'tools'],
    text: ['fontSize', 'font', 'density', 'rowHeight', 'oneLine', 'fitMax', 'cellText', 'emptyMark', 'dateFormat', 'negativeRed', 'headWeight', 'headWrap'],
    page: ['pagingStyle', 'pagerPosition', 'summaryPosition', 'viewSwitch', 'cardSize'],
    action: ['scrollMode', 'floatingHeader', 'freezable', 'rowFreeze', 'handleSize', 'enterMove', 'askConfirm'],
  }
  const _tableKeysOf: Partial<Record<SettingsSection, (keyof TableItems)[]>> = { look: ['tree', 'merge'], page: ['pageSize', 'summary'] }
  const _isChanged = (section: SettingsSection) => {
    const _items = _t?.get() ?? {}
    if (_tableKeysOf[section]?.some((key) => _items[key]?.own !== undefined)) return true
    if (!_a) return false
    const _state = _a.state()
    return (_keysOf[section] ?? []).some((key) => _state.table?.[key] !== undefined || (_state.table?.dev?.includes(key) && _state.shared[key] !== undefined))
  }
  const _resetSection = (section: SettingsSection) => {
    if (section === 'columns') {
      _columnPanel?.reset()
      if (_numberCheck) _change({ rowNumbers: undefined })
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
    return buildElement('div', { className: 'cg-set-row' }, [
      buildElement('span', { className: 'cg-set-label', text: _texts.viewSortColor }),
      buildElement('div', { className: 'cg-set-swatches', role: 'group', 'aria-label': _texts.viewSortColor }, [
        _item(undefined, _defaultText(_nameOf(_base)), _base, _defaultText(_nameOf(_base))),
        ...SORT_COLORS.map((c) => _item(c.name, _names[c.name], c.name)),
        _picker,
      ]),
    ])
  }

  /** 툴바 모양과 보일 단추. 글자 단추 모양은 개발자가 처음 값으로 정한 표에서만 고를 수 있다 */
  const _toolbarRows = (): HTMLElement[] => {
    if (!_a?.hasToolbar) return []
    const _styles: { value: ToolbarStyle; text: string }[] = [{ value: 'bar', text: _texts.toolbarStyleBar }, { value: 'icons', text: _texts.toolbarStyleIcons }]
    const _state = _a.state()
    if ([_state.base.toolbarStyle, _state.now.toolbarStyle].includes('buttons')) _styles.push({ value: 'buttons', text: _texts.toolbarStyleButtons })
    const _rows = [_choice('toolbarStyle', _texts.viewToolbarStyle, _styles, 'bar')]
    const _tools = _a.tools ?? []
    if (!_tools.length) return _rows
    const _names: Record<PickableTool, string> = { filter: _texts.toolbarFilter, oneLine: _texts.toolbarOneLine, expand: _texts.toolbarExpandAll, columns: _texts.toolbarColumns, excel: _texts.toolbarExcel, csv: _texts.toolbarCsv }
    const _shownIn = (tools: Appearance['tools'], item: PickableTool) => tools?.[item] ?? !!_a!.listedTools?.includes(item)
    const _toggle = (item: PickableTool) => {
      const _next = Object.fromEntries(_tools.map((t) => [t, t === item ? !_shownIn(_state.now.tools, t) : _shownIn(_state.now.tools, t)])) as NonNullable<Appearance['tools']>
      // 기본과 똑같아지면 고른 것을 지운다 (기본이 바뀌면 따라가게)
      _change({ tools: _tools.every((t) => _next[t] === _shownIn(_state.base.tools, t)) ? undefined : _next })
    }
    const _buttons = _tools.map((item) => buildElement('button', {
      type: 'button', 'aria-pressed': String(_shownIn(_state.now.tools, item)), 'data-key': `tools:${item}`, text: _names[item], onclick: () => _toggle(item),
    }))
    _rows.push(
      buildElement('div', { className: 'cg-set-row' }, [
        buildElement('span', { className: 'cg-set-label', text: _texts.viewTools }),
        buildElement('div', { className: 'cg-set-toggles', role: 'group', 'aria-label': _texts.viewTools }, _buttons),
      ]),
      buildElement('p', { className: 'cg-set-scope', text: _texts.viewToolsHelp }),
    )
    return _rows
  }

  const _lookPanel = (): HTMLElement[] => [
    ...(_a ? [
      _themeRow(),
      _colorsRow(),
      _choice('gridLines', _texts.viewGridLines, [{ value: 'all', text: _texts.gridAll }, { value: 'rows', text: _texts.gridRows }, { value: 'none', text: _texts.gridNone }], 'all'),
      ...(_now().gridLines !== 'none' ? [_choice('lineTone', _texts.viewLineTone, [{ value: 'light', text: _texts.toneLight }, { value: 'normal', text: _texts.toneNormal }, { value: 'strong', text: _texts.toneStrong }], 'normal')] : []),
      _sortColorRow(),
      _onOff('striped', _texts.viewStriped, _a.fallback.striped),
      ...(_numberCheck ? [] : [_rowNumbersRow()]),
      _onOff('currentRow', _texts.viewCurrentRow, false),
      _choice('sortIndicator', _texts.viewSortAlways, [{ value: 'always', text: _texts.valueOn }, { value: 'active', text: _texts.valueOff }], _a.fallback.sortAlways ? 'always' : 'active'),
      ..._toolbarRows(),
    ] : []),
    ..._tableOnOff('tree', _texts.viewTree),
    ..._tableOnOff('merge', _texts.viewMerge),
  ]

  // ------------------------------------------------------------------ 글자·값

  const _fontRow = (): HTMLElement => {
    const { own: _own, base: _base } = _settingOf('font', '')
    const _fonts = fontsOnThisPc()
    // 다른 언어일 때 고른 글꼴은 지금 언어 후보에 없으니 글꼴 이름을 그대로 보인다
    const _nameOf = (value: string) => (value === '' ? _texts.fontSite : _fonts.find((f) => f.value === value)?.name ?? value.split(',')[0].replace(/"/g, ''))
    const _values = ['', ..._fonts.map((f) => f.value), ...(_own && !_fonts.some((f) => f.value === _own) ? [_own] : [])]
    const _select = buildElement('select', { className: 'cg-set-select', 'aria-label': _texts.viewFont, 'data-key': 'font' }, [
      buildElement('option', { value: 'default', text: _defaultText(_nameOf(_base)) }),
      ..._values.map((value) => buildElement('option', { value, text: _nameOf(value), ...(value ? { style: `font-family:${value}` } : {}) })),
    ])
    _select.value = _own ?? 'default'
    _select.addEventListener('change', () => _change({ font: _select.value === 'default' ? undefined : _select.value }))
    return buildElement('div', { className: 'cg-set-row' }, [buildElement('span', { className: 'cg-set-label', text: _texts.viewFont }), _select])
  }

  const _textPanel = (): HTMLElement[] => [
    // 아무것도 안 고르면 사이트 글자 크기를 따르므로, "기본"에 "보통"이 아니라 그 크기를 보인다
    _choice('fontSize', _texts.viewFontSize, [
      { value: 'site', text: [_texts.fontSizeSite, _a!.siteFontSize].filter(Boolean).join(' ') },
      ...([['small', _texts.fontSmall], ['normal', _texts.fontNormal], ['large', _texts.fontLarge], ['xlarge', _texts.fontXlarge], ['xxlarge', _texts.fontXxlarge], ['huge', _texts.fontHuge]] as const)
        .map(([value, text]) => ({ value, text: `${text} ${FONT_SIZES[value]}` })),
    ], 'site'),
    _fontRow(),
    _choice('density', _texts.viewDensity, [
      { value: 'compact', text: _texts.densityCompact }, { value: 'normal', text: _texts.densityNormal }, { value: 'comfortable', text: _texts.densityComfortable },
    ], 'normal'),
    _choice('rowHeight', _texts.viewRowHeight, ROW_HEIGHT_CHOICES.map((n) => ({ value: n, text: n ? String(n) : _texts.rowHeightNone })), 0),
    _onOff('oneLine', _texts.viewOneLine, false),
    buildElement('p', { className: 'cg-set-scope', text: _texts.viewOneLineHelp }),
    _choice('fitMax', _texts.viewFitMax, FIT_MAX_CHOICES.map((n) => ({ value: n, text: String(n) })), _a!.fallback.fitMax),
    _choice('cellText', _texts.viewCellText, [{ value: 'wrap', text: _texts.cellWrap }, { value: 'clip', text: _texts.cellClip }], 'wrap'),
    _choice('emptyMark', _texts.viewEmptyMark, [{ value: 'blank', text: _texts.emptyBlank }, { value: 'dash', text: '-' }, { value: 'none', text: _texts.emptyNone }], 'blank'),
    // 날짜 모양: 보기 글자가 곧 견본
    _choice('dateFormat', _texts.viewDateFormat, [
      { value: 'iso', text: '2026-12-20' }, { value: 'dot', text: '2026.12.20' }, { value: 'slash', text: '2026/12/20' }, { value: 'short', text: '26.12.20' },
    ], 'iso'),
    _onOff('negativeRed', _texts.viewNegativeRed, false),
    _choice('headWeight', _texts.viewHeadBold, [{ value: 'bold', text: _texts.valueOn }, { value: 'normal', text: _texts.valueOff }], 'bold'),
    _onOff('headWrap', _texts.viewHeadWrap, false),
  ]

  // ------------------------------------------------------------------ 페이지·합계·카드

  const _pagePanel = (): HTMLElement[] => {
    const { pageSize: _size } = _t?.get() ?? {}
    return [
      ...(_size ? [_choiceRow('pageSize', _texts.pagingSize, (_t!.sizes ?? []).map((n) => ({ value: n, text: String(n) })), _size, (value) => _setTable({ pageSize: value }))] : []),
      ...(_a?.paging ? [
        _choice('pagingStyle', _texts.pagingStyle, [{ value: 'block', text: _texts.pagingBlock.replace('{n}', String(_a.paging.blockSize)) }, { value: 'slide', text: _texts.pagingSlide }, { value: 'ellipsis', text: _texts.pagingEllipsis }], _a.fallback.pagingStyle),
        _choice('pagerPosition', _texts.viewPagerPosition, [{ value: 'bottom', text: _texts.pagerBottom }, { value: 'top', text: _texts.pagerTop }], 'bottom'),
      ] : []),
      ..._tableOnOff('summary', _texts.viewSummary),
      ...(_a?.hasSummary ? [_choice('summaryPosition', _texts.viewSummaryPosition, [{ value: 'stick', text: _texts.summaryStick }, { value: 'end', text: _texts.summaryEnd }], 'stick')] : []),
      ...(_a?.cardView && !_a.hasViews ? [_onOff('viewSwitch', _texts.viewWideSwitch, false)] : []),
      ...(_a?.cardView && (_a.hasViews || _now().viewSwitch) ? [_choice('cardSize', _texts.viewCardSize, [{ value: 'narrow', text: _texts.cardNarrow }, { value: 'normal', text: _texts.fontNormal }, { value: 'wide', text: _texts.cardWide }], 'normal')] : []),
    ]
  }

  // ------------------------------------------------------------------ 동작

  const _actionPanel = (): HTMLElement[] => {
    const _scrollDefault = _a!.innerScrollByDefault ? 'inner' : 'page'
    const _isPageScroll = () => (_now().scrollMode ?? _scrollDefault) === 'page'
    const _rowFreezeDefault = !!_a!.rowFreezeByDefault
    // 행 고정은 표 안 스크롤에서만 된다: 켤 때 페이지 스크롤이면 같이 바꾼다
    const _setRowFreeze = (value: boolean | undefined) => _change({ rowFreeze: value, ...(value && _isPageScroll() ? { scrollMode: 'inner' as const } : {}) })
    return [
      _choice('scrollMode', _texts.viewScroll, [{ value: 'page', text: _texts.scrollPage }, { value: 'inner', text: _texts.scrollInner }], _scrollDefault),
      _onOff('floatingHeader', _texts.viewFloatingHeader, _a!.fallback.floatingHeader),
      ...(_a!.freezable ? [
        _onOff('freezable', _texts.viewFreezable, true),
        _choiceRow('rowFreeze', _texts.viewRowFreeze, _onOffChoices, _settingOf('rowFreeze', _rowFreezeDefault), _setRowFreeze),
        ...((_now().rowFreeze ?? _rowFreezeDefault) && _isPageScroll() ? [buildElement('p', { className: 'cg-set-scope', text: _texts.rowFreezeNeedsInner })] : []),
        // 손잡이가 하나도 안 나오는 표에는 크기도 안 보인다
        ...((_now().freezable ?? true) || (_now().rowFreeze ?? _rowFreezeDefault) ? [_choice('handleSize', _texts.viewHandleSize, [{ value: 'small', text: _texts.fontSmall }, { value: 'normal', text: _texts.fontNormal }, { value: 'large', text: _texts.fontLarge }], 'normal')] : []),
      ] : []),
      ...(_a!.editable ? [_choice('enterMove', _texts.viewEnterMove, [{ value: 'down', text: _texts.enterDown }, { value: 'right', text: _texts.enterRight }, { value: 'stay', text: _texts.enterStay }], 'down')] : []),
      ...(_a!.hasConfirm ? [_onOff('askConfirm', _texts.viewAskConfirm, true)] : []),
    ]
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

  const _build: Record<SettingsSection, () => HTMLElement[]> = {
    preset: _presetPanel, columns: () => [_columnPanel!.element], look: _lookPanel, text: _textPanel, page: _pagePanel, action: _actionPanel,
    more: () => [..._languageRow(), ..._mineRow(), ..._resetAllRow()],
  }

  /** 설정 찾기: 내 세팅과 컬럼 목록 밖의 모든 줄에서 글자가 맞는 것만 (묶음 이름을 붙여 보임) */
  const _searchResults = (): HTMLElement[] => {
    const _needle = _query.trim().toLowerCase()
    const _found: HTMLElement[] = []
    for (const section of _sections) {
      if (section === 'preset') continue
      const _rows = (section === 'columns' ? (_numberCheck ? [_rowNumbersRow()] : []) : _build[section]()).filter((part) => !part.classList.contains('cg-set-scope') && (part.textContent ?? '').toLowerCase().includes(_needle))
      if (!_rows.length) continue
      _found.push(_button(`${_sectionLabel[section]} ›`, () => _go(section), 'cg-set-result-head', `go:${section}`), ..._rows)
    }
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
    if (_numberCheck) {
      const _setting = _settingOf('rowNumbers', _a!.fallback.rowNumbers)
      _numberCheck.checked = _setting.own ?? _setting.base
    }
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
  _dialog.addEventListener('click', (event) => {
    if (event.target === _dialog) _close(false)
  })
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
