# OA6.0 – Current State Review & BA Design Review

**Trạng thái: BA ACCEPTED OA6.0.** D01–D08 và D09-N–D12-N đã chốt (§9). OA6.3 chia nhỏ theo dependency (§7); xác minh ADR-0012/0013 trước khi triển khai OA6.3.

## 1. Phạm vi và baseline

- `main` = `origin/main` = `e005fb5819a837b6a548a9ecfd256e975e3f2457`. Branch `feat/document-business-refinement`.
- OA0–OA5 CLOSED. API 342/342, Web 218/218, Dev/Test 33 migration (cuối: `1734220800000-RetirePrCandidatePools`).
- **Phạm vi OA6** ([ORGANIZATION-AUTHORIZATION §11](../architecture/ORGANIZATION-AUTHORIZATION.md), BA-OA3-08/D-12, [03 §9.1](../03-BUSINESS-RULES.md)) và quyết định BA:
  1. Notes, History, File HĐ (PR đã đúng – giữ).
  2. Hủy HĐ có lý do, version, activity (D03).
  3. Loại bỏ luồng mã giao legacy và chuẩn hóa xuất kho theo luồng chính (D01).
  4. Chuẩn hóa nhãn workflow PR (D04).
  5. UI HĐ theo Common Document Page; empty state theo quyền CREATE (F05 OA2.4).
  6. Carryover: tách `DOSSIER_STORAGE_DIR` Test/Dev, xóa script backfill (D06), Clean Reset một lần ở cuối (D07).
- **Ngoài phạm vi:** scope/đơn vị PO và kho, Reassign PO/kho; technical debt OA7 (bootstrap timeout, cảnh báo pg, i18n Cấu hình quy trình); phụ lục/điều chỉnh/versioning HĐ; mọi nghiệp vụ xuất kho BA liệt kê ngoài MVP ở D01.

## 2. Findings có bằng chứng source

| # | Hạng mục | Hiện trạng | Bằng chứng | Đánh giá |
|---|---|---|---|---|
| F01 | PR Notes/History | `assertCanRead(VIEW, PR_SOURCE)`, cursor | `procurement.service.ts:966-983`, controller `:345-363` | Đúng, giữ |
| F02 | PR hồ sơ | `assertCanRead`/`assertCanAct` | `procurement.service.ts:619,740,747`, controller `:190-234` | Đúng, giữ |
| F03 | HĐ Notes | Không có endpoint/tab; `insertNote` đã hỗ trợ `SALES_CONTRACT` | `document-records.ts:3,17` | Gap (D08) |
| F04 | HĐ History | Chỉ `ASSIGN_PM` ghi activity | `sales-contracts.service.ts:279`; `ScDetailView.tsx:35` | Gap (D05) |
| F05 | HĐ File | Chưa có | `sales-contracts.service.ts` | Gap (D02) |
| F06 | Hủy HĐ | `UPDATE status` duy nhất: không lý do, không activity, **không kiểm/tăng version** | `sales-contracts.service.ts:435-455` | Gap (D03) |
| F07 | Chốt HĐ | Tăng version, không activity | `sales-contracts.service.ts:~428` | Gap (D05) |
| F08 | Luồng mã giao legacy | Bảng `sales_contract_line_products`, 3 endpoint, quyền `PROPOSE_PRODUCT`/`CONFIRM_PRODUCT`, seed Sales/PM, UI | controller `:173-190`; service `:146,482,550,561-603`; `seed.ts:19,23`; `ScLinesTab.tsx:22-80`; `SalesContractsPage.tsx:97`; `permission-objects.ts` | Loại bỏ (D01) |
| F09 | Xuất kho hiện tại | 4 luồng A/B/C/D, lô FIFO tự động, scope lô theo HĐ | §3 dưới | Sửa theo D01 |
| F10 | `department` PR | Snapshot tên Role cung cấp quyền bước | §4 dưới | Đổi `assignee_role_label` (D04) |
| F11 | Tab PR trên HĐ | Ẩn khi thiếu `PR.VIEW` | `ScDetailView.tsx:97` | Đúng, giữ |
| F12 | Empty state HĐ | Thông điệp chung | `i18n.ts:1224` | Sửa ở OA6.5 |
| F13 | Storage hồ sơ | `DOSSIER_STORAGE_DIR ?? .local/dossiers`, chung Dev/Test | `dossier-storage.ts:16`, `.env.example:16` | Tách ở OA6.1 |
| F14 | Script legacy | `responsible-sales-backfill.sql`, `responsible-sales-check.sql`, runbook `responsible-sales-backfill.md`; `reset-pr-test.sql`, `inventory-reconcile.sql` | `apps/api/src/database/scripts/` | Xóa 2 script + runbook (D06); giữ `inventory-reconcile.sql`; `reset-pr-test.sql` rà ở OA6.1 |
| F15 | Transaction/version HĐ | Mutation trong transaction, `lockForAction` FOR UPDATE, `lockDraft` kiểm version, PR/GIR FOR SHARE | `sales-contracts.service.ts:101,331-360` | Đúng, giữ; activity ghi cùng transaction |

