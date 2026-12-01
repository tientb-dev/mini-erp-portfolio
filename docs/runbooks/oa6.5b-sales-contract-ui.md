# OA6.5b – UI Hợp đồng bán (Phase 5.2.3)

**Trạng thái:** BA ACCEPTED (OA6.5b và UI Polish `811fc6c`, gồm mọi deviation đã báo cáo). Branch `feat/document-business-refinement`, nền `ae48dc0` (OA6.5a BA ACCEPTED 2026-12-01). Quyết định: [OA6.5 review §8](oa6.5-ui-review.md#8-quyết-định-ba-2026-11-30). Chuẩn UI: [FRONTEND – HĐ bán OA6.5b](../architecture/FRONTEND.md).

## 1. Thay đổi

| Hạng mục | Nội dung |
|---|---|
| W1 Danh sách | 10 cột (Mã HĐ, Số hợp đồng, Tên, Khách hàng, Sales, Ngày HĐ, Ngày giao dự kiến, Số dòng, Trạng thái, Ngày tạo); bỏ cột Thao tác; mã HĐ mở Edit/View; search, lọc trạng thái/Sales/khách hàng, khoảng ngày HĐ, sort (mã, ngày HĐ, ngày tạo), phân trang server, URL giữ trạng thái; empty state gợi ý tạo chỉ khi có CREATE. |
| W2 Editor | `ScEditor` Full Page cho `/sales-contracts/new`, Edit (DRAFT + quyền), View; tab Thông tin chung mặc định; form 12 cột; PM theo `ASSIGN_PM` (ô lý do khi thay PM đã lưu, readonly + giữ nguyên khi thiếu quyền, Phân công lại cạnh trường khi ACTIVE); file một ô với chọn/thay/xóa/tải; metadata người tạo/cập nhật chuyển sang Lịch sử. Đã xóa dialog Tạo/Sửa, dialog dòng, menu dòng. |
| W3 Grid | `ScLineGrid` nhập trực tiếp; thêm dòng focus ô mã; kính lúp → `ProductPicker single` (điền mã/tên/mô tả/ĐVT, xác nhận ghi đè, giữ số lượng và ghi chú); cảnh báo trùng mã; validation inline giữ chiều cao, ô lỗi có tooltip, focus ô lỗi đầu; sticky header, cuộn ngang; View readonly. |
| W4 Tabs | PR: 10 cột, phân trang server qua API PR hiện có, Tạo PR theo `canCreatePr` mở trang tạo PR với HĐ điền sẵn và khóa (`PrPageEditor` nhận `salesContractId`), quay lại giữ tab. Ghi chú: append-only, mới nhất trước. Lịch sử: thời gian, hành động, người thực hiện, trạng thái, chi tiết before → after (trường mới, PM, file tải được, dòng hàng), không có Vòng. |
| W5 Footer | Lưu nháp / Chốt hợp đồng (POST/PUT OA6.5a, chốt thẳng khi tạo); Hủy hợp đồng khóa theo `canCancel` + lý do ở footer; confirm Chốt/Hủy nêu mã + tên + hệ quả, Hủy bắt buộc lý do; chống double-submit; giữ request key khi retry; `fieldIssue` mở đúng tab/trường/ô; lỗi khác dùng Action Result và giữ dữ liệu; Dirty Guard khi rời trang, không hỏi khi đổi tab và sau khi lưu (U01). |
| Common | `ProductPicker` thêm `single` (multi của PR không đổi). Test helper `mockApi` ghi thêm PUT và body FormData. |

## 2. Kiểm thử

- Vitest: `sales-contracts.test.tsx` 13 test (danh sách, empty state, Create/tabs/ngày mặc định, lưu một lần + mở HĐ, validation chốt, grid inline + focus + xóa, picker single + ghi đè, fieldIssue + trùng số + retry key, Edit PM + lý do + version + id dòng, thiếu ASSIGN_PM, View ACTIVE + U02, Hủy có lý do, tab PR + Tạo PR, Ghi chú/Lịch sử). Toàn bộ web: 27 file, 213 test pass.
- `pnpm --filter web build`, `pnpm --filter api build`, `git diff --check`: đạt.
- UAT Chromium trên Test DB (user `sales`): tạo HĐ, nhập 3 dòng (1 dòng điền từ danh mục), lưu nháp → mở Edit không hỏi Dirty Guard (U01); chọn PM, đính kèm file, chốt trực tiếp; View ACTIVE chỉ đọc; tab PR (Tạo PR điền sẵn + khóa HĐ, Back về tab PR), Ghi chú, Lịch sử; HĐ demo có PR: Hủy bị khóa kèm lý do (U02). Console không lỗi ứng dụng.

## 3. Screenshot (`docs/screenshots/oa6.5b/`)

1366×768: `01-list`, `02-create-general`, `03-edit-general-pm-file`, `04-lines-inline`, `05-view-active`, `06-tab-pr`, `07-tab-notes`, `08-tab-history`, `09-confirm-activate`. 1920×1080: `10-1920-general`, `11-1920-lines`, `12-1920-validation-tabs`.

## 4. Ghi chú / deviation

1. Bố cục form: Mã 2 · Số 3 · Tên 7 / Khách hàng 6 · Ngày HĐ 3 · Ngày giao 3 / Sales 4 · PM 4 · Đơn vị 4 / Diễn giải 7 · File 5 – thay tỷ lệ 4/8, 8/4 của assessment để Sales và PM cùng hàng (yêu cầu W2).
2. Tab hiện hành ghi vào URL bằng `history.replaceState` (ngoài router) để đổi tab không kích hoạt Dirty Guard.
3. Grid ở 1366 cuộn ngang (tổng độ rộng cột ~1300px) để không ép cột hẹp; cột Thao tác sticky phải.
4. Xóa dòng dùng Confirm Dialog (giống PR), chỉ đổi state editor.
5. File vừa chọn nhưng chưa lưu tải về từ bản cục bộ trên trình duyệt (chưa có API tải file staging HĐ).

## 5. UI Polish (BA review 12 screenshot tại `23b8e7f`, chấp nhận 6 deviation §4)

| Mã | Xử lý |
|---|---|
| F01 | Độ rộng cột theo BA (160/180/280/220/160/130/150/80/110/120), nội dung dài có tooltip (`GridText`); Trạng thái cố định phải (`common-grid-actions`, grid render đủ cột bằng `columnBufferPx`), nên đứng cuối sau Ngày tạo; placeholder “Tìm kiếm hợp đồng...”. |
| F02 | Cột Tên/Mô tả/Ghi chú 320/320/280, Thao tác 100; Tên/Mô tả/Ghi chú một dòng 40px, khi focus nổi lên trên các dòng dưới (tối đa 8 dòng) để xem/sửa đầy đủ, không đổi chiều cao dòng; checkbox chọn dòng + `BulkDeleteRows` (chỉ đổi state editor); View không có checkbox/thao tác. |
| F03 | “Phân công lại” dạng text primary kèm icon, cùng hàng label PM, căn phải; ô PM giữ đủ rộng; Edit/View cùng bố cục. |
| F04 | Sales: viền/label/helper đỏ (`PersonPickerField` thêm `error`/`helperText`), không còn Alert vàng; PM chưa chọn có chú thích “Bắt buộc khi chốt”; thiếu PM/file khi chốt báo tại trường. |
| F05 | Đổi “Mã PR”. Ngày trống do seed-demo không truyền ngày (mapping API đúng): seed bổ sung ngày đề nghị/ngày cần hàng; giá trị trống hiển thị “—” muted. |
| F06 | “Chưa có đơn vị” muted (`ReadOnlyField muted`); placeholder “Chọn Sales phụ trách”, “Chọn PM phụ trách” (`PersonPickerField placeholder`); file đã đính kèm chỉ hiện dung lượng; lý do khóa Hủy: “Không thể hủy hợp đồng do đang được sử dụng trong chứng từ khác.” |

Kiểm thử: Vitest web 213/213 (HĐ thêm kiểm xóa hàng loạt, lỗi trường Sales, chú thích PM); web build, API build, `git diff --check` đạt. Screenshot `docs/screenshots/oa6.5b-polish/`: `01-list-1366`, `02-lines-edit-1366`, `03-lines-edit-1920`, `04-view-reassign-pm-1366`, `05-validation-general-1366`, `06-tab-pr-1366`.

Deviation polish: (1) Mã HĐ chưa cố định trái – DataGrid (bản community, cuộn ảo) không giữ được cột sticky trái; Trạng thái cố định phải nên chuyển ra cuối. (2) seed-demo dùng số hợp đồng sinh mỗi lần chạy (`HD-DEMO-xxxxxxxx`) để chạy lại được với ràng buộc unique. (3) Common chỉ mở rộng tùy chọn, không đổi mặc định: `PersonPickerField` (`error`, `helperText`, `placeholder`), `ReadOnlyField` (`muted`), `OwnerOrgUnitField` dùng `muted` cho “Chưa có đơn vị” (cũng áp dụng ở PR).
