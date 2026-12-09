# INV2.6a — Quyền xem giá, loại mua hàng, tài chính ĐNNK và Inventory: BA Specification & Impact Analysis — CLOSED, BA ACCEPTED

**Trạng thái:** **CLOSED — BA Acceptance: PASS** (10/12/2026). PR #44, squash merge `0cd04f7`, CI main PASS. PQ01–PQ16 và IF-Q1–IF-Q6 đã chốt; không còn câu hỏi nghiệp vụ mở. Chỉ tài liệu; không đổi application code, migration, test hay môi trường.
**Baseline:** `main` `27bb429` (INV2.5 CLOSED, CI PASS). **Tiếp nối:** [INV1](inv1-inventory-specification.md), [INV2.5](inv2.5-inventory-authorization.md). **Thiết kế:** [ADR-0020](../architecture/decisions/ADR-0020-price-authorization-and-purchase-type.md).
**Thuật ngữ:** ĐNNK = GRR, PNK = GR.

## 1. Tóm tắt

- BA-IMP-01…13 và các quyết định Finalization nằm ở canonical: 03 §1f (loại mua hàng), §1g PRICE-AUTH-01…12, §2d GRR-FIN-01…09 + GRR-DOCINFO-01, GR-FIN-01, §5a INV-FIN-01…06; 04 §Quyền xem giá; 05 §I.9–§I.11; FRONTEND COMMON-PRICE-001; ADR-0020.
- Common Price Authorization xuyên suốt PR/PO/ĐNNK/PNK/Inventory/outbound; không kế thừa hạn chế phân quyền giá của hệ thống cũ.
- Audit: Activity History PR/PO **không chứa giá** (§3.1); **chưa có** Permission Dependency trong code (§3.2); lô bị xóa khi Thu hồi PNK (§3.3).

## 2. Quyết định BA đã chốt

| Quyết định | Nội dung tóm tắt | Canonical |
|---|---|---|
| BA-IMP-01, 13 | Loại mua hàng trên PO; PO hiện hữu → `DOMESTIC` | 03 PURCHASE-TYPE-01…06; ADR-0020 §9; 05 I-PT-* |
| BA-IMP-02 | Trách nhiệm PO/ĐNNK/PNK | 03 GRR-FIN-01, GR-FIN-01 |
| BA-IMP-03…07, 12 | VIEW_PRICE theo loại, không scope, không EDIT_PRICE, phạm vi, giai đoạn, mặc định | 03 PRICE-AUTH-01…12; 04 |
| PQ01 | Không tạo `SALES_CONTRACT.VIEW_PRICE` | PRICE-AUTH-01; 04; I-PRC-11 |
| PQ02 | `DIRECTOR` là role tùy chỉnh, Admin cấp thủ công | 04; §7 P6 |
| PQ03, PQ13 | `PR.CREATE`→`PR.VIEW_PRICE`, `PO.CREATE`→`PO.VIEW_PRICE`; GRR/GR.CREATE không phụ thuộc | PRICE-AUTH-09; ADR-0020 §6; I-PRC-05, 06 |
| PQ04 | Giá kế thừa tại chứng từ đích theo `VIEW_PRICE` của chứng từ đích | PRICE-AUTH-03; ADR-0020 §3; I-PRC-04, 10 |
| PQ05 | Hóa đơn, tờ khai, loại mua hàng, lý do không tờ khai: dữ liệu nghiệp vụ | PRICE-AUTH-04; GRR-DOCINFO-01; I-GRF-23 |
| PQ06, PQ07 | Giá trị nhập hàng tham khảo = quy đổi + thuế NK; tổng gồm thuế = + VAT; làm tròn theo dòng | GRR-FIN-05; I-GRF-03 |
| PQ08 | Reset thuế về null khi đổi số lượng/dòng/tỷ giá; backend thực thi | GRR-FIN-08; I-GRF-16, 18…20 |
| PQ09 | VAT trong nước mặc định PO, sửa được tại ĐNNK, không ghi ngược PO | GRR-FIN-03; I-GRF-01, 22 |
| PQ10 | Trạng thái hoàn thiện cho người không xem giá; tính, không lưu | PRICE-AUTH-11; I-GRF-21 |
| PQ11 | Hóa đơn/tờ khai bắt buộc khi Gửi; tài chính đủ khi Duyệt; người duyệt sửa + duyệt một transaction | GRR-FIN-06, 07; I-GRF-05…10 |
| PQ12 | Giữ mức Activity History, không field-level audit | PRICE-AUTH-06; §3.1; I-PRC-09 |
| PQ14, IF-Q1…Q6 | Inventory Finance | 03 INV-FIN-01…06; §6; I-IVF-* |
| PQ15 | Migration cấp `PR/PO.VIEW_PRICE` cho mọi role nắm CREATE tương ứng, kể cả tùy chỉnh; additive, idempotent, không đổi scope, có báo cáo; dependency = validation dùng chung | PRICE-AUTH-09; 04; ADR-0020 §6; §7 P2; I-PRC-05, 06, 11 |
| PQ16 | Mẫu số đơn giá nhập kho = số lượng dòng ĐNNK = số lượng dòng PNK (một PNK không Hủy mỗi ĐNNK, không nhập từng phần) | INV-FIN-01; ADR-0020 §13; I-IVF-01 |
| Approval Finance | Người duyệt được giao có `GRR.VIEW_PRICE` sửa thuế suất GTGT trong nước khi Duyệt, cùng transaction | GRR-FIN-07; I-GRF-22 |

