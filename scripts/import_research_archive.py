"""Convert the uploaded research and Google Trends CSVs into typed, versioned JSON.

Run from the repository root with `python3 scripts/import_research_archive.py /path/to/attachments`.
The input directory may contain nested subdirectories. Original files are left unchanged.
"""

import argparse
import csv
import hashlib
import json
from decimal import Decimal
from pathlib import Path


ARCHIVE_VERSION = 1
ARCHIVE_PATH = f"/data/archive-v{ARCHIVE_VERSION}"
RESEARCH_DATE = "2026-11-26"

RESEARCH_DATASETS = [
    {
        "id": "current-trends", "fileName": "current_trends.csv", "title": "현재 트렌드 후보",
        "status": "관측 후보", "source": "첨부 리서치 · 자료별 공개 출처",
        "note": "해외 관측과 국내 활용 가설을 구분해요. 국내 신호 미수집은 미확산을 뜻하지 않아요.",
        "titleKey": "name_ko", "summaryKeys": ["observed_market", "signal_status", "evidence_fact"],
        "numbers": ["metric_value", "korea_landing_score"], "lists": ["uses", "source_ids"],
        "references": {"related_historical_id": "historical-trends", "source_ids": "extension-sources"},
    },
    {
        "id": "historical-trends", "fileName": "historical_trends.csv", "title": "과거 트렌드 사례",
        "status": "검증 단계 혼재", "source": "첨부 리서치 · 과거 사례 출처표",
        "note": "최초·급상승 날짜의 정밀도를 유지해요. 확산 결과는 잠정 라벨이며 행별 미확인 항목을 볼 수 있어요.",
        "titleKey": "name_ko", "summaryKeys": ["origin_region", "review_status", "korea_outcome_code"],
        "numbers": ["lag_months", "korea_duration_months"],
        "lists": ["search_keywords", "source_ids", "source_urls", "source_publication_dates"],
        "references": {"source_ids": "source-index"},
    },
    {
        "id": "viral-cases", "fileName": "viral_cases.csv", "title": "바이럴 캠페인 사례",
        "status": "공개 출처 보고", "source": "첨부 리서치 · 브랜드·플랫폼·매체",
        "note": "기업·플랫폼이 보고한 성과와 수상 이력을 보존해요. 비용과 유료 확산 여부는 확인된 경우에 표시해요.",
        "titleKey": "title", "summaryKeys": ["brand", "campaign_market", "campaign_period", "paid_status"],
        "numbers": ["primary_value", "budget_amount"], "lists": ["source_ids"],
        "references": {"source_ids": "extension-sources"},
    },
    {
        "id": "trend-keywords", "fileName": "trend_keywords.csv", "title": "시계열 검색어 후보",
        "status": "수집 후보", "source": "첨부 리서치 · 검색어 표",
        "note": "검색어의 검증 상태와 지역 힌트를 보존해요. 행에는 해당 검색어의 실제 검색량이 포함되지 않아요.",
        "titleKey": "keyword", "summaryKeys": ["language", "geo_hint", "validation_status"],
        "references": {"trend_id": "historical-trends"},
    },
    {
        "id": "source-index", "fileName": "sources.csv", "title": "과거 사례 출처",
        "status": "출처 연결", "source": "첨부 리서치 · 기본 출처 표",
        "note": "자료의 발행 정밀도, 확인 방법, 뒷받침하는 사실을 함께 표시해요.",
        "titleKey": "publisher", "summaryKeys": ["publication_date", "supported_fact"],
        "references": {"trend_id": "historical-trends"},
    },
    {
        "id": "extension-sources", "fileName": "extension_sources.csv", "title": "확장 리서치 출처",
        "status": "출처 연결", "source": "첨부 리서치 · 확장 출처 표",
        "note": "같은 URL을 사용한 경우에도 연결된 후보와 뒷받침하는 사실을 행별로 유지해요.",
        "titleKey": "publisher", "summaryKeys": ["publication_date", "supported_fact"],
        "references": {"entity_id": "research-entity"},
    },
    {
        "id": "research-timeseries", "fileName": "trend_timeseries.csv", "title": "수집된 연구 시계열",
        "status": "출처별 관측", "source": "첨부 리서치 · 발행자별 시계열",
        "note": "공급자, 기간, 단위, 정규화와 원문 링크를 함께 표시해요. 다른 시계열의 수치는 합산하거나 직접 비교하지 않아요.",
        "titleKey": "keyword_or_group", "summaryKeys": ["geo", "period", "value", "unit"],
        "numbers": ["value"], "references": {"trend_id": "historical-trends", "source_id": "extension-sources"},
    },
    {
        "id": "collection-queue", "fileName": "timeseries_collection_queue.csv", "title": "시계열 수집 대기 목록",
        "status": "미수집", "source": "첨부 리서치 · 수집 요청 계획",
        "note": "요청 링크와 희망 기간만 담은 계획이에요. 내보내기가 확인된 관측값은 수집된 연구 시계열에서 확인할 수 있어요.",
        "titleKey": "keyword", "summaryKeys": ["geo", "status", "start_date", "end_date"],
        "references": {"trend_id": "research-entity", "keyword_id": "trend-keywords"},
    },
]

TRENDING_EXPORTS = [
    ("KR", "한국", "2227"), ("US", "미국", "2227"), ("JP", "일본", "2227"),
    ("TW", "대만", "2229"), ("AU", "호주", "2228"), ("TH", "태국", "2228"),
    ("ID", "인도네시아", "2228"), ("DE", "독일", "2228"), ("GB", "영국", "2228"), ("FR", "프랑스", "2228"),
]

