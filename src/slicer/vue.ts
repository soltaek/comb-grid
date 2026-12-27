/**
 * CombGrid 슬라이서의 Vue 3 부품 `comb-grid/slicer/vue`. (시험 단계: 옵션이 바뀔 수 있음)
 *
 *   const { set, rows } = useSlicerSet(sales, { fields: [{ key: 'region', title: '지역' }] })   // sales는 ref, 함수, 배열
 *   <Slicer :set="set" field="region" :columns="2" />
 *   <CombGrid :rows="rows" :columns="columns" row-key="id" />
 */
import { defineComponent, h, markRaw, onMounted, onScopeDispose, onUnmounted, ref, shallowRef, toRaw, toValue, watch, type MaybeRefOrGetter, type PropType, type ShallowRef } from 'vue'
import type { AnyRow } from '../core/types.js'
import { Slicer as Core, type SlicerOptions } from './Slicer.js'
import type { SlicerCore, SlicerSetOptions } from './SlicerCore.js'
import { SlicerSet } from './SlicerSet.js'

/** 거른 행. 고른 값이 바뀌면 새 배열로 바뀐다 */
export function useSlicerRows<R = AnyRow>(set: SlicerCore<R>): Readonly<ShallowRef<R[]>> {
  const _set = toRaw(set)
  const _rows = shallowRef<R[]>(_set.rows)
  onScopeDispose(_set.subscribe(() => { _rows.value = _set.rows }))
  return _rows
}

/**
 * SlicerSet을 한 번 만들고 거른 행을 함께 돌려준다.
 * rows가 다른 배열로 바뀌면 고른 값은 두고 원본만 바꾼다 (같은 배열에 push한 것은 모른다).
 */
export function useSlicerSet<R = AnyRow>(rows: MaybeRefOrGetter<readonly R[]>, options: SlicerSetOptions<R>): { set: SlicerSet<R>; rows: Readonly<ShallowRef<R[]>> } {
  // 프록시를 벗긴 배열로 계산한다: 행이 많을 때 프록시로 읽으면 느리다
  const _read = () => toRaw(toValue(rows)) as readonly R[]
  const _set = markRaw(new SlicerSet<R>(_read(), options)) as SlicerSet<R>
  watch(_read, (next) => _set.setRows(next), { flush: 'sync' })
  return { set: _set, rows: useSlicerRows(_set) }
}

/** 값을 안 주면 undefined로 둔다: Vue는 Boolean 속성을 안 주면 false로 바꾼다 */
const FLAG = { type: Boolean, default: undefined }

/** 슬라이서 상자 하나. 고른 값은 set이 들고 있어서, 옵션이 바뀌어 상자를 새로 만들어도 남는다 */
export const Slicer = defineComponent({
  name: 'CombGridSlicer',
  props: {
    set: { type: Object as PropType<SlicerCore<any>>, required: true },
    field: { type: String, required: true },
    title: { type: String, default: undefined },
    columns: { type: Number, default: undefined },
    maxHeight: { type: Number, default: undefined },
    search: FLAG,
    showCount: FLAG,
    hideEmpty: FLAG,
    multiple: FLAG,
  },
  setup(props) {
    const _host = ref<HTMLDivElement | null>(null)
    let _box: Core<any> | null = null
    const _create = () => {
      _box?.destroy()
      _box = new Core<any>(_host.value!, { ...props, set: toRaw(props.set) } as SlicerOptions<any>)
    }
    onMounted(_create)
    watch(() => Object.values(props), () => { if (_box) _create() }, { flush: 'post' })
    onUnmounted(() => {
      _box?.destroy()
      _box = null
    })
    return () => h('div', { ref: _host })
  },
})

export { SlicerSet } from './SlicerSet.js'
export type { SlicerOptions } from './Slicer.js'
export type { SlicerChange, SlicerField, SlicerItem, SlicerSetOptions, SlicerState } from './SlicerCore.js'
