import { groupOf, resolveColumns } from '../core/columns.js'
import { defaultLinesOf } from '../core/lineCount.js'
import { arrangeShown, groupPath, groupRuns, joinPosition, moveItem, moveRun, shownPosition, type GroupRun } from '../core/columnOrder.js'
import type { Align, AnyRow, ColumnFormat, ColumnSetting, CombGridColumn, CombGridTexts, ResolvedColumn } from '../core/types.js'
import { icon } from '../icons.js'
import { buildFormatControls } from './FormatControls.js'

/** 고르기 창이 그리드에서 받는 것 (그리드 본체에 묶이지 않게 좁게) */
export interface ChooserTarget<R = AnyRow> {
  definitions: CombGridColumn<R>[]
  current: ResolvedColumn<R>[]
  texts: CombGridTexts
  /**
   * 적용. columns null = 기본으로 되돌림. extra = 고정 칸 수·묶음 머리글 줄 (창에서 바꿀 수 있을 때만)
   */
  apply(columns: ColumnSetting[] | null, extra?: { freeze?: number; headerRows?: number }): void
  /** 창이 닫힐 때 (적용·취소 모두). 새 칸을 "본 것"으로 남기는 데 쓴다 */
  closed?(): void
  /** 묶음 칸 옮기기 규칙 (기본 group) */
  groupMove?: 'group' | 'free'
  /** 다른 묶음으로 옮기는 체크를 보일지 */
  regroup?: boolean
  /** 창 안 고정: 지금 고정 칸 수와 앞에 붙은 선택 칸 수(창에는 안 보임) */
  freeze?: { count: number; offset: number; default?: number }
  /** 머리글 줄 수: 지금 값·최대 (칸에 묶음이 있을 때만 줌). 바깥 묶음 줄부터 숨김 */
  headerRows?: { value: number; max: number }
  /** 내용에 맞는 너비 px (지금 안 보이는 컬럼이면 null). 없으면 너비를 바꿀 수 없는 표 */
  fit?(key: string): number | null
  /** 긴 글자를 자르는 중인지 (줄 수 "기본"이 뜻하는 것) */
  clip?(): boolean
  /** 컬럼마다 표시(굵게·글자색·합계 줄 등)를 바꿀 수 있을 때만. align = 표의 기본 글자 위치, hasSummary = 합계 줄을 고를 수 있는 컬럼인지 */
  format?: { align?: Align; hasSummary(column: CombGridColumn<R>): boolean }
  /** 같은 값 합치기를 바꿀 수 있을 때만. has = 고를 수 있는 컬럼인지, isOn = 표 전체의 합쳐 보기가 켜져 있는지 */
  merge?: { has(column: CombGridColumn<R>): boolean; isOn(): boolean }
  locale?: string
  /** 미리 보기: 바꿀 때마다 뒤의 표를 바로 바꿈. cancelPreview = 원래대로 */
  preview?(columns: ColumnSetting[] | null, extra: { freeze?: number; headerRows?: number }): void
  cancelPreview?(): void
}

interface Item {
  key: string
  title: string
  /** 지금 묶음 (바깥 → 안쪽)과 개발자가 정한 묶음 */
  group: string[]
  baseGroup: string[]
  visible: boolean
  locked: boolean
  /** 사용자가 정한 너비 (없으면 기본) */
  width?: number
  /** 개발자가 정한 너비 (없으면 자동), 가장 좁은 너비, 바꿀 수 있는지 */
  baseWidth?: number | string
  minWidth: number
  resizable: boolean
  /** 사용자가 정한 줄 수 (없으면 기본), 줄 수를 고를 수 있는 컬럼인지 */
  lines?: number
  hasLines: boolean
  /** 사용자가 정한 오른쪽 고정 (이 창에서는 바꾸지 않고 그대로 저장한다) */
  pinRight?: boolean
  /** 사용자가 바꾼 표시 */
  format?: ColumnFormat
  /** 설정한 뒤에 새로 생긴 칸 */
  isNew?: boolean
}

type Props = Record<string, unknown> & { className?: string; text?: string }

/** DOM 만들기 도우미 (innerHTML 안 씀) */
function buildElement<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, children: (Node | string)[] = []): HTMLElementTagNameMap[K] {
  const _node = document.createElement(tag)
  for (const [_key, _value] of Object.entries(props)) {
    if (_value === undefined || _value === false) continue
    if (_key === 'className') _node.className = String(_value)
    else if (_key === 'text') _node.textContent = String(_value)
    else if (_key.startsWith('on') && typeof _value === 'function') _node.addEventListener(_key.slice(2).toLowerCase(), _value as EventListener)
    else if (_value === true) _node.setAttribute(_key, '')
    else _node.setAttribute(_key, String(_value))
  }
  _node.append(...children)
  return _node
}

/** 긴 글자가 들어갈 수 있는 컬럼인지: 줄 수는 이런 컬럼에서만 고른다 */
const isTextColumn = <R>(column: CombGridColumn<R>): boolean =>
  !column.noClip
  && !['button', 'check', 'radio', 'image'].includes(column.type ?? '')
  && (column.editor === undefined || column.editor === 'text')
  && column.filter !== 'number' && column.filter !== 'date'
  && column.align !== 'right'