## 3. Xác minh D01 – Xuất kho

### 3.1 Hiện trạng (source)

- `IssueType = 'PURCHASE_REQUISITION' | 'AVAILABLE_STOCK'` (`gir.service.ts:14-15`), `category = SALES_GOODS | MATERIAL` → 4 luồng (03 §3):
  - **A** hàng bán theo PR: dòng GIR = đúng một dòng PR đã `PO done`; `salesContractLineId`, `productId` lấy từ dòng PR (`gir.service.ts:455-461`). Hạn mức dòng PR + dòng HĐ (`:511-515`, `:600-612`).
  - **B** hàng bán từ tồn HĐ khác (`AVAILABLE_STOCK`, `sourceSalesContractId ≠` HĐ đích, `sourceOwnerUserId`), kho `allow_available_stock_issue`, duyệt 2 bước `GIR.SALES_CONFIRM` → quản lý kho (`:115-147`, `:498`, `:587-591`, `:616-627`; controller `:12-38`).
  - **C** vật tư theo PR: dòng PR vật tư, không dòng HĐ, không hạn mức HĐ.
  - **D** vật tư từ tồn HĐ khác (`AVAILABLE_STOCK`, category `MATERIAL`, bắt buộc mục đích sử dụng).
- **Xác nhận mã giao chặn cả luồng A:** `unapprovedProducts` áp mọi dòng có `salesContractLineId` → `PRODUCT_NOT_CONFIRMED` (`gir.service.ts:562-565`); detail trả `productConfirmed` (`:289`).
- **Lô tồn:** `inventory_lots(warehouse_id, product_id, goods_receipt_line_id UNIQUE, source_sales_contract_id, owner_user_id, …)` (`1731974400000-InventoryLots.ts:42-53`). Lô chỉ biết **HĐ nguồn**, không biết dòng PR/dòng HĐ; nguồn gốc dòng truy được qua chuỗi `goods_receipt_line → goods_receipt_request_line → purchase_order_line → purchase_requisition_line` (cùng file `:55-63`).
- **Chọn lô khi xuất:** GI không cho chọn lô. Hàng không SN phân bổ **FIFO tự động** theo `approved_at` trong scope `{sourceSalesContractId[, ownerUserId]}`; hàng SN: người dùng chọn SN, lô suy từ SN (`inventory.service.ts:229-260`; `gi.service.ts:9-21`).
- Hệ quả: GI cho dòng GIR A có thể lấy lô **cùng HĐ, cùng Product nhưng mua cho dòng HĐ/dòng PR khác** → vi phạm "mua cho dòng HĐ nào xuất đúng dòng HĐ đó".
- `sourceScope` còn nhánh `issue_type === 'SALES_CONTRACT'` đã ngừng (`gi.service.ts:17`).
- PR cho phép nhiều dòng PR cùng một dòng HĐ (mỗi dòng có ID riêng, `procurement.service.ts:355-368`) → "một dòng HĐ nhiều mã nội bộ, nhiều đợt" đã được hỗ trợ ở PR/PO/GR, không cần đổi.

### 3.2 Ma trận luồng xuất kho

