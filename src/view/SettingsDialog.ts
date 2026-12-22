/**
 * 보기 설정 창 (설정 앱 방식).
 * - 왼쪽 목록 + 오른쪽 내용. 휴대폰은 목록 화면 ↔ 내용 화면 ([‹ 설정 목록])
 * - 목록은 둘로 나눔: 자주 바꾸는 것(칸·이 표) / 한 번 정해 두는 것(모양·글자·값·동작·카드·언어·옮기기)
 * - 열면 칸이 바로 보임. 바꾸면 바로 보이고(미리 보기), 아래에 늘 보이는 [저장]을 눌러야 남음. [취소]·Esc·바깥은 모두 되돌림
 * - 기본과 다른 묶음은 목록에 점, 맨 위 "설정 찾기"로 모든 묶음에서 찾기
 * <dialog>라 바깥은 막힌다. 휴대폰에서는 화면 가득.
 */
import { COLOR_CHOICES, COLOR_ITEMS, SORT_COLORS, themeOf, type Appearance, type ColorItem, type Density, type FontSize, type GridTheme } from '../core/appearance.js'
import type { AnyRow, CombGridTexts, PagingStyle } from '../core/types.js'
import { buildColumnPanel, buildElement, type ChooserTarget, type ColumnPanel } from './ColumnChooser.js'
import { getLocale } from '../i18n/index.js'

/** 설정 창 묶음: 자주 바꾸는 것(칸·이 표) · 한 번 정해 두는 것(모양·글자·값·동작·카드·언어·옮기기) */
export type SettingsSection = 'columns' | 'table' | 'look' | 'text' | 'action' | 'card' | 'more'
/** 처음 열 묶음. 예전 이름 view(→ 모양)·paging(→ 이 표)도 받음 */
export type SettingsTab = SettingsSection | 'view' | 'paging'

