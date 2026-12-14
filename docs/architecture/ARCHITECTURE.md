# Kiến trúc hệ thống

**Trạng thái.** Kiến trúc gốc được duyệt ngày 12/11/2026. Các quyết định OA3 được ghi trong ADR-0018 và hồ sơ Organization & Authorization.
Các quyết định đã chốt được ghi trong [`decisions/`](decisions/). Câu hỏi còn mở: [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md).

Căn cứ nghiệp vụ cao nhất: [`docs/01`–`05`](../). Tài liệu này không ghi đè tài liệu nghiệp vụ.

---

## Nguyên tắc kiến trúc đích

Dữ liệu thử nghiệm có vòng đời riêng. Hệ thống dùng một schema, API, mô hình permission và bộ quy tắc nghiệp vụ đích. Không xây lớp tương thích ngược, fallback, adapter, auto-mapping hoặc backfill chỉ để giữ fixture. BA có thể duyệt reset Dev/Test sau khi xác minh đích DB và storage. Dev seed dữ liệu nền và Test giữ fixture. Dữ liệu mặc định do hệ thống quy định (vai trò, nhóm ứng viên, Nhóm kho dự án) nằm trong System Seeder chuẩn (`seed.ts`), chạy cả PROD: idempotent, chỉ bổ sung khi thiếu, không ghi đè dữ liệu Admin quản lý, xung đột thì báo BA; dữ liệu demo (PCS, Chi nhánh/Kho HCM) chỉ ngoài PROD. Migration có đường rollback phù hợp. Thao tác nghiệp vụ giữ transaction, audit và ràng buộc toàn vẹn. [Runbook Clean Reset](../runbooks/oa3-migration-deployment.md)

## 1. Technology stack đã chốt — [ADR-0001](decisions/ADR-0001-technology-stack.md)

| Hạng mục | Lựa chọn |
|---|---|
| Backend | NestJS + TypeScript |
| Frontend | React + TypeScript, Vite, React Router |
| Database | PostgreSQL |
| ORM / migration | **TypeORM** — migration viết/commit thủ công, `synchronize: false` ở mọi môi trường trừ test tạm thời |
| UI | **MUI** + **MUI X Data Grid Community** |
| Server state | TanStack Query |
| Form | React Hook Form + Zod |
| API contract | OpenAPI (`@nestjs/swagger`) + **Orval** sinh client có type |
| i18n giao diện | `react-i18next` (`vi` mặc định, `en`) |
| Kiểm thử | Jest (backend), Vitest + Testing Library (frontend), Playwright (E2E), PostgreSQL thật cho integration test |
| DX | pnpm workspaces (không Nx/Turborepo), ESLint + Prettier, Docker Compose (PostgreSQL), GitHub Actions |
| Kiến trúc | Modular Monolith: 1 backend, 1 frontend, 1 database |

Không dùng: Drizzle, Ant Design, microservices, message broker, distributed transaction, Kubernetes.

Các đề xuất bổ trợ chưa bị thay đổi và vẫn áp dụng: class-validator cho DTO, `@nestjs/config` + kiểm tra env khi khởi động, `nestjs-pino`, lỗi theo RFC 9457 Problem Details với `code` nghiệp vụ, JWT access token + refresh token httpOnly cookie, mật khẩu argon2. Chưa cài git hooks.

### 1.1 Quy tắc dùng TypeORM
- Mọi thao tác ghi cần nhất quán chạy trong `dataSource.transaction(...)` / `QueryRunner`; `EntityManager` của transaction được truyền xuống facade của module khác — **không** dùng repository mặc định bên trong transaction.
- Pessimistic lock: `setLock('pessimistic_write')` (`SELECT … FOR UPDATE`) trên các dòng giới hạn, khóa theo thứ tự xác định (ví dụ theo `id` tăng dần) để tránh deadlock.
- Optimistic concurrency cho chứng từ đang sửa: cột `@VersionColumn` → trả `409 STALE_VERSION` khi dữ liệu đã cũ.
- Ràng buộc database (unique, check, FK) là lớp bảo vệ cuối, không chỉ dựa vào code.
- Thao tác đọc thông thường không cần mở transaction riêng.
- Tránh `cascade`, `eager` relation và lazy loading ngầm; truy vấn tường minh.

---

## 2. Module — [ADR-0002](decisions/ADR-0002-modular-monolith-boundaries.md)

