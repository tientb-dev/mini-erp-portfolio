# Post-PO Common UI/UX Refinement (Phase B) · Chờ Independent Review (Phase C) và BA

Ngày kiểm chứng 07/12/2026. Nhánh `feat/post-po-ui-ux-refinement`, baseline `732eaf6` (main sau Phase A, cây trùng `a0d3ba6`). Không đổi Business Rule, Authorization, Workflow, API hay schema.

## Hạng mục

| Mục | Nguyên nhân gốc | Thay đổi |
| --- | --- | --- |
| B1 Header DataGrid | Theme đặt `--DataGrid-containerBackground` (MUI X v7); MUI X 9.17 tô header filler bằng `--DataGrid-t-header-background-base` lấy từ `palette.DataGrid.headerBg`. Mọi cột list dùng `width` cố định. | `palette.DataGrid.headerBg` + viền dưới cho filler (theme). DataTable: cột có `flex` lấy `width` khai báo làm `minWidth`. PO/PR/HĐ list thêm `flex` cho cột văn bản dài; ngày PO 128→150 (header "Ngày giao dự kiến" bị cắt). |
| B2 Trạng thái grid | Dải sáng giữa header `#E8EEF5` và dòng chẵn `#F5F7FA` quá hẹp; hover `#EDF2F7` trùng header; selected `#EFF5FF` gần trùng dòng chẵn. | Hover `#E6EFFC` (sắc xanh), selected `#D6E4FA`, selected+hover `#CADCF7` (token mới) cho DataTable và ScrollTable. Header giữ nguyên. |
| B3 Inline validation SL | `issues` chỉ tính sau khi bấm Lưu/Gửi duyệt. | Trước hành động: vượt hạn mức/thừa thập phân báo ngay khi gõ; rỗng/0 báo khi rời ô; gõ lại ẩn lỗi "đang nhập dở" tới lần rời ô sau. Hành động vẫn kiểm toàn bộ và focus lỗi đầu. |
| B3.1 Hạn mức sửa | Grid chỉ có "SL còn được đặt" (`remainingToOrder`), validation dùng `availableQuantity`. | Tooltip trung tính ở ô SL đặt (`ValidationTooltip hint`) và lỗi `quantityLimitHeld` nêu "còn được đặt N + số lượng PO này đang giữ" khi hai giá trị khác nhau. Không thêm nguồn tính hạn mức. |
| B4 Bắt buộc theo hành động | Helper "Bắt buộc khi gửi duyệt." chỉ hiện khi đã lỗi. | Helper trung tính luôn hiện ở Người duyệt, Ngày giao dự kiến, Điều khoản thanh toán, Địa điểm giao hàng; chuyển đỏ khi Gửi duyệt thiếu. `*` vẫn chỉ cho bắt buộc khi Lưu. |
| B5 Lịch sử trống | `DocumentHistoryTable` trả `Typography` trần. | Dùng `DocumentEmptyState` (icon History). |
| B6 Xóa dòng PO | Riêng PO thiếu `color="error"` (HĐ, PR, Hồ sơ, Workflow, File đã có). | Thêm `color="error"`. |
| B6.1 Đổi mã PO | Quyết định BA. | `SwapHorizontalCircleOutlined` (chỉ bản compact của PO). |
| B7 Ngữ cảnh Thêm hàng | Popup lọc theo NCC + tiền tệ nhưng không hiển thị. | Description readonly "NCC **…** · tiền tệ **…** (theo PO)"; empty phân biệt "không còn dòng cần đặt" và "không khớp từ khóa". |

Common bị ảnh hưởng: `theme.ts`, `DataTable`, `ScrollTable`, `DocumentNumericInput` (`onBlur`), `ValidationTooltip` (`hint`), `PersonPickerField` (gợi ý danh sách ưu tiên hơn helperText khi mở), `DocumentHistoryTable`. FRONTEND.md đồng bộ: COMMON-DOC-GRID-001, COMMON-EDITABLE-GRID-002, FE-VALIDATION-001, *Header grid, trường View và dialog*.

