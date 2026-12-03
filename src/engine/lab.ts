interface LabResponse {
  freeResponse: string
  elapsedSeconds: number
}

interface LabBadgeMetrics {
  validCount: number
  useIntentPercent: number
}

export const labBadgeThresholds = {
  validCount: 30,
  useIntentPercent: 50,
} as const

export function isValidLabResponse({ freeResponse, elapsedSeconds }: LabResponse) {
  const characterCount = Array.from(freeResponse.trim().normalize()).length
  return characterCount >= 10 && Number.isFinite(elapsedSeconds) && elapsedSeconds >= 30
}

export function qualifiesForLabBadge({ validCount, useIntentPercent }: LabBadgeMetrics) {
  return validCount >= labBadgeThresholds.validCount && useIntentPercent >= labBadgeThresholds.useIntentPercent
}

const sampleResult = {
  title: '미니어처 디저트 3종 세트',
  audience: '20~30대 디저트 구매자',
  badgeAudience: '20~30대',
  reportDateLabel: '2026년 11월',
  validCount: 38,
  targetCount: 50,
  useIntentPercent: 68,
  payIntentPercent: 54,
  recommendIntentPercent: 61,
  medianPriceWon: 4_500,
  feedbackSummaries: [
    '사진 찍고 싶은 모양이라 선물용으로 사고 싶다',
    '3개에 1만 원이 넘으면 한 번 먹고 말 것 같다',
  ],
}

export const sampleLabReport = {
  ...sampleResult,
  badgeEligible: qualifiesForLabBadge(sampleResult),
}

export const sampleLabRecruitment = {
  title: 'AI 냉장고 식재료 관리 서비스',
  audience: '30~50대 장보기 담당',
  durationMinutes: 5,
  points: 1_000,
  joinedCount: 38,
  targetCount: 50,
}
