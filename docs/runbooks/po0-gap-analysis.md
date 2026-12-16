# PO0 — Gap Analysis: Purchase Order

**Trạng thái:** PO0–PO7 BA ACCEPTED / CLOSED. BA Final Acceptance tại `d47b1ac` trên `feat/po-purchase-order` ngày 2026-12-05. Baseline UI PO6 `4a67498`, closure PO6 `610559f`. Căn cứ [BA Specification](po0-ba-specification.md), source đối chiếu ban đầu `main` @ `233b682`. Branch đang trong quy trình Pull Request vào `main`.

Phân loại: **KEEP** giữ · **MODIFY** sửa · **NEW** thêm · **REMOVE** bỏ · **DEFER** ngoài phạm vi. Cột *Phase* chỉ nơi xử lý; **PO1 ✔** là đã làm; PO2 xem §5.

## 1. Hiện trạng PO (trước PO1)

PO là chứng từ thế hệ đầu, chưa được nâng cấp cùng PR (ADR-0015).

| Khía cạnh | Hiện trạng | Nguồn |
|---|---|---|
| Schema | Header chỉ `supplier_id` + cột DOC chung; dòng chỉ dòng PR, ĐVT, SL, `received_quantity` | [InboundChain.ts](../../apps/api/src/database/migrations/1731542400000-InboundChain.ts), [PoReceiptProgress.ts](../../apps/api/src/database/migrations/1731888000000-PoReceiptProgress.ts) |
| Workflow | `wf.*` chung: DRAFT → WAITING_FOR_APPROVE → APPROVED; REJECTED, CANCELED. Không round, task, notification, reassign | [workflow.ts](../../apps/api/src/modules/workflow/workflow.ts) |
| Hạn mức SL | Σ PO `WAITING + APPROVED` ≤ dòng PR, khóa dòng PR `FOR UPDATE` theo id | `checkPoLimits` trong [procurement.service.ts](../../apps/api/src/modules/procurement/procurement.service.ts) |
| Mã tạm | Chặn `PR_TEMPORARY_PRODUCT_PO_UNSUPPORTED` | `writePoLine` |
| Nguồn | `prLinesAvailableForPo` lọc theo PR.VIEW scope, chỉ mã chính | |
| Quyền đọc | Chỉ kiểm `PO.VIEW`, không scope chứng từ → **user Kho thấy mọi PO** | `canReadPo` (đã bỏ ở PO1) |
| UI | `DocListPage`/`DocDetailView` chung + `CreatePoDialog` | [PurchaseDocPages.tsx](../../apps/web/src/features/procurement/PurchaseDocPages.tsx) |

## 2. Xác minh bổ sung (PO1)

| Điểm | Kết quả | Hệ quả |
|---|---|---|
| PR không NCC gửi duyệt/hoàn tất | **Không đáp ứng.** `assertPrReady` bắt buộc `supplierId` mỗi dòng khi gửi duyệt ([pr-commercial.ts](../../apps/api/src/modules/procurement/pr-commercial.ts)) | **MODIFY PR** (backend + form PR) tại PO3, trước khi mở Danh sách hàng cần mua |
| Thời điểm PR DONE | Không có cột riêng. DONE chỉ đến từ bước Tiếp nhận: sự kiện `RECEIVE` trong `approval_histories` (`created_at`), cùng `pr_workflow_nodes.acted_at` của bước `RECEIPT` | Q10 dùng `max(created_at)` của `RECEIVE`; không cần schema |
| Common UI | Inline editing: [ScLineGrid.tsx](../../apps/web/src/features/sales-contracts/ScLineGrid.tsx) (GridText, `DocumentNumericInput`, `DocumentValidation`, `BulkDeleteRows`, `ProductPicker`). PR dùng popup `PrLineEditor` — **không** dùng cho PO | PO Detail lấy khung ScLineGrid + tiền/thuế của PR; không sửa UI HĐ/PR |

## 3. Đối chiếu yêu cầu

### A. Danh sách hàng cần mua

| Yêu cầu | Loại | Phase | Ghi chú |
|---|---|---|---|
| PR không NCC gửi duyệt/hoàn tất | MODIFY | PO3 | §2 |
| Màn hình riêng, gom nhóm, lọc, chọn, Tạo PO theo nhóm | NEW | PO3 | Thay `CreatePoDialog` |
| `PO.CREATE` thấy toàn bộ nhu cầu | MODIFY | PO3 | `prLinesAvailableForPo` bỏ lọc PR.VIEW; mã PR chỉ link khi đọc được PR |
| Chỉ định NCC dùng chung | NEW | PO3 | Bảng gắn ID dòng PR; không sửa PR/PO |
| Sắp xếp theo DONE gần nhất | NEW | PO3 | §2 |

### B. Số lượng và giá

| Yêu cầu | Loại | Phase | Ghi chú |
|---|---|---|---|
| Không trùng dòng PR trong PO | KEEP + DB | **PO1 ✔** | UNIQUE `uq_purchase_order_lines_source` |
| SL đã phân bổ tính Nháp (`<> CANCELED`) | MODIFY | PO2 | Một helper SQL cho `checkPoLimits`, nguồn, PR detail |
| Atomic đồng thời | KEEP | — | Khóa dòng PR theo id |
| Đơn giá ≤ PR, thuế, tiền tệ, tỷ giá | NEW | PO1 schema ✔ / PO2 logic | Tách phần chung từ `pr-commercial` |

### C. Mã hàng

| Yêu cầu | Loại | Phase | Ghi chú |
|---|---|---|---|
| Schema mapping theo dòng PR | NEW | **PO1 ✔** | `purchase_requisition_line_products` |
| Schema thay thế theo dòng PO | NEW | **PO1 ✔** | `purchase_order_lines.replacement_product_id` + `replacement_reason` |
| Bỏ chặn mã tạm trên PO | MODIFY | PO2 | |
| Common Change Product, lịch sử, khóa khi còn ràng buộc | NEW | PO5 | Lịch sử qua activity history chung (metadata trước/sau) |
| GRR dùng mã thực tế dòng PO, bắt buộc mã chính khi gửi duyệt | MODIFY | PO5 | Inbound đang đọc `prl.product_id` |
| GIR/GI nhiều mã trên một dòng PR | MODIFY | PO5 | §5 |

### D. Thông tin chung

| Yêu cầu | Loại | Phase | Ghi chú |
|---|---|---|---|
| Cột header + snapshot NCC/điều khoản/địa điểm | NEW | **PO1 ✔** schema; PO2 lưu | |
| Master Data Điều khoản thanh toán, Địa điểm giao hàng | NEW | **PO1 ✔** | Common Master Data (API + trang danh mục) |
| Owner org unit riêng | NEW | **PO1 ✔** | Đơn vị chính người tạo khi tạo |
| NCC readonly | MODIFY | PO2 | `updatePurchaseOrder` vẫn cho đổi NCC tới PO2 |
| Bắt buộc khi gửi duyệt | NEW | PO4 | |
| Delivery Schedule, tiến độ hàng về | DEFER | — | |

### E. Hồ sơ

| Yêu cầu | Loại | Phase |
|---|---|---|
| Bỏ kế thừa PR → PO (DOSSIER-007) | REMOVE (tài liệu) | PO7 |
| Hồ sơ độc lập, 2 phân vùng, quản lý sau DONE | MODIFY Common Dossier | PO6 |

### F. Workflow

| Yêu cầu | Loại | Phase | Ghi chú |
|---|---|---|---|
| 4 trạng thái, round, notification, reassign, thu hồi 2 trạng thái | MODIFY | PO4 | Khái quát `pr-workflow`, không viết lại |
| Nhóm ứng viên `PO_APPROVE` | NEW | PO4 | `candidate-group-registry` + `PO.CONFIGURE` (permission ✔ PO1) |
| Xác nhận chỉ người tạo, không `PO.CONFIRM` | NEW | PO4 | |
| Chỉ PO DONE làm nguồn GRR; `PO done` theo DONE | MODIFY | PO4 | Inbound, `prPoDone`, seed demo |

### G. Authorization

| Yêu cầu | Loại | Phase | Ghi chú |
|---|---|---|---|
| `PO.VIEW/CREATE/APPROVE` có scope | MODIFY | **PO1 ✔** | |
| `PO.REASSIGN`, `PO.DOSSIER_MANAGE`, `PO.CONFIGURE` | NEW | **PO1 ✔** | Không `PO.CONFIRM` |
| Scope Engine cho PO: list, detail, lines, approvers, sửa, gửi, duyệt, từ chối, thu hồi, hủy | NEW | **PO1 ✔** | `PO_SOURCE` |
| PO con trên chi tiết PR chỉ hiện trong scope | MODIFY | **PO1 ✔** | |
| Notes/dossier/notification PO | NEW | PO4/PO6 | Dùng cùng `PO_SOURCE` |

### H–I. PO List & Detail

| Yêu cầu | Loại | Phase |
|---|---|---|
| List 11 cột, lọc, phân trang server, Người đang xử lý | MODIFY | PO6 |
| Detail Common Document + Common Inline Editing (4 ô), toolbar, Actions | NEW | PO6 |
| SL đã nhập / còn phải nhập | KEEP | — |

## 4. PO1 — CLOSED

