---
name: mini-erp-video-production
description: Tự thiết kế (kể cả khi không có ảnh reference), dựng và tự review video sản phẩm Mini ERP (storyboard, motion graphics HTML/CSS/SVG, infographic, sơ đồ connector, UI evidence, phụ đề) bằng pipeline docs/videos/tools. Dùng khi tạo, sửa, polish, render hoặc review bất kỳ scene/video nào trong docs/videos, trước khi bàn giao cho BA.
---

# Mini ERP Video Production — VP05

Skill dạy **cách nghĩ, cách thiết kế và cách tự kiểm** một scene video. Không thay thế:

| Nguồn | Chứa gì |
|---|---|
| [Business Flows](../../../docs/02-BUSINESS-FLOWS.md), [Business Rules](../../../docs/03-BUSINESS-RULES.md) | Sự thật nghiệp vụ duy nhất (quan hệ chứng từ, trạng thái, quyền) |
| [docs/videos/README.md](../../../docs/videos/README.md) | Pipeline, lệnh build, cấu trúc thư mục, quản lý media, **house style** (màu, font, cỡ chữ, subtitle), danh sách scene và trạng thái nghiệm thu |
| `docs/videos/tools/templates/` (`motion.css`, `art.js`, `wire.js`) | Implementation dùng chung |
| Scene đã nghiệm thu (`<video>/scenes/`, `output/`) | Visual reference: dùng lại pattern trước khi tự nghĩ mới |
| Prompt của từng scene | Yêu cầu riêng của scene (voice, reference, nội dung) |
| Skill này + `references/` | Năng lực thiết kế, triển khai, review; **Quality Gate VQ-01…VQ-13** của BA ([quality-review.md](references/quality-review.md)) |

Đọc reference theo việc đang làm (không cần đọc hết):

| Việc | Reference |
|---|---|
| Chia beat, chọn infographic / UI / text, mở-chuyển-kết scene | [storytelling.md](references/storytelling.md) |
| Tự thiết kế concept, bố cục, minh hoạ SVG khi **không có ảnh reference**; ngôn ngữ thiết kế Mini ERP; static preview | [visual-creation.md](references/visual-creation.md) |
| Bố cục, typography, màu, safe area, "đúng nhưng chưa đẹp" | [visual-design.md](references/visual-design.md) |
| Timing, easing, highlight, camera, sync voice | [motion.md](references/motion.md) |
| Sơ đồ, mũi tên, connector, `wire.js` | [diagrams.md](references/diagrams.md) |
| Still UI thật, ngữ cảnh, highlight nhóm dữ liệu, chọn khung | [ui-evidence.md](references/ui-evidence.md) |
| Review sau render, contact sheet, quality gate, bàn giao | [quality-review.md](references/quality-review.md) — **luôn đọc trước bàn giao** |
| Nguồn nghiên cứu và lý do áp dụng | [sources.md](references/sources.md) |

