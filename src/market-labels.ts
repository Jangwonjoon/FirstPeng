// ISO 3166-1 alpha-2 country codes and US state-level codes used in source metadata.
const countryCodes = new Set(
  ('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF ' +
  'BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG ' +
  'CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC ' +
  'EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL ' +
  'GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN ' +
  'IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA ' +
  'LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN ' +
  'MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP ' +
  'NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO ' +
  'RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV ' +
  'SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG ' +
  'UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW').split(' '),
)

const usStateLabels: Record<string, string> = {
  AK: '알래스카', AL: '앨라배마', AR: '아칸소', AZ: '애리조나',
  CA: '캘리포니아', CO: '콜로라도', CT: '코네티컷', DC: '워싱턴 D.C.',
  DE: '델라웨어', FL: '플로리다', GA: '조지아', HI: '하와이',
  IA: '아이오와', ID: '아이다호', IL: '일리노이', IN: '인디애나',
  KS: '캔자스', KY: '켄터키', LA: '루이지애나', MA: '매사추세츠',
  MD: '메릴랜드', ME: '메인', MI: '미시간', MN: '미네소타',
  MO: '미주리', MS: '미시시피', MT: '몬태나', NC: '노스캐롤라이나',
  ND: '노스다코타', NE: '네브래스카', NH: '뉴햄프셔', NJ: '뉴저지',
  NM: '뉴멕시코', NV: '네바다', NY: '뉴욕', OH: '오하이오',
  OK: '오클라호마', OR: '오리건', PA: '펜실베이니아', RI: '로드아일랜드',
  SC: '사우스캐롤라이나', SD: '사우스다코타', TN: '테네시', TX: '텍사스',
  UT: '유타', VA: '버지니아', VT: '버몬트', WA: '워싱턴',
  WI: '위스콘신', WV: '웨스트버지니아', WY: '와이오밍',
}

const countryNames = new Intl.DisplayNames('ko-KR', { type: 'region', fallback: 'none' })

export function parseObservedMarket(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const code = value.trim().toUpperCase()
  if (countryCodes.has(code)) return code
  return /^US-[A-Z]{2}$/.test(code) && Object.hasOwn(usStateLabels, code.slice(3)) ? code : null
}

export function formatObservedMarket(value: string): string {
  if (value === 'GLOBAL_PLATFORM') return '글로벌 플랫폼'
  if (value === 'UNSPECIFIED_FOREIGN') return '해외 · 지역 미확인'
  const code = parseObservedMarket(value)
  if (code?.startsWith('US-')) return `미국 ${usStateLabels[code.slice(3)]}`
  if (code) return countryNames.of(code) ?? '지역 미확인'
  return /^(?:[A-Z]{2,3}(?:-[A-Z0-9]{1,3})?|[A-Z]+(?:_[A-Z]+)+)$/.test(value) ? '지역 미확인' : value
}
