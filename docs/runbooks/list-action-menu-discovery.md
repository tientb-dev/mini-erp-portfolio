# Technical Discovery — Document List Action Menu

Trạng thái: **BA đã chốt hướng (§0); Thu hồi/Hủy trên List chờ BA quyết định (§10)**. Không sửa implementation, không đổi canonical specification. Khảo sát trên working tree INV2.7 ngày 11/12/2026. Đi cùng [list-source-selection-discovery.md](list-source-selection-discovery.md).

## Final BA Decisions (INV2.7, 11/12/2026) — đã chuyển vào canonical docs

Nguồn sự thật: FRONTEND.md [COMMON-LIST-SOURCE-001](../architecture/FRONTEND.md#common-list-source-001), [COMMON-ROW-ACTION-001](../architecture/FRONTEND.md#common-row-action-001), §Danh sách phân trang phía server (URL history), 02 §5a/§6, 03 GR-AUTH-01/GRR-SRC-01/DOC-LIST-ACT-01, 04 (GRR.CREATE, GR.CREATE), 05 I-GRR-18/20, I-GR-02a, I-LST-01…04. Báo cáo này chỉ còn giá trị lịch sử khảo sát.

- Triển khai trong INV2.7: URL history (push khi đổi lọc/trang/áp dụng tìm kiếm, replace khi chuẩn hóa), RowActionMenu, List ĐNNK → Tạo PNK + lọc Loại mua hàng, List PO → Tạo ĐNNK, xóa hai Source Page/route/endpoint, **Thu hồi/Hủy trên List PO và ĐNNK ở mọi trạng thái nghiệp vụ cho phép** (kể cả đã duyệt/hoàn tất), lý do theo nghiệp vụ hiện hành.
- HĐ: PR là thông tin bổ sung của HĐ, không phải chứng từ kế tiếp; giữ Tạo PR ở tab PR Detail HĐ, không thêm vào List HĐ, không áp dụng Source Selection. **Supersede** mọi đề xuất HĐ → Tạo PR trước đây.
- Backlog sau INV2.7: menu List HĐ (Xem chi tiết, Chốt HĐ, Hủy HĐ; bỏ sticky cột Trạng thái), List PR, List PNK; khảo sát điều kiện Hủy PR; đánh giá tác động tồn kho khi Thu hồi PNK Đã duyệt (tạm giữ ở Detail); đồng bộ URL history List HĐ/PR.

## 0. BA Decisions (11/12/2026)

- Common `RowActionMenu` (MUI `MoreHoriz`), không registry/metadata engine/bulk action.
- Cột Thao tác cuối bảng, rộng cố định, baseline 72px (kiểm UI thực tế). **Luôn hiển thị**, kể cả khi chỉ có Xem chi tiết.
- Giữ hyperlink mã chứng từ. **Xem chi tiết** luôn là item đầu. Không có Chỉnh sửa riêng (Detail tự chọn Edit/View).
- Tạo chứng từ kế tiếp chỉ ở List của chứng từ nguồn, không thêm vào Detail. Label "Tạo …".
- Chỉ hiện action khả dụng, không disabled. Nhóm bằng divider, không divider thừa (đầu/cuối/liền nhau).
- Tạo PNK ghi DB ngay, không xác nhận; có loading, chống bấm trùng, feedback, mở PNK vừa tạo.
- Giữ filter/sort/pagination khi quay lại hoặc refresh sau thao tác.
- **Không** đưa ra List: Gửi duyệt, Phê duyệt, Từ chối, Xem xét, Xác nhận hoàn tất, Giao lại, Khai báo chi tiết.
- Không đổi luồng tạo PO từ Nhu cầu mua.

## 1. Căn cứ hiện hành

- [FRONTEND.md:128](../architecture/FRONTEND.md): mỗi dòng một menu `⋯`, chỉ liệt kê thao tác chạy được ngay, ẩn khi không đủ điều kiện. Quyết định BA khớp; cần bổ sung thứ tự, nhóm, cột, feedback.
- [FRONTEND.md:100](../architecture/FRONTEND.md): click thao tác không mở dòng; mã chứng từ là Link thật.
- Chưa có component menu dòng dùng chung; `Menu` MUI chỉ ở header/account/notification ([HeaderNav.tsx:38](../../apps/web/src/app/layouts/HeaderNav.tsx#L38)).

## 2. Sticky-right: DataTable và danh mục

- `DataTable` **đã có** class sticky phải: `.common-grid-actions { position: sticky; right: 0; zIndex: 2; nền theo --grid-row-bg; borderLeft }`, header `zIndex: 4` ([DataTable.tsx:99-100](../../apps/web/src/shared/components/DataTable.tsx#L99-L100)). Nền dùng biến dòng nên giữ đúng màu chẵn/lẻ/hover/selected.
- Hiện chỉ HĐ List dùng (cột Trạng thái, `cellClassName: 'common-grid-actions'` — [SalesContractsPage.tsx:103-104](../../apps/web/src/features/sales-contracts/SalesContractsPage.tsx#L103-L104)).
- Cột Thao tác danh mục/quản trị **không** sticky: `field: 'actions', width: 96` không có `cellClassName` ([CatalogPage.tsx:139](../../apps/web/src/features/master-data/CatalogPage.tsx#L139), JobTitles/Roles 96px, Users 76px).
- MUI X Data Grid bản community v9 ([package.json](../../apps/web/package.json)) không có column pinning (Pro). Không cần nâng cấp/refactor: cột Thao tác đặt `cellClassName` + `headerClassName: 'common-grid-actions'`.
- Lưu ý: HĐ List đang sticky cột Trạng thái; khi thêm cột Thao tác (sau INV2.7) chỉ một cột cuối được sticky phải với `right: 0` → cột Trạng thái HĐ thôi sticky hoặc cần `right: 72px` (§10.5).
- Áp sticky cho cột Thao tác danh mục: tùy chọn, ngoài phạm vi INV2.7.

## 3. Ma trận List / Detail (đã chốt, trừ Thu hồi/Hủy)

| Chứng từ | Menu List | Phạm vi |
|---|---|---|
| PO | Xem chi tiết · ─ · Tạo ĐNNK | INV2.7 |
| ĐNNK | Xem chi tiết · ─ · Tạo PNK | INV2.7 |
| HĐ | Xem chi tiết · ─ · Tạo PR | Sau INV2.7 |
| PR | Xem chi tiết | Sau INV2.7 |
| PNK | Xem chi tiết | Sau INV2.7 |

Nhóm 3 (Thu hồi · Hủy) — xem §4-§7, chờ BA.

Điều kiện cờ tạo (một biểu thức SQL dùng chung filter/cờ/validation):
- `canCreateGrr` = `GRR.CREATE` ∧ `OPEN_PO` ([grr.service.ts:53-54](../../apps/api/src/modules/inbound/grr.service.ts#L53-L54)).
- `canCreateGr` = `GR.CREATE` ∧ APPROVED ∧ không có PNK chưa hủy ([gr.service.ts:55-57](../../apps/api/src/modules/inbound/gr.service.ts#L55-L57)).
- `canCreatePr` (sau) = ACTIVE ∧ `PR.CREATE` ∧ `PR.VIEW` ∧ `PR.VIEW_PRICE` ∧ user là Sales/PM phụ trách ([sales-contracts.service.ts:709-711](../../apps/api/src/modules/sales-contracts/sales-contracts.service.ts#L709-L711)) — sửa giả định "HĐ ACTIVE" ở bản trước.

## 4. Thu hồi / Hủy — Inventory thực tế

| Chứng từ | Endpoint | Quyền + DTO | ActionContext | Lý do | Availability (Detail) | Ảnh hưởng chứng từ liên quan |
|---|---|---|---|---|---|---|
| HĐ | Hủy `POST /sales-contracts/:id/cancel` | `SALES_CONTRACT.CREATE`; `CancelScDto {version, reason}` ([sales-contracts.controller.ts:88-91,157-161](../../apps/api/src/modules/sales-contracts/sales-contracts.controller.ts#L88-L91)) | Chỉ `version` | **Bắt buộc** (`REASON_REQUIRED`) | `cancelBlock()` → `canCancel`/`cancelBlockedReason` (hàm có query riêng, [sales-contracts.service.ts:708](../../apps/api/src/modules/sales-contracts/sales-contracts.service.ts#L708)); DRAFT chỉ chủ HĐ | Chặn khi còn PR/GIR chưa hủy (`SALES_CONTRACT_IN_USE`) |
| HĐ | Thu hồi | **Không có** | — | — | — | — |
| PR | Thu hồi `/recall` | `PR.CREATE`; `PrRejectDto {version, round, step, reason}` ([procurement.controller.ts:70-84,575-580](../../apps/api/src/modules/procurement/procurement.controller.ts#L575-L580)) | **Có** | Bắt buộc | creator ∧ scope `PR.CREATE` ∧ trạng thái chờ ([procurement.service.ts:976-982,1114](../../apps/api/src/modules/procurement/procurement.service.ts#L976)) | Thông báo người duyệt/nhận |
| PR | Hủy `/cancel` | `PR.CREATE`; `PrCancelDto` reason tùy chọn ([:88-90,582-587](../../apps/api/src/modules/procurement/procurement.controller.ts#L582-L587)) | **Có** | Bắt buộc khi đã duyệt (03 §6, 04 §6) | `canCancel` theo trạng thái + `hasChildren` ([procurement.service.ts:753-759](../../apps/api/src/modules/procurement/procurement.service.ts#L753-L759)) | Chặn khi có PO con chưa hủy |
| PO | Thu hồi / Hủy | `PO.CREATE`; `PrRejectDto` (reason **bắt buộc cả hai**) ([:647-659](../../apps/api/src/modules/procurement/procurement.controller.ts#L647-L659)) | **Có** | Bắt buộc | recall: creator ∧ chờ duyệt/chờ xác nhận; cancel: creator ∧ (DRAFT/REJECTED ∨ DONE không con) ([po-workflow.ts:244-249](../../apps/api/src/modules/procurement/po-workflow.ts#L244-L249)) | `HAS_ACTIVE_CHILD_DOCUMENTS` khi còn ĐNNK ([po-workflow.ts:133](../../apps/api/src/modules/procurement/po-workflow.ts#L133)) |
| ĐNNK | Thu hồi / Hủy | `GRR.CREATE`; `PrRejectDto` ([inbound.controller.ts:245-257](../../apps/api/src/modules/inbound/inbound.controller.ts#L245-L257)) | **Có** | Bắt buộc | recall: creator ∧ (WAITING ∨ APPROVED không PNK); cancel: creator ∧ (editable ∨ APPROVED không PNK) ([grr-workflow.ts:221-222](../../apps/api/src/modules/inbound/grr-workflow.ts#L221-L222)) | Giải phóng lượng giữ trên PO; chặn khi có PNK ([grr-workflow.ts:130](../../apps/api/src/modules/inbound/grr-workflow.ts#L130)) |
| PNK | Thu hồi / Hủy | `GR.CREATE`; `PrRejectDto` ([inbound.controller.ts:400-412](../../apps/api/src/modules/inbound/inbound.controller.ts#L400-L412)) | **Có** | Bắt buộc | recall: creator ∧ (đang ở bước ∨ APPROVED); cancel: creator ∧ editable ([gr-workflow.ts:252-253](../../apps/api/src/modules/inbound/gr-workflow.ts#L252-L253)) | Thu hồi PNK **APPROVED** có thể đảo ghi nhận tồn kho (chưa xác minh đường đi `leave`, [gr-workflow.ts:175](../../apps/api/src/modules/inbound/gr-workflow.ts#L175)) |

UI hiện tại: `DocActionDialog` ([DocActionDialog.tsx:17-71](../../apps/web/src/features/workflow/DocActionDialog.tsx#L17-L71)) dùng cho PR/PO/ĐNNK. `needsReason` = recall ∨ (cancel ∧ `approved`); PO/ĐNNK truyền `approved=true` nên Hủy luôn đòi lý do ([DocDetailView.tsx:334](../../apps/web/src/features/procurement/DocDetailView.tsx#L334)). Dialog gửi `...context` (version/round/step), xử lý stale context, kết quả qua `onResult`. HĐ có dialog Hủy riêng ([ScEditor.tsx:123-124,259-268](../../apps/web/src/features/sales-contracts/ScEditor.tsx#L259-L268)).

## 5. Chênh lệch giữa UX BA đề xuất và nghiệp vụ hiện hành

1. **"Hủy: popup xác nhận"** (không lý do) **khác API**: HĐ, PO, ĐNNK, PNK bắt buộc lý do mọi trường hợp; PR bắt buộc khi đã duyệt. Giữ nghiệp vụ ⇒ Hủy trên List cũng là popup **có ô lý do** (dùng nguyên `DocActionDialog`). Nếu BA muốn Hủy Nháp không lý do, đó là **đổi nghiệp vụ** (DTO + 03 §6) — cần quyết định riêng.
2. **Thu hồi** khớp (lý do bắt buộc ở mọi loại). HĐ **không có** Thu hồi.
3. Hủy/Thu hồi chứng từ **đã duyệt** (PO DONE, ĐNNK APPROVED, PNK APPROVED) có tác động dây chuyền (lượng giữ PO, tồn kho). Detail hiện không có impact dialog riêng ngoài lý do + chặn khi có chứng từ con; List không thể hiển thị nhiều hơn.

## 6. Chi phí availability trên List API (không N+1)

Cờ `canRecall`/`canCancel` mỗi dòng cần, trong cùng query:
- `created_by = :user` (rẻ) ∧ quyền CREATE (hằng theo user) ∧ **scope CREATE trên dòng** — dùng `scopeFilter(scope, '<DOC>.CREATE', cols)` như filter VIEW hiện có (một biểu thức SQL).
- Trạng thái (rẻ) ∧ `NOT EXISTS` chứng từ con chưa hủy (một subquery theo index FK; chỉ cần cho trạng thái đã duyệt).
- Payload: thêm `version`, `approval_round`, `step` mỗi dòng để gửi `ActionContext`. `step` hiện tính bằng `currentStep` ở service; cần biểu thức SQL tương đương hoặc tính trong JS trên kết quả trang (không thêm query).
- **HĐ**: `cancelBlock()` là hàm có query theo từng HĐ → phải viết lại thành SQL set-based (EXISTS PR/GIR) để tránh N+1. Chi phí cao nhất.
- **PR**: `canCancel` gộp nhiều điều kiện (nhận, PO con) — cần đối chiếu kỹ `prWorkflow`.

Nguy cơ chính: **lệch điều kiện** giữa `detailFlags` (TS) và cờ List (SQL). Giảm bằng test so sánh cờ List với `detailFlags` trên cùng fixture; server vẫn kiểm đầy đủ khi ghi.

## 7. Stale state, concurrency, feedback

- Server là điểm chặn: `assertActionContext` → `409 STALE_WORKFLOW_CONTEXT` khi version/round/step đổi ([action-context.ts](../../apps/api/src/modules/workflow/action-context.ts)); khóa hàng + kiểm chứng từ con trong transaction.
- List: mở `DocActionDialog` với context của dòng; lỗi 409 → `ActionResultDialog` + refetch list, giữ URL. Dialog đã có cơ chế `contextChanged`/`onReload` cho Detail; trên List dùng đơn giản hơn: báo lỗi + refetch, không tự reload trong dialog.
- Loading: nút xác nhận dialog pending (có sẵn); chống bấm trùng bằng `isPending`. Thành công: đóng dialog, thông báo kết quả, `invalidateQueries` list hiện tại → dòng cập nhật tại chỗ, giữ filter/sort/trang. Nếu dòng rời bộ lọc (vd. lọc Nháp sau khi hủy) thì biến mất là đúng.
- Tạo PNK: `useMutation` một lần; item ẩn/disabled khi `isPending` (chống trùng phía client), server khóa `FOR UPDATE` + kiểm PNK chưa hủy (chống trùng thật).

## 8. Ma trận Thu hồi/Hủy trên List (đề xuất)

| Chứng từ | Thu hồi | Hủy | Đánh giá |
|---|---|---|---|
| PO | **Khả thi** (đang chờ duyệt/xác nhận) | **Khả thi có điều kiện**: Nháp/Từ chối; DONE không ĐNNK cần `NOT EXISTS` | Cờ SQL rẻ; reason bắt buộc qua `DocActionDialog` |
| ĐNNK | **Khả thi** khi chờ duyệt; APPROVED không PNK → có điều kiện | **Khả thi có điều kiện** tương tự | Như PO; thu hồi/hủy APPROVED giải phóng lượng giữ PO |
| PR | **Khả thi** | **Cần điều kiện bổ sung**: đối chiếu đủ `canCancel` (nhận, PO con) | Sau INV2.7 |
| PNK | **Giữ Detail** cho APPROVED (tác động tồn kho, chưa xác minh); chờ bước → khả thi | **Khả thi** (Nháp/Từ chối) | Sau INV2.7 |
| HĐ | Không có action | **Cần điều kiện bổ sung**: viết lại `cancelBlock` set-based; dialog Hủy HĐ riêng | Sau INV2.7 |

Vị trí menu: nhóm cuối, Thu hồi trước Hủy; Hủy `color: error.main` (icon + chữ). Ví dụ PO: Xem chi tiết · ─ · Tạo ĐNNK · ─ · Thu hồi · Hủy.

## 9. Phạm vi và thứ tự triển khai

**Docs First** — sau BA chốt cuối, cập nhật canonical docs (§11) trước code.

INV2.7 (theo thứ tự, mỗi bước test API + UI):
1. `useListParams` push/replace đúng §151; `GrList`, `PoList` dùng chung hook.
2. `RowActionMenu` (shared): cột `actions` 72px, sticky qua `common-grid-actions`, Xem chi tiết đầu, divider chỉ giữa nhóm không rỗng, `aria-label` kèm mã, `stopPropagation`.
3. ĐNNK List: filter `eligibleFor=GR` (chip bỏ được) + Loại mua hàng, cờ `canCreateGr`, Tạo PNK (mutation + `ActionResultDialog` chuyển từ `GrSourcePage`); PNK List nút Tạo → `/goods-receipt-requests?eligibleFor=GR`, ẩn khi thiếu `GR.CREATE`/`GRR.VIEW`. Xóa `GrSourcePage`, route, endpoint, i18n, test.
4. PO List: `eligibleFor=GRR`, `canCreateGrr`, Tạo ĐNNK → `/goods-receipt-requests/new?poId=`; ĐNNK List nút Tạo → `/purchase-orders?eligibleFor=GRR`, ẩn khi thiếu `GRR.CREATE`/`PO.VIEW`. Xóa `GrrSourcePoPage`, route, endpoint; sửa redirect `PurchaseDocPages`.
5. (Nếu BA chọn) Thu hồi/Hủy trên PO + ĐNNK List: cờ SQL + `version/round/step` + `DocActionDialog` dùng từ List; test so khớp cờ với `detailFlags`.
6. Ảnh UAT 1366×768, 2560×1440.

Sau INV2.7: HĐ Tạo PR; menu HĐ/PR/PNK; Thu hồi/Hủy PR/PNK/HĐ; rà các điểm tạo kế tiếp đang nằm trong Detail (vd. tab PR của HĐ, [ScPrsTab.tsx:46](../../apps/web/src/features/sales-contracts/ScPrsTab.tsx#L46)) để đồng bộ pattern mới (BA: Tạo kế tiếp chỉ ở List nguồn).

## 10. Cần BA quyết định

1. Thu hồi/Hủy trên List: làm trong INV2.7 cho **PO và ĐNNK** (bước 5), hay dời toàn bộ sau INV2.7?
2. Hủy trên List giữ **bắt buộc lý do** theo nghiệp vụ hiện hành (khác UX "chỉ xác nhận") — xác nhận giữ nguyên?
3. Thu hồi/Hủy chứng từ **đã duyệt** (PO DONE, ĐNNK APPROVED) có đưa ra List không, hay List chỉ cho trạng thái Nháp/Từ chối/Chờ duyệt?
4. PNK APPROVED: giữ Thu hồi ở Detail (đề xuất)?
5. HĐ List sau khi có cột Thao tác: cột Trạng thái còn sticky (cần `right: 72px`) hay bỏ sticky?
6. Tab PR trong Detail HĐ đang có nút Tạo PR — mâu thuẫn với "Tạo kế tiếp chỉ ở List nguồn": gỡ khỏi Detail ở đợt đồng bộ sau INV2.7, hay giữ?

## 11. Canonical docs cần cập nhật (sau BA chốt cuối)

- [FRONTEND.md](../architecture/FRONTEND.md): §100/§128 (chuẩn Row Action Menu: cột, sticky, thứ tự, divider, feedback); §151 (push/replace); mục "Nguồn PNK (BA06)" (dòng ~371) và luồng Tạo ĐNNK từ PO → thay bằng List nguồn + `eligibleFor`; bảng route/page.
- [02-BUSINESS-FLOWS.md](../02-BUSINESS-FLOWS.md): bước chọn nguồn khi tạo ĐNNK/PNK.
- [03-BUSINESS-RULES.md](../03-BUSINESS-RULES.md) và spec INV (I-GRR-18/19, BA06): điều kiện "đủ điều kiện lập", vị trí action tạo.
- [04-PERMISSIONS.md](../04-PERMISSIONS.md): điều kiện hiển thị nút Tạo (quyền tạo ∧ quyền xem nguồn).
- Runbook [inv2.6c](inv2.6c-grr-common-workflow.md), [inv2.7](inv2.7-gr-common-workflow.md) (BA06): ghi chú thay thế; ảnh 02-source-page đã xóa (BA Review Follow-up).
- Skill `mini-erp-ui-ux`: checklist List có cột Thao tác.
