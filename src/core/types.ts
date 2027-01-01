import type { BarOptions, SparkOptions } from './cellCharts.js'
import type { ExportLayout } from './export.js'
import type { FilterKind, GridFilters } from './filter.js'
import type { Appearance, GridTheme, TableAppearance } from './appearance.js'
import type { ImageOptions } from './images.js'
import type { CombGrid } from '../CombGrid.js'

/**
 * 플러그인: 본체 밖 기능을 표에 붙이는 연결점 (예: 스프레드시트 `comb-grid/sheet`).
 * 본체는 플러그인 코드를 모른다 — 쓰는 화면만 그 진입점을 불러온다(안 쓰면 번들에 안 들어감).
 * install은 표를 만든 뒤 한 번 부르고, 돌려준 함수는 destroy 때 부른다(거꾸로 순서).
 */
export interface CombGridPlugin<R = AnyRow> {
  /** 이름 (같은 이름은 한 번만 붙음, hasPlugin으로 확인) */
  name: string
  install(grid: CombGrid<R>, host: HTMLElement): void | (() => void)
  /** 이미 붙은 플러그인에 같은 이름의 새 것을 넘겼을 때 붙은 쪽에 부른다 (React가 다시 그리며 새 옵션을 줄 때). next = 새 것 */
  update?(next: CombGridPlugin<R>, grid: CombGrid<R>): void
}
/**
 * CombGrid 공개 타입.
 * 셀 좌표는 언제나 (행 키, 컬럼 키) 두 개다. 편집·범위 선택 단계도 이 좌표를 쓴다.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyRow = any

export type SortDirection = 'ASC' | 'DESC'

/** 정렬 하나. key는 컬럼의 sortKey(없으면 컬럼 key). 서버 정렬이면 이 값이 그대로 서버 파라미터가 된다 */
export interface SortItem {
  key: string
  direction: SortDirection
}

/**
 * 정렬 방식
 * - server: 헤더를 누르면 sortChange만 낸다. 데이터를 다시 받는 것은 호스트
 * - page: 지금 가진 행(한 페이지)만 브라우저에서 정렬. 머리글에 "이 페이지 안에서만" 표시
 * - client: 받은 행 전부를 브라우저에서 정렬 (호스트가 전체를 넘기고 페이지도 브라우저에서 나눌 때)
 * - none: 정렬 안 함
 */
export type SortMode = 'server' | 'page' | 'client' | 'none'

/** 표 위 도구 줄 단추: settings = 보기 설정 창(칸·보기·쪽 탭), columns = 같은 창의 칸 탭, filter = 거르기 줄 보이기·숨기기(걸린 수 표시), oneLine = 한 줄로 보기 켜고 끄기, expand = 트리 모두 펼치기·접기(접을 줄이 없으면 숨음), goRow = 행 번호로 이동(행 번호를 켠 표에서만 보임), excel = 엑셀(xlsx) 저장, csv = CSV 저장 */
export type ToolbarItem = 'settings' | 'columns' | 'filter' | 'oneLine' | 'expand' | 'goRow' | 'excel' | 'csv'

/**
 * 엑셀·CSV 저장 (도구 줄 excel·csv 단추, exportExcel()·exportCsv()).
 * 보이는 그대로: 사용자가 고른 칸·순서·폭·정렬·묶음 머리글·같은 값 병합·틀 고정·합계 행. 선택(체크·라디오)·단추 칸은 빠진다
 */
export interface ExcelOptions<R = AnyRow> {
  /** 파일 이름 (확장자 없음, 기본 "목록_YYYYMMDD") */
  fileName?: string | (() => string)
  /** 시트 이름 (기본 파일 이름) */
  sheetName?: string
  /**
   * 저장할 행. 없으면 그리드가 가진 행(쪽 넘김 local이면 전체, 정렬 반영).
   * 서버 쪽 넘김 화면에서 "전체"를 저장하려면 여기서 조건 그대로 전체를 불러 돌려준다 (수만 행까지 권장)
   */
  rows?: () => R[] | Promise<R[]>
  /**
   * 서버에서 만들 때 (정해진 양식·내려받기 기록·권한·마스킹·수십만 행): 그리드는 파일을 만들지 않고 지금 보는 모양을 넘긴다.
   * layout(JSON 그대로 보낼 수 있음)을 검색 조건과 함께 서버로 보내면 서버가 그 모양대로 만든다
   */
  onExport?: (layout: ExportLayout, format: 'xlsx' | 'csv') => void | Promise<void>
}

/** 합계 행 계산 방법 */
export type SummaryKind = 'sum' | 'avg' | 'count' | 'min' | 'max'

/** 호스트가 직접 주는 합계 행 (서버가 계산한 전체 합계 등) */
export interface SummaryRow {
  /** 첫 칸에 보일 이름 (예: '전체 합계') */
  label: string
  /** 칸 키 → 값. 숫자는 칸 형식대로 쉼표 */
  values: Record<string, unknown>
}

export type Align = 'left' | 'center' | 'right'

/** 세로 정렬 (여러 줄 칸·병합 칸·긴 머리글에서 차이가 난다) */
export type VerticalAlign = 'top' | 'middle' | 'bottom'

/**
 * 컬럼 종류
 * - data(기본): 값을 보여 주는 칸
 * - check: 행 선택 체크박스 (여러 개 선택, 머리글에 전체 선택)
 * - radio: 행 선택 라디오 버튼 (하나만 선택)
 * - button: 행마다 단추 (buttons). 누르면 동작 이름으로 actions·buttonClick. 기본 제공 동작: remove(행 지우기)
 * - image: 작은 그림 (image 옵션). 누르면 크게 보고, editable이면 고르자마자 올린다
 * - spark: 숫자 배열을 작은 선이나 기둥으로 (spark 옵션). 복사·엑셀에는 숫자 글자로
 * - 그 밖의 이름: defineColumnType·columnTypes로 등록한 타입 (컬럼 기본값 묶음. 예: 'link', 'money')
 * 선택 컬럼은 사용자 컬럼 설정에서 빠지고 항상 맨 앞에 보인다.
 */
export type ColumnType = 'data' | 'check' | 'radio' | 'button' | 'image' | 'spark' | (string & {})

/**
 * 등록 타입 = 컬럼 기본값 묶음. 컬럼에 직접 적은 값이 이긴다(cellClassName은 이어 붙임).
 * type을 적으면 그 타입을 바탕으로 한다 (예: { type: 'button', buttons: [...] } = 늘 같은 단추 줄). 안 적으면 data
 */
export type ColumnTypeDefinition<R = AnyRow> = Omit<Partial<CombGridColumn<R>>, 'key' | 'title'>

/** button 컬럼의 단추 하나 */
export interface ColumnButton<R = AnyRow> {
  /** 동작 이름: actions[name] → 없으면 기본 제공(remove). buttonClick 이벤트에도 실림 */
  name: string
  /** 단추 글자 (행마다 다르면 함수. 예: 빼기 / 되살리기) */
  text: string | ((row: R) => string)
  /** 모양: default · primary(강조) · danger(위험, 빨강) */
  tone?: 'default' | 'primary' | 'danger'
  /** 마우스를 올리면 보일 설명 */
  title?: string
  /** 누르기 전에 그리드 대화창으로 물을 문구 (빈 값이면 안 물음) */
  confirm?: string | ((row: R) => string | null | undefined)
  /** 이 행에 보일지 */
  visible?: (row: R) => boolean
  /** 이 행에서 못 누르게 (흐리게) */
  disabled?: (row: R) => boolean
  /** 사용자가 보기 설정에서 "묻기"를 꺼도 늘 물음 (되돌릴 수 없는 동작) */
  confirmAlways?: boolean
}

/** 선택 방식 (컬럼 정의에서 정해짐): multi = 체크, single = 라디오, none = 선택 컬럼 없음 */
export type SelectionMode = 'multi' | 'single' | 'none'

/** 셀 하나를 그릴 때 받는 정보 */
export interface CellContext<R = AnyRow> {
  row: R
  rowKey: string
  /** 화면 순서 (0부터, 정렬 뒤) */
  rowIndex: number
  column: CombGridColumn<R>
  /** 이 칸의 요소 (표면 td, 카드 보기면 span). render가 직접 채워도 된다 */
  cell: HTMLElement
  /** 내용을 직접 넣을 자리. 보통 cell과 같고, 보일 줄 수를 제한한 컬럼이면 칸 안의 상자 */
  content?: HTMLElement
  /** 이 행의 이름 (제목 칸 글자). 화면 읽기용 단추 이름 등에 ("삭제: 볼펜") */
  rowLabel?: () => string
  /** 이 그리드의 언어 코드 ('ko', 'en' …). 언어가 바뀌면 다시 그린다 */
  locale?: string
}

/**
 * 컬럼 정의 = ② "이 화면이 고를 수 있게 내놓은 컬럼".
 * 관리자가 정한 목록을 서버에서 받아 넘겨도 되고, 코드에 적어도 된다.
 */
