#!/usr/bin/env python3
"""Build the round-5 survey JSON consumed by the website.

Inputs (either an .xlsx export or a CSV, e.g. the published CSV of the Google
Sheet that receives the Google Form responses):

    python3 round5/tools/build_survey.py \
        --province "path/to/(TỈNH) ....xlsx" \
        --commune  "path/to/(XÃ) ....xlsx"

    # or straight from Google Sheets (File > Share > Publish to web > CSV)
    python3 round5/tools/build_survey.py \
        --province "https://docs.google.com/spreadsheets/d/e/.../pub?gid=0&output=csv" \
        --commune  "https://docs.google.com/spreadsheets/d/e/.../pub?gid=123&output=csv"

Outputs (relative to round5/):
    data/survey/provinces.json          province-level results (34 provinces)
    data/survey/communes/<ma_tinh>.json commune-level results, one file per province
    data/survey/summary.json            per-province commune tallies + metadata
    tools/build-report.txt              matching problems to fix in the source data

Columns are located by the question number at the start of the header
("1.", "2.", ...), and the link column is the column right after each question,
so extra columns from a Google Form export (timestamp, e-mail, ...) are ignored.
When a unit appears more than once, the LAST row wins (latest form response).

Requires: Python 3.9+, openpyxl (only for .xlsx input).
"""
import argparse
import csv
import datetime as dt
import io
import json
import re
import sys
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent  # round5/
GEO = ROOT / "data" / "geo"
OUT = ROOT / "data" / "survey"

# Question number in the source header -> indicator key used by the website.
PROVINCE_QUESTIONS = {
    1: "bgd_lan_dau",      # Bảng giá đất lần đầu năm 2026
    2: "bgd_tra_cuu",      # Phần mềm tra cứu giá đất
    3: "bgd_dieu_chinh",   # QĐ bổ sung, điều chỉnh bảng giá đất 2026
    4: "qh_quyet_dinh",    # QĐ phê duyệt quy hoạch tỉnh / quy hoạch chung
    5: "qh_thuyet_minh",   # Báo cáo thuyết minh quy hoạch
    6: "qh_ban_do",        # Bản đồ / sơ đồ quy hoạch
}
COMMUNE_QUESTIONS = {
    1: "qh_quyet_dinh",
    2: "qh_thuyet_minh",
    3: "qh_ban_do",
}
PROVINCE_ALIASES = {"tphcm": "79", "hcm": "79", "ho chi minh": "79"}


# ---------------------------------------------------------------- helpers
def nfc(s):
    return unicodedata.normalize("NFC", str(s)).strip() if s is not None else ""


def strip_accents(s):
    s = unicodedata.normalize("NFD", s.replace("đ", "d").replace("Đ", "D"))
    return "".join(c for c in s if unicodedata.category(c) != "Mn")


UNIT_PREFIX = re.compile(r"^(xã|phường|đặc khu|thị trấn|tp\.?|thành phố|tỉnh)\s+", re.I)


def norm_name(s, accents=True):
    s = re.sub(r"\s+", " ", nfc(s).lower())
    s = UNIT_PREFIX.sub("", s).strip()
    return s if accents else strip_accents(s)


def code(v, width):
    if v is None or str(v).strip() == "":
        return ""
    s = str(v).strip()
    if re.fullmatch(r"\d+(\.0+)?", s):
        s = str(int(float(s)))
    return s.zfill(width)


def answer(v):
    s = strip_accents(nfc(v).lower())
    s = re.sub(r"^[a-d]\.\s*", "", s)
    if s.startswith("co"):
        return True
    if s.startswith("khong"):
        return False
    return None


URL_RE = re.compile(r"https?://\S+")
DROP_PARAMS = re.compile(r"^(utm_\w+|fbclid|gclid)$")