**Superseded trong lần này:** `SALES_CONTRACT.VIEW_PRICE` và cột HĐ trong ma trận; "PO.VIEW_PRICE không cho xem giá PR"; "Activity History che giá trị trước/sau"; "người lập PR/PO không có VIEW_PRICE"; "thuế suất trong nước không sửa"; "ngoại lệ người duyệt chỉ cho `IMPORT`"; phương án/câu hỏi IF chưa chốt.

## 3. Audit (đọc source, không chạy)

### 3.1 Audit Activity History PR/PO

| Hạng mục | Kết quả |
|---|---|
| Nơi ghi | `approval_histories` qua `appendActivity` (`document-records.ts`) / `wf.record` |
| Action PR | SUBMIT/RESUBMIT, APPROVE, REJECT, RECALL, CANCEL, EDIT, REASSIGN, CHANGE_PRODUCT (+ bước tiếp nhận) |
| Action PO | SUBMIT/RESUBMIT, APPROVE, REJECT, RECALL, CANCEL, CONFIRM_ORDER, REASSIGN, EDIT, CHANGE_PRODUCT |
| Metadata | `confirmerRole`; `products` (mã, tên, hãng, ĐVT, lý do đổi mã — `poProductSnapshots`) khi CONFIRM_ORDER/CANCEL; `from/to` người khi REASSIGN; `productChange.before/after` (snapshot Product) khi CHANGE_PRODUCT. **Không có** đơn giá, thuế, tỷ giá, tổng |
| Mức ghi nhận | Hành động + trạng thái + vòng + lý do; EDIT không ghi diff trường |
| API đọc | PR: `prHistoryEntry` chỉ trả metadata của REASSIGN. PO: `documentPage` trả metadata thô — hiện an toàn vì không chứa giá |
| Đường lộ giá khác | Ghi chú và hồ sơ (người dùng tự nhập; BA chấp nhận, PRICE-AUTH-07); `po_notifications` chỉ có action/round/reason |
| Đối ứng tối thiểu tại Common | Không cần che khi đọc. INV2.6b thêm 1 test regression (I-PRC-09) khẳng định metadata PR/PO không chứa khóa giá; quy tắc PRICE-AUTH-06 cho thay đổi sau |

### 3.2 Permission Dependency

