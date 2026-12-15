# COM3.2 — Common Action Availability: BA Decisions & COM3.3 Implementation Plan

> Trạng thái: **BA APPROVED (15/12/2026)**, gồm BA-C3-09…11 và xác nhận BA-C3-05 (§8). Triển khai: COM3.3. COM3.1 [audit](com3-1-common-action-availability-audit.md) BA ACCEPTED. Baseline `f5cf45c`. Không sửa code, test, migration, config.

## 1. BA Decisions (15/12/2026) và nơi ghi canonical

| ID | Quyết định | Canonical |
|---|---|---|
| BA-C3-01 | Create/Edit luôn có **Hủy bỏ**; View luôn có **Quay lại**; giữ Back/breadcrumb; dùng lại điều hướng và dirty guard hiện có (kể cả hồ sơ ở View); tách điều hướng khỏi Hủy chứng từ | FRONTEND COMMON-DOC-FOOTER-001; 05 C3-AC01/02 |
| BA-C3-02 | Bốn nhóm: Điều hướng → Hủy chứng từ → Thu hồi → Sửa → Lưu → Gửi/Chốt → Từ chối → Xem xét → Duyệt/Tiếp nhận → Xác nhận; Lưu–Gửi liền nhau; footer chỉ trình bày | FRONTEND COMMON-DOC-FOOTER-001; 05 C3-AC03 |
| BA-C3-03 | Semantic màu/variant theo bảng; tối đa một contained theo ngữ cảnh nghiệp vụ; Thu hồi warning + xác nhận; Hủy chứng từ error + lý do; nhất quán List/Detail/dialog; dùng `ActionButton` + theme | FRONTEND COMMON-ACTION-STYLE-001, COMMON-ROW-ACTION-001; 05 C3-AC04; Skill §4 |
| BA-C3-04 | List: chỉ action hợp lệ. Detail: ẩn khi thiếu quyền/không áp dụng; disabled + lý do (backend) khi bị chặn nghiệp vụ; backend là nguồn, dùng chung logic List/Detail | FRONTEND COMMON-ACTION-AVAIL-001, §7, FE-VALIDATION-001; 05 C3-AC05…07 |
| BA-C3-05 | PXK mở thẳng Edit khi đủ điều kiện, trừ khi có ràng buộc (xem §2.1) | 05 C3-AC11 |
| BA-C3-06 | Menu HĐ: Xem chi tiết · Tạo ĐNXK · Hủy chứng từ; không Chốt; HĐ/PR theo ROW-ACTION-001 (Mã → Trạng thái, bỏ sticky Trạng thái, cột Thao tác luôn hiện) | FRONTEND COMMON-ROW-ACTION-001, §ĐNXK; 02 B.5; 05 C3-AC09 |
| BA-C3-07 | Hủy PR bắt buộc lý do ở mọi trạng thái được phép hủy; điều kiện hủy không đổi | 03 §6; ADR-0015; FRONTEND FOOTER-001; 05 C3-AC08 |
| BA-C3-08 | List PR/PXK: Xem chi tiết · Thu hồi · Hủy chứng từ theo availability, dùng lại `useListLeaveAction` | FRONTEND COMMON-ROW-ACTION-001; 05 C3-AC10 |

Kiểm mâu thuẫn sau cập nhật: FOOTER-001 cũ (thứ tự 4 nút) được thay; §7 "do feature quyết định" đổi sang cờ backend; FE-VALIDATION-001 trỏ COMMON-ACTION-AVAIL-001; ROW-ACTION-001 "Backlog sau INV2.7" thay bằng COM3.2; 03 §6 và ADR-0015 không còn "lý do chỉ khi Hoàn tất". Bảng §11 "Thao tác theo dòng" (ẩn, không hiện mờ) vẫn đúng cho List. `list-action-menu-discovery.md` là tài liệu lịch sử, không sửa.

## 2. Kết quả xác minh

### 2.1 BA-C3-05 — PXK View → Edit