def links(v):
    out = []
    for u in URL_RE.findall(nfc(v)):
        u = u.rstrip(".,;)")
        p = urllib.parse.urlsplit(u)
        q = [(k, x) for k, x in urllib.parse.parse_qsl(p.query, keep_blank_values=True) if not DROP_PARAMS.match(k)]
        u = urllib.parse.urlunsplit(p._replace(query=urllib.parse.urlencode(q, safe=":/%=&")))
        if u not in out:
            out.append(u)
    return out


def read_table(src):
    """Return list of rows (first row = header) from .xlsx path, .csv path or CSV URL."""
    if re.match(r"https?://", src):
        with urllib.request.urlopen(src, timeout=60) as r:
            text = r.read().decode("utf-8-sig")
        return list(csv.reader(io.StringIO(text)))
    p = Path(src)
    if p.suffix.lower() in (".xlsx", ".xlsm"):
        import openpyxl
        ws = openpyxl.load_workbook(p, data_only=True, read_only=True).worksheets[0]
        return [list(r) for r in ws.iter_rows(values_only=True)]
    with open(p, encoding="utf-8-sig", newline="") as f:
        return list(csv.reader(f))


def question_columns(header, questions):
    cols = {}
    for i, h in enumerate(header):
        m = re.match(r"\s*(\d+)\s*[.)]", nfc(h))
        if m and int(m.group(1)) in questions and int(m.group(1)) not in cols:
            cols[int(m.group(1))] = i
    missing = set(questions) - set(cols)
    if missing:
        sys.exit(f"Missing question columns {sorted(missing)} in header: {header}")
    return {questions[n]: (i, i + 1) for n, i in cols.items()}


def find_col(header, *patterns):
    for i, h in enumerate(header):
        hs = strip_accents(nfc(h).lower())
        if any(re.search(p, hs) for p in patterns):
            return i
    sys.exit(f"Column {patterns} not found in header: {header}")


def topo_features(path):
    t = json.loads(path.read_text(encoding="utf-8"))
    return next(iter(t["objects"].values()))["geometries"]


def indicators(row, qcols, report, label):
    res = {}
    for key, (ai, li) in qcols.items():
        v = answer(row[ai] if ai < len(row) else None)
        ls = links(row[li] if li < len(row) else None)
        if v is True and not ls:
            report.append(f"  [có nhưng thiếu link] {label} – {key}")
        if v is False and ls:
            report.append(f"  [không nhưng có link] {label} – {key}: link vẫn được giữ lại")
        res[key] = {"v": v, "links": ls} if ls else {"v": v}
    return res