export interface CombGridColumn<R = AnyRow> {
  /** 컬럼 키. 설정 저장·셀 좌표의 기준이라 바뀌면 안 된다 */
  key: string
  /** 머리글 (체크 컬럼은 전체 선택 체크박스로 바뀌고, 이 글자는 화면 읽기용 이름이 된다) */
  title: string
  /** 컬럼 종류 (기본 data). check·radio는 행 선택 */
  type?: ColumnType
  /** 설정이 없을 때 보일지 (기본 true) */
  visible?: boolean
  /** false면 사용자가 숨길 수 없다 (예: 제목). 기본 true */
  hideable?: boolean
  /** 오른쪽 고정: 자리는 그대로 두고, 가로로 스크롤해서 화면 밖으로 나가려는 쪽 끝에 붙인다 (예: 합계). 사용자가 머리글에서 풀 수 있다. 좁은 화면에서는 붙이지 않는다 */
  pinRight?: boolean
  /** 기본 너비 (px 숫자 또는 CSS 값) */
  width?: number | string
  /** 너비를 끌어 바꿀 수 있는지 (기본 true, 그리드 resizable 옵션이 켜져 있을 때) */
  resizable?: boolean
  /** 머리글을 끌어 자리를 옮길 수 있는지 (기본 true, 그리드 columnMove 옵션이 켜져 있을 때). 선택 컬럼(체크·라디오)은 옮기지 않는다 */
  movable?: boolean
  /** 끌어 줄일 수 있는 최소 너비 px (기본 40) */
  minWidth?: number
  /**
   * 내용에 맞춤(머리글 경계 두 번 누름)의 이 칸 최대 너비 px. 없으면 그리드 maxFitWidth(기본 600).
   * 긴 글(제목·비고)은 줄이고, 짧은 코드 칸은 넓게 안 벌어지게 칸마다 정한다. 끌어서 넓히는 건 막지 않는다
   */
  maxFitWidth?: number
  /** 글자를 자르지 않기 (계약번호·금액 등). 사용자가 긴 글자를 …로 자르거나 줄 수를 줄여도 이 컬럼은 다 보인다 */
  noClip?: boolean
  /**
   * 사용자가 컬럼 설정을 저장한 뒤에 새로 생긴 칸을 바로 보이게 (기본 false = 숨김으로 붙고 "컬럼" 단추에 점·고르기 창에 "새" 표시).
   * 꼭 봐야 하는 새 칸(새 업무 항목 등)에만 켠다. visible: false인 칸은 켜도 숨김
   */
  newVisible?: boolean
  /**
   * 합계 행에 보일 값: 'sum' 합 | 'avg' 평균 | 'count' 개수(빈 칸 뺌) | 'min' | 'max' | (rows) => 값.
   * 숫자는 원래 값 row[key]로 계산(value로 꾸민 칸도 맞게). 한 칸이라도 있으면 표 아래에 합계 행이 붙는다
   */
  summary?: SummaryKind | ((rows: R[]) => unknown)
  /** 글자로 적힌 숫자('1,000')도 합계와 평균에 넣을지 (기본 true). 합계 줄과 범위 상태 줄에 쓴다 */
  summaryText?: boolean
  /** 합계 값 → 글자 (기본: 숫자는 천 단위 쉼표, 평균은 소수 둘째 자리·금액은 정수) */
  summaryFormat?: (value: unknown) => string
  /** 칸 글자를 굵게, 기울여서, 이 색(#rrggbb)으로. 취소선과 음수 빨간색이 글자색을 이긴다 */
  bold?: boolean
  italic?: boolean
  color?: string
  /** 칸 가로 정렬. 없으면 그리드 align → 숫자·금액은 오른쪽 */
  align?: Align
  /** 머리글 가로 정렬. 없으면 그리드 headerAlign → 가운데. 'cell' = 칸 정렬(align)을 따른다 */
  headerAlign?: Align | 'cell'
  /** 칸 세로 정렬 (기본 middle). 없으면 그리드 valign */
  valign?: VerticalAlign
  /** 머리글 세로 정렬 (기본 middle). 없으면 그리드 headerValign */
  headerValign?: VerticalAlign
  /**
   * 머리글 묶음 이름: 이어진 컬럼이 같은 group이면 그 위에 한 칸(colspan)으로 묶음 머리글을 그린다.
   * 두 단계 묶음은 배열 ['A', 'B'](바깥 → 안쪽) — 머리글 3단. 3단계 이상은 앞의 2개만 쓴다(경고).
   * 묶음이 없는 컬럼 머리글은 아래까지 차지한다(rowspan). 칸은 자기 묶음 안에서만 옮겨진다(groupMove)
   */
  group?: string | string[]
  /**
   * 같은 값 세로 병합(rowspan): 위아래로 이어진 행의 값이 같으면 한 칸으로 보인다 (빈 값은 병합 안 함).
   * 앞(왼쪽)에 보이는 병합 컬럼이 끊기는 곳에서는 함께 끊긴다: 거래처 다음의 품목은 같은 거래처 안에서만. 컬럼을 옮기면 다시 계산한다.
   * 보기용: 고칠 수 있는 컬럼(editable)에는 적용하지 않는다. 정렬하면 다시 계산한다
   */
  mergeSame?: boolean
  /**
   * 병합 조건에 더할 컬럼 키: 이 컬럼 값도 같아야 병합 (예: 주문명은 같은 주문번호 안에서만). 숨긴 컬럼이나 뒤에 있는 컬럼, 병합하지 않는 컬럼으로 나눌 때 쓴다.
   * mergeSame 없이 이것만 적으면, 사용자가 합치기를 켰을 때 쓴다. 안 적은 컬럼을 사용자가 켜면 다른 컬럼의 mergeBy를 따른다
   */
  mergeBy?: string | string[]
  /** 사용자가 이 컬럼의 합치기를 켜고 끌 수 있는지 (기본 true). false면 설정 창에 안 나오고, 표 전체의 합치기를 꺼도 늘 mergeSame대로 */
  mergeable?: boolean
  /**
   * 트리에서 자식이 있는 행에 보일 합계 (보기용): all = 자기 값 + 모든 자손 합, children = 자손 합만(묶음 행처럼 자기 값이 없을 때).
   * 이 칸은 자식이 있는 행에서 고칠 수 없다(보이는 값이 합계라서). 엑셀·합계 줄은 원래 값으로
   */
  treeSum?: 'all' | 'children'
  /** 사용자가 이 컬럼으로 행을 묶을 수 있게 (기본 false): 머리글 ⋮ 메뉴에 "이 컬럼으로 묶기"가 생긴다 */
  groupable?: boolean
  /** th·td 모두에 더할 클래스 */
  className?: string
  /** td에만 더할 클래스 (예: 흐린 글씨, 카드 보기의 자리) */
  cellClassName?: string
  /** th에만 더할 클래스 */
  headerClassName?: string
  /**
   * 머리글 아래 거르기 칸 (기본 없음). true = 칸 형식대로(글자 = 포함, 숫자·금액 = 범위 "10~20", 날짜 = 범위 "2025-01~2025-03", 목록·참거짓 = 여러 개 고르기).
   * 'select'로 주면 글자 칸도 값 목록에서 고른다(options가 있으면 그 목록, 없으면 받은 행에서 모음. 서버 페이지는 options를 줄 것)
   */
  filter?: boolean | FilterKind
  /** 결과 내 검색에서 찾을지 (기본 true, 선택·단추·이미지 칸은 늘 빠짐) */
  searchable?: boolean
  /** 엑셀·CSV 저장에 넣을지 (기본 true, 선택·단추 칸은 늘 빠짐) */
  exportable?: boolean
  /** 엑셀·CSV에 넣을 값 (기본 value(row) 또는 row[key]. 숫자를 돌려주면 숫자 칸) */
  exportValue?: (row: R) => unknown
  /** 카드 보기에서 값 앞에 붙일 이름 (td의 data-label) */
  label?: string
  /**
   * 머리글을 눌러 정렬할 수 있는지. 기본은 정렬 방식에 따름: page·client = 모든 칸 정렬(안 되는 칸만 false),
   * server = 정렬 안 함(서버가 받는 칸만 true). 그리드 옵션 sortable로 기본값을 바꿀 수 있고, 칸 값이 이긴다
   */
  sortable?: boolean
  /** 정렬 키. 서버 정렬이면 서버가 아는 이름 (기본 key) */
  sortKey?: string
  /** 처음 누를 때 방향 (기본 ASC) */
  firstDirection?: SortDirection
  /** 칸 글자를 링크로: 누르면 갈 주소. 없으면(undefined) 그 행은 글자만 */
  link?: (row: R) => string | undefined
  /** 링크를 새 탭에서 열기 (기본 false) */
  linkNewTab?: boolean
  /** 셀 값. 글자 표시·페이지 정렬에 쓴다 (기본 row[key]) */
  value?: (row: R) => unknown
  /** 셀 그리기. 문자열·노드를 돌려주면 넣고, 아무것도 안 돌려주면 render가 cell을 직접 채운 것으로 본다 */
  render?: (context: CellContext<R>) => string | Node | null | undefined | void
  /**
   * 셀 누름 동작 이름. 그리드 actions에 등록한 함수가 불리고, 행 누름(rowClick)은 나지 않는다.
   * 예: 쓴 사람 칸을 누르면 그 사람 정보 창. 관리자 컬럼 정의(JSON)에 이름만 적어 둘 수 있다
   */
  action?: string
  /** type: 'button'의 단추들 (왼쪽부터) */
  buttons?: ColumnButton<R>[]
  /** type: 'image'의 크기·개수·올리기. 값은 주소 글자, { url, thumb, name } 또는 그 배열 */
  image?: ImageOptions<R>
  /** 숫자 뒤에 크기만큼 연한 막대를 깐다 (표에서만). true = 가장 큰 값에 맞춤, { max } = 눈금을 정함 */
  bar?: boolean | BarOptions
  /** type: 'spark'의 모양·크기. 값은 숫자 배열 (예: 열두 달 금액) */
  spark?: SparkOptions
  /** 페이지 정렬 비교 (기본: 숫자·날짜는 크기, 글자는 한글·숫자 자연 정렬, 빈 값은 뒤. value로 꾸민 칸도 row[key]가 숫자·날짜면 그 값으로) */
  compare?: (a: unknown, b: unknown) => number

  // ---- 데이터그리드 편집 (편집 모드는 따로 없다: editable인 칸은 바로 고친다)
  /** 고칠 수 있는 칸인지 (기본 false). 함수면 행마다 */
  editable?: boolean | ((row: R) => boolean)
  /** 편집 칸 형식 (기본 text) */
  editor?: EditorType
  /** select 형식의 목록 */
  options?: EditorOption[]
  /** 꼭 입력해야 하는 칸 (빈 줄은 검사하지 않음). 고칠 수 있는 칸이면 머리글에 * 표시 */
  required?: boolean
  /** number·money: 천 단위 쉼표로 보이기 (기본 true) */
  comma?: boolean
  /** number·money: 소수 자릿수 최대 (number 기본 제한 없음, money 기본 0 = 정수). 넘으면 틀린 칸 */
  decimals?: number
  /** text: 최대 글자 수. 타자는 거기서 멈추고, 넘는 글을 붙이면 틀린 칸(글자는 남김) */
  maxLength?: number
  /** 값 검사. 문제가 있으면 문구를 돌려준다 */
  validate?: (value: unknown, row: R) => string | null | undefined
  /** 편집창에 처음 보일 글자 (기본: 값을 글자로) */
  editText?: (row: R) => string
  /**
   * 글자 → 행 바꾸기를 직접 (고치기·붙여넣기 모두). 한 칸이 여러 필드로 갈 때.
   * 예: "홍길동(001703)" → { applicantName: '홍길동', claimNo: '001703' }. 검사는 그 뒤 value(row)로 한다
   */
  setValue?: (row: R, text: string) => Partial<R>
  /** 붙여넣기 머리글로 알아볼 다른 이름 (엑셀 양식의 머리글 글자) */
  pasteAliases?: string[]

  /**
   * 카드 보기(휴대폰)에서의 자리. 카드는 컬럼 정의 순서로 놓는다(사용자가 바꾼 표 순서와 상관없음)
   * - title: 큰 글씨 한 줄 (없으면 hideable:false인 첫 컬럼, 그것도 없으면 첫 컬럼)
   * - lead: 제목 위 작은 줄
   * - meta(기본): 제목 아래 작은 글씨, ' · '로 이어 붙임 (label이 있으면 앞에 붙임)
   * - actions: 카드 맨 아래 오른쪽 단추 줄 (button 컬럼 기본)
   * - image: 카드 왼쪽 그림 자리 (image 컬럼 기본, 첫 컬럼만. 나머지는 meta)
   * - text: 제목 아래 여러 줄 글 (본문 앞부분 등). 카드에서만 나오고 표에는 나오지 않는다
   * - hidden: 카드에서 뺌
   */
  card?: 'title' | 'lead' | 'meta' | 'actions' | 'image' | 'text' | 'hidden'
  /**
   * 카드 안에서 바로 고치기 (편집 창을 열지 않고). 수량·체크 같은 짧은 값에.
   * 체크(checkbox) 칸은 기본 켬, 나머지는 true로 켠다. false면 체크 칸도 끈다
   */
  cardInline?: boolean
}

/**
 * 편집 칸 형식 (데이터그리드). 글자를 고치거나 붙여넣으면 이 형식으로 바꾸고 검사한다
 * - text: 글자 그대로
 * - number: 쉼표 빼고 숫자 (화면엔 천 단위 쉼표, `comma: false`로 끔, `decimals`로 소수 자릿수 제한)
 * - money: 금액. 숫자와 같되 늘 쉼표, 기본 정수(`decimals`), '원'·'₩'·'KRW'를 붙여 넣어도 됨
 * - date: 'YYYY-MM-DD' (2026.12.17·20261217 등도 받음)
 * - select: options 중 하나 (값이나 이름으로 붙여넣어도 됨)
 * - checkbox: 참/거짓 (칸에 체크박스, Y/N·1/0·예/아니오로 붙여넣어도 됨)
 * - image: 이미지 (type: 'image'가 정함). 글자로는 고치지 않는다: 붙여넣기·채우기는 건너뛰고 Delete로 비우기만
 */
export type EditorType = 'text' | 'number' | 'money' | 'date' | 'datetime' | 'select' | 'checkbox' | 'image'

/** 선택 목록 항목: 문자열이면 값=이름 */
export type EditorOption = string | number | { value: string | number; label: string }

