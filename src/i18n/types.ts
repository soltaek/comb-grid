import type { CombGridTexts } from '../core/types.js'
import type { ColorName, SortColorName } from '../core/appearance.js'

/**
 * 언어 파일 하나 = 그 언어에 필요한 모든 값.
 * 새 언어는 이 꼴의 파일 하나를 만들어 `CombGrid.addLocale()`로 등록한다 (빠진 칸은 영어로 채움)
 */
export interface CombGridLocale {
  /** 언어 코드: ko, en, zh … */
  code: string
  /** 언어 이름 (그 언어로: 한국어, English, 中文) */
  name: string
  /** 숫자 모양·글자 정렬에 쓰는 Intl 언어 코드 (ko-KR, en-US, zh-CN) */
  intl: string
  /** 화면 문구 전부 (입력 검사 메시지 포함) */
  texts: CombGridTexts
  /** 기본 테마 이름 → 보일 이름 (basic, gray, nature, warm, navy, vivid). 개발자 테마는 자기 label 그대로 */
  themes: Record<string, string>
  /** 보기 설정 색 칸 이름 */
  colors: Record<ColorName, string>
  /** 정렬 표시 색 이름 */
  sortColors: Record<SortColorName, string>
  /** 글꼴 고르기 후보 (이 PC에 깔린 것만 보인다) */
  fonts: { name: string; value: string }[]
  /** 엑셀 파일 기본 글꼴 (charset: 엑셀 문자 집합 번호, 한국어 129 · 중국어 간체 134 · 그 밖 0) */
  excelFont: { name: string; charset: number }
  /** 예/아니요 칸에 붙여 넣을 때 "예"로·"아니요"로 알아들을 낱말 (영어 yes/no·true/false·1/0은 늘 알아듣는다) */
  yes: string[]
  no: string[]
}

/** 남이 만든 언어 파일: 빠진 것은 영어로 채운다 */
export type CombGridLocaleInput = Pick<CombGridLocale, 'code' | 'name'> & Partial<Omit<CombGridLocale, 'code' | 'name' | 'texts' | 'colors' | 'sortColors'>> & {
  texts?: Partial<CombGridTexts>
  colors?: Partial<Record<ColorName, string>>
  sortColors?: Partial<Record<SortColorName, string>>
}