Không có cơ chế chung: các phụ thuộc hiện chỉ là quy ước gom grant trong migration (ví dụ `INBOUND_DEFAULTS` ở `1735862400000-InventoryAuthorization`). Role Management đã có khối kiểm khi lưu (`UNKNOWN_PERMISSION`, `SCOPE_REQUIRED`… trong `role-admin.ts`) → nơi tự nhiên cho `PERMISSION_DEPENDENCY_MISSING`. Khả thi, nhỏ: một hằng phụ thuộc + kiểm khi lưu + guard thao tác PR/PO (ADR-0020 §6). Role tùy chỉnh được migration bổ sung VIEW_PRICE (PQ15); không dependency engine, không bảng cấu hình.

### 3.3 Price inheritance và lifecycle lô

- Kế thừa giá PO: dòng PO mới mặc định đơn giá PR (`po-commercial.ts`), sửa giữ giá khi vắng (`COALESCE`). Với PRICE-AUTH-09, người lập PR/PO luôn có VIEW_PRICE nên PQ03/PQ13 cũ không còn xảy ra.
- Lô: `inventory_lots.goods_receipt_line_id` UNIQUE; Thu hồi PNK `DELETE FROM inventory_lots` (`inventory.service.ts`). Chuỗi lô → dòng PNK → dòng ĐNNK → dòng PO đủ để tính INV-FIN-01 khi đọc; ĐNNK khóa khi còn PNK chưa Hủy (GRR-WF-04) và PO `DONE` bất biến nên giá lô ổn định. Khả thi, không cần snapshot (IF-Q6).
- **Đính chính (PQ16):** nhận định trước "một dòng ĐNNK có thể nhận qua nhiều PNK" là **sai**. Canonical GR-01 và implementation (`uq_goods_receipts_active_grr` partial unique index trong `1731542400000-InboundChain`; kiểm `approval_status <> 'CANCELED'` khi tạo PNK trong `inbound.service.ts`) bảo đảm một ĐNNK tối đa một PNK không Hủy, PNK kế thừa toàn bộ dòng và số lượng.

### 3.4 Hiện trạng dữ liệu

| Đối tượng | Trường tài chính | Ghi chú |
|---|---|---|
| HĐ | **Không có** | Không tạo quyền giá (PQ01) |
| PR | Header tiền tệ, tỷ giá; dòng `unit_price`, `tax_rate_id`, `tax_rate` | Tổng bằng `documentLineMoneySql` |
| PO | Header `currency_*`, `exchange_rate`, `exchange_rate_source`; dòng `unit_price`, `tax_rate_id`, `tax_rate` | List trả `subtotal/taxTotal/total`; chi tiết trả `approvedUnitPrice` của PR |
| ĐNNK, PNK, lô, giao dịch | **Không có** | Thêm ở 2.6d (ĐNNK); PNK/lô đọc qua chuỗi nguồn |
| Role code | `ADMIN`, `SALES`, `SALES_HEAD`, `PM`, `PM_HEAD`, `PURCHASING`, `WAREHOUSE_MANAGER`, `WAREHOUSE_STAFF`, `CHIEF_ACCOUNTANT`, `COO` | `DIRECTOR` chỉ ở Public Demo (PROD4) |
| Precision | `DOCUMENT_MONEY_PRECISION` đơn giá 4, tỷ giá 8, thuế suất 2 | VND 0 chữ số |

## 4. Impact analysis