/** ③ 사용자 설정의 컬럼 한 개 */
/** 사용자가 컬럼마다 바꾼 표시. 없는 항목은 개발자가 정한 대로 */
export interface ColumnFormat {
  bold?: boolean
  italic?: boolean
  /** 글자색 (#rrggbb) */
  color?: string
  align?: Align
  /** 숫자·금액 컬럼의 천 단위 쉼표 */
  comma?: boolean
  /** 합계 줄에 보일 값. sum·avg는 숫자·금액 컬럼만 */
  summary?: 'none' | 'sum' | 'avg' | 'count'
  /** 같은 값 합치기 (글자 컬럼, 또는 mergeSame을 켠 컬럼) */
  merge?: boolean
}

export interface ColumnSetting extends ColumnFormat {
  key: string
  visible: boolean
  /** 사용자가 정한 너비 px. 없으면 개발자가 정한 너비 */
  width?: number
  /** 보일 줄 수: 1~3 = 그만큼만 보이고 …, 0 = 모두. 없으면 "긴 글자" 설정대로 */
  lines?: number
  /** 사용자가 옮긴 묶음 (바깥 → 안쪽 이름, [] = 묶음 없음). 없으면 개발자가 정한 묶음. 정의에 없는 이름이면 무시한다 */
  group?: string[]
  /** 사용자가 정한 오른쪽 고정. 없으면 컬럼의 pinRight */
  pinRight?: boolean
}

/** 사용자가 행에 칠하는 색 */
export type RowColor = 'yellow' | 'green' | 'red'

/** 행 번호 오른쪽 클릭 메뉴에 더하는 항목. rows·keys는 고른 행 (화면 순서) */
export interface RowMenuItem<R = AnyRow> {
  label: string
  run(rows: R[], keys: string[]): void
}

/** 머리글 ⋮ 메뉴에 화면이 더하는 항목 */
export interface HeadMenuItem<R = AnyRow> {
  label: string
  /** 켜고 끄는 항목이면 지금 켜졌는지 (✓) */
  checked?: boolean
  run(column: CombGridColumn<R>): void
}

/** 사용자 설정 (저장되는 JSON) */
export interface GridSettings {
  v: 1
  columns?: ColumnSetting[]
  sort?: SortItem[]
  /** 왼쪽에 고정한 컬럼 수 (보이는 컬럼 순서 기준, 선택 칸 포함) */
  freeze?: number
  /** 위에 고정한 행 수 (지금 보이는 순서 기준, 표 안 세로 스크롤일 때만 붙어 있음) */
  freezeRows?: number
  /** 좁은 화면(cardView 폭 아래)에서 볼 모양. 없으면 card */
  view?: GridView
  /** 넓은 화면에서 볼 모양 (보기 설정 "넓은 화면에서도 카드 단추"를 켰을 때만 씀). 없으면 table */
  wideView?: GridView
  /** 한 쪽 행 수 (paging, 개발자가 정한 pageSizes 안에서) */
  pageSize?: number
  /** 쪽 넘김 모양 (예전 자리. 읽을 때 appearance.pagingStyle로 옮긴다) */
  pagingStyle?: PagingStyle
  /** 거르기 줄을 보일지 (도구 줄 filter 단추로 바꿈) */
  filterRow?: boolean
  /** 떠 있는 머리글 사용 (사용자 선택) */
  floatingHeader?: boolean
  /** 묶음 머리글 줄 보이기 (false = 칸 제목 한 줄만, 사용자 선택). headerRows가 있으면 그것이 이김 */
  groupHeader?: boolean
  /** 머리글 줄 수 (1 = 칸 제목만, 2 = 안쪽 묶음 + 제목, 3 = 모두). 바깥 묶음 줄부터 숨김 */
  headerRows?: number
  /** 이 표에서 고른 보기 설정 (고른 항목만). 없는 항목은 사용자의 기본값, 그것도 없으면 개발자가 정한 값 */
  appearance?: TableAppearance
  /** 같은 값 합치기(mergeSame) (사용자 선택, false = 칸마다 값). 없으면 defaultMerge */
  merge?: boolean
  /** 합계 줄 보이기 (사용자 선택, false = 숨김). 없으면 보임 */
  summary?: boolean
  /** 트리 보기 모양 (사용자 선택): flat = 평평하게(부모 아래로 모으지 않음). 없으면 tree.defaultView, 그것도 없으면 tree */
  treeView?: TreeView
  /** 행을 묶는 컬럼 키 (사용자 선택, 바깥 → 안쪽, [] = 묶지 않음). 없으면 옵션 groupBy */
  groupBy?: string[]
  /** 사용자 표시: strike = 취소선 그은 행 키, color = 행 키 → 칠한 색 (각각 최대 500개, 오래된 것부터 빠짐) */
  marks?: { strike?: string[]; color?: Record<string, RowColor> }
  /** 거르기 값 (rememberFilters일 때만 저장) */
  filters?: GridFilters
}

/** 쪽 넘김 모양: block = 10쪽씩 묶음(기본), slide = 지금 쪽 앞뒤, ellipsis = 첫·끝 쪽을 늘 보이고 사이는 … */
export type PagingStyle = 'block' | 'slide' | 'ellipsis'

/**
 * 쪽 넘김 (paging). 표 아래에 [총 건수] [쪽 단추] [한 쪽에 N행].
 * local = 그리드가 가진 행을 나눠 보임 / server = 그리드는 모양만, 쪽·행 수가 바뀌면 pageChange로 알리고 호스트가 그 쪽 행을 넣는다
 */
export interface PagingOptions {
  /** 기본 local */
  mode?: 'local' | 'server'
  /** 모양 기본값 (사용자가 바꾸면 그게 이김) */
  style?: PagingStyle
  /** 묶음 크기 / 앞뒤로 보일 쪽 수 (기본 10) */
  blockSize?: number
  /** 사용자가 고를 수 있는 한 쪽 행 수 (기본 [20, 50, 100]). 하나뿐이면 고르기 칸이 안 보인다. 0 = 전체를 한 쪽에 (local만) */
  pageSizes?: number[]
  /** 한 쪽 행 수 기본값 (기본 pageSizes 첫 값, 0 = 전체) */
  pageSize?: number
  /** server: 전체 건수 (서버가 센 값. 상한이 있으면 상한+1까지만 세어도 된다) */
  total?: number
  /** server: 지금 쪽 (호스트가 쥔다. 없으면 그리드가 기억) */
  page?: number
  /**
   * 상한 (개발자만, 사용자는 못 바꿈): count 넘으면 "1,000건 이상", pages 넘는 쪽은 안 보이고 "검색 조건을 좁혀 주세요".
   * 화면 상한은 안내용이다 — 서버도 행 수·쪽 상한을 다시 자르고 넘는 요청은 거절해야 한다
   */
  limit?: { count?: number; pages?: number }
  /** 상한 안내 옆 "조건 바꾸기" 단추를 누르면 (검색 칸으로 포커스 등) */
  onLimit?: () => void
  /** 지금 쪽을 다시 누르면 다시 조회 (pageChange를 같은 쪽으로 다시 냄, 기본 false) */
  activeReload?: boolean
}

/**
 * 볼 모양: card = 카드, table = 표.
 * webzine(왼쪽 그림 + 제목 + 요약, 한 줄에 하나)과 gallery(큰 그림을 바둑판으로)는 `comb-grid/list`를 붙인 그리드에서만 쓴다
 */
export type GridView = 'card' | 'table' | 'webzine' | 'gallery'

/** 고를 수 있는 보기 묶음 (`comb-grid/list`가 grid.setViews로 넘긴다) */
export interface GridViewSet<R = AnyRow> {
  /** 고를 수 있는 보기 (단추 순서). 컬럼을 보고 정할 수 있게 함수 */
  views(columns: CombGridColumn<R>[]): GridView[]
  /** 넓은 화면의 처음 보기 */
  wide: GridView
  /** 좁은 화면의 처음 보기 */
  narrow: GridView
  /** 사용자가 바꿀 수 있는지. false면 단추를 숨기고 전에 저장한 보기도 쓰지 않는다 */
  switchable: boolean
  /** 머리글이 없는 보기(웹진·카드·갤러리)에 정렬 고르기를 보일지 */
  sortPick?: boolean
}

/**
 * 편집 모드가 본체에 끼어드는 자리 (`comb-grid/edit`이 grid.setEditMode로 넘긴다).
 * 넘긴 동안에는 isOn이 true일 때만 고칠 수 있다
 */
export interface GridEditMode<R = AnyRow> {
  /** 편집 모드가 켜져 있는지: 셀을 한 번 누르면 고치고, 행 번호를 늘 보이고, 지운 행을 onRowsRemove로 알리지 않는다 */
  isOn(): boolean
  /** 켜져 있지만 지금은 고칠 수 없는지 (저장하는 중) */
  isBusy(): boolean
  /** 개발자가 정한 컬럼에 더할 것을 끼운다 */
  columns(columns: CombGridColumn<R>[]): CombGridColumn<R>[]
  /** 키 칸을 고쳐 행 키가 바뀜 (옛 키 → 새 키) */
  keysMoved(moved: ReadonlyMap<string, string>): void
  /** 행을 새로 불러옴 (rowsVersion, setRows의 reset) */
  loaded(): void
  /** 머리글 ⋮ 메뉴에 더할 항목 */
  headItems(column: CombGridColumn<R>): { label: string; run(): void }[]
  /** 행 번호 오른쪽 클릭 메뉴에 더할 항목 */
  rowItems(keys: string[]): { label: string; run(): void }[]
  /** 그리기 직전: bar와 panel을 지금 상태로 맞춘다. locale = 표의 언어 코드 */
  draw(locale: string): void
  /** 툴바 오른쪽 끝에 놓을 것 (켜고 끄는 버튼) */
  bar: HTMLElement
  /** 툴바 위에 따로 놓을 것 (긴 입력창과 저장 버튼). 표가 페이지와 함께 스크롤되면 머리글과 같이 따라온다 */
  panel: HTMLElement
}

/** 트리 보기 모양: tree = 부모 아래 자식(접기·들여쓰기), flat = 평평하게(정렬하면 자식이 자기 자리에) */
export type TreeView = 'tree' | 'flat'

/**
 * 트리 (부모-자식 행). 데이터는 평평한 rows + 행마다 부모 키.
 * 부모를 못 찾는 행(다른 쪽·지워짐)과 순환하는 행은 맨 위 행으로 보인다
 */
export interface TreeOptions<R = AnyRow> {
  /** 부모 행 키: 필드 이름 또는 함수. 빈 값·null = 맨 위 행. 필드 이름이면 [자식 추가]로 만든 행에 그리드가 채운다 */
  parentKey: string | ((row: R) => string | null | undefined)
  /** ▸/▾와 들여쓰기를 보일 칸 키 (기본: 첫 데이터 칸) */
  column?: string
  /** 처음에 펼칠지 (기본 true) */
  expanded?: boolean
  /** 처음 보기 모양 (사용자가 바꾸면 그 설정이 이김, 기본 tree) */
  defaultView?: TreeView
  /** 보기 모양을 호스트가 정함 (주면 사용자 설정 대신 이것. 사용자가 바꾸면 onTreeViewChange만 부름 — 호스트 단추와 맞출 때) */
  view?: TreeView
  /** 평평한 보기에서 자식 행의 트리 칸 앞에 붙일 부모 표시 (기본: 부모의 트리 칸 값). 빈 글자 = 안 붙임 */
  parentLabel?: (parent: R, row: R) => string
}

/** 행 묶음 하나 (getRowGroups) */
export interface RowGroupInfo<R = AnyRow> {
  /** 바깥부터의 값 글자 (toggleGroup에 그대로 넘긴다). 빈 값은 '' */
  path: string[]
  /** 묶은 컬럼 키 */
  column: string
  /** 이 묶음의 행 모두 */
  rows: R[]
  expanded: boolean
  children: RowGroupInfo<R>[]
}

