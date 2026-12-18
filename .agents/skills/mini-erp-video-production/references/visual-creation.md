# Independent visual creation — tự thiết kế infographic không cần ảnh reference

Ảnh reference riêng cho từng scene là **tuỳ chọn**. Có reference: dùng như gợi ý thẩm mỹ (nghiệp vụ vẫn theo tài liệu). Không có: agent tự thiết kế theo file này, với **cùng tiêu chuẩn** (VQ-01…VQ-13).

## 1. Công cụ thực sự có (VP01.1, đã kiểm)

| Phương pháp | Trạng thái | Dùng cho |
|---|---|---|
| HTML/CSS/SVG viết tay trong motion page | Có, là phương tiện chính | Mọi infographic, sơ đồ, minh hoạ vector; animate trực tiếp bằng `motion.css` |
| `templates/art.js` | Có | Người (`data-person="hair,prop[,glasses]"`): hair `short` · `long` · `cap` · `helmet`; prop `laptop` · `clipboard` · `box`; `glasses` tuỳ chọn. Icon (`data-icon`): `docPlus` `checkCircle` `prReceive` `doc` `cart` `layers` `check`; minh hoạ hai tông `org` `roles` `dataScope` `workflow` |
| SVG inline trong scene đã nghiệm thu | Có, dùng lại bằng cách copy có chủ đích | Bắt tay (SC), server rack / switch / cuộn cáp (Scene 02 B), tile chứng từ SC/PR/PO/GRR/GR/GIR/GI, pill *Mini ERP Platform* (Video 02 Scene 01) |
| Brand mark | Có | `source/brand/mini-erp-mark.svg`, brandline |
| UI evidence thật | Có | Still 4K + `boxes.json` (ui-evidence.md) |
| Static preview | Có, đã chạy thử | Render một trang motion tại các thời điểm t (§6) — không cần render video |
| Xem ảnh (đọc PNG) | Có | Agent nhìn preview/frame để tự review |
| Image generation AI | **Không có** trong môi trường | Không giả định; không cài, không gọi dịch vụ ngoài |
| Thư viện icon ngoài (npm, CDN) | Không cài | Vẽ line icon 24-grid theo phong cách sẵn có |

Hệ quả: mọi visual là **vector có cấu trúc** → animate được từng phần (vẽ nét, bật trạng thái, đổi màu), sửa nhanh, sắc nét ở mọi cỡ. Đây là lợi thế, không phải giới hạn: ảnh raster sinh AI không animate được từng phần và dễ sai nghiệp vụ.

## 2. Ngôn ngữ thiết kế Mini ERP (rút từ các scene đã nghiệm thu)

Token (màu, font, cỡ, subtitle, màu theo giai đoạn) là house style trong [README](../../../../docs/videos/README.md) *Look* — đọc ở đó. Dưới đây là **cách các token được dùng**, rút từ Authorization 01–07, Video 02 Scene 01–02:

- **Khung trang:** nền `body.soft` (gradient xanh rất nhạt, không hoạ tiết) → brandline giữa trên (y 38) → headline 76 px một dòng, nửa sau là ý chính màu xanh → (tuỳ) tagline xám 36–40 px → một khối diagram duy nhất giữa vùng y ≈ 250–850.
- **Thẻ:** nền trắng đặc, viền 2 px nhạt (`--line`) hoặc xanh nhạt (`#C9DAF4`/`#8DB3EC`) khi là chứng từ, radius 20–26, bóng mềm xanh rất nhẹ. Bên trong: icon/người phía trên hoặc bên trái, nhãn đậm 36–40 px, phụ xám 26–28 px.
- **Chứng từ** là đối tượng trung tâm của ERP: tile tài liệu gấp góc mang mã (SC, PR…) hoặc thẻ "doc" có tiêu đề + 2 vạch xám thay cho nội dung (không vẽ chữ giả).
- **Người:** luôn là figure phẳng `art.js` trong disc xanh nhạt, cắt ngang thân; vai trò thể hiện bằng đạo cụ (laptop = văn phòng/sales, clipboard = mua hàng, mũ bảo hộ + thùng = kho, kính + laptop = phân tích/kế toán).
- **Icon:** line icon nét 1.6–2.0 màu xanh trong ô vuông bo góc viền nhạt; không dùng icon đặc lẫn icon nét trong một khung.
- **Connector:** nét 6 px bo tròn, trực giao bo góc R20, xám `#B6C3D6` khi chờ → xanh khi kích hoạt; mũi tên chỉ khi có hướng nghiệp vụ.
- **Nhấn mạnh:** vòng xanh đậm + bóng (đang nói) → vòng xanh nhạt (đã nói) → `.glow` cho kết quả cuối.
- **Hệ thống/nền tảng:** pill gradient xanh đậm chữ trắng (*Mini ERP System/Platform*) làm "nền móng" bên dưới các bộ phận/chứng từ.
- **Màu theo giai đoạn (Video 02):** bán/mua xanh dương, nhập kho xanh lá, xuất kho cam — giữ cho mọi scene Video 02.
- **Tính cách tổng thể:** doanh nghiệp, sạch, thân thiện, phẳng; không 3D, không gradient sặc sỡ, không ảnh chụp, không hoạ tiết trang trí.