| Luồng / thành phần | Quyết định | Lý do (D01) |
|---|---|---|
| A – Hàng bán theo PR | **Giữ, sửa**: bỏ kiểm xác nhận mã; GI bắt buộc chọn lô; lô phải có nguồn gốc là **chính dòng PR** của dòng GIR | Luồng chính; mapping tại PR, GIR kế thừa qua nguồn gốc lô |
| B – Hàng bán từ tồn HĐ khác | **Loại bỏ** | "Xuất hàng tồn cho HĐ khác" ngoài MVP |
| D – Vật tư từ tồn HĐ khác | **Loại bỏ** | Cùng lý do B |
| C – Vật tư theo PR | **Giữ** (D09-N), cùng cơ chế lô theo dòng PR | BA chốt giữ A/C |
| Xác nhận mã giao (bảng, quyền, API, UI) | **Loại bỏ hoàn toàn** | D01 |
| Phân bổ FIFO tự động (không SN) | **Thay** bằng người dùng chọn lô | "Người dùng chọn cụ thể lô hàng khi xuất" |
| Chọn SN (hàng SN) | **Giữ**; SN phải thuộc lô đúng nguồn gốc dòng PR | |
| Hạn mức dòng HĐ, dòng PR, `PO done`, kho được phép, tồn khả dụng, giữ chỗ tại GI | **Giữ** | Các kiểm soát D01 yêu cầu |
| Tồn chưa xuất | **Giữ** trong `inventory_lots`/`inventories` | "Hàng chưa xuất hết vẫn được quản lý tồn" |
| `owner_user_id` trên lô | Giữ cột (thông tin quản lý tồn); không còn dùng làm scope xuất | Chỉ B/D dùng làm scope |
| Nhánh `issue_type='SALES_CONTRACT'` | Loại bỏ | Đã ngừng, sau Clean Reset không còn dữ liệu |

### 3.3 Thiết kế đề xuất xuất kho

- **Schema:** `inventory_lots.purchase_requisition_line_id int NOT NULL` (snapshot nguồn gốc khi duyệt GR, lấy từ chuỗi GRR → PO → PR; chỉ số `(warehouse_id, purchase_requisition_line_id, approved_at)`). Bỏ `goods_issue_requests.source_sales_contract_id`, `source_owner_user_id`, `purpose` (nếu C bỏ hoặc không cần), `issue_type` (chỉ còn một giá trị) hoặc giữ `issue_type` với CHECK một giá trị – đề xuất **bỏ cột**. Bỏ `warehouses.allow_available_stock_issue`, quyền `GIR.SALES_CONFIRM`, bước duyệt thứ 2. Drop `sales_contract_line_products`, quyền `SALES_CONTRACT.PROPOSE_PRODUCT/CONFIRM_PRODUCT`. Không backfill; Dev/Test Clean Reset ở OA6.6 (D07).
- **GI API:** dòng GI không SN nhận `lots: [{ lotId, quantity }]` (Σ = quantity); dòng SN nhận `goodsReceiptDetailIds` như hiện tại. Backend khóa lô `FOR UPDATE` theo thứ tự id sau `inventories` (giữ thứ tự khóa hiện có), kiểm: lô cùng kho GIR, `lot.purchase_requisition_line_id = gir_line.purchase_requisition_line_id`, `lot.product_id = gir_line.product_id`, đủ tồn khả dụng. Lỗi `STOCK_OUT_OF_SCOPE`/`INSUFFICIENT_AVAILABLE_STOCK` giữ mã cũ.
- **API chọn lô:** `GET /goods-issue-requests/:id/lines/:lineId/lots` (lô khả dụng đúng nguồn gốc), thay `sourceScope`.
- **GIR:** tạo/sửa chỉ từ dòng PR; bỏ `sourceSalesContractId`, `sourceOwnerUserId`, `warehouseApproverId`, `category` input (lấy từ PR); một cấp duyệt.
- **UI:** GIR bỏ lựa chọn loại nguồn/HĐ nguồn/Sales nguồn/bước 2; detail bỏ cột "đã xác nhận"; GI thêm chọn lô (bảng lô: GR, ngày nhập, còn khả dụng, nhập số lượng).

## 4. Xác minh D04 – `department`