## Kiểm chứng

- Web `vitest run`: 31 file, 240 test pass (thêm test B3/B3.1/B4 và B7). Build (`tsc --noEmit` + vite) pass. Web không có script lint. API không đổi nên không chạy API regression.
- Chromium, API + PostgreSQL `mini_erp_test` (dữ liệu tạo qua service thật: PR 8 dòng tên dài, hai NCC, PO nháp giữ 2/3, PO chờ xác nhận có lịch sử). 1366×768 và 2560×1440. Ảnh: [`docs/screenshots/post-po-ui-ux/`](../screenshots/post-po-ui-ux/).
- Resize cột flex vẫn kéo hẹp được (165→100→50px). Cuộn ngang ở 1366 giữ nguyên.
- Review độc lập (subagent): sửa lỗi cờ "đã rời ô" không được reset khi gõ lại và fallback tên NCC; xác minh lại ảnh 07/08.

## Ngoài phạm vi, cần BA quyết định

1. Grid dòng PO (`ScrollTable`, cột cố định) vẫn tràn ngang nhẹ ở 2560; cột cuối nằm dưới cột Thao tác sticky. Đề xuất cho cột văn bản dài của ScrollTable co giãn tương tự B1.
2. PR cũng có Người duyệt/Người tiếp nhận chỉ bắt buộc khi Gửi duyệt; có thể áp cùng helper B4.
3. Lịch sử có dữ liệu sát tiêu đề "Hàng hóa" bên dưới (khoảng cách nhỏ hơn trạng thái trống).
4. Danh sách PR: nút Làm mới bị đẩy về cuối hàng thứ hai ở 1366 (đã tồn tại trước Phase B).

## Phase C.1 — Sửa theo review và bàn giao kiểm chứng độc lập

Ngày 07/12/2026, nhánh `feat/post-po-ui-ux-refinement`, baseline `732eaf6`, HEAD Phase B `55c0140`. Mã Phase C.1 ở commit `026808d`. Commit cập nhật hồ sơ này lưu evidence của Phase C và C.1. Mười ảnh Phase C được giữ nguyên. Kết quả dưới đây là self-review và smoke tích hợp của Implementation Agent.

