import { resolveColumns } from '../core/columns.js'
import { groupPath, groupRuns, moveItem, moveRun, type GroupRun } from '../core/columnOrder.js'
import type { AnyRow, ColumnSetting, CombGridColumn, CombGridTexts, ResolvedColumn } from '../core/types.js'
import { icon } from '../icons.js'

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
  /** 창 안 📌 고정: 지금 고정 칸 수와 앞에 붙은 선택 칸 수(창에는 안 보임) */
  freeze?: { count: number; offset: number; default?: number }
  /** 머리글 줄 수: 지금 값·최대 (칸에 묶음이 있을 때만 줌). 바깥 묶음 줄부터 숨김 */
  headerRows?: { value: number; max: number }
  /** 내용에 맞는 너비 px (지금 안 보이는 컬럼이면 null). 없으면 너비를 바꿀 수 없는 표 */
  fit?(key: string): number | null
  /** 긴 글자를 자르는 중인지 (줄 수 "기본"이 뜻하는 것) */
  clip?(): boolean
  /** 미리 보기: 바꿀 때마다 뒤의 표를 바로 바꿈. cancelPreview = 원래대로 */
  preview?(columns: ColumnSetting[] | null, extra: { freeze?: number; headerRows?: number }): void
  cancelPreview?(): void
}

interface Item {
  key: string
  title: string
  /** 묶음 (문자 하나 또는 바깥 → 안쪽 배열) */
  group?: string | string[]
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

const toItems = <R>(list: ResolvedColumn<R>[]): Item[] =>
  list.map((resolved) => ({
    key: resolved.column.key,
    title: resolved.column.title,
    group: resolved.column.group,
    visible: resolved.visible,
    locked: resolved.column.hideable === false,
    width: resolved.ownWidth,
    baseWidth: resolved.column.width,
    minWidth: resolved.column.minWidth ?? 40,
    resizable: resolved.column.resizable !== false,
    lines: resolved.lines,
    hasLines: !resolved.column.noClip && resolved.column.type !== 'button' && resolved.column.editor !== 'checkbox',
    isNew: resolved.isNew,
  }))

/** 직접 넣을 수 있는 가장 넓은 너비 px */
const WIDTH_LIMIT = 2000

/** 칸 탭 내용: 설명 + 목록. 적용·기본으로는 창이 부른다 */
export interface ColumnPanel {
  element: HTMLElement
  /** 바꾼 것이 있는지 */
  isDirty(): boolean
  apply(): void
  reset(): void
  /** 바꾸지 않고 닫을 때 (미리 보기 되돌림) */
  cancel(): void
}

/**
 * 컬럼 고르기 목록 (③ 사용자 설정을 바꾸는 곳)
 * - 묶음(group)별로 나눠 보이고, 묶음 줄 체크로 묶음 전체 켜고 끄기(일부면 반 체크)·켜진 수·접기
 * - 줄을 끌어 순서(마우스는 줄 어디든, 손가락은 ⋮⋮ 손잡이). 묶음 칸은 묶음 안에서만, 묶음 줄을 끌면 묶음째
 * - 줄마다 너비 칸(비우면 기본)·[맞춤]·줄 수
 * - ▲▼는 마우스를 올리거나 포커스가 있을 때만 (휴대폰은 늘)
 * - 칸이 15개 넘으면 찾기 칸 (찾는 중에는 끌기 없음)
 * - 📌 여기까지 고정, 묶음 머리글 줄 보이기·숨기기
 * - 바꾸면 뒤의 표가 바로 따라 바뀌고(미리 보기), 취소하면 원래대로. "적용"을 눌러야 저장된다
 */
export function buildColumnPanel<R = AnyRow>(target: ChooserTarget<R>): ColumnPanel {
  const _texts = target.texts
  const _free = target.groupMove === 'free'
  let _items = toItems(target.current)
  let _isDefault = false
  let _isDirty = false
  let _freeze = target.freeze?.count
  const _offset = target.freeze?.offset ?? 0
  let _headerRows = target.headerRows?.value
  let _query = ''
  const _collapsed = new Set<string>()
  const _hasGroups = _items.some((x) => groupPath(x.group).length > 0)

  const _list = buildElement('ul', { className: 'cg-chooser-list' })
  const _search = _items.length > 15 ? buildElement('input', { type: 'search', className: 'cg-chooser-search', placeholder: _texts.chooserSearch, 'aria-label': _texts.chooserSearch }) : null
  _search?.addEventListener('input', () => {
    _query = _search.value.trim().toLowerCase()
    _draw()
  })
  const _headerChoice = buildElement('div', { className: 'cg-chooser-options' })

  const _settings = (): ColumnSetting[] | null => (_isDefault ? null : _items.map((it) => ({ key: it.key, visible: it.visible || it.locked, ...(it.width ? { width: it.width } : {}), ...(it.lines !== undefined ? { lines: it.lines } : {}) })))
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

  /** 너비·줄 수만 바꿈: 목록을 다시 그리지 않는다 (Tab으로 다음 칸에 갈 때 갈 곳이 사라지지 않게) */
  const _patchItem = (key: string, patch: Partial<Item>) => {
    _items = _items.map((x) => (x.key === key ? { ...x, ...patch } : x))
    _isDefault = false
    _isDirty = true
    target.preview?.(_settings(), _extra())
  }

  /** 너비 칸·[맞춤]·줄 수 */
  const _sizeTools = (item: Item): HTMLElement[] => {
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
      const _isShown = item.visible || item.locked
      _tools.push(_input, buildElement('button', {
        type: 'button', className: 'cg-chooser-fit', text: _texts.chooserFit, title: _texts.chooserFitHint, 'aria-label': `${item.title} ${_texts.chooserFitHint}`, 'data-key': `fit:${item.key}`, disabled: !_isShown,
        onclick: () => {
          const _width = target.fit!(item.key)
          if (_width) _setWidth(_width)
        },
      }))
    }
    if (item.hasLines) {
      const _isClip = target.clip?.() ?? false
      const _count = (n: number) => _texts.linesCount.replace('{n}', String(n))
      const _select = buildElement('select', { className: 'cg-chooser-lines', 'aria-label': `${item.title} ${_texts.chooserLines}`, title: _texts.chooserLines, 'data-key': `lines:${item.key}` }, [
        buildElement('option', { value: '', text: _texts.valueDefault.replace('{v}', _isClip ? _count(1) : _texts.linesAll) }),
        ...[1, 2, 3].map((n) => buildElement('option', { value: String(n), text: _count(n) })),
        buildElement('option', { value: '0', text: _texts.linesAll }),
      ])
      _select.value = item.lines === undefined ? '' : String(item.lines)
      _select.addEventListener('change', () => _patchItem(item.key, { lines: _select.value === '' ? undefined : Number(_select.value) }))
      _tools.push(_select)
    }
    return _tools.length ? [buildElement('span', { className: 'cg-chooser-size' }, _tools)] : []
  }