- Ghi tại submit: `INSERT pr_workflow_nodes (…, department, …) VALUES (…, approver.role, …), (…, receiver.role, …)` (`pr-workflow.ts:71-73`); reassign ghi đè `department = next.role` (`:199-200`).
- `role` đến từ `prCandidate` → `eligibleRole`: Role có id nhỏ nhất trong các Role cấp quyền action của bước (`PR.APPROVE`/`PR.RECEIVE`) **với scope khớp PR** (`pr-candidates.ts:38-59`), trả `roleName`.
- ⇒ **Ngữ nghĩa xác nhận: snapshot tên Vai trò cung cấp quyền xử lý bước, tại thời điểm giao.** Không phải đơn vị/phòng ban; không suy ra từ Candidate Group. Đủ điều kiện BA đặt ra → đổi `department` → `assignee_role_label`, UI "Vai trò" (i18n `pr.workflowRole` đã là "Vai trò").
- Ghi nhận (không đổi): dòng "Người tạo" lấy Role **live** qua `grantRole(createdBy, 'PR.CREATE')` khi đọc (`procurement.service.ts:884`), không phải snapshot. Reassign ghi đè nhãn của node; Role của người cũ chỉ còn trong activity `REASSIGN`. Nếu BA muốn snapshot Role người tạo → D10-N.
- Phạm vi đổi: migration rename cột; `pr-workflow.ts:71,199`; `procurement.service.ts:893` (`n.department`); Web `procurement/types.ts:13`, `DocDetailView.tsx:119`; i18n key `department: 'Bộ phận'` (`i18n.ts:590,1260`) xóa nếu không còn dùng; test pr-workflow.

## 5. Thiết kế theo quyết định BA

### 5.1 Notes & History HĐ (D05, D08)
- API: `POST/GET /sales-contracts/:id/notes`, `GET /sales-contracts/:id/history?before=` theo mẫu `readPrRecords` (`readSnapshot` + `assertCanRead(VIEW, SC_SOURCE)`; ngoài scope 404, thiếu VIEW 403). Note append-only mọi trạng thái, không endpoint sửa/xóa.
- Activity (Common `appendActivity`, cùng transaction): `CREATE` (snapshot header), `UPDATE_HEADER` (metadata `changes: [{field, before, after}]`), `ADD_LINE`/`DELETE_LINE` (snapshot dòng), `UPDATE_LINE` (before/after), `ACTIVATE`, `CANCEL` (lý do = note của activity), `FILE_ADD`/`FILE_REPLACE`/`FILE_REMOVE` (id + tên tệp), `ASSIGN_PM` (giữ). Kiểm `ActivityDetails`/`metadata` đủ chứa before/after, không thêm bảng.

### 5.2 Hủy HĐ (D03)
- `POST /sales-contracts/:id/cancel` body `{ version, reason }` (`ReasonDto` Common). Giữ quyền/scope/H-01/`SALES_CONTRACT_IN_USE`/`INVALID_STATUS`. Thêm kiểm version (409 `VERSION_CONFLICT`), `version + 1`, activity `CANCEL` cùng transaction.

### 5.3 File HĐ (D02)
- **BA điều chỉnh tại OA6.2 (thay thế "file tùy chọn"):** file không bắt buộc khi tạo/lưu nháp, **bắt buộc khi chốt HĐ** (backend `CONTRACT_FILE_REQUIRED`). Tối đa một file hiện hành: cột `sales_contracts.contract_file_id` FK tới bảng file Common `document_dossier_files` (tái dùng `DossierStorage`, `validateDossierFile`, staging, cleanup). **Không** dùng `document_dossier_configurations`/mapping/snapshot.
- DRAFT: thêm/thay/xóa qua lưu header (atomic cùng thông tin HĐ, staging key như PR) với `assertCanAct(VIEW+CREATE)` + H-01. ACTIVE/CANCELED: chỉ tải, `assertCanRead`.
- Thay/xóa không xóa vật lý tệp đang được activity tham chiếu (bảo toàn lịch sử); tệp chỉ dọn theo quy tắc retention hiện có của dossier.
- Cần xác minh ở OA6.2: bảng file Common hiện gắn với dòng dossier – có thể cần tách FK để file đứng riêng (thay đổi nhỏ trong module dossier, không thay hành vi PR).
- Đã xác minh ở OA6.2: `document_dossier_files` đứng riêng; chỉ nới ràng buộc `dossier_staging_pair` để file staging không cần loại hồ sơ. Không tách FK, không đổi hành vi PR.
### 5.4 Legacy & hạ tầng (D06, D07)
- `DOSSIER_STORAGE_DIR` riêng cho Test (`.local/dossiers-test`) trong cấu hình chạy Test; cập nhật README/runbook Clean Reset.
- Xóa `responsible-sales-backfill.sql`, `responsible-sales-check.sql`, `docs/runbooks/responsible-sales-backfill.md`; sửa link tham chiếu.
- Clean Reset Dev/Test **một lần ở OA6.6**: xác nhận tên DB, storage tách biệt, dừng API, migration từ rỗng, seed.