| Mục | Kết quả và cách kiểm lại | Ảnh C.1 |
| --- | --- | --- |
| C-01 | **PASS.** `ScrollTable` đặt lại cả màu nền hàng khi selected-hover để thắng rule MUI. Ở PO nháp, chọn và hover lần lượt hàng lẻ/chẵn, so màu thân hàng với ô sticky trái/phải. Các trạng thái normal, striped, hover, selected và selected-hover cho đúng token. Kiểm thêm grid HĐ và PR ở chế độ chỉnh sửa bằng phản hồi GET giả lập trạng thái nháp. | `04`, `18-*` |
| C-02 | **PASS.** `poLineIssue` tách sai định dạng, quá 15 chữ số phần nguyên, quá ba chữ số thập phân, quá hạn mức và giá trị nhập dở. Trong ô SL đặt, thử `abc`, `1234567890123456`, `1,0001`, `4`, `3`, chuỗi rỗng và `1,` tại locale vi. Lỗi chắc chắn hiện khi focus còn ở ô. Blur kiểm lại giá trị nhập dở, nhập hợp lệ xóa lỗi. Không gọi API theo từng phím gõ. | `05` |
| C-03 | **PASS.** Chặn thêm hàng lúc tải hoặc lỗi. Dùng lỗi của DataTable và chỉ thông báo không có dòng có thể thêm sau khi tải thành công. Giả lập 503 lần đầu, xác nhận thông báo hết dòng vắng mặt, sau đó Làm mới để tải lại. Kiểm cả lỗi khi đã có lựa chọn. | `11–12` |
| C-04 | **PASS.** Tên NCC được trim và dùng placeholder vi/en khi thiếu. Hợp đồng dữ liệu hiện hành chỉ cung cấp ID và tên, không có mã NCC đáng tin cậy tại editor. Không thêm API chỉ để lấy mã cho trường hợp này. | `19` |
| BA-01 | **PASS.** `PoList` ưu tiên tên và số HĐ NCC, hạn chế độ rộng hai cột tên người. Ở 2560, mặc định đo được 701/234 px, hai cột tên người 170/180 px. Kéo, reload, Khôi phục độ rộng và đo lại. HĐ và PR giữ phân bổ cho tên dài. Kiểm lọc cả ba danh sách và sort PR. | `01-*` |
| BA-02 | **PASS.** `PoLineGrid` cho tên hàng/mô tả chia phần dư, giữ độ rộng cột số và hit area. Mã hàng sticky cùng mã PR từ breakpoint sm. Ở 2560, bảng/khung đều 2.238 px trên fixture. Ở 1366, bảng 2.234 px trong khung 1.044 px, hai mã vẫn đọc được khi cuộn hết phải. Kiểm thêm 768 px và bỏ sticky trái ở 390 px để hai mép không đè nhau. | `02–03` |
| BA-03 | **PASS, giữ source Tabs.** Sau chuyển tab bằng click, tự chuyển vì validation, thêm dấu lỗi vào label và resize, Chromium xác nhận indicator khớp vị trí/chiều rộng của tab active, `aria-selected`, `aria-controls` và panel trỏ đúng. Chụp sau khi indicator ổn định. | `06–10` |
| BA-04 | **PASS.** Layout PR/PO thêm 8 px phân khu dưới lịch sử có dữ liệu. Lịch sử rỗng giữ bố cục cũ. HĐ được kiểm riêng vì dùng `ScHistory` và tab hàng hóa khác. | `07–10` |
| BA-05 | **PASS.** Trước sửa, khi lọc từ có hàng sang rỗng, phần chữ có thể rơi dưới pagination trong frame MUI giữ chiều cao vùng dữ liệu cũ. Common DataTable giới hạn căn giữa của thông báo ở vùng rỗng khi bảng tự co. Đo bounding box ngay sau khi lọc và sau khi ổn định. Kiểm rỗng, lỗi, loading, ít dòng và 36 dòng mô phỏng, gồm sang trang 2 ở 1366 và 2560. Danh sách nhiều dòng vẫn có thể cần cuộn nội dung dialog để tới pagination. | `11–15`, `20` |
| BA-06 | **PASS.** Chọn một dòng, tìm từ khóa không khớp, xác nhận footer đếm dòng ngoài kết quả, xóa từ khóa và thấy checkbox còn chọn. Bấm Thêm để đối chiếu đúng dòng. Làm mới giữ lựa chọn còn đủ điều kiện; kết quả tải mới loại dòng đã mất điều kiện khỏi số đếm và tập xác nhận. Lỗi tải khóa nút Thêm. | `13` |
| BA-07 | **PASS.** `PrPageEditor` hiển thị helper cho Người duyệt và Người tiếp nhận, dùng lỗi theo trường khi gửi/gửi lại mà chưa chọn. Lưu nháp giữ hành vi cũ. Cảnh báo eligibility tiếp tục dùng tín hiệu API. Test Web bao phủ cả Nháp và Bị từ chối. | `16–17` |

### Kiểm chứng và fixture

