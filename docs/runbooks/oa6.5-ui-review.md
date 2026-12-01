# OA6.5 – Review hiện trạng UI Hợp đồng bán

**Trạng thái:** BA đã duyệt (2026-11-30): triển khai đầy đủ Phase 5.2.3, tách OA6.5a (schema/API) → OA6.5b (UI) → OA6.6. Xem §8 và [runbook OA6.5a](oa6.5a-sales-contract-document-api.md).

**Căn cứ thiết kế:** [03 §9](../03-BUSINESS-RULES.md#9-hđ-bán) (Phase 5.2.3 BA đã chốt), [Assessment 5.2.3A §D](pr19-phase-5.2.3a-sales-contract-assessment.md#d-thiết-kế-đã-chốt-và-thay-đổi-cần-triển-khai), [FRONTEND](../architecture/FRONTEND.md) (HĐ bán · Phase 5.2.3, COMMON-DOC-*, COMMON-DETAIL-PAGE-001), [OA6.0 §5–§9](oa6.0-current-state-review.md), [handover](oa6.5-handover.md).

**Bằng chứng:** Chromium 1366×768, API + PostgreSQL `mini_erp_test` (seed-demo), user `sales`. Ảnh tại `docs/screenshots/oa6.5/`:
`01-list.png` · `02-create.png` · `03-draft-detail.png` (nháp, chưa dòng) · `04-line-dialog.png` · `04-draft-lines.png` (nháp, 2 dòng) · `05-active-detail.png` · `06-tab-pr.png` · `07-create-after-save-bug.png`.
Console: không lỗi ứng dụng (chỉ 401 do lần đăng nhập sai và cảnh báo `:nth-child` của Emotion).

## 1. Phát hiện chính

Thiết kế đích Phase 5.2.3 (full page Create/Edit/View, form 12 cột với trường mới, grid inline, một lần lưu toàn chứng từ) **chưa từng được triển khai** (Phase 5.2.3B). UI hiện tại là baseline: dialog header + lưu từng dòng. Schema/API thiếu các trường Phase 5.2.3. Do đó OA6.5 không chỉ là "thêm tab Ghi chú/Lịch sử" như handover §4 – BA cần chốt phạm vi (xem §6).

## 2. Đã đúng thiết kế

| # | Nội dung |
|---|---|
| OK1 | `DetailPageLayout` + breadcrumb + nút quay lại; StatusChip ở header, trạng thái không lặp trong tab. |
| OK2 | Danh sách: search/lọc/sort/page server-side, giữ URL khi quay lại, Làm mới reset đúng COMMON-LIST-002, `FilterToolbar`. |
| OK3 | Nút Tạo chỉ hiện khi có `SALES_CONTRACT.CREATE`. |
| OK4 | File HĐ: hiển thị tên/dung lượng/Tải xuống; lỗi "bắt buộc khi chốt" tại trường file. |
| OK5 | Dialog hủy bắt buộc lý do, nút xác nhận kiểu destructive. |
| OK6 | Grid hàng hóa dùng `ScrollTable`, `GridText`, `DuplicateCodeWarning`, sticky header. |
| OK7 | Tab PR chỉ hiện khi có `PR.VIEW`; footer có lý do khóa Chốt. |

## 3. Thiếu hoặc chưa đúng thiết kế

| # | Hiện trạng | Thiết kế đã chốt |
|---|---|---|
| F01 | Tạo/Sửa thông tin bằng `ScHeaderDialog` (02, 04-draft-lines). | Full Page Create/Edit/View; Create mở trang không ghi HĐ; DRAFT + quyền mở thẳng Edit. |
| F02 | Chỉ có Khách hàng, Sales, File, Đơn vị. | Thêm **Tên HĐ, Ngày HĐ** (bắt buộc, mặc định hôm nay), **Số HĐ thực tế, Ngày giao dự kiến, Diễn giải**; bố cục 12 cột 4/8 · 8/4 · 3/3 · 7/5. **Schema/API chưa có.** |
| F03 | Thông tin chung là khối InfoItem 4 cột cố định phía trên tabs, không phải tab. | Tab Thông tin chung (mặc định) dùng `DocumentFormGrid`, cùng bố cục Tạo/Sửa/Xem. |
| F04 | Thêm/sửa/xóa từng dòng qua dialog, mỗi thao tác một API call + version (04-line-dialog). | Grid inline, state cấp editor, một lần Lưu nháp/Chốt toàn chứng từ trong một transaction (03 §9.1). **API batch chưa có.** |
| F05 | Dòng chọn Nguồn (Mã chính/Mã tạm/Nhập tự do) bằng radio + dropdown mảng client-side. | Snapshot tự nhập; kính lúp mở Common `ProductPicker` single-select server-side chỉ để điền nhanh (F16/F17). Dòng có thêm **Ghi chú dòng**; bỏ cột "Loại mã". |
| F06 | Không có tab Ghi chú, Lịch sử. | Tabs: Thông tin chung / Hàng hóa / PR (PR.VIEW) / Ghi chú / Lịch sử. API đã có (OA6.1). |
| F07 | Chốt là thao tác riêng sau khi lưu; không chốt được ngay khi Tạo. | Chốt trực tiếp trên Create/Edit, cùng validation, có confirm. |
| F08 | Danh sách 6 cột + cột Thao tác (menu ⋯ Sửa/Chốt/Hủy). | Bảng: mã, số thực tế, tên, khách hàng, Sales, ngày HĐ, ngày giao, số dòng, trạng thái, ngày tạo; **bỏ cột thao tác**; toolbar 2 hàng thêm khoảng ngày HĐ. |
| F09 | Empty state danh sách luôn dùng một câu `sc.empty`. | F12: chỉ gợi ý tạo khi có CREATE. |
| F10 | Tab PR: 5 cột, mảng không phân trang. | Assessment §E: thêm tên, ngày cần hàng, tổng tiền/tiền tệ, người đang xử lý; phân trang. (Có thể để sau – xem §6.) |
| F11 | Dialog Chốt/Hủy: tiêu đề "Chốt hợp đồng"/"Hủy hợp đồng", không nêu mã HĐ; sau khi xong không có Action Result. | COMMON-CONFIRM-001 / UI-15: tiêu đề Xác nhận…, nêu mã HĐ + hệ quả; popup kết quả. |

## 4. Vấn đề UX phát hiện

| # | Mô tả | Bằng chứng |
|---|---|---|
| U01 | **Tạo HĐ thành công nhưng dialog không đóng**, bật "Bỏ thay đổi chưa lưu?", không vào chi tiết, không có thông báo kết quả (F15 cũ vẫn còn). Người dùng dễ bấm Tạo lần nữa → HĐ trùng. | 07 |
| U02 | HĐ đã chốt có PR tham chiếu vẫn hiện nút **Hủy hợp đồng** bật; server sẽ trả `SALES_CONTRACT_IN_USE`. Nên khóa kèm lý do như nút Chốt. | 05 |
| U03 | Footer DRAFT có 4 nút ngang hàng (Hủy, Phân công PM, Sửa thông tin, Chốt); "Sửa thông tin" là nút secondary trong footer thay vì chế độ Edit. | 04-draft-lines |
| U04 | Gợi ý file "Không bắt buộc khi lưu nháp…" xuống 2 dòng làm cao khối thông tin; ô file không có nút thao tác trực tiếp ở trang (phải mở dialog Sửa). | 03 |
| U05 | "Đơn vị chịu trách nhiệm: Chưa có đơn vị" hiển thị đậm như giá trị thật (InfoItem không `muted`). | 03 |
| U06 | Hàng "Cập nhật lần cuối" lặp thông tin khi chưa ai sửa (05: = Người tạo). Có thể chuyển vào Lịch sử. | 05 |
| U07 | Mô tả yêu cầu bị cắt ellipsis ở 1366 – đúng chuẩn GridText, nhưng cột Tên chỉ 200px nên tên hàng cũng bị cắt. Grid inline mới sẽ cần tính lại độ rộng. | 04-draft-lines |
| U08 | Phân công PM nằm cùng hàng với thao tác nghiệp vụ chứng từ; ở ACTIVE footer chỉ còn Hủy + Phân công PM (không có primary). | 05 |

## 5. Common có thể tái sử dụng

`DetailPageLayout`, `DetailTabs`, `DocumentFormGrid`, `DocumentDatePicker`, `DocumentNumericInput`, `FileAttachmentCell`, `ProductPicker` (cần mode single – đã nêu trong FRONTEND), `ScrollTable`, `GridText`, `DuplicateCodeWarning`, `DocumentValidation`, `BulkDeleteRows`, `ActionButton`, `ActionResultDialog`, `FormDialog` (confirm), `DocumentRecordList` / `ActivityHistoryTable` / `ReadOnlyDocumentDialog` (Ghi chú, Lịch sử), `DocumentEmptyState`, `ListPageLayout`/`FilterToolbar`/`SearchInput`/`DataTable`. Mẫu editor: `procurement/PrPageEditor.tsx`, `PrLineTable.tsx`, `PrNotes.tsx`, `DocDetailView.tsx`.
Cần kiểm ảnh hưởng trước khi đổi: `ProductPicker` (thêm single), `FileAttachmentCell` (slot một file + tải qua URL HĐ).

## 6. API/schema còn thiếu (nếu theo thiết kế đầy đủ)

| # | Nội dung |
|---|---|
| S01 | Cột `sales_contracts`: tên, số HĐ thực tế, ngày HĐ, ngày giao dự kiến, diễn giải; `sales_contract_lines.note`. Migration + validation + History field. |
| S02 | API lưu batch (header + dòng + file intent, `intent` draft/finalize, version, request key chống tạo trùng) thay cho POST/PATCH/DELETE từng dòng; bỏ endpoint dòng cũ sau khi kiểm caller (seed-demo, test). |
| S03 | List: trường mới, lọc khoảng ngày HĐ, search theo số/tên HĐ. |
| S04 | (Tùy chọn) Tab PR phân trang + projection đủ cột. |
| S05 | Bỏ `productId`/`temporaryProductId` trên dòng HĐ nếu BA giữ quyết định "danh mục chỉ điền nhanh, không ghi FK" (assessment §F.1). |

## 7. Đề xuất để BA chốt

- **P1 – Phạm vi OA6.5.** (A) *Tối thiểu theo handover*: thêm tab Ghi chú/Lịch sử, sửa U01/U02/F09/F11, khối file thao tác ngay tại trang; giữ dialog + lưu từng dòng; ghi nợ Phase 5.2.3. (B) *Triển khai đủ Phase 5.2.3* (F01–F08, S01–S03, S05) – thay đổi schema/API lớn, nên tách OA6.5a (API/schema) + OA6.5b (UI). **Đề xuất B**, vì CLAUDE.md ưu tiên kiến trúc đích và OA6.6 sẽ Clean Reset (không phải lo dữ liệu cũ), làm A rồi B sẽ làm lại UI hai lần.
- **P2 – Tab mặc định & thứ tự**: Thông tin chung / Hàng hóa / PR / Ghi chú / Lịch sử; Create chỉ hai tab đầu.
- **P3 – Hủy HĐ**: khóa nút khi đang được PR/GIR tham chiếu (cần `actionPermissions`/cờ `inUse` từ API) hay giữ bật và báo lỗi server?
- **P4 – Phân công PM**: giữ ở footer hay chuyển thành action tại ô PM trong Thông tin chung (giống Phân công lại ở card PR)?
- **P5 – Cột Thao tác danh sách**: bỏ theo thiết kế (mở qua mã HĐ) hay giữ menu ⋯?
- **P6 – Tab PR mở rộng (F10/S04)**: làm trong OA6.5 hay backlog.
- **P7 – Trường "Cập nhật lần cuối"/"Người tạo"**: giữ trong Thông tin chung hay chỉ ở Lịch sử.

## 8. Quyết định BA (2026-11-30)

| Mã | Quyết định |
|---|---|
| P1 | Triển khai đầy đủ thiết kế đích Phase 5.2.3: OA6.5a schema/API/nghiệp vụ, OA6.5b UI, OA6.6 regression/UAT/Clean Reset. |
| P2 | Tabs Thông tin chung / Hàng hóa / PR / Ghi chú / Lịch sử; Create chỉ hai tab đầu. |
| P3 | API trả khả năng hủy và lý do bị khóa, không tiết lộ chứng từ ngoài Data Scope. |
| P4 | PM chọn trực tiếp trên form Create/Edit, lưu cùng HĐ; HĐ đã chốt giữ nghiệp vụ phân công lại riêng. |
| P5 | Bỏ cột Thao tác ở danh sách. |
| P6 | Tab PR đủ cột, phân trang server-side. |
| P7 | Người tạo/Cập nhật lần cuối chuyển sang tab Lịch sử trên UI; backend giữ dữ liệu. |
| S05 | Dòng HĐ chỉ lưu thông tin hàng hóa theo hợp đồng, không lưu FK Product/Mã tạm. |