## 6. Impact analysis

| Thay đổi | API | Schema | UI | Test |
|---|---|---|---|---|
| Notes/History HĐ | 3 endpoint mới; activity ở mọi mutation | – | Tab Ghi chú/Lịch sử | sales-contracts, sales-contract-scope (matrix 403/404), rollback không để activity |
| Hủy HĐ | Body cancel bắt buộc | – | Dialog hủy có lý do | 400/409/INVALID_STATUS/IN_USE |
| File HĐ | Header nhận file/staging; tải file | Cột `contract_file_id` (+ có thể tách FK file) | Khối file trong header | sc-file int spec (mẫu pr-dossier), PR dossier không đổi |
| Bỏ mã giao | Xóa 3 endpoint, `unapprovedProducts`, `pendingProposals`, `productConfirmed` | Drop bảng, xóa 2 permission | HĐ list/lines, Role editor, GIR detail | sales-contracts, outbound, seed, Vitest HĐ/GIR/Role |
| Bỏ B/D | GIR create/submit/approve, controller DTO, `sourceScope` | Drop cột GIR nguồn, `allow_available_stock_issue`, quyền `GIR.SALES_CONFIRM` | GIR form, Kho (master data), Role editor | outbound, inventory, master-data |
| Chọn lô GI | GI input `lots[]`, API lô khả dụng; allocate theo lô chỉ định | `inventory_lots.purchase_requisition_line_id` | GI form chọn lô | inventory/outbound concurrency (2 GI cùng lô), sai nguồn gốc, thiếu tồn |
| `department` | Field response đổi tên | Rename cột | Workflow card PR | pr-workflow, Vitest procurement |
| Storage/scripts | – | – | – | Test upload không vào thư mục Dev |
| PO/kho/scope | Không đổi | – | – | Regression |

## 7. Checkpoint plan và acceptance criteria

| CP | Nội dung | Phụ thuộc | Acceptance criteria |
|---|---|---|---|
| **OA6.1** | Tách storage; xóa script/runbook backfill; Notes/History API; activity mọi mutation HĐ; hủy HĐ D03 | – | Notes: VIEW trong scope thêm được ở DRAFT/ACTIVE/CANCELED; ngoài scope 404, thiếu VIEW 403; không có sửa/xóa. History đủ hành động §5.1 với before/after; lỗi giữa chừng rollback cả activity. Hủy: thiếu lý do 400, sai version 409, thành công tăng version + activity; điều kiện OA3 giữ nguyên. Test ghi file vào thư mục Test. |
| **OA6.2** | File HĐ D02 | OA6.1 | 0/1 file, bắt buộc khi chốt; DRAFT thêm/thay/xóa atomic với header; ACTIVE/CANCELED chỉ tải theo VIEW+scope; validate kích thước/loại; activity file; tệp cũ trong lịch sử vẫn tải được; không xuất hiện trong Cấu hình hồ sơ. |
| **OA6.3a** | Xác minh ADR-0012/0013; gỡ luồng mã giao (bảng, quyền, API, UI, `PRODUCT_NOT_CONFIRMED`) | – | Không còn bảng/quyền/endpoint/UI mã giao; Role editor không còn "(legacy)"; GIR A submit không cần xác nhận; migration up/down từ rỗng |
| **OA6.3b** | Gỡ B/D (`AVAILABLE_STOCK`, duyệt 2 bước, `GIR.SALES_CONFIRM`, `allow_available_stock_issue`, cột nguồn GIR); `issue_type` theo D12-N | OA6.3a | GIR chỉ tạo từ dòng PR; một cấp duyệt; phân loại hàng bán/vật tư giữ đầy đủ |
| **OA6.3c** | Nguồn gốc lô `inventory_lots.purchase_requisition_line_id`; GI chọn lô (tự điền khi một lô, D11-N); API lô khả dụng | OA6.3b | GI chỉ nhận lô/SN đúng dòng PR, kho, Product, đủ tồn; 2 GI đồng thời cùng lô không vượt tồn; hạn mức dòng HĐ/PR giữ |
| **OA6.4** | `department` → `assignee_role_label` | – | Cột/field mới, nhãn "Vai trò"; submit/reassign ghi snapshot Role; không còn chuỗi "Bộ phận". |
| **OA6.5** | UI HĐ Common Document Page | OA6.1–6.4 | Tabs Hàng hóa / Đề nghị mua hàng (PR.VIEW) / Ghi chú / Lịch sử; khối file; dialog hủy có lý do; empty state chỉ gợi ý tạo khi có CREATE; UI GIR/GI theo OA6.3; Chromium 1366×768, 1920×1080 không lỗi console. |
| **OA6.6** | Full regression API/Web, build, UAT (có upload tệp), Clean Reset Dev/Test một lần, cập nhật tài liệu, đóng OA6 | OA6.1–6.5 | Toàn bộ suite pass; migration từ rỗng + down/up; seed idempotent; biên bản reset; UI-EVIDENCE. |

