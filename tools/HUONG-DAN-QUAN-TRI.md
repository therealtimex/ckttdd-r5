# Hướng dẫn quản trị – nền tảng vòng 5 (2026)

Trang là website tĩnh (HTML/JS + JSON), chạy trên GitHub Pages, không cần máy chủ hay cơ sở dữ liệu.

```
round5/
├── index.html                 trang duy nhất (điều hướng bằng #/...)
├── assets/                    CSS, JS, logo, logo đối tác
├── data/
│   ├── geo/provinces.json     ranh giới 34 tỉnh (TopoJSON, có Hoàng Sa, Trường Sa)
│   ├── geo/communes/<mã>.json ranh giới xã của từng tỉnh
│   ├── survey/                kết quả khảo sát (sinh tự động – không sửa tay)
│   └── documents.json         danh sách tài liệu theo năm (sửa tay)
├── docs/<năm>/                file PDF và ảnh bìa báo cáo
└── tools/
    ├── build_survey.py        chuyển dữ liệu khảo sát -> data/survey/
    └── build-report.txt       danh sách lỗi khớp dữ liệu của lần chạy gần nhất
```

Đường dẫn trang:

| Đường dẫn | Nội dung |
|---|---|
| `#/` | Trang chủ |
| `#/tinh` , `#/tinh/<mã tỉnh>` | Bản đồ cấp tỉnh (chọn sẵn một tỉnh) |
| `#/xa` | Danh sách 34 tỉnh |
| `#/xa/<mã tỉnh>` , `#/xa/<mã tỉnh>/<mã xã>` | Bản đồ cấp xã của tỉnh |
| `#/vong-1-4` | Lưu trữ kết quả 2021–2024 |
| `#/tai-lieu` , `#/tai-lieu/<năm>` | Tài liệu theo năm |
| `#/gioi-thieu` | Giới thiệu |

## 1. Cập nhật kết quả khảo sát

Dữ liệu nguồn là bảng tính có cùng cấu trúc với hai file `(TỈNH) Dữ liệu link web ...xlsx` và `(XÃ) Dữ liệu link web ...xlsx`:

- Cột câu hỏi bắt đầu bằng số thứ tự (`1.`, `2.`, …); cột ngay sau mỗi câu hỏi là đường dẫn.
- Câu trả lời `Có`/`a. Có` hoặc `Không`/`b. Không`. Ô có nhiều đường dẫn: mỗi đường dẫn một dòng.
- Cấp tỉnh cần cột `Mã tỉnh/thành phố`; cấp xã cần cột `tinh`, `tinh_id`, `xa`, `xa_id` (mã xã theo danh mục 34 tỉnh).
- Nếu một đơn vị có nhiều dòng (nhiều lần gửi Google Form), dòng **cuối cùng** được dùng.

Chạy (cần Python 3.9+ và `pip install openpyxl`):

```bash
python3 round5/tools/build_survey.py \
  --province "(TỈNH) Dữ liệu link web 20261001.xlsx" \
  --commune  "(XÃ) Dữ liệu link web 20261001.xlsx" \
  --updated 2026-10-01
```

Hoặc lấy thẳng từ Google Sheet nhận câu trả lời của Google Form: trong Google Sheets chọn
*Tệp → Chia sẻ → Công bố lên web*, chọn trang tính, định dạng *CSV*, rồi dùng đường dẫn đó:

```bash
python3 round5/tools/build_survey.py \
  --province "https://docs.google.com/spreadsheets/d/e/.../pub?gid=0&output=csv" \
  --commune  "https://docs.google.com/spreadsheets/d/e/.../pub?gid=123&output=csv"
```

Sau khi chạy, đọc `round5/tools/build-report.txt`:

- `[mã không tồn tại, khớp theo tên]` – mã xã sai, đã tự sửa theo tên trong cùng tỉnh. Nên sửa lại ở dữ liệu gốc.
- `[tên khác bản đồ, dùng mã]` – mã đúng nhưng tên ghi khác (thường do chính tả). Kiểm tra nếu nghi ngờ mã sai.
- `[không khớp]` – không xác định được đơn vị, dòng bị bỏ qua. Phải sửa dữ liệu gốc.
- `[trùng ...]` – hai dòng cùng một đơn vị.
- `[chưa có dữ liệu]` – đơn vị trên bản đồ không có dòng khảo sát (hiển thị màu xám).
- `[có nhưng thiếu link]` – trả lời "Có" nhưng không có đường dẫn.

