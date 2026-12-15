# COM3.1 — Common Action Availability: Discovery & Compliance Audit

> Trạng thái: **BA ACCEPTED (15/12/2026).** Quyết định BA-C3-01…08 và kế hoạch COM3.3: [COM3.2](com3-2-ba-decisions-implementation-plan.md). Không sửa application code, test, migration hay business rule.
> Baseline: `main` = `origin/main` = `f5cf45c` (COM2 #72 đã merge). Working tree chỉ có file chưa track `prod3-execution.md` và một screenshot COM2.3 (không chạm).

## 1. Phạm vi và phương pháp

- Bảy chứng từ: HĐ, PR, PO, ĐNNK, PNK, ĐNXK, PXK. Ba chủ đề: Common Document Footer, Common Action Availability, Common Row Action Menu.
- Căn cứ: [FRONTEND.md](../architecture/FRONTEND.md) COMMON-DOC-FOOTER-001, COMMON-DOC-SAVE-001, COMMON-ROW-ACTION-001, COMMON-LIST-SOURCE-001, FE-VALIDATION-001 (ranh giới availability); [03 Business Rules](../03-BUSINESS-RULES.md) §6 (dòng "Nháp/Bị từ chối có thể Hủy", "PR Hoàn tất chỉ được Hủy… bắt buộc có lý do"), DOC-LIST-ACT-01; [list-action-menu-discovery](list-action-menu-discovery.md); finding deferred F-04, F-05, F-12 ([COM1.1](com1-1-common-architecture-compliance-audit.md), [COM1.3](com1-3-common-validation-implementation.md)), UAT-F02 ([COM2.3](com2-3-common-list-filter-toolbar-implementation.md)), B21/B22 ([inv0](inv0-inventory-discovery.md) §9).
- Evidence: **đọc mã nguồn tĩnh** (web + API). Theo VERIFY-001 chỉ thu thập evidence cần cho discovery: không chạy trình duyệt, không đổi DB. Graphify (`graphify-out/` có sẵn) không dùng để kết luận; mọi tham chiếu dưới đây kiểm bằng đọc file trực tiếp.
- Không audit lại validation (COM1) và filter toolbar (COM2).

## 2. Current-state matrix

### 2.1 Footer theo mode

Ký hiệu: **HB** Hủy bỏ, **HCT** Hủy chứng từ, **TH** Thu hồi, **L** Lưu, **G** Gửi duyệt/Gửi xem xét, **S** Sửa, **TC** Từ chối, **XX** Xem xét, **D** Duyệt/Tiếp nhận, **XN** Xác nhận (PO) / Xác nhận hoàn thành (ĐNXK). Thứ tự ghi trái → phải như trong code.

| Chứng từ | Create | Edit (Nháp/Bị từ chối) | View (chờ/đã duyệt/hoàn tất/hủy) | Nguồn |
|---|---|---|---|---|
| HĐ | L → Chốt (HB **không có**) | HCT → L → Chốt (HB **không có**) | HCT (disabled + tooltip khi bị chặn) | `ScEditor.tsx:370-379` |
| PR | L → G (HB **không có**) | HCT → L → G (HB **không có**, F-12) | HCT → TH → TC → D | `DocDetailView.tsx:171-202` |
| PO | HB → L → G | HB → HCT → L → G | HCT → TH → XN → TC → D | như trên |
| ĐNNK | HB → L → G | HB → HCT → L → G | HCT → TH → TC → D | như trên |
| PNK | HB → L → G | HB → HCT → TH → L → G → TC → XX → D (một footer cho mọi trạng thái) | như cột Edit, ẩn theo cờ; **HB chỉ khi `canDeclareDetails`** | `GrPages.tsx:508-525` |
| ĐNXK | HB → L → G | HB → HCT → L → G | TH (disabled + tooltip) → TC → D → XN (outlined, disabled + tooltip) | `GirEditor.tsx:205-213`, `GirDetailView.tsx:63-82` |
| PXK | HB → HCT? → L → G | Mở từ View bằng **S**: HB → HCT → L → G | HCT → **S** → TH → **G** → TC → D | `GiCreatePage.tsx:314-320`, `GiDetailView.tsx:126-135` |

Điều hướng rời màn hình: mọi chứng từ có mũi tên Back cạnh tiêu đề + breadcrumb; dirty guard (`RouteDiscardGuard` + `DiscardDialog`) có ở cả 7 editor và ở View khi hồ sơ đang sửa (`DocDetailView.tsx:75,324`, `GirDetailView.tsx:45,179`, `GiDetailView.tsx:62-73,182`, `GrPages.tsx:563`). Không có nút điều hướng nào ở footer View.

### 2.2 Nguồn của availability (Detail)

| Chứng từ | Cờ server | Frontend dùng | Ghi chú |
|---|---|---|---|
| HĐ | `canCancel`, `cancelBlockedReason`, `canCreatePr` (`sales-contracts.service.ts:713`) | HCT hiện khi `can(CREATE)` toàn cục ∧ chưa hủy; enable theo `canCancel` | Mẫu "hiện + disabled + lý do" |
| PR | `canCancel`, `canEdit`, `canDecide`, `actionPermissions` (`procurement.service.ts:1110-1118`); **không có** `canRecall` | TH = `canManage ∧ waiting` tính ở client | |
| PO | `canRecall`, `canCancel` (`po-workflow.ts:248-249`) | HCT dùng `canCancel`; **TH vẫn tính ở client** (`canManage ∧ waiting`) | Cờ server có nhưng không dùng cho TH |
| ĐNNK | `canRecall`, `canCancel` (`grr-workflow.ts:223-224`) | TH: client (`waiting`) **hoặc** `canRecall` khi đã duyệt | Hai nguồn trong một điều kiện |
| PNK | đủ cờ (`gr-workflow.ts:272`, `gr.service.ts`) | Dùng trực tiếp cờ server | Mẫu tham chiếu |
| ĐNXK | List: `canRecall`, `canCancel` (`gir.service.ts:349-351`); Detail: chỉ `isOwner`, `canEdit`, `canApprove`, `canComplete` (`gir.service.ts:475-487`) | TH Detail = `isOwner ∧ trạng thái` + `recallBlocked` tính ở client (`GirDetailView.tsx:67-70`) | **List và Detail tính TH ở hai nơi** |
| PXK | `canEdit`, `canCancel`, `canRecall`, `canApprove`, `canReassign` (`gi.service.ts:610-623`) | Dùng trực tiếp | |

### 2.3 List — cột và menu dòng

| Chứng từ | Thứ tự cột đầu | Cột Thao tác | Menu dòng hiện tại | Nguồn |
|---|---|---|---|---|
| HĐ | Mã … **Trạng thái cuối, sticky** | **Chỉ khi `canIssue`** (GIR.CREATE ∧ GIR.VIEW ∧ PR.VIEW) | Xem chi tiết · Tạo ĐNXK (`status==='ACTIVE'` tính ở client) | `SalesContractsPage.tsx:45,92-98` |
| PR | Mã … Trạng thái ở cột ~10 | **Không có** | — | `PrList.tsx:42-56` |
| PO | Mã → Trạng thái → Nhập kho | Có | Xem · Tạo ĐNNK · TH · HCT | `PoList.tsx:52-79` |
| ĐNNK | Mã → Trạng thái | Có | Xem · Tạo PNK · TH · HCT | `GrrPages.tsx:74-92` |
| PNK | Mã → Trạng thái | Có | Xem · TH · HCT | `GrPages.tsx:75-89` |
| ĐNXK | Mã → Trạng thái | Có | Xem · Tạo PXK · TH · HCT | `GoodsIssueRequestsPage.tsx:70-89` |
| PXK | Mã → Trạng thái | Có | Xem chi tiết (không TH/HCT) | `GoodsIssuesPage.tsx:56-58` |

TH/HCT trên List dùng chung `useListLeaveAction` → `DocActionDialog` với ActionContext của dòng, `ActionResultDialog`, invalidate list (`ListLeaveAction.tsx:20-61`): đạt COMMON-ROW-ACTION-001.

## 3. Compliance findings

Phân loại: **(I)** lỗi implementation so với chuẩn đã có · **(C)** thiếu Common component · **(S)** thiếu standard · **(B)** nghiệp vụ chưa quyết định.

### C3-01 — Footer View không có điều hướng; HB chỉ có ở Editor — P2, (S)  ·  UAT-F02
- **Evidence:** §2.1 cột View: không chứng từ nào có HB/Quay lại ở footer View. PR/PO/ĐNNK Nháp mở thẳng Editor nên "có HB", các trạng thái khác thì không (UAT-F02).
- **Root cause:** FOOTER-001 chỉ định nghĩa nhóm soạn thảo; chưa có quy định cho mode View và cho việc rời trang ngoài mũi tên Back.
- **Đề xuất:** Standard trước (BA-C3-01), không cần component mới nếu chọn "Back ở header là duy nhất ở View".

### C3-02 — PR thiếu HB ở Create/Edit — P2, (I)  ·  F-12
- **Evidence:** `DocDetailView.tsx:199` chỉ render HB khi `isPo || isGrr`. HĐ cũng không có HB (`ScEditor.tsx:375-378`).
- **Root cause:** HĐ/PR là chứng từ nghiệm thu trước PO6.2a; footer PR được ghép thủ công.
- **Đề xuất:** Feature: bỏ điều kiện `isPo || isGrr`; thêm HB cho HĐ (dùng `back` có dirty guard sẵn). Ảnh hưởng: HĐ, PR. Rủi ro thấp.

### C3-03 — Thứ tự nhóm workflow trong footer không thống nhất — P2, (S)+(C)  ·  F-04
- **Evidence:** TH đứng sau HCT (PR/PO/ĐNNK/PNK) hoặc đầu (ĐNXK) hoặc sau **S** (PXK); XN của ĐNXK sau D, XN của PO trước TC; PNK gộp nhóm soạn thảo và nhóm duyệt trong một hàng. Footer tự ghép ở 7 file (§2.1).
- **Root cause:** FOOTER-001 chỉ chuẩn nhóm soạn thảo; không có component footer chứng từ.
- **Đề xuất:** BA chốt thứ tự đầy đủ (BA-C3-02); Common: một component trình bày tối thiểu (`DocumentFooter` nhận các slot theo nhóm, giữ thứ tự) — **không** action registry. Ảnh hưởng 7 chứng từ.

### C3-04 — Nút chính động — P3, (S)  ·  F-05
- **Evidence:** `GrPages.tsx:518` Lưu `contained` khi không thể Gửi; ĐNXK đã chuyển về luôn `outlined` ở COM1.3. Ở View, nhiều nút `contained` cùng lúc (ví dụ PXK: G và D theo `ActionButton` mặc định).
- **Root cause:** `ActionButton` suy variant theo `action` (`ActionButton.tsx:27-28`); chưa có quy tắc "một nút chính" cho footer có nhiều nhóm.
- **Đề xuất:** BA-C3-03.

### C3-05 — Disabled + tooltip so với ẩn: hai chính sách cùng tồn tại — P2, (S)
- **Evidence:** HCT của HĐ hiện disabled + tooltip `cancelBlocked` (`ScEditor.tsx:372`); TH và XN của ĐNXK disabled + tooltip (`GirDetailView.tsx:73-79`); các chứng từ còn lại ẩn khi `!canX`. COMMON-ROW-ACTION-001 chốt "ẩn" cho List; Detail chưa có quy định (Skill §5 gợi ý disabled khi có quyền nhưng thiếu điều kiện).
- **Root cause:** thiếu standard cho Detail.
- **Đề xuất:** BA-C3-04. Nếu chọn "disabled khi có quyền, thiếu điều kiện" thì server cần trả lý do chặn (như `cancelBlockedReason` của HĐ), không để client tự suy.

### C3-06 — Availability tính ở client thay vì cờ server — P2, (I)
- **Evidence:** PR TH (không có `canRecall` ở API); PO TH bỏ qua `canRecall` có sẵn; ĐNNK trộn hai nguồn; ĐNXK Detail tự tính TH và `recallBlocked` trong khi List dùng `canRecall` server (§2.2). HĐ menu "Tạo ĐNXK" dùng `status==='ACTIVE'` ở client, không có cờ dòng như `canCreateGrr/canCreateGr/canCreateGi`.
- **Root cause:** cờ được bổ sung theo từng checkpoint (INV2.7 cho List) nhưng Detail cũ không chuyển theo.
- **Ảnh hưởng:** List và Detail có thể lệch (ví dụ ĐNXK: thay đổi quy tắc TH ở `gir.service.ts:350` không đi tới `GirDetailView`). Server vẫn chặn đúng; lỗi chỉ ở hiển thị.
- **Đề xuất:** Feature + backend: Detail của PR/ĐNXK trả `canRecall` (ĐNXK dùng lại biểu thức List); PO/ĐNNK/PR dùng cờ server. List HĐ trả `canCreateGir` từ server. Không đổi quy tắc nghiệp vụ.

### C3-07 — Nhánh legacy chết trong `DocDetailView` — P3, (I)
- **Evidence:** `flow = isPr || isPo || isGrr` (`DocDetailView.tsx:101`) luôn đúng; các nhánh `!flow` (nút **S**, G ở View, `LegacyEditor`, `setEditing`) không bao giờ chạy (`:171-180,332`).
- **Đề xuất:** xóa khi chạm footer ở COM3.3 (giảm nhiễu khi chuẩn hóa).

### C3-08 — PXK có mode View → Sửa riêng; các chứng từ khác mở thẳng Editor — P3, (S)
- **Evidence:** PXK Nháp mở View với **S** và **G** ở footer (`GiDetailView.tsx:126-132`); PR/PO/ĐNNK/ĐNXK Nháp mở Editor ngay; COMMON-ROW-ACTION-001 ghi "Detail tự chọn Edit/View".
- **Root cause:** PXK cần màn phân bổ riêng (INV5.4). Có thể là khác biệt hợp lệ.
- **Đề xuất:** BA-C3-05 xác nhận là ngoại lệ có lý do hoặc yêu cầu thống nhất.

### C3-09 — List PR không có cột Thao tác; List HĐ ẩn cột khi thiếu quyền ĐNXK và Trạng thái sticky cuối — P2, (I)  ·  B21, F-10
- **Evidence:** §2.3. COMMON-ROW-ACTION-001: cột luôn hiển thị, mỗi bảng một cột sticky phải; mã → trạng thái ở đầu (BD01).
- **Root cause:** HĐ/PR là list thế hệ cũ, COM2 chỉ chuyển URL/toolbar.
- **Đề xuất:** Feature: thêm `rowActionColumn` cho PR (Xem chi tiết), HĐ luôn có cột; chuyển cột Trạng thái HĐ/PR về sau Mã, bỏ sticky Trạng thái HĐ. Tập action HĐ/PR ngoài Xem chi tiết phụ thuộc BA-C3-06/07.

### C3-10 — Hủy PR Nháp không cần lý do, lệch FOOTER-001 — P2, (B)  ·  B22
- **Evidence:** `DocActionDialog.tsx:65` `needsReason` = cancel ∧ `approved`; PR truyền `approved={action.completed}` (`DocDetailView.tsx:334`). PO/ĐNNK truyền `approved` luôn đúng. 03 §6 chỉ ghi "Nháp/Bị từ chối có thể Hủy" và "PR Hoàn tất… bắt buộc lý do"; FOOTER-001 ghi Hủy chứng từ **luôn** bắt buộc lý do.
- **Root cause:** mâu thuẫn giữa canonical BA rule (03) và Common standard (FRONTEND), có từ trước PO6.2a.
- **Đề xuất:** BA-C3-07. Không tự đổi.

### C3-11 — List PXK không có TH/HCT — P3, (B)
- **Evidence:** `GoodsIssuesPage.tsx:56-58` chỉ Xem chi tiết; API Detail có `canCancel/canRecall`, List không trả. ROW-ACTION-001 liệt kê PO/ĐNNK/PNK; ĐNXK đã có trên List (INV5.x).
- **Đề xuất:** BA-C3-08.

### Không phải lỗi
- Dirty guard: đủ ở 7 editor và ở View khi hồ sơ đang sửa (§2.1).
- TH/HCT từ List (PO/ĐNNK/PNK/ĐNXK): đúng DOC-LIST-ACT-01, ActionContext của dòng, refresh giữ URL.
- HCT luôn `outlined error`: `ActionButton` `void` → destructive → outlined (`ActionButton.tsx:27-28`), kể cả khi là nút duy nhất (HĐ, PR).
- Phân biệt input validation (COM1) với availability: các nút Lưu/Gửi ở editor không disable theo validation, đúng FE-VALIDATION-001.

## 4. BA decisions cần chốt tại COM3.2

| ID | Câu hỏi | Phương án (khuyến nghị in đậm) |
|---|---|---|
| BA-C3-01 | Footer ở View có nút điều hướng không? (UAT-F02) | **A: không; Back + breadcrumb ở header là duy nhất ở View; HB chỉ ở Create/Edit** · B: thêm "Quay lại" outlined đầu footer ở mọi mode |
| BA-C3-02 | Thứ tự đầy đủ footer khi có nhóm workflow | **HB → HCT → TH → L → G → (S) → TC → XX/D/Tiếp nhận → XN** (nhóm rời → nhóm soạn → nhóm quyết định, quyết định tích cực cuối) |
| BA-C3-03 | Nút chính khi nhiều nhóm hiện cùng lúc (F-05) | **Một contained: G nếu có, không thì D/XX, không thì L; còn lại outlined; bỏ Lưu contained động** |
| BA-C3-04 | Detail: ẩn hay disabled + lý do? | **Ẩn khi thiếu quyền/vai trò; disabled + lý do khi có quyền nhưng điều kiện nghiệp vụ chặn (lý do do server trả)** · hoặc ẩn toàn bộ như List |
| BA-C3-05 | PXK View → Sửa là ngoại lệ chấp nhận? | **Chấp nhận (màn phân bổ riêng)**, ghi vào FRONTEND |
| BA-C3-06 | Menu dòng List HĐ: tập action | Xem chi tiết · Tạo ĐNXK (cờ server) · HCT? · Chốt HĐ? — **khuyến nghị: Xem · Tạo ĐNXK · HCT; không Chốt trên List** (Chốt cần validation toàn chứng từ) |
| BA-C3-07 | Hủy PR Nháp/Bị từ chối có bắt buộc lý do? (B22) | **Bắt buộc như mọi chứng từ** (đổi 03 §6 + DTO `PrCancelDto`) · hoặc giữ, ghi ngoại lệ vào FOOTER-001 |
| BA-C3-08 | List PR / List PXK có TH/HCT? | Theo DOC-LIST-ACT-01: **có, sau khi chốt BA-C3-07** (cần cờ List từ API) · hoặc chỉ Xem chi tiết |

## 5. Đề xuất scope và thứ tự COM3.3

1. **Docs:** chuyển các quyết định COM3.2 vào FRONTEND (FOOTER-001 mở rộng View/nhóm workflow/nút chính, ROW-ACTION-001 cho HĐ/PR/PXK) và 03 nếu đổi B22.
2. **Quick fix không phụ thuộc BA:** C3-02 (HB cho PR, HĐ), C3-07 (xóa nhánh chết), C3-09 phần cột (PR có cột Xem chi tiết; HĐ luôn có cột; thứ tự Mã → Trạng thái; bỏ sticky Trạng thái).
3. **Backend cờ (C3-06):** `canRecall` cho PR/ĐNXK Detail, `canCreateGir` cho List HĐ; frontend dùng cờ. Test API cho cờ.
4. **Common footer (C3-03/04/05):** component trình bày nhỏ theo nhóm, áp lần lượt PNK → PR/PO/ĐNNK (`DocDetailView`) → ĐNXK → PXK → HĐ; test thứ tự/variant mỗi chứng từ; review độc lập (sửa Common ảnh hưởng màn đã nghiệm thu).
5. **Nghiệp vụ (sau BA):** B22 và TH/HCT trên List PR/PXK (C3-10/11) — có migration DTO/rule nên tách PR riêng nếu BA chọn đổi.

Ngoài phạm vi: action registry, workflow engine, permission abstraction, Danh mục/Admin.

## 6. Uncertainties
- Chưa kiểm trên trình duyệt; các thứ tự nút suy từ JSX, chưa xác nhận wrap ở 1366×768.
- PO `canRecall` server gồm "chờ xác nhận"; client dùng `waiting` (gồm `confirming`) — có vẻ khớp nhưng chưa đối chiếu bằng test.
- Cần xác nhận List HĐ "Tạo ĐNXK" có phải luồng BA đã chốt (GIR tạo từ List HĐ `status=ACTIVE`) hay chỉ là hệ quả INV5.x.