| # | Module | Trách nhiệm |
|---|---|---|
| 1 | **Identity & Access** | User, đăng nhập, role, permission, phạm vi kho; hàm kiểm tra quyền |
| 2 | **Master Data** | Danh mục hàng hóa: mã tạm (`temporary_products`), mã chính (`products`), hãng, tiền tệ, thuế suất, đơn vị tính, khách hàng, nhà cung cấp, kho; bản dịch danh mục |
| 3 | **Sales Contracts** | HĐ (`DRAFT`/`ACTIVE`/`CANCELED`, không duyệt), dòng HĐ, Product được phép giao theo dòng HĐ (đề xuất PM, xác nhận Sales), hạn mức GIR hàng bán theo dòng HĐ; dòng vật tư chỉ gắn HĐ (ADR-0009, ADR-0010, ADR-0012) |
| 4 | **Procurement** | PR, PO; hạn mức dòng PR → dòng PO; hạn mức và tiến độ nhập trên dòng PO |
| 5 | **Inbound** | GRR, GR, chi tiết GR; một GR chưa Hủy cho mỗi GRR |
| 6 | **Outbound** | GIR theo PR (A hàng bán / C vật tư) thuộc Nhóm kho; GI thuộc một kho vật lý của Nhóm kho; hạn mức dòng GIR → dòng GI trên mọi kho; hoàn thành xuất (`COMPLETED`) (ADR-0010, ADR-0021). *Superseded:* `AVAILABLE_STOCK`, bốn luồng (OA6.3b), GIR một kho (INV5.1) |
| 7 | **Inventory** | Số dư Kho + PN, giữ chỗ, SN, lịch sử biến động, lịch sử SN |
| 8 | **Workflow & Notifications** | Vòng đời `approval_status` (một cấp mặc định; ngoại lệ PR, PO, PNK; GIR `AVAILABLE_STOCK` hai bước đã gỡ OA6.3b), người duyệt mặc định/được chỉ định, lý do, ghi chú, đính kèm, cấp `document_number` (ADR-0011), thông báo trong ứng dụng |

### 2.1 Phụ thuộc cho phép (không vòng lặp)

```
Inbound ──► Procurement ──► Sales Contracts ◄── Outbound
   │                                              │
   └──────────────► Inventory ◄───────────────────┘
        (mọi module) ──► Workflow & Notifications, Master Data, Identity & Access
```

- Mỗi module export **một facade service**; repository và service nội bộ không export.
- Inventory không import Inbound/Outbound; nhận tham chiếu chứng từ nguồn dưới dạng giá trị (loại chứng từ + id dòng).
- Workflow không biết chi tiết chứng từ; module sở hữu chứng từ tự kiểm tra điều kiện Thu hồi/Hủy.
- Gọi đồng bộ trong cùng tiến trình. Không event bus, không outbox trong MVP.
- Ranh giới được kiểm soát bằng ESLint (`import/no-restricted-paths` hoặc tương đương) khi scaffold.
- **Kiểm tra "đã được tham chiếu" ở module nền tảng** (khóa nội dung HĐ, điều kiện Hủy HĐ — Sales Contracts; khóa mã/tên/UoM/`is_serial_tracked` Product — Master Data) không được import ngược Procurement/Inbound/Outbound. Dùng cùng mẫu ADR-0003: module nghiệp vụ gọi facade của module được tham chiếu, trong cùng transaction, để ghi dấu tham chiếu (cờ/bộ đếm, chốt ở ERD) và khóa dòng (`FOR SHARE`/`FOR UPDATE`) — sửa/Hủy ở module nền tảng chỉ đọc dấu này.
- **Ngoại lệ có chủ đích (OA7.1, BA duyệt):** (1) Hủy HĐ (`SalesContractsService.inUse`) đọc trực tiếp `purchase_requisitions`/`goods_issue_requests`. Procurement và Outbound đã import `SalesContractFacade`, nên gọi facade ngược tạo vòng phụ thuộc; dấu tham chiếu theo mẫu trên cần thêm cột và migration. Chuyển sang dấu tham chiếu khi có phase đổi schema HĐ. (2) Thu hồi GR Đã duyệt (`InboundService.recallApprovedGr`) đọc trực tiếp bảng GIR/GI của Outbound, vì Outbound → Inbound đã tồn tại. Cả hai chỉ đọc, chạy trong transaction và theo thứ tự khóa của thao tác gọi.