- **Không có business rule** trong 02/03/04/FRONTEND yêu cầu PXK Nháp mở View trước.
- **Có tiền lệ nghiệm thu, không phải ràng buộc:** [INV5.4](inv5.4-gi-common-document.md) GI-UAT02 ghi "View Nháp đi vào editor để kiểm khi Gửi duyệt và áp dụng dirty guard của hồ sơ"; BA re-UAT INV5.4 thử "Lưu/Gửi từ Create/Edit/View". Đây là mô tả hành vi đã cài, BA nghiệm thu, và chính runbook ghi "đồng bộ action availability liên chứng từ được theo dõi riêng sau INV5.4".
- **Kỹ thuật:** editor PXK (`GiCreatePage`) đã dùng cho Edit; `GiDetailView.openEditor('edit' | 'submit')` chỉ chuyển mode. Không thấy ràng buộc dữ liệu. Rủi ro duy nhất: editor nạp workspace phân bổ (lô/SN) ngay khi mở Nháp; cần đo trên fixture 3.000 SN của INV5.4 khi COM3.3.
- **Kết luận:** chuẩn hóa theo pattern chung (mở thẳng Edit khi `canEdit`). BA chỉ cần xác nhận đã biết tiền lệ GI-UAT02 sẽ bị thay.

### 2.2 BA-C3-06 — Tạo ĐNXK từ List HĐ

- **Canonical có rule:** 02 §B.5 bước 1 và FRONTEND §ĐNXK: "HĐ List → Row Action Menu → popup chọn dòng PR đủ điều kiện → Create ĐNXK". 04: `GIR.CREATE` "Tạo ĐNXK từ dòng PR đọc được của HĐ đọc được".
- **Mâu thuẫn đã xử lý:** nhãn canonical "Xuất hàng cho HĐ" khác BA-C3-06 và quy ước ROW-ACTION-001 ("Tạo …"). Đã đổi 02/FRONTEND sang **Tạo ĐNXK** (ghi nhãn cũ).
- **Chưa có rule (cần BA chốt, BA-C3-09 bên dưới):** cờ `canCreateGir` của dòng HĐ có bao gồm "còn dòng PR đủ điều kiện" hay không. Hiện UI chỉ xét HĐ `ACTIVE` ở client + quyền toàn cục (`SalesContractsPage.tsx:45,96`).

## 3. COM3.3 — mapping findings

| Finding | Xử lý COM3.3 | Owner |
|---|---|---|
| C3-01 Footer View không có điều hướng | Quay lại ở View, Hủy bỏ ở Create/Edit cho 7 chứng từ, dùng `onBack` hiện có | Common footer + feature |
| C3-02 PR/HĐ thiếu Hủy bỏ | Bỏ điều kiện `isPo \|\| isGrr` (`DocDetailView.tsx:199`); HĐ thêm Hủy bỏ dùng `back` | Feature |
| C3-03 Thứ tự nhóm | `DocumentFooter` theo slot nhóm | Common |
| C3-04 Nút chính động | Bỏ Lưu contained động (`GrPages.tsx:518`); feature khai báo nút chính | Common style + feature |
| C3-05 Ẩn vs disabled | Theo COMMON-ACTION-AVAIL-001; lý do từ backend | Backend + feature |
| C3-06 Availability tính ở client | Dùng cờ backend; bổ sung cờ thiếu (§4) | Backend + feature |
| C3-07 Nhánh `!flow` chết | Xóa trong `DocDetailView` khi chuyển footer | Feature |
| C3-08 PXK View → Edit | Mở thẳng Edit khi `canEdit` (BA-C3-05) | Feature |
| C3-09 List HĐ/PR | Cột, thứ tự, menu theo BA-C3-06/08 | Feature (dùng Common sẵn có) |
| C3-10 Hủy PR không lý do (B22) | DTO + rule + dialog | Backend + feature |
| C3-11 List PXK | Thu hồi/Hủy qua `useListLeaveAction` | Backend + feature |

## 4. Thiết kế

### 4.1 Common (owner: `shared/components`)

1. **`ActionButton`** (đã có, 47 file dùng): thêm `back` (icon ArrowBack) và `recall` (icon Undo, `color="warning"`, outlined); `cancel`/`back` chuyển sang neutral outlined (`color="inherit"`, viền theo token hiện có `divider`/`text.secondary`, không màu mới); `save`/`edit` mặc định outlined; `submit`/`confirm` giữ contained. Thêm prop `primary?: boolean` để feature chỉ định nút chính cho nhóm workflow (`confirm` mặc định outlined khi `primary` là false). Không đổi `refresh` (Làm mới toolbar, ConflictAlert vẫn primary).
2. **`DocumentFooter`** (mới, nhỏ, đặt cạnh `DetailPageLayout`): props `navigation`, `leave`, `compose`, `workflow` (ReactNode), render một `Stack` căn phải theo thứ tự cố định, `spacing={1}`, `flexWrap`. Không biết quyền/trạng thái. Lý do không dùng `Stack` thủ công: 7 consumer đang tự ghép và lệch thứ tự (C3-03); component giữ thứ tự tại một chỗ.
3. **`RowActionMenu`**: thêm `tone: 'warning'` cho Thu hồi (đã có `destructive` cho Hủy); `useListLeaveAction` set tone.
4. **`DocActionDialog`**: nút xác nhận mang màu action (recall → warning, cancel/reject → error); PR không còn đường `approved=false` cho cancel (BA-C3-07) — bỏ phụ thuộc `approved` cho cancel.