/** definitions = 개발자가 정한 컬럼: list의 컬럼에는 사용자 표시가 덮여 있을 수 있다 */
const toItems = <R>(list: ResolvedColumn<R>[], definitions: Map<string, CombGridColumn<R>>): Item[] =>
  list.map((resolved) => ({
    key: resolved.column.key,
    title: resolved.column.title,
    group: groupOf(resolved),
    baseGroup: groupPath(resolved.column.group),
    visible: resolved.visible,
    locked: resolved.column.hideable === false,
    width: resolved.ownWidth,
    baseWidth: resolved.column.width,
    minWidth: resolved.column.minWidth ?? 40,
    resizable: resolved.column.resizable !== false,
    lines: resolved.lines,
    // 이미 줄 수를 정한 컬럼은 되돌릴 수 있게 늘 보인다
    hasLines: resolved.lines !== undefined || isTextColumn(definitions.get(resolved.column.key) ?? resolved.column),
    pinRight: resolved.pinRight,
    format: resolved.format,
    isNew: resolved.isNew,
  }))

/** 직접 넣을 수 있는 가장 넓은 너비 px */
const WIDTH_LIMIT = 2000

/** 묶음 칸 너비 px: 가장 긴 묶음 이름에 맞추되 이 사이에서. 더 길면 줄을 바꾼다 */
const GROUP_WIDTH = { min: 96, max: 150 }

const isShown = (item: Item) => item.visible || item.locked

/** 묶음 경로를 비교·저장할 글자로 (이름에 어떤 글자가 있어도 섞이지 않게) */
const pathKey = (path: string[]) => JSON.stringify(path)

/** 칸 탭 내용: 설명 + 목록. 적용·기본으로는 창이 부른다 */
export interface ColumnPanel {
  element: HTMLElement
  /** 목록 위 체크 줄에 항목을 더 넣는다 (왼쪽 컬럼 고정 다음) */
  addCheck(check: HTMLElement): void
  /** 바꾼 것이 있는지 */
  isDirty(): boolean
  apply(): void
  reset(): void
  /** 바꾸지 않고 닫을 때 (미리 보기 되돌림) */
  cancel(): void
}

/**
 * 컬럼 고르기 목록 (③ 사용자 설정을 바꾸는 곳)
 * - 보이는 컬럼은 번호 붙은 줄, 숨긴 컬럼은 아래 상자의 단추(누르면 자기 묶음 끝에 들어감)
 * - 번호는 맨 왼쪽에 한 줄로 서고, 묶음은 표 머리글처럼 합친 칸(1단·2단·3단). 잡은 칸만큼 움직이고, 빼기도 칸마다 있다
 * - 마우스는 줄·묶음 칸 어디든, 손가락은 번호나 묶음 이름을 잡고 끈다. 번호·이름에서 ↑↓ 키로도 옮긴다
 * - 줄의 [설정]을 누르면 너비(비우면 기본)·[맞춤]·줄 수·▲▼가 그 아래에 펼쳐진다
 * - "왼쪽 컬럼 고정"을 켜면 줄 사이에 고정선이 나오고, 끌어서 자리를 정한다. 컬럼이 선을 넘으면 고정 수도 바뀐다
 * - "다른 분류로 이동"을 켜면 컬럼과 안쪽 묶음을 다른 묶음 영역에 떨궈 소속을 바꾼다. 빈 묶음과 묶음 밖 자리도 떨굴 수 있게 보인다
 * - 칸이 15개 넘으면 찾기 칸 (찾는 중에는 끌기 없음)
 * - 바꾸면 뒤의 표가 바로 따라 바뀌고(미리 보기), 취소하면 원래대로. "적용"을 눌러야 저장된다
 */
