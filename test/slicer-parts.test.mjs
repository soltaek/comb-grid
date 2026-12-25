// 슬라이서의 React·Vue 부품 시험 (jsdom). 실행: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const name of Object.getOwnPropertyNames(dom.window)) if (!(name in globalThis)) Object.defineProperty(globalThis, name, { value: dom.window[name], configurable: true, writable: true })
for (const name of ['window', 'document', 'localStorage', 'sessionStorage', 'Event', 'MouseEvent', 'AbortController', 'AbortSignal']) Object.defineProperty(globalThis, name, { value: dom.window[name], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = await import('react')
const { createRoot } = await import('react-dom/client')
const { renderToString } = await import('react-dom/server')
const Vue = await import('vue')
const ReactParts = await import('../dist/slicer/react.js')
const VueParts = await import('../dist/slicer/vue.js')

const ROWS = [
  { id: 1, region: '서울' }, { id: 2, region: '서울' }, { id: 3, region: '부산' }, { id: 4, region: '대구' },
]
const FIELDS = [{ key: 'region', title: '지역' }]
const host = () => document.body.appendChild(document.createElement('div'))
const ids = (box) => box.querySelector('output').textContent
const option = (box, text) => [...box.querySelectorAll('[role=option]')].find((el) => el.textContent.includes(text))
const chosen = (box) => [...box.querySelectorAll('[aria-selected=true]')].length

/** 같은 시험을 두 부품에 돌린다. mount는 { box, run, update, unmount, set }을 돌려준다 */
const { act, createElement: e, StrictMode, Fragment } = React
const kinds = {
  async React() {
    const box = host()
    const root = createRoot(box)
    let set
    function App({ rows, ...options }) {
      const made = ReactParts.useSlicerSet(rows, { fields: FIELDS })
      set = made.set
      return e(Fragment, null, e(ReactParts.Slicer, { set: made.set, field: 'region', className: 'mine', ...options }), e('output', null, made.rows.map((r) => r.id).join()))
    }
    const run = (fn) => act(async () => { fn() })
    const update = (props) => run(() => root.render(e(StrictMode, null, e(App, props))))
    await update({ rows: ROWS })
    return { box, run, update, unmount: () => run(() => root.unmount()), set: () => set }
  },
  async Vue() {
    const box = host()
    const props = Vue.ref({ rows: ROWS })
    let set
    const app = Vue.createApp({
      setup() {
        const made = VueParts.useSlicerSet(() => props.value.rows, { fields: FIELDS })
        set = made.set
        return () => {
          const { rows: _rows, ...options } = props.value
          return [Vue.h(VueParts.Slicer, { set: made.set, field: 'region', class: 'mine', ...options }), Vue.h('output', made.rows.value.map((r) => r.id).join())]
        }
      },
    })
    app.mount(box)
    const run = async (fn) => { fn(); await Vue.nextTick(); await Vue.nextTick() }
    return { box, run, update: (next) => run(() => { props.value = next }), unmount: () => run(() => app.unmount()), set: () => set }
  },
}

for (const [name, mount] of Object.entries(kinds)) {
  test(`${name}: 누르면 거른 행으로 다시 그리고, 다시 누르면 전체`, async () => {
    const { box, run, unmount } = await mount()
    assert.equal(box.querySelectorAll('.mine > .cg-slicer').length, 1)
    assert.equal(ids(box), '1,2,3,4')
    await run(() => option(box, '서울').click())
    assert.equal(ids(box), '1,2')
    await run(() => option(box, '서울').click())
    assert.equal(ids(box), '1,2,3,4')
    await unmount()
  })

  test(`${name}: 원본을 바꿔도 고른 값은 남고 상자는 그대로다`, async () => {
    const { box, run, update, unmount } = await mount()
    await run(() => option(box, '서울').click())
    const node = box.querySelector('.cg-slicer')
    await update({ rows: [...ROWS, { id: 5, region: '서울' }] })
    assert.equal(ids(box), '1,2,5')
    assert.equal(box.querySelector('.cg-slicer'), node)
    await unmount()
  })

  test(`${name}: 옵션을 바꾸면 반영하고, 안 준 옵션은 기본값이다`, async () => {
    const { box, run, update, unmount } = await mount()
    // 건수 보이기의 기본은 켜짐: 안 준 것이 false로 넘어가면 사라진다
    assert.match(option(box, '서울').textContent, /2/)
    await run(() => option(box, '서울').click())
    await update({ rows: ROWS, showCount: false, title: '곳', columns: 3 })
    assert.equal(box.querySelectorAll('.cg-slicer').length, 1)
    assert.doesNotMatch(option(box, '서울').textContent, /2/)
    assert.equal(box.querySelector('.cg-slicer-title').textContent, '곳')
    assert.equal(box.querySelector('.cg-slicer-list').style.getPropertyValue('--cg-slicer-columns'), '3')
    assert.equal(chosen(box), 1)
    await unmount()
  })

  test(`${name}: 떼어 내면 상자가 지워지고 구독이 남지 않는다`, async () => {
    const { box, run, unmount, set } = await mount()
    assert.ok(set().listeners.size > 0)
    await unmount()
    assert.equal(box.querySelector('.cg-slicer'), null)
    assert.equal(set().listeners.size, 0)
    await run(() => set().select('region', ['부산']))
  })
}

test('React: 서버에서 그려도 오류가 없고 거른 행이 나온다', () => {
  const App = () => {
    const { set, rows } = ReactParts.useSlicerSet(ROWS, { fields: FIELDS })
    return e('div', null, e(ReactParts.Slicer, { set, field: 'region' }), rows.length)
  }
  assert.match(renderToString(e(App)), /4/)
})
