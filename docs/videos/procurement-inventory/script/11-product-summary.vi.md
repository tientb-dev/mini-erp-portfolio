# Scene 11 · Product Summary & Public Demo (VI)

Voice: `source/audio/vi/ElevenLabs_Mark_11-product-summary.mp3` (23,80 s, −17,0 LUFS). Video = audio + 0,3 s, tổng 25,60 s.
Build: `scenes/11-product-summary/build-pages.mjs` (trang, cues, timeline) → `tools/build-video.mjs`.

## Voice script (BA duyệt)

Từ quản lý hợp đồng, mua hàng, nhập kho đến xuất kho, Mini ERP kết nối các bộ phận trong một hệ thống thống nhất.
Doanh nghiệp có thể linh hoạt tổ chức quá trình cung ứng, kiểm soát hàng hóa trong từng giai đoạn và truy xuất nguồn gốc xuyên suốt quá trình vận hành.
Bạn có thể trực tiếp trải nghiệm các nghiệp vụ trên phiên bản Public Demo của Mini ERP.
Mini ERP — Vận hành linh hoạt, kiểm soát chặt chẽ, truy xuất rõ ràng.

## Storyboard (thực tế)

| Video (s) | Trang | Loại | Nội dung |
|---|---|---|---|
| 0–6,9 | `connect` | Explain | Bốn bộ phận (Sales, Purchasing, Warehouse, Delivery) trên một vòng quanh hub Mini ERP. Mỗi bộ phận sáng khi voice gọi tên bước (hợp đồng, mua hàng, nhập kho, xuất kho), cung vòng nối dần. "kết nối" (3,6 s): hub phát sáng, nan hoa nối vào hub, các gói dữ liệu chạy quanh vòng. |
| 6,9–14,2 | `values` | Explain | Ba panel minh họa, panel đang nói sáng, panel khác mờ: Flexible (một đơn 4 máy chủ, hai đợt giao 2 + 2), Controlled (4 ô đặt hàng lấp đầy, ô thứ 5 bị chặn: "Limit 4 · no over-ordering"), Traceable (SN R760-7XK2Q01 truy về Contract, Order, Receipt). Kết bằng cả ba cùng sáng. |
| 14,2–19,7 | `demo` | Prove | Product showcase bằng still UI thật trên Test (PR-2026-000001 Done ở trước, Serial lookup và GI-2026-000001 trượt ra hai bên), push-in chậm; badge "Public Demo" xuất hiện khi voice nói "Public Demo". |
| 19,7–25,6 | `close` | Brand | Logo chính thức + Mini ERP, "Flexible · Controlled · Traceable" sáng và gạch chân đúng từng vế voice, "Experience the Public Demo", URL erp.destinylabs.io.vn và QR thật. Giữ 1,5 s sau voice; màn kết 5,9 s. |

## Evidence và asset

- Still 4K đã có, không chụp thêm: `03-purchase-requisition/a-pr-general.png`, `10-traceability/lookup-full.png`, `09-goods-issue/1general.png`. Không chỉnh pixel UI.
- Nhân vật, máy chủ, xe tải từ `art.js` và Scene 10; logo `source/brand/mini-erp-mark.svg`.
- QR: `scenes/11-product-summary/qr.svg` (npm `qrcode`, EC M) cho `https://erp.destinylabs.io.vn`. Đã giải mã (jsQR) từ frame cuối MP4 ở 1920 px, frame 20,2 s thu còn 480 px: đều ra đúng URL.
- Giá trị Controlled lấy từ nghiệp vụ đã trình bày (giới hạn 4 máy ở Scene 04/05); Flexible từ hai đợt PO/GRR; Traceable từ Scene 10.

## Quality Gate

- 1920×1080, 30 fps, H.264 + AAC, 25,60 s, −17,0 LUFS (Scene 01–10: −16,4 … −17,6). Phụ đề EN in cứng, VI/EN SRT, tối đa hai dòng.
- Contact sheet 1 fps và frame full-size 4,8 s, 20,2 s, cuối. Mọi nội dung trên y = 860.
- Tự sửa: vòng `connect` quá chật dọc (đĩa Sales/Delivery chạm nhau) → giãn 300/650; thẻ QR thừa khoảng trống → thu gọn.
- Hạn chế: chữ UI trong showcase nhỏ (chủ ý: nhận diện sản phẩm, không đọc dữ liệu). Thanh trình duyệt không ghi URL vì still chụp trên Test, không phải Public Demo. Chưa nghe realtime có âm thanh, chưa quét QR bằng điện thoại thật trên màn hình.