# ---------------------------------------------------------------- build
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--province", default=str(ROOT / "tools" / "source" / "tinh-20261001.xlsx"),
                    help=".xlsx/.csv path or CSV URL (province survey)")
    ap.add_argument("--commune", default=str(ROOT / "tools" / "source" / "xa-20261001.xlsx"),
                    help=".xlsx/.csv path or CSV URL (commune survey)")
    ap.add_argument("--updated", default="2026-10-01", help="survey data date shown on the site (YYYY-MM-DD)")
    ap.add_argument("--corrections", default=str(ROOT / "tools" / "corrections.json"),
                    help="confirmed fixes to commune codes in the source rows")
    ap.add_argument("--updates-dir", default=str(ROOT / "tools" / "updates"),
                    help="post-survey updates: YYYY-MM-DD_*.xlsx|csv in the commune format")
    a = ap.parse_args()
    fixes = {}
    cpath = Path(a.corrections)
    if cpath.exists():
        for fx in json.loads(cpath.read_text(encoding="utf-8")).get("commune_codes", []):
            fixes[(fx["province"], code(fx["row_code"], 5), norm_name(fx["row_name"], False))] = code(fx["code"], 5)

    report = []
    provinces = {g["properties"]["ma_tinh"]: g["properties"]["ten_tinh"] for g in topo_features(GEO / "provinces.json")}
    prov_by_name = {}
    for c, n in provinces.items():
        prov_by_name[norm_name(n)] = c
        prov_by_name[norm_name(n, accents=False)] = c
    prov_by_name.update(PROVINCE_ALIASES)

    def resolve_province(name, raw_code):
        c = prov_by_name.get(norm_name(name)) or prov_by_name.get(norm_name(name, accents=False))
        return c or (raw_code if raw_code in provinces else None)

    # ---- province survey
    rows = read_table(a.province)
    header, body = rows[0], rows[1:]
    qcols = question_columns(header, PROVINCE_QUESTIONS)
    c_name = find_col(header, r"^ten tinh", r"^tinh$")
    c_code = find_col(header, r"^ma tinh", r"^tinh_id")
    prov_out = {}
    report.append("== Cấp tỉnh")
    for r in body:
        if not r or all(x in (None, "") for x in r):
            continue
        pc = resolve_province(r[c_name], code(r[c_code], 2))
        if not pc:
            report.append(f"  [không khớp tỉnh] {r[c_name]!r} mã {r[c_code]!r}")
            continue
        if code(r[c_code], 2) != pc:
            report.append(f"  [sai mã tỉnh] {r[c_name]!r}: mã {r[c_code]!r} -> dùng {pc}")
        prov_out[pc] = {"name": provinces[pc], **indicators(r, qcols, report, provinces[pc])}
    for pc in sorted(set(provinces) - set(prov_out)):
        report.append(f"  [chưa có dữ liệu] {provinces[pc]} ({pc})")

    # ---- commune geometry index
    communes = {}  # ma_xa -> (ma_tinh, ten_xa, loai)
    by_prov_name = {}
    for f in sorted((GEO / "communes").glob("*.json")):
        for g in topo_features(f):
            p = g["properties"]
            communes[p["ma_xa"]] = (p["ma_tinh"], p["ten_xa"], p["loai"])
            by_prov_name.setdefault((p["ma_tinh"], norm_name(p["ten_xa"])), []).append(p["ma_xa"])
            by_prov_name.setdefault((p["ma_tinh"], norm_name(p["ten_xa"], False)), []).append(p["ma_xa"])

    # ---- commune survey
    rows = read_table(a.commune)
    header, body = rows[0], rows[1:]
    qcols = question_columns(header, COMMUNE_QUESTIONS)
    c_pname = find_col(header, r"^tinh$", r"^ten tinh")
    c_pcode = find_col(header, r"^tinh_id", r"^ma tinh")
    c_name = find_col(header, r"^xa$", r"^ten xa", r"^ten phuong")
    c_code = find_col(header, r"^xa_id", r"^ma xa", r"^ma phuong")
    com_out, how = {}, {}
    report.append("\n== Cấp xã")
    for r in body:
        if not r or all(x in (None, "") for x in r):
            continue
        raw = code(r[c_code], 5)
        name = nfc(r[c_name])
        pc = resolve_province(r[c_pname], code(r[c_pcode], 2))
        label = f"{name} ({nfc(r[c_pname])}, mã {r[c_code]!r})"
        mx, kind = None, None
        fixed = fixes.get((pc, raw, norm_name(name, False)))
        if fixed:
            report.append(f"  [sửa mã theo xác nhận của VESS] {label} -> {fixed}")
            raw = fixed
        # The commune code is authoritative when it exists on the map; the name
        # is only used to repair codes that do not exist at all.
        if raw in communes:
            mx, kind = raw, "code"
            if not fixed and norm_name(communes[raw][1], False) != norm_name(name, False):
                kind = "code-only"
                report.append(f"  [tên khác bản đồ, dùng mã] {label} -> {raw} {communes[raw][1]}")
        else:
            cands = by_prov_name.get((pc, norm_name(name))) or by_prov_name.get((pc, norm_name(name, False))) or []
            cands = sorted(set(cands))
            if len(cands) == 1:
                mx, kind = cands[0], "name"
                report.append(f"  [mã không tồn tại, khớp theo tên] {label} -> {mx} {communes[mx][1]}")
        if not mx:
            report.append(f"  [không khớp] {label}")
            continue
        if pc and communes[mx][0] != pc:
            report.append(f"  [sai mã/tên tỉnh] {label}: thuộc {provinces[communes[mx][0]]} theo bản đồ")
        if mx in com_out:
            # keep a code+name match over a weaker one; otherwise last row wins
            if how[mx] == "code" and kind != "code":
                report.append(f"  [trùng, bỏ qua] {label} trùng với {mx} {communes[mx][1]}")
                continue
            report.append(f"  [trùng, dùng dòng sau] {label} ghi đè {mx} {communes[mx][1]}")
        how[mx] = kind
        com_out[mx] = indicators(r, qcols, report, f"{communes[mx][1]} ({provinces[communes[mx][0]]})")
    for mx in sorted(set(communes) - set(com_out)):
        report.append(f"  [chưa có dữ liệu] {communes[mx][2]} {communes[mx][1]} ({provinces[communes[mx][0]]}, {mx})")

    # ---- post-survey updates (shown on the map; statistics keep the survey values)
    report.append("\n== Cập nhật sau khảo sát")
    udir = Path(a.updates_dir)
    for f in sorted(udir.glob("*.xlsx")) + sorted(udir.glob("*.csv")) if udir.exists() else []:
        m = re.match(r"(\d{4}-\d{2}-\d{2})_", f.name)
        if not m:
            sys.exit(f"Update file name must start with YYYY-MM-DD_: {f.name}")
        rows = read_table(str(f))
        header, body = rows[0], rows[1:]
        uq = question_columns(header, COMMUNE_QUESTIONS)
        uc = find_col(header, r"^xa_id", r"^ma xa", r"^ma phuong")
        for r in body:
            if not r or all(x in (None, "") for x in r):
                continue
            mx = code(r[uc], 5)
            if mx not in communes:
                sys.exit(f"{f.name}: commune code {r[uc]!r} not on the map")
            label = f"{communes[mx][2]} {communes[mx][1]} ({provinces[communes[mx][0]]})"
            prev = com_out.get(mx, {})
            survey = prev.get("_update", {}).get("survey", {k: v for k, v in prev.items() if k != "_update"})
            com_out[mx] = {**indicators(r, uq, report, label), "_update": {"date": m.group(1), "survey": survey}}
            report.append(f"  [{m.group(1)}] {label} ({mx}) – từ {f.name}")

    def survey_values(v):
        return v.get("_update", {}).get("survey") or v

    # ---- write
    (OUT / "communes").mkdir(parents=True, exist_ok=True)
    meta = {"round": 5, "year": 2026, "updated": a.updated}
    dump(OUT / "provinces.json", {"meta": meta, "items": prov_out})
    summary = {}
    for pc in provinces:
        items = {mx: v for mx, v in com_out.items() if communes[mx][0] == pc}
        dump(OUT / "communes" / f"{pc}.json", {"meta": meta, "items": items})
        total = sum(1 for c in communes.values() if c[0] == pc)
        s = {"name": provinces[pc], "total": total, "surveyed": len(items)}
        sv = [survey_values(v) for v in items.values()]
        for k in COMMUNE_QUESTIONS.values():
            s[k] = sum(1 for v in sv if v.get(k, {}).get("v") is True)
        s["all3"] = sum(1 for v in sv if all(v.get(k, {}).get("v") is True for k in COMMUNE_QUESTIONS.values()))
        summary[pc] = s
    dump(OUT / "summary.json", {"meta": meta, "items": summary})

    head = [
        f"Build {dt.datetime.now().isoformat(timespec='seconds')}",
        f"Tỉnh: {len(prov_out)}/{len(provinces)} có dữ liệu",
        f"Xã: {len(com_out)}/{len(communes)} có dữ liệu",
        "",
    ]
    (ROOT / "tools" / "build-report.txt").write_text("\n".join(head + report) + "\n", encoding="utf-8")
    print("\n".join(head))
    print(f"{len(report) - 2} ghi chú -> tools/build-report.txt")

    import export_csv  # same folder; writes the downloadable CSV files
    export_csv.main()


def dump(path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()