### 2.1a Điểm khóa đồng thời mới (2026-11-13)
| Thao tác | Dòng bị khóa |
|---|---|
| Tạo/sửa/Gửi duyệt/Duyệt/Hủy GIR hàng bán (luồng A, B); hoàn thành xuất | dòng HĐ (`pessimistic_write`) — hạn mức dùng chung theo `sales_contract_line_id`; dòng vật tư không khóa dòng HĐ (ADR-0012) |
| Tạo/sửa/Gửi duyệt/Duyệt/Hủy GIR theo PR (luồng A, C) | dòng PR (`pessimistic_write`, qua facade Procurement) — *đề xuất, chưa triển khai* |
| Tạo GI, hoàn thành xuất, Thu hồi GIR | dòng GIR (`pessimistic_write`) |
| Cấp `document_number` | bộ đếm (loại, năm) (ADR-0011) |
| Sửa nội dung/Hủy HĐ vs tạo PR/GIR tham chiếu | dòng HĐ / HĐ |
| Ngừng Chi nhánh vs tạo kho, gán/đổi Chi nhánh, kích hoạt kho (INV2.1, BRANCH-002) | `branches` `FOR UPDATE` khi ngừng; `FOR SHARE` khi chọn Chi nhánh cho kho Active — không để Chi nhánh Inactive có kho Active |
| Đổi Chi nhánh/Nhóm kho của kho vs chứng từ kho đầu tiên | `warehouses` `FOR UPDATE` khi đổi; ĐNNK/PNK/PXK lấy kho `FOR SHARE`. Kiểm "đã dùng" bằng ĐNNK/PNK/PXK ở mọi trạng thái. W3 lưu Nhóm kho trực tiếp trên GIR. |
| Đổi mã hoặc cấu hình Nhóm kho dự án vs ĐNXK đầu tiên (W3) | ĐNXK lấy dòng Nhóm kho dự án `FOR SHARE` trong transaction tạo. Danh mục dùng `FOR UPDATE` rồi kiểm chứng từ theo `goods_issue_requests.warehouse_group_id`, kể cả Đã hủy. |
Thứ tự khóa khi một thao tác cần nhiều điểm: dòng HĐ → dòng PR (GIR A/C, qua `ProcurementFacade.lockLinesForIssue`) → dòng GIR → `inventories` → `inventory_lots` → `inventory_serials`. Outbound → Procurement là phụ thuộc một chiều qua facade (CT8); Procurement không phụ thuộc Outbound.

### 2.2 Procurement lấy tiến độ nhập từ Inbound — [ADR-0003](decisions/ADR-0003-procurement-inbound-progress.md)

**Inbound gọi Procurement, không bao giờ ngược lại.** Cơ chế đã triển khai (INV1 chuẩn hóa theo code, thay bảng bộ đếm cam kết cũ — ADR-0019 §6):

| Thời điểm (Inbound) | Cơ chế | Tác dụng |
|---|---|---|
| Tạo/Lưu/Gửi duyệt/Duyệt ĐNNK | Khóa `FOR UPDATE` dòng PO, tính `SUM` dòng ĐNNK chưa `CANCELED` | Σ ĐNNK chưa Hủy ≤ dòng PO; Nháp/Bị từ chối giữ số lượng (INV-Q12, 03 GRR-LIMIT-01). Code hiện tại chỉ tính Chờ duyệt + Đã duyệt + chính chứng từ: đổi ở INV2.6 |
| Duyệt PNK | `ProcurementFacade.applyReceipt` cộng `purchase_order_lines.received_quantity` | Tình trạng nhập kho PO, tiến độ 03 §2c |
| Thu hồi PNK Đã duyệt | Trừ `received_quantity` cùng transaction hoàn tác Inventory | Tiến độ tính lại |
| Hủy PO Hoàn tất | Đọc ĐNNK chưa Hủy tham chiếu PO | Điều kiện hủy (đọc chéo có chủ đích, OPEN-QUESTIONS IM22) |

`received_quantity` là số tổng hợp duy nhất; "Đang giữ hạn mức" và "Còn được lập ĐNNK" tính khi đọc.

---

## 3. Inventory — [ADR-0004](decisions/ADR-0004-inventory-model.md)

Mô hình bốn bảng làm nền:

| Bảng | Vai trò |
|---|---|
| `inventories` | Số dư theo Warehouse + PN: tồn thực tế, lượng đang giữ chỗ |
| `inventory_transactions` | Biến động số lượng hiện hành (chỉ từ GR/GI Đã duyệt) |
| `inventory_serials` | Mỗi SN đã nhập kho: PN, kho, `goods_receipt_detail_id`, trạng thái hiện tại |
| `inventory_serial_transactions` | Lịch sử biến động từng SN |