export interface SettingsTarget<R = AnyRow> {
  texts: CombGridTexts
  /** 칸 묶음 (없으면 없음) */
  columns?: ChooserTarget<R>
  /** 이 표에만 저장되는 것: 쪽 크기·쪽 모양·트리·합치기·합계 (값은 그릴 때마다 get으로 새로 읽음) */
  table?: {
    get(): { pageSize?: number; pagingStyle?: PagingStyle; tree?: boolean; merge?: boolean; summary?: boolean }
    /** 한 쪽 행 수 후보 (쪽 넘김이 없으면 없음) */
    sizes?: number[]
    /** 번호 묶음 크기 (문구의 {n}, 기본 10) */
    blockSize?: number
    set: { pageSize?(n: number): void; pagingStyle?(s: PagingStyle): void; tree?(on: boolean): void; merge?(on: boolean): void; summary?(on: boolean): void }
    /** 이 표 설정을 기본으로 (보이는 칸·순서는 그대로) */
    reset(): void
    /** 기본과 다른지 (목록에 점 표시) */
    changed(): boolean
  }
  /** 보기 설정 (모든 표 공통, "이 표만 다르게"면 이 표만) */
  appearance?: {
    value: Appearance
    themes: GridTheme[]
    /** 개발자 기본 테마 (사용자가 고르지 않았을 때 표시) */
    developerTheme?: string
    /** 개발자가 틀 고정을 켰는지 (껐으면 칸·행 고정 줄을 안 보임) */
    freezable: boolean
    /** 합계 줄이 있는 표 (합계 줄 자리 고르기를 보임) */
    hasSummary?: boolean
    /** 개발자가 표 안 스크롤로 정했는지 (스크롤 고르기의 기본) */
    innerScrollByDefault?: boolean
    /** 개발자가 처음 고정 행을 줬는지 (행 고정 켜기의 기본) */
    rowFreezeByDefault?: boolean
    /** 이 표에 카드 보기가 있는지 (있으면 카드 묶음을 보임) */
    cardView?: boolean
    /** 지금 보이는 값 (사용자가 안 바꾼 것 포함) */
    effective: { striped: boolean; sortAlways: boolean; floatingHeader: boolean }
    change(patch: Partial<Appearance> | null): Appearance
    /** 이 표만 다르게 (켜고 끄면 지금 값을 돌려줌) */
    own: boolean
    setOwn(on: boolean): Appearance
    /** 쪽 넘김이 있는 표 (쪽 넘김 자리 고르기를 보임) */
    paging?: boolean
    /** 고칠 수 있는 칸이 있는 표 (Enter 뒤 이동을 보임) */
    editable?: boolean
    /** 묻는 단추가 있는 표 (묻기 끄기를 보임) */
    hasConfirm?: boolean
    /** 내 설정 옮기기: 설정 글 만들기·붙여 넣은 글 적용 (잘못된 글이면 null) */
    mine?: { text(): string; apply(text: string): Appearance | null }
    /** 언어 고르기 (없으면 안 보임). 고르면 지금까지 바꾼 것을 저장하고 창이 그 언어로 다시 열린다 */
    language?: { current: string; choices: { code: string; name: string }[]; pick(code: string): void }
  }
  /** 취소: 창을 연 뒤 바꾼 보기·이 표 설정을 되돌림 (바꾸면 바로 보이고, 저장해야 남는다) */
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

/** 고를 수 있는 단추 묶음 (글자 크기·행 높이·쪽 모양): 라디오처럼 하나만 눌림 */
function segmented<T extends string | number>(label: string, choices: { value: T; text: string }[], current: T, pick: (value: T) => void): HTMLElement {
  return buildElement('div', { className: 'cg-set-row' }, [
    buildElement('span', { className: 'cg-set-label', text: label }),
    buildElement('div', { className: 'cg-set-seg', role: 'group', 'aria-label': label },
      choices.map((c) => buildElement('button', { type: 'button', 'aria-pressed': String(c.value === current), 'data-key': `${label}:${c.value}`, text: c.text, onclick: () => pick(c.value) })),
    ),
  ])
}

function toggle(label: string, checked: boolean, change: (on: boolean) => void): HTMLElement {
  const _input = buildElement('input', { type: 'checkbox', checked, 'data-key': `check:${label}` })
  _input.addEventListener('change', () => change(_input.checked))
  return buildElement('label', { className: 'cg-set-check' }, [_input, ' ', label])
}

export function openSettingsDialog<R = AnyRow>(target: SettingsTarget<R>): { close(): void } {
  const _texts = target.texts
  const _a = target.appearance
  const _t = target.table
  const _sections: SettingsSection[] = [
    ...(target.columns ? ['columns' as const] : []),
    ...(_t ? ['table' as const] : []),
    ...(_a ? ['look' as const, 'text' as const, 'action' as const] : []),
    ...(_a?.cardView ? ['card' as const] : []),
    ...(_a && ((_a.language && _a.language.choices.length > 1) || _a.mine) ? ['more' as const] : []),
  ]
  const _wanted = target.start === 'view' ? 'look' : target.start === 'paging' ? 'table' : target.start
  let _section: SettingsSection = _wanted && _sections.includes(_wanted) ? _wanted : _sections[0]
  const _hasNav = _sections.length > 1
  /** 휴대폰: 목록 화면을 보는 중 (PC에서는 늘 목록과 내용이 같이 보임) */
  let _atList = false
  let _query = ''
  const _columnPanel: ColumnPanel | null = target.columns ? buildColumnPanel(target.columns) : null
  let _appearance = _a?.value ?? { v: 1 }
  const _sectionLabel: Record<SettingsSection, string> = {
    columns: _texts.tabColumns, table: _texts.secTable, look: _texts.secLook, text: _texts.secText, action: _texts.secAction, card: _texts.secCard, more: _texts.secMore,
  }
  const _isPhone = () => typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 560px)').matches

  const _dialog = buildElement('dialog', { className: `cg-chooser cg-settings${_hasNav ? ' cg-set-has-nav' : ''}`, 'aria-label': _texts.settingsTitle })
  const _body = buildElement('div', { className: 'cg-chooser-body' })
  const _head = buildElement('div', { className: 'cg-set-head' })
  const _main = buildElement('div', { className: 'cg-set-main' })
  const _nav = buildElement('nav', { className: 'cg-set-nav', 'aria-label': _texts.settingsTitle })
  const _content = buildElement('div', { className: 'cg-set-content' })
  const _contentTitle = buildElement('h3', { className: 'cg-set-content-title' })
  const _panel = buildElement('div', { className: 'cg-set-panel', role: 'region' })
  const _foot = buildElement('div', { className: 'cg-chooser-foot' })
  const _search = buildElement('input', { type: 'search', className: 'cg-set-search', placeholder: _texts.settingsSearch, 'aria-label': _texts.settingsSearch, 'data-key': 'search' })
  _content.append(_contentTitle, _panel)
  _main.append(...(_hasNav ? [_nav] : []), _content)
  _body.append(_head, _main, _foot)
  _dialog.append(_body)

  let _isClosed = false
  /** save = 저장 (칸 적용, 바꾼 것 남김) · 아니면 취소 (칸 버리고 보기·이 표 설정을 연 때로 되돌림) */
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