**Migration** `PurchaseOrderFoundation1734825600000` (chặn chạy khi đã có PO, theo Q7; có `down`):
- `payment_terms`, `delivery_locations` (code, name, description, is_active).
- `purchase_orders`: `supplier_name`, `owner_org_unit_id`, `order_date` (mặc định hôm nay), `expected_delivery_date`, nhóm tiền tệ/tỷ giá (0 hoặc đủ 5 cột, như PR), điều khoản/địa điểm + snapshot tên, `supplier_contract_number`, `supplier_contact`, `description`.
- `purchase_order_lines`: `order_description`, `unit_price`, `tax_rate_id`, `tax_rate`, `replacement_product_id` + `replacement_reason` (đi cùng nhau, lý do không rỗng), UNIQUE (PO, dòng PR).
- `purchase_requisition_line_products`: mapping mã chính theo dòng PR (lý do, nguồn PO/GRR, người, thời điểm).
- Permission: scope cho `PO.VIEW/CREATE/APPROVE`; thêm `PO.REASSIGN`, `PO.DOSSIER_MANAGE`, `PO.CONFIGURE`; scope mặc định cho role seed PURCHASING, WAREHOUSE_MANAGER. Role khác giữ grant không scope → fail-closed, không tự cấp ALL.

**Code:** `PO_SOURCE` + kiểm tra scope tại mọi endpoint PO; API và trang danh mục cho 2 Master Data mới.

**Hoàn thiện sau BA review:**
- **Đơn vị sở hữu:** `ownerOrgUnitId` khi tạo (mặc định đơn vị chính, chỉ nhận đơn vị trong membership đang hoạt động, dùng chung `ownerOrgUnit` với PR); API sửa không nhận trường này → bất biến.
- **Mã hàng trên dòng PO — quyết định schema:** không snapshot mã/tên trên dòng PO. Mã thực tế = `replacement_product_id` ?? mã chính dòng PR ?? mapping `purchase_requisition_line_products` ?? mã tạm dòng PR. Nhờ vậy khi xác định mã chính, mọi PO mã tạm cùng dòng PR tự hiển thị mã mới mà không cập nhật vật lý (spec §5.1); mã thay thế chỉ thuộc dòng PO (§5.2). Thông tin gốc của PR vẫn là snapshot trên dòng PR. Tên/hãng/ĐVT mã chính đọc từ Master Data như GRR/GR/GIR/GI (03 §1b).
- **Endpoint ứng viên duyệt** `GET /purchase-orders/:id/approvers`: không có `PO.VIEW` → 403; ngoài scope đọc → 404; đọc được nhưng thiếu `PO.CREATE` trong scope → 403; có quyền nhưng không phải người tạo → 403 `NOT_DOCUMENT_CREATOR` (trước đây trả 404).

## 5. PO2 — Phân bổ số lượng và giá (CLOSED)

| Yêu cầu | Kết quả |
|---|---|
| SL đã phân bổ = mọi PO chưa `CANCELED` (Draft, Rejected gồm) | `allocatedQuantitySql` dùng chung cho kiểm tra hạn mức, nguồn PO, chi tiết PR (`usedQuantity`), chi tiết PO (`availableQuantity`) |
| Tách với SL đặt hoàn tất (`PO done`) | `prPoDone` giữ riêng (hiện theo `APPROVED`, PO4 đổi sang `DONE`) |
| Sửa PO tính đúng phần đã giữ | Hạn mức đọc lại sau khi ghi, PO hiện tại được tính đúng một lần |
| Đồng thời | Khóa dòng PR `FOR UPDATE` theo id (`lockPoSources`) trước khi ghi; đọc hạn mức bằng câu lệnh mới sau ghi. Gửi duyệt/duyệt dùng cùng thứ tự khóa |
| Không trùng dòng PR, không vượt SL | `DUPLICATE_SOURCE_LINE`, UNIQUE DB, `QUANTITY_LIMIT_EXCEEDED` |
| Hoàn trả khi giảm/xóa/hủy | Tính động, có hiệu lực khi giao dịch thành công |
| Giữ SL chỉ khi lưu | Không có giữ chỗ khi chọn hàng |
| Đơn giá ≤ PR | `PO_UNIT_PRICE_EXCEEDS_PR` (nguyên tệ, trước thuế); ≤ 4 chữ số thập phân |
| Thuế suất | Mặc định snapshot PR; chọn thuế suất đang hoạt động khác → snapshot tỷ lệ |
| Tiền tệ | Kế thừa PR; mọi dòng cùng tiền tệ (`PO_CURRENCY_MISMATCH`), kể cả dòng thêm khi sửa |
| Tỷ giá | Riêng PO: CATALOG (mặc định, làm mới được) / MANUAL (ngoại tệ, > 0); cho phép gom PR khác tỷ giá |
| Header | Ngày đặt, ngày giao, điều khoản, địa điểm (snapshot tên, phải đang hoạt động khi chọn mới), số HĐ NCC, người liên hệ, diễn giải; NCC readonly (`PO_SUPPLIER_READONLY`) |
| Atomic | Header + dòng trong một giao dịch; lỗi bất kỳ không lưu gì |
| ≥ 1 dòng | DTO `ArrayNotEmpty` cho tạo và sửa |
| Mã tạm | PO nhận dòng mã tạm; **ĐNNK chặn dòng mã tạm** (`GRR_MAIN_PRODUCT_REQUIRED`) cho tới PO5 |

Common tái sử dụng: `documentLineMoneySql`, `DOCUMENT_MONEY_PRECISION`, `assertDecimal`, `CatalogFacade.assertDocumentTaxRate`, `ownerOrgUnit`, Scope Engine, `lockReadableLines`. Quy tắc tỷ giá theo PR nhưng viết cho bảng PO (`po-commercial.ts`) để không sửa PR đã nghiệm thu.

### PO2 — ghi nhận khi đóng (BA)

- ACCEPTED. Gộp phần hoàn thiện PO1 vào commit PO2 được chấp nhận.
- `PO.VIEW` ALL của Warehouse Manager giữ nguyên; không tự cấp từ `GRR.CREATE`.
- `po-commercial.ts` tách riêng được chấp nhận; thành tiền, thuế, làm tròn dùng Common `documentLineMoneySql` / `DOCUMENT_MONEY_PRECISION`.
- **Ghi chú cho PO5:** tách *hiển thị mã chính động* (theo mapping dòng PR) khỏi *snapshot hàng lịch sử*. Thay đổi Master Data (tên, mã, hãng) không được làm sai lệch PO đã hoàn tất; PO5 quyết định snapshot tại thời điểm hoàn tất.

## 5b. PO3 — Danh sách hàng cần mua (CLOSED)

| Hạng mục | Kết quả |
|---|---|
| PR không NCC | Bỏ bắt buộc NCC khi gửi duyệt (backend `assertPrReady`, form PR). NCC trên PR là đề xuất, chọn được mọi NCC hoạt động (Q-PO3-1) |
| Bỏ Hãng – NCC (refinement) | Migration `DropBrandSuppliers1734998400000` xóa bảng `brand_suppliers` (down tạo lại bảng rỗng). Bỏ API `GET/PUT /brands/:id/suppliers`, `supplierIds` khi tạo/sửa hãng, `brandId` ở `/purchase-requisitions[/:id]/catalog/suppliers`, mã lỗi `PR_SUPPLIER_NOT_LINKED`, khối *NCC liên kết* trong Master Data Hãng, seed liên kết. Chứng từ giữ `brand_id/brand_name`, `supplier_id/supplier_name` riêng nên không mất dữ liệu |
| Nguồn | `GET /purchase-needs` (`PO.CREATE`): dòng PR `DONE` có SL còn được đặt > 0 (công thức PO2), mã chính và mã tạm; toàn công ty, không theo Data Scope PR. Chỉ trả dữ liệu mua hàng; `prId` (link) chỉ có khi người dùng đọc được PR; không trả HĐ/khách hàng. Sắp xếp theo thời điểm `RECEIVE` gần nhất, rồi PR, rồi dòng |
| Chỉ định NCC | Bảng `purchase_need_suppliers` (khóa ID dòng PR). `POST /purchase-needs/supplier`: NCC hoạt động, mọi dòng chọn xuyên nhóm/hãng/tiền tệ, PR còn `DONE`. Không sửa PR gốc, PO đã lưu. Không thêm permission |
| Tạo PO | Dòng mới của PO phải thuộc NCC hiệu lực (chỉ định ?? PR) bằng NCC của PO → `PO_SUPPLIER_MISMATCH`. Bỏ yêu cầu đọc được PR khi tạo/sửa PO (`lockSourceLines`); GIR vẫn dùng `lockReadableLines` |
| UI | `/purchase-needs` (nhóm NCC, *Chưa xác định NCC* đầu, mở/thu gọn, chọn dòng/nhóm/xuyên nhóm, lọc NCC/tiền tệ/tìm kiếm, bỏ chọn dòng bị lọc ẩn, Tạo PO theo nhóm, báo lỗi khác tiền tệ). `/purchase-orders/new`: trang Tạo PO (SL mặc định = SL còn, chặn vượt, Thêm hàng). Popup *Thêm hàng* cùng NCC + tiền tệ, loại dòng đã có. Nút PO List mở trang mới; popup tạo cũ chỉ còn dùng để sửa PO tới PO6 |
| UI refinement | Common `SupplierPicker` chỉ còn chế độ chọn một (radio). Chỉ định NCC: picker → Confirm (560px) → Action Result, thất bại giữ lựa chọn. Toolbar căn phải (icon mở/thu gọn + *Chỉ định NCC* outlined); *Tạo PO* contained. Bỏ checkbox header grid. Common Back về PO List, menu PO active. Popup *Thêm hàng* cao gần toàn màn hình. Sửa PO đã lưu không kiểm tra lại NCC dòng cũ (đã có từ PO3, thêm test) |
| UI polish (BA duyệt) | Tiêu đề nhóm nền trắng, tên NCC semibold, số dòng regular `text.secondary`; checkbox nhóm thẳng cột checkbox dòng; nút mở/thu gọn nhóm bên phải sau *Tạo PO* (đóng: ChevronDown, mở: ChevronUp, có tooltip); khoảng cách nhóm 16px; cân lại độ rộng cột; câu hỏi xác nhận chỉ định NCC tự nhiên. **PO3 CLOSED**, sẵn sàng PO4 |

