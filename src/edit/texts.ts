/** 편집 모드의 문구 (edit({ texts })로 일부만 바꿀 수 있다) */
export interface EditModeTexts {
  /** 편집 모드를 켜고 끄는 버튼 */
  mode: string
  save: string
  saving: string
  cancel: string
  /** 바뀐 것이 있는데 편집 모드를 끌 때. {n} = 바뀐 행 수 */
  stopAsk: string
  /** 바뀐 것이 있는데 [취소]를 눌렀을 때. {n} = 바뀐 행 수 */
  cancelAsk: string
  /** 더한 컬럼도 바뀌었을 때 (두 물음 모두) */
  columnsAsk: string
  discard: string
  keep: string
  saveFailed: string
  addRow: string
  addColumn: string
  /** 추가한 행이 필터나 검색에 걸러져 보이지 않을 때 */
  rowHidden: string
  /** 행 번호 메뉴 */
  rowAdd: string
  rowDuplicate: string
  /** {n} = 행 수 */
  rowRemove: string
  /** 긴 입력창. {row} = 행 번호, {name} = 컬럼 이름 */
  lineName: string
  lineLabel: string
  lineOpen: string
  lineClose: string
  columnAddRight: string
  columnRename: string
  columnRemove: string
  /** {name} = 컬럼 이름, {n} = 값이 있는 행 수 */
  columnRemoveAsk: string
  columnName: string
  columnType: string
  typeText: string
  typeNumber: string
  typeDate: string
  typeCheck: string
  nameEmpty: string
  nameUsed: string
  addOk: string
  renameOk: string
  formCancel: string
}

const TEXTS: Record<string, EditModeTexts> = {
  ko: {
    mode: '편집 모드', save: '저장', saving: '저장 중…', cancel: '취소',
    stopAsk: '저장하지 않은 행이 {n}개 있습니다. 저장할까요?',
    cancelAsk: '바뀐 행 {n}개를 저장하지 않고 되돌릴까요?',
    columnsAsk: '바뀐 컬럼과 고친 내용을 아직 저장하지 않았습니다. 어떻게 할까요?',
    discard: '버리기', keep: '계속 편집',
    saveFailed: '저장하지 못했습니다. 고친 내용은 그대로 있습니다',
    addRow: '행 추가', addColumn: '컬럼 추가',
    rowHidden: '추가한 행은 필터나 검색에 맞지 않아 보이지 않습니다',
    rowAdd: '아래에 행 추가', rowDuplicate: '행 복제', rowRemove: '행 삭제 ({n}행)',
    lineName: '{row}행 · {name}', lineLabel: '셀 내용', lineOpen: '입력창 늘리기', lineClose: '입력창 줄이기',
    columnAddRight: '오른쪽에 컬럼 추가', columnRename: '이름 바꾸기', columnRemove: '컬럼 삭제',
    columnRemoveAsk: "'{name}' 컬럼을 삭제할까요?\n{n}행에 적은 값도 보이지 않게 됩니다.",
    columnName: '이름', columnType: '종류', typeText: '글자', typeNumber: '숫자', typeDate: '날짜', typeCheck: '체크박스',
    nameEmpty: '이름을 적으세요', nameUsed: '같은 이름의 컬럼이 있습니다', addOk: '추가', renameOk: '바꾸기', formCancel: '취소',
  },
  en: {
    mode: 'Edit mode', save: 'Save', saving: 'Saving…', cancel: 'Cancel',
    stopAsk: 'Unsaved rows: {n}. Save them?',
    cancelAsk: 'Undo the changes without saving? Changed rows: {n}',
    columnsAsk: 'The changed columns and edits are not saved yet. What do you want to do?',
    discard: 'Discard', keep: 'Keep editing',
    saveFailed: 'Could not save. Your changes are still here',
    addRow: 'Add row', addColumn: 'Add column',
    rowHidden: 'The new row is hidden by the current filter or search',
    rowAdd: 'Add a row below', rowDuplicate: 'Duplicate', rowRemove: 'Delete rows ({n})',
    lineName: 'Row {row} · {name}', lineLabel: 'Cell contents', lineOpen: 'Expand the input', lineClose: 'Collapse the input',
    columnAddRight: 'Add a column to the right', columnRename: 'Rename', columnRemove: 'Delete column',
    columnRemoveAsk: "Delete the column '{name}'?\nValues in {n} rows will no longer be shown.",
    columnName: 'Name', columnType: 'Type', typeText: 'Text', typeNumber: 'Number', typeDate: 'Date', typeCheck: 'Checkbox',
    nameEmpty: 'Enter a name', nameUsed: 'A column with this name already exists', addOk: 'Add', renameOk: 'Rename', formCancel: 'Cancel',
  },
  zh: {
    mode: '编辑模式', save: '保存', saving: '正在保存…', cancel: '取消',
    stopAsk: '有 {n} 行尚未保存，要保存吗？',
    cancelAsk: '有 {n} 行更改尚未保存，要放弃更改吗？',
    columnsAsk: '已更改的列和修改尚未保存，要如何处理？',
    discard: '放弃更改', keep: '继续编辑',
    saveFailed: '保存失败，更改仍然保留',
    addRow: '添加行', addColumn: '添加列',
    rowHidden: '新行不符合当前筛选或搜索条件，因此未显示',
    rowAdd: '在下方添加行', rowDuplicate: '复制并新增行', rowRemove: '删除行（{n} 行）',
    lineName: '第 {row} 行 · {name}', lineLabel: '单元格内容', lineOpen: '展开输入框', lineClose: '收起输入框',
    columnAddRight: '在右侧添加列', columnRename: '重命名', columnRemove: '删除列',
    columnRemoveAsk: '要删除列“{name}”吗？\n{n} 行中的值将不再显示。',
    columnName: '名称', columnType: '类型', typeText: '文本', typeNumber: '数字', typeDate: '日期', typeCheck: '复选框',
    nameEmpty: '请输入名称', nameUsed: '已有同名的列', addOk: '添加', renameOk: '重命名', formCancel: '取消',
  },
}

/** 그 언어의 문구 (없는 언어는 영어). 언어 등록소를 import하지 않는다: 파일 하나로 묶으면 본체와 따로 놀아 언어가 안 바뀐다 */
export const editTexts = (locale = 'ko'): EditModeTexts => TEXTS[locale.split('-')[0]] ?? TEXTS.en