  const _changeAppearance = (patch: Partial<Appearance> | null) => {
    if (!_a) return
    _appearance = _a.change(patch)
    _draw()
  }

  /** 묶음마다 맡는 보기 설정 키 (바꾼 표시·묶음 기본으로) */
  const _keysOf: Partial<Record<SettingsSection, (keyof Appearance)[]>> = {
    look: ['theme', 'colors', 'gridLines', 'lineTone', 'sortColor', 'striped', 'currentRow', 'sortIndicator'],
    text: ['fontSize', 'font', 'density', 'cellText', 'emptyMark', 'dateFormat', 'negativeRed', 'headWeight', 'headWrap'],
    action: ['summaryPosition', 'scrollMode', 'enterMove', 'pagerPosition', 'floatingHeader', 'freezable', 'rowFreeze', 'askConfirm'],
    card: ['viewSwitch', 'cardSize'],
  }
  const _isChanged = (section: SettingsSection) => {
    if (section === 'table') return !!_t?.changed() || !!_a?.own
    return (_keysOf[section] ?? []).some((key) => _appearance[key] !== undefined)
  }
  const _resetSection = (section: SettingsSection) => {
    if (section === 'columns') _columnPanel?.reset()
    else if (section === 'table') {
      _t?.reset()
      if (_a?.own) {
        _appearance = _a.setOwn(false)
        _a.own = false
      }
      _draw()
    } else _changeAppearance(Object.fromEntries((_keysOf[section] ?? []).map((key) => [key, undefined])) as Partial<Appearance>)
  }
  const _scopeNote = () => buildElement('p', { className: 'cg-set-scope', text: _a?.own ? _texts.viewNoteOwn : _texts.viewNote })

  // ── 이 표: 쪽 크기·쪽 모양·트리·합치기·합계·이 표만 다르게 (이 표에만 저장)
  const _tablePanel = (): HTMLElement[] => {
    const _state = _t!.get()
    const _parts: HTMLElement[] = [buildElement('p', { className: 'cg-set-scope', text: _texts.tableNote })]
    if (_state.pageSize !== undefined && _t!.sizes && _t!.sizes.length > 1) {
      _parts.push(segmented<number>(_texts.pagingSize, _t!.sizes.map((n) => ({ value: n, text: String(n) })), _state.pageSize, (n) => { _t!.set.pageSize?.(n); _draw() }))
    }
    if (_state.pagingStyle) {
      _parts.push(segmented<PagingStyle>(_texts.pagingStyle, [{ value: 'block', text: _texts.pagingBlock.replace('{n}', String(_t!.blockSize ?? 10)) }, { value: 'slide', text: _texts.pagingSlide }], _state.pagingStyle, (s) => { _t!.set.pagingStyle?.(s); _draw() }))
    }
    const _toggles: HTMLElement[] = []
    if (_state.tree !== undefined) _toggles.push(toggle(_texts.viewTree, _state.tree, (on) => { _t!.set.tree?.(on); _draw() }))
    if (_state.merge !== undefined) _toggles.push(toggle(_texts.viewMerge, _state.merge, (on) => { _t!.set.merge?.(on); _draw() }))
    if (_state.summary !== undefined) _toggles.push(toggle(_texts.viewSummary, _state.summary, (on) => { _t!.set.summary?.(on); _draw() }))
    if (_toggles.length) _parts.push(buildElement('div', { className: 'cg-set-row cg-set-col' }, _toggles))
    if (_a) {
      // 이 표만 다르게: 켜면 "한 번 정해 두는 것" 묶음들이 이 표에만 저장됨
      _parts.push(buildElement('div', { className: 'cg-set-row cg-set-col cg-set-own' }, [
        toggle(_texts.viewOwn, _a.own, (on) => {
          _appearance = _a.setOwn(on)
          _a.own = on
          _draw()
        }),
        buildElement('p', { className: 'cg-chooser-help', text: _a.own ? _texts.viewNoteOwn : _texts.viewNote }),
      ]))
    }
    return _parts
  }