/** 합치기 결과: 화면에 쓸 컬럼 한 개 */
export interface ResolvedColumn<R = AnyRow> {
  column: CombGridColumn<R>
  visible: boolean
  /** 화면에 쓸 너비 (사용자가 정한 것, 없으면 정의) */
  width?: number | string
  /** 사용자가 정한 너비 (정의와 같은 숫자여도 있음). 없으면 정의를 따른다 */
  ownWidth?: number
  /** 사용자가 정한 줄 수 (ColumnSetting.lines) */
  lines?: number
  /** 사용자가 옮긴 묶음 (ColumnSetting.group). 없으면 column.group을 따른다 */
  group?: string[]
  /** 사용자가 정한 오른쪽 고정 (ColumnSetting.pinRight). 없으면 column.pinRight를 따른다 */
  pinRight?: boolean
  /** 사용자가 바꾼 표시. 그리드의 getColumns()가 주는 column에는 이미 덮여 있다 */
  format?: ColumnFormat
  /** 저장된 설정이 있는데 거기에 없는 칸 = 사용자가 설정한 뒤에 새로 생긴 칸 (고르기 창 "새" 표시) */
  isNew?: boolean
}

/** 설정 저장소. 돌려주는 값은 동기·비동기 모두 된다 */
export interface SettingsStore {
  load(id: string): GridSettings | null | Promise<GridSettings | null>
  save(id: string, settings: GridSettings | null): void | Promise<void>
}

/** 활성 셀 (키보드 위치) = 셀 좌표 (행 키, 컬럼 키). 편집 단계도 이 좌표를 쓴다 */
export interface CellAddress {
  rowKey: string
  colKey: string
}

/** 칸 오류 하나 */
export interface CellError {
  rowKey: string
  colKey: string
  message: string
}

/** 행 바뀜 이유. restore = onRowsRemove가 거절해 지운 행을 되살림, cancel = 편집 모드의 [취소]로 되돌아감 */
export type RowsChangeReason = 'edit' | 'paste' | 'clear' | 'fill' | 'add' | 'remove' | 'undo' | 'redo' | 'restore' | 'cancel'

/** 고친 행 하나 (getChangeList) */
export interface ModifiedRow<R = AnyRow> {
  rowKey: string
  /** 고치기 전 행 */
  oldRow: R
  /** 고친 뒤 행 */
  row: R
  /** 값이 달라진 필드마다 전과 후 */
  cells: { key: string; oldValue: unknown; value: unknown }[]
}

/** 바뀐 것만 모은 목록 (getChangeList) */
export interface ChangeList<R = AnyRow> {
  added: { rowKey: string; row: R }[]
  modified: ModifiedRow<R>[]
  removed: { rowKey: string; row: R }[]
}

/** onRowsRemove가 받는 지운 행 */
export interface RemovedRow<R = AnyRow> {
  rowKey: string
  row: R
  /** 불러온 적이 없는 새 행 (서버에 없으므로 보통 건너뛴다) */
  isNew: boolean
}

/** 붙여넣기 결과 */
export interface PasteResult {
  /** 붙인 행 수 / 새로 만든 행 수 */
  rows: number
  added: number
  /** 값을 넣은 칸 수 / 틀린 칸 수 */
  cells: number
  errors: number
  /** 머리글 줄로 컬럼을 맞췄는지 */
  header: boolean
  /** 새 행을 만들 수 없어(createRow 없음) 버린 행 수 */
  dropped: number
}

/** 올리기 이벤트 */
export interface UploadEvent {
  rowKey: string
  colKey: string
  /**
   * start = 올리기 시작, done = 칸에 넣음, failed = 실패(칸에 다시 하기), stopped = 사용자가 그만둠,
   * rejected = 종류·크기·개수가 맞지 않아 올리지 않음, dropped = 올렸지만 그 행이 이미 없음
   */
  state: 'start' | 'done' | 'failed' | 'stopped' | 'rejected' | 'dropped'
  file: File
  /** failed·rejected의 까닭 */
  message?: string
  /** 걸린 시간 ms (done·failed) */
  elapsed?: number
}

/** 마우스로 누름 또는 키보드(Enter) */
export type ActivateEvent = MouseEvent | KeyboardEvent

export interface CombGridEvents<R = AnyRow> {
  sortChange: { sort: SortItem[] }
  /** 행 누름(마우스) 또는 Enter(키보드) */
  rowClick: { row: R; rowKey: string; event: ActivateEvent }
  cellClick: { row: R; rowKey: string; column: CombGridColumn<R>; value: unknown; event: ActivateEvent }
  /** button 컬럼의 단추를 누름 (confirm이 있으면 확인한 뒤) */
  buttonClick: { name: string; row: R; rowKey: string; column: CombGridColumn<R>; event: ActivateEvent }
  /** 이미지 칸에서 파일 올리기가 나아감 (파일마다) */
  upload: UploadEvent
  /** 이미지 칸의 그림을 불러오지 못함 (주소가 틀렸거나 권한이 끝남) */
  imageError: { rowKey: string; column: CombGridColumn<R>; url: string }
  /** 활성 셀(키보드 위치)이 바뀜 */
  activeCellChange: { cell: CellAddress | null }
  settingsChange: { settings: GridSettings | null }
  /** 고정(프리징) 컬럼 수가 바뀜 */
  freezeChange: { count: number }
  /** 고정(프리징) 행 수가 바뀜 */
  freezeRowsChange: { count: number }
  /** 오른쪽 고정한 컬럼이 바뀜 (지금 고정한 컬럼 키 모두) */
  pinRightChange: { keys: string[] }
  /** 거르기가 바뀜 (걸린 것만). server면 호스트가 이 조건으로 다시 조회 */
  filterChange: { filters: GridFilters }
  /** 결과 내 검색어가 바뀜 (지우면 빈 글자). filterMode가 server면 호스트가 이 검색어로 다시 조회 */
  searchChange: { text: string }
  /** 취소선 등 사용자 표시가 바뀜 */
  markChange: { strike: string[]; color: Record<string, RowColor> }
  /** 행 번호로 고른 행이 바뀜 (화면 순서) */
  rowPickChange: { keys: string[] }
  /** 모아 둔 행이 바뀜 (모은 순서) */
  rowKeepChange: { keys: string[] }
  /** 트리 행을 펼치거나 접음 */
  treeToggle: { rowKey: string; expanded: boolean }
  /** 트리 보기 모양이 바뀜 (tree ↔ flat) */
  treeViewChange: { view: TreeView }
  /** 행을 묶는 컬럼이 바뀜 (빈 배열 = 묶지 않음) */
  groupChange: { groupBy: string[] }
  /** 묶음을 펼치거나 접음. path = 바깥부터의 값 글자 */
  groupToggle: { path: string[]; expanded: boolean }
  /** 쪽이나 한 쪽 행 수가 바뀜 (paging). server면 호스트가 이 쪽 행을 불러 rows로 넣는다 */
  pageChange: { page: number; pageSize: number }
  /** 머리글을 끌어 컬럼 자리를 옮겼다 (order = 옮긴 뒤 컬럼 키 순서, freeze = 옮긴 뒤 고정 수) */
  columnMove: { key: string; order: string[]; freeze: number }
  /** 좁은 화면의 보기(카드·표)가 바뀜 */
  /** wide: 넓은 화면 보기가 바뀜 (setWideView) */
  viewChange: { view: GridView; wide?: boolean }
  /** 플러그인이 남기는 기록 (디버그 모드가 찍는다). 화면 동작에는 쓰지 않는다 */
  note: { kind: string; text: string; rowKey?: string }
  /** 선택이 바뀜. keys는 선택된 행 키 전부(지금 rows에 없는 것 포함 가능), rows는 그중 지금 rows에 있는 행 */
  selectionChange: { keys: string[]; rows: R[] }
  /** 편집·붙여넣기·행 추가/삭제로 행이 바뀜 (새 배열) */
  rowsChange: { rows: R[]; reason: RowsChangeReason }
  /** 붙여넣기를 마침 */
  paste: PasteResult
  /** 편집 칸이 아닌 칸을 마우스로 두 번 누름 (편집 칸은 두 번 누름 = 편집 시작) */
  cellDblClick: { row: R; rowKey: string; column: CombGridColumn<R>; value: unknown; event: MouseEvent }
  /** 편집 칸이 아닌 칸을 마우스로 두 번 누름 (cellDblClick 다음) */
  rowDblClick: { row: R; rowKey: string; event: MouseEvent }
  /** 칸 편집창이 열림 */
  cellEditStart: { row: R; rowKey: string; column: CombGridColumn<R>; value: unknown }
  /** 칸 편집창이 닫힘. cancelled = 확정하지 않음(Esc). 바뀐 값은 cellChange로 받는다 */
  cellEditEnd: { row: R; rowKey: string; column: CombGridColumn<R>; cancelled: boolean }
  /** 칸 값이 바뀜. 한 번의 동작(편집·붙여넣기·지우기·채우기·되돌리기)에서 바뀐 칸을 모아 한 번. 새 행·지운 행은 rowsChange로 */
  cellChange: { changes: CellChange<R>[]; reason: RowsChangeReason }
  /** 칸에서 키를 누름 (편집창 밖). event.preventDefault()를 부르면 그리드는 그 키를 처리하지 않는다 */
  cellKeyDown: { event: KeyboardEvent; cell: CellAddress | null }
  /** 복사·잘라내기 (Ctrl+C·Ctrl+X·빠른 복사). text를 바꾸면 그 글을 복사하고, cancel()을 부르면 복사하지 않는다 */
  cellCopy: CopyEvent
  /** 컬럼 너비를 끌거나 맞춤. width가 null이면 기본 너비로 */
  columnResize: { key: string; width: number | null }
  render: { grid: unknown }
}

/** 바뀐 칸 하나 (cellChange) */
export interface CellChange<R = AnyRow> {
  rowKey: string
  /** 바뀐 뒤 행 */
  row: R
  column: CombGridColumn<R>
  oldValue: unknown
  value: unknown
}

/** 복사 이벤트 (cellCopy). cut = 잘라내기 */
export interface CopyEvent {
  text: string
  cut: boolean
  cancel(): void
  readonly cancelled: boolean
}

/**
 * 배경색. 준 것만 적용하고, 안 준 것은 호스트 CSS를 그대로 둔다.
 * CSS 변수로도 바꿀 수 있다: --cg-bg, --cg-head-bg, --cg-odd-bg, --cg-even-bg, --cg-hover-bg, --cg-selected-bg
 */
export interface CombGridColors {
  /** 표 전체 */
  background?: string
  /** 머리글 */
  header?: string
  /** 홀수 행 (1, 3, 5…번째 — 화면에 보이는 순서) */
  odd?: string
  /** 짝수 행 (striped가 켜져 있으면(기본) #f7f9fc) */
  even?: string
  /** 마우스를 올린 행 */
  hover?: string
  /** 선택된 행 (기본 #eaf1ff) */
  selected?: string
}