- **Web regression PASS** với 31/31 file, 243/243 test. `pnpm build` đạt cho API và Web, gồm typecheck. Vite vẫn cảnh báo chunk trên 500 kB. `git diff --check` đạt. Graphify đã cập nhật bằng AST; ba file SQL bị bỏ qua do thiếu parser SQL.
- **Visual self-review PASS trong phạm vi kiểm** với Chromium ở 1366×768 và 2560×1440, thêm 768×1024 cho cột sticky và 390×844 cho grid/picker. Đã mở ảnh, kiểm vị trí indicator, dòng số, biên sticky, tín hiệu tải/rỗng/lỗi và bản vi/en. So sánh với HĐ OA6.5b, PR OA3.5, PO6 và ảnh Phase C. Review Common nội bộ phát hiện nguy cơ vùng sticky vượt chiều ngang mobile; sửa và kiểm lại trước bàn giao. Bản mobile vẫn dùng vùng cuộn riêng của `DocumentTotals` khi số tiền dài.
- **API Test smoke PASS.** Xác minh Compose của workspace, `127.0.0.1:5442/mini_erp_test`, owner `mini_erp`, volume `mini-erp-portfolio_pgdata` và storage `.local/dossiers-test`. Dùng `SC-2026-000002`, `PR-2026-000002`, `PO-2026-000002` (Nháp, v1) và `PO-2026-000003` (Chờ xác nhận, v3) để kiểm đọc. Tạo hai chứng từ riêng qua API, sau đó bấm Lưu nháp với người xử lý bỏ trống và Gửi duyệt qua UI với ứng viên thật.
  - `PO-2026-000004` do admin tạo. Từ Nháp v1 → Nháp v2 → Chờ duyệt v4. Dòng nguồn PR ID 6 giảm SL còn đặt từ 6 xuống 5 khi lưu, giữ 5 sau gửi duyệt.
  - `PR-2026-000003` do Sales tạo từ `SC-2026-000002`. Từ Nháp v1 → Nháp v2 → Chờ duyệt v4. Người duyệt Trưởng bộ phận Sales và người tiếp nhận Nhân viên mua hàng. Hai chứng từ mới giữ lại ở trạng thái trên. Fixture cũ giữ trạng thái và version.
- **Giới hạn.** 503, tập 36 dòng và tên NCC thiếu được mô phỏng ở browser. Khả năng gửi lại từ Bị từ chối được kiểm bằng Web test, chưa chạy trình duyệt với API thật ở trạng thái đó. Không chạy full API regression vì diff không đổi backend hoặc hợp đồng dữ liệu và bootstrap integration có thể ghi đè fixture. Quyền, workflow, reservation, khóa concurrency, transaction và dossier giữ nguyên theo diff và source.

### Evidence và bước review tiếp theo

- [Phase C trước khi sửa](../screenshots/post-po-ui-ux-phase-c/) và [Phase C.1 sau khi sửa](../screenshots/post-po-ui-ux-phase-c1/). Số đầu tên file tra theo bảng trên.
- Independent reviewer tập trung vào selected-hover ba consumer, popup chuyển từ nhiều hàng sang rỗng, lỗi khi đang có lựa chọn và focus khi PR thiếu người tiếp nhận sau khi đã chọn người duyệt. Có thể dùng hai fixture PO cũ để tái hiện layout và tạo PR nháp riêng nếu cần kiểm lại đường Lưu/Gửi duyệt mà không dùng lại chứng từ đang chờ duyệt.
- Deferred giữ nguyên đối với toolbar Làm mới PR ở 1366 và các hạng mục nghiệp vụ/kỹ thuật từ giai đoạn trước. Phase C.1 đã xử lý grid PO ở 2560, required PR và khoảng cách lịch sử trong phạm vi BA giao.

## Phase C.3 — Kiểm chứng đóng đợt

Ngày 07/12/2026, nhánh `feat/post-po-ui-ux-refinement`, baseline đã review `953cc5e`. **READY cho BA acceptance.**