  // ── 모양
  const _lookPanel = (): HTMLElement[] => {
    const _themeName = _appearance.theme ?? _a!.developerTheme
    const _theme = themeOf(_themeName, _a!.themes)
    const _parts: HTMLElement[] = [_scopeNote()]
    // 테마: 작은 견본(머리글·줄무늬·선택) + 이름
    _parts.push(buildElement('div', { className: 'cg-set-row cg-set-col' }, [
      buildElement('span', { className: 'cg-set-label', text: _texts.viewTheme }),
      buildElement('div', { className: 'cg-set-themes', role: 'group', 'aria-label': _texts.viewTheme },
        _a!.themes.map((theme) => buildElement('button', {
          type: 'button', className: 'cg-set-theme', 'aria-pressed': String(!!_themeName && theme.name === _theme.name), 'data-key': `theme:${theme.name}`,
          onclick: () => _changeAppearance({ theme: theme.name, colors: undefined }),
        }, [
          buildElement('span', { className: 'cg-set-theme-sample', 'aria-hidden': 'true' }, [
            buildElement('i', { style: `background:${theme.colors.head}` }),
            buildElement('i', { style: 'background:#fff' }),
            buildElement('i', { style: `background:${theme.colors.even}` }),
            buildElement('i', { style: `background:${theme.colors.selected}` }),
          ]),
          getLocale().themes[theme.name] ?? theme.label,
        ])),
      ),
    ]))
    // 항목별 색: 테마에 어울리는 묶음만
    const _itemLabel: Record<ColorItem, string> = { head: _texts.colorHead, even: _texts.colorEven, hover: _texts.colorHover, current: _texts.colorCurrent, selected: _texts.colorSelected }
    const _colorRows = COLOR_ITEMS.filter((item) => item !== 'current' || _appearance.currentRow).map((item) => {
      const _own = _appearance.colors?.[item]
      // 테마를 안 골랐으면(사이트 색 그대로) 눌린 칸 없음
      const _now = _own ?? (_themeName ? _theme.colors[item] : undefined)
      const _choices = COLOR_CHOICES[item].filter((c) => _theme.families.includes(c.family) || c.value === _now)
      const _colorNames = getLocale().colors
      const _shown = _choices.map((c) => ({ value: c.value, label: _colorNames[c.name] ?? c.name }))
      if (!_choices.some((c) => c.value === _theme.colors[item])) _shown.unshift({ value: _theme.colors[item], label: _texts.colorDefault })
      return buildElement('div', { className: 'cg-set-color-row' }, [
        buildElement('span', { className: 'cg-set-color-name', text: _itemLabel[item] }),
        buildElement('div', { className: 'cg-set-swatches', role: 'group', 'aria-label': _itemLabel[item] },
          _shown.map((choice) => buildElement('button', {
            type: 'button', className: 'cg-set-swatch', style: `background:${choice.value}`, title: choice.label, 'aria-label': `${_itemLabel[item]} ${choice.label}`,
            'aria-pressed': String(choice.value === _now), 'data-key': `color:${item}:${choice.value}`,
            onclick: () => {
              const _colors = { ..._appearance.colors }
              if (_themeName && choice.value === _theme.colors[item]) delete _colors[item]
              else _colors[item] = choice.value
              _changeAppearance({ colors: Object.keys(_colors).length ? _colors : undefined })
            },
          })),
        ),
        ...(_own ? [buildElement('button', { type: 'button', className: 'cg-set-link', 'data-key': `color-reset:${item}`, text: _texts.colorDefault, onclick: () => {
          const _colors = { ..._appearance.colors }
          delete _colors[item]
          _changeAppearance({ colors: Object.keys(_colors).length ? _colors : undefined })
        } })] : []),
      ])
    })
    _parts.push(buildElement('div', { className: 'cg-set-row cg-set-col' }, [buildElement('span', { className: 'cg-set-label', text: _texts.viewColors }), ..._colorRows]))
    _parts.push(segmented<string>(_texts.viewGridLines, [
      { value: 'all', text: _texts.gridAll }, { value: 'rows', text: _texts.gridRows }, { value: 'none', text: _texts.gridNone },
    ], _appearance.gridLines ?? 'all', (v) => _changeAppearance({ gridLines: v === 'all' ? undefined : (v as 'rows' | 'none') })))
    if (_appearance.gridLines !== 'none') {
      _parts.push(segmented<string>(_texts.viewLineTone, [
        { value: 'light', text: _texts.toneLight }, { value: 'normal', text: _texts.toneNormal }, { value: 'strong', text: _texts.toneStrong },
      ], _appearance.lineTone ?? 'normal', (v) => _changeAppearance({ lineTone: v === 'normal' ? undefined : (v as 'light' | 'strong') })))
    }
    // 정렬 표시 색: 단추마다 ▲▼ 견본 + 직접 고르기
    const _sortLabel = getLocale().sortColors
    const _sortNow = _appearance.sortColor ?? 'text'
    const _sortCustom = _sortNow.startsWith('#') ? _sortNow : ''
    const _sortSample = '<svg viewBox="0 0 7 11" aria-hidden="true"><path d="M3.5 0 7 4.2H0z"/><path d="M3.5 11 0 6.8h7z" fill-opacity=".28"/></svg>'
    const _picker = buildElement('label', { className: 'cg-set-sortcolor cg-set-sortcolor-custom', title: _texts.sortColorCustom, 'aria-pressed': String(!!_sortCustom), style: _sortCustom ? `color:${_sortCustom}` : '' })
    _picker.innerHTML = _sortSample
    const _pickerInput = buildElement('input', { type: 'color', 'aria-label': `${_texts.viewSortColor} ${_texts.sortColorCustom}`, 'data-key': 'sortColor:custom' })
    _pickerInput.value = _sortCustom || '#4a7cf7'
    _pickerInput.addEventListener('change', () => _changeAppearance({ sortColor: _pickerInput.value.toLowerCase() as `#${string}` }))
    _picker.append(_pickerInput, buildElement('span', { className: 'cg-set-sortcolor-plus', 'aria-hidden': 'true', text: '+' }))
    _parts.push(buildElement('div', { className: 'cg-set-row' }, [
      buildElement('span', { className: 'cg-set-label', text: _texts.viewSortColor }),
      buildElement('div', { className: 'cg-set-swatches', role: 'group', 'aria-label': _texts.viewSortColor }, [
        ...SORT_COLORS.map((c) => {
          const _button = buildElement('button', {
            type: 'button', className: 'cg-set-sortcolor', title: _sortLabel[c.name], 'aria-label': `${_texts.viewSortColor} ${_sortLabel[c.name]}`,
            'aria-pressed': String(c.name === _sortNow), 'data-key': `sortColor:${c.name}`, style: c.value ? `color:${c.value}` : '',
            onclick: () => _changeAppearance({ sortColor: c.name === 'text' ? undefined : c.name }),
          })
          _button.innerHTML = _sortSample
          return _button as HTMLElement
        }),
        _picker,
      ]),
    ]))
    _parts.push(buildElement('div', { className: 'cg-set-row cg-set-col' }, [
      toggle(_texts.viewStriped, _appearance.striped ?? _a!.effective.striped, (on) => _changeAppearance({ striped: on })),
      toggle(_texts.viewCurrentRow, !!_appearance.currentRow, (on) => _changeAppearance({ currentRow: on || undefined })),
      toggle(_texts.viewSortAlways, (_appearance.sortIndicator ?? (_a!.effective.sortAlways ? 'always' : 'active')) === 'always', (on) => _changeAppearance({ sortIndicator: on ? 'always' : 'active' })),
    ]))
    return _parts
  }