**Product showcase, voice-driven** (Evidence First, BA 18/12/2026; làm rõ ở Golden Reference): voice quyết định thông điệp, trình tự, loại visual và timing. **Explain & Prove:** infographic giải thích nghiệp vụ (mô hình quy trình, quan hệ chứng từ, quy tắc khó thấy, giá trị, chuyển tiếp); UI thật chứng minh điều voice khẳng định sản phẩm làm được (chức năng, dữ liệu, người xử lý, trạng thái, control, kết quả, truy xuất). Evidence First ≠ UI First mọi beat; tỷ lệ UI/infographic chỉ tham khảo ([storytelling.md §Voice-driven](references/storytelling.md#voice-driven-storytelling--explain--prove)).

**Golden Reference — Video 02 Scene 03 Purchase Requisition** (BA ACCEPTED): `docs/videos/procurement-inventory/output/03-purchase-requisition.mp4`, beat đại diện `references/03-golden-*.png`, storyboard đối chiếu voice trong `script/03-purchase-requisition.vi.md`, cài đặt UI trong `scenes/03-purchase-requisition/build-ui-pages.mjs`. Tái sử dụng *phương pháp* (Explain → Prove trong cùng câu, context strip, dẫn mắt theo dữ liệu, thời gian quan sát, chuyển tiếp bằng infographic), không phải bố cục cứng.

**VP05 · Context First — Highlight First — Zoom When Necessary.** Áp dụng [UI Context · Overview → Focus → Recontextualize](references/ui-evidence.md#ui-context) khi chọn evidence, thiết kế và tự kiểm VQ-05…07. Xác định quan hệ cần thấy cùng lúc và lý do đổi khung nếu có.

[Scene 08 FB01](../../../docs/videos/procurement-inventory/script/08-goods-issue-request.vi.md) là mẫu giải thích nghiệp vụ phức tạp bằng cùng một ví dụ xuyên suốt. [Scene 09 FB01](../../../docs/videos/procurement-inventory/script/09-goods-issue.vi.md) và [Scene 05 VP05 FB01](../../../docs/videos/procurement-inventory/vp05-review.vi.md) là mẫu giữ ngữ cảnh UI.

Người xem: khách hàng/nhà tuyển dụng xem portfolio, trên desktop và **điện thoại**; voice VI, chữ trên hình EN, phụ đề EN burn-in (VI/EN SRT kèm). Họ không biết Mini ERP; họ cần hiểu **giá trị nghiệp vụ** trong vài giây mỗi beat, không cần học thao tác.

## Quy trình (8 bước, nặng nhẹ theo rủi ro)

Đầu vào tối thiểu: mục tiêu scene, nội dung nghiệp vụ, voice script + audio đã duyệt, dataset và UI evidence, house style, scene đã nghiệm thu. **Ảnh reference riêng cho scene là tuỳ chọn**; không có thì agent tự thiết kế ([visual-creation.md](references/visual-creation.md)) với cùng tiêu chuẩn.

1. **Understand.** Nghe/đọc voice VI, script EN, storyboard (nếu có), reference (nếu có). Viết 1 câu: *scene này muốn người xem nhớ điều gì?* Đối chiếu mọi quan hệ/trạng thái/số liệu/đơn vị với tài liệu nghiệp vụ và dataset Test. Reference là gợi ý thẩm mỹ, **không phải nguồn nghiệp vụ** (ref 09-C vẽ ba năng lực hội tụ vào PR — sai; FB-03). **Đối chiếu lời thoại với nghiệp vụ thực tế** (docs 02/03 + code/UI) trước khi thiết kế: từ nào có thể hiểu sai cơ chế (Scene 03: "kế thừa" ≠ sao chép tự động; dòng PR được gắn với dòng HĐ) → hình thể hiện đúng nghiệp vụ, không đổi lời thoại đã duyệt, báo BA.
2. **Discover & Reuse.** Đọc README (house style + pipeline), scene đã nghiệm thu gần nhất cùng loại, templates và kho minh hoạ có sẵn (visual-creation.md §1). Liệt kê still 4K/boxes.json đã có trước khi tính chụp lại (gồm cả still lịch sử của dataset). **Xác định những gì voice nói có thể chứng minh bằng sản phẩm thật** — danh sách này là đầu vào của bước 3. Không viết lại thứ templates đã làm.
3. **Design.** Lập bảng **đối chiếu voice** rồi **beat sheet** (storytelling.md): mỗi câu/vế voice (mốc silence map) → thông điệp → Explain hay Prove (hay cả hai) → evidence thật phù hợp **đúng câu đó** (không đặt evidence vì có sẵn) → (nếu chọn infographic dù đã có evidence: lý do) → điểm nhấn → camera/animation → thời gian quan sát → trạng thái kết. Tỷ lệ UI/infographic ghi để tự kiểm, không phải mục tiêu. Khi refinement: liệt kê và giữ ưu điểm của bản trước (storytelling.md §Refinement). Không có reference → với mỗi beat chọn cấu trúc thông tin, ẩn dụ, 2–3 phương án bố cục, chọn một (visual-creation.md §3–4); vẽ minh hoạ còn thiếu bằng SVG (§5). Dựng trang ở **trạng thái cuối**, render **static preview**, tự phê bình concept (§6–7) và sửa trước khi animate.
4. **Implement** animation trên trang đã duyệt nội bộ, bằng pipeline có sẵn (`motion` page + `timeline.json` + `cues.json`, `build-ui-pages.mjs` cho camera trên still). Mốc `--d/--o` lấy từ silence map của audio. Connector chỉ qua `wire.js`. Preview vài khung trung gian trước khi render cả scene.
5. **Render** `node build-video.mjs <scene>.timeline.json`.
6. **Independent Visual Review** trên **MP4 đã render**, theo quality-review.md: contact sheet có timestamp, frame full-size tại mọi mốc chuyển, đo hình học khi có sơ đồ, đọc thử như người xem điện thoại.
7. **Self-fix & Recheck.** Sửa nguyên nhân gốc (template/layout), render lại, review lại *các vùng đã chạm và vùng lân cận*.
8. **BA Handover** chỉ khi Quality Gate PASS; báo cáo gồm đã kiểm gì, bằng cách nào, điều **chưa** kiểm được (ví dụ: chưa xem realtime có âm thanh).

Mức kiểm chứng theo rủi ro: scene chỉ đổi timing → contact sheet + frame mốc; scene có sơ đồ/connector → thêm đo hình học và khung trung gian; scene UI evidence → thêm kiểm đọc chữ trong khung đã chọn và dữ liệu nhạy cảm; scene mới hoàn toàn → toàn bộ.

## Nguyên tắc bắt buộc

- **Nghiệp vụ đúng trước, đẹp sau.** Không vẽ quan hệ, trường, trạng thái, năng lực không tồn tại. Nhãn trên hình khớp voice, dataset và UI thật.
- **Một thông điệp — một điểm nhấn mỗi khoảnh khắc, đúng lúc voice nói** (semantic synchronization, kể cả khung trung gian và lúc đổi thông điệp). Dẫn mắt tới nhóm thông tin mà voice đang giải thích.
- **Evidence First — Reuse Before Capture.** Điều voice khẳng định sản phẩm làm được phải có UI thật chứng minh; không dùng infographic thay UI evidence phù hợp chỉ vì dễ thiết kế/animate hơn, và không bỏ mô hình giải thích/chuyển tiếp để tăng tỷ lệ UI. UI thật chụp trên Test, EN; dùng lại still 4K đã có (kể cả still lịch sử, sau khi kiểm tên hiển thị); không đổi dataset để tái hiện lịch sử, không giả lập/chỉnh ảnh UI. Evidence không phù hợp → tìm evidence khác hoặc infographic chính xác. Trình bày UI theo [ui-evidence.md §3](references/ui-evidence.md#ui-context), không annotation che UI.
- **Tự thiết kế không phải lý do hạ chuẩn** (và không phải lý do thay sản phẩm thật). Không có image generation; visual là vector HTML/CSS/SVG có chủ đích, đạt cùng chuẩn với scene có reference. Không biến mọi beat thành hàng thẻ chữ + icon giống nhau: chọn bố cục theo cấu trúc thông điệp, có minh hoạ khi cần. Chỉ hỏi BA khi nghiệp vụ chưa rõ, định đổi art direction đáng kể, hoặc không tạo được visual đạt chuẩn.
- **Dùng lại trước khi tạo mới:** pattern đã nghiệm thu, templates, `wire.js`. Không mở rộng utility khi chưa có nhu cầu thực tế; nếu cần, đề xuất BA.
- **Bảo toàn ưu điểm đã có.** Refinement không được cải thiện tiêu chí này bằng cách làm suy giảm tiêu chí khác.
- **Không sửa scene/video đã nghiệm thu** trừ khi BA giao. Lỗi tìm thấy ở đó → ghi nhận, báo BA.
- **Không PASS vì "chạy được".** Render thành công, toạ độ tính đúng, giống reference, vài frame ổn — đều *không* phải bằng chứng chất lượng. Chỉ MP4 đã render được xem như người xem thấy mới là bằng chứng.
- **Trung thực về phạm vi review:** agent hiện không nghe được audio và không xem được chuyển động realtime; nói rõ đã thay bằng gì (silence map, loudness, khung dày 4–10 fps).
- Quy trình repo: Docs First, không commit/push khi chưa được phép, Test-only khi quay ([AGENTS.md](../../../AGENTS.md)).