Nguyên tắc bắt buộc:
- Chỉ GR/GI Đã duyệt sinh biến động tồn thực tế. GR Nháp/Chờ duyệt/Bị từ chối/Đã hủy không tác động Inventory và **không giữ chỗ SN**; SN của GR chưa duyệt chỉ nằm ở `goods_receipt_details`.
- GI Chờ duyệt tăng lượng giữ chỗ trên `inventories` và đánh dấu SN đang giữ chỗ; không giảm tồn thực tế. Từ chối/Thu hồi giải phóng.
- GI Đã duyệt: giảm tồn thực tế, giảm giữ chỗ tương ứng, ghi `inventory_transactions` và `inventory_serial_transactions`; SN chuyển trạng thái đã xuất, **không xóa**.
- Tồn khả dụng = tồn thực tế − giữ chỗ (tính từ cùng một dòng `inventories`, không phải sổ riêng).
- Check constraint: tồn thực tế ≥ 0, giữ chỗ ≥ 0, giữ chỗ ≤ tồn thực tế.
- Unique vĩnh viễn trên (PN, normalized SN); lưu thêm SN gốc để hiển thị.
- Chống ghi trùng khi retry/đồng thời: unique trên (loại chứng từ nguồn, id dòng nguồn, loại biến động) ở bảng transaction; kết hợp chuyển trạng thái chứng từ có điều kiện (`UPDATE … WHERE approval_status = 'WAITING_FOR_APPROVE'`).
- Đối chiếu được: số dư `inventories` = Σ `inventory_transactions` theo Warehouse + PN; có thể viết truy vấn đối chiếu làm kiểm thử.
- Đổi trạng thái chứng từ + tồn + SN + thông báo trong một transaction.

### 3.1 GR và Inventory (03 §2)
- Dữ liệu chứng từ: `goods_receipt_request_lines` → `goods_receipt_lines` → `goods_receipt_details` (SN khai báo ở đây; không bao giờ bị xóa khi Thu hồi/Hủy).
- **Duyệt GR:** khóa `inventories` liên quan → kiểm tra SN → tăng số dư, ghi `inventory_transactions`, tạo `inventory_serials` (unique PN + normalized SN) và `inventory_serial_transactions` → cập nhật lượng thực nhập trên dòng PO (ADR-0003).
- **Xem xét PNK (INV1, 03 §2b):** lưu chi tiết + kiểm SN đủ, không trùng trong PNK, chưa có trong `inventory_serials` + chuyển Chờ duyệt trong một transaction; không kiểm PNK chưa duyệt khác. Gửi xem xét chỉ chặn SN đã khai báo bị trùng.
- **Duyệt thất bại** (trùng SN do unique index): rollback toàn bộ transaction → GR giữ Chờ duyệt.
- **Thu hồi GR Đã duyệt** (người tạo): khóa `inventories` + `inventory_serials` của GR → kiểm tra không SN nào còn được GI chưa Hủy tham chiếu, số dư không-SN đủ sau hoàn tác → xóa bản ghi Inventory hiện hành của lần duyệt đó, trừ số dư, giảm lượng thực nhập trên dòng PO → GR về Nháp. Không đạt một điểm → từ chối toàn bộ.
- **Hủy GR:** chỉ Nháp/Bị từ chối; không tác động Inventory.
- Lưu GI (kể cả Nháp) khi thêm SN phải khóa dòng `inventory_serials` tương ứng (`FOR SHARE` hoặc `FOR UPDATE`) để tuần tự hóa với Thu hồi GR (B26).
- **Quan hệ SN (ADR-0004 §8):** `inventory_serials` và `goods_issue_serials` cùng tham chiếu `goods_receipt_details.id`. Khả dụng của SN luôn xác định qua `inventory_serials`; điều kiện Thu hồi GR kiểm tra `goods_issue_serials` của GI chưa Hủy.
- Cơ chế SN duy nhất vĩnh viễn, chống ghi trùng, FK và truy vết: ADR-0004.

Tồn theo HĐ nguồn/Sales phụ trách/dòng PR/GR: ADR-0013 (đã triển khai). Tra cứu tồn, lô, giao dịch, SN và truy vết: 03 §5a, ADR-0019 §8. Ngoài MVP: duyệt điều phối nhiều cấp, tồn theo location (WMS). Location trên chi tiết GR chỉ là thông tin lịch sử.