  /** 보이는 칸 중 몇 번째인지 (고정 계산용, 숨긴 칸은 -1) */
  const _visibleIndex = (index: number) => (_items[index].visible || _items[index].locked ? _items.slice(0, index).filter((x) => x.visible || x.locked).length : -1)
  const _frozenCount = () => Math.max(0, (_freeze ?? 0) - _offset)

  const _drawOptions = () => {
    const _max = target.headerRows?.max ?? 1
    if (_headerRows === undefined || !_hasGroups || _max < 2) {
      _headerChoice.hidden = true
      return
    }
    _headerChoice.hidden = false
    _headerChoice.replaceChildren(
      buildElement('span', { className: 'cg-set-label', text: _texts.chooserGroupHeader }),
      buildElement('div', { className: 'cg-set-seg', role: 'group', 'aria-label': _texts.chooserGroupHeader },
        Array.from({ length: _max }, (_, i) => _max - i).map((n) => buildElement('button', {
          type: 'button', 'aria-pressed': String(_headerRows === n), 'data-key': `header-rows:${n}`, text: _texts.chooserHeaderRows.replace('{n}', String(n)),
          onclick: () => { _headerRows = n; _drawOptions(); _changed(`header-rows:${n}`) },
        })),
      ),
    )
  }

  /** 칸 한 줄 */
  const _itemRow = (item: Item, i: number, depth: number): HTMLElement => {
    const _id = `cg-chooser-${item.key}`
    const _check = buildElement('input', { type: 'checkbox', id: _id, checked: item.visible || item.locked, disabled: item.locked, 'data-key': `check:${item.key}` })
    _check.addEventListener('change', () => _setItems(_items.map((x, j) => (j === i ? { ...x, visible: _check.checked } : x)), `check:${item.key}`))
    const _shown = item.visible || item.locked
    const _vi = _visibleIndex(i)
    const _isFrozen = _freeze !== undefined && _vi >= 0 && _vi < _frozenCount()
    const _isLastFrozen = _isFrozen && _vi === _frozenCount() - 1
    // 위·아래 단추: 규칙에 맞게 실제로 움직일 수 있을 때만 켬
    const _canMove = (delta: number) => {
      if (_query) return false
      const _next = moveItem(_items, i, i + delta, _free)
      return _next.some((x, j) => x.key !== _items[j].key)
    }
    const _parts: HTMLElement[] = [
      buildElement('span', { className: 'cg-chooser-grip', 'aria-hidden': 'true' }, [icon('grip')]),
      buildElement('label', { for: _id }, [
        _check, ' ', item.title,
        ...(_query && item.group ? [buildElement('span', { className: 'cg-chooser-in', text: groupPath(item.group).join(' › ') })] : []),
        ...(item.isNew ? [buildElement('span', { className: 'cg-chooser-new', text: _texts.chooserNew })] : []),
        ...(item.locked ? [buildElement('span', { className: 'cg-chooser-lock', text: ` (${_texts.chooserLocked})` })] : []),
      ]),
    ]
    _parts.push(..._sizeTools(item))
    if (_freeze !== undefined && _shown) {
      _parts.push(buildElement('button', {
        type: 'button', className: 'cg-chooser-pin', 'aria-pressed': String(_isLastFrozen), 'data-key': `pin:${item.key}`,
        title: _isLastFrozen ? _texts.chooserUnpin : _texts.chooserPin, 'aria-label': `${item.title} ${_isLastFrozen ? _texts.chooserUnpin : _texts.chooserPin}`,
        onclick: () => {
          _freeze = _isLastFrozen ? 0 : _offset + _vi + 1
          _changed(`pin:${item.key}`)
        },
      }, [buildLineIcon('M6 2.5h4M7 2.5v4.2L4.8 9h6.4L9 6.7V2.5M8 9v4.5')]))
    }
    _parts.push(
      buildElement('button', { type: 'button', className: 'cg-chooser-move', 'aria-label': `${item.title} ${_texts.chooserMoveUp}`, title: _texts.chooserMoveUp, disabled: !_canMove(-1), text: '▲', 'data-key': `up:${item.key}`, onclick: () => _setItems(moveItem(_items, i, i - 1, _free), `up:${item.key}`) }),
      buildElement('button', { type: 'button', className: 'cg-chooser-move', 'aria-label': `${item.title} ${_texts.chooserMoveDown}`, title: _texts.chooserMoveDown, disabled: !_canMove(1), text: '▼', 'data-key': `down:${item.key}`, onclick: () => _setItems(moveItem(_items, i, i + 1, _free), `down:${item.key}`) }),
    )
    const _li = buildElement('li', { className: 'cg-chooser-item' + (_shown ? '' : ' cg-off') + (depth ? ' cg-in-group' : '') + (_isFrozen ? ' cg-frozen-item' : '') + (_isLastFrozen ? ' cg-frozen-last' : ''), 'data-index': String(i) }, _parts)
    if (depth > 1) _li.style.paddingLeft = `${8 + depth * 18}px`
    _li.addEventListener('pointerdown', (e) => _startDrag(e, _li, { kind: 'item', from: i }))
    return _li
  }

