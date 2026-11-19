#!/usr/bin/env python3
"""Write the downloadable CSV files from the survey JSON used by the website.

    python3 tools/export_csv.py

Outputs (UTF-8 with BOM so Excel shows Vietnamese correctly):
    data/survey/ckttdd-2026-cap-tinh.csv   one row per province
    data/survey/ckttdd-2026-cap-xa.csv     one row per commune (all 34 provinces)

Run automatically at the end of build_survey.py. Uses only the standard library.
"""
import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GEO = ROOT / "data" / "geo"
SURVEY = ROOT / "data" / "survey"

PROVINCE_COLS = [
    ("bgd_lan_dau", "Bảng giá đất lần đầu năm 2026"),
    ("bgd_tra_cuu", "Phần mềm tra cứu giá đất"),
    ("bgd_dieu_chinh", "QĐ bổ sung, điều chỉnh bảng giá đất năm 2026"),
    ("qh_quyet_dinh", "QĐ phê duyệt quy hoạch"),
    ("qh_thuyet_minh", "Báo cáo thuyết minh quy hoạch"),
    ("qh_ban_do", "Sơ đồ/bản đồ quy hoạch"),
]
COMMUNE_COLS = [
    ("qh_quyet_dinh", "QĐ phê duyệt quy hoạch"),
    ("qh_thuyet_minh", "Báo cáo thuyết minh quy hoạch"),
    ("qh_ban_do", "Bản đồ quy hoạch"),
]


def features(path):
    t = json.loads(path.read_text(encoding="utf-8"))
    return [g["properties"] for g in next(iter(t["objects"].values()))["geometries"]]


def answer(r):
    v = (r or {}).get("v")
    return "Có" if v is True else "Không" if v is False else "Chưa có dữ liệu"


def links(r):
    return "\n".join((r or {}).get("links", []))


def header(cols):
    out = []
    for _, label in cols:
        out += [label, label + " – đường dẫn"]
    return out


def values(rec, cols):
    out = []
    for key, _ in cols:
        r = (rec or {}).get(key)
        out += [answer(r) if rec else "Chưa có dữ liệu", links(r)]
    return out


def main():
    provinces = sorted(features(GEO / "provinces.json"), key=lambda p: p["ma_tinh"])
    prov_data = json.loads((SURVEY / "provinces.json").read_text(encoding="utf-8"))
    updated = prov_data["meta"]["updated"]

    with open(SURVEY / "ckttdd-2026-cap-tinh.csv", "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["Mã tỉnh", "Tỉnh, thành phố", *header(PROVINCE_COLS), "Ngày cập nhật"])
        for p in provinces:
            w.writerow([p["ma_tinh"], p["ten_tinh"], *values(prov_data["items"].get(p["ma_tinh"]), PROVINCE_COLS), updated])

    n = 0
    with open(SURVEY / "ckttdd-2026-cap-xa.csv", "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["Mã tỉnh", "Tỉnh, thành phố", "Mã xã", "Loại", "Xã, phường, đặc khu", *header(COMMUNE_COLS), "Ngày cập nhật", "Cập nhật sau khảo sát (ngày)"])
        for p in provinces:
            items = json.loads((SURVEY / "communes" / f"{p['ma_tinh']}.json").read_text(encoding="utf-8"))["items"]
            for c in sorted(features(GEO / "communes" / f"{p['ma_tinh']}.json"), key=lambda c: c["ma_xa"]):
                rec = items.get(c["ma_xa"])
                w.writerow([p["ma_tinh"], p["ten_tinh"], c["ma_xa"], c["loai"], c["ten_xa"],
                            *values(rec, COMMUNE_COLS), updated, ((rec or {}).get("_update") or {}).get("date", "")])
                n += 1
    print(f"CSV: {len(provinces)} tỉnh, {n} xã -> data/survey/ckttdd-2026-cap-*.csv")


if __name__ == "__main__":
    main()