| Khu vực | Ảnh hưởng | Checkpoint |
|---|---|---|
| Database | 4 permission (`PR/PO/GRR/GR.VIEW_PRICE`) + grant; `INVENTORY.VIEW_PRICE` ở INV3; `purchase_orders.purchase_type`; cột tài chính/hóa đơn/tờ khai trên ĐNNK, `import_duty_amount`, `tax_rate` trên dòng ĐNNK. Không cột ở PNK, lô, giao dịch; không cột trạng thái hoàn thiện | 2.6b, 2.6d, INV3 |
| Authorization | Helper `canViewPrice`; Permission Dependency (Role Management + guard PR/PO) | 2.6b |
| DTO, serializer | Bỏ khóa giá theo quyền chứng từ đích; 403/400 khi gửi trường không được sửa; flags `canViewPrice`, `canEditFinance`, `financeComplete` | 2.6b, 2.6d |
| Tính toán | Dùng lại `documentLineMoneySql`; quy đổi VND theo dòng; reset GRR-FIN-08 | 2.6d |
| Sort/filter/search | Whitelist sort PO/PR bỏ cột tổng khi thiếu quyền | 2.6b |
| Activity History | Không đổi; thêm test regression | 2.6b |
| Common UI | Layout nghiệp vụ/tài chính 70:30, ẩn vùng tài chính, `DocumentTotals`, dialog Duyệt | 2.6b, 2.6d |
| HĐ | Không đổi | — |
| PR, PO đã nghiệm thu | Che giá; PO thêm loại mua hàng; workflow, hạn mức, PO ≤ PR giữ nguyên | 2.6b, 2.6d |
| ĐNNK | Vùng Hóa đơn/Tờ khai, vùng Tài chính, Duyệt kèm tài chính, reset | 2.6d |
| PNK | Kế thừa chỉ đọc theo `GR.VIEW_PRICE` | 2.7 |
| Inventory, Traceability | Read model giá lô, `INVENTORY.VIEW_PRICE` | INV3 |
| Role tùy chỉnh | Migration bổ sung `PR/PO.VIEW_PRICE` cho role nắm CREATE (PQ15); `DIRECTOR` vẫn cấp thủ công các quyền còn lại | 2.6b |
| Public Demo | `demo.director` mất giá đến khi Admin cấp quyền | 2.6b |
| Test | Giữ so sánh giá với user có quyền; thêm ca thiếu quyền; fixture Test cấp grant theo 04 | mọi checkpoint |

### 4.1 Người có quyền tạo nhưng không có VIEW_PRICE

| Chứng từ | Khả năng | Hành vi |
|---|---|---|
| PR, PO | Không thể (PRICE-AUTH-09) | Role Management từ chối; guard 403 với role cũ |
| ĐNNK | Có thể (role tùy chỉnh) | Lập/Gửi được; tài chính kế thừa PO, người duyệt có quyền hoàn thiện; reset vẫn chạy |
| PNK | Có: `WAREHOUSE_STAFF` | Không ảnh hưởng: PNK không có trường tài chính ghi được |

### 4.2 Dữ liệu bắt buộc theo bước ĐNNK

| | Lưu Nháp | Gửi duyệt | Duyệt |
|---|---|---|---|
| Quy tắc INV1/2.6 | 03 §2a | 03 §2a | 03 §2a |
| Hóa đơn/tờ khai (GRR-DOCINFO-01) | Không | **Bắt buộc** | Kiểm lại |
| Tài chính (GRR-FIN-06) | Không | Không | **Bắt buộc đầy đủ** |

### 4.3 Chống mất giá

1. Vắng trường giá = giữ nguyên (PO `COALESCE`; PR lưu toàn chứng từ: dòng giữ ID giữ giá, rà ở 2.6b).
2. Trường giá không được sửa → từ chối, không ghi.
3. Frontend không gửi trường giá khi không render.
4. Reset GRR-FIN-08 là quy tắc nghiệp vụ, không phải mất giá: về null, buộc khai lại trước Duyệt.

## 5. Giữ nguyên quyết định INV2.6 hiện hữu

Không thay đổi: luồng Danh sách ĐNNK → danh sách PO → Create ĐNNK riêng (02 §A.5a, I-GRR-18…20); PO nguồn `DONE` + `PO.VIEW` + scope; kho nhập tại header; số lượng mặc định Còn được lập; GRR-LIMIT-01; ứng viên theo Chi nhánh; Common Document/Dossier/History/Notes/Notifications; Authorization INV2.5; Thu hồi và chỉ ghi tồn khi PNK Đã duyệt cuối. Ngoại lệ duy nhất: người duyệt ĐNNK sửa trường tài chính cho phép khi Duyệt (03 §6, 04 §1).

## 6. Inventory Financial Information (đã chốt, triển khai INV3)