Ba điểm vào Inventory theo lộ trình là **Tồn hiện tại**, **Lịch sử giao dịch** và **Tra cứu SN** tại INV3.4. Thiết kế Tra cứu SN đọc quan hệ chứng từ và lịch sử workflow theo vòng hiệu lực, giữ truy vết dòng PR và áp dụng TRACE-04 tại backend cho từng nút. INV3.5 cập nhật thuộc tính hiện tại ở màn Inventory phù hợp theo INV-CUR-01…03. Xem [INV-UI-001](FRONTEND.md#inv-ui-001) và [roadmap Inventory](../runbooks/inv1-inventory-specification.md#10-roadmap).

INV3.5 dùng chi tiết PNK làm giá trị khởi tạo của vòng nhập. Mỗi lô không SN hoặc SN có tối đa một dòng `inventory_current_information` với đúng một khóa ngoại `lot_id` hoặc `serial_id`. Dòng chứa vị trí và cả cặp ngày, kể cả giá trị null do người dùng xóa. `inventory_information_history` thuộc dòng thông tin, lưu người thực hiện, thời điểm và các trường thay đổi. Khóa ngoại cascade xóa thông tin và lịch sử khi thu hồi xóa lô hoặc SN. `storage_location_usage` ghi dấu từng vị trí đã sử dụng và độc lập với vòng nhập.

GET `/inventories/{lots|serials}/:id/information` trả vị trí, cặp ngày và `canUpdate`. PATCH nhận các trường tùy chọn `storageLocationId`, `warrantyStartDate`, `warrantyEndDate` và trả 204. Bỏ trường giữ giá trị, null xóa giá trị, ngày dùng `YYYY-MM-DD`. GET hậu tố `/history` trả danh sách mới nhất trước với `id`, `actorName`, `createdAt` và `changes[]` gồm `field`, `before`, `after`. GET hậu tố `/locations` phục vụ người có quyền cập nhật chọn vị trí Active cùng kho, trả `id`, `code`, `name`. PATCH dùng transaction khóa đối tượng tồn, kiểm scope và trạng thái, ghi giá trị trước/sau cùng thay đổi. Khi xuất SN, trạng thái khóa cập nhật và giá trị bảo hành cuối cùng tiếp tục phục vụ tra cứu.

---

## 4. Master Data — [ADR-0005](decisions/ADR-0005-master-data-and-i18n.md)

- Giao diện gọi chung là **Danh mục hàng hóa**, gồm hai bảng tách biệt:
  - `temporary_products` (mã tạm): mã, tên, mô tả; không UoM.
  - `products` (mã chính, PN): `part_number` duy nhất, UoM, `is_serial_tracked` (mặc định `true`), thông tin kế toán dự trù, tên, mô tả, model, thương hiệu/nhà sản xuất, nhóm hàng, trạng thái đang dùng/ngừng dùng. Không dùng SKU.
- Danh mục phụ tối thiểu: `product_categories`, `units_of_measure`. Không thêm danh mục khác khi chưa có nhu cầu.
- SN là dữ liệu hàng thực tế (Inventory), không thuộc `products`.
- Không xóa cứng mã đã phát sinh chứng từ → ngừng sử dụng.
- `is_serial_tracked` bị khóa nếu PN từng xuất hiện trên GRR/GR/GIR/GI, bất kể trạng thái.
- Mã tạm không có bản dịch. Dòng HĐ lưu thông tin gốc, không bắt buộc mã chính (ADR-0009 thay thế T3).
- Sau khi Product được dùng: khóa `part_number`, tên, UoM; mô tả và trạng thái hoạt động sửa được; không xóa. Chứng từ sau PR tham chiếu `product_id`, không snapshot tên/mô tả.
- Kho có thuộc tính `allow_available_stock_issue` (đề xuất) cho GIR `AVAILABLE_STOCK`.
- `products.unit_of_measure_id` bị khóa khi mã chính đã xuất hiện trên PR, PO, GRR, GR, HĐ, GIR, GI, mọi trạng thái (`PRODUCT_UOM_LOCKED`). Sửa UoM khóa `products` `FOR UPDATE`; xác định mã thực nhận và thêm dòng chứng từ khóa `products` trong transaction → tuần tự (ADR-0008).

### 4.1 Mã tạm và mã chính thực nhận — [ADR-0008](decisions/ADR-0008-temporary-product-mapping.md)
- HĐ lưu snapshot và tối đa một tham chiếu danh mục. PR lưu snapshot và chọn mã tạm hoặc mã chính.
- PO chưa nhận dòng PR mã tạm trong PR #19. Khi mở luồng mã tạm ở kho, GRR phải xác định mã chính trước Gửi duyệt và giữ nguyên chứng từ nguồn.
- ĐVT và hạn mức tiếp tục theo dòng nguồn. Không quy đổi ĐVT hoặc số lượng. Một dòng PO được dùng tối đa một lần trong cùng GRR.

---

## 5. Đa ngôn ngữ — [ADR-0005](decisions/ADR-0005-master-data-and-i18n.md)

- Ngôn ngữ: `vi` (mặc định), `en`. Không có dịch tự động.
- **Giao diện:** `react-i18next`; mọi menu, nút, trạng thái, nhãn, thông báo, lỗi đều qua key dịch. Backend trả `code` lỗi, frontend dịch.
- **Danh mục:** bảng chính + bảng translation (`product_translations`, `product_category_translations`, bản dịch đơn vị tính nếu cần); unique (entity_id, `language_code`); fallback về `vi`.
- Không dịch PN, SN, mã kho, mã định danh; không mặc định dịch tên pháp lý khách hàng/nhà cung cấp.
- Chứng từ tham chiếu product ID, không tham chiếu bản dịch. HĐ/PR giữ thông tin gốc; chứng từ khác không snapshot tên/mô tả (M2 đã chốt).

---

## 6. Phân quyền — [ADR-0006](decisions/ADR-0006-permission-model.md)

**User → Role → Permission (Function + Action)**, ví dụ `PR.CREATE`, `PO.APPROVE`, `GR.DECLARE_DETAILS`, `GI.APPROVE`, `INVENTORY.VIEW`, `SN_HISTORY.VIEW`.

Bảng: `users`, `roles`, `permissions`, `user_roles`, `role_permissions`, `user_warehouses`.

Ba lớp kiểm tra tách biệt:
1. **Permission** — được làm loại thao tác nào (guard ở controller).
2. **Warehouse scope** — được thao tác ở kho nào (chứng từ kho, tồn kho, lịch sử SN).
3. **Business rules** — trạng thái chứng từ, người tạo không tự duyệt, hạn mức, tồn, SN (trong module nghiệp vụ).

Ngoại lệ đã có giữ nguyên: `GR.DECLARE_DETAILS` cho phép sửa chi tiết GR Nháp/Bị từ chối của người khác trong kho được phép; chỉ người tạo Gửi duyệt/Thu hồi/Hủy. Người tạo luôn xem được chứng từ của mình. Lịch sử SN không tiết lộ SN ngoài phạm vi kho.

`user_warehouses` áp dụng chung cho mọi permission của user; không có role theo kho (P1 đã chốt, chấp nhận giới hạn). Người duyệt mặc định cấu hình theo role/bước duyệt, có thể chọn người khác đủ điều kiện; backend kiểm tra khi Gửi duyệt (ADR-0006).

---

Organization & Authorization (đã duyệt OA0, chưa triển khai): Common Authorization Standard (đọc cần VIEW + Data Scope, không đọc ngầm), Data Scope theo Role–Permission, Organization, nhóm ứng viên Role + User, `AuthorizationService` tập trung và chỉ ADMIN quản trị. Ngoại lệ "người tạo luôn xem" ở đoạn trên sẽ bị bỏ theo lộ trình OA3 và phase kho. Xem [ADR-0018](decisions/ADR-0018-organization-authorization.md) và [đặc tả](ORGANIZATION-AUTHORIZATION.md).

## 7. Workflow — [ADR-0007](decisions/ADR-0007-workflow.md), [ADR-0010](decisions/ADR-0010-gir-limits-approval-completion.md), [ADR-0011](decisions/ADR-0011-document-numbering-and-no-delete.md)

Module document records cung cấp Notes và Activity History dùng chung. Module sở hữu chứng từ kiểm tra đích và quyền. Activity append-only kể cả khi workflow có state, assignment và snapshot riêng. Xem [ADR-0016](decisions/ADR-0016-common-document-records.md) và [roadmap Dossier/Organization](DOCUMENT-DOSSIER-ORGANIZATION-ROADMAP.md).

Module `document-dossier` dùng registry Common Document Records. API `/dossier-types` quản trị danh mục. `/dossier-configurations` trả các loại chứng từ có sẵn, `/dossier-configurations/catalog` phục vụ picker, và `PUT /dossier-configurations/:type` nhận `{ version, dossierTypeIds }` theo thứ tự. Update khóa dòng cấu hình và kiểm tra version, sau đó thay mappings trong cùng transaction. Mã loại có thể sửa trong Master Data. Dấu thời điểm dùng lần đầu bảo vệ loại từng được áp dụng khi mappings đã gỡ.

Migration `1733184000000` thêm các bảng `document_dossier_*` và `document_dossiers`. `snapshotDocumentDossier` nhận transaction của module sở hữu sau khi tạo chứng từ. Dấu mốc theo loại và ID chứng từ phân biệt PR cũ với snapshot rỗng. Dòng hồ sơ giữ mã, tên, thứ tự, trạng thái hồ sơ giấy, dữ liệu phát hành, audit và version. Migration `1733270400000` thêm ngữ cảnh staging và index hạn dọn tệp.

Procurement cung cấp `GET /purchase-requisitions/catalog/dossier` để lấy cấu hình PR Active kèm revision. `GET/PUT /purchase-requisitions/:id/dossier` đọc hoặc lưu tập trung trong View. Create/Edit gửi payload hồ sơ trong API lưu PR hiện hành. Upload/tải tạm khi Create đi qua `/purchase-requisitions/dossier-staging/:key/…`; View/Edit dùng `/purchase-requisitions/:id/dossier/files/…`. File tải qua endpoint xác thực. Version dòng hồ sơ và khóa PR bảo vệ cập nhật song song. Lưu View ghi lịch sử append-only, giữ nguyên version, trạng thái và phân công của workflow. Xem [lưu trữ và cleanup](DOCUMENT-DOSSIER-ORGANIZATION-ROADMAP.md#phase-42).

API hồ sơ PR trả HTTP 400 cho ID ngoài miền số nguyên dương 32 bit trước khi truy vấn PostgreSQL. Common Dossier quản lý snapshot, file bất biến, liên kết và lịch sử theo định danh loại chứng từ. Module sở hữu chứng từ kiểm tra quyền, trạng thái, phạm vi và giữ khóa chứng từ trong transaction trước khi lưu. Nhiều liên kết có thể tham chiếu cùng một file, mỗi dòng hồ sơ giữ phiên bản và lịch sử riêng. PO sở hữu hồ sơ riêng theo DOSSIER-007. Create/Edit lưu hồ sơ cùng PO, View lưu theo quyền hồ sơ của PO.

PR phối hợp thao tác lưu chứng từ và Gửi duyệt trong cùng transaction ở module Procurement. Workflow nhận cùng EntityManager với thao tác ghi header, dòng hàng và phân công. Các API kết hợp vẫn kiểm tra ngữ cảnh workflow và ghi Activity History cùng Notification trong transaction đó. Xem [ADR-0015](decisions/ADR-0015-purchase-requisition-workflow.md) và [chuẩn Common Document Page](FRONTEND.md).

#### API và lưu trữ PR Phase 2

- `POST /purchase-requisitions`, `POST /purchase-requisitions/save-new`, `PATCH /purchase-requisitions/:id` và `PATCH /purchase-requisitions/:id/submit-edited` nhận các trường `name`, `requisitionDate`, `requiredDate`, `description`, `currencyId`, `exchangeRateSource` và `exchangeRate` bên cạnh hợp đồng API hiện có. Ngày dùng `YYYY-MM-DD`. Chỉ gửi `exchangeRate` khi nhập thủ công. Backend lấy người đề nghị từ phiên đăng nhập. HĐ ACTIVE bắt buộc ngay từ Nháp cho cả hai phân loại theo DEC-19-08. Backend dùng phạm vi theo HĐ và quyền của PR #18. HĐ và phân loại đã lưu giữ nguyên khi sửa.
- Dòng nhận đúng một trong `productId` và `temporaryProductId`, cùng số lượng và các trường `salesContractLineId`, `requirementDescription`, `brandId`, `supplierId`, `unitOfMeasureId`, `unitPrice`, `taxRateId`. Gửi `unitPrice` dưới dạng chuỗi thập phân. PATCH gửi toàn bộ danh sách dòng và ID của dòng giữ lại. Danh sách PR và chi tiết trả snapshot tiền tệ, tỷ giá và tổng tiền. Chi tiết trả nguồn từng dòng, snapshot danh mục và tiền từng dòng. Giá trị tiền trong JSON là chuỗi thập phân hoặc `null`.
- Picker dùng API Products, Temporary Products, Brands, Units of Measure, Currencies và Tax Rates. `GET /purchase-requisitions/catalog/suppliers?salesContractId=…` trả NCC Active sau khi kiểm tra `PR.CREATE` và phạm vi HĐ như khi tạo PR. Có thể thêm `route=SALES` hoặc `route=PM` khi người dùng có cả hai vai trò trên HĐ. Hãng và NCC độc lập. PR liên kết bằng ID dòng HĐ theo DEC-19-02.

**HĐ bán · Phase 5.2.3.** Sales Contracts sở hữu kiểm tra quyền/phạm vi, trạng thái, ghi đầu/dòng, liên kết file, audit và lịch sử trong một transaction nghiệp vụ. Hủy DRAFT hoặc ACTIVE theo 03 §9.1 và OA3.3a F01. Procurement và Outbound tiếp tục dùng facade để kiểm trạng thái nguồn, ID dòng. Kiểm kê dependency kiểm tra mã giao của Outbound trước khi loại API/schema legacy. Phương án khóa/version, replay request và staged upload được đề xuất trong [assessment Phase A](../runbooks/pr19-phase-5.2.3a-sales-contract-assessment.md#f-migration-atomic-save-và-file--đề-xuất-kỹ-thuật).
- Migration `1733097600000` bổ sung snapshot vào `purchase_requisitions` và `purchase_requisition_lines`. CHECK và FK bảo đảm đúng một nguồn. Các cột mới cho phép đọc chứng từ cũ khi dữ liệu lịch sử thiếu căn cứ. Gửi duyệt kiểm tra các trường còn thiếu. Số tiền được tính từ snapshot bằng PostgreSQL `numeric`; xem [ADR-0017](decisions/ADR-0017-pr-business-completion.md).

#### Tính tiền dùng chung cho chứng từ ERP

DEC-19-07 đặt giới hạn precision chung trong `common/document-money.ts`. Chứng từ lưu nguồn và cấu hình tiền tệ tại thời điểm chọn, gồm số chữ số thập phân và tỷ giá. Helper dùng PostgreSQL `round(numeric, scale)` theo `ROUND_HALF_UP` để tính thành tiền trước, sau đó tính thuế trên thành tiền đã làm tròn. Backend cộng các dòng đã làm tròn để trả tổng chứng từ. PR dùng quy tắc này trong Phase 2. Số lượng lưu `numeric(18,3)`. Cột thuế suất danh mục hiện hữu giữ kiểu lưu trữ để bảo toàn dữ liệu. API giới hạn giá trị mới và snapshot dùng cho chứng từ theo DEC-19-07.

#### API danh sách và picker của Phase 3

- `GET /purchase-requisitions?page=1&size=25` trả `{ items, total }`. Hỗ trợ `q`, `category`, `status`, `from`, `to`, `assignedToMe`, `sort`, `direction` và `salesContractId`. `from/to` lọc ngày đề nghị với hai biên bao gồm. Request không gửi `page` tiếp tục nhận mảng cho tab PR trong HĐ. HĐ hiện có mã chứng từ và khách hàng. Tìm kiếm dùng hai trường đó kết hợp mã và tên PR.
- `GET /purchase-requisitions/catalog/contracts?q=…` trả tối đa 25 HĐ ACTIVE theo phạm vi người tạo. `GET /product-picker/main` và `/product-picker/temporary` trả danh mục Active theo trang, tìm mã/tên, sort và lọc Hãng với mã chính.
- Editor gửi số lượng dưới dạng chuỗi thập phân để giữ đủ precision đến PostgreSQL. API tiếp tục chấp nhận số JSON của các client cũ.
- Editor gửi `refreshCatalogExchangeRate: true` khi người dùng bỏ chọn nhập tỷ giá thủ công. Backend đọc tỷ giá danh mục ở thao tác rõ ràng này, giữ precision của snapshot tiền tệ hiện hữu. Lưu lại hoặc gửi duyệt thông thường tiếp tục dùng snapshot.

- Một cấp phê duyệt cho PR, PO, GRR, GR, GIR `SALES_CONTRACT`, GI. **Ngoại lệ:** GIR `AVAILABLE_STOCK` hai bước người phụ trách nguồn hàng → Quản lý kho. HĐ không phê duyệt (`DRAFT`/`ACTIVE`/`CANCELED`).
- `approval_status`: `DRAFT`, `WAITING_FOR_APPROVE`, `APPROVED`, `REJECTED`, `CANCELED`. Thu hồi luôn về `DRAFT`. PR dùng `WAITING_FOR_RECEIPT` và `DONE` cho bước tiếp nhận và hoàn tất, thay `APPROVED` ở cấp chứng từ (ADR-0015).
- Chuyển trạng thái bằng `UPDATE` có điều kiện trạng thái hiện tại để chống xử lý trùng.
- Trạng thái thực hiện GIR (`COMPLETED`) **tách khỏi** `approval_status`.
- Thông báo ghi trong cùng transaction với chuyển trạng thái.
- `document_number` tự sinh, bất biến; không xóa chứng từ.

---

## 8. Cấu trúc repository

```
mini-erp-portfolio/
├─ docs/                     business docs 01–05 (không di chuyển)
│  └─ architecture/          ARCHITECTURE.md, OPEN-QUESTIONS.md, decisions/ (ADR)
├─ README.md  CLAUDE.md  .gitignore  .editorconfig  .env.example
├─ apps/api/                 (scaffold) NestJS: src/modules/<module>/{api,application,domain,infrastructure}, migrations/
├─ apps/web/                 (scaffold) React + Vite: src/features/<module>, src/api (Orval), src/i18n/{vi,en}
├─ e2e/                      (scaffold) Playwright
├─ docker-compose.yml, pnpm-workspace.yaml, .github/workflows/   (scaffold)
└─ packages/                 không cần trong MVP
```