EXPLORE_EXPORTS = [
    ("no-bake-us", "노베이크 디저트_미국.csv", "미국 · 노베이크 디저트", "US"),
    ("nooven-kr", "노오븐_한국.csv", "한국 · 노오븐", "KR"),
    ("star-patch-jp", "별 모양 트러블 패치_일본.csv", "일본 · 별 모양 트러블 패치", "JP"),
    ("star-patch-kr", "별 모양 트러블 패치_한국.csv", "한국 · 별 모양 트러블 패치", "KR"),
]

BOOLEAN_FIELDS = {"rank_eligible", "model_training_eligible", "independent_validation"}
INTERNAL_KEYS = {"numbers", "lists", "references"}


def find_input(root, filename):
    candidates = sorted(root.rglob(filename))
    if not candidates:
        raise FileNotFoundError(filename)
    original = candidates[0].read_bytes()
    if any(candidate.read_bytes() != original for candidate in candidates[1:]):
        raise ValueError(f"Multiple distinct inputs named {filename}")
    return candidates[0], original


def parse_cell(header, value, config):
    if value == "":
        return None
    if header in BOOLEAN_FIELDS:
        if value not in {"true", "false"}:
            raise ValueError(f"Invalid boolean: {header} in {config['fileName']}")
        return value == "true"
    if header in config.get("numbers", ()):
        if value == "<1" and config["category"] == "explore":
            return value
        number = Decimal(value)
        if not number.is_finite():
            raise ValueError(f"Invalid number: {header} in {config['fileName']}")
        return int(number) if number == number.to_integral() else float(number)
    if header in config.get("lists", ()):
        return value.split(";")
    return value


def configs():
    yield from ({"category": "research", "sourceDate": RESEARCH_DATE, **config} for config in RESEARCH_DATASETS)

    for geo, country, time in TRENDING_EXPORTS:
        yield {
            "id": f"trending-now-{geo.lower()}", "fileName": f"trending_{geo}_1d_20261126-{time}.csv",
            "category": "trending-now", "title": f"{country} · 24시간 인기 검색어", "market": geo,
            "status": "과거 스냅샷", "source": "Google Trends Trending Now",
            "sourceDate": f"{RESEARCH_DATE} {time[:2]}:{time[2:]}",
            "note": "첨부 당시 최근 24시간의 검색어예요. ‘+’가 있는 검색량은 원본에 표시된 하한값이에요.",
            "titleKey": "트렌드", "summaryKeys": ["검색량", "시작일", "종료"],
        }

    for dataset_id, filename, title, geo in EXPLORE_EXPORTS:
        yield {
            "id": f"explore-{dataset_id}", "fileName": filename, "category": "explore", "title": title,
            "market": geo, "status": "기간별 관측", "source": "Google Trends Explore",
            "sourceDate": "2026-10-17 ~ 2026-11-25",
            "note": "검색어·시장·기간별로 정규화한 0~100 상대 지수예요. 각 파일의 지수는 독립 기준이에요.",
            "titleKey": "일", "summaryKeys": [],
        }


def import_dataset(input_directory, output_directory, config):
    path, original = find_input(input_directory, config["fileName"])
    with path.open(encoding="utf-8-sig", newline="") as stream:
        rows = list(csv.reader(stream))

    header_offset = 2 if config["category"] == "explore" else 0
    columns = rows[header_offset]
    raw_rows = rows[header_offset + 1 :]
    if len(columns) != len(set(columns)):
        raise ValueError(f"Duplicate columns in {path.name}")
    if not raw_rows or any(len(row) != len(columns) for row in raw_rows):
        raise ValueError(f"Invalid row width or empty table in {path.name}")

    if config["category"] == "explore":
        config = {**config, "summaryKeys": [columns[1]], "numbers": [columns[1]]}

    normalized_rows = [[parse_cell(header, value, config) for header, value in zip(columns, row)] for row in raw_rows]
    destination = f"{config['id']}.json"
    metadata = {key: value for key, value in config.items() if key not in INTERNAL_KEYS}
    metadata.update(url=f"{ARCHIVE_PATH}/{destination}", rowCount=len(normalized_rows))
    dataset = {
        "metadata": metadata,
        "columns": columns,
        "rows": normalized_rows,
        "references": config.get("references", {}),
        "originalSha256": hashlib.sha256(original).hexdigest(),
        "preamble": rows[:header_offset],
    }
    output = output_directory / destination
    output.write_text(json.dumps(dataset, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    if json.loads(output.read_text(encoding="utf-8"))["rows"] != normalized_rows:
        raise ValueError(f"Round-trip mismatch in {output.name}")
    print(f"{path.name}: {len(raw_rows)} rows → {output.name}")
    return metadata


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1] / "public" / ARCHIVE_PATH.lstrip("/"))
    args = parser.parse_args()

    args.output.mkdir(parents=True, exist_ok=True)
    datasets = [import_dataset(args.input, args.output, config) for config in configs()]
    manifest = {"version": ARCHIVE_VERSION, "rowCount": sum(dataset["rowCount"] for dataset in datasets), "datasets": datasets}
    (args.output / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Archive: {len(datasets)} datasets and {manifest['rowCount']} rows")


if __name__ == "__main__":
    main()
