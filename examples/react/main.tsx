// React 예제: 품목 입력 표 (데이터그리드) + 목록 표 (게시판 목록). 빌드: npm run example:react → examples/react/bundle.js
import { StrictMode, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { CombGrid as Core, PasteResult } from '../../src/index'
import { CombGrid, type CombGridColumn } from '../../src/react/index'

interface Item { id: string; name: string; spec: string; qty: number | null; price: number | null; due: string | null; urgent: boolean }

let seq = 0
const blank = (): Item => ({ id: `new-${++seq}`, name: '', spec: '', qty: null, price: null, due: null, urgent: false })

function ItemEditor() {
  const grid = useRef<Core<Item> | null>(null)
  const [rows, setRows] = useState<Item[]>([
    { id: 'a', name: '볼펜', spec: '0.5mm 검정', qty: 10, price: 800, due: '2026-12-20', urgent: false },
    { id: 'b', name: 'A4 용지', spec: '80g 500매', qty: 5, price: 5200, due: null, urgent: true },
    blank(),
  ])
  const [msg, setMsg] = useState('')
  const columns = useMemo<CombGridColumn<Item>[]>(() => [
    { key: 'name', title: '품명', editable: true, required: true, maxLength: 50, width: 160, card: 'title' },
    { key: 'spec', title: '규격', editable: true, width: 140 },
    { key: 'qty', title: '수량', editable: true, editor: 'number', width: 70, cardInline: true, validate: (v) => (typeof v === 'number' && v <= 0 ? '1 이상' : null) },
    { key: 'price', title: '단가', editable: true, editor: 'money', width: 90, pasteAliases: ['단가(원)'] },
    { key: 'amount', title: '금액', width: 100, align: 'right', value: (r) => (r.qty ?? 0) * (r.price ?? 0), render: ({ row }) => ((row.qty ?? 0) * (row.price ?? 0)).toLocaleString('ko-KR') },
    { key: 'due', title: '납기', editable: true, editor: 'date', width: 120 },
    { key: 'urgent', title: '긴급', editable: true, editor: 'checkbox', width: 50 },
    // JSX 칸: React 부품을 그대로 (포털)
    { key: '_act', title: '', width: 60, card: 'hidden', cell: (_r, key) => <button onClick={() => grid.current?.removeRows([key])}>빼기</button> },
  ], [])
  const total = rows.reduce((s, r) => s + (r.qty ?? 0) * (r.price ?? 0), 0)
  const save = () => {
    const errs = grid.current?.validate() ?? []
    setMsg(errs.length ? `확인할 칸 ${errs.length}개: ${errs[0].message}` : `저장할 행 ${rows.filter((r) => r.name).length}개 (예제라 보내지 않음)`)
  }
  return (
    <section>
      <h2>품목 입력 (데이터그리드)</h2>
      <p className="muted">엑셀에서 복사해 칸을 누르고 Ctrl+V. 폭을 좁히면 카드(수량은 카드에서 바로 고침).</p>
      <CombGrid<Item>
        columns={columns}
        rows={rows}
        rowKey="id"
        createRow={blank}
        onRowsChange={(next) => setRows(next)}
        onPaste={(r: PasteResult) => setMsg(`${r.rows}줄 붙임${r.errors ? `, 확인할 칸 ${r.errors}개` : ''}`)}
        trackChanges
        cardView={560}
        maxHeight={360}
        sortMode="none"
        settings={false}
        gridRef={(g) => { grid.current = g }}
      />
      <div className="bar">
        <button onClick={() => grid.current?.addRow()}>빈 줄 추가</button>
        <button onClick={save}>저장</button>
        <b>합계 {total.toLocaleString('ko-KR')}원</b>
        <span className="muted">{msg}</span>
      </div>
    </section>
  )
}

interface Post { no: number; title: string; writer: string; date: string; views: number }

function PostList() {
  const [picked, setPicked] = useState<string[]>([])
  const posts = useMemo<Post[]>(() => Array.from({ length: 12 }, (_, i) => ({ no: i + 1, title: `공지 ${i + 1}`, writer: i % 2 ? '홍길동' : '김시험', date: `2026-12-${String(i + 1).padStart(2, '0')}`, views: (i * 7) % 30 })), [])
  const columns = useMemo<CombGridColumn<Post>[]>(() => [
    { key: 'sel', title: '선택', type: 'check' },
    { key: 'no', title: '번호', width: 60, align: 'right', sortable: true, card: 'lead' },
    { key: 'title', title: '제목', sortable: true, hideable: false, card: 'title', cell: (r) => <a href={`#post-${r.no}`}>{r.title}</a> },
    { key: 'writer', title: '쓴 사람', width: 90, sortable: true },
    { key: 'date', title: '등록일', width: 110, sortable: true },
    { key: 'views', title: '조회', width: 60, align: 'right', sortable: true, label: '조회' },
  ], [])
  return (
    <section>
      <h2>목록 (게시판 목록)</h2>
      {picked.length > 0 && <div className="bar">고른 글 {picked.length}건</div>}
      <CombGrid<Post> columns={columns} rows={posts} rowKey="no" sortMode="page" striped cardView={560} settingsId="example.react.posts" onSelectionChange={(keys) => setPicked(keys)} />
    </section>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <main>
      <h1>CombGrid React 예제</h1>
      <ItemEditor />
      <PostList />
    </main>
  </StrictMode>,
)