**Direct consumers bị ảnh hưởng:** `ActionButton` `cancel` → mọi dialog/form dùng Hủy bỏ, gồm Admin/Danh mục (đổi màu viền sang neutral, không đổi hành vi) — xem BA-C3-10. `DocumentFooter` → `ScEditor`, `DocDetailView` (+ `PrPageEditor`, `CreatePoPage`, `GrrPages` qua `editor.footer`), `GrPages`, `GirEditor`, `GirDetailView`, `GiCreatePage`, `GiDetailView`. `RowActionMenu`/`useListLeaveAction` → PO, ĐNNK, PNK, ĐNXK (+ PR, PXK mới). `DocActionDialog` → PR, PO, ĐNNK, PNK, ĐNXK, PXK.

### 4.2 API availability (owner: module backend)

| Module | Thay đổi | Dùng chung List/Detail |
|---|---|---|
| PR | `PrCancelDto.reason` bắt buộc; `pr-workflow.ts:86` bắt lý do cho mọi `cancel`. Detail thêm `canRecall`. List thêm `canRecall`, `canCancel`, `step` (đã có `approvalRound`) | Tách hàm `prWorkflow.availability(status, isCreator, scopedCreate, hasLiveChildPo)` từ `procurement.service.ts:1110-1112`; List truyền `hasLiveChildPo` bằng `EXISTS` trong query (không N+1) |
| PO, ĐNNK | Không đổi API (đã có `canRecall/canCancel`) | Đã dùng chung (`po-workflow.ts:244-249`, `grr-workflow.ts:221-224`) |
| PNK | Không đổi | — |
| ĐNXK | Detail thêm `canCancel`, `canRecall`, `recallBlockedReason`, `completeBlockedReason` | Tách biểu thức `gir.service.ts:349-351` thành hàm dùng cho List và Detail; lý do chặn chỉ cho Thu hồi (đã xuất/có PXK) và Xác nhận hoàn thành (còn PXK chưa xử lý) — hai trường hợp UI đang disabled |
| PXK | List thêm `canCancel`, `canRecall`, `step`, `approvalRound` | Tách `gi.service.ts:610-613` thành hàm; List tính `canOwn` bằng scope expression như GIR List |
| HĐ | List thêm `canCancel`, `canCreateGir` | `cancelBlock()` (`sales-contracts.service.ts:708`) chuyển sang biểu thức SQL dùng cho cả List và Detail; Detail giữ `cancelBlockedReason` |

Không migration: lý do hủy đã lưu ở activity (dùng chung Thu hồi/Từ chối). Không thêm permission.

### 4.3 Feature (owner: từng feature)

- 7 footer chuyển sang `DocumentFooter`; xóa tính availability ở client (`canManage ∧ waiting` của PR/PO/ĐNNK, `showRecall/recallBlocked/completionBlocked` ĐNXK); nút chính: Gửi duyệt/Chốt khi có; ở View là Duyệt/Tiếp nhận/Xem xét/Xác nhận của người xử lý; người lập chỉ có Thu hồi/Hủy → không contained.
- List HĐ, PR, PXK theo BA-C3-06/08.
- PXK mở thẳng Edit khi `canEdit`.

## 5. Thứ tự implementation (một PR, commit theo bước)

1. **Backend:** B22 (DTO + rule + test), hàm availability PR/ĐNXK/PXK/HĐ + cờ List/Detail + test parity.
2. **Common:** `ActionButton`, `DocumentFooter`, `RowActionMenu` tone, `DocActionDialog` màu/lý do + unit test.
3. **Footer feature:** PNK (đã dùng cờ server, mẫu) → `DocDetailView` (PR/PO/ĐNNK, xóa `!flow`) → ĐNXK → PXK (kèm mở thẳng Edit) → HĐ.
4. **List:** PR, PXK (leave action), HĐ (cột + menu).
5. **Verification + review độc lập + BA UAT.**