| Khái niệm | Định nghĩa | Phạm vi |
|---|---|---|
| Đơn giá nhập kho tham khảo của lô | (quy đổi VND + thuế NK dòng ĐNNK) / số lượng dòng ĐNNK (= dòng PNK, PQ16); không VAT | Có |
| Giá trị tồn tham khảo | Σ (tồn lô × đơn giá lô) trên lô thực tế | Có |
| Giá trị xuất | Theo lô thực tế xuất | Outbound |
| Giá vốn kế toán, landed cost | — | **Không** |

Mô hình: read model khi đọc (ADR-0020 §13), không snapshot, không reversal ledger. Quyền `INVENTORY.VIEW_PRICE` trong phạm vi `INVENTORY.VIEW`; Traceability hiển thị giá mỗi nút theo `VIEW_PRICE` của loại nút đó.

## 7. Migration plan (chỉ kế hoạch)

| Bước | Nội dung | Kiểm soát |
|---|---|---|
| P1 Preflight (read-only) | Đếm PO theo trạng thái; xác nhận 0 ĐNNK/PNK trên PROD (INV-Q10); liệt kê role (kể cả tùy chỉnh, `DIRECTOR`) nắm `PR.CREATE`/`PO.CREATE` và số user; xung đột mã `*.VIEW_PRICE` | Giả định sai → dừng, báo BA |
| P2 Permission (2.6b) | Thêm `PR/PO/GRR/GR.VIEW_PRICE` `supported_scopes '{}'`; ADMIN qua trigger; `INSERT … ON CONFLICT DO NOTHING` grant mặc định 04; cấp `PR/PO.VIEW_PRICE` cho **mọi** role (kể cả tùy chỉnh) nắm `PR/PO.CREATE` (PQ15); idempotent, không đổi Data Scope; tăng `roles.version` role đổi; xuất báo cáo role được bổ sung. Không thu hồi | down: xóa grant do migration thêm + permission khi không có grant ngoài bộ đó (Admin đã cấp thêm → dừng như M4); ngược lại restore M0 |
| P3 Loại mua hàng (2.6d) | `ADD COLUMN purchase_type varchar(10) NOT NULL DEFAULT 'DOMESTIC' CHECK (…)`; không chạm cột tài chính, không tăng `version` | Đối soát số PO trước = số PO `DOMESTIC` sau; checksum cột tài chính PO/PR trước = sau. down: dừng nếu có PO `IMPORT` |
| P4 Cột ĐNNK (2.6d) | Cột nullable trên `goods_receipt_requests`/dòng (ADR-0020 §10). PROD không có ĐNNK (P1); Dev/Test reset theo AGENTS.md khi BA duyệt | down: DROP khi không có ĐNNK có dữ liệu tài chính; ngược lại restore |
| P5 `INVENTORY.VIEW_PRICE` (INV3) | Permission + grant mặc định INV-FIN-03 | Như P2 |
| P6 Xác minh | I-PT-05, I-PRC-11, I-IVF-06; smoke theo role (Mua hàng thấy giá PO; Thủ kho không thấy giá PO, thấy giá ĐNNK; Sales không thấy giá PO) | — |
| P7 Bàn giao Admin | Cấp thủ công `GRR/GR/INVENTORY.VIEW_PRICE` cho `DIRECTOR` (PQ02) theo nhu cầu; đối chiếu báo cáo P2 | Checklist INV4 |

Không chạy migration DEV/PROD, không apply M2d trong phase này.

## 8. Roadmap implementation

Mỗi checkpoint một PR theo skill `feature-pr`; migration up/down/up trên Test; regression PR/PO. Gate: acceptance đạt và BA PASS.