  // ── 글자·값
  const _textPanel = (): HTMLElement[] => {
    const _parts: HTMLElement[] = [_scopeNote()]
    _parts.push(segmented<FontSize>(_texts.viewFontSize, [
      { value: 'small', text: _texts.fontSmall }, { value: 'normal', text: _texts.fontNormal }, { value: 'large', text: _texts.fontLarge }, { value: 'xlarge', text: _texts.fontXlarge },
    ], _appearance.fontSize ?? 'normal', (v) => _changeAppearance({ fontSize: v === 'normal' ? undefined : v })))
    const _fontSelect = buildElement('select', { className: 'cg-set-select', 'aria-label': _texts.viewFont, 'data-key': 'font' }, [
      buildElement('option', { value: '', text: _texts.fontSite }),
      ...fontsOnThisPc().map((f) => buildElement('option', { value: f.value, text: f.name, style: `font-family:${f.value}` })),
      // 다른 언어일 때 고른 글꼴(지금 언어 후보에 없음)도 그대로 보이게
      ...(_appearance.font && !fontsOnThisPc().some((f) => f.value === _appearance.font)
        ? [buildElement('option', { value: _appearance.font, text: _appearance.font.split(',')[0].replace(/"/g, ''), style: `font-family:${_appearance.font}` })]
        : []),
    ])
    _fontSelect.value = _appearance.font ?? ''
    _fontSelect.addEventListener('change', () => _changeAppearance({ font: _fontSelect.value || undefined }))
    _parts.push(buildElement('div', { className: 'cg-set-row' }, [buildElement('span', { className: 'cg-set-label', text: _texts.viewFont }), _fontSelect]))
    _parts.push(segmented<Density>(_texts.viewDensity, [
      { value: 'compact', text: _texts.densityCompact }, { value: 'normal', text: _texts.densityNormal }, { value: 'comfortable', text: _texts.densityComfortable },
    ], _appearance.density ?? 'normal', (v) => _changeAppearance({ density: v === 'normal' ? undefined : v })))
    _parts.push(segmented<string>(_texts.viewCellText, [
      { value: 'wrap', text: _texts.cellWrap }, { value: 'clip', text: _texts.cellClip },
    ], _appearance.cellText ?? 'wrap', (v) => _changeAppearance({ cellText: v === 'clip' ? 'clip' : undefined })))
    _parts.push(segmented<string>(_texts.viewEmptyMark, [
      { value: 'blank', text: _texts.emptyBlank }, { value: 'dash', text: '-' }, { value: 'none', text: _texts.emptyNone },
    ], _appearance.emptyMark ?? 'blank', (v) => _changeAppearance({ emptyMark: v === 'blank' ? undefined : (v as 'dash' | 'none') })))
    // 날짜 모양: 보기 글자가 곧 견본
    _parts.push(segmented<string>(_texts.viewDateFormat, [
      { value: 'iso', text: '2026-12-20' }, { value: 'dot', text: '2026.12.20' }, { value: 'slash', text: '2026/12/20' }, { value: 'short', text: '26.12.20' },
    ], _appearance.dateFormat ?? 'iso', (v) => _changeAppearance({ dateFormat: v === 'iso' ? undefined : (v as 'dot' | 'slash' | 'short') })))
    _parts.push(buildElement('div', { className: 'cg-set-row cg-set-col' }, [
      toggle(_texts.viewNegativeRed, !!_appearance.negativeRed, (on) => _changeAppearance({ negativeRed: on || undefined })),
      toggle(_texts.viewHeadBold, _appearance.headWeight !== 'normal', (on) => _changeAppearance({ headWeight: on ? undefined : 'normal' })),
      toggle(_texts.viewHeadWrap, !!_appearance.headWrap, (on) => _changeAppearance({ headWrap: on || undefined })),
    ]))
    return _parts
  }

  // ── 동작
  const _actionPanel = (): HTMLElement[] => {
    const _parts: HTMLElement[] = [_scopeNote()]
    // 스크롤: 페이지 / 표 안(화면 높이에 맞춤). 개발자 기본과 같은 것을 고르면 저장 안 함(개발자가 바꾸면 따라감)
    const _innerDefault = !!_a!.innerScrollByDefault
    const _scroll = _appearance.scrollMode ?? (_innerDefault ? 'inner' : 'page')
    _parts.push(segmented<string>(_texts.viewScroll, [
      { value: 'page', text: _texts.scrollPage }, { value: 'inner', text: _texts.scrollInner },
    ], _scroll, (v) => _changeAppearance({ scrollMode: (v === 'inner') === _innerDefault ? undefined : (v as 'page' | 'inner') })))
    if (_a!.editable) {
      _parts.push(segmented<string>(_texts.viewEnterMove, [
        { value: 'down', text: _texts.enterDown }, { value: 'right', text: _texts.enterRight }, { value: 'stay', text: _texts.enterStay },
      ], _appearance.enterMove ?? 'down', (v) => _changeAppearance({ enterMove: v === 'down' ? undefined : (v as 'right' | 'stay') })))
    }
    if (_a!.hasSummary) {
      _parts.push(segmented<string>(_texts.viewSummaryPosition, [
        { value: 'stick', text: _texts.summaryStick }, { value: 'end', text: _texts.summaryEnd },
      ], _appearance.summaryPosition ?? 'stick', (v) => _changeAppearance({ summaryPosition: v === 'end' ? 'end' : undefined })))
    }
    if (_a!.paging) {
      _parts.push(segmented<string>(_texts.viewPagerPosition, [
        { value: 'bottom', text: _texts.pagerBottom }, { value: 'top', text: _texts.pagerTop },
      ], _appearance.pagerPosition ?? 'bottom', (v) => _changeAppearance({ pagerPosition: v === 'top' ? 'top' : undefined })))
    }
    _parts.push(buildElement('div', { className: 'cg-set-row cg-set-col' }, [
      toggle(_texts.viewFloatingHeader, _appearance.floatingHeader ?? _a!.effective.floatingHeader, (on) => _changeAppearance({ floatingHeader: on })),
      ...(_a!.freezable ? [toggle(_texts.viewFreezable, _appearance.freezable !== false, (on) => _changeAppearance({ freezable: on ? undefined : false }))] : []),
      // 행 고정: 기본 끔. 켤 때 페이지 스크롤이면 표 안 스크롤로 같이 바꿈 (행 고정은 표 안 스크롤에서만 됨)
      ...(_a!.freezable ? [toggle(_texts.viewRowFreeze, _appearance.rowFreeze ?? !!_a!.rowFreezeByDefault, (on) => {
        const _value = on === !!_a!.rowFreezeByDefault ? undefined : on
        _changeAppearance(on && _scroll === 'page' ? { rowFreeze: _value, scrollMode: _innerDefault ? undefined : 'inner' } : { rowFreeze: _value })
      })] : []),
      ...(_a!.freezable && (_appearance.rowFreeze ?? !!_a!.rowFreezeByDefault) && _scroll === 'page' ? [buildElement('p', { className: 'cg-chooser-help', text: _texts.rowFreezeNeedsInner })] : []),
      ...(_a!.hasConfirm ? [toggle(_texts.viewAskConfirm, _appearance.askConfirm !== false, (on) => _changeAppearance({ askConfirm: on ? undefined : false }))] : []),
    ]))
    return _parts
  }

  // ── 카드 (카드 보기가 있는 표만)
  const _cardPanel = (): HTMLElement[] => {
    const _parts: HTMLElement[] = [_scopeNote()]
    _parts.push(buildElement('div', { className: 'cg-set-row cg-set-col' }, [
      toggle(_texts.viewWideSwitch, !!_appearance.viewSwitch, (on) => _changeAppearance({ viewSwitch: on || undefined })),
    ]))
    if (_appearance.viewSwitch) {
      _parts.push(segmented<string>(_texts.viewCardSize, [
        { value: 'narrow', text: _texts.cardNarrow }, { value: 'normal', text: _texts.fontNormal }, { value: 'wide', text: _texts.cardWide },
      ], _appearance.cardSize ?? 'normal', (v) => _changeAppearance({ cardSize: v === 'normal' ? undefined : (v as 'narrow' | 'wide') })))
    }
    return _parts
  }

  // ── 언어·설정 옮기기
  const _morePanel = (): HTMLElement[] => {
    const _parts: HTMLElement[] = []
    // 언어: 모든 표 공통 (각 언어는 자기 말로: 한국어 · English · 中文). 고르면 지금까지 바꾼 것을 저장하고 새 언어로 다시 연다
    if (_a!.language && _a!.language.choices.length > 1) {
      const _l = _a!.language
      const _select = buildElement('select', { className: 'cg-set-select', 'aria-label': _texts.viewLanguage, 'data-key': 'language' },
        _l.choices.map((c) => buildElement('option', { value: c.code, text: c.name })))
      _select.value = _l.current
      _select.addEventListener('change', () => {
        _close(true)
        _l.pick(_select.value)
      })
      _parts.push(buildElement('div', { className: 'cg-set-row' }, [buildElement('span', { className: 'cg-set-label', text: _texts.viewLanguage }), _select]))
    }
    // 내 설정 옮기기: 글로 복사해 다른 PC·동료 창에 붙여 넣기 (http 사이트에서도 되게 클립보드 API 대신 글 상자)
    if (_a!.mine) {
      const _m = _a!.mine
      const _status = buildElement('span', { className: 'cg-set-mine-status', role: 'status' })
      const _area = buildElement('textarea', { 'aria-label': _texts.secMine, 'data-key': 'mine:text', spellcheck: 'false' })
      _area.value = _m.text()
      const _copy = buildElement('button', { type: 'button', 'data-key': 'mine:copy', text: _texts.mineCopy })
      _copy.addEventListener('click', () => {
        _area.select()
        let _ok = false
        try {
          _ok = document.execCommand('copy')
        } catch {
          _ok = false
        }
        if (!_ok && navigator.clipboard) void navigator.clipboard.writeText(_area.value).then(() => { _status.textContent = _texts.mineCopied }).catch(() => {})
        if (_ok) _status.textContent = _texts.mineCopied
      })
      const _apply = buildElement('button', { type: 'button', 'data-key': 'mine:apply', text: _texts.mineApply })
      _apply.addEventListener('click', () => {
        const _next = _m.apply(_area.value.trim())
        if (!_next) {
          _status.textContent = _texts.mineInvalid
          return
        }
        _appearance = _next
        _draw()
        const _shown = _dialog.querySelector('.cg-set-mine-status')
        if (_shown) _shown.textContent = _texts.mineApplied
      })
      _parts.push(buildElement('div', { className: 'cg-set-row cg-set-col cg-set-mine' }, [
        buildElement('span', { className: 'cg-set-label', text: _texts.secMine }),
        buildElement('p', { className: 'cg-chooser-help', text: _texts.mineHelp }),
        _area,
        buildElement('div', { className: 'cg-set-mine-buttons' }, [_copy, _apply, _status]),
      ]))
    }
    return _parts
  }

  const _build: Record<SettingsSection, () => HTMLElement[]> = {
    columns: () => [_columnPanel!.element], table: _tablePanel, look: _lookPanel, text: _textPanel, action: _actionPanel, card: _cardPanel, more: _morePanel,
  }

  /** 설정 찾기: 칸 묶음 밖의 모든 줄에서 글자가 맞는 것만 (묶음 이름을 붙여 보임) */
  const _searchResults = (): HTMLElement[] => {
    const _needle = _query.trim().toLowerCase()
    const _found: HTMLElement[] = []
    for (const section of _sections) {
      if (section === 'columns') continue
      const _rows = _build[section]().filter((part) => !part.classList.contains('cg-set-scope') && (part.textContent ?? '').toLowerCase().includes(_needle))
      if (!_rows.length) continue
      _found.push(buildElement('button', { type: 'button', className: 'cg-set-result-head', 'data-key': `go:${section}`, text: `${_sectionLabel[section]} ›`, onclick: () => _go(section) }), ..._rows)
    }
    return _found.length ? [buildElement('div', { className: 'cg-set-results' }, _found)] : [buildElement('p', { className: 'cg-set-empty', text: _texts.searchNone })]
  }

  const _go = (section: SettingsSection) => {
    _section = section
    _query = ''
    _search.value = ''
    _atList = false
    _panel.scrollTop = 0
    _draw()
  }

  _search.addEventListener('input', () => {
    _query = _search.value
    _panel.scrollTop = 0
    _draw()
  })

  const _button = (text: string, onclick: () => void, className?: string, key?: string) => buildElement('button', { type: 'button', className, text, onclick, ...(key ? { 'data-key': key } : {}) })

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
    const _often = _sections.filter((s) => s === 'columns' || s === 'table')
    const _once = _sections.filter((s) => s !== 'columns' && s !== 'table')
    // 휴대폰 목록 화면에서 찾으면 결과를 목록 자리에 (넓은 화면에서는 오른쪽 내용 자리에)
    const _phoneResults = searching && _isPhone()
    _nav.replaceChildren(
      _search,
      ...(_phoneResults ? _searchResults() : [
        ...(_often.length ? [buildElement('div', { className: 'cg-set-nav-group', text: _texts.navOften }), ..._often.map(_item)] : []),
        ...(_once.length ? [buildElement('div', { className: 'cg-set-nav-group', text: _a?.own ? _texts.navOnceOwn : _texts.navOnce }), ..._once.map(_item)] : []),
      ]),
      buildElement('p', { className: 'cg-set-save-hint', text: _texts.saveHint }),
    )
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
    const _showResults = _searching && !_isPhone()
    _contentTitle.textContent = _showResults ? `${_texts.settingsSearch}: ${_query.trim()}` : _sectionLabel[_section]
    _contentTitle.hidden = !_hasNav
    _panel.classList.toggle('cg-set-panel-columns', !_showResults && _section === 'columns')
    if (_showResults) _panel.replaceChildren(..._searchResults())
    else if (_section === 'columns') {
      if (_panel.firstChild !== _columnPanel!.element) _panel.replaceChildren(_columnPanel!.element)
    } else _panel.replaceChildren(..._build[_section]())
    if (_section !== 'columns' || _showResults) _panel.scrollTop = _scroll
    // 발: 늘 보임 (스크롤 밖). 묶음 기본으로 · 취소 · 저장
    const _canReset = !_searching && _section !== 'more' && !(_atList && _isPhone())
    _foot.replaceChildren(
      ...(_canReset ? [_button(_section === 'columns' ? _texts.chooserReset : _texts.tabReset, () => _resetSection(_section), 'cg-chooser-reset', 'reset')] : []),
      buildElement('span', { className: 'cg-chooser-space' }),
      _button(_texts.chooserCancel, () => _close(false), undefined, 'cancel'),
      _button(_hasNav ? _texts.settingsSave : _texts.chooserApply, () => _close(true), 'cg-chooser-apply', 'save'),
    )
    if (_focusKey && _focusKey !== 'search') _dialog.querySelector<HTMLElement>(`[data-key="${CSS.escape(_focusKey)}"]`)?.focus({ preventScroll: true })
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