/** 화면 문구. 기본은 한국어, texts 옵션으로 바꾼다 */
export interface CombGridTexts {
  empty: string
  loading: string
  pageSortHint: string
  chooserTitle: string
  chooserHelp: string
  chooserLocked: string
  /** 설정한 뒤에 새로 생긴 칸 표시 */
  chooserNew: string
  /** 도구 줄 컬럼 단추의 새 칸 알림 (스크린리더·툴팁) */
  toolbarColumnsNew: string
  toolbarExcel: string
  toolbarCsv: string
  exporting: string
  /** {name} = 파일 이름 */
  exported: string
  exportFailed: string
  /** 파일 이름 기본 앞부분 */
  exportFileName: string
  /** 저장 파일의 합계 행 이름 (화면이 한 쪽만 보여도 파일은 저장한 행 전체 합계) */
  exportSummaryLabel: string
  /** 설정 창 */
  toolbarSettings: string
  settingsTitle: string
  tabColumns: string
  tabView: string
  tabPaging: string
  viewTheme: string
  viewColors: string
  colorHead: string
  colorEven: string
  colorHover: string
  colorCurrent: string
  colorSelected: string
  colorDefault: string
  viewFontSize: string
  fontSmall: string
  fontNormal: string
  fontLarge: string
  fontXlarge: string
  fontXxlarge: string
  fontHuge: string
  fontSizeSite: string
  viewFont: string
  fontSite: string
  viewDensity: string
  densityCompact: string
  densityNormal: string
  densityComfortable: string
  viewRowHeight: string
  rowHeightNone: string
  viewHandleSize: string
  /** 툴바 모양·보일 단추 */
  viewToolbarStyle: string
  toolbarStyleBar: string
  toolbarStyleIcons: string
  toolbarStyleButtons: string
  toolbarStyleNone: string
  toolbarNoneHelp: string
  /** 툴바 버튼의 이름을 늘 보일지 */
  viewToolbarLabel: string
  toolbarLabelHover: string
  toolbarLabelAlways: string
  /** 툴바를 숨긴 표의 ☰ 버튼 */
  tableMenu: string
  viewTools: string
  viewToolsHelp: string
  viewStriped: string
  viewRowNumbers: string
  /** 행 번호 머리글 칸 이름 (화면 읽기) */
  rowNumber: string
  viewSortAlways: string
  viewFloatingHeader: string
  viewFreezable: string
  viewCurrentRow: string
  viewNote: string
  viewOwn: string
  viewNoteOwn: string
  pagingSize: string
  pagingStyle: string
  pagingBlock: string
  pagingSlide: string
  pagingEllipsis: string
  tabReset: string
  settingsDone: string
  /** 거르기 */
  toolbarFilter: string
  filterClear: string
  filterText: string
  filterNumber: string
  filterDate: string
  filterAll: string
  /** {n} = 고른 수 */
  filterPicked: string
  /** 목록이 잘린 칸에서 뺀 값 수 ({n}) */
  filterExcept: string
  filterSelectAll: string
  filterEmptyValue: string
  filterSearch: string
  filterInvalid: string
  /** {name} = 칸 이름 */
  filterLabel: string
  /** {n} = 거른 뒤 행 수 */
  filterResult: string
  /** 결과 내 검색 ({n} 찾은 행 수, {text} 검색어) */
  searchPlaceholder: string
  searchClear: string
  searchRecent: string
  searchForget: string
  searchResult: string
  searchEmpty: string
  /** 빠른 복사 알림 (Alt+누름 등) */
  copied: string
  copiedRow: string
  copyFailed: string
  /** 칸 전체 복사 알림. {n} = 줄 수 */
  copiedLines: string
  struck: string
  unstruck: string
  /** 행 번호로 여러 행 고르기: 버튼 줄과 오른쪽 클릭 메뉴. {n} = 행 수, {room} = 더 모을 수 있는 수 */
  rowPickAll: string
  /** 행 번호로 이동: 메뉴 이름, 입력칸 앞 글자, 버튼 */
  rowGo: string
  rowGoLabel: string
  /** 툴바 버튼 */
  toolbarGoRow: string
  rowGoButton: string
  rowsPicked: string
  rowPickClear: string
  rowKeep: string
  rowUnkeep: string
  rowUnkeepAll: string
  rowKeepRoom: string
  rowKeepFull: string
  rowStrike: string
  rowStrikeAdd: string
  rowStrikeRemove: string
  rowPaint: string
  rowYellow: string
  rowGreen: string
  rowRed: string
  rowColorClear: string
  rowCopy: string
  rowCopyTitle: string
  rowExcel: string
  rowSameGroup: string
  rowCheck: string
  rowUncheck: string
  rowFreezeHere: string
  rowFreezeNone: string
  /** onRowsRemove가 거절해 지운 행을 되살렸을 때 */
  rowsRestored: string
  /** 번호를 끌 때 마우스를 따라다니는 글 */
  ghostKeep: string
  ghostUnkeep: string
  ghostMove: string
  ghostUp: string
  /** 트리: ▸ 펼치기 / ▾ 접기 단추 이름, 보기 설정의 "트리로 보기", 자식 수 '{n}' */
  treeExpand: string
  treeCollapse: string
  viewTree: string
  /** 보기 탭: 같은 값 합치기 켜고 끄기 (이 표) */
  viewMerge: string
  treeChildren: string
  /** 아래 행이 있는 행을 [삭제] 단추로 지울 때 묻기 */
  treeRemoveAsk: string
  treeRemoveOne: string
  treeRemoveAll: string
  /** 머리글 ⋮ 메뉴 */
  headMenu: string
  selectColumn: string
  copyColumn: string
  copyColumnWithTitle: string
  /** 행 묶음: 머리글 ⋮ 메뉴와 제목 줄의 행 수 ({n}) */
  groupThis: string
  groupExpandAll: string
  groupCollapseAll: string
  groupCount: string
  /** 합계 행 첫 칸 이름 */
  summaryLabel: string
  /** 보기 설정 창: 줄 이름과 고르는 값 */
  secView: string
  undoTitle: string
  undoLabel: string
  defaultMark: string
  moreOpen: string
  moreClose: string
  moreChanged: string
  moreLook: string
  moreLookTools: string
  moreText: string
  morePage: string
  moreMine: string
  numberOff: string
  numberPlain: string
  numberCheck: string
  numberBox: string
  lineAll: string
  lineInner: string
  lineTicks: string
  lineRows: string
  lineToneLight: string
  lineToneNormal: string
  lineToneStrong: string
  viewRadius: string
  radiusSquare: string
  radiusNormal: string
  radiusRound: string
  viewSortIcon: string
  sortIconArrow: string
  sortIconTriangle: string
  sortIconBoth: string
  sortIconEvery: string
  partHead: string
  partList: string
  fontSameAsList: string
  viewBold: string
  viewTitleWrap: string
  rowHeightMin: string
  cellThreeLines: string
  cellOneLine: string
  oneLineNote: string
  scrollInTable: string
  scrollWholePage: string
  viewFreezeColumns: string
  viewFreezeRows: string
  freezeLeft: string
  freezeRight: string
  handleShort: string
  positionShort: string
  mergeShort: string
  viewPcCard: string
  pcCardButton: string
  /** 보기 탭 사용자 맞춤: 묶음 제목·칸 선·글자·값·동작·카드·설정 옮기기 */
  secLook: string
  secText: string
  secAction: string
  secCard: string
  secMine: string
  viewGridLines: string
  gridAll: string
  gridRows: string
  gridNone: string
  viewLineTone: string
  toneLight: string
  toneNormal: string
  toneStrong: string
  viewCellText: string
  cellWrap: string
  cellClip: string
  viewHeadBold: string
  viewHeadWrap: string
  viewNegativeRed: string
  viewEmptyMark: string
  emptyBlank: string
  emptyNone: string
  viewDateFormat: string
  viewEnterMove: string
  enterDown: string
  enterRight: string
  enterStay: string
  viewAskConfirm: string
  viewPagerPosition: string
  pagerBottom: string
  pagerTop: string
  viewSummary: string
  viewCardSize: string
  cardNarrow: string
  cardWide: string
  mineHelp: string
  mineOpen: string
  mineCopy: string
  mineApply: string
  mineCopied: string
  mineApplied: string
  mineInvalid: string
  /** 설정 창 왼쪽 목록·저장 */
  navOften: string
  navOnce: string
  navOnceOwn: string
  secTable: string
  secMore: string
  settingsSearch: string
  searchNone: string
  navBack: string
  settingsSave: string
  changedMark: string
  tableNote: string
  saveHint: string
  /** 설정을 저장하지 않는 표(settings: false)의 안내 */
  saveHintMemory: string
  /** 동작 묶음: 행 고정·스크롤 */
  viewRowFreeze: string
  viewScroll: string
  /** 보기 묶음: 한 번에 스크롤할지 페이지로 나눌지 */
  viewPageMode: string
  pageModeScroll: string
  pageModePages: string
  scrollPage: string
  scrollInner: string
  /** 동작 묶음: 합계 줄 자리 */
  viewSummaryPosition: string
  summaryStick: string
  summaryEnd: string
  /** 보기 탭: 정렬 표시 색 줄 이름, 직접 고르기 단추 (색 이름은 언어 파일 sortColors) */
  viewSortColor: string
  sortColorCustom: string
  /** 보기 탭: 넓은 화면에서도 [카드로 보기] 단추 보이기 */
  viewWideSwitch: string
  /** 보기 탭 언어 고르기 이름 (다른 언어 사용자도 찾게 영어를 곁들임: 언어 (Language)) */
  viewLanguage: string
  /** 범위 상태 줄 (rangeSummary) */
  rangeCount: string
  rangeSum: string
  rangeAvg: string
  /** 쪽 넘김 */
  pagerLabel: string
  pagerFirst: string
  pagerPrevBlock: string
  pagerNextBlock: string
  pagerPrev: string
  pagerNext: string
  pagerLast: string
  /** {n} = 쪽 번호 */
  pagerPage: string
  pagerSize: string
  /** {n} = 행 수 */
  pagerSizeOption: string
  /** 한 쪽에 전체를 보이는 항목 (pageSizes의 0) */
  pagerSizeAll: string
  /** {n} = 건수 */
  pagerTotal: string
  pagerOver: string
  pagerTooMany: string
  pagerChangeConditions: string
  chooserMoveUp: string
  chooserMoveDown: string
  chooserReset: string
  chooserCancel: string
  chooserApply: string
  chooserWidth: string
  chooserWidthReset: string
  chooserSearch: string
  chooserNoMatch: string
  chooserPin: string
  chooserUnpin: string
  chooserFrozen: string
  /** 머리글을 어느 줄부터 보일지: 바깥 묶음부터 모두, 안쪽 묶음부터, 컬럼 이름만 */
  chooserGroupHeader: string
  chooserHeaderOuter: string
  chooserHeaderInner: string
  chooserHeaderRows: string
  chooserGroupToggle: string
  /** 컬럼 화면: 줄의 단추, 숨긴 컬럼 상자, 고정 켜기 */
  chooserSet: string
  chooserRemove: string
  chooserAdd: string
  chooserHidden: string
  chooserHiddenHelp: string
  chooserHiddenNone: string
  chooserFreeze: string
  /** 다른 묶음으로 옮기기: 체크 이름, 켰을 때 안내, 빈 묶음, 묶음 밖 자리 */
  chooserRegroup: string
  chooserRegroupHelp: string
  chooserGroupEmpty: string
  chooserGroupNone: string
  chooserMoveHint: string
  /** 컬럼마다 너비·줄 수. {n} = 개발자가 정한 너비 */
  chooserWidthDefault: string
  chooserWidthAuto: string
  chooserFit: string
  chooserFitHint: string
  chooserWidthResetAll: string
  chooserLines: string
  /** 컬럼마다 표시: 굵게·기울임·글자색(formatLetter = 색 견본 글자)·글자 위치·쉼표·합계 줄 */
  formatBold: string
  formatItalic: string
  formatColor: string
  formatLetter: string
  formatAlign: string
  formatLeft: string
  formatCenter: string
  formatRight: string
  formatComma: string
  formatCommaHint: string
  formatSummary: string
  /** 컬럼마다 같은 값 합치기 (formatMergeHint = 마우스를 올리면 나오는 이름). 표 전체를 꺼 두었으면 formatMergeOff를 옆에 보인다 */
  formatMerge: string
  formatMergeHint: string
  formatMergeOff: string
  summaryNone: string
  summaryDefault: string
  linesDefault: string
  /** {n} = 줄 수 */
  linesCount: string
  linesAll: string
  linesNext: string
  /** 한 줄로 보기 */
  toolbarOneLine: string
  /** 트리 모두 펼치기·접기 (toolbar: ['expand']) */
  toolbarExpandAll: string
  toolbarCollapseAll: string
  viewOneLine: string
  viewOneLineHelp: string
  viewFitMax: string
  /** 설정마다 맨 앞에 있는 "기본". {v} = 지금 기본으로 쓰이는 값 */
  valueDefault: string
  valueOn: string
  valueOff: string
  themeSite: string
  secPage: string
  secManage: string
  resetAll: string
  resetAllHelp: string
  resetAllDone: string
  /** 내 세팅 */
  secPreset: string
  presetHelp: string
  /** 목록이 생기기 전에 저장한 공통 설정의 이름 */
  presetMine: string
  /** 이름을 안 적었을 때. {n} = 번호 */
  presetDefaultName: string
  presetName: string
  presetSave: string
  presetEmpty: string
  presetFull: string
  presetApply: string
  /** {name} = 세팅 이름 */
  presetApplied: string
  presetUndo: string
  presetStar: string
  presetUnstar: string
  presetStarred: string
  presetOverwrite: string
  presetOverwriteAsk: string
  presetRename: string
  presetRemove: string
  presetRemoveAsk: string
  presetRemoveStarAsk: string
  resizeHint: string
  selectAll: string
  selectRow: string
  freezeHint: string
  freezeLabel: string
  /** 머리글 메뉴 (freezeMenu) */
  freezeToHere: string
  /** 머리글 핀: 누르면 고정, 오른쪽 고정한 컬럼의 핀. 오른쪽 고정 메뉴 */
  pinHere: string
  /** 머리글 ⋮ 메뉴와 컬럼을 숨긴 뒤의 알림. {name} = 컬럼 이름 */
  menuSortAsc: string
  menuSortDesc: string
  menuSortNone: string
  menuHide: string
  menuLines: string
  hiddenColumn: string
  toastUndo: string
  viewCardLabel: string
  /** 큰 표에서 스크롤바를 끌 때 옆에 뜨는 말풍선. {n} = 맨 위 행, {total} = 모두 */
  scrollRow: string
  /** [컬럼] 버튼의 작은 표. {n} = 보이는 컬럼 수, {name} = 컬럼이나 묶음 이름 */
  mapTitle: string
  mapCount: string
  mapHelp: string
  mapGo: string
  mapGroup: string
  mapInGroup: string
  mapHide: string
  mapHideName: string
  mapShowName: string
  mapHidden: string
  mapNoHidden: string
  mapUndo: string
  mapMore: string
  mapClose: string
  pinnedRight: string
  pinRight: string
  unpinRight: string
  unpinRightAll: string
  freezeNone: string
  freezeRowsHint: string
  freezeRowsLabel: string
  /** 표 위 도구 줄의 컬럼 고르기 단추 (toolbar: ['columns']) */
  toolbarColumns: string
  /** 좁은 화면의 보기 바꾸기 단추 */
  viewTable: string
  viewCard: string
  viewWebzine: string
  viewGallery: string
  /** 보기 단추 묶음의 이름 (화면 읽기) */
  viewPick: string
  /** 정렬 고르기: 이름(화면 읽기), 정렬 안 함 항목 */
  sortPick: string
  sortPickNone: string
  /** 카드 편집 창 */
  sheetTitle: string
  /** 날짜 칸 달력 단추 */
  datePick: string
  /** 달력: 앞뒤로 넘기기, 아래 단추, 시각 칸 */
  calPrev: string
  calNext: string
  calToday: string
  calClear: string
  calDone: string
  calTime: string
  /** 날짜 필터의 달력: 빠른 단추, 지금 고를 것, 여는 단추 */
  calThisMonth: string
  calLastMonth: string
  calThisYear: string
  calRangeStart: string
  calRangeEnd: string
  filterDatePick: string
  /** 화면 읽기 알림: 붙여넣기({rows}), 틀린 칸({n}), 검사 통과 */
  livePaste: string
  liveErrors: string
  /** 틀린 칸이 있는 행이 모두 필터나 검색에 가려졌을 때 ({n} = 행 수) */
  errorsHidden: string
  liveValid: string
  /** 붙여넣기 미리보기 */
  pasteTitle: string
  pasteSummary: string
  pasteHeader: string
  pasteByPosition: string
  pasteDropped: string
  pasteMore: string
  pasteOk: string
  pasteCancel: string
  sheetCancel: string
  sheetApply: string
  /** 카드 자세히 창 제목·닫기 */
  detailTitle: string
  detailClose: string
  /** 이미지 칸 */
  imageOpen: string
  imageAdd: string
  imageReplace: string
  imageRemove: string
  imagePrevious: string
  imageNext: string
  imageBusy: string
  imageStop: string
  imageFailed: string
  imageRetry: string
  imageDiscard: string
  /** {name} = 파일 이름 */
  imageWrongType: string
  /** {name} = 파일 이름, {size} = 최대 크기 */
  imageTooBig: string
  /** {n} = 최대 개수 */
  imageTooMany: string
  /** 단추 확인 대화창 */
  confirmOk: string
  confirmCancel: string
  /** 머리글이 빈 단추 컬럼의 이름 (컬럼 고르기 창·화면 읽기) */
  buttonColumn: string
  /** 머리글이 빈 체크박스·라디오 컬럼의 이름 ([컬럼] 버튼의 작은 표) */
  selectionColumn: string
  required: string
  notNumber: string
  notMoney: string
  /** {n} = 자릿수 */
  tooManyDecimals: string
  notInteger: string
  /** {n} = 최대 글자 수 */
  tooLong: string
  notDate: string
  notOption: string
  notBool: string
}