## 8. Tài liệu cần cập nhật khi triển khai

| CP | Tài liệu |
|---|---|
| OA6.1 | 03 §9.1 (lý do/lịch sử hủy, notes, history); 04-PERMISSIONS (notes/history HĐ); README (storage Test); runbook Clean Reset (`oa3-migration-deployment.md`); xóa `responsible-sales-backfill.md` + link |
| OA6.2 | 03 §9.1 (file HĐ); `Hồ sơ chứng từ` trong 03 (HĐ không dùng hồ sơ động); ADR mới hoặc bổ sung ADR dossier |
| OA6.3 | 02-BUSINESS-FLOWS (luồng xuất); 03 §3, §3a, §4, §5, §9.2, §10.1; ADR-0009 (bỏ mã giao, ranh giới facade); ADR-0012 (bỏ B/D, C theo D09-N); ADR-0013 (nguồn gốc lô theo dòng PR, chọn lô); 04-PERMISSIONS (bỏ 3 quyền); 05-ACCEPTANCE-TESTS; 01-MVP-SCOPE (ngoài MVP) |
| OA6.4 | 03/ADR-0015 phần node workflow PR |
| OA6.6 | ORGANIZATION-AUTHORIZATION §11.0 trạng thái OA6; runbook đóng OA6 |

## 9. Quyết định BA

### 9.1 Đã duyệt (vòng 1)

D01 phạm vi xuất kho luồng chính, bỏ mã giao · D02 một file HĐ cố định, tái dùng Common file, không cấu hình động (OA6.2: bắt buộc khi chốt, không bắt buộc khi lưu nháp) · D03 hủy có lý do, version, activity · D04 đổi `assignee_role_label` nếu là snapshot vai trò · D05 History đầy đủ before/after · D06 xóa backfill Responsible Sales · D07 Clean Reset một lần cuối OA6 · D08 Notes append-only theo VIEW + scope.

### 9.2 Kết quả xác minh

- **D04:** xác nhận là snapshot Role cung cấp quyền xử lý bước → áp dụng phương án BA.
- **D01:** xác minh xong; cần BA chốt các điểm dưới trước OA6.3.

### 9.3 Đã duyệt (vòng 2)

- **D09-N:** giữ A/C (hàng bán/vật tư theo PR), loại bỏ B/D.
- **D10-N:** giữ nguyên hiển thị vai trò người tạo (live).
- **D11-N:** tự điền khi chỉ có một lô hợp lệ, người dùng xác nhận.
- **D12-N:** chỉ bỏ `issue_type` nếu suy ra đầy đủ phân loại từ PR nguồn, không mất thông tin nghiệp vụ (xác minh tại OA6.3b).