Giữ ngôn ngữ, **không giữ bố cục**: mỗi scene chọn bố cục theo thông điệp (§4).

## 3. Từ voice script đến concept

Cho mỗi beat (storytelling.md), trả lời theo thứ tự:

1. **Ý chính một câu** người xem phải hiểu (không phải câu voice).
2. **Cấu trúc thông tin** ẩn trong ý đó — chọn một:

   | Cấu trúc | Ví dụ ERP | Bố cục gợi ý |
   |---|---|---|
   | Trình tự / luồng | SC → PR → PO → GRR → GR | Chuỗi ngang, mũi tên, highlight chạy dọc |
   | Một → nhiều (phân rã) | HĐ → 3 mặt hàng | Cây/nhánh, cha trên hoặc trái |
   | Nhiều → một (tổng hợp) | nhiều PR gộp vào một PO | Phễu/hội tụ — **chỉ khi nghiệp vụ đúng vậy** |
   | Trước / sau, vấn đề / giải pháp | Excel rời rạc vs một hệ thống | Hai nửa đối xứng, chia bởi trục |
   | So sánh / ma trận | quyền × phạm vi dữ liệu | Lưới hàng × cột |
   | Số lượng / cân đối | đặt 20, nhận 12, còn 8 | Thanh tiến độ, khối đếm, số lớn có đơn vị |
   | Trạng thái theo thời gian | Draft → Chờ duyệt → Đã duyệt | Timeline/stepper, nút trạng thái bật dần |
   | Truy xuất / liên kết ngược | serial → GI → GR → PO → SC | Chuỗi ngược chiều có kính lúp/đường sáng |
   | Bao chứa / phạm vi | kho trong nhóm kho, đơn vị trong tổ chức | Khối lồng nhau, vùng tô |
   | Vai trò / ai làm gì | sales, purchaser, kho | Người + hành động (pill icon) |

3. **Ẩn dụ thị giác** (nếu giúp hiểu nhanh hơn chữ): chọn ẩn dụ *quen với người dùng doanh nghiệp* và *đúng nghĩa ERP* (đường ống/luồng = quy trình; khoá = quyền; kính lúp = truy xuất; khay nhận = tiếp nhận chứng từ — README: không dùng parcel cho nhận PR). Tránh ẩn dụ đa nghĩa hoặc gợi chức năng không có.
4. **Một điểm tập trung** của beat và vị trí của nó trên lưới (thường tâm hoặc theo hướng luồng).
5. **Cách nó chuyển động** để kể chính cấu trúc đó (luồng → vẽ nét theo hướng; phân rã → cha sáng rồi nhánh lan ra; số lượng → thanh đầy dần đến đúng giá trị dataset).

Phác **2–3 phương án bố cục** bằng lời hoặc ASCII khi beat quan trọng; chọn theo: rõ nghĩa nhất → ít yếu tố nhất → khác nhịp với beat trước (đa dạng) → dễ animate.

## 4. Đa dạng bố cục, không đơn điệu

Một video toàn "hàng thẻ chữ + icon" là thất bại về thiết kế dù từng khung đúng. Trong một scene:

- Không quá 2 beat liên tiếp cùng kiểu bố cục; xen sơ đồ – minh hoạ có người – UI thật – số liệu lớn.
- Đổi **thang**: có khung toàn cảnh (nhiều đối tượng nhỏ) và khung cận (một đối tượng lớn, ví dụ một chứng từ chiếm 40% khung với số liệu nổi).
- Đổi **trục**: ngang, dọc, hướng tâm, lưới.
- Có ít nhất một khoảnh khắc minh hoạ "có hồn" (người đang làm việc, hàng hoá cụ thể, kho, xe) khi scene giới thiệu bối cảnh hoặc vai trò.
- Giữ nhất quán: cùng ngôn ngữ §2, cùng vị trí brandline/headline.

## 5. Thiết kế minh hoạ mới bằng SVG

Khi `art.js` và scene cũ không có thứ cần vẽ:

- **Phong cách:** phẳng, 2–4 màu từ palette (xanh `#1F5FC4`, xanh nhạt `#8DB3EC`/`#DCE7F8`, xám kim loại `#475569`/`#64748B`/`#94A3B8`, carton `#D9A066`/`#B97C43`, vàng an toàn `#F5B301`), không viền đen, không gradient phức tạp, góc bo nhẹ.
- **Hình học trước, chi tiết sau:** dựng bằng `rect` / `circle` / `path` đơn giản trên viewBox chẵn (200×150, 24×24 cho icon). Chi tiết chỉ để nhận diện (đèn LED trên switch, cổng mạng, vạch băng keo thùng) — đủ nhận ra ở 240 px.
- **Nhận diện ở cỡ nhỏ:** thu preview còn 25% — vẫn phải nhận ra là gì. Nếu không, đơn giản hoá silhouette.
- **Nhóm có id/class** cho phần sẽ animate (`<g id="door">`), để motion bật/tắt từng phần.
- **Người:** chỉ `art.js`. Cần đạo cụ/kiểu tóc mới → thêm vào `art.js` theo đúng cấu trúc HAIR/PROP/JACKET (thay đổi template → ghi trong báo cáo, kiểm các scene dùng chung không đổi).
- **Icon:** line 24-grid, stroke 2 (1.6 cho icon lớn > 90 px), round cap/join, `currentColor`.
- **Dùng lại:** minh hoạ dùng ở ≥ 2 scene → đề xuất đưa vào `art.js` (không tự mở rộng khi chưa có nhu cầu thứ hai).
- **Không** vẽ logo/thương hiệu thật, không vẽ UI giả thay cho UI thật, không vẽ chữ giả trông như dữ liệu.

## 6. Visual prototyping — static preview trước khi animate

Dựng trang motion ở **trạng thái cuối** trước (mọi thứ hiển thị), review, rồi mới thêm `--d/--o`. Render preview (chạy từ `docs/videos/tools` để `playwright-core` được tìm thấy; ảnh ra scratchpad):

```bash
cd docs/videos/tools
PAGE=../<video>/scenes/<scene>/<page>.html OUT=<scratch>/p TS="0 2.5 999" node --input-type=module -e "
import { chromium } from 'playwright-core'; import { pathToFileURL } from 'node:url'; import { resolve } from 'node:path';
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto(pathToFileURL(resolve(process.env.PAGE)).href); await p.waitForLoadState('networkidle');
await p.evaluate(() => document.fonts.ready.then(() => document.getAnimations().forEach((a) => a.pause())));
for (const t of process.env.TS.split(' ')) { await p.evaluate((ms) => document.getAnimations().forEach((a) => { a.currentTime = ms; }), t * 1000);
  await p.screenshot({ path: process.env.OUT + '-' + t + '.png' }); }
await b.close();"
```

`t = 999` = trạng thái cuối; các t khác = khung trung gian (cùng cơ chế seek như `build-video.mjs`). Xem ảnh ở 100% và thu nhỏ 480 px. Vòng lặp sửa–preview vài giây mỗi lần, rẻ hơn render video nhiều lần.

Preview là công cụ tự đánh giá của agent, **không** gửi BA duyệt từng ảnh. Hỏi BA chỉ khi: nghiệp vụ chưa rõ; định đổi art direction đáng kể (màu giai đoạn, kiểu minh hoạ mới, bỏ brandline/headline); hoặc không tạo được visual đạt chuẩn bằng vector.

## 7. Phán đoán sáng tạo — tự phê bình concept

Trước khi animate, chấm concept (đạt / chưa đạt, có lý do):

1. **Đúng:** mọi quan hệ, số, đơn vị khớp tài liệu và dataset ("20 boxes", không chỉ "20" — FB-04)?
2. **Rõ trong 3 giây:** người xem lần đầu, tắt tiếng, hiểu ý chính?
3. **Đáng nhớ:** có một hình ảnh đặc trưng cho beat, hay chỉ là nhãn chữ trong khung?
4. **Thuộc Mini ERP:** đặt cạnh frame scene đã nghiệm thu có cùng "gia đình"?
5. **Tiết chế:** bỏ được yếu tố nào mà không mất nghĩa? Bỏ đi.
6. **Animate được:** các phần chuyển động là phần tử riêng, đường đi rõ, không cần thủ thuật?
7. **Đọc trên điện thoại:** ở 480 px rộng vẫn đọc nhãn chính?
8. **Đa dạng:** khác kiểu với beat liền trước?

Có câu "chưa đạt" → sửa concept, không chuyển sang animate.