/** 등록 동작이 받는 것: 칸 누름 정보 + 단추 이름(단추로 불렸을 때) */
export type ActionEvent<R = AnyRow> = CombGridEvents<R>['cellClick'] & { button?: string }

export interface CombGridOptions<R = AnyRow> {
  /** ② 고를 수 있는 컬럼 */
  columns: CombGridColumn<R>[]
  rows?: R[]
  /** 행 키: 필드 이름 또는 함수 (필수) */
  rowKey: string | ((row: R) => string)

  /**
   * 표 높이 (px 숫자 또는 CSS 값). 주면 표 안에서 세로로 스크롤되고 머리글이 위에 고정된다.
   * 'fill' = 화면 남은 높이에 맞춤(창 크기가 바뀌면 따라감, 최소 240px): 머리글·가로 스크롤바·쪽 넘김이 늘 화면 안에 있다.
   * 안 주면 페이지가 스크롤된다(떠 있는 머리글·가로 스크롤바가 대신 따라옴)
   */
  height?: number | string | 'fill'
  /** 최대 높이. 행이 적으면 줄어들고, 넘치면 스크롤 + 머리글 고정 */
  maxHeight?: number | string

  /**
   * 정렬 표시 모양 (기본 'active'). active = 정렬한 칸에만 ▲ 또는 ▼,
   * always = 정렬 가능한 모든 칸 이름 옆에 ▲▼를 흐리게 두고 정렬 중인 방향만 진하게 (어느 칸이 정렬되는지 늘 보임, 칸마다 9px 더 씀).
   * 개발자 기본값이고, 사용자는 setSortIndicator(설정 창)로 바꾼다
   */
  sortIndicator?: 'active' | 'always'
  /**
   * 표 위 도구 줄에 그리드가 그려 주는 단추 (기본 없음: 호스트가 직접 단추를 달고 openColumnChooser 등을 부른다).
   * true = ['settings']. 'settings' = 보기 설정 창(칸·보기·쪽 탭), 'columns' = 같은 창을 칸 탭으로, 'filter' = 거르기 줄, 'oneLine' = 한 줄로 보기, 'expand' = 트리 모두 펼치기·접기, 'goRow' = 행 번호로 이동, 'excel'·'csv' = 파일 저장(excel 옵션). 좁은 화면의 표·카드 바꾸기 단추와 같은 줄 오른쪽에 놓인다
   */
  toolbar?: boolean | ToolbarItem[]
  /**
   * 툴바 왼쪽 자리: 제목(글자)이나 업무 단추를 담은 요소. 요소는 그대로 옮겨 넣으므로 이벤트가 살아 있다.
   * React 부품은 JSX도 된다. 모양은 defaultAppearance.toolbarStyle(bar·icons·buttons·none)로 정하고 사용자가 보기 설정에서 바꾼다
   */
  toolbarStart?: string | HTMLElement
  /** 엑셀·CSV 저장 설정 (없어도 저장은 됨: 그리드가 가진 행으로) */
  excel?: ExcelOptions<R>
  /**
   * 거르기 방식 (칸 filter가 있을 때). local = 그리드가 가진 행을 거름(합계·엑셀·쪽 넘김도 거른 결과로),
   * server = 거르기 값만 filterChange로 알리고 호스트가 다시 조회. 기본: 정렬 방식이 server면 server, 아니면 local
   */
  filterMode?: 'local' | 'server'
  /**
   * 도구 줄에 결과 내 검색 칸 (기본 false). 지금 보이는 컬럼에서 찾고, 띄어 쓰면 낱말이 모두 든 행만 남긴다. 필터와 같이 걸 수 있다.
   * filterMode가 server면 그리드는 찾지 않고 Enter를 눌렀을 때 searchChange로 알린다.
   * 최근 검색어 10개를 이 브라우저에 settingsId로 저장한다 (없으면 화면을 닫을 때까지만).
   * recent: 다른 이름으로 저장하려면 이름, 저장하지 않으려면 false
   */
  search?: boolean | { recent?: string | false }
  /** 거르기 값 (호스트가 쥘 때). 없으면 그리드가 기억 */
  filters?: GridFilters
  /** 거르기 값을 사용자 설정에 저장 (기본 false: 화면을 다시 열면 지워짐) */
  rememberFilters?: boolean
  /**
   * 두 번 누르고 길게 누르기의 단계 시간 ms [칸 글자 전체 선택, 클립보드 복사] (기본 [700, 1300]).
   * 그냥 두 번 누름은 브라우저 단어 선택 그대로, 두 번째 누름을 떼지 않고 있으면 단계가 올라간다
   */
  longPressMs?: [number, number]
  /**
   * 머리글에 ⋮ 메뉴 단추 (기본 false): 칸 전체 선택·이 칸 복사(클립보드)·제목 포함 복사.
   * 마우스를 올리면 보이고(휴대폰은 늘 보임), 기본 동작(누름·더블클릭·오른쪽 누름)은 안 바꾼다.
   * Ctrl+Space(칸 전체)·Shift+Space(행 전체, 행 선택 없는 표)는 옵션과 상관없이 늘 된다
   */
  columnSelect?: boolean
  /**
   * 행 묶음: 이 컬럼의 값이 같은 행을 제목 아래로 모은다 (여러 개면 바깥 → 안쪽, 최대 3단계). 제목을 누르면 접고 펼친다.
   * summary가 있는 컬럼은 제목 줄에 묶음 합계를 보인다. 묶음 순서는 지금 정렬에서 먼저 나온 순서.
   * 받은 행만 묶는다(서버 페이지 넘김이면 그 페이지 안에서). 트리(tree)인 표에서는 무시한다.
   * 사용자가 컬럼 메뉴에서 바꾸면(groupable 컬럼) 그 설정이 이긴다
   */
  groupBy?: string | string[]
  /** 묶음을 처음에 접어 둘지 (기본 false). 접고 펼친 것은 저장하지 않는다 */
  groupCollapsed?: boolean
  /** 묶는 컬럼이 바뀜 (빈 배열 = 묶지 않음) */
  onGroupChange?: (groupBy: string[]) => void
  /**
   * 합계 행을 더 붙인다 (칸의 summary로 계산한 행 아래). 서버 페이징이면 지금 쪽 합계는 칸 summary로,
   * 서버가 계산한 전체 합계는 여기로: [{ label: '전체 합계', values: { amount: 123456 } }]
   */
  summaryRows?: SummaryRow[]
  /**
   * 범위를 고르면 표 아래에 개수·합계·평균을 보인다 (엑셀 상태 줄처럼, 기본 false). 숫자는 원래 값으로
   */
  rangeSummary?: boolean
  /** 쪽 넘김 (기본 없음). true = { mode: 'local' } */
  paging?: boolean | PagingOptions
  /** 홀짝 행 줄무늬 (기본 true — 게시판 목록·데이터그리드 모두). 끄려면 false. 색은 colors.odd·even */
  striped?: boolean
  /**
   * 맨 왼쪽에 행 번호 (기본 false). 지금 보이는 순서대로 1부터, 페이지를 넘기면 이어서 매긴다.
   * 자료가 아니라서 복사·엑셀·정렬·컬럼 설정에는 들어가지 않는다. 사용자가 설정 창에서 켜고 끌 수 있다
   */
  rowNumbers?: boolean
  /**
   * 행 번호로 여러 행 고르기 (기본 true, 행 번호를 켠 표에서만): 누르기, 끌기, Shift, Ctrl. 고른 행을 한꺼번에 복사하고 취소선을 긋고 색을 칠한다.
   * 체크박스 선택(selected)과는 따로다. 모양(번호만, ✓, 네모)은 보기 설정 rowMark
   */
  rowPick?: boolean
  /** 행 모아 두기 (기본 true, rowPick을 쓰는 표에서만): 번호를 두 번 누르거나 끌어서 머리글 밑에 붙여 둔다. 트리, 행 묶음, 카드 보기에서는 쓰지 않는다 */
  rowKeep?: boolean
  /** 행 번호로 이동 (기본 true, 행 번호를 켠 표에서만): Ctrl+G나 행 번호의 오른쪽 클릭 메뉴에서 번호를 넣는다. 함수는 goToRow() */
  rowGo?: boolean
  /** 행 번호 오른쪽 클릭 메뉴의 맨 아래에 더할 항목 */
  rowMenu?: (rows: R[], keys: string[]) => RowMenuItem<R>[]
  /** 모든 칸의 기본 가로 정렬 (컬럼 align이 이긴다) */
  align?: Align
  /** 모든 머리글의 기본 가로 정렬 (컬럼 headerAlign이 이긴다). 기본 가운데. 'cell' = 각 칸 정렬을 따른다 */
  headerAlign?: Align | 'cell'
  /** 모든 칸의 기본 세로 정렬 (기본 middle) */
  valign?: VerticalAlign
  /** 모든 머리글의 기본 세로 정렬 (기본 middle) */
  headerValign?: VerticalAlign
  /** 배경색 (줄무늬·머리글·마우스 올림·선택 행 등) */
  colors?: CombGridColors

