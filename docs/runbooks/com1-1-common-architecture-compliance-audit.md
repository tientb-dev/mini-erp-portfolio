# COM1.1 — Common Architecture & Compliance Audit

- **Loại:** Discovery & Audit (docs-only). Không thay đổi code, test, schema, cấu hình.
- **Baseline:** `main` @ `a7b8ff3` (INV5.6, PR #70). Working tree: chỉ có `docs/runbooks/prod3-execution.md` (file riêng, giữ nguyên) và tài liệu này.
- **Phương pháp:** static audit trên [FRONTEND.md](../architecture/FRONTEND.md), skill `mini-erp-ui-ux`, source `apps/web/src` (shared components + 7 chứng từ). Không chạy trình duyệt, không chạy test suite. Mọi kết luận thị giác chưa kiểm trên trình duyệt ghi **NOT VERIFIED**.
- **Phạm vi chứng từ:** HĐ, PR, PO, ĐNNK, PNK, ĐNXK, PXK.

## 1. Executive Summary

**Đánh giá tổng thể.** Common ở tầng *component* đã đủ dùng và đã được dùng rộng: `DetailPageLayout`, `DetailTabs` (có cờ `invalid`), `PersonPickerField` (có `error`/`helperText`), `DocumentWorkflowNodes`/`WorkflowCardField`, `ActionButton`, `FormDialog`, `DataTable`/`ScrollTable`, `RowActionMenu`, `FilterToolbar`, `ActionResultDialog`, `DocActionDialog`. Chứng từ mới có thể dựng từ các khối này.

Điểm yếu nằm ở tầng **điều phối (orchestration)**, phần nối các component lại với nhau. Đây là nguyên nhân chính khiến lỗi nhất quán lặp lại qua nhiều vòng UAT:

1. **Validation orchestration không có Common.** Mỗi editor (7 nơi) tự viết `validate()`: chọn tab lỗi, tìm id để focus, tự tính `invalidTab`, tự quyết lỗi hiện ở trường hay ở banner. Quy tắc nằm trong FE-VALIDATION-001 nhưng không có điểm thực thi chung, nên mỗi feature mới lại diễn giải lại. COMMON-VAL-01 là hệ quả trực tiếp.
2. **Footer chứng từ là quy ước, không phải component.** COMMON-DOC-FOOTER-001 được tự ghép bằng `Stack` + `ActionButton` ở ~9 nơi; thứ tự, điều kiện disable và nút chính được quyết định cục bộ.
3. **Ba "document shell" song song:** `DocDetailView` (PR/PO/ĐNNK, cấu hình theo `cfg`), `GrPages` (PNK), outbound (`GirEditor`/`GirDetailView`/`GiCreatePage`/`GiDetailView`) và `ScEditor` (HĐ). Đây là hệ quả lịch sử, hợp lệ, nhưng làm lệch hành vi giữa nhóm chứng từ.
4. **Process gap:** không có test hợp đồng (contract test) nào khẳng định "Gửi duyệt thiếu người duyệt → trường lỗi + tab lỗi + focus" cho outbound; checklist UI dựa trên đọc tài liệu.

**Điểm mạnh cần giữ.** Component Common nhỏ, ít abstraction thừa, không có metadata engine; `PersonPickerField` đã có đủ API cho lỗi trường; PO/ĐNNK/PNK/PR là mẫu đúng cho validation người xử lý; `RowActionMenu`, `useListParams`, `FilterToolbar` đã chuẩn hóa tốt cho nhóm list mới; architecture test (`src/test/architecture.test.ts`) giữ ranh giới import.

**Khuyến nghị cốt lõi.** Không redesign. Trước PROD: sửa outbound theo mẫu PO/ĐNNK/PNK (đã có Common), và bổ sung một hook điều phối validation nhỏ chỉ khi BA đồng ý (xem BA-Q1). Footer/action availability chuyển sang COM3; list sang COM2.

## 2. Common Architecture Inventory

| Nhóm | Component / hook (`apps/web/src/shared`) | Trách nhiệm | Consumer chứng từ | Chuẩn |
|---|---|---|---|---|
| Page | `DetailPageLayout` | Tiêu đề, mã, trạng thái, back, breadcrumb, `footer`, fill layout | HĐ, PR/PO/ĐNNK (`DocDetailView`), PNK, ĐNXK, PXK | COMMON-DETAIL-PAGE-001, §11 |
| Page | `ListPageLayout`, `DataTable` | List fill, loading/empty/error, phân trang | 7 list | COMMON-LIST-*, §11 |
| Tabs | `DetailTabs` (`invalid`, `hidden`, `keepMounted`), `StickyPanelHeader` | Tab chi tiết, đánh dấu tab lỗi (`label *` + màu error + `aria-invalid`) | 7 chứng từ | COMMON-DOC-TABS-001 |
| Form | `DocumentFormGrid/Cell`, `Field`, `ReadOnlyField`, `DocumentDatePicker`, `DocumentNumericInput`, `QuantityInput` | Lưới header, input chuẩn | 7 chứng từ | COMMON-DOC-FORM-001 |
| Validation | `ValidationTooltip`, `ValidationMessage` | Lỗi ô grid (tooltip) và **hàng thông báo lỗi của grid** | PR, PO, ĐNNK, HĐ, PXK | COMMON-EDITABLE-GRID-002 |
| Validation | *(không có)* | Điều phối: tab lỗi → focus → lỗi trường → clear | — tự viết ở 7 editor | FE-VALIDATION-001 |
| Workflow | `DocumentWorkflowStepper`, `DocumentWorkflowNodes`, `WorkflowCardField` | Stepper, Approval Card | 7 chứng từ (HĐ không có workflow duyệt) | COMMON-WORKFLOW-CARD-001 |
| Workflow | `PersonPickerField`, `PeoplePicker`, `useSelectedPerson` | Chọn người xử lý; `error`/`helperText`/`warning` | PR, PO, ĐNNK, PNK, ĐNXK, PXK, HĐ (Sales/PM), `DocActionDialog` | COMMON-PICKER-001 |
| Workflow | `features/workflow/DocActionDialog` | Duyệt/Từ chối/Thu hồi/Hủy/Giao lại | PR/PO/ĐNNK, PNK, ĐNXK, PXK, list leave | COMMON-CONFIRM-001 |
| Actions | `ActionButton` | Icon + biến thể theo `action` (`void` = outlined error) | mọi footer | COMMON-BUTTON-001 |
| Actions | *(không có component)* | Footer chứng từ | tự ghép ~9 nơi | COMMON-DOC-FOOTER-001 |
| Actions | `RowActionMenu` / `rowActionColumn` | Menu `⋯` dòng | HĐ (chỉ khi `canIssue`), PO, ĐNNK, PNK, ĐNXK, PXK, Lô tồn; **PR chưa có** | COMMON-ROW-ACTION-001 |
| Content | `DocumentDossierPanel`/`PrDossierPanel`, `FileAttachmentCell`, `PrNotes`, `DocumentRecordList`, `DocumentTrace` | Hồ sơ, ghi chú, lịch sử, truy vết | 7 chứng từ (HĐ: `ScRecords`) | COMMON-FILE-CELL-001, Common Dossier |
| Feedback | `ActionResultDialog`, `ErrorAlert`, `ConflictAlert`, `ImpactConfirmDialog` | Kết quả thao tác, lỗi API, 409 | 7 chứng từ | UI-15 |
| List | `FilterToolbar`, `SearchInput`, `useListParams` | Thanh lọc, URL state | `useListParams`: PO, ĐNNK, PNK, ĐNXK, PXK, Tồn kho; **HĐ, PR tự quản URL** | COMMON-LIST-TOOLBAR-001, §11 |

**Dependency.** `shared` không import `features` (architecture test). `features/workflow` là module dùng chung cho mọi chứng từ có workflow. Outbound tự định nghĩa shell riêng (không đi qua `DocDetailView`), do đó không kế thừa cơ chế `invalidTab` của procurement.

## 3. Compliance Matrix

Ký hiệu: **C** COMPLIANT · **P** PARTIAL · **N** NON-COMPLIANT · **NA** NOT APPLICABLE · **NV** NOT VERIFIED.

| Nhóm | HĐ | PR | PO | ĐNNK | PNK | ĐNXK | PXK | Evidence chính |
|---|---|---|---|---|---|---|---|---|
| A. Page/tabs/footer layout | C | C | C | C | C | C | C | Tất cả dùng `DetailPageLayout` + `DetailTabs` |
| A. Dirty state / dirty guard | C | C | C | C | C | C | P | `beforeunload` có ở mọi editor trừ `GiCreatePage` (chỉ `leaveEditor`); xem F-07 |
| B. Field validation thông tin chung | C | C | C | C | C | P | P | Outbound: lỗi số lượng ở banner `ValidationMessage`, không ở trường header |
| B. Validation người xử lý (COMMON-VAL-01) | NA¹ | C | C | C | C | N | N | F-01 |
| B. Tab lỗi | C | C | C | C | C | N | P | ĐNXK không đặt `invalid`; PXK chỉ đặt cho tab general/details |
| B. Focus trường lỗi | C | C | C | C | C | NA² | C | ĐNXK chặn bằng disable, không có điểm focus |
| B. Clear lỗi khi hợp lệ | C | C | C | C | C | NA² | P | PXK xóa banner khi đổi tab, không khi chọn người duyệt |
| B. Không disable nút vì validation ẩn | C | C | C | C | C | N | C | `GirEditor.tsx` footer: `disabled={!valid …}`; F-02 |
| B. Lỗi backend gắn trường | C | C | P | P | P | P | P | HĐ/PR có map `fieldIssue`; còn lại chủ yếu `ActionResultDialog`/tab; NV chi tiết |
| C. Stepper / Approval Card | NA | C | C | C | C | C | C | `DocumentWorkflowNodes` |
| C. Helper "Bắt buộc khi gửi duyệt" | NA | C | C | P³ | C | N | N | PXK/ĐNXK không truyền `helperText` |
| D. Thứ tự footer (FOOTER-001) | C | NV | C | C | P | C | C | PNK chèn Thu hồi/Từ chối/Xem xét/Duyệt cùng footer; thứ tự nhóm workflow chưa có chuẩn → COM3 |
| D. Nút chính duy nhất | C | NV | C | C | P | P | C | PNK/ĐNXK đổi Lưu thành `contained` động; F-05 |
| D. Row Action Menu | P | N | C | C | C | C | C | PR không có cột; HĐ chỉ khi `canIssue` (FRONTEND đã ghi backlog) → COM3 |
| E. Hồ sơ / Ghi chú / Lịch sử | C | C | C | C | C | C | C | Common dossier/notes/records |
| E. Price visibility | C | C | C | C | NV | NA | C | COMMON-PRICE-001; PNK chưa đối chiếu |
| F. Bảng / fill / ScrollTable | C | C | C | C | C | C | C | §11 |
| F. List URL state | P | P | C | C | C | C | C | HĐ/PR không dùng `useListParams`, PR luôn `replace` → COM2 |
| G. Breadcrumb/back/result dialog | C | C | C | C | C | C | C | `PageBreadcrumbs`, `ActionResultDialog` |
| H. Dùng Common thay vì tự viết | C | C | C | C | C | P | P | Outbound dùng `ValidationMessage` cho lỗi không thuộc grid |

¹ HĐ không có bước duyệt; trường Sales bắt buộc dùng `error` đúng mẫu (`ScEditor.tsx` `sc-sales`).
² ĐNXK không cho bấm Gửi duyệt khi thiếu người duyệt, nên không có luồng báo lỗi (chính là điểm không tuân thủ).
³ ĐNNK dùng `grr.approverHint` thay câu chuẩn; NV nội dung.

## 4. Findings Register

Phân loại nguồn gốc: (1) Common có, feature không tuân thủ · (2) Common chưa đủ · (3) thiếu Common, trùng lặp · (4) đặc thù hợp lệ · (5) documentation gap · (6) process gap.

### F-01 — COMMON-VAL-01: validation người phê duyệt ở outbound không theo Common — **P1**, loại (1)+(3)

- **Chuẩn:** FE-VALIDATION-001 ("label, viền và thông báo lỗi dùng cùng một trạng thái; … mở tab chứa lỗi, focus trường"; trường chỉ bắt buộc khi gửi có helper "Bắt buộc khi gửi duyệt." chuyển sang lỗi), FRONTEND "Hiển thị validation cạnh trường và đánh dấu tab lỗi".
- **Consumer:** PXK (xác nhận BA trên GI-2026-000004), ĐNXK.
- **Actual — PXK** (`features/outbound/GiCreatePage.tsx`):
  - `requestAction`: thiếu người duyệt → `setTab('approval'); setValidation(t('gir.pickApproverToSubmit')); focusControl('gi-draft-approver')` (dòng ~277). Banner render bằng `ValidationMessage` ở tab approval (dòng ~351).
  - `PersonPickerField fieldId="gi-draft-approver"` (dòng ~293) **không truyền `error`, `helperText`**.
  - Tab `approval` trong `DetailTabs` **không có `invalid`**; chỉ `general`/`details` có `invalid` (dòng ~324, ~333).
  - `onChange` của tab gọi `setValidation('')`: lỗi mất khi đổi tab, không mất khi chọn người duyệt.
- **Actual — ĐNXK** (`features/outbound/GirEditor.tsx`): Gửi duyệt `disabled={!valid || !canSubmit …}` (dòng ~191); không có tab lỗi, không lỗi trường, không helper. Người dùng không biết vì sao nút khóa.
- **Mẫu đúng (tham chiếu):** PO `CreatePoPage.tsx` (`error={attempt === 'submit' && !approver.id …}`, `invalidTab … 'approvers'`), ĐNNK `GrrPages.tsx`, PNK `GrPages.tsx` (reviewer + approver, tab `invalid`), PR `PrPageEditor.tsx`.
- **Root cause:** `PersonPickerField` **đã đủ** (không phải lỗi Common component). Lỗi nằm ở (a) outbound tự dựng shell, không đi qua cơ chế `invalidTab` của `DocDetailView`; (b) không có Common điều phối validation nên mỗi feature tự chọn kênh hiển thị, và outbound chọn banner `ValidationMessage` (vốn dành cho hàng lỗi của grid, COMMON-EDITABLE-GRID-002); (c) không có test khẳng định trạng thái lỗi trường/tab (`outbound.test.tsx` không kiểm `aria-invalid`).
- **Lưu Nháp:** ĐNXK và PXK hiện cho Lưu khi chưa chọn người duyệt — giữ nguyên (COMMON-DOC-SAVE-001).
- **Đề xuất:** PXK: truyền `error` + `helperText={t('common.requiredToSubmit')}` cho picker theo cờ "đã bấm Gửi duyệt", thêm `invalid` cho tab `approval`, bỏ banner cho lỗi này (banner chỉ giữ cho lỗi phân bổ dạng grid). ĐNXK: bỏ disable theo validation, chuyển sang luồng `validate(submit)` như PO/ĐNNK. Thêm test hành vi cho cả hai. Chi phí thấp, rủi ro hồi quy thấp (cục bộ outbound).
- **Checkpoint:** COM1.2 (trước PROD).

### F-02 — ĐNXK disable Lưu/Gửi duyệt theo validation ẩn — **P1**, loại (1)

- **Chuẩn:** FE-VALIDATION-001 ("Nút Lưu không bị disable vì validation ẩn"); OUT-UI-001 nêu chính sách action availability chỉ chốt cho PXK, "chứng từ khác xem xét riêng".
- **Actual:** `GirEditor.tsx` footer: Lưu `disabled={!valid || … || Boolean(approver && !canSubmit) || Boolean(detail && !dirty)}`; Gửi duyệt `disabled={!valid || !canSubmit …}`. `valid` gồm cả có dòng, hồ sơ hợp lệ, số lượng hợp lệ.
- **Root cause:** ĐNXK được xây trước khi BA chốt policy INV5.4 cho PXK và chưa được rà lại.
- **Đề xuất:** gộp vào sửa F-01 (cùng file, cùng luồng `validate`). Quy tắc "Lưu enable theo dirty" (DOC-SAVE-001) giữ nguyên. **Checkpoint:** COM1.2; phần policy chung thuộc COM3 (BA-Q2).

### F-03 — Không có Common điều phối validation; 7 bản `validate()` trùng lặp — **P2**, loại (3)

- **Evidence:** `ScEditor.tsx` `validate`/`focus`, `PrPageEditor.tsx` `validate` (chuỗi ternary chọn id focus), `CreatePoPage.tsx` `validate`/`focus`, `GrrPages.tsx` `validate`/`focus`, `GrPages.tsx` `openAction` (`setTimeout(…focus, 50)`), `GiCreatePage.tsx` `requestAction`/`focusControl`, `GirEditor.tsx` (không có). Bốn cách focus khác nhau: `requestAnimationFrame`, `queueMicrotask` (admin), `setTimeout(50/60)`, `scrollIntoView + preventScroll`.
- **Ảnh hưởng:** mỗi chứng từ mới viết lại; lệch hành vi (cuộn hay không, timing focus khi tab chưa mount).
- **Đề xuất (tối thiểu):** một hook nhỏ trong `shared` dạng `useActionValidation()` chỉ gồm: cờ `attempt` (`save`/`submit`), `reveal(tab, fieldId)` (đổi tab + scroll + focus sau mount, một cách duy nhất). Feature vẫn tự khai báo điều kiện nghiệp vụ và tự truyền `error`/`invalid`. **Không** xây schema engine/registry. Áp dụng dần khi chạm editor; không refactor 7 editor trước PROD trừ outbound (F-01).
- **Checkpoint:** COM1.2 (hook + outbound) — phụ thuộc BA-Q1; các editor còn lại: deferred.

### F-04 — Footer chứng từ không có component; thứ tự nhóm workflow chưa chuẩn — **P2**, loại (3)+(5)

- **Evidence:** footer tự ghép ở `ScEditor.tsx`, `DocDetailView.tsx` (editor + view), `GrPages.tsx` (create + view), `GirEditor.tsx`, `GirDetailView.tsx`, `GiCreatePage.tsx`, `GiDetailView.tsx`. COMMON-DOC-FOOTER-001 chỉ chuẩn hóa nhóm soạn thảo (Hủy bỏ → Hủy chứng từ → Lưu → Gửi duyệt); vị trí Thu hồi/Từ chối/Xem xét/Duyệt/Xác nhận hoàn thành chưa có quy định (PNK đặt Thu hồi giữa Hủy chứng từ và Lưu).
- **Đề xuất:** thuộc **COM3 — Common Action Availability**. COM1 chỉ ghi nhận; không thiết kế ở đây.

### F-05 — Nút chính thay đổi động (Lưu `contained` khi không thể Gửi) — **P3**, loại (4)/(5)

- **Evidence:** `GrPages.tsx` `variant={d.canSubmit ? 'outlined' : 'contained'}`, `GirEditor.tsx` `variant={canSubmit ? 'outlined' : 'contained'}`.
- **Đánh giá:** hợp với "một nút chính mỗi vùng", nhưng chưa có trong FOOTER-001 và các chứng từ khác không làm. Ghi nhận cho COM3, không coi là lỗi.

### F-06 — Ba document shell song song — **P2**, loại (4) + maintainability

- **Evidence:** `DocDetailView` (PR/PO/ĐNNK, `cfg` + `editor` render-prop), `GrPages.tsx` (PNK, 620 dòng), outbound (`GirEditor`/`GirDetailView`/`GiCreatePage`/`GiDetailView`), `ScEditor` (HĐ).
- **Đánh giá:** khác biệt nghiệp vụ là có thật (PNK có Xem xét + khai báo chi tiết; PXK master-detail phân bổ). Hợp nhất trước PROD là rủi ro hồi quy cao, lợi ích thấp. Khoảng lệch thực tế (F-01, F-02, F-07) xử lý được bằng hook/test nhỏ.
- **Đề xuất:** **Không thay đổi** trước PROD. Ghi quy tắc trong FRONTEND §5: chứng từ mới dùng shell của nhóm gần nhất và phải có test hợp đồng validation (F-08).

### F-07 — PXK Create/Edit không có cảnh báo `beforeunload` — **P2**, loại (1) — *cần xác minh*

- **Evidence:** grep `beforeunload` có ở mọi editor chứng từ khác, không có trong `GiCreatePage.tsx`; điều hướng trong app dùng `leaveEditor` (dirty guard nội bộ).
- **Giả thuyết:** đóng tab/reload trình duyệt khi đang sửa PXK mất dữ liệu không cảnh báo. **NV** trên trình duyệt.
- **Đề xuất:** xác minh trong COM1.2; nếu đúng, thêm theo mẫu `GirEditor`. Chi phí rất thấp.

### F-08 — Không có test hợp đồng cho validation chứng từ — **P2**, loại (6)

- **Evidence:** test có `aria-invalid`/`approverRequired`: `procurement.test.tsx`, `gr.test.tsx`, `sales-contracts.test.tsx`; **không có** trong `outbound.test.tsx`. BA phát hiện COMMON-VAL-01 ở UAT thay vì ở CI.
- **Root cause quy trình:** COMMON-UI-CHECKLIST-001 là checklist đọc; Definition of Done của checkpoint chứng từ không yêu cầu test "bấm Gửi duyệt thiếu trường bắt buộc → trường lỗi + tab lỗi + focus".
- **Đề xuất:** thêm một helper test nhỏ trong `src/test/helpers` (khẳng định `aria-invalid` trên trường, tab có `aria-invalid`, `document.activeElement`) và bổ sung mục này vào COMMON-UI-CHECKLIST-001 / skill `feature-pr`. **Checkpoint:** COM1.2.

### F-09 — `ValidationMessage` bị dùng ngoài phạm vi grid — **P3**, loại (5)

- **Evidence:** PXK dùng cho lỗi người duyệt, hồ sơ, kho không hợp lệ (`GiCreatePage.tsx`). FRONTEND chỉ mô tả component này ở COMMON-EDITABLE-GRID-002.
- **Đề xuất:** ghi rõ trong FRONTEND: banner/hàng thông báo chỉ cho lỗi cấp grid hoặc cấp chứng từ không gắn được trường; không thay lỗi trường. Sửa cùng F-01.

### F-10 — List HĐ/PR chưa theo chuẩn list mới — **P2**, chuyển **COM2/COM3**

- **Evidence:** `PrList.tsx` tự quản `useSearchParams`, luôn `replace: true`, nút Làm mới riêng (`prPhase.refresh`), không có cột `rowActionColumn`. `SalesContractsPage.tsx` tự quản URL; menu dòng chỉ khi `canIssue`. FRONTEND §11 và COMMON-ROW-ACTION-001 đã ghi là backlog.
- **Đề xuất:** URL state + toolbar → COM2; menu dòng/availability → COM3. Không xử lý trong COM1.

### F-11 — Thông điệp "người duyệt bắt buộc" không thống nhất khóa i18n — **P3**, loại (3)

- **Evidence:** `po.approverRequired` (PO, ĐNNK, PNK), `pr.approverRequired` (PR), `gir.pickApproverToSubmit` (PXK, dạng câu hướng dẫn cho banner).
- **Đề xuất:** khi sửa F-01 dùng `po.approverRequired` hoặc một khóa chung; không cần chiến dịch đổi tên.

### Ghi nhận không phải defect (loại 4)

- HĐ không có Approval Card và dùng "Kích hoạt" thay "Gửi duyệt": nghiệp vụ HĐ không có workflow duyệt.
- PNK có Người xem xét + Người duyệt; PR có Người duyệt + Người tiếp nhận: khác biệt workflow hợp lệ, cùng cơ chế picker.
- PXK master-detail phân bổ lô/SN là đặc thù, không cần Common hóa (OUT-UI-001).

## 5. Proposed Remediation Roadmap

| Nhóm root cause | Findings | Khi nào | Phạm vi | Rủi ro hồi quy | Chi phí |
|---|---|---|---|---|---|
| Outbound chưa theo mẫu validation Common | F-01, F-02, F-07, F-09, F-11 | **Trước PROD (COM1.2)** | `GiCreatePage`, `GirEditor`, i18n, `outbound.test.tsx` | Thấp, cục bộ outbound | Thấp |
| Thiếu điều phối validation chung | F-03 | **COM1.2** cho hook + outbound (nếu BA-Q1 = A); editor khác: deferred, áp khi chạm | `shared` + outbound | Thấp (chỉ consumer mới) | Thấp–Trung bình |
| Process: test hợp đồng validation | F-08 | **COM1.2** | `src/test/helpers`, checklist FRONTEND/skill | Không | Thấp |
| Footer & action availability | F-04, F-05 | **COM3** | footer 7 chứng từ, list menu | Trung bình | Trung bình |
| List HĐ/PR | F-10 | **COM2** (toolbar/URL), **COM3** (menu dòng) | `PrList`, `SalesContractsPage` | Trung bình | Trung bình |
| Shell song song | F-06 | **Không thay đổi** trước PROD; deferred | — | — | — |

Phụ thuộc: F-08 nên làm cùng F-01 để chứng minh sửa. COM3 nên đi sau COM1.2 để footer dùng chung luồng `validate`.

## 6. BA Decisions Required

**BA-Q1 — Có đưa một hook điều phối validation tối thiểu vào Common trong COM1.2 không?**
- *Context:* F-03. Lỗi COMMON-VAL-01 sửa được thuần ở outbound mà không cần Common mới.
- *A (khuyến nghị):* hook nhỏ (`attempt` + `reveal(tab, fieldId)`), áp dụng cho outbound ngay, editor khác áp dần khi chạm. Trade-off: thêm một abstraction, đổi lại chứng từ mới không viết lại focus/tab.
- *B:* chỉ sửa outbound theo mẫu PO, không thêm Common. Trade-off: rẻ nhất, nhưng root cause (mỗi feature tự diễn giải) còn nguyên.

**BA-Q2 — Policy action availability của PXK (INV5.4: không disable theo validation, kiểm khi bấm) có áp cho ĐNXK ngay trong COM1.2 không?**
- *Context:* OUT-UI-001 nói "chính sách trên các chứng từ khác được xem xét riêng"; FE-VALIDATION-001 đã quy định không disable vì validation ẩn. ĐNXK đang disable (F-02).
- *A (khuyến nghị):* áp cho ĐNXK trong COM1.2 vì cần để hiển thị lỗi trường của F-01; policy tổng quát cho mọi chứng từ để COM3.
- *B:* giữ ĐNXK như hiện tại đến COM3; khi đó F-01 trên ĐNXK chỉ thêm helper "Bắt buộc khi gửi duyệt", không có trạng thái lỗi.

## 7. Giới hạn và phần chưa xác minh

- Không chạy trình duyệt: F-07 và các ô **NV** (footer PR, price PNK, lỗi backend gắn trường từng chứng từ) cần xác minh ở COM1.2.
- Static audit dựa trên đọc code tại `a7b8ff3`; số dòng là xấp xỉ.
- Không chạy test suite (đúng phạm vi docs-only).

## 8. Quyết định BA COM1.2 và trạng thái sau COM1.3

COM1.3 BA nghiệm thu: Architecture PASS, UI/UX PASS, UAT 4/4 PASS.

- **BA-Q1: APPROVED A**, thêm Common Validation Hook tối thiểu (`useActionValidation`), áp dụng ngay cho ĐNXK/PXK.
- **BA-Q2: APPROVED A**, ĐNXK không disable Lưu/Gửi duyệt chỉ vì dữ liệu chưa hợp lệ.

| Finding | Trạng thái |
|---|---|
| F-01, F-02, F-03 (outbound), F-08, F-09, F-11 | Đã xử lý ở [COM1.3](com1-3-common-validation-implementation.md) |
| F-07 | **NOT A DEFECT**: PXK đã dùng `useBeforeUnload` (react-router); grep `beforeunload` ở COM1.1 không bắt được hook này |
| F-12 (mới, P2, loại 1/5) | Footer editor PR không có Hủy bỏ (`DocDetailView.tsx` chỉ render khi `isPo \|\| isGrr`) → **COM3** |
| NOT VERIFIED | Price PNK: COMPLIANT (`price-authorization.int.spec.ts`). Lỗi backend gắn trường: HĐ/PR/PNK/PXK COMPLIANT; PO/ĐNNK/ĐNXK: deferred finding độc lập (P3), không phụ thuộc việc dùng hook. Footer PR: F-12 |
| F-04, F-05 | COM3 |
| F-10 | COM2/COM3 |
| F-06 | Không thay đổi (giữ document shells) |