## 5c. PO4 — Workflow (CLOSED)

| Hạng mục | Kết quả |
|---|---|
| Trạng thái | `DRAFT → WAITING_FOR_APPROVE → WAITING_FOR_CONFIRMATION → DONE`; `REJECTED`, `CANCELED`. Tên trạng thái chờ xác nhận theo sơ đồ spec §8 |
| Migration | `PurchaseOrderWorkflow1735084800000`: CHECK trạng thái mới, `purchase_orders.approval_round`, `po_workflow_nodes`, `po_notifications` (task mở duy nhất/PO), nhóm `PO_APPROVE`. Không backfill (Q7): chặn chạy khi còn PO `WAITING_FOR_APPROVE`/`APPROVED`; `down` chặn khi đã có dữ liệu workflow PO hoặc cấu hình `PO_APPROVE`. Dev DB không có PO nên chạy trực tiếp, không reset |
| Gửi duyệt | Người tạo, `PO.CREATE` đúng scope, Nháp/Bị từ chối, đúng action context. Bắt buộc ngày giao dự kiến, điều khoản thanh toán, địa điểm giao hàng, tiền tệ/tỷ giá, ít nhất một dòng và mọi dòng có đơn giá > 0 (`PO_NOT_READY`); PR nguồn còn DONE, đơn giá ≤ PR, hạn mức PR — trong cùng giao dịch. PO mã tạm được gửi duyệt và hoàn tất |
| Ứng viên duyệt | `PO_APPROVE` (Role/User, Common Workflow Configuration) + tài khoản/nhân sự hoạt động + `PO.VIEW` và `PO.APPROVE` khớp scope PO (ASSIGNED dự kiến như PR), loại người tạo. `GET /purchase-orders/:id/candidates` thay `/approvers` |
| Duyệt / Từ chối | Người được giao, còn đủ điều kiện, `PO.APPROVE` đúng scope; từ chối bắt buộc lý do. Duyệt → Chờ xác nhận, *Người đang xử lý* = người tạo, task `CONFIRMATION` cho người tạo |
| Xác nhận đặt hàng | Chỉ người tạo, `PO.CREATE` đúng scope, đúng trạng thái/context. Không `PO.CONFIRM`, không xác nhận thay, không chuyển giao (kể cả ADMIN). Lịch sử `CONFIRM_ORDER` (tránh trùng nhãn `CONFIRM` của GIR) |
| Thu hồi | Người tạo, từ Chờ duyệt và Chờ xác nhận về Nháp, bắt buộc lý do (như PR); vô hiệu node vòng hiện tại, đóng task, báo người duyệt; gửi lại mở vòng mới (`RESUBMIT`) |
| Chuyển giao | Chỉ Chờ duyệt. Người tạo có `PO.CREATE` đúng scope hoặc người có `PO.REASSIGN` đúng scope. Bắt buộc lý do, người mới là ứng viên hợp lệ và khác người hiện tại. Bước xác nhận không chuyển giao, kể cả ADMIN |
| Hủy | Nháp/Bị từ chối/Hoàn tất, người tạo, bắt buộc lý do; chặn khi còn ĐNNK chưa hủy (`HAS_ACTIVE_CHILD_DOCUMENTS`). Hủy PO DONE vô hiệu node vòng cuối và báo người duyệt |
| Atomic, khóa | Mỗi thao tác một giao dịch: gate grants → scope → khóa PO `FOR UPDATE` → version/round/step (`STALE_WORKFLOW_CONTEXT`) |
| Tích hợp | GRR chỉ từ PO `DONE` (tạo, kiểm tra lại, nguồn dòng). `PO done` = mọi dòng PR, kể cả mã tạm, đặt đủ trên PO `DONE` (Q1, Q2); nguồn GIR vẫn chỉ dòng mã chính. Công thức phân bổ PO2 giữ nguyên. Chặn mã tạm tại GRR giữ tới PO5 |
| Common tái sử dụng | Scope Engine, `loadCandidateAccess`/`eligibleGroupOptions`, Common Workflow Configuration, `ActionContext` (+ bước `CONFIRMATION`), `approval_histories` + `documentPage`, Stepper/Nodes, `DocActionDialog` (chế độ một người duyệt), Person Picker, Action Result, chuông thông báo (gộp PR + PO). Module `po-workflow.ts` theo mẫu `pr-workflow`, không sửa PR |
| UI | PO Detail hiện dùng stepper Khởi tạo → Phê duyệt → Xác nhận đặt hàng, tab Người phê duyệt, Lịch sử theo vòng, nút Xác nhận đặt hàng/Thu hồi/Hủy/Phân công lại theo cờ backend. Trang Cấu hình quy trình hiện nhóm *Duyệt đơn đặt hàng*. Danh sách hàng cần mua không đổi. PO Detail hoàn chỉnh thuộc PO6 |
| Seed, fixture | Test template: điều khoản/địa điểm 900001, approver fixture trong `PO_APPROVE`; helper `completePo`/`completePoAs`. Seed-demo tạo điều khoản/địa điểm demo, PO đi đủ vòng tới DONE |
| Test | `po-workflow.int.spec.ts` (6): luồng chính + chặn tự duyệt + chỉ DONE làm nguồn GRR; điều kiện gửi duyệt + hạn mức; từ chối/sửa/gửi lại/thu hồi 2 trạng thái/context cũ; chuyển giao (quyền, lý do, scope, nhóm); hủy + ĐNNK + hoàn trả SL; atomic (trigger lỗi). Cập nhật suite procurement, PO1, editing, inbound, outbound, candidate groups. Web: test xác nhận đặt hàng |

## 6. Ảnh hưởng chuỗi chứng từ

| Điểm | Hiện tại | Đích | Phase |
|---|---|---|---|
| PR hủy | Chặn khi có PO `<> CANCELED` | Giữ | — |
| `PO done` | Σ PO `APPROVED`, chỉ dòng mã chính | Σ PO `DONE`, mọi dòng kể cả mã tạm (Q1, Q2) | **PO4 ✔** |
| GRR | Nguồn PO `APPROVED`; mã từ dòng PR; dòng mã tạm bị chặn | Nguồn PO `DONE`; mã thực tế dòng PO; xác định mã chính có lý do | PO4/PO5 |
| GR / lô | Lô ghi `product_id` + `purchase_requisition_line_id` | Không đổi; chỉ nguồn mã | PO5 |
| GIR A/C | Mã từ dòng PR; mỗi dòng PR tối đa một lần/GIR (CT10) | Duy nhất theo (dòng PR, mã thực tế); hạn mức chung theo dòng PR; tồn theo mã + lô; không đổi mã tại GIR | PO5 (cập nhật CT10) |
| GI | Lô theo (mã, dòng PR) | Giữ | — |

## 7. Rủi ro

| # | Rủi ro | Xử lý |
|---|---|---|
| R1 | Lỗi quyền đọc PO | Đã xử lý PO1 |
| R2 | Công thức SL đã phân bổ lệch nhau | Đã xử lý PO2 (một helper, test đồng thời) |
| R3 | Đổi `APPROVED` → `DONE` làm vỡ GRR, `PO done`, seed, test | Đã xử lý PO4 |
| R4 | Nhiều mã trên một dòng PR làm lệch hạn mức GIR/tồn | PO5 |
| R5 | Role do admin tạo giữ `PO.*` không scope → fail-closed | Admin cấu hình trước UAT (Dev: `R_PURCHASING`, `R_PURCHASING_HEAD`) |
| R6 | UI PO ở baseline ban đầu (`CreatePoDialog`) chưa nhập giá/header; PO tạo từ UI dùng mặc định PR | Đã xử lý ở PO3/PO6 |

## 8. Quyết định BA sau PO1

| # | Quyết định |
|---|---|
| Q-PO1-1 | Dòng PR xuất hiện nhiều lần trong ĐNXK nếu khác mã thực tế; không trùng (dòng PR, mã); hạn mức chung theo dòng PR; tồn theo mã và lô thực tế; không đổi mã tại ĐNXK. Cập nhật CT10, làm ở PO5 |
| Q-PO1-2 | Bỏ bắt buộc NCC khi gửi duyệt PR. Làm ở PO3. Kiểm tra NCC–hãng đã bỏ theo Q-PO3-1 |
| Q-PO3-1 | Bỏ quan hệ Hãng – NCC (schema, API, UI, validation, lọc, gợi ý). Purchasing toàn quyền chỉ định NCC, không lý do, không thêm permission |
| Q-PO1-3 | Không thêm `PO.VIEW_ALL`; role lập ĐNNK được cấu hình `PO.VIEW` ALL; không tự cấp theo `GRR.CREATE`; không hardcode phòng ban/role. Seed giữ WAREHOUSE_MANAGER `PO.VIEW` ALL vì role này đang giữ `GRR.CREATE` (giữ nguyên hành vi trước PO1); phân công ĐNNK rà soát ở giai đoạn nhập kho |

## 9. Kế hoạch triển khai

