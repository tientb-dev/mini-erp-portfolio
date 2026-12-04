# PO0 — Gap Analysis: Purchase Order

**Trạng thái: ACCEPTED / CLOSED** (BA review 2026-12-04). Căn cứ: [po0-ba-specification.md](po0-ba-specification.md), source `main` @ `233b682`. Triển khai trên branch `feat/po-purchase-order`, mỗi phase một commit, dừng BA review sau từng phase.

Phân loại: **KEEP** giữ · **MODIFY** sửa · **NEW** thêm · **REMOVE** bỏ · **DEFER** ngoài phạm vi. Cột *Phase* chỉ nơi xử lý; **PO1 ✔** là đã làm.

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

## 4. PO1 đã triển khai

**Migration** `PurchaseOrderFoundation1734825600000` (chặn chạy khi đã có PO, theo Q7; có `down`):
- `payment_terms`, `delivery_locations` (code, name, description, is_active).
- `purchase_orders`: `supplier_name`, `owner_org_unit_id`, `order_date` (mặc định hôm nay), `expected_delivery_date`, nhóm tiền tệ/tỷ giá (0 hoặc đủ 5 cột, như PR), điều khoản/địa điểm + snapshot tên, `supplier_contract_number`, `supplier_contact`, `description`.
- `purchase_order_lines`: `order_description`, `unit_price`, `tax_rate_id`, `tax_rate`, `replacement_product_id` + `replacement_reason` (đi cùng nhau, lý do không rỗng), UNIQUE (PO, dòng PR).
- `purchase_requisition_line_products`: mapping mã chính theo dòng PR (lý do, nguồn PO/GRR, người, thời điểm).
- Permission: scope cho `PO.VIEW/CREATE/APPROVE`; thêm `PO.REASSIGN`, `PO.DOSSIER_MANAGE`, `PO.CONFIGURE`; scope mặc định cho role seed PURCHASING, WAREHOUSE_MANAGER.

Cột thương mại để nullable ở PO1 (Nháp được thiếu); PO2 ghi khi lưu, PO4 bắt buộc khi gửi duyệt. Mã hàng trên dòng PO **suy ra**, không snapshot.

**Code:** `PO_SOURCE` + kiểm tra scope tại mọi endpoint PO; tạo PO gán owner unit và snapshot tên NCC; API và trang danh mục cho 2 Master Data mới.

## 5. Ảnh hưởng chuỗi chứng từ

| Điểm | Hiện tại | Đích | Phase |
|---|---|---|---|
| PR hủy | Chặn khi có PO `<> CANCELED` | Giữ | — |
| `PO done` | Σ PO `APPROVED`, chỉ dòng mã chính | Σ PO `DONE`, mọi dòng (Q1, Q2) | PO4 |
| GRR | Nguồn PO `APPROVED`; mã từ `prl.product_id` | Nguồn PO `DONE`; mã thực tế dòng PO; bắt buộc mã chính | PO4/PO5 |
| GR / lô | Lô ghi `product_id` + `purchase_requisition_line_id` | Không đổi; chỉ nguồn mã | PO5 |
| GIR A/C | Mã từ dòng PR; mỗi dòng PR tối đa một lần/GIR (CT10) | Nhiều mã trên một dòng PR (Q-PO1-1) | PO5 |
| GI | Lô theo (mã, dòng PR) | Giữ | — |

## 6. Rủi ro

| # | Rủi ro | Xử lý |
|---|---|---|
| R1 | Lỗi quyền đọc PO | **Đã xử lý PO1** |
| R2 | Công thức SL đã phân bổ ở nhiều nơi lệch nhau | PO2: một helper, test đồng thời |
| R3 | Đổi `APPROVED` → `DONE` làm vỡ GRR, `PO done`, seed, test | PO4: grep toàn bộ, không giữ hai trạng thái |
| R4 | Nhiều mã trên một dòng PR làm lệch hạn mức GIR/tồn | PO5: hạn mức vẫn theo dòng PR; lô theo (mã, dòng PR) |
| R5 | Role do admin tạo đang giữ `PO.*` không có scope → mất quyền (fail-closed) sau migration | Admin cấu hình scope trước UAT (Dev hiện có `R_PURCHASING`, `R_PURCHASING_HEAD`) |
| R6 | Khi chưa đến PO2, PO tạo qua API cũ thiếu tiền tệ/giá | Chấp nhận trong branch; không merge trước PO7 |

## 7. Điểm cần BA quyết định

| # | Câu hỏi | Đề xuất |
|---|---|---|
| Q-PO1-1 | GIR A/C: dòng PR có nhiều mã thực tế → cho phép cùng dòng PR xuất hiện nhiều lần trong một GIR theo từng mã (thay CT10 "mỗi dòng PR tối đa một lần/GIR")? Hạn mức vẫn tính chung theo dòng PR | Có: duy nhất theo (dòng PR, mã); hạn mức theo dòng PR |
| Q-PO1-2 | Bỏ bắt buộc NCC khi gửi duyệt PR là thay đổi hành vi PR đã nghiệm thu: chỉ bỏ ở backend + form PR, giữ kiểm tra NCC–hãng khi có chọn? | Có |
| Q-PO1-3 | WAREHOUSE_MANAGER `PO.VIEW` = ALL (giữ hành vi chọn PO khi lập GRR) có đúng ý BA? | Có ở seed; khách hàng tự cấu hình theo đơn vị |

## 8. Kế hoạch triển khai

| Phase | Nội dung | Phụ thuộc | Trạng thái |
|---|---|---|---|
| **PO1** Schema & Authorization | Migration, Master Data, permission, Scope Engine PO, owner unit, xác minh §2 | — | **Done, chờ BA review** |
| **PO2** Phân bổ SL & giá | Helper SL `<> CANCELED`, giá/thuế/tiền tệ/tỷ giá, snapshot header, NCC readonly, bỏ chặn mã tạm, API lưu PO mới | PO1 | |
| **PO3** Danh sách hàng cần mua | PR không NCC (Q-PO1-2), chỉ định NCC, màn hình nhóm, Tạo PO theo nhóm | PO2 | |
| **PO4** Workflow | 4 trạng thái, round, `PO_APPROVE`, reassign, xác nhận, thu hồi/hủy, notification; GRR và `PO done` theo DONE; bắt buộc trường khi gửi duyệt | PO2 | |
| **PO5** Mã hàng | Common Change Product, mapping/thay thế, khóa ràng buộc, GRR/GR/GIR/GI theo mã thực tế (Q-PO1-1) | PO2, PO4 | |
| **PO6** UI & Hồ sơ | PO List, PO Detail Inline Editing, Common Dossier PO | PO3–PO5 | |
| **PO7** Tài liệu & nghiệm thu | 02/03/04, ADR mới, full regression, Clean Reset một lần, PR merge | PO1–PO6 | |