  /**
   * 컬럼 고정(프리징): 첫 컬럼 머리글 위 얼음 아이콘을 끌어 사용자가 그때그때 정한다 (기본 true).
   * 정한 값은 사용자 설정에 저장된다. 가로로 스크롤할 때 고정 컬럼은 왼쪽에 남는다
   */
  freezable?: boolean
  /**
   * 머리글 핀 (기본 true): 머리글에 마우스를 올리면 나오는 핀을 누르면 왼쪽부터 그 컬럼까지 고정하고, 고정한 끝 컬럼의 핀을 누르면 푼다.
   * freezable이 꺼져 있으면 나오지 않는다
   */
  headPin?: boolean
  /** 머리글 ⋮ 메뉴의 맨 아래에 더할 항목. 메뉴를 열 때마다 부르고, 적으면 모든 컬럼에 ⋮가 나온다 */
  headMenu?: (column: CombGridColumn<R>) => HeadMenuItem<R>[]
  /**
   * 툴바의 [컬럼] 버튼이 여는 것 (기본 true = 머리글 밑의 작은 표): 컬럼으로 이동, 숨기고 꺼내기, 드래그로 순서 바꾸기.
   * false면 설정 창의 컬럼 화면을 연다. 카드 보기에서는 늘 설정 창
   */
  columnMap?: boolean
  /**
   * 머리글 ⋮ 메뉴에서 고정하기 (기본 false): "오른쪽 고정"과 "오른쪽 고정 풀기". 머리글 핀을 끈 표(headPin: false)에는 "왼쪽부터 여기까지 고정"도 나온다.
   * freezable이 꺼져 있으면 나오지 않는다
   */
  freezeMenu?: boolean
  /** 사용자 설정이 없을 때 고정할 컬럼 수 (기본 0) */
  defaultFreeze?: number
  /**
   * 사용자 설정이 없을 때 위에 고정할 행 수 (기본 0). 행 고정은 표 왼쪽 끝 손잡이를 위아래로 끌어 사용자가 정한다(freezable과 같이 켜고 끔).
   * 표 안 세로 스크롤(height·maxHeight)일 때만 동작한다 (가상 스크롤 중에는 꺼짐)
   */
  defaultFreezeRows?: number

  /** 머리글 오른쪽 끝을 끌어 너비 바꾸기 (기본 true). 바꾼 너비는 사용자 설정에 저장된다. 두 번 누르면(손가락은 두 번 탭) 내용에 맞춤 */
  resizable?: boolean
  /** 내용에 맞춤의 최대 너비 px (기본 600). 더 긴 값은 칸에서 줄여 보인다. 칸마다 다르게는 칸의 maxFitWidth */
  maxFitWidth?: number
  /**
   * 떠 있는 머리글 (기본 true): 페이지 스크롤 표에서 머리글이 화면 위로 사라지면 화면 위(stickyTop)에 붙어 따라온다.
   * 진짜 머리글을 옮기므로 정렬·폭 바꾸기·끌어 옮기기·거르기가 그대로 된다. 표 안 세로 스크롤(height·maxHeight)은 원래 붙어 있음.
   * 사용자는 setFloatingHeader로 끌 수 있다(설정에 저장)
   */
  floatingHeader?: boolean
  /** 떠 있는 가로 스크롤바 (기본 true): 표 아래쪽이 화면 밖이면 화면 맨 아래에 가로 스크롤바가 붙어 따라다닌다 */
  floatingScrollbar?: boolean
  /**
   * 개발자 기본 테마 이름 (basic·gray·nature·warm·navy·vivid 또는 themes에 더한 이름). 없으면 CSS(호스트 테마·colors 옵션) 그대로.
   * 사용자가 설정 창에서 고른 테마가 이긴다
   */
  theme?: string
  /** 테마 목록 바꾸기·더하기 (브랜드 색 등). 기본은 6개 */
  themes?: GridTheme[]
  /**
   * 개발자가 정한 보기 설정 (글자 크기·행 높이·긴 글자·한 줄로 보기 등 아무 항목이나).
   * 사용자가 이 표에서 고른 값 → 사용자의 기본값 → 이 값 → 그리드 기본값 순서로 쓴다
   */
  defaultAppearance?: Partial<Omit<Appearance, 'v' | 'locale'>>
  /** 같은 값 합치기(mergeSame 칸)를 처음에 켤지 (기본 true). false면 사용자가 설정에서 켠다 */
  defaultMerge?: boolean
  /**
   * 사용자가 같은 값 합치기를 컬럼마다, 또 표 전체로 켜고 끌 수 있는지 (기본 true). 한 컬럼만 막으려면 컬럼의 mergeable: false.
   * false면 설정 창에 합치기가 안 나오고, 전에 바꿔 둔 것도 mergeSame과 defaultMerge대로 보인다(setMerge도 듣지 않음)
   */
  columnMerge?: boolean
  /**
   * 사용자의 기본값과 세팅 목록을 나누는 묶음 이름. 기본은 그 사용자의 모든 CombGrid가 같이 쓴다.
   * 성격이 다른 화면(입력 화면은 선명하게 등)을 나눌 때만 준다
   */
  appearanceGroup?: string
  /**
   * 사용자의 기본값과 세팅 목록을 둘 서버 저장소 (없으면 이 브라우저 localStorage만). 있으면 서버가 원본, localStorage는 빠른 사본.
   * noSettingsStore = 저장하지 않음 (이 페이지에서만). settings가 false거나 noSettingsStore면 이것이 기본
   */
  appearanceStore?: SettingsStore
  /** 설정 창의 보기 탭을 보일지 (기본 true) */
  appearanceSettings?: boolean
  /** 붙일 플러그인 (예: `sheet()` from 'comb-grid/sheet'). 나중에 넘기면 새 이름만 더 붙고, 이미 붙은 것은 그대로 */
  plugins?: CombGridPlugin<R>[]
  /** 떠 있는 머리글이 붙을 화면 위 여백 px (사이트 위 메뉴줄 높이, 기본 0). 화면 폭마다 메뉴줄이 다르면 함수로 (스크롤할 때마다 부름) */
  stickyTop?: number | (() => number)
  /**
   * 머리글을 끌어 컬럼 순서 바꾸기 (기본 true, saveColumns: 'width'면 꺼짐: 순서를 저장하지 않으므로).
   * 고정 컬럼 안으로 놓으면 그 컬럼도 고정, 고정 컬럼을 밖으로 빼면 고정이 풀린다 (고정 수가 하나 늘고 준다).
   * 바뀐 순서는 사용자 설정에 저장된다. Esc = 취소
   */
  columnMove?: boolean
  /**
   * 묶음(group) 칸 옮기기 규칙: 'group'(기본) = 묶음 칸은 자기 묶음 안에서만, 묶음 없는 칸은 묶음 가운데에 못 끼움 (묶음 이름이 두 군데 생기지 않게).
   * 'free' = 자유롭게 (묶음이 쪼개져 보일 수 있음)
   */
  groupMove?: 'group' | 'free'
  /**
   * 설정 창 "컬럼"에서 사용자가 컬럼이나 안쪽 묶음을 다른 묶음으로 옮길 수 있는지 (기본 true, 묶음이 있는 표에만 체크가 나온다).
   * false면 체크가 없고, 전에 옮겨 둔 것도 개발자가 정한 묶음으로 보인다. 표 머리글을 끌 때는 늘 groupMove를 따른다
   */
  columnRegroup?: boolean
  /**
   * 설정 창 "컬럼"에서 사용자가 컬럼마다 굵게·기울임·글자색·글자 위치·쉼표·합계 줄을 바꿀 수 있는지 (기본 true).
   * false면 고르는 칸이 없고, 전에 바꿔 둔 것도 개발자가 정한 대로 보인다
   */
  columnFormat?: boolean
  /**
   * 사용자 설정에서 컬럼을 어디까지 따를지. all(기본) = 순서·보이기·너비, width = 너비만 (순서·보이기는 늘 정의대로).
   * 컬럼 고르기 창을 쓰지 않고 화면에 따라 컬럼이 늘고 주는 표(권한별 컬럼 등)는 width로: 나중에 생긴 컬럼이 숨김으로 붙지 않는다.
   * width면 좁은 화면 보기(표·카드)도 설정에서 읽지 않는다: defaultView·onViewChange로 호스트가 기억
   */
  saveColumns?: 'all' | 'width'