export function buildColumnPanel<R = AnyRow>(target: ChooserTarget<R>): ColumnPanel {
  const _texts = target.texts
  const _free = target.groupMove === 'free'
  const _definitions = new Map(target.definitions.map((c) => [c.key, c]))
  let _items = toItems(target.current, _definitions)
  let _isDefault = false
  let _isDirty = false
  let _freeze = target.freeze?.count
  const _offset = target.freeze?.offset ?? 0
  let _headerRows = target.headerRows?.value
  let _query = ''
  /** [설정]을 펼친 컬럼 */
  let _openKey = ''
  const _depth = Math.max(0, ..._items.map((x) => x.baseGroup.length))
  /** 개발자가 정한 묶음 경로 모두 (바깥 묶음 자체도). 안의 것을 다 옮겨도 떨굴 자리로 남긴다 */
  const _basePaths = [...new Map(_items.flatMap((x) => x.baseGroup.map((_, i) => x.baseGroup.slice(0, i + 1))).map((path) => [pathKey(path), path])).values()]
  /** 다른 바깥 묶음에 넣을 수 있는 묶음인지: 안쪽 묶음, 또는 묶음 밖으로 꺼내 둔 안쪽 묶음 */
  const _canJoin = (path: string[]) => path.length > 1 || (!_basePaths.some((p) => p.length === 1 && p[0] === path[0]) && _basePaths.some((p) => p[1] === path[0]))

  const _shown = () => _items.filter(isShown)
  /** 창에 보이는 컬럼 중 고정된 수 */
  const _frozen = () => Math.min(_shown().length, Math.max(0, (_freeze ?? 0) - _offset))
  /** 고정을 껐다 켤 때 돌아갈 자리 */
  let _lastFrozen = _frozen() || 1
  const _setFrozen = (count: number) => {
    if (_freeze === undefined) return
    _freeze = count > 0 ? _offset + count : 0
    if (count > 0) _lastFrozen = count
  }

  const _list = buildElement('ul', { className: 'cg-chooser-list' })
  const _tray = buildElement('div', { className: 'cg-chooser-tray' })
  const _scroll = buildElement('div', { className: 'cg-chooser-scroll' }, [
    _list,
    buildElement('p', { className: 'cg-chooser-hidden-title' }, [buildElement('b', { text: _texts.chooserHidden }), ' ', _texts.chooserHiddenHelp]),
    _tray,
  ])
  const _search = _items.length > 15 ? buildElement('input', { type: 'search', className: 'cg-chooser-search', placeholder: _texts.chooserSearch, 'aria-label': _texts.chooserSearch }) : null
  _search?.addEventListener('input', () => {
    _query = _search.value.trim().toLowerCase()
    _draw()
  })
  const _headerChoice = buildElement('div', { className: 'cg-chooser-options', role: 'group', 'aria-label': _texts.chooserGroupHeader })
  const _pin = buildElement('input', { type: 'checkbox', 'data-key': 'freeze' })
  _pin.addEventListener('change', () => {
    _setFrozen(_pin.checked ? Math.min(_lastFrozen, _shown().length) : 0)
    _changed()
  })

  /** 다른 묶음으로 옮기기: 잘못 옮기지 않게 창을 열 때마다 꺼져 있다 */
  const _join = buildElement('input', { type: 'checkbox', 'data-key': 'regroup' })
  const _help = buildElement('p', { className: 'cg-chooser-help', text: _texts.chooserHelp })
  _join.addEventListener('change', () => {
    _help.textContent = _join.checked ? _texts.chooserRegroupHelp : _texts.chooserHelp
    _draw()
  })

  const _settings = (): ColumnSetting[] | null => (_isDefault ? null : _items.map((it) => ({
    key: it.key, visible: isShown(it), ...(it.width ? { width: it.width } : {}), ...(it.lines !== undefined ? { lines: it.lines } : {}),
    ...(pathKey(it.group) !== pathKey(it.baseGroup) ? { group: it.group } : {}),
    ...(it.pinRight !== undefined ? { pinRight: it.pinRight } : {}),
    ...it.format,
  })))
  const _extra = () => ({ ...(_freeze !== undefined ? { freeze: _freeze } : {}), ...(_headerRows !== undefined ? { headerRows: _headerRows } : {}) })
  /** 바꿀 때마다: 다시 그리고 뒤의 표에 미리 보기 */
  const _changed = (focusKey?: string) => {
    _isDirty = true
    _draw(focusKey)
    target.preview?.(_settings(), _extra())
  }
  const _setItems = (next: Item[], focusKey?: string) => {
    _items = next
    _isDefault = false
    _changed(focusKey)
  }
  /** 보이는 컬럼의 새 순서 */
  const _setOrder = (shown: Item[], focusKey?: string) => _setItems(arrangeShown(_items, shown), focusKey)

  /** 너비·줄 수만 바꿈: 목록을 다시 그리지 않는다 (Tab으로 다음 칸에 갈 때 갈 곳이 사라지지 않게) */
  const _patchItem = (key: string, patch: Partial<Item>) => {
    _items = _items.map((x) => (x.key === key ? { ...x, ...patch } : x))
    _isDefault = false
    _isDirty = true
    target.preview?.(_settings(), _extra())
  }

  /** 컬럼 하나 또는 묶음째 빼기 (항상 보임 컬럼은 남는다) */
  const _hide = (members: Item[]) => {
    const _keys = new Set(members.filter((x) => !x.locked).map((x) => x.key))
    _setFrozen(_frozen() - _shown().slice(0, _frozen()).filter((x) => _keys.has(x.key)).length)
    _setItems(_items.map((x) => (_keys.has(x.key) ? { ...x, visible: false } : x)), `add:${[..._keys][0]}`)
  }
  /** 뺄 컬럼이 있고, 빼도 하나는 남는지 */
  const _canHide = (members: Item[]) => {
    const _count = members.filter((x) => !x.locked).length
    return _count > 0 && _count < _shown().length
  }
  const _show = (item: Item) => {
    const _next = _shown()
    const _to = shownPosition(_next, item)
    if (_to < _frozen()) _setFrozen(_frozen() + 1)
    _next.splice(_to, 0, { ...item, visible: true })
    // 이어서 누를 수 있게 다음 숨긴 컬럼으로, 없으면 넣은 줄로
    const _hidden = _items.filter((x) => !isShown(x))
    const _after = _hidden[_hidden.indexOf(item) + 1] ?? _hidden[_hidden.indexOf(item) - 1]
    _setOrder(_next, _after ? `add:${_after.key}` : `num:${item.key}`)
  }

  const _drawOptions = () => {
    const _max = target.headerRows?.max ?? 1
    if (_headerRows === undefined || !_depth || _max < 2) {
      _headerChoice.hidden = true
      return
    }
    _headerChoice.hidden = false
    // 묶음 줄마다 체크 하나 (바깥부터). 바깥 줄을 켜면 안쪽도 켜지고, 안쪽을 끄면 바깥도 꺼진다
    _headerChoice.replaceChildren(...Array.from({ length: _max - 1 }, (_, i) => _max - i).map((n) => {
      const _check = buildElement('input', { type: 'checkbox', 'data-key': `header-rows:${n}` })
      _check.checked = _headerRows! >= n
      _check.addEventListener('change', () => {
        _headerRows = _check.checked ? n : n - 1
        _drawOptions()
        _changed(`header-rows:${n}`)
      })
      return buildElement('label', { className: 'cg-set-check' }, [_check, ' ', n === _max ? _texts.chooserHeaderOuter : _texts.chooserHeaderInner])
    }))
  }

  /** [설정]을 누르면 줄 아래에 펼쳐지는 것: 너비·[맞춤]·줄 수·▲▼ */
  const _setPanel = (item: Item): HTMLElement => {
    const _tools: HTMLElement[] = []
    if (target.fit && item.resizable) {
      const _base = item.baseWidth === undefined ? _texts.chooserWidthAuto : typeof item.baseWidth === 'number' ? String(item.baseWidth) : item.baseWidth
      const _input = buildElement('input', {
        type: 'text', inputmode: 'numeric', className: 'cg-chooser-width-input', placeholder: _texts.chooserWidthDefault.replace('{n}', _base),
        'aria-label': `${item.title} ${_texts.chooserWidth} (px)`, title: `${_texts.chooserWidth} (px)`, 'data-key': `width:${item.key}`,
      })
      _input.value = item.width ? String(item.width) : ''
      const _setWidth = (width: number | undefined) => {
        _input.value = width === undefined ? '' : String(width)
        _patchItem(item.key, { width })
      }
      _input.addEventListener('change', () => {
        const _number = Math.round(Number(_input.value.replace(/px$/i, '').trim()))
        _setWidth(_number > 0 ? Math.min(WIDTH_LIMIT, Math.max(item.minWidth, _number)) : undefined)
      })
      _tools.push(buildElement('span', { className: 'cg-chooser-size' }, [
        buildElement('span', { text: _texts.chooserWidth }), _input,
        buildElement('button', {
          type: 'button', className: 'cg-chooser-fit', text: _texts.chooserFit, title: _texts.chooserFitHint, 'aria-label': `${item.title} ${_texts.chooserFitHint}`, 'data-key': `fit:${item.key}`,
          onclick: () => {
            const _width = target.fit!(item.key)
            if (_width) _setWidth(_width)
          },
        }),
      ]))
    }
    if (item.hasLines) {
      // 따로 정하지 않은 컬럼도 지금 실제로 보이는 줄 수로 나온다. 그것을 고르면 저장하지 않아 "긴 글자" 설정을 따라간다
      const _definition = _definitions.get(item.key)
      const _default = _definition ? defaultLinesOf(_definition, target.clip?.() ?? false) : 0
      const _valueOf = (n: number) => (n === _default ? '' : String(n))
      const _select = buildElement('select', { className: 'cg-chooser-lines', 'aria-label': `${item.title} ${_texts.chooserLines}`, 'data-key': `lines:${item.key}` }, [
        ...[1, 2, 3].map((n) => buildElement('option', { value: _valueOf(n), text: _texts.linesCount.replace('{n}', String(n)) })),
        buildElement('option', { value: _valueOf(0), text: _texts.linesAll }),
      ])
      _select.value = _valueOf(item.lines ?? _default)
      _select.addEventListener('change', () => _patchItem(item.key, { lines: _select.value === '' ? undefined : Number(_select.value) }))
      _tools.push(buildElement('span', { className: 'cg-chooser-size' }, [buildElement('span', { text: _texts.chooserLines }), _select]))
    }
    const _moveButton = (by: -1 | 1) => {
      const _label = by < 0 ? _texts.chooserMoveUp : _texts.chooserMoveDown
      const _key = `${by < 0 ? 'up' : 'down'}:${item.key}`
      return buildElement('button', {
        type: 'button', className: 'cg-chooser-move', text: by < 0 ? '▲' : '▼', title: _label, 'aria-label': `${item.title} ${_label}`, 'data-key': _key, disabled: !!_query,
        onclick: (e: Event) => _step((e.currentTarget as HTMLElement).closest<HTMLElement>('.cg-chooser-item')!, by, _key),
      })
    }
    _tools.push(buildElement('span', { className: 'cg-chooser-size' }, [_moveButton(-1), _moveButton(1)]))
    const _column = _definitions.get(item.key)
    const _controls = _column ? buildFormatControls({
      column: _column, format: item.format, texts: _texts, locale: target.locale, align: target.format?.align, hasLook: !!target.format, hasSummary: !!target.format?.hasSummary(_column),
      ...(target.merge?.has(_column) ? { merge: { isOn: target.merge.isOn() } } : {}),
      change: (format) => _patchItem(item.key, { format }),
    }) : null
    return buildElement('div', { className: 'cg-chooser-set-panel' }, _controls ? [..._tools, _controls] : _tools)
  }

  const _removeButton = (name: string, members: Item[], key: string) => buildElement('button', {
    type: 'button', className: 'cg-chooser-remove', title: _texts.chooserRemove, 'aria-label': `${name} ${_texts.chooserRemove}`, 'data-key': key, disabled: !_canHide(members),
    onclick: () => _hide(members),
  }, [icon('hide')])

  /** 컬럼 한 줄. index = 보이는 컬럼 중 순서, level = 들어 있는 묶음 단계 */
  const _itemRow = (item: Item, index: number, level: number): HTMLElement => {
    const _isOpen = _openKey === item.key
    const _name = buildElement('span', { className: 'cg-chooser-title-text' }, [
      item.title,
      ...(_query && item.group.length ? [buildElement('span', { className: 'cg-chooser-in', text: item.group.join(' › ') })] : []),
      ...(item.isNew ? [buildElement('span', { className: 'cg-chooser-new', text: _texts.chooserNew })] : []),
      ...(item.locked ? [buildElement('span', { className: 'cg-chooser-lock', text: ` (${_texts.chooserLocked})` })] : []),
    ])
    const _li = buildElement('li', { className: 'cg-chooser-item', 'data-index': String(index), 'data-item': item.key }, [
      buildElement('div', { className: 'cg-chooser-cells' }, [
        buildElement('button', { type: 'button', className: 'cg-chooser-num', text: String(index + 1), title: _texts.chooserMoveHint, 'aria-label': `${index + 1} ${item.title}`, 'data-key': `num:${item.key}` }),
        _name,
        buildElement('button', {
          type: 'button', className: 'cg-chooser-set', text: _texts.chooserSet, 'aria-label': `${item.title} ${_texts.chooserSet}`, 'aria-expanded': String(_isOpen), 'data-key': `set:${item.key}`,
          onclick: () => { _openKey = _isOpen ? '' : item.key; _draw(`set:${item.key}`) },
        }),
        ...(item.locked ? [] : [_removeButton(item.title, [item], `remove:${item.key}`)]),
      ]),
      ...(_isOpen ? [_setPanel(item)] : []),
    ])
    _li.style.setProperty('--cg-chooser-level', String(level))
    return _li
  }

  /** 묶음: 이름 칸 + 안에 든 줄들 */
  const _groupRow = (run: GroupRun, members: Item[], kids: HTMLElement[]): HTMLElement => {
    const _key = run.path.join('/')
    return buildElement('li', { className: 'cg-chooser-group', 'data-start': String(run.start), 'data-end': String(run.end), 'data-level': String(run.level), 'data-path': pathKey(run.path) }, [
      buildElement('div', { className: 'cg-chooser-group-cell' }, [
        buildElement('div', {}, [
          buildElement('button', { type: 'button', className: 'cg-chooser-group-name', text: run.group, title: _texts.chooserMoveHint, 'data-key': `name:${_key}` }),
          ...(members.some((x) => !x.locked) ? [_removeButton(run.group, members, `group-remove:${_key}`)] : []),
        ]),
      ]),
      buildElement('ul', {}, kids),
    ])
  }

  /** 보이는 컬럼이 없는 묶음: 떨굴 자리로만 쓴다 (끌 수 없음) */
  const _emptyGroup = (path: string[]): HTMLElement => {
    const _kids = _basePaths.filter((p) => p.length === path.length + 1 && pathKey(p.slice(0, -1)) === pathKey(path)).map(_emptyGroup)
    return buildElement('li', { className: 'cg-chooser-group cg-chooser-vacant', 'data-path': pathKey(path) }, [
      buildElement('div', { className: 'cg-chooser-group-cell' }, [buildElement('div', {}, [buildElement('span', { className: 'cg-chooser-vacant-name', text: path[path.length - 1] })])]),
      buildElement('ul', {}, _kids.length ? _kids : [buildElement('li', { className: 'cg-chooser-vacant', text: _texts.chooserGroupEmpty })]),
    ])
  }
  /** path 묶음 바로 아래의 떨굴 자리: 빈 묶음들, 맨 바깥이면 묶음 밖 자리도 */
  const _vacantRows = (shown: Item[], path: string[]): HTMLElement[] => {
    if (!_join.checked) return []
    const _used = new Set(shown.flatMap((x) => x.group.map((_, i) => pathKey(x.group.slice(0, i + 1)))))
    return [
      ..._basePaths.filter((p) => p.length === path.length + 1 && pathKey(p.slice(0, -1)) === pathKey(path) && !_used.has(pathKey(p))).map(_emptyGroup),
      ...(!path.length && shown.every((x) => x.group.length) ? [buildElement('li', { className: 'cg-chooser-vacant', text: _texts.chooserGroupNone })] : []),
    ]
  }

  const _freezeLine = () => buildElement('li', { className: 'cg-chooser-line', role: 'separator', title: _texts.chooserMoveHint }, [buildElement('span', { text: _texts.chooserPin })])

  /** 보이는 컬럼 start..end를 level 단계로 나눠 그린다. 고정선은 그 자리가 묶음 경계이면 바깥에, 묶음 가운데면 안쪽에 */
  const _drawRange = (shown: Item[], start: number, end: number, path: string[] = []): HTMLElement[] => {
    const level = path.length
    const _runs = groupRuns(shown, level)
    const _rows: HTMLElement[] = []
    for (let i = start; i <= end; i++) {
      const _run = _runs.find((r) => r.start === i)
      if (_run) {
        _rows.push(_groupRow(_run, shown.slice(_run.start, _run.end + 1), _drawRange(shown, _run.start, _run.end, _run.path)))
        i = _run.end
      } else {
        _rows.push(_itemRow(shown[i], i, level))
      }
      if (i + 1 === _frozen() && (i < end || level === 0)) _rows.push(_freezeLine())
    }
    _rows.push(..._vacantRows(shown, path))
    return _rows
  }

  const _draw = (focusKey?: string) => {
    const _all = _shown()
    const _matches = (item: Item) => !_query || item.title.toLowerCase().includes(_query) || item.group.join(' ').toLowerCase().includes(_query)
    const _rows = _query
      ? _all.flatMap((item, i) => (_matches(item) ? [_itemRow(item, i, 0)] : []))
      : _all.length ? _drawRange(_all, 0, _all.length - 1) : []
    const _hidden = _items.filter((x) => !isShown(x) && _matches(x))
    if (!_rows.length) _rows.push(buildElement('li', { className: 'cg-chooser-none', text: _texts.chooserNoMatch }))
    _list.replaceChildren(..._rows)
    _list.classList.toggle('cg-chooser-searching', !!_query)

    const _longest = Math.max(0, ..._all.flatMap((x) => x.group).map((name) => [...name].reduce((sum, c) => sum + (c.charCodeAt(0) > 0x2e7f ? 14 : 8), 0)))
    _scroll.style.setProperty('--cg-chooser-group', `${Math.min(GROUP_WIDTH.max, Math.max(GROUP_WIDTH.min, _longest + 54))}px`)

    _tray.replaceChildren(...(_hidden.length ? _hidden.map((item) => buildElement('button', {
      type: 'button', className: 'cg-chooser-add', 'aria-label': `${item.title} ${_texts.chooserAdd}`, 'data-key': `add:${item.key}`, onclick: () => _show(item),
    }, [
      '+ ',
      ...(item.group.length ? [buildElement('small', { text: `${item.group.join(' › ')} › ` })] : []),
      item.title,
      ...(item.isNew ? [buildElement('span', { className: 'cg-chooser-new', text: _texts.chooserNew })] : []),
    ])) : [buildElement('span', { text: _query ? _texts.chooserNoMatch : _texts.chooserHiddenNone })]))
    _pin.checked = _frozen() > 0

    if (focusKey) {
      // 다시 그린 뒤에도 같은 단추에 포커스 (키보드로 계속)
      const _selector = `[data-key="${CSS.escape(focusKey)}"]`
      ;(_scroll.querySelector<HTMLElement>(_selector) ?? _headerChoice.querySelector<HTMLElement>(_selector))?.focus()
    }
  }

  /** 화면에 놓인 순서를 그대로 담는다. 고정 수 = 선 위의 컬럼 수 (선이 옮긴 묶음 안에 있으면 그대로) */
  const _takeOrder = (moved: HTMLElement, focusKey?: string) => {
    const _rows = [..._list.querySelectorAll<HTMLElement>('.cg-chooser-item, .cg-chooser-line')]
    const _line = _rows.findIndex((x) => x.matches('.cg-chooser-line'))
    if (_line >= 0 && !moved.querySelector('.cg-chooser-line')) _setFrozen(_line)
    const _byKey = new Map(_items.map((x) => [x.key, x]))
    _setOrder(_rows.flatMap((x) => _byKey.get(x.dataset.item ?? '') ?? []), focusKey)
  }

  /** 한 칸 옮기기 (▲▼, ↑↓ 키). 묶음 규칙이 없는 표(free)는 이웃 묶음 안으로도 들어간다 */
  const _step = (el: HTMLElement, by: -1 | 1, focusKey: string) => {
    if (_free) {
      const _all = _shown()
      const _next = el.dataset.index !== undefined
        ? moveItem(_all, Number(el.dataset.index), Number(el.dataset.index) + by, true)
        : moveRun(_all, Number(el.dataset.start), Number(el.dataset.end), Number(el.dataset.start) + by, true, Number(el.dataset.level))
      _setOrder(_next, focusKey)
      return
    }
    let _near = by < 0 ? el.previousElementSibling : el.nextElementSibling
    while (_near?.matches('.cg-chooser-vacant')) _near = by < 0 ? _near.previousElementSibling : _near.nextElementSibling
    if (!_near) return
    if (by < 0) _near.before(el)
    else _near.after(el)
    _takeOrder(el, focusKey)
  }

  _list.addEventListener('keydown', (event) => {
    const _handle = (event.target as HTMLElement).closest<HTMLElement>('.cg-chooser-num, .cg-chooser-group-name')
    if (!_handle || _query || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
    event.preventDefault()
    _step(_handle.closest<HTMLElement>('.cg-chooser-item, .cg-chooser-group')!, event.key === 'ArrowUp' ? -1 : 1, _handle.dataset.key!)
  })

  /**
   * 끌기: 마우스는 줄·묶음 칸 어디서든(단추 빼고, 5px 넘게 움직이면 시작), 손가락·펜은 번호·묶음 이름·고정선으로(목록 스크롤과 안 겹치게).
   * 잡은 덩어리는 그대로 두고 같은 자리의 이웃을 반대편으로 옮긴다: 누른 요소를 문서에서 떼면 손가락 끌기가 끊긴다.
   * 목록 위·아래 끝에 가까우면 스크롤된다
   */
  _list.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || _query) return
    const _from = event.target as HTMLElement
    const _isHandle = !!_from.closest('.cg-chooser-num, .cg-chooser-group-name, .cg-chooser-line')
    if (!_isHandle && (event.pointerType !== 'mouse' || _from.closest('button, input, select, .cg-chooser-set-panel'))) return
    const _el = _from.closest<HTMLElement>('.cg-chooser-line, .cg-chooser-item, .cg-chooser-group')
    if (!_el || _from.closest('.cg-chooser-vacant')) return
    if (_join.checked && !_el.matches('.cg-chooser-line') && (!_el.dataset.path || _canJoin(JSON.parse(_el.dataset.path)))) _startDrag(event, _el, _joinDrag(_el))
    else if (_el.matches('.cg-chooser-line')) _startDrag(event, _el, _lineDrag(_el))
    else _startDrag(event, _el, _free ? _freeDrag(_el) : _liveDrag(_el))
  })

  interface Drag {
    /** 옮기는 중. want = 끌고 있는 요소가 있어야 할 위쪽 자리 */
    move(event: PointerEvent, want: number): void
    drop(): void
    /** 놓았든 끊겼든 끝날 때 치울 것 */
    end?(): void
  }

  /** 묶음 안에서 옮기기: 가는 쪽 가장자리가 이웃의 가운데를 넘으면 자리를 바꾼다 */
  const _liveDrag = (el: HTMLElement): Drag => ({
    move: (_event, want) => {
      for (let p; (p = el.previousElementSibling as HTMLElement | null) && want < p.offsetTop + p.offsetHeight / 2;) el.after(p)
      for (let n; (n = el.nextElementSibling as HTMLElement | null) && want + el.offsetHeight > n.offsetTop + n.offsetHeight / 2;) el.before(n)
      _list.querySelectorAll('.cg-chooser-num').forEach((x, i) => { x.textContent = String(i + 1) })
      el.style.transform = `translateY(${want - el.offsetTop}px)`
    },
    drop: () => _takeOrder(el),
  })

  /** 고정선: 포인터 위에 있는 줄 수만큼 고정 (끄는 것은 체크로) */
  const _lineDrag = (el: HTMLElement): Drag => {
    const _rows = [..._list.querySelectorAll<HTMLElement>('.cg-chooser-item')]
    let _count = _frozen()
    return {
      move: (event, want) => {
        _count = Math.max(1, _rows.filter((x) => { const r = x.getBoundingClientRect(); return event.clientY > r.top + r.height / 2 }).length)
        _rows.forEach((x, i) => x.classList.toggle('cg-drop-after', i + 1 === _count && _count !== _frozen()))
        el.style.transform = `translateY(${want - el.offsetTop}px)`
      },
      drop: () => { _setFrozen(_count); _isDefault = false; _changed() },
    }
  }

  /** 묶음 규칙이 없는 표: 놓을 자리를 선으로 보이고, 놓을 때 옮긴다 */
  const _freeDrag = (el: HTMLElement): Drag => {
    const _rows = [..._list.querySelectorAll<HTMLElement>('.cg-chooser-item')]
    let _insert = -1
    return {
      move: (event) => {
        // 묶음 칸 위에 있어도 같은 높이의 줄로 본다
        _insert = _rows.filter((x) => { const r = x.getBoundingClientRect(); return event.clientY > r.top + r.height / 2 }).length
        _rows.forEach((x, i) => {
          x.classList.toggle('cg-drop-before', i === _insert)
          x.classList.toggle('cg-drop-after', i === _rows.length - 1 && _insert === _rows.length)
        })
      },
      drop: () => {
        const _all = _shown()
        const _start = Number(el.dataset.index ?? el.dataset.start)
        const _end = Number(el.dataset.index ?? el.dataset.end)
        const _to = _insert > _end ? _insert - (_end - _start + 1) : Math.min(_insert, _start)
        if (_insert < 0 || _to === _start) _draw()
        else _setOrder(el.dataset.index !== undefined ? moveItem(_all, _start, _to, true) : moveRun(_all, _start, _end, _to, true, Number(el.dataset.level)))
      },
    }
  }

  /**
   * 다른 묶음으로 옮기기: 포인터 밑의 묶음이 새 소속이 된다. 묶음 이름 칸이면 그 묶음 끝에, 줄 위면 그 줄 앞뒤에 들어간다.
   * 끄는 것은 제자리에 두고, 이름표가 포인터를 따라다니며 어디로 가는지 보인다
   */
  const _joinDrag = (el: HTMLElement): Drag => {
    const _all = _shown()
    const _start = Number(el.dataset.index ?? el.dataset.start)
    const _end = Number(el.dataset.index ?? el.dataset.end)
    const _from: string[] = el.dataset.path ? JSON.parse(el.dataset.path) : _all[_start].group
    /** 묶음째 옮기는 중이면 그 이름 */
    const _name = el.dataset.path ? _from[_from.length - 1] : undefined
    const _label = _name ?? _all[_start].title
    const _tag = buildElement('div', { className: 'cg-chooser-tag' })
    let _target: { path: string[]; to: number } | null = null
    const _clear = () => _list.querySelectorAll('.cg-drop-into, .cg-drop-before, .cg-drop-after').forEach((x) => x.classList.remove('cg-drop-into', 'cg-drop-before', 'cg-drop-after'))

    const _find = (event: PointerEvent): typeof _target => {
      const _under = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('.cg-chooser-group-cell, .cg-chooser-item, .cg-chooser-vacant')
      if (!_under || !_list.contains(_under) || el.contains(_under)) return null
      const _inner = _under.closest<HTMLElement>('.cg-chooser-group')
      // 묶음째 옮길 때는 바깥 묶음이 받는다
      const _box = _name === undefined ? _inner : _inner?.parentElement!.closest<HTMLElement>('.cg-chooser-group') ?? _inner
      const _path: string[] = _box ? JSON.parse(_box.dataset.path!) : []
      _box?.classList.add('cg-drop-into')
      // 줄이나 안쪽 묶음 위면 그 앞뒤, 이름 칸·빈 자리면 끝
      const _block = _under.matches('.cg-chooser-item') && (_name === undefined || !_inner || _inner === _box) ? _under : _inner !== _box ? _inner! : null
      const _first = _block?.dataset.index ?? _block?.dataset.start
      if (!_block || _first === undefined) return { path: _path, to: _box?.dataset.end !== undefined ? Number(_box.dataset.end) + 1 : _all.length }
      const _rect = _block.getBoundingClientRect()
      const _isAfter = event.clientY > _rect.top + _rect.height / 2
      _block.classList.add(_isAfter ? 'cg-drop-after' : 'cg-drop-before')
      return { path: _path, to: _isAfter ? Number(_block.dataset.index ?? _block.dataset.end) + 1 : Number(_first) }
    }

    return {
      move: (event) => {
        if (!_tag.isConnected) _scroll.parentElement!.append(_tag)
        _clear()
        _target = _find(event)
        _tag.textContent = _target ? `${_label} → ${_target.path.join(' › ') || _texts.chooserGroupNone}` : _label
        _tag.style.transform = `translate(${event.clientX + 12}px, ${event.clientY - 40}px)`
      },
      drop: () => {
        if (!_target) return _draw()
        const _path = _name === undefined ? _target.path : [..._target.path, _name]
        const _block = new Set(_all.slice(_start, _end + 1).map((x) => x.key))
        // 묶음째면 그 묶음의 숨긴 컬럼도 같이 넘어간다
        const _isMoved = (x: Item) => _block.has(x.key) || (_name !== undefined && !isShown(x) && pathKey(x.group) === pathKey(_from))
        const _next = _items.map((x) => (_isMoved(x) ? { ...x, group: _path } : x))
        const _nextShown = _next.filter(isShown)
        const _rest = _nextShown.filter((x) => !_block.has(x.key))
        const _size = _block.size
        const _to = joinPosition(_rest, _path, _target.to > _end ? _target.to - _size : Math.min(_target.to, _start))
        if (_to === _start && pathKey(_path) === pathKey(_from)) return _draw()
        // 고정선: 선 앞에 놓으면 고정, 뒤면 풀림, 바로 그 자리면 옮기기 전 그대로
        if (_frozen()) {
          const _inside = Math.max(0, Math.min(_size, _frozen() - _start))
          const _line = _frozen() - _inside
          _setFrozen(_line + (_to < _line ? _size : _to > _line ? 0 : _inside))
        }
        _rest.splice(_to, 0, ..._nextShown.filter((x) => _block.has(x.key)))
        _setItems(arrangeShown(_next, _rest), _name === undefined ? `num:${el.dataset.item}` : `name:${_path.join('/')}`)
      },
      end: () => { _clear(); _tag.remove() },
    }
  }

  const _startDrag = (event: PointerEvent, el: HTMLElement, drag: Drag) => {
    const _at = (e: PointerEvent) => e.clientY + _scroll.scrollTop
    const _from = _at(event)
    const _base = el.offsetTop
    let _last = event
    let _timer: ReturnType<typeof setInterval> | undefined
    const _move = () => drag.move(_last, _base + _at(_last) - _from)
    const _scrollEdge = () => {
      const _rect = _scroll.getBoundingClientRect()
      // 잡은 자리가 이미 끝에 가까워도, 그쪽으로 끌 때만 스크롤한다
      const _way = _last.clientY - event.clientY
      const _by = _way < 0 && _last.clientY < _rect.top + 40 ? -8 : _way > 0 && _last.clientY > _rect.bottom - 40 ? 8 : 0
      if (!_by) return
      _scroll.scrollTop += _by
      _move()
    }
    const _onMove = (e: PointerEvent) => {
      if (!_timer) {
        if (Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) < 5) return
        el.classList.add('cg-dragging')
        document.getSelection()?.removeAllRanges()
        _timer = setInterval(_scrollEdge, 16)
      }
      e.preventDefault()
      _last = e
      _move()
    }
    const _onUp = (e: PointerEvent) => {
      window.removeEventListener('pointermove', _onMove, true)
      window.removeEventListener('pointerup', _onUp, true)
      window.removeEventListener('pointercancel', _onUp, true)
      if (!_timer) return
      clearInterval(_timer)
      drag.end?.()
      // 창이 닫혔거나 끌기가 끊겼으면 바꾸지 않는다
      if (e.type === 'pointerup' && _list.isConnected) drag.drop()
      else _draw()
    }
    window.addEventListener('pointermove', _onMove, true)
    window.addEventListener('pointerup', _onUp, true)
    window.addEventListener('pointercancel', _onUp, true)
  }

  const _checkEnd = document.createComment('')
  const _tools = [
    _headerChoice,
    ...(_freeze !== undefined ? [buildElement('label', { className: 'cg-set-check' }, [_pin, ' ', _texts.chooserFreeze])] : []),
    _checkEnd,
    ...(target.regroup && _depth ? [buildElement('label', { className: 'cg-set-check' }, [_join, ' ', _texts.chooserRegroup])] : []),
    ...(target.fit ? [buildElement('button', { type: 'button', className: 'cg-chooser-width-reset', 'data-key': 'width-reset-all', text: _texts.chooserWidthResetAll, onclick: () => _setItems(_items.map((x) => ({ ...x, width: undefined }))) })] : []),
  ]
  _drawOptions()
  _draw()
  return {
    element: buildElement('div', { className: 'cg-chooser-panel' }, [
      _help,
      buildElement('div', { className: 'cg-chooser-tools' }, _tools),
      ...(_search ? [_search] : []),
      _scroll,
    ]),
    addCheck: (check) => _checkEnd.before(check),
    isDirty: () => _isDirty,
    apply: () => {
      target.apply(_settings(), _extra())
      _isDirty = false
    },
    reset: () => {
      _items = toItems(resolveColumns(target.definitions, null), _definitions)
      _isDefault = true
      if (_freeze !== undefined) _freeze = target.freeze?.default ?? 0
      _lastFrozen = _frozen() || 1
      if (_headerRows !== undefined) _headerRows = target.headerRows!.max
      _drawOptions()
      _changed()
    },
    cancel: () => {
      if (_isDirty) target.cancelPreview?.()
      _isDirty = false
    },
  }
}

export { buildElement }