  /** 묶음 줄 (level 단계) */
  const _runKey = (run: GroupRun) => `${run.path.join('/')}:${run.start}`
  const _groupRow = (run: GroupRun): HTMLElement => {
    const _members = _items.slice(run.start, run.end + 1)
    const _on = _members.filter((x) => x.visible || x.locked).length
    const _key = _runKey(run)
    const _id = `cg-chooser-group-${run.level}-${run.start}`
    const _check = buildElement('input', { type: 'checkbox', id: _id, checked: _on === _members.length, 'data-key': `group-check:${_key}` })
    _check.indeterminate = _on > 0 && _on < _members.length
    _check.addEventListener('change', () => {
      const _value = _check.checked
      _setItems(_items.map((x, j) => (j >= run.start && j <= run.end && !x.locked ? { ...x, visible: _value } : x)), `group-check:${_key}`)
    })
    const _isCollapsed = _collapsed.has(_key)
    const _li = buildElement('li', { className: 'cg-chooser-group' + (_on ? '' : ' cg-off'), 'data-run': String(run.start), 'data-level': String(run.level) }, [
      buildElement('span', { className: 'cg-chooser-grip', 'aria-hidden': 'true' }, [icon('grip')]),
      buildElement('button', {
        type: 'button', className: 'cg-chooser-fold', 'aria-expanded': String(!_isCollapsed), 'aria-label': `${run.group} ${_texts.chooserGroupToggle}`, title: _texts.chooserGroupToggle, 'data-key': `fold:${_key}`, text: _isCollapsed ? '▸' : '▾',
        onclick: () => {
          if (_isCollapsed) _collapsed.delete(_key)
          else _collapsed.add(_key)
          _draw(`fold:${_key}`)
        },
      }),
      buildElement('label', { for: _id }, [_check, ' ', run.group, buildElement('span', { className: 'cg-chooser-count', text: `${_on}/${_members.length}` })]),
    ])
    if (run.level) _li.style.paddingLeft = `${8 + run.level * 18}px`
    _li.addEventListener('pointerdown', (e) => _startDrag(e, _li, { kind: 'run', run }))
    return _li
  }