| Phase | Nội dung | Phụ thuộc | Trạng thái |
|---|---|---|---|
| **PO1** Schema & Authorization | Migration, Master Data, permission, Scope Engine PO, owner unit | — | **CLOSED** |
| **PO2** Phân bổ SL & giá | §5 | PO1 | **CLOSED** |
| **PO3** Danh sách hàng cần mua | PR không NCC (Q-PO1-2), chỉ định NCC, màn hình nhóm, Tạo PO theo nhóm | PO2 | **CLOSED** (§5b) |
| **PO4** Workflow | 4 trạng thái, round, `PO_APPROVE`, reassign, xác nhận, thu hồi/hủy, notification; GRR và `PO done` theo DONE; bắt buộc trường khi gửi duyệt | PO2 | **CLOSED** (§5c) |
| **PO5** Mã hàng | Common Change Product, mapping/thay thế, khóa ràng buộc, GRR/GR/GIR/GI theo mã thực tế, CT10 (Q-PO1-1) | PO2, PO4 | CLOSED |
| **PO6** UI & Hồ sơ | PO List, PO Detail Inline Editing, Common Dossier PO | PO3–PO5 | **ACCEPTED / CLOSED** · `4a67498` |
| **PO7** Tài liệu & nghiệm thu | Đồng bộ tài liệu nghiệp vụ/ADR, full regression, Clean Reset Q7 và Final UAT | PO1–PO6 | PO7.1, PO7.2, PO7.3 BA ACCEPTED. PO7 CLOSED tại baseline nghiệm thu `d47b1ac` |

## PO4 Refinement

Quyết định BA PO4 Refinement thay thế BA-OA3-04 về phạm vi của ASSIGNED cho PR và PO. ASSIGNED gồm người được giao bước hiện tại còn hiệu lực và người thực sự duyệt, từ chối, tiếp nhận PR hoặc xác nhận PO ở bất kỳ vòng nào, kể cả vòng đã thu hồi. Lựa chọn cho bước chưa giao, phân công đã chuyển đi và phân công chưa xử lý bị vô hiệu khi thu hồi không cấp scope. Vẫn cần permission tương ứng. Các scope khác hợp theo OR độc lập. Lịch sử xử lý cấp quyền xem theo scope nhưng thao tác workflow vẫn cần phân công hiện tại và các điều kiện của bước. Giữ nguyên lịch sử phân công, chuyển giao và các vòng.

Scope Engine dùng chung tập người xử lý cho list, detail, các nghiệp vụ dùng scope và eligibility dự kiến. Luồng nhập kho từ PO yêu cầu PO `DONE` và trả `PO_SOURCE_NOT_DONE` khi điều kiện này không đạt.
### PO5 — Mã hàng và tích hợp kho

- API PO xác định mã theo thứ tự override dòng PO → mã chính gốc PR → mapping dòng PR → mã tạm gốc. API đọc snapshot lịch sử của PO đã xác nhận hoặc đã hủy. PO `DONE` có snapshot mã tạm được hưởng mapping hợp lệ, với mã và mô tả hàng chụp tại lúc xác định mapping.
- Mapping dùng chung khóa theo dòng PR, được giải phóng trong transaction bỏ ràng buộc cuối cùng. Lý do và dữ liệu trước/sau nằm trong lịch sử chứng từ. Common Product Picker và `FormDialog` giữ thay đổi cục bộ đến khi lưu PO/ĐNNK.
- ĐNNK lưu mã thực tế và snapshot của dòng, cho phép mã tạm ở Nháp và chặn gửi duyệt đến khi xác định mã chính cùng ĐVT. PNK và lô kế thừa mã từ ĐNNK và giữ chuỗi truy xuất PO/PR. ĐNXK hỗ trợ nhiều mã trên một dòng PR theo CT10 với hạn mức chung. PXK chọn lô/SN theo mã, kho và dòng PR.
- Migration `1735171200000` bổ sung snapshot mapping và ĐNNK, đổi khóa duy nhất ĐNXK theo (chứng từ, dòng PR, mã hàng). Kiến trúc đích dùng snapshot bắt buộc cho dòng ĐNNK. Kiểm chứng qua PostgreSQL Test theo OA7.
- Kiểm chứng PO5 gồm 108 test API tích hợp, 29 test web, build API/web và `git diff --check`. Đã chạy kịch bản PR 10 → PO 7 A + 3 B → nhập/xuất kho, kiểm tra hạn mức dùng chung và lô/SN theo mã. Chromium kiểm tra thao tác đổi mã PO/ĐNNK ở 1366×768 và 1920×1080. Ảnh trước/sau ở `docs/screenshots/po5/`.

### PO6 — Danh sách, chi tiết và hồ sơ PO · CLOSED

- Danh sách có 11 cột, tìm kiếm và lọc trên toàn bộ tập PO người dùng được xem, phân trang ở API và lưu truy vấn trên URL. Mã PO mở trang chi tiết. PO Hoàn tất lấy tình trạng nhập từ số lượng đã nhập thực tế. Luồng tạo PO tiếp tục đi từ Danh sách hàng cần mua.
- Tạo, Sửa và Xem dùng Common Document. Bốn ô sửa trực tiếp là mô tả đặt hàng, số lượng, đơn giá và thuế suất. Lưu và gửi duyệt có thể thực hiện trong cùng transaction. Người tạo xác nhận đặt hàng theo workflow PO4. Ghi chú và lịch sử tiếp tục qua Common Document Records.
- Đặc tả BA §7 chốt hồ sơ PO độc lập, thay phần cho phép kế thừa PR của DOSSIER-007 trong tài liệu nền. Tab Hồ sơ có phần theo cấu hình và phần bổ sung nhiều file. PO mới chụp cấu hình khi tạo. PO đã tạo trước PO6 và chưa có snapshot khởi tạo snapshot ở lần lưu hồ sơ đầu tiên. Hồ sơ đã lưu cập nhật độc lập với workflow, gồm PO Hoàn tất trong phạm vi quyền. Migration `1735257600000` bổ sung liên kết file bổ sung vào Common Dossier và giữ audit khi bỏ liên kết.
- Migration PO5 `1735171200000` đã áp dụng trên Dev cục bộ đã xác minh. Migration PO6 `1735257600000` đã chạy qua bootstrap OA7 trên PostgreSQL Test. PO6.1 đã áp dụng migration PO6 trên Dev Compose cục bộ và giữ nguyên dữ liệu.
- Chromium với API và PostgreSQL Test đã kiểm tra ở 1366×768 và 1920×1080. Kịch bản gồm mở mã PO qua Ctrl+Click, giữ tìm kiếm khi quay lại, tạo từ nhu cầu mua, kiểm tra hạn mức khi sửa, xem PO Hoàn tất, tải lên và lưu hồ sơ bổ sung, chọn người duyệt và gửi duyệt. Ảnh trước/sau ở [docs/screenshots/po6/](../screenshots/po6/).
- Kiểm thử mục tiêu đạt 116 test API trên PostgreSQL Test và 46 test web, gồm hồi quy PR, hồ sơ PR, HĐ, nhập và xuất kho. `pnpm build` và `git diff --check` đạt.


### PO6.1 — Tự nghiệm thu UI PO6 · CLOSED

- **Tuân thủ chuẩn và sử dụng Common.** PO List đẩy trạng thái, người xử lý và tiến độ nhập kho ra ngoài vùng nhìn đầu. Grid ưu tiên thông tin tham chiếu trước số lượng và đơn giá, tự dựng tổng tiền và báo lỗi làm lệch mẫu PR/HĐ. Đưa thông tin tác nghiệp lên trước, dùng lại `GridText`, `DocumentTotals` và `ValidationMessage`. Tách Hủy chứng từ khỏi Lưu/Gửi duyệt, dùng liên kết quay lại đúng danh sách và giữ bộ lọc PO khi trở về.
- **Giới hạn Common và lỗi nhập liệu.** `ScrollTable` nhận chiều rộng cột thao tác sticky để chừa đúng khoảng khi focus ô lỗi. `DocumentDatePicker` hỗ trợ đánh dấu bắt buộc và hiển thị nguyên nhân ngay dưới trường. Editor giữ ngày đang nhập qua các tab và chặn lưu khi chuỗi ngày sai định dạng. Hồ sơ dùng hai phần trên cùng mặt phẳng, với một nút lưu chung, thay hai accordion lồng trong tab.
- **Quy trình.** UI-EVIDENCE-001 yêu cầu đối chiếu màn hình đã nghiệm thu trước triển khai, chạy Chromium với dữ liệu thật trên Test, mở ảnh, sửa và kiểm tra lại. AGENTS.md dẫn đến quy trình này. PO6.1 áp dụng đặc tả BA §7 về hồ sơ PO độc lập theo quyết định đã ghi tại PO6. Việc đồng bộ tài liệu nghiệp vụ nền thuộc PO7.
- **Dev.** Xác minh `localhost:5442/mini_erp` trỏ tới PostgreSQL 16 của Compose cục bộ, đối chiếu lịch sử migration trước khi chạy. Đã xác nhận `1735257600000` và bảng `document_dossier_supplements` sau khi áp dụng. Dev không reset. Browser và test tích hợp dùng `mini_erp_test`.
- **Kiểm chứng.** Chromium 1366×768 mở PO List, Create từ nhu cầu mua, Edit và View đủ 5 tab. Kiểm tra giữ tìm kiếm khi quay lại, Làm mới, popup Thêm hàng, focus lỗi số lượng, ngày không hợp lệ qua đổi tab, điều kiện gửi duyệt và tải lên/lưu hồ sơ bổ sung khi Hoàn tất. Đối chiếu PR List/Create/Edit/View, Hồ sơ và Workflow PR, cùng grid inline HĐ. Kiểm thêm List và Edit ở 1920×1080. Ảnh cuối tại [docs/screenshots/po6.1/](../screenshots/po6.1/).
- **Kết quả và giới hạn tại PO6.1.** 25 test API và 95 test web theo phạm vi đạt, build API/web gồm typecheck web và `git diff --check` đạt. Graphify đã cập nhật AST. Browser dùng fixture Administrator và tiền VND. Kịch bản chuyển trạng thái và phân quyền được kiểm qua test tích hợp theo phạm vi. Full regression thuộc PO7.