Lệnh trên cũng tự tạo hai file tải về `data/survey/ckttdd-2026-cap-tinh.csv` và `data/survey/ckttdd-2026-cap-xa.csv` (liên kết "Tải toàn bộ dữ liệu" trên trang). Nếu chỉ cần tạo lại CSV: `python3 tools/export_csv.py`.

Cuối cùng commit các file trong `data/survey/` và đẩy lên GitHub.

### Sửa mã xã và cập nhật sau khảo sát

File nguồn của vòng 5 được lưu trong `tools/source/`. Chạy `python3 tools/build_survey.py` không cần tham số sẽ dùng các file này.

- **Sửa mã xã đã được VESS xác nhận:** thêm vào `tools/corrections.json` (tỉnh, tên và mã như trong dòng nguồn, mã đúng).
- **Cập nhật một đơn vị sau khảo sát** (ví dụ sau khảo sát thực địa): đặt file có cùng cấu trúc với file XÃ vào `tools/updates/`, tên bắt đầu bằng ngày, ví dụ `2026-11-19_quyet-thang-thai-nguyen.xlsx`. Bản đồ, bảng và trang chi tiết hiển thị thông tin mới kèm nhãn "Cập nhật"; **mọi số liệu tổng hợp** (trang chủ, danh sách tỉnh, số đếm chỉ tiêu) vẫn giữ theo kết quả khảo sát 07–21/9/2026. File CSV có thêm cột ngày cập nhật.

## 2. Thêm báo cáo (mục Tài liệu)

1. Đặt file vào `round5/docs/<năm>/`, ví dụ `round5/docs/2026/bao-cao-tom-tat-2026.pdf`.
2. Tạo ảnh bìa từ trang 1 của PDF (trên macOS):
   ```bash
   sips -s format png round5/docs/2026/bao-cao-tom-tat-2026.pdf --out /tmp/cover.png
   sips -Z 600 /tmp/cover.png -s format jpeg --out round5/docs/2026/cover-tom-tat.jpg
   ```
   Hoặc chụp màn hình trang bìa, lưu dạng JPG rộng khoảng 600px.
3. Sửa `round5/data/documents.json`: điền `file` và `cover` cho mục tương ứng. Mục có `file` rỗng hiển thị "Sắp phát hành".
   Thêm năm mới bằng cách thêm một khối `{ "year": 2027, "label": "...", "items": [...] }`.

Loại tài liệu (`type`): `tom-tat` – Báo cáo tóm tắt, `day-du` – Báo cáo đầy đủ, `thu-muc` – liên kết thư mục (Google Drive…).
Có thể sửa trực tiếp trên giao diện web GitHub (nút *Add file → Upload files* và biểu tượng bút chì).

## 3. Cập nhật ranh giới hành chính

Chỉ cần khi danh mục đơn vị hành chính thay đổi. Dùng [mapshaper](https://github.com/mbloch/mapshaper) (`npm i -g mapshaper`):

```bash
mapshaper "Việt Nam (tỉnh thành) - 34.shp" encoding=utf8 \
  -filter-fields ma_tinh,ten_tinh,loai -simplify 4% keep-shapes -clean \
  -o round5/data/geo/provinces.json format=topojson

mapshaper-xl 8gb "Việt Nam (phường xã) - 34.shp" encoding=utf8 \
  -each 'ma_xa = String(ma_xa).padStart(5,"0")' \
  -filter-fields ma_tinh,ma_xa,ten_xa,loai -simplify 6% keep-shapes -clean \
  -split ma_tinh -o round5/data/geo/communes/ format=topojson singles
```

`keep-shapes` giữ lại các đảo nhỏ (Hoàng Sa, Trường Sa). Sau đó chạy lại bước 1.