  /** start..end 칸을 level 단계 묶음으로 나눠 줄로 (안쪽 묶음은 다시 나눔) */
  const _drawRange = (start: number, end: number, level: number, rows: HTMLElement[]) => {
    const _runs = groupRuns(_items, level).filter((r) => r.start >= start && r.end <= end)
    for (let i = start; i <= end; i++) {
      const _run = _runs.find((r) => r.start === i)
      if (_run) {
        rows.push(_groupRow(_run))
        if (!_collapsed.has(_runKey(_run))) _drawRange(_run.start, _run.end, level + 1, rows)
        i = _run.end
      } else {
        rows.push(_itemRow(_items[i], i, level))
      }
    }
  }

  const _draw = (focusKey?: string) => {
    const _rows: HTMLElement[] = []
    if (_query) {
      _items.forEach((item, i) => {
        if (item.title.toLowerCase().includes(_query) || groupPath(item.group).join(' ').toLowerCase().includes(_query)) _rows.push(_itemRow(item, i, 0))
      })
      if (!_rows.length) _rows.push(buildElement('li', { className: 'cg-chooser-none', text: _texts.chooserNoMatch }))
    } else if (_items.length) {
      _drawRange(0, _items.length - 1, 0, _rows)
    }
    _list.replaceChildren(..._rows)
    _list.classList.toggle('cg-chooser-searching', !!_query)
    if (focusKey) {
      // 다시 그린 뒤에도 같은 단추에 포커스 (키보드로 계속). 끝에 닿아 꺼졌으면 옆 단추로
      let _el = _list.querySelector<HTMLElement>(`[data-key="${CSS.escape(focusKey)}"]`) ?? _headerChoice.querySelector<HTMLElement>(`[data-key="${CSS.escape(focusKey)}"]`)
      if (_el instanceof HTMLButtonElement && _el.disabled) _el = _el.parentElement?.querySelector<HTMLButtonElement>('button.cg-chooser-move:not(:disabled)') ?? _el
      _el?.focus()
    }
  }