### PO6.2a — Skill UI/UX và chuẩn footer · CLOSED

- Hoàn thành tại `c44846b`. [Skill dự án](../../.agents/skills/mini-erp-ui-ux/SKILL.md), [COMMON-DOC-FOOTER-001](../architecture/FRONTEND.md#common-doc-footer-001).

### PO6.2b — Final UI/UX Polish · ACCEPTED / CLOSED

- **Layout và vùng cuộn.** Ở baseline `e8134a4`, panel tab và grid cùng co trong vùng fill để chừa chỗ cho tổng và footer. Tab cao làm vùng thân bảng mất chiều cao. PO dùng lại `naturalFlow` của PR. Workspace cuộn qua nội dung tab đến grid và tổng. Grid nhiều dòng cuộn bên trong theo giới hạn tương đối với viewport và giữ header cột. Tổng nằm ngoài vùng cuộn của grid, footer tiếp tục bám đáy workspace.
- **Thông tin chung và thao tác.** Create/Edit/View chia sẻ bố cục, nhóm thông tin đối tác, lịch giao và điều khoản. Diễn giải hỗ trợ nhiều dòng. PO bật thanh cuộn dễ thấy ở List và Detail, dùng chip Loại mã theo PR và giữ thứ tự cột PO0. Validation phân biệt giá trị sai, quá ba chữ số thập phân và vượt hạn mức. Một lỗi số lượng hiển thị trực tiếp ở toolbar khi Lưu để người dùng thấy lý do kể cả khi tooltip chưa mở.
- **Bộ lọc.** API `GET /purchase-orders/filter-options` dùng phạm vi `PO.VIEW` hiện hành và lấy lựa chọn từ toàn bộ PO đọc được trước phân trang, theo mẫu bộ lọc Sales phụ trách trên HĐ. Chọn NCC/người đặt hàng theo ID, tìm gợi ý theo tên hoặc mã, giữ điều kiện trong URL. Làm mới xóa điều kiện và giữ cỡ trang. Phạm vi quyền, workflow, mapping hàng và phân bổ số lượng giữ theo các quyết định BA.
- **Common và giới hạn.** `ScrollTable` thêm tùy chọn hiện thanh cuộn và focus bằng bàn phím, chỉ PO bật. List dùng cùng style cho thanh cuộn của DataGrid. Grid rộng vẫn cần cuộn ngang theo thứ tự cột BA. Bộ lọc tải tập gợi ý trong scope để tìm tại client. [Ảnh nghiệm thu](../screenshots/po6.2b/final/).
- **Kiểm chứng tại `3a2937c`.** Chromium trên bản build ở 1366×768, đối chiếu View ở 1920×1080. Fixture Test tách riêng gồm PO 12 dòng, diễn giải dài, bảy file hồ sơ và NCC/người đặt hàng ngoài trang đầu. Đã kiểm chuyển tab, mở hồ sơ, cuộn đến dòng/cột cuối, sửa số lượng/giá/thuế, mở đổi mã và thao tác dòng, đọc tổng phía trên footer, chọn/xóa/kết hợp bộ lọc và giữ URL khi quay lại. Kiểm tra trực tiếp workflow PR và tab Hàng hóa HĐ. Đạt 4 test API tập trung, 23 test web, typecheck, build và `git diff --check`.

#### PO6.2b — Bố cục Thông tin chung theo quyết định BA cuối

- Create/Edit/View dùng ba nhóm 5:4:3. Dòng 1 gồm NCC, đơn vị chịu trách nhiệm và người đặt hàng. Dòng 2 căn hai ngày theo nhóm NCC, tiền tệ và tỷ giá theo nhóm đơn vị, số HĐ NCC theo nhóm người đặt hàng. Dòng 3 căn điều khoản thanh toán, địa điểm giao và liên hệ NCC theo ba nhóm trên. Dòng 4 dành toàn bộ chiều rộng cho Diễn giải. Ô hiển thị hai dòng và cuộn nội bộ khi nội dung dài.
- Chromium kiểm các mép cột ở 1366×768 trên cả ba mode và đối chiếu View ở 1920×1080. Đã lưu diễn giải dài từ Create, mở lại ở Edit, cuộn nội dung trong View và đối chiếu tổng tiền phía trên footer. Đã kiểm thêm nhập tỷ giá thủ công với EUR. [Ảnh Create/Edit/View](../screenshots/po6.2b/general-layout/).
- BA nghiệm thu ngày 2026-12-05 tại `4a67498`, gồm bố cục Thông tin chung và toàn bộ Final UI/UX Polish. Baseline cuối đạt 23 test web tập trung, typecheck API/web, build và `git diff --check`. Bằng chứng lưu hồ sơ nguyên tử và rollback đã chạy ở vòng triển khai và Final Polish.
- **Giới hạn đã ghi nhận, không chặn PO6.** Grid còn cuộn ngang theo thứ tự cột BA. Bộ lọc NCC/người đặt hàng tải tập gợi ý đã giới hạn theo quyền để tìm ở client. Picker Thêm hàng lọc và phân trang trên tập nhu cầu do API hiện có trả về. Build còn cảnh báo kích thước bundle Vite. Kiểm chứng Chromium theo tình huống đại diện. Full regression là đầu việc PO7.

## PO7 — Đồng bộ tài liệu, hồi quy và chuẩn bị Q7

**Trạng thái:** PO7.1, PO7.2 và PO7.3 BA ACCEPTED, PO7 CLOSED. Baseline chức năng PO6 `4a67498`, closure PO6 `610559f`, baseline Final Acceptance `d47b1ac` trên `feat/po-purchase-order`. Phân công nghiệp vụ lập ĐNNK thuộc giai đoạn nhập kho. Authorization theo permission và Data Scope hiện hành.

### PO7.1 — Tài liệu

- [Business Flows](../02-BUSINESS-FLOWS.md), [Business Rules](../03-BUSINESS-RULES.md), [Permissions](../04-PERMISSIONS.md), MVP Scope và Acceptance Tests phản ánh PO1–PO6. SL đã phân bổ gồm mọi PO chưa hủy kể cả Nháp. `PO done` chỉ gồm PO `DONE` và tính cả dòng mã tạm. ĐNNK chỉ lấy nguồn từ PO `DONE`.
- ADR-0003/0007/0008/0012/0013/0016/0017, Architecture, Open Questions, Organization Authorization, Frontend và Common Dossier phản ánh nguồn nhập, workflow, mapping, CT10 và DOSSIER-007. Hãng và NCC độc lập theo ADR-0005. Giữ lịch sử theo mốc ở các tài liệu closure cũ. PO Hoàn tất được quản lý hồ sơ riêng trong scope, dữ liệu hồ sơ ở Create/Edit lưu atomic cùng chứng từ.
- Đối chiếu `po-line-product`, `po-workflow`, `procurement.service`, `pr-commercial`, `gir.service`, permission catalog và kiểm thử tích hợp. ASSIGNED áp dụng PO4 Refinement cho cả PR và PO. `PO.CREATE` mở danh sách nhu cầu đủ điều kiện toàn công ty, quyền xem PR/HĐ nguồn độc lập. Xác nhận do người tạo với `PO.CREATE` trong scope. Không có `PO.CONFIRM`.

### PO7.2 — Kết quả hồi quy

| Kiểm chứng | Kết quả |
|---|---|
| API PostgreSQL Test, `pnpm --filter api test --runInBand --verbose` | 30/30 suite, 386/386 test đạt, 162,627 giây |
| Web, `pnpm --filter web test` | 31/31 suite, 239/239 test đạt |
| Build, `pnpm build` | API và web đạt, gồm `tsc --noEmit` riêng cho API và `tsc --noEmit` trong build web. Vite giữ cảnh báo chunk > 500 kB |
| Migration và seed | Jest bootstrap từ DB rỗng qua 45 migrations, seed, Test fixture và clone theo suite. Xác minh migration cuối `DocumentDossierSupplement1735257600000`. Chạy `seed:test-fixture` hai lần sau regression: vẫn 8 membership nhóm, 0 HĐ, PO và bản ghi file. Các suite sẵn có kiểm tra down/up và bảo toàn cấu hình khi seed lại |
| Git và Graphify | `git diff --check` đạt. `graphify update .` đã chạy AST cục bộ. Topology giữ nguyên; extractor không có parser SQL và không trích symbol ở một file test HĐ |

| Nhóm BA | Bằng chứng chạy lại |
|---|---|
| HĐ → PR → PO → ĐNNK → PNK → ĐNXK → PXK | `outbound.int.spec.ts`, ca PO5 nhập/xuất 7 A + 3 B từ cùng dòng PR, từ chối lô sai mã, kiểm SN và hạn mức chung. HĐ/PR/PO/ĐNNK/PNK dùng service và workflow thật, ĐNXK/PXK đi qua HTTP |
| Nhu cầu mua, NCC, nhiều PR, số lượng và tài chính | `procurement.int.spec.ts`, PR thiếu NCC, chỉ định lại NCC, ghép hai PR cùng tiền tệ khác tỷ giá, rollback khi giá vượt, nhiều giao dịch giữ SL đồng thời, Nháp/Bị từ chối giữ SL, hoàn trả SL khi sửa/hủy. `document-money.test.ts` kiểm công thức và làm tròn |
| Workflow và Data Scope | `po-workflow.int.spec.ts`, `po-foundation.int.spec.ts`, `pr-scope.int.spec.ts`, `procurement.int.spec.ts` kiểm các trạng thái, chuyển giao, round, rollback, phân quyền độc lập, ASSIGNED và truy cập trực tiếp ngoài scope |
| Mapping, snapshot và hồ sơ | `procurement.int.spec.ts`, `outbound.int.spec.ts`, `po-workflow.int.spec.ts`, `pr-dossier.int.spec.ts` kiểm mapping, đổi mã, snapshot, giải phóng mapping, hồ sơ PR/PO độc lập, lưu và rollback atomic, staging, tải file và cập nhật sau DONE |
| Web PO, Common UI, PR và HĐ | Các suite procurement, purchase-needs, pr-dossier, sales-contracts, workflow, dossier, permissions và shared components. Bằng chứng Chromium dùng lại từ PO5 và PO6.2b tại `docs/screenshots/po5/` và `docs/screenshots/po6.2b/final/`. Trong PO7.2 dùng lại bằng chứng Chromium. UAT xuyên chuỗi được thực hiện ở PO7.3 |

**Phát hiện và xử lý.** Lượt API đầu 383/386. Ba ca HĐ thất bại ở khâu tạo role fixture với HTTP 422 do dùng `PO.VIEW` thiếu scope từ khi quyền PO chuyển sang scoped. Đã sửa hai file fixture, giữ assertion HĐ và quyền runtime. Một thông báo validation PR mức thấp còn ghi NCC bắt buộc; đã bỏ NCC khỏi thông báo theo Q-PO1-2, giữ nguyên điều kiện Gửi duyệt. Bổ sung vào ca hồ sơ PO DONE hiện có các kiểm tra tải file ngoài scope (404), thiếu PO.VIEW (403), và truy cập file PO bằng URL PR nguồn (404).

**Mức độ đáp ứng.** Các quyết định PO1–PO6 trong BA Specification được đối chiếu qua tài liệu và các ca tự động nêu trên. Phân công lập ĐNNK còn hoãn theo quyết định BA. Q7 chính thức và nghiệm thu cuối chờ BA. Không đề xuất thay đổi nghiệp vụ mới.

### PO7.3 — Kế hoạch Clean Reset Q7 (trước khi thực hiện)

Kiểm kê chỉ đọc trên PostgreSQL 16.16. Cấu hình `.env` dùng `localhost:5442`, Compose publish `127.0.0.1:5442 → 5432`, container `mini-erp-portfolio-postgres-1` và volume `mini-erp-portfolio_pgdata` tại `/var/lib/postgresql/data` trong container. Hai database Dev/Test dùng chung volume. Các đường dẫn storage bên dưới tương đối từ repo root.

| Đích | Hiện trạng | Phạm vi Q7 đề xuất |
|---|---|---|
| Dev `mini_erp`, `.local/dossiers` | 45 migrations, 2 HĐ, 4 PR, 0 PO, 0 chứng từ nhập/xuất, 243 dòng audit, 2 file hồ sơ và 3 snapshot | Giữ nguyên |
| Test `mini_erp_test`, `.local/dossiers-test` | 45 migrations, 2 HĐ, 4 PR, 3 PO, 2 ĐNNK, 1 PNK, 0 ĐNXK/PXK, 2 lô, 3 SN, 42 dòng audit, 3 bản ghi file và 7 snapshot. Trên đĩa có 13 file (612 byte) | Tạo lại database và kho hồ sơ Test sau khi lưu bản sao. Dữ liệu nghiệp vụ, audit, cấu hình và phiên Test cũ thuộc phạm vi thay thế |
| Template Test `mini_erp_test_template` | 45 migrations, seed và fixture, 0 chứng từ | Dựng lại bằng test harness |
| DB cũ `mini_erp_e2e` | 3 migrations, một chuỗi chứng từ cũ gồm 1 HĐ, PR, PO, ĐNNK, PNK, ĐNXK và PXK | Nằm ngoài đích Q7. Cần xác minh storage độc lập trước khi dùng lại |
| Test riêng của PO7 | `mini-erp-po7-postgres`, `127.0.0.1:5547 → 5432`, volume `mini-erp-po7-pgdata`, DB `mini_erp_test` và template, storage lúc chạy `.local/dossiers-po7-test` và thư mục tạm riêng của suite file | Chỉ dùng xác minh regression bằng fixture. Sau test, container được dừng, giữ volume và chuyển file test ra kho tạm ngoài repo. Nằm ngoài đích reset Compose |

**Đề xuất chỉ reset Test.** Q7 quy định reset dữ liệu thử nghiệm. Test độc lập đã dựng được từ schema rỗng, Dev hiện có đủ 45 migrations và có HĐ/PR/hồ sơ cần giữ. Xóa volume Compose sẽ xóa cả Dev và DB lịch sử trên cùng instance.

1. Sau phê duyệt, xác minh lại container, cổng, tên DB, mount, đường dẫn tuyệt đối của Dev/Test storage, số liệu và client đang dùng. Dừng API/UAT/Test đang truy cập đích Test và kiểm tra phiên còn kết nối.
2. Sao lưu `mini_erp_test` bằng `pg_dump -Fc`, lưu kèm bản sao storage Test ở ngoài thư mục sẽ thay thế. Kiểm tra `pg_restore --list`, checksum và diễn tập restore DB + file lên instance cô lập trước khi thực hiện. Kiểm tra metadata và file cùng thời điểm để phục hồi được liên kết.
3. Từ DB bảo trì `postgres` trên đúng instance, tạo lại riêng `mini_erp_test` và `mini_erp_test_template` theo bootstrap OA7. Dùng thư mục storage Test rỗng, đổi tên hoặc lưu trữ bản cũ sau khi kiểm đường dẫn. Giữ volume Compose, DB Dev và storage Dev.
4. Chạy migration từ đầu, seed Test và fixture có guard tên DB. Kiểm đủ 45 migrations, nhóm `PO_APPROVE`, scope seed, DB và storage mới tách biệt, chứng từ/tồn trống trước fixture nghiệp vụ. Chạy smoke HĐ–PR–PO, tải hồ sơ và chuỗi kho, rồi đối chiếu số liệu Dev và storage Dev.
5. Nếu bước xác minh thất bại, giữ dịch vụ Test dừng trong khi kiểm tra. Khôi phục đồng bộ DB + storage từ bản sao và dựng lại template từ migration/seed. Rủi ro chính là mất audit hoặc file Test, restore lệch snapshot và thao tác nhầm đích do Dev/Test chung instance.

Tại thời điểm báo cáo PO7.2, Clean Reset chính thức chưa thực hiện.

### PO7.3 — Clean Reset Q7 và Final UAT · BA ACCEPTED

**Phê duyệt.** BA chấp nhận PO7.1–PO7.2 và cho phép reset riêng Test. Clean Reset chính thức thực hiện đúng một lần lúc 00:55 ngày 05/12/2026 (UTC+7). BA Final Acceptance tại `d47b1ac` đóng PO7 và phạm vi PO0–PO7. Phân công nghiệp vụ lập ĐNNK tiếp tục thuộc giai đoạn nhập kho.

#### Reset và kiểm chứng môi trường

- PostgreSQL 16.16 tại `127.0.0.1:5442 → 5432`, container `mini-erp-portfolio-postgres-1`, volume chung `mini-erp-portfolio_pgdata`. Đích trực tiếp là `mini_erp_test`, template `mini_erp_test_template` của Jest và `.local/dossiers-test` dưới repo root. Xác minh `.env`, biến môi trường, đường dẫn thực và thư mục con, không có junction/symlink hay phiên Test đang kết nối trước khi reset.
- Kiểm kê khớp PO7.2. Test có 2 HĐ, 4 PR, 3 PO, 2 ĐNNK, 1 PNK, 2 lô và 13 file vật lý. Sao lưu cả hai database bằng `pg_dump -Fc` cùng kho hồ sơ Test. Bản sao ở `%LOCALAPPDATA%/MiniERP-Q7-backup-20261205-005424/` kèm checksum, TOC và vị trí lưu kho cũ/ảnh trung gian. Diễn tập `pg_restore --exit-on-error` thành công lên hai DB khôi phục trên instance tách biệt ở cổng 5547. Kiểm được 45 migrations, số liệu đối chiếu, 3 file tham chiếu trong DB có đủ và đúng kích thước, và checksum của cả 13 file sao lưu khớp kho gốc.
- Tạo lại DB Test, chuyển kho cũ sang thư mục lưu trữ và dựng kho rỗng. Chạy `pnpm migrate`, `pnpm --filter api seed --fixture-users`, `pnpm seed:test-fixture`, rồi clone template từ Test trước khi nạp fixture UAT. Đạt 45 migrations, 55 permission, 7 role, 46 dòng scope, 6 nhóm workflow, 8 membership nhóm và 8 user seed. Template có 0 HĐ. Dữ liệu UAT danh mục được nạp riêng sau seed chuẩn, chỉ vào Test. Không có migration hoặc sửa schema mới ở PO7.3.
- Dev `mini_erp`: dump logic trước và sau trùng byte, cùng SHA-256 `01e9f03de30f0176ff15c8b4c70038b343e4a6accebb1eae03f9ae4ccdbbd364`. Checksum hai file trong `.local/dossiers` giống nhau. Volume Compose và DB `mini_erp_e2e` giữ nguyên.
- Smoke trên API Test cổng 3117 và Web cổng 5187 đạt. Web trả 200, tài khoản Purchasing gọi `GET /auth/me` và PO Detail đều 200, PO `DONE` có SL đặt/nhập 5/5. Test hiện giữ dữ liệu UAT phục vụ review. Template vẫn chỉ chứa seed Test. Regression API đầy đủ có cơ chế tạo lại DB Test, vì vậy không chạy lại trên môi trường vừa UAT.

#### Final UAT Chromium

Viewport 1366×768. Tất cả thao tác tạo, gửi, duyệt, tiếp nhận và xác nhận các chứng từ trong chuỗi được thực hiện qua UI. Tài khoản dùng theo seed Test, không chỉnh grant. Tài khoản xử lý `approver` của fixture có quyền quản trị và được dùng cho các bước duyệt PO/ĐNNK/PNK/PXK và lưu hồ sơ, không dùng thay cho người tạo PO, Sales, Purchasing, PM hay Kho.

| Bước | Kết quả quan sát |
|---|---|
| `SC-2026-000001` → `PR-2026-000001` | Sales tạo và chốt HĐ có file, gán PM và tạo PR từ HĐ. Trưởng Sales duyệt, Purchasing tiếp nhận PR. PR `DONE`, NCC gốc trống, SL 5. [Nhu cầu mua](../screenshots/po7/01-pr-done-without-supplier.png) |
| `PO-2026-000001` | Purchasing chỉ định `NCC-Q7`, lập PO từ dòng PR, gửi duyệt và tự xác nhận sau khi `approver` duyệt. PO `DONE`, SL đặt 5, còn được đặt 0. [PO Hoàn tất](../screenshots/po7/02-po-done.png) |
| `GRR-2026-000001` → `GR-2026-000001` | Kho chọn PO Hoàn tất, mã chính `Q7-NET`, kho HCM, SL 5. Duyệt ĐNNK và PNK. PO báo nhập đủ; dòng PO đã nhập 5, còn nhập 0. [Nguồn ĐNNK](../screenshots/po7/03-grr-source-po-done.png) · [Tiến độ PO](../screenshots/po7/04-po-received.png) |
| `GIR-2026-000001` → `GI-2026-000001` | PM chọn đúng HĐ, PR, mã thực tế và lượng nhập tham khảo 5. Kho duyệt ĐNXK, lập PXK xuất 3 từ lô `GR-2026-000001`. Sau duyệt PXK, tồn HCM là 2 và giữ chỗ 0. Truy vấn đối chiếu nối đúng cùng ID dòng PR qua PO, PNK, lô và ĐNXK, với phân bổ xuất 3. [Nguồn ĐNXK](../screenshots/po7/05-gir-pr-source.png) · [PXK và lô](../screenshots/po7/06-gi-approved-lot.png) · [Tồn sau xuất](../screenshots/po7/08-inventory-after-issue.png) |
| Hồ sơ PO | `approver` tải lên và lưu file bổ sung sau `DONE` qua UI. Purchasing tải được file PDF từ PO. PR nguồn không hiển thị file này. Sales không có `PO.VIEW` mở URL trực tiếp bị chặn tại UI và tải file qua API trả 403. [Hồ sơ với quyền đọc](../screenshots/po7/07-po-dossier-reader.png) |

**Regression và giới hạn.** Giữ kết quả PO7.2 đã ACCEPTED: API 386/386, web 239/239, build và typecheck đạt. Chromium bổ sung một chuỗi hàng bán một mã chính, không SN. Các ca nhiều mã thực tế, mã tạm, SN, đồng thời và rollback dùng bằng chứng PO5/PO7.2. Phát hiện mức thấp: câu hướng dẫn khi danh sách ĐNNK trống còn ghi “PO đã duyệt”; form tạo, điều kiện nguồn và kết quả thực tế đều theo PO Hoàn tất. Một số nhãn danh mục UAT bị thay dấu bằng dấu hỏi khi nạp fixture qua terminal; dữ liệu số, mã và các bước nghiệp vụ vẫn kiểm chứng được. Không có thay đổi UI/runtime ở PO7.3. Cảnh báo bundle web và giới hạn parser SQL của Graphify đã ghi ở PO7.2.

#### Bằng chứng và phạm vi Pull Request đề xuất

- Bộ nghiệm thu PO6 chính thức ở [`final/`](../screenshots/po6.2b/final/) và [`general-layout/`](../screenshots/po6.2b/general-layout/), tất cả đã có trong Git. So ảnh và checksum bảy ảnh rời: không có bản trùng byte. Sáu ảnh là bản trung gian có nội dung đã được bao phủ, đã chuyển nguyên file sang thư mục lưu trữ ngoài repo. [Ảnh SL còn được đặt](../screenshots/po6.2b/09-purchase-needs-remaining.png) có nội dung bổ sung và được đưa vào Git cùng tám ảnh UAT PO7. Backup, kho hồ sơ, dữ liệu Test và output Graphify nằm ngoài commit.
- Đã rà diff từ `main` qua các nhóm foundation, allocation và thương mại, Danh sách hàng cần mua, workflow/scope, mã và tích hợp kho, hồ sơ/UI, tài liệu và test. Sáu migration PO áp dụng trong lần dựng Test rỗng. `git diff --check main...HEAD` đạt sau khi chuẩn hóa kết thúc dòng của `.graphifyignore`. `graphify update .` chạy AST cục bộ, topology không đổi.
- **Tiêu đề PR đề xuất:** Hoàn thiện Đơn đặt hàng (PO), workflow và tích hợp nhập/xuất kho.
- **Nội dung PR đề xuất:** PO1–PO6 triển khai nguồn PR, quản lý phân bổ, NCC, thương mại, workflow và Data Scope, mã thực tế, hồ sơ độc lập và tích hợp kho theo đặc tả BA. PO7 đồng bộ tài liệu, sửa lỗi hồi quy fixture/thông báo PR, chạy 386 test API và 239 test web, reset riêng Test và nghiệm thu Chromium xuyên chuỗi. Dev giữ nguyên. Phân công lập ĐNNK ngoài phạm vi.
- **Trạng thái:** BA đã nghiệm thu phạm vi PO0–PO7. Đóng nghiệp vụ và nghiệm thu độc lập với quyết định merge Pull Request.

#### Quyết định BA Final Acceptance

BA chấp nhận PO7.1, PO7.2 và PO7.3, đóng PO7 và toàn bộ phạm vi PO0–PO7 tại baseline `d47b1ac`. Kết quả nghiệm thu gồm 386/386 test API trên 30 suite, 239/239 test web trên 31 suite, 45 migrations từ DB rỗng, một lần Clean Reset Q7 trên Test và diễn tập khôi phục DB cùng hồ sơ. Bằng chứng bảo toàn Dev, Chromium xuyên chuỗi, quản lý hồ sơ sau DONE và quyền tải file nằm tại các mục trên. Các ca nhiều mã thực tế, mã tạm, SN, đồng thời và rollback dùng bằng chứng PO5 và PO7.2. Giữ bộ chứng từ UAT tại Test phục vụ BA review.

| Nội dung chuyển tiếp | Nơi theo dõi |
|---|---|
| Hướng dẫn danh sách ĐNNK trống ghi “PO đã duyệt” | Backlog nhập kho. Điều kiện nguồn đúng là PO `DONE` |
| Phân công nghiệp vụ lập ĐNNK | Giai đoạn nhập kho, dùng authorization hiện hành |
| Nhãn danh mục fixture bị lỗi dấu | Technical debt kiểm thử về mã hóa khi nạp dữ liệu fixture |
| Cảnh báo chunk Vite và giới hạn picker/filter tại PO6.2b | Giới hạn đã được BA chấp nhận, không chặn nghiệm thu PO |

## COM1 — Common Architecture & Compliance

- [COM1.1 Audit](com1-1-common-architecture-compliance-audit.md): Common component đủ dùng; thiếu điều phối validation dẫn đến COMMON-VAL-01 (PXK/ĐNXK).
- COM1.2: BA chọn A cho BA-Q1 (hook tối thiểu) và BA-Q2 (ĐNXK không disable theo validation).
- [COM1.3](com1-3-common-validation-implementation.md): `useActionValidation` + ĐNXK/PXK tuân thủ FE-VALIDATION-001; Validation Contract Quality Gate (COMMON-UI-CHECKLIST-001 4a). BA nghiệm thu: UAT 4/4 PASS. F-07 NOT A DEFECT; F-06 giữ nguyên. Còn lại: footer/action availability (F-04, F-05, F-12) → COM3; list HĐ/PR (F-10) → COM2/COM3; lỗi backend gắn trường PO/ĐNNK/ĐNXK deferred (P3); editor khác chuyển dần.
- [COM2.1 Audit](com2-1-common-list-filter-toolbar-audit.md): Common List đủ dùng; ba thế hệ list cùng tồn tại; ĐNXK là list duy nhất lọc/phân trang ở client (F2-01). COM2.2: BA chốt BA-Q1…Q5 (audit §10).
- [COM2.3](com2-3-common-list-filter-toolbar-implementation.md): COMMON-LIST-003; `useListParams` (`get` có tập hợp lệ, `sortModel` ổn định, `filtered`, `refresh`); HĐ/PR chuyển sang hook chung (phần URL/toolbar của F-10); ĐNXK server list; label phía trên; list chứng từ `fill`. **BA ACCEPTED, pending merge** (Architecture/UI-UX Review PASS, BA UAT 5/5, Final UAT 2/2). Final follow-up: `StatusFilterSelect` cho 7 list chứng từ (UAT-F01); popup chọn nhiều kho PXK xác minh không regression (UAT-F03). Còn lại → COM3: menu dòng HĐ/PR, action availability, điều hướng footer chứng từ theo Create/Edit/View (UAT-F02); Danh mục/Admin sang hook chung deferred.

## COM3 — Common Action Availability

- [COM3.1 Audit](com3-1-common-action-availability-audit.md) (baseline `f5cf45c`, chỉ tài liệu): 11 finding C3-01…C3-11 — footer View không có điều hướng (UAT-F02); PR/HĐ thiếu Hủy bỏ (F-12); thứ tự nhóm workflow và nút chính chưa chuẩn (F-04/F-05); hai chính sách ẩn/disabled ở Detail; availability Detail PR/PO/ĐNNK/ĐNXK tính ở client, lệch cờ List; List PR thiếu cột Thao tác, List HĐ ẩn cột và sticky Trạng thái (B21); Hủy PR Nháp không lý do (B22). BA ACCEPTED.
- [COM3.2](com3-2-ba-decisions-implementation-plan.md): BA chốt BA-C3-01…08 — footer Hủy bỏ/Quay lại và bốn nhóm thứ tự (COMMON-DOC-FOOTER-001), semantic action và tối đa một nút chính (COMMON-ACTION-STYLE-001), availability từ backend, disabled + lý do khi bị chặn nghiệp vụ (COMMON-ACTION-AVAIL-001), PXK mở thẳng Edit, menu HĐ (Xem · Tạo ĐNXK · Hủy), Hủy PR luôn cần lý do (B22, 03 §6, ADR-0015), List PR/PXK Thu hồi/Hủy. Acceptance 05 C3-AC01…11. Kế hoạch COM3.3 một PR; còn BA-C3-09…11. Chờ BA review.
- [COM3.3](com3-3-common-action-availability-implementation.md): triển khai BA-C3-01…11 — `DocumentFooter`, availability từ backend cho 7 chứng từ, menu dòng HĐ/PR/PXK, B22. Verified: test targeted, browser 1366×768, PXK 3.000 SN không hồi quy so với baseline, review độc lập.  Final review: PXK Gửi duyệt NOT A DEFECT; ĐNXK lý do Hoàn thành PASS; C3-AC01…13 PASS. **BA APPROVED — COM3 đóng.**
- **Pre-PROD UI Follow-up (BA APPROVED, checkpoint riêng sau khi COM3 merge và main CI PASS)** — [triển khai](pre-prod-ui-followup.md): UI-F01 (PXK fill ở tab Chi tiết, `DataTable fill`, bỏ `maxHeight` cố định) và UI-F02 (key chung `doc.save` "Lưu"/"Save" cho 7 chứng từ). UI-F03 (token `bottomBar` căn viền footer chứng từ với thanh thu gọn sidebar). Verified browser 1366/1920, test targeted. **BA APPROVED** — rủi ro chấp nhận: không benchmark lại 3.000 SN, không kiểm 600–900 px/cảm ứng, không chụp footer 4 chứng từ còn lại, thanh sidebar List +12px.
  - *PXK SN Table Layout:* chiều cao bảng SN thích ứng không gian khả dụng, phân trang luôn tiếp cận được, không bị sticky footer che; ưu tiên Common layout (FRONTEND Layout và cuộn); kiểm dữ liệu ít/lớn ở 1366×768 và 1920×1080; không đổi nghiệp vụ phân bổ SN, giữ chỗ, xuất kho.
  - *Common Save Action Label:* thống nhất nhãn "Lưu" cho cả 7 chứng từ (gồm PR, HĐ); cập nhật canonical FRONTEND.md; nhất quán VI/EN và test; không đổi semantics/hành vi lưu.

## PROD5 — PROD Readiness Review

- [PROD5 Readiness Review](prod5-readiness-review.md) (release `ccf7780`, rehearsal `8905623`; upgrade path đã rehearsal ở INV5.6 `a7b8ff3`; chỉ tài liệu): **CONDITIONAL GO** cho bước chuẩn bị deployment. Blocker: B-01 image GHCR cho `ccf7780` (CI đã PASS); B-02 preflight chỉ đọc PROD (SHA đang chạy, gate dữ liệu INV5.6 §4); B-03 rehearsal lại backup/restore vì `restore.sh` đã đổi; B-04 runbook release ghi cách chạy `seed --production` với admin có sẵn. Rủi ro chờ PO: `seed-grr-uat.js` còn trong API image (R-01), RAM VPS chung chưa đo/chưa `mem_limit` (R-02), `prod3-execution.md` chứa địa chỉ VPS (R-03), monitoring (R-05). Chờ PO/BA review.
- **PROD5.1 — Readiness Closure & Release Hardening** ([PROD5 §10–11](prod5-readiness-review.md#10-quyết-định-poba-prod51)). Quyết định PO/BA: R-01 loại fixture khỏi image; R-02 chưa `mem_limit`, đo ở Preflight; R-03 giữ `prod3-execution.md` untracked; R-05 monitoring vào backlog sau go-live; R-07 bật Public Demo sau smoke PASS. Đã làm: `api.Dockerfile` xóa `database/seed-*.*` (image không còn `seed-grr-uat.js`, giữ `migrate`/`seed`/`provision-demo`); PROD2 §3 quy ước tên fixture; PROD2 §5 thủ tục seed lại khi nâng cấp; migration baseline 67 file / 66 đăng ký / 45 tại `8905623` / 21 mới; tiêu chí B-03 BR-01…10. Đính chính B-04: seed chỉ tạo ADMIN khi cả username và mã NV đều chưa có. **BA APPROVED**: R-01 CLOSED, B-04 CLOSED, migration baseline và BR-01…10 ACCEPTED. Blocker B-01/B-02/B-03 OPEN; PROD Readiness vẫn CONDITIONAL GO. Backlog sau go-live: active monitoring (R-05).
- **PROD5.2 — Smoke Test Blocker & CT1 Revision.** Điều tra smoke PROD: BLOCKER-01 (HĐ/Sales nguồn trống) **CLOSED — Expected Behavior** theo D04 (người xem thiếu quyền đọc HĐ; admin thiếu phạm vi kho). BLOCKER-02 (không có Tạo ĐNXK): implementation đúng CT1 cũ (PO done cấp PR, C45) — PR 6/10/10 chỉ đặt PO `DONE` 4/6/10. **PROD5.2a (BA chốt phương án C):** CT1 sửa đổi — GIR A/C theo từng dòng PR của PR `DONE`; hạn mức = min(SL dòng PR, SL đã đặt PO `DONE`) − GIR đang chiếm, luồng A thêm hạn mức dòng HĐ (03 §3 CT1-01…06; 01, 02, 05 C33–C34, C45–C49h, C58–C62; ADR-0012/0015; OPEN-QUESTIONS CT1). **PROD5.2b:** D1 PO-CANCEL-GIR (03 §6, `PO_IN_USE_BY_GIR`), D2 hạn mức chung theo dòng PR (CT10), D3 Duyệt kiểm lại như Gửi duyệt. Code: `ProcurementFacade.doneOrderedLines` / `lockLinesForIssue.quotaQuantity` thay `prPoDone`; bỏ `PR_NOT_PO_DONE`; quy tắc chiếm hạn mức GIR tách `outbound/gir-quota.ts` dùng chung cho Hủy PO (shortcut đọc bảng GIR như IM22). Không migration/backfill; tiến độ đặt mua PR không đổi. Verified: API 527 test PASS trên PostgreSQL tách biệt (gồm C49a PROD, C46–C49f, C58, C61, race C49g), build, web test outbound/HĐ. Chờ BA nghiệm thu.
- **PROD5.3 — Smoke Test Follow-up (chờ BA nghiệm thu).** WF-VIZ: sơ đồ Cấu hình quy trình bị gói trong điều kiện "đã chọn Chi nhánh/Nhóm kho" nên ĐNNK/PNK/ĐNXK mất sơ đồ khi thiếu master-data, và GIR/GI chưa khai báo luồng → vẽ sơ đồ độc lập với vị trí (node nhóm ghi "Cấu hình theo Chi nhánh/Nhóm kho", không gọi API) và thêm GIR (Khởi tạo → Duyệt ĐNXK), GI (Khởi tạo → Duyệt PXK). UI-F04: root cause nút 36.5px (line-height) làm footer 1+12+36.5+12 = 61.5px > `tokens.bottomBar` 61 của sidebar → footer căn giữa nội dung trong `minHeight` (py 6px). IN-F01: BA chốt → INB-DESC-01 (03 §2a, 05 I-GRR-DESC-01..03): Diễn giải tùy chọn ≤ 1.000 ký tự, không kế thừa, cột `description varchar(1000)` nullable trên `goods_receipt_requests`/`goods_receipts` (migration `InboundDescription1737244800000`, không backfill). WF-VIZ follow-up: ghi chú Nhóm kho bỏ mốc INV5.3. Independent review: 2 lỗi (Diễn giải PNK chưa lưu không chặn thao tác quy trình; ảnh ĐNXK còn ghi chú cũ) đã sửa và kiểm lại. Browser 1366×768/1920×1080, sidebar mở/thu gọn: footer và thanh sidebar cùng top, cùng 61px (kiểu cũ đo 61.3px); 7 loại có sơ đồ. Screenshot `docs/screenshots/prod5-3/`.
  - **Ghi nhận cho PROD5.4:** release có **1 migration mới** `1737244800000-InboundDescription` (thêm 2 cột nullable, `down` xóa cột) → áp dụng quy trình PROD2 §5 (stop api → backup → migrate); không cần seed lại. Rehearsal INV5.6 không bao gồm migration này. Assertion J-AU-09 (`price-authorization.int.spec.ts`) đổi sang "GoodsIssueViewPrice chạy lại đầu tiên" vì không còn là migration cuối.
- **PROD5 — CLOSED (16/12/2026).** Release `e86dd67` (#79) trên PROD. PROD5.2–5.5 BA ACCEPTED; E2E 7 chứng từ, Public Demo 9/9 và ORG-UX-01 PASS; Final Backup `20261216T081916Z` PASS. WAIVED (PO Accepted Risk): B-03, offsite backup trước cutover, PROD5.5 §6.4.3. Deferred: dữ liệu trải nghiệm có tồn (PROD5.5 §6.4.4), R-05. Xem [PROD5 Closure](prod5-closure.md).
