// Daily values from the four supplied, independently normalized Google Trends CSV exports.
export const googleTrendObservations = [
  {
    title: "오븐 없이 만드는 디저트 관련 검색어",
    series: [
      {
        market: "미국",
        geo: "US",
        keyword: "no bake dessert",
        startDate: "2026-10-17",
        endDate: "2026-11-25",
        values: [36, 22, 22, 29, 0, 24, 0, 23, 24, 19, 30, 0, 19, 0, 34, 31, 0, 0, 0, 23, 38, 33, 0, 20, 42, 23, 25, 25, 36, 42, 28, 33, 38, 34, 40, 57, 69, 55, 78, 100],
        sourceUrl: "https://trends.google.com/trends/explore?date=2026-10-17+2026-11-25&geo=US&q=no+bake+dessert",
      },
      {
        market: "한국",
        geo: "KR",
        keyword: "노오븐",
        startDate: "2026-10-17",
        endDate: "2026-11-25",
        values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 100, 0],
        sourceUrl: "https://trends.google.com/trends/explore?date=2026-10-17+2026-11-25&geo=KR&q=%EB%85%B8%EC%98%A4%EB%B8%90",
      },
    ],
  },
  {
    title: "별 모양 트러블 패치 관련 검색어",
    series: [
      {
        market: "일본",
        geo: "JP",
        keyword: "星型ニキビパッチ",
        startDate: "2026-10-17",
        endDate: "2026-11-25",
        values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 56, 40, 42, 0, 42, 41, 0, 100, 44, 49, 81, 43, 45, 0],
        sourceUrl: "https://trends.google.com/trends/explore?date=2026-10-17+2026-11-25&geo=JP&q=%E6%98%9F%E5%9E%8B%E3%83%8B%E3%82%AD%E3%83%93%E3%83%91%E3%83%83%E3%83%81",
      },
      {
        market: "한국",
        geo: "KR",
        keyword: "별 모양 트러블 패치",
        startDate: "2026-10-17",
        endDate: "2026-11-25",
        values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 100, 0, 0, 0],
        sourceUrl: "https://trends.google.com/trends/explore?date=2026-10-17+2026-11-25&geo=KR&q=%EB%B3%84+%EB%AA%A8%EC%96%91+%ED%8A%B8%EB%9F%AC%EB%B8%94+%ED%8C%A8%EC%B9%98",
      },
    ],
  },
]