- **N-01 và R-04 đóng.** Popup Thêm hàng PO dùng chiều cao grid suy ra bằng cách trừ một khoản cố định từ viewport. Khi mô tả NCC/tiền tệ hoặc alert đổi chiều cao, grid và DialogContent có thể cùng cuộn, đẩy pagination ra sau footer. Popup chuyển sang co grid theo không gian thực còn lại. `FormDialog` chỉ mở thêm tùy chọn `constrainContent` để cho phép bố cục này; `AddPoItemsDialog` là nơi duy nhất bật tùy chọn. Search, refresh, selection, pagination, eligibility và luồng xác nhận giữ nguyên. Popup trên màn rộng có thể hiển thị nhiều hàng hơn trước.
- **Chromium PASS** ở 1366×768, 2560×1440 và 390×844. Dùng `PO-2026-000002` trong PostgreSQL Compose Test, mô phỏng 36 dòng, tên NCC dài có xuống dòng, dữ liệu rỗng và 503 rồi Làm mới thành công. Đã kiểm trang 2, cuộn tới mép cuối, tìm kiếm không khớp và giữ checkbox khi quay lại kết quả. Đo chênh lệch `scrollHeight - clientHeight` của paper và DialogContent đều **0 px** ở cả ba viewport trong các trạng thái đã kiểm. Header, pagination và footer cùng nằm trong vùng nhìn. Chỉ vùng dữ liệu cuộn khi cần. Đã mở và đối chiếu [ảnh Phase C.3](../screenshots/post-po-ui-ux-phase-c3/) với [ảnh Phase C.1 trước sửa](../screenshots/post-po-ui-ux-phase-c1/14-picker-many-1366.png).
- **BA-07 PASS.** Test Web bao phủ Nháp/Bị từ chối khi đã lưu người duyệt hợp lệ và còn thiếu riêng người tiếp nhận. Gửi duyệt hiện lỗi đúng trường, mở tab Người phê duyệt, focus `pr-receiver`, giữ người duyệt hợp lệ và không phát request. Lưu nháp phát đúng một request lưu.
- **BA-01 PASS.** Trên Chromium 2560×1440, cột NCC mặc định khoảng 701 px, sau kéo 496 px, reload phục hồi đúng 496 px. **C-02 đã xác minh** gõ được `.5` trong en và `,5` trong vi. Ô chưa báo lỗi khi đang gõ, báo khi blur; `0.5`/`0,5` hợp lệ. Giữ định dạng hiện hành. Trong một lượt tự động hóa, tooltip validation bắt click khi quay lại ô; thao tác quay lại bằng bàn phím và sửa số hoàn tất. Tooltip nằm ngoài diff C.3.
- **Regression PASS.** Hai file mục tiêu đạt 29 test, full Web đạt 31 file và 245 test. Build API/Web và Web typecheck đạt. Lint không có script/cấu hình Web riêng. `git diff --check` đạt, Graphify đã cập nhật AST. Review độc lập nội bộ không thấy blocker trong tùy chọn layout và test PR.
- **Ranh giới.** C.3 dùng Test ở `127.0.0.1:5442/mini_erp_test` với storage `.local/dossiers-test`. Không tạo/sửa chứng từ hoặc reset dữ liệu. Backend, schema, API contract, authorization, workflow, reservation, concurrency và dossier giữ nguyên. Full API regression nằm ngoài phạm vi lần này vì diff thuần frontend; xem smoke Lưu/Gửi duyệt thật trong Phase C.1.
- **Deferred/accepted trade-offs.** R-01 tràn ngang `DocumentTotals` mobile là deferred ưu tiên cho Common PO/PR. R-02 sticky mobile và R-03 hai thông báo lỗi picker là trade-off được chấp nhận. R-05 helper luôn hiện được deferred. BA-05 cần kiểm lại CSS variable của overlay khi nâng MUI. Tooltip validation có thể bắt click khi quay lại ô SL đặt sau blur, được ghi nhận là lỗi UX deferred. Các mục PR toolbar, fixture, cảnh báo bundle Vite và kiến trúc picker giữ trạng thái deferred.

**BA ACCEPTANCE — PASS, 07/12/2026.** BA chấp nhận Phase C.3 tại `29630fc`, gồm hành vi quantity parser hiện tại đối với `.5`/`,5`, và phê duyệt đóng Post-PO Common UI/UX Refinement khi PR hoàn tất.
