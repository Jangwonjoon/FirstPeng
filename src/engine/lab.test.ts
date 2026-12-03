import { describe, expect, it } from 'vitest'
import { isValidLabResponse, qualifiesForLabBadge, sampleLabReport } from './lab'

describe('검증 LAB 엔진', () => {
  it('T16 · 유효 응답이 29명이면 써볼 의향이 높아도 배지를 주지 않아요', () => {
    expect(qualifiesForLabBadge({ validCount: 29, useIntentPercent: 68 })).toBe(false)
  })

  it('유효 응답 30명과 써볼 의향 50%를 모두 충족하면 배지를 줘요', () => {
    expect(qualifiesForLabBadge({ validCount: 30, useIntentPercent: 50 })).toBe(true)
    expect(qualifiesForLabBadge({ validCount: 38, useIntentPercent: 49 })).toBe(false)
    expect(sampleLabReport.badgeEligible).toBe(true)
  })

  it('T17 · 자유 응답이 9자이거나 30초 미만이면 유효 응답이 아니에요', () => {
    expect(isValidLabResponse({ freeResponse: '가나다라마바사아자', elapsedSeconds: 30 })).toBe(false)
    expect(isValidLabResponse({ freeResponse: '  가나다라마바사아자  ', elapsedSeconds: 30 })).toBe(false)
    expect(isValidLabResponse({ freeResponse: '가나다라마바사아자차', elapsedSeconds: 25 })).toBe(false)
    expect(isValidLabResponse({ freeResponse: '가나다라마바사아자차', elapsedSeconds: 30 })).toBe(true)
  })
})
