# Scene 10 · End-to-End Traceability (VI)

Voice: `source/audio/vi/ElevenLabs_Mark_10-traceability.mp3` (37,07 s). Video = audio + 0,3 s, tổng 37,40 s. Build: `scenes/10-traceability/build-ui-pages.mjs` (trang, cues, timeline).

## Voice script (đã duyệt)

Trên Mini ERP, mỗi chứng từ không tồn tại độc lập, mà là một phần của chuỗi nghiệp vụ xuyên suốt.
Ví dụ, với một máy chủ đã được xuất kho, người dùng có thể tra cứu theo số serial để xác định thiết bị đó được nhập từ đâu, thuộc đơn mua hàng nào và phục vụ hợp đồng nào.
Từ nhu cầu ban đầu của khách hàng, qua quá trình mua hàng, nhập kho và xuất kho, các chứng từ được liên kết với nhau một cách nhất quán.
Nhờ đó, doanh nghiệp có thể truy xuất nguồn gốc hàng hóa, đối chiếu thông tin giữa các bộ phận và theo dõi toàn bộ quá trình thực hiện hợp đồng.
Tất cả được kết nối trong cùng một hệ thống, thay vì phải tìm kiếm và đối chiếu thông tin từ nhiều nguồn riêng biệt.

## Storyboard FB01 (device-centric, thực tế)

Nhân vật chính: một máy Dell PowerEdge R760, SN R760-7XK2Q01, trạng thái Issued. Infographic kể chuyện bằng thiết bị, con người và hoạt động, hầu như không dùng mã chứng từ. UI thật được zoom 1,5× hoặc cắt đúng dòng để chứng minh. Bản v1 (lấy chứng từ làm trung tâm) lưu ở `output/.work/vp05-baseline/10-traceability-v1.mp4`.

| Video (s) | Trang | Explain/Prove | Nội dung |
|---|---|---|---|
| 0–5,9 | `hero` | Explain | Máy chủ lớn kèm thẻ SN. Sau đó hiện hành trình: khách hàng, mua hàng, kho, giao hàng. |
| 5,9–11,1 | `lookup` | Prove | Serial lookup zoom 1,5× (ô tìm SN và thẻ thông tin). Viền Name/Issued, rồi viền ô SN. |
| 11,1–16,3 | `answers` | Prove | Ba câu hỏi, mỗi câu được trả lời bằng ảnh cắt UI thật: GR-2026-000001, PO-2026-000001, SC-2026-000001. |
| 16,3–20,9 | `journey` | Explain | Máy chủ đi qua từng trạm theo lời đọc; mỗi trạm hiện một nhãn chứng từ bằng tên. |
| 20,9–23,8 | `trace` | Prove | Dialog Trace PR line zoom 1,5×. Viền lần lượt: SC, nhánh mua hàng và nhập kho, nhánh xuất kho. |
| 23,8–31,5 | `value` | Explain | Ba lợi ích minh họa: truy nguồn, các bộ phận cùng dữ liệu, theo dõi hợp đồng đến giao hàng. |
| 31,5–37,4 | `close` | Explain | Mini ERP là hub nối các bộ phận quanh thiết bị; các nguồn rời rạc bị gạch khi voice nói "thay vì". |

## Evidence

Chụp read-only bằng `scenes/10-traceability/capture.mjs` (Test, user `pm` vì `warehouse` không đọc được SC): `source/footage/10-traceability/lookup.png`, `trace-pr-line.png`. Không thay đổi dữ liệu; GI-2026-000002 vẫn chờ duyệt. PR line có hai PO (PO-01, PO-02); thiết bị thuộc PO-01/GRR-01/GR-01 theo Serial lookup.