  /**
   * 줄 끌기: 마우스는 줄 어디서든(체크·단추 빼고, 5px 넘게 움직이면 시작), 손가락·펜은 ⋮⋮ 손잡이로(목록 스크롤과 안 겹치게).
   * 놓을 자리는 포인터 밑 줄의 위쪽 반 = 그 앞, 아래쪽 반 = 그 뒤. 목록 위·아래 끝에 가까우면 목록이 스크롤된다
   */
  type Drag = { kind: 'item'; from: number } | { kind: 'run'; run: GroupRun }
  const _startDrag = (event: PointerEvent, li: HTMLElement, drag: Drag) => {
    if (event.button !== 0 || _query) return
    const _onGrip = !!(event.target as HTMLElement).closest('.cg-chooser-grip')
    if (event.pointerType !== 'mouse' && !_onGrip) return
    if (!_onGrip && (event.target as HTMLElement).closest('input, button, select')) return
    if (_onGrip) event.preventDefault()
    const _startY = event.clientY
    let _active = false
    let _insert = -1
    const _clearMarks = () => _list.querySelectorAll('.cg-drop-before, .cg-drop-after').forEach((x) => x.classList.remove('cg-drop-before', 'cg-drop-after'))
    const _onMove = (moveEvent: PointerEvent) => {
      if (!_active) {
        if (Math.abs(moveEvent.clientY - _startY) < 5) return
        _active = true
        try {
          li.setPointerCapture(moveEvent.pointerId)
        } catch {
          // 포인터를 못 잡아도 window에서 받으므로 계속
        }
        li.classList.add('cg-dragging')
        document.getSelection()?.removeAllRanges()
      }
      moveEvent.preventDefault()
      const _under = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY)?.closest<HTMLElement>('.cg-chooser-item, .cg-chooser-group')
      _clearMarks()
      if (_under && _list.contains(_under)) {
        const _rect = _under.getBoundingClientRect()
        const _after = moveEvent.clientY > _rect.top + _rect.height / 2
        if (_under.dataset.run !== undefined) {
          const _start = Number(_under.dataset.run)
          const _run = groupRuns(_items, Number(_under.dataset.level ?? 0)).find((r) => r.start === _start)!
          // 묶음 줄 아래쪽: 펼쳐 있으면 묶음 첫 칸 앞, 접혀 있으면 묶음 뒤
          _insert = !_after ? _start : _collapsed.has(_runKey(_run)) ? _run.end + 1 : _start
        } else {
          const _index = Number(_under.dataset.index)
          _insert = _after ? _index + 1 : _index
        }
        _under.classList.add(_after ? 'cg-drop-after' : 'cg-drop-before')
      }
      const _rect = _list.getBoundingClientRect()
      if (moveEvent.clientY < _rect.top + 24) _list.scrollTop -= 8
      else if (moveEvent.clientY > _rect.bottom - 24) _list.scrollTop += 8
    }
    const _onUp = (upEvent: PointerEvent) => {
      window.removeEventListener('pointermove', _onMove, true)
      window.removeEventListener('pointerup', _onUp, true)
      window.removeEventListener('pointercancel', _onUp, true)
      li.classList.remove('cg-dragging')
      _clearMarks()
      if (!_active || upEvent.type !== 'pointerup' || _insert < 0) return
      // 끌기 뒤 따라오는 click(체크 바뀜)을 한 번 막음
      const _block = (e: Event) => { e.stopPropagation(); e.preventDefault() }
      window.addEventListener('click', _block, true)
      setTimeout(() => window.removeEventListener('click', _block, true), 0)
      if (drag.kind === 'item') {
        const _to = _insert > drag.from ? _insert - 1 : _insert
        const _next = moveItem(_items, drag.from, _to, _free)
        if (_next.some((x, j) => x.key !== _items[j].key)) _setItems(_next)
      } else {
        const { start, end } = drag.run
        const _size = end - start + 1
        const _to = _insert > end ? _insert - _size : _insert > start ? start : _insert
        const _next = moveRun(_items, start, end, _to, _free, drag.run.level)
        if (_next.some((x, j) => x.key !== _items[j].key)) _setItems(_next)
      }
    }
    window.addEventListener('pointermove', _onMove, true)
    window.addEventListener('pointerup', _onUp, true)
    window.addEventListener('pointercancel', _onUp, true)
  }

  _drawOptions()
  _draw()
  return {
    element: buildElement('div', { className: 'cg-chooser-panel' }, [
      buildElement('p', { className: 'cg-chooser-help', text: _texts.chooserHelp }),
      _headerChoice,
      ...(target.fit ? [buildElement('div', { className: 'cg-chooser-options' }, [
        buildElement('button', { type: 'button', className: 'cg-chooser-width-reset', 'data-key': 'width-reset-all', text: _texts.chooserWidthResetAll, onclick: () => _setItems(_items.map((x) => ({ ...x, width: undefined }))) }),
      ])] : []),
      ...(_search ? [_search] : []),
      _list,
    ]),
    isDirty: () => _isDirty,
    apply: () => {
      target.apply(_settings(), _extra())
      _isDirty = false
    },
    reset: () => {
      _items = toItems(resolveColumns(target.definitions, null))
      _isDefault = true
      if (_freeze !== undefined) _freeze = target.freeze?.default ?? 0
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

/** 선 아이콘 (16칸 그림) */
function buildLineIcon(path: string): SVGSVGElement {
  const _svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  _svg.setAttribute('viewBox', '0 0 16 16')
  _svg.setAttribute('width', '14')
  _svg.setAttribute('height', '14')
  _svg.setAttribute('aria-hidden', 'true')
  const _path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  _path.setAttribute('d', path)
  _path.setAttribute('fill', 'none')
  _path.setAttribute('stroke', 'currentColor')
  _path.setAttribute('stroke-width', '1.4')
  _path.setAttribute('stroke-linecap', 'round')
  _path.setAttribute('stroke-linejoin', 'round')
  _svg.appendChild(_path)
  return _svg
}

export { buildElement }