  sortMode?: SortMode
  /**
   * 칸마다 sortable을 안 줬을 때의 기본값. 없으면 정렬 방식에 따라 page·client = true, server = false.
   * 서버가 모든 칸 정렬을 받으면 true (칸의 sortable이 이긴다)
   */
  sortable?: boolean
  /** Shift+누름으로 여러 컬럼 정렬 (기본 false). 서버 정렬이면 sort 배열이 여러 개로 넘어간다 */
  multiSort?: boolean
  /** 정렬과 상관없이 맨 위에 둘 행 (상단 고정 글). page·client 정렬에서 쓴다 — 서버 정렬은 서버가 맞춰 보낸다 */
  isPinned?: (row: R) => boolean
  /** 정렬과 상관없이 맨 아래에 둘 행 ("기타" 줄 등). 트리면 같은 부모 안에서 맨 아래. page·client 정렬에서 쓴다. isPinned와 달리 거르기·합계에는 보통 행처럼 들어간다 */
  isLast?: (row: R) => boolean
  /** 제어형 정렬. 넘기면 그대로 보여 준다. 안 넘기면 그리드가 들고 있는다 */
  sort?: SortItem[]
  /** 제어형이 아닐 때 처음 정렬 */
  defaultSort?: SortItem[]

  /**
   * 설정 저장소: 'local'(기본, localStorage), false(저장 안 함), 또는 직접 만든 저장소
   * settingsId가 없으면 저장하지 않는다
   */
  settings?: 'local' | false | SettingsStore
  /** 설정 저장 이름. 표마다 다르게 준다 (예: 'app.notice'). 한 화면의 표 둘이 같은 이름을 쓰면 나중에 저장한 표가 앞의 설정을 덮어쓴다 */
  settingsId?: string
  /** 정렬 상태도 설정에 기억할지 (기본 false) */
  rememberSort?: boolean

  /** 제어형 선택 (행 키 목록). 넘기면 그대로 보여 주고, 바뀔 때 selectionChange만 낸다 */
  selected?: string[]
  /** 제어형이 아닐 때 처음 선택 */
  defaultSelected?: string[]
  /** 이 행을 선택할 수 있는지 (예: 내 글만 지우기). 못 하면 칸이 흐려지고 전체 선택에서도 빠진다 */
  isSelectable?: (row: R) => boolean
  /** 행을 누르면 선택도 바꿀지 (기본 false — 게시판은 행 누름 = 글 열기) */
  selectOnRowClick?: boolean
  /**
   * 선택 방식. 없으면: 선택 칸(check·radio)이 있으면 행 선택, 칸 끌기 범위는 늘 됨.
   * - 'none': 게시판. 누름 = 글 열기(rowClick), 선택 없음. rowHref가 있으면 Ctrl+누름·가운데 단추 = 새 탭
   * - 'row': 누르면 그 행 하나 선택 (라디오 칸은 있어도 없어도 됨)
   * - 'rows': 누름 = 그 행만, Ctrl+누름 = 더하기·빼기, Shift+누름 = 범위 (탐색기와 같음). 체크 칸이 있으면 같이 움직임.
   *   선택한 행이 있고 칸 범위가 한 칸뿐이면 Ctrl+C = 선택한 행 전체
   * - 'cell': 누른 칸만 (끌어도 범위 안 생김)
   * - 'cells': 끌기·Shift+누름 범위 (엑셀식, 지금 기본)
   * 선택 칸과 어긋나면(예: radio 칸 + 'rows') 이 옵션이 이긴다
   */
  select?: 'none' | 'row' | 'rows' | 'cell' | 'cells'
  /**
   * 행 주소 (게시판 글 주소 등). 주면 행이 링크처럼: Ctrl(⌘)+누름·가운데 단추 = 새 탭에서 열기,
   * 그냥 누름은 onRowClick이 있으면 그것, 없으면 이 주소로 이동
   */
  rowHref?: (row: R) => string | undefined
  /**
   * rows가 바뀌어도 이전 선택을 남길지 (기본 false: 새 rows에 없는 키는 빠진다).
   * 서버 페이지를 넘기며 여러 페이지에서 고르려면 true (제어형이 아닐 때만 뜻이 있다)
   */
  keepSelection?: boolean

  /** 화면 문구 바꾸기 (일부만 넘겨도 된다). 언어 파일 위에 덮는다 */
  texts?: Partial<CombGridTexts>
  /** 이 표만 다른 언어 문구로 ('en'). 보통은 비워 두고 페이지 언어(CombGrid.setLocale)를 따른다. 숫자 모양·정렬은 페이지 언어 */
  locale?: string
  /** 보기 탭에 언어 고르기 (기본 true). 사이트 언어에 연동했으면 CombGrid.linkLocale */
  localePicker?: boolean

  tableClassName?: string
  rowClassName?: (row: R) => string | undefined
  emptyText?: string
  emptyClassName?: string
  /**
   * 목록을 불러오는 중 (기본 false). 행이 없으면 회색 줄, 있으면 행을 흐리게 두고 도는 표시. 금방 끝나면 아무것도 안 보인다.
   * 켠 동안에는 "데이터 없음" 문구가 나오지 않는다. 메서드로는 setLoading()
   */
  loading?: boolean

  /**
   * 카드 보기 (휴대폰): 그리드 폭이 이 값(px)보다 좁으면 표 대신 카드로 그린다. true = 600, 기본 꺼짐.
   * 카드에서 고칠 수 있는 행을 누르면 아래에서 편집 창이 올라온다.
   * 좁을 때 위에 [표로 보기]/[카드로 보기] 단추가 나온다: 사용자가 고른 것은 설정(view)에 저장 (setView)
   */
  cardView?: boolean | number
  /**
   * 카드를 누르면 모든 칸을 "이름: 값"으로 보여 주는 자세히 창 (읽기 전용).
   * 기본: 행 누름(onRowClick·rowHref·rowClick 이벤트)이 없으면 켬 — 카드에 다 못 보인 칸을 볼 수 있게. false = 끔
   */
  cardDetail?: boolean
  /** 좁은 화면에서 처음 볼 모양 (사용자 설정 view가 있으면 그것). 설정을 저장하지 않는 그리드는 이것과 onViewChange로 호스트가 기억한다 */
  defaultView?: GridView

  /**
   * 가상 스크롤: 보이는 행(위아래 여유 포함)만 그린다. 표 안 세로 스크롤(height·maxHeight)이 있을 때만 켜진다.
   * 기본: 200행 이상이면 켬. 숫자 = 켜는 행 수, false = 끔 (행 높이가 크게 다른 표 등)
   */
  virtual?: boolean | number

  /** 편집 끄기 (컬럼 editable이 있어도 읽기 전용, 기본 false) */
  readOnly?: boolean
  /**
   * 새 행 만들기 (붙여넣기로 행이 모자랄 때·addRow). 행 키는 겹치지 않게 만들거나 비워 둔다(null).
   * 비워 두면 그리드 안에서만 임시 키로 구분하고 행의 값은 그대로 둔다.
   * 없으면 rowKey가 필드 이름일 때 { [rowKey]: 'new-1' } 모양으로 만든다
   */
  createRow?: () => R
  /** 바뀐 행 표시 (추가 = 초록, 수정 = 주황 줄, 기본 false). 새 글 입력처럼 전부 새 행이면 끈다 */
  trackChanges?: boolean
  /**
   * 불러올 때마다 바꾸는 값 (조회 번호 등). 바뀌면 지금 rows를 새로 불러온 것으로 보고 바뀐 행 비교 기준·되돌리기를 새로 잡는다.
   * 안 바뀌면 rows를 새 배열로 줘도(편집 결과를 가공해 돌려줌) 비교 기준은 그대로다. 메서드로는 setRows(rows, { reset: true })
   */
  rowsVersion?: unknown
  onRowsChange?: (rows: R[], reason: RowsChangeReason) => void
  /**
   * 행을 지우자마자 알린다: 지울 때마다 서버에서도 바로 지우는 화면용. 저장 버튼으로 한꺼번에 지우는 화면은 쓰지 않고 getChangeList()의 removed를 본다.
   * false를 돌려주거나 오류를 던지면(Promise도 됨) 지운 행을 제자리에 되살리고 알림을 보인다.
   * 그 밖이면 지운 것으로 끝나, 되돌리기(Ctrl+Z)로 되살아나지 않고 getChangeList()에도 나오지 않는다. 편집 모드가 켜져 있으면 부르지 않는다
   */
  onRowsRemove?: (rows: RemovedRow<R>[]) => void | boolean | Promise<void | boolean>
  onPaste?: (result: PasteResult) => void
  /** 엑셀 붙여넣기가 이 줄 수 이상이면 미리보기(칸 맞춤·앞 5줄)를 보이고 확인받는다. 기본 100(true도 100), false = 안 보임 (pasteText()는 늘 바로 붙임) */
  pastePreview?: boolean | number

  /** 동작 등록: 컬럼 action 이름·단추 name → 함수 (단추면 event.button에 이름) */
  actions?: Record<string, (event: ActionEvent<R>) => void>
  /** 이 그리드에서만 쓸 컬럼 타입 (같은 이름이면 defineColumnType으로 등록한 것보다 먼저) */
  columnTypes?: Record<string, ColumnTypeDefinition<R>>
  onButtonClick?: (event: CombGridEvents<R>['buttonClick']) => void
  /** 이미지 올리기가 나아감. 올리는 중에 저장을 막으려면 grid.isUploading() 또는 validate() */
  onUpload?: (event: UploadEvent) => void

  onSortChange?: (sort: SortItem[]) => void
  onRowClick?: (row: R, rowKey: string, event: ActivateEvent) => void
  onCellClick?: (event: CombGridEvents<R>['cellClick']) => void
  onCellDblClick?: (event: CombGridEvents<R>['cellDblClick']) => void
  onRowDblClick?: (row: R, rowKey: string, event: MouseEvent) => void
  onCellEditStart?: (event: CombGridEvents<R>['cellEditStart']) => void
  onCellEditEnd?: (event: CombGridEvents<R>['cellEditEnd']) => void
  onCellChange?: (changes: CellChange<R>[], reason: RowsChangeReason) => void
  onCellKeyDown?: (event: KeyboardEvent, cell: CellAddress | null) => void
  onCellCopy?: (event: CopyEvent) => void
  onColumnResize?: (key: string, width: number | null) => void
  onSettingsChange?: (settings: GridSettings | null) => void
  onSelectionChange?: (keys: string[], rows: R[]) => void
  onFreezeChange?: (count: number) => void
  onFreezeRowsChange?: (count: number) => void
  onPageChange?: (page: number, pageSize: number) => void
  onFilterChange?: (filters: GridFilters) => void
  onSearchChange?: (text: string) => void
  /**
   * 사용자 표시 (기본 true): 행을 고르고 Ctrl+5(엑셀 취소선) = 취소선 긋기·지우기. 글자에 줄 + 조금 흐리게, 정렬·검색·복사는 그대로.
   * 사용자 설정과 같은 저장소에 행 키로 저장 (쪽을 넘기거나 정렬해도 그 줄에 남음)
   */
  marks?: boolean
  /** 취소선이나 색이 바뀜 (자기 DB에 "처리 완료" 등으로 저장할 때) */
  onMarkChange?: (strike: string[], color: Record<string, RowColor>) => void
  /**
   * 트리 (부모-자식 행). 주면 켜진다: 트리 칸에 ▸/▾(누르거나 ←→로 접고 펼침)·들여쓰기, 정렬은 같은 부모 안에서만,
   * 거르기에 걸린 자식이 있으면 부모도 보이고, 쪽 넘김은 맨 위 행 기준(자식은 부모와 같은 쪽). 보기 설정에서 "트리로 보기"를 끄면 평평하게
   */
  tree?: TreeOptions<R>
  onTreeViewChange?: (view: TreeView) => void
  onColumnMove?: (event: { key: string; order: string[]; freeze: number }) => void
  onViewChange?: (view: GridView) => void
  /** 그린 뒤마다 (React 부품이 포털을 붙일 때 쓴다) */
  onRender?: () => void
}