| Checkpoint | Phạm vi | Phụ thuộc | Acceptance |
|---|---|---|---|
| **INV2.6a** (này) | Specification, audit, quyết định BA | INV2.5 | BA review |
| **INV2.6b Common Price Authorization PR/PO** | P2; helper; Permission Dependency (validation dùng chung); che giá PR/PO ở List/Detail/Lines/nhu cầu mua/sort; giá PR trên PO theo `PO.VIEW_PRICE`; chặn ghi; flags; COMMON-PRICE-001 cho PR/PO; regression I-PRC-09 | 2.5 | I-PRC-01…14, 16, 17; I-RG-01 |
| **INV2.6c GRR Common Document & Workflow** | Phạm vi INV2.6 đã chốt (INV1 §10) | 2.2, 2.4, 2.5 | I-GRR-*, I-PG-*, I-AU-03 |
| **INV2.6d Purchase Type & GRR Finance** | P3, P4; loại mua hàng trên PO; vùng Hóa đơn/Tờ khai/Tài chính ĐNNK; Duyệt kèm tài chính; reset; `GRR.VIEW_PRICE` | 2.6b, 2.6c | I-PT-*, I-GRF-01…14, 16, 18…23 |
| **INV2.7 GR** | Phạm vi đã chốt + GR-FIN-01 | 2.6d | I-GR-*, I-GRF-15 |
| **INV3 Inventory, Transactions, SN, Traceability** | + INV-FIN, P5 | 2.7 | I-INV-*, I-TR-*, I-PRC-15, I-IVF-* |

## 9. Acceptance coverage

| Yêu cầu | Ca |
|---|---|
| VIEW_PRICE theo loại, không scope, không mở quyền đọc, không HĐ | I-PRC-03, 11, 12, 13 |
| Giá kế thừa theo chứng từ đích | I-PRC-04, 10 |
| Phạm vi List/View/Picker/API/Sort/Print/Trace | I-PRC-01, 02, 15 |
| Permission Dependency | I-PRC-05, 06 |
| Không mất giá; reject trường không được sửa | I-PRC-07, 16, I-GRF-04 |
| Activity History | I-PRC-09 |
| UI ẩn vùng tài chính | I-PRC-17 |
| Default/custom roles, Public Demo | I-PRC-08, 11, 14 |
| Loại mua hàng, migration PO | I-PT-01…05 |
| Tài chính trong nước/nhập khẩu, công thức, null ≠ 0 | I-GRF-01…03, 22 |
| Duyệt kèm tài chính; chặn khi thiếu | I-GRF-05…10 |
| Reset (PQ08) | I-GRF-16, 18, 19, 20 |
| Trạng thái hoàn thiện (PQ10) | I-GRF-21 |
| Hóa đơn/tờ khai là dữ liệu nghiệp vụ | I-GRF-12…14, 23 |
| Sai sót sau duyệt; PNK kế thừa | I-GRF-11, 15 |
| Inventory Finance | I-IVF-01…06 |
| Regression | I-GRF-17, I-RG-01 |

## 10. Tài liệu thay đổi

| Tài liệu | Thay đổi |
|---|---|
| [03](../03-BUSINESS-RULES.md) | §1f, §1g PRICE-AUTH-01…12, §2d GRR-FIN-01…09, GRR-DOCINFO-01, GR-FIN-01, §5a INV-FIN-01…06, ngoại lệ §6 |
| [04](../04-PERMISSIONS.md) | §1 ngoại lệ; §Quyền xem giá (bỏ HĐ, thêm Inventory, phụ thuộc, `DIRECTOR`) |
| [02](../02-BUSINESS-FLOWS.md) | §A.4, §A.5b |
| [05](../05-ACCEPTANCE-TESTS.md) | §I.9, §I.10, §I.11 |
| [FRONTEND](../architecture/FRONTEND.md) | COMMON-PRICE-001 (70:30, ẩn vùng tài chính); INV-UI-001 |
| [OPEN-QUESTIONS](../architecture/OPEN-QUESTIONS.md) | PQ01–PQ16, IF-Q đã chốt; không còn câu mở |
| [ADR-0020](../architecture/decisions/ADR-0020-price-authorization-and-purchase-type.md) | Accepted về nghiệp vụ |
| [INV1 §10](inv1-inventory-specification.md#10-roadmap) | Roadmap 2.6a–2.6d, 2.7, INV3 |

## 11. Verification

`git diff --check` và kiểm tra tham chiếu trên toàn bộ thay đổi `docs/`. Không chạy runtime, không truy cập DB.