Không đề xuất tách B22 hay List PR/PXK: B22 nhỏ (DTO + một điều kiện) và List PR phụ thuộc cùng hàm availability PR; tách chỉ tăng chi phí đồng bộ. Tách chỉ khi diff Common (bước 2) cần merge sớm để giảm xung đột.

## 6. Acceptance criteria

05 §"Common Action Availability — COM3" C3-AC01…C3-AC11, cộng: không đổi điều kiện nghiệp vụ hiện hành (A06, DOC-LIST-ACT-01, GRR-WF-04, GR-WF-01, OUT-*); không hồi quy validation COM1 và toolbar COM2.

## 7. Verification plan (VERIFY-001, theo rủi ro)

| Rủi ro | Kiểm | Mức |
|---|---|---|
| Cờ List ≠ Detail | API integration: PR, ĐNXK, PXK, HĐ — cùng fixture, so cờ List/Detail qua các trạng thái và người (lập, ngoài scope, người duyệt) | PostgreSQL Test |
| B22 | API: hủy PR Nháp/Bị từ chối/Hoàn tất thiếu và có lý do; A06 vẫn chặn | PostgreSQL Test |
| N+1 ở List | Đếm query List PR/PXK/HĐ (pattern test hiện có cho cờ List) | Integration |
| Thứ tự/variant footer | Web unit test `DocumentFooter` + một test mỗi chứng từ cho tổ hợp nút điển hình (tối đa một contained) | Vitest |
| Dirty guard Quay lại/Hủy bỏ | Web test: View sửa hồ sơ → Quay lại → dialog; Edit dirty → Hủy bỏ | Vitest |
| Hồi quy `ActionButton` toàn cục | Full web suite + screenshot vài dialog Admin/Danh mục (chỉ màu Hủy bỏ) | Vitest + Chromium |
| Thị giác | Chromium **1366×768**: 7 chứng từ × Create/Edit/View (Chờ duyệt người lập và người duyệt, Đã duyệt, Đã hủy), HĐ bị chặn hủy, ĐNXK thu hồi bị chặn; List HĐ/PR/PXK menu + cuộn ngang | Screenshot `docs/screenshots/com3-3/` |
| Tổng | `typecheck`, build API/Web, lint, `git diff --check`, Graphify update | CI |

**Review độc lập bắt buộc** (Skill §6: sửa Common ảnh hưởng màn đã nghiệm thu): Visual + UX Review trên screenshot, Implementation Review trên diff Common + backend availability.

## 8. BA decisions bổ sung (COM3.2 BA APPROVED, 15/12/2026)

| ID | Quyết định | Canonical |
|---|---|---|
| BA-C3-09 | `canCreateGir` = HĐ `ACTIVE` ∧ quyền + data scope ∧ còn ít nhất một dòng PR đủ điều kiện tạo ĐNXK theo eligibility hiện hành; dùng lại logic eligibility, không N+1; không fallback về chỉ ACTIVE + quyền; backend kiểm lại khi mở picker và khi tạo | FRONTEND COMMON-ROW-ACTION-001; 05 C3-AC09, C3-AC12 |
| BA-C3-10 | Hủy bỏ neutral outlined ở **mọi** consumer `ActionButton` (gồm Admin/Danh mục); ngoài COM3 chỉ đổi màu, không đổi behavior, layout, nút chính. Lưu outlined/tối đa một contained chỉ áp Document Footer | FRONTEND COMMON-ACTION-STYLE-001; 05 C3-AC13 |
| BA-C3-11 | Menu dòng giữ Thu hồi → Hủy chứng từ (rủi ro tăng dần, Hủy cuối); footer giữ Hủy chứng từ → Thu hồi (BA-C3-02). Khác biệt có chủ đích | FRONTEND COMMON-ROW-ACTION-001 |
| BA-C3-05 (xác nhận) | `canEdit` → mở thẳng Edit; ngược lại View. GI-UAT02 (INV5.4) được thay thế, giữ lịch sử nghiệm thu. Giữ dirty guard, allocation workspace, validation, quyền, workflow. Đo hiệu năng với fixture 3.000 SN | INV5.4 runbook (ghi chú superseded); 05 C3-AC11 |

**Điều chỉnh plan theo COM3.3:** `ActionButton` giữ nguyên default variant của `save`/`edit`/`confirm` (tránh ảnh hưởng ngoài COM3); Document Footer tự truyền `variant` cho Lưu/Sửa/nút workflow. Chỉ `cancel` đổi toàn cục. Contract Detail phân biệt ẩn và disabled bằng cờ + mã lý do do backend trả (không suy từ boolean false).
