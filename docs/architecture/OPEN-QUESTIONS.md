# Câu hỏi mở và phát hiện

Tài liệu 01–05 là **MVP baseline** từ 2026-11-13. Câu hỏi mới phát sinh trong implementation ghi vào đây; câu hỏi **chưa chốt** không được triển khai theo giả định.

## 1. Còn mở
CM1–CM6 và CT1, CT2, CT9 (ADR-0012) đã chốt nghiệp vụ — xem §4 (kèm khoảng trống implementation). Còn lại các điểm sau; **không triển khai theo giả định**:

| # | Loại | Câu hỏi | Hiện trạng code |
|---|---|---|---|
| TRACE-SC-01 (backlog, BA 18/12/2026) | UX/Nghiệp vụ | Serial lookup: với người không đọc được HĐ, chuỗi truy xuất vẫn hiện mã + trạng thái HĐ (TRACE-04 / INV-Q07) nhưng ô *Source contract* / *Destination contract* để trống. Hai cách che có cần thống nhất không? Chưa kết luận defect. | `inventory-trace.ts` `visibleContract` chỉ trả HĐ khi node `SALES_CONTRACT` readable. Bằng chứng Test: tài khoản `warehouse` (GET SC → 403) thấy ô trống; `pm`, `admin` thấy SC-2026-000001 (`docs/videos/procurement-inventory/scenes/test-dataset.run.md`). Không sửa code |
| OA | Nghiệp vụ/Kỹ thuật | Organization & Authorization: Q-01…Q-16 và N-01…N-15 đã đóng; kiến trúc Accepted (ADR-0018). Việc kiểm chứng chuyển phase: [đặc tả §14](ORGANIZATION-AUTHORIZATION.md#14-câu-hỏi-đã-đóng-và-việc-chuyển-phase) | OA0–OA7 đã triển khai và BA nghiệm thu (OA7 CLOSED). Backlog còn lại: [OA7.3 §6](../runbooks/oa7.3-security-review-closure.md#6-backlog) |

**INV2.6a — Quyền xem giá, loại mua hàng, tài chính ĐNNK/Inventory** ([runbook](../runbooks/inv2.6a-price-and-import-specification.md)). PQ01–PQ16 và IF-Q1–IF-Q6 **BA đã chốt** (INV2.6a Final BA Closure); không còn câu hỏi nghiệp vụ mở. Quyết định ghi tại [03 §1g, §2d, §5a INV-FIN](../03-BUSINESS-RULES.md) và [runbook §2](../runbooks/inv2.6a-price-and-import-specification.md#2-quyết-định-ba-đã-chốt).

**INV5.1 Outbound:** O1–O5 đã chốt (BA, 14/12/2026) — xem §4.

## 2. Ghi chú (không phải mâu thuẫn)
| # | Nhận xét |
|---|---|
| I3 | Tra cứu SN đọc bảo hành của vòng nhập theo INV-CUR-01…03. Quy trình xử lý bảo hành nằm ngoài MVP. |
| I8 | GIR `REJECTED` vẫn chiếm hạn mức dòng HĐ và dòng PR (CT2); người dùng phải Hủy để giải phóng — UI cần nhắc rõ. |
| I9 | Trạng thái đề xuất Product dùng `PENDING`; đây là trạng thái đề xuất, khác `approval_status` (dùng `WAITING_FOR_APPROVE`). |

## 3. Assumption trong implementation
| # | Assumption | Lý do |
|---|---|---|
| IM1 | Slice đầu chỉ có đăng nhập + RBAC tối thiểu, Product, Warehouse, đọc tồn kho (Inventory foundation). Chưa có chứng từ nên chưa có Inventory ghi biến động qua API. | Vertical slice nhỏ nhất |
| IM2 | Seed dữ liệu: 1 user admin (mật khẩu từ env), role `ADMIN` có mọi permission, 1 UoM, 1 kho. | Chạy được end-to-end |
| IM3 | Phiên đăng nhập: JWT access token (Bearer, lưu `sessionStorage`); chưa có refresh token cookie. | Giảm phạm vi slice đầu; nâng cấp theo ADR-0001 sau |
| IM4 | Băm mật khẩu bằng `scrypt` có sẵn của Node thay vì argon2. | Tránh native build trên Windows/Node 26 |
| IM5 | Chưa dùng React Router, React Hook Form + Zod, Orval: slice có 3 màn hình và form 3–4 trường. Thêm khi làm màn hình chứng từ. | Tránh phụ thuộc chưa cần |
| IM6 | Mỗi module nghiệp vụ một Nest module (Identity, MasterData, Inventory, SalesContracts, Procurement, Inbound, Outbound). Gọi chéo module qua facade tĩnh nhận `EntityManager` của caller (`InventoryFacade`, `SalesContractFacade`, `ProductUsage`) để chung một transaction. Inbound → Procurement vẫn đọc bảng PO/PR trực tiếp (một chiều). | ADR-0002 |
| IM7 (đã chốt) | Khóa Product (03 §1b–1c) dùng cờ `products.is_used` / `is_stock_used` do module chứng từ ghi qua `ProductUsage.markUsed` (FOR SHARE) trong cùng transaction; sửa Product khóa FOR UPDATE. Chưa có bảng `product_translations` nên chưa có gì để khóa ở tên dịch. | ARCHITECTURE §2.1 |
| IM8 | Số lượng `numeric(18,3)`. **Bị thay bởi QTY-001** (03 §1e, INV1); đổi precision ở INV2. | Đủ cho hàng nguyên và hàng có số lẻ |
| IM9 | Chưa có GitHub Actions CI, ESLint/Prettier config. | Ngoài slice tối thiểu chạy được |
| IM10 | Phase 1 bổ sung mã tạm cho Master Data và HĐ. PR vẫn dùng mã chính cho đến Phase 2; PO/kho giữ luồng mã chính trong PR #19. | DEC-19-03 |
| IM11 | Thu hồi GR Đã duyệt: đã có (IM31); tiến độ nhập PO đã có (IM25) nhưng hạn mức Σ GRR ≤ PO vẫn kiểm bằng SUM có khóa dòng PO; thông báo trong ứng dụng, đính kèm/ghi chú, vị trí/bảo hành trên chi tiết GR ở UI. | Ngoài phạm vi slice GR |
| IM12 | Người duyệt mặc định: danh sách người đủ điều kiện (permission + kho, khác người tạo); đúng 1 người thì tự chọn. Chưa có bảng cấu hình mặc định theo role/bước. | P4 tối giản |
| IM13 | Repository dùng SQL thuần qua `EntityManager.query` của TypeORM cho chứng từ, để khóa dòng (`FOR UPDATE`) tường minh. | ARCHITECTURE §1.1 |
| IM14 | Seed có 2 user (`admin`, `approver`) cùng role `ADMIN` vì người tạo không được tự duyệt. | Demo/kiểm thử |
| IM15 (*Superseded OA6.3b*) | GIR `AVAILABLE_STOCK`: người tạo chọn **cả hai** người duyệt khi Gửi duyệt (Sales xác nhận: quyền `GIR.SALES_CONFIRM`, không ràng buộc kho; Quản lý kho: `GIR.APPROVE` + kho). Bước 2 được giao tự động sau khi Sales xác nhận. | 04 §3 không nói ai chọn người duyệt bước 2 |
| IM16 (đã chốt) | Mã quyền mới: `SALES_CONTRACT.PROPOSE_PRODUCT` (PM), `SALES_CONTRACT.CONFIRM_PRODUCT` (Sales), `GIR.VIEW/CREATE/SALES_CONFIRM/APPROVE/COMPLETE`, `GI.VIEW/CREATE/APPROVE`. | Function–Action (ADR-0006) |
| IM17 (đã chốt) | Trạng thái thực hiện GIR lưu trong cột `execution_status`; `IN_PROGRESS` được đặt khi GI đầu tiên được duyệt. | 03 §10.3 |
| IM18 | Chưa có: thu hồi xác nhận Product của dòng HĐ, lọc "Chờ tôi duyệt" chung, thông báo trong ứng dụng, đính kèm/ghi chú, tiến độ nhập PO. | Ngoài phạm vi lượt này |
| IM20 | Seed thêm role nghiệp vụ `SALES`, `PM`, `PURCHASING` (Mua hàng: tạo PR/PO, nhà cung cấp, mã chính), `WAREHOUSE_MANAGER` và user `sales`/`pm`/`purchaser`/`warehouse` (mật khẩu từ `SEED_ROLE_USERS_PASSWORD`, bỏ qua nếu không đặt). 04 §2 không nêu vai trò tạo PR/PO; duyệt PR/PO/GRR/GR hiện do role `ADMIN`. Thêm mã quyền `GRR.VIEW`, `CUSTOMER.VIEW`, `SUPPLIER.VIEW`. | Thử theo role trên trình duyệt |
| IM21 | PR và PO Hoàn tất chỉ hủy khi không còn chứng từ con chưa Hủy theo §6. PO thu hồi lúc Chờ duyệt hoặc Chờ xác nhận. GRR kiểm tra chứng từ phụ thuộc theo vòng đời kho riêng. Thao tác hủy PO bắt buộc lý do. | 03 §6 |
| IM22 | Kiểm tra chứng từ con khi Hủy HĐ (PR/GIR) và khi Thu hồi/Hủy PO (GRR) đọc trực tiếp bảng của module hạ nguồn bằng SQL, ngược chiều đồ thị module; sẽ thay bằng số tổng hợp theo ADR-0003 khi làm tiến độ nhập PO. | Tối giản, có `shortcut:` trong code |
| IM23 | Sửa chứng từ (`PATCH`, form tạo dùng lại): HĐ chỉ khi `DRAFT` (khách hàng + dòng; mọi user có `SALES_CONTRACT.CREATE`, như chốt/hủy HĐ hiện tại — không ràng buộc người tạo); PR/PO/GRR khi `DRAFT`/`REJECTED`, chỉ người tạo (GRR thêm phạm vi kho). Chứng từ nguồn cố định (HĐ của PR, PO + kho của GRR); sửa được dòng, Product (UoM theo Product), số lượng, nhà cung cấp PO. Dòng gửi kèm `id` được sửa tại chỗ (giữ id), dòng mới được thêm, dòng bỏ ra bị xóa — chặn `RECORD_IN_USE` nếu còn được tham chiếu (vd. đề xuất Product, dòng PO/GR đã Hủy). Dòng PR đã có dòng PO (kể cả đã Hủy) không đổi Product/dòng HĐ (`LINE_NOT_EDITABLE`); dòng PO/GRR chỉ đổi số lượng. Tạo/sửa PO chặn trùng dòng PR nguồn trong cùng chứng từ. Với PR, DEC-19-02 cho phép nhiều dòng PR tham chiếu cùng dòng HĐ từ Phase 2. Sửa `REJECTED` giữ `REJECTED` (không về `DRAFT`), ghi `EDIT` vào lịch sử, phải Gửi duyệt lại. Product bị thay khỏi dòng vẫn giữ cờ "đã sử dụng". Có `version` (409 `STALE_VERSION`); hạn mức Σ PO ≤ PR, Σ GRR ≤ PO kiểm lại dưới khóa dòng nguồn khi sửa. | IM18; 03 §9.1, 04 §1 |
| IM24 | Sales phụ trách HĐ (PR 1, ADR-0013): người hợp lệ = user đang hoạt động có `SALES_CONTRACT.CREATE` (endpoint `GET /sales-contracts/responsible-sales-candidates`). Lưu `DRAFT` được để trống; **chốt HĐ bắt buộc** (`RESPONSIBLE_SALES_REQUIRED`); chỉ định sai → `RESPONSIBLE_SALES_INVALID`. Đổi qua `PATCH` HĐ `DRAFT`: không gửi trường = giữ nguyên, `null` = xóa, id = kiểm tra rồi gán; `ACTIVE` bị khóa bằng quy tắc sửa HĐ hiện có (`INVALID_STATUS`, không dùng mã riêng `RESPONSIBLE_SALES_LOCKED`). HĐ có sẵn để **NULL**, không mặc định người tạo; CHECK `ACTIVE ⇒ NOT NULL` là `NOT VALID` nên HĐ `ACTIVE` cũ vẫn đọc/Hủy được — chỉ định thủ công rồi `VALIDATE CONSTRAINT` (runbook backfill đã gỡ ở OA6.1, D06: Dev/Test dùng Clean Reset) (PR 3 bắt buộc). Seed demo chỉ định tường minh. | Không suy diễn Sales từ người tạo |
| IM25 | Tiến độ nhập PO (PR 2, ADR-0013 §7): `purchase_order_lines.received_quantity` là số tổng hợp do Inbound cộng khi Duyệt GR qua `ProcurementFacade.applyReceipt` (khóa dòng PO theo id, cùng transaction; CHECK 0 ≤ nhận ≤ đặt). Trạng thái PO (`NOT_RECEIVED`/`PARTIALLY_RECEIVED`/`RECEIVED`) suy ra khi đọc, không lưu. `goods_receipts.approved_at` ghi trong **cùng câu `UPDATE`** đổi trạng thái khi Duyệt GR; CHECK hai chiều `APPROVED ⇔ approved_at IS NOT NULL`. Backfill: Σ GR `APPROVED`; `approved_at` = lần `APPROVE` mới nhất trong `approval_histories`, không có lịch sử thì lấy `updated_at`. Thu hồi GR Đã duyệt (PR 8) phải gọi `applyReceipt(..., -1)` và đặt `approved_at = NULL` trong cùng câu `UPDATE` đổi trạng thái (CHECK bắt buộc) — kiểm end-to-end qua API thu hồi tại `outbound.int.spec` (OA7.1 TD-D4). | ADR-0003 |
| IM26 | Lô tồn kho (PR 3, ADR-0013): một lô / dòng GR Đã duyệt, tạo trong transaction Duyệt GR (sau khóa dòng PO, HĐ nguồn `FOR SHARE`, trước khóa `inventories`). Sales của lô = Sales phụ trách HĐ nguồn tại thời điểm duyệt; thiếu → chặn Duyệt `SOURCE_RESPONSIBLE_SALES_MISSING` (không đoán). Lô chỉ có `received_quantity`; C71 mới xong phần **nguồn nhập**, tồn theo lô và FIFO ở PR 4. Đối soát 6 kiểm tra (`ON_HAND`, `RESERVED`, `SERIALS`, `GR_LINE`, `GI_LINE`, `MOVEMENT_SOURCE`). API `GET /inventories/lots` theo phạm vi kho; có màn hình chỉ đọc "Truy vết lô tồn kho" (IM32). Migration: dừng nếu còn HĐ `ACTIVE` thiếu Sales hoặc lô không đối soát được; `down` xóa bảng, giữ CHECK PR 1 đã validate. | ADR-0013 §3 |
| IM27 (*Superseded OA6.3b/c, INV5.1*) | Phân bổ PXK theo lô (PR 4, ADR-0013): FIFO khi Gửi duyệt GI, trừ theo phân bổ khi Duyệt, giải phóng khi Từ chối/Thu hồi. Nguồn kế thừa từ GIR, không fallback: GIR `SALES_CONTRACT` chỉ xuất lô của chính HĐ (coi như luồng "mua HĐ nào xuất HĐ đó"; liên kết dòng PR ở PR 5); GIR `AVAILABLE_STOCK` **không Gửi duyệt GI được** (`GIR_SOURCE_SCOPE_MISSING`) cho tới khi PR 7 lưu HĐ nguồn + Sales nguồn — hệ quả: luồng xuất hàng có sẵn tạm dừng ở bước GI. Kiểm tra tồn khi lập/duyệt GIR `AVAILABLE_STOCK` vẫn theo Kho + PN (quy tắc cũ, đổi ở PR 7). Danh sách SN chọn cho GI chưa lọc theo phạm vi (chặn ở Gửi duyệt). Lỗi mới: `STOCK_OUT_OF_SCOPE`, `ALLOCATION_MISMATCH`, `GIR_SOURCE_SCOPE_MISSING`. | ADR-0013 §3 |
| IM28 | ĐNXK A/C theo dòng YCMH (PR 5, ADR-0013 §7): `issue_type = PURCHASE_REQUISITION`; dòng có `purchase_requisition_line_id` và mã thực tế (duy nhất theo cặp trong một GIR); dòng HĐ kế thừa từ dòng PR. Kiểm tra: dòng PR thuộc PR của HĐ (`PR_LINE_NOT_IN_CONTRACT`), không trộn phân loại (`GIR_CATEGORY_MIXED`), `PO done` khi Gửi duyệt (`PR_NOT_PO_DONE`, không hồi tố), hạn mức dòng PR khi Gửi duyệt/Duyệt (`PR_LINE_QUOTA_EXCEEDED`, CT2). Hạn mức dòng HĐ (A/B) theo CT2: `DRAFT` lưu được kể cả vượt, kiểm khi Gửi duyệt/Duyệt (khóa dòng HĐ `FOR UPDATE`); `gir-quota` chỉ tính GIR giữ hạn mức. Mục đích sử dụng (C, CT9) chưa có cột: PR chưa lưu mục đích. Picker `GET /sales-contracts/:id/gir-pr-lines`. | ADR-0013 §7 |
| IM29 | GR tham chiếu và lượng đã nhập trên dòng GIR A/C (PR 6, ADR-0013 §4): tính khi đọc, không lưu. `GET /goods-issue-requests/:id` trả `firstGoodsReceipt` (GR `APPROVED` sớm nhất theo `approved_at`, rồi id) và `receivedQuantity` (Σ nhận), cả hai theo cặp dòng PR và mã thực tế. Chỉ tham khảo, không phải điều kiện tạo/Gửi duyệt/Duyệt. Hiển thị số GR + mã kho cho người xem GIR kể cả khi kho GR ngoài phạm vi kho của họ (chỉ là tham chiếu, không lộ tồn/SN). Thu hồi GR (PR 8): chỉ cần đưa GR về trạng thái khác `APPROVED` + trừ tiến độ PO, hiển thị tự cập nhật. | ADR-0013 §4 |
| IM30 (*Superseded OA6.3b*) | ĐNXK B/D (PR 7, ADR-0013): GIR `AVAILABLE_STOCK` lưu `source_sales_contract_id` + `source_owner_user_id` (bắt buộc, CHECK, nguồn ≠ đích), cố định từ khi tạo (đổi nguồn → GIR mới). Kiểm: HĐ nguồn không `CANCELED` (không cần `ACTIVE`), Sales nguồn = Sales phụ trách HĐ nguồn. Phân loại do người lập chọn: B (hàng bán, dòng HĐ đích + Product đã xác nhận, chiếm hạn mức HĐ) / D (vật tư, chỉ Product, **mục đích bắt buộc**, không hạn mức HĐ). Tồn khả dụng theo **kho + Product + HĐ nguồn + Sales nguồn** kiểm khi Gửi duyệt và cả hai bước; lưu `DRAFT` không kiểm (CT13). Bước 1 chỉ giao Sales nguồn (cần `GIR.SALES_CONFIRM`, `APPROVER_NOT_SOURCE_SALES`). GI kế thừa phạm vi nguồn; danh sách SN chọn lọc theo phạm vi. Mục đích: YCMH vật tư có `purpose` (tùy chọn), GIR C kế thừa khi để trống. Picker `GET /warehouses/:id/available-stock-sources`. Ràng buộc DB "dòng GIR phải có dòng PR hoặc dòng HĐ" bị bỏ (dòng D chỉ có Product), kiểm ở application. | ADR-0013 §7 |
| IM31 | Thu hồi GR Đã duyệt (PR 8, 03 §2.2, CT11, CT14): người tạo, có lý do, trong phạm vi kho; một transaction: GR → khóa dòng PR → khóa GIR chưa `CANCELED` có dòng trên dòng PR của GR → nếu GIR đó có GI chưa `CANCELED`: chặn mọi GR của dòng PR (`GR_LINKED_TO_GOODS_ISSUE`); nếu không: chỉ chặn GR đầu tiên (`GR_REFERENCED_BY_GIR`) → trừ tiến độ PO → `InventoryFacade.reverseReceipt` (khóa `inventories` → lô → SN; lô có phân bổ / tồn ≠ nhập / giữ chỗ > 0, hoặc SN trên GI chưa Hủy → `GR_STOCK_IN_USE`; không phân bổ lại) → xóa biến động IN, SN tồn kho, lô của lần duyệt (ADR-0004 §3, không reversal ledger) → GR `DRAFT` + `approved_at = NULL` cùng câu UPDATE, lịch sử ghi `RECALL`. `goods_receipt_details` và lịch sử giữ nguyên; GIR không bị sửa (GR đầu tiên/đã nhập tính khi đọc). **shortcut:** kiểm GIR đọc thẳng bảng Outbound (Outbound → Inbound đã có, gọi facade ngược sẽ tạo vòng) — đổi sang số đếm do Outbound duy trì nếu điều kiện phức tạp hơn. B19 (xét tổng Kho + PN) được thay bằng quy tắc theo lô (CT14). | ADR-0013 §4 |
| IM32 | Sửa sau UAT Round 1 (PR #14): (1) form GIR A/C cảnh báo tại dòng khi số lượng vượt "còn được đề nghị" (hiện tối đa), **vẫn cho lưu nháp** (CT2), server chặn khi Gửi duyệt; (2) màn hình "Truy vết lô tồn kho" (`INVENTORY.VIEW`, chỉ kho được phép — API lọc): Product, kho, HĐ nguồn, Sales nguồn, PNK gốc, nhập/tồn/giữ chỗ/khả dụng, SN trong kho/giữ chỗ/đã xuất; lọc phía client trên dữ liệu đã giới hạn; liên kết sang HĐ (cần `SALES_CONTRACT.VIEW`) và PNK (cần `GR.VIEW`), trang đích kiểm quyền lại; (3) bước 1 GIR B/D hiển thị "Xác nhận" (tiêu đề, nút, gợi ý), bước Quản lý kho vẫn "Duyệt"; API không đổi. Điều hướng giữa trang dùng `NavContext` (chưa có router, xem shortcut trong App). | UAT Round 1 |
| IM19 | Chưa có hạn mức PR ≤ dòng HĐ (không có trong quy tắc đã chốt). | Không tự suy diễn |
| UX16-1 | HĐ Nháp được tạo chỉ với thông tin chung (không dòng); **Chốt HĐ bắt buộc ≥ 1 dòng** (`SALES_CONTRACT_NO_LINES`) — người dùng xác nhận 2026-11-15, 03 §9.1 chưa ghi | PR #16 |
| UX16-2 | Dòng HĐ lưu từng dòng (POST `/sales-contracts/:id/lines`, PATCH/DELETE `/sales-contract-lines/:id`) kèm `version` HĐ (cũ → 409); xóa dòng đã có đề xuất Product bị chặn bằng FK (`RECORD_IN_USE`), không cascade | PR #16 |
| UX16-3 | ĐVT dòng HĐ: `sales_contract_lines.unit_of_measure_id` FK **NOT NULL**, bỏ `uom_name` (không snapshot); API trả `uomName`/`uomCode` qua relation; FK chặn xóa ĐVT đang dùng. Migration chỉ ánh xạ tên khớp chính xác và duy nhất; còn dòng không ánh xạ được thì **dừng migration** (không đoán, không xóa). DEV đã reset + seed lại theo đồng ý của người dùng (2026-11-15) | migration `1732320000000` |
| UX16-4 | HĐ chưa có audit trail (không ghi `approval_histories`); trang chi tiết không có tab Lịch sử, chỉ hiện người tạo/cập nhật lần cuối | PR #16 |

## 4. Đã đóng

### INV5.0 Q1–Q9, INV5.0b B1–B11 — đã chốt (BA, INV5.1, 14/12/2026)

Outbound theo Common, ĐNXK theo Nhóm kho, PXK theo kho vật lý (PA2). **O1–O5** (BA chốt): đổi Nhóm kho dự án chỉ khi chưa có chứng từ liên quan, kể cả Đã hủy; Hoàn thành xuất dùng chung `GIR_APPROVE`; `GI.VIEW_PRICE` mặc định ADMIN/CHIEF_ACCOUNTANT/COO/PURCHASING/WAREHOUSE_MANAGER; PM `GIR.CREATE`/`GIR.VIEW` C, SALES không mặc định, legacy ở INV5.2; thông báo Hoàn thành xuất đủ/thiếu. Kho khách hàng (kho ảo) **ngoài MVP**: SN đã xuất hiển thị trạng thái đã xuất cùng PXK/HĐ đích; INV3.5 giữ kho hiện hành của SN. Canonical: 03 WH-GROUP-001…003, §3, §3b, §4, §10; 04 §Quyền ĐNXK và PXK; 02 §B.5; 05 §J; [ADR-0021](decisions/ADR-0021-outbound-common-warehouse-group.md); [runbook INV5.1](../runbooks/inv5.1-outbound-specification.md).

### INV-Q01…Q12 — đã chốt (INV1 Finalization, 08/12/2026)

Thay các đề xuất INV1 bản đầu. Chi tiết canonical tại cột Tham chiếu.

| # | Quyết định BA | Tham chiếu |
|---|---|---|
| INV-Q01 | Chi nhánh là Master Data riêng; một Chi nhánh nhiều kho, kho bắt buộc thuộc một Chi nhánh; không dùng đơn vị tổ chức; không cây, không Data Scope theo Chi nhánh | 03 BRANCH-001, ADR-0019 §2 |
| INV-Q02 | Chặn ngừng Chi nhánh còn kho Active; Chi nhánh của kho khóa từ lần đầu kho được dùng trên chứng từ (kể cả đã kết thúc/hủy) | 03 BRANCH-002 |
| INV-Q03 | **Giữ** `GR.DECLARE_DETAILS`; bảng quyền sửa chi tiết theo trạng thái | 03 GR-DET-01/02, 04 |
| INV-Q04 | **Cho phép** cùng một người xem xét và duyệt cùng PNK; eligibility độc lập từng bước, không bỏ bước | 03 GR-WF-03 |
| INV-Q05 | Role mặc định Mua hàng, `WAREHOUSE_STAFF`, `WAREHOUSE_MANAGER`, `CHIEF_ACCOUNTANT`, `COO` | 04 §Quyền ĐNNK và PNK |
| INV-Q06 | Scope ALL/CREATOR/ASSIGNED/WAREHOUSE; bảng VIEW mặc định; chưa ORG_UNIT/BRANCH | 04 §Quyền ĐNNK và PNK |
| INV-Q07 | Truy vết gốc dòng PR; nút không có quyền chỉ hiện mã + trạng thái | 03 TRACE-01…06 |
| INV-Q08 | QTY-001 cả HĐ → PXK; mã tạm ≤ 2 chữ số; chặn xác định mã chính có SN khi số lượng lẻ; INV2.4 chuẩn hóa validation xuất kho, không đổi workflow | 03 §1e, §9.2 |
| INV-Q09 | DOSSIER_MANAGE CREATOR cho role mặc định có CREATE; migration chỉ thêm grant thiếu (chấp nhận cấp lại grant từng bị thu hồi); Public Demo được tải hồ sơ khi đủ quyền | 04 DOSSIER-PERM-001 |
| INV-Q10 | PROD chưa có ĐNNK/PNK (theo BA); không chuyển đổi workflow cũ; preflight dừng nếu giả định sai | INV1 §9 M6 |
| INV-Q11 | Dùng `INVENTORY.VIEW` + kho cho SN; không thêm `SN_HISTORY.VIEW` | 04 §5 |
| INV-Q12 | **Thay quyết định ban đầu:** ĐNNK giữ số lượng PO từ Nháp; chỉ Hủy (và giảm số lượng) giải phóng | 03 GRR-LIMIT-01, §2c |

### Các quyết định khác

| # | Quyết định | Ghi tại |
|---|---|---|
| Kiến trúc | Stack, module, Procurement ← Inbound, Inventory, phân quyền, workflow | ADR-0001…0007 |
| N1, E1, R1–R5, I5, F1, F1a | Inventory, vòng đời SN, thu hồi GR | 03 §2, ADR-0004 |
| Q1, U5, T1–T9, M1, N2, W3, I7 | Mã tạm, mapping, UoM, cờ SN, tên bảng, mã trạng thái | 03 §1a–1c, ADR-0005, ADR-0008 |
| U1, U3, U6, U8, W1, W2 | Hạn mức, `AVAILABLE_STOCK`, duyệt hai bước, hoàn thành xuất, thu hồi | 03 §3, §10, ADR-0010 |
| U2, U4, U7, I2 | HĐ, dòng HĐ, Product được phép giao | 03 §9, ADR-0009 |
| P1, Q6, M2, I6 | Kho theo user, đánh số, khóa Product, SN | ADR-0006, ADR-0011, ADR-0005 |
| P3 | RBAC + data-level theo người được giao duyệt; chỉ người được giao thấy/duyệt/nhận thông báo | 04 §3, ADR-0006 |
| P4 | Mặc định theo role/bước; không duy nhất → dropdown | 04 §3 |
| H1, H4, H5 | Đề xuất `PENDING`/`APPROVED`/`REJECTED`; không thu hồi xác nhận đang dùng; đề xuất chưa duyệt không tính "đã sử dụng" | 03 §9.2, ADR-0009 |
| H2 | Không quay lại `DRAFT`; hủy từ `DRAFT` hoặc `ACTIVE` khi không còn PR/GIR chưa hủy tham chiếu, bắt buộc lý do (OA6.1 D03, thay đề xuất Phase 5.2.3 "chỉ hủy từ DRAFT") | 03 §9.1 |
| H3 | Không hạn mức riêng theo Product | 03 §9.2 |
| G1–G5 | `execution_status`; điều kiện hoàn thành; lý do khi thiếu; từ chối → `REJECTED`; kho bảo hành không hợp lệ | 03 §3, §10.3, ADR-0010 |
| P2 | Khóa tên dịch | 03 §1c, ADR-0005 |
| A1 | Local storage + metadata DB | ADR-0011 |
| Q4, I4 | Thu hồi/Hủy PO khi không còn GRR chưa Hủy | 03 §6 |
| I1 | Tài liệu thành MVP baseline | 01–05 |
| CM0 | PR/GIR gắn HĐ ở cấp chứng từ; `sales_contract_line_id` chỉ bắt buộc với dòng hàng bán; dòng vật tư; không suy ra dòng HĐ từ Product | 03 §1, §3, §10.1, ADR-0012 |
| CM1 | Vật tư trực tiếp dùng `AVAILABLE_STOCK`; nguồn hàng tách khỏi mục đích sử dụng | 03 §3, ADR-0012 §1.4 |
| CM2 | Bốn luồng GIR; hạn mức dòng PR (A, C) và hạn mức giao dòng HĐ dùng chung (A, B); lượng nhập chỉ tham khảo; người phụ trách nguồn hàng | 03 §3, §5, §10.1, ADR-0012 |
| CM3 | Không trộn hàng bán/vật tư trong PR/GIR ở MVP | 03 §1, §3 |
| CM4 | Phân loại dòng tường minh (schema: CT6) | 03 §1, §3 |
| CM5–CM6 | DEC-19-02 và DEC-19-03 quy định cả hai loại PR dùng mã tạm và một dòng HĐ có thể liên kết nhiều dòng PR. | 03 §1, §1a |
| CT1 | **Sửa đổi PROD5.2a (2026-12-16):** GIR A/C lập theo từng dòng PR của PR `DONE`; hạn mức dòng PR = min(SL dòng PR, SL đã đặt PO `DONE`) − GIR đang chiếm, luồng A thêm hạn mức dòng HĐ. Kiểm tra khi chọn nguồn, Gửi duyệt và Duyệt; không hồi tố. Hủy PO `DONE` chặn khi làm hạn mức nhỏ hơn GIR đang chiếm (PO-CANCEL-GIR, BA chốt PROD5.2b D1); hạn mức chung theo dòng PR (D2); Duyệt kiểm lại như Gửi duyệt (D3). *Superseded:* `PO done` = mọi dòng đặt đủ. | 03 §3 CT1-01…06, §6, ADR-0012 |
| CT10 | GIR A/C dùng `PURCHASE_REQUISITION`. Duy nhất theo (dòng PR, mã chính thực tế), hạn mức chung theo dòng PR. GI kiểm tra tồn theo mã và lô đúng nguồn. | 03 §3, ADR-0012 |
| CT2 | GIR `WAITING_FOR_APPROVE`/`REJECTED`/`APPROVED` chiếm hạn mức, `DRAFT`/`CANCELED` không; kiểm tra khi Gửi duyệt/Duyệt; sửa `REJECTED` không tính trùng; áp cho dòng HĐ và dòng PR. *Implementation (PR code #5): hạn mức dòng HĐ (hàng bán A/B) và dòng PR (A/C) chỉ tính GIR `WAITING_FOR_APPROVE`/`REJECTED`/`APPROVED` (`COMPLETED` → thực xuất), kiểm khi Gửi duyệt và mọi bước Duyệt dưới khóa dòng; lưu `DRAFT` không bị chặn; vật tư không chiếm hạn mức HĐ.* | 03 §10.1, ADR-0010, ADR-0012 |
| CT9 | Luồng C: mục đích sử dụng chỉ tham khảo, kế thừa từ PR nếu có, không bắt buộc | 03 §3, ADR-0012 |
| CT3 | Nguồn tồn khi xuất: A/C chỉ HĐ nguồn = HĐ của GIR; B/D Sales nguồn đã đồng ý. Hàng không SN: FIFO theo thời điểm Duyệt GR trong phạm vi nguồn được phép (C73, C74) | 03 §5, ADR-0013 |
| CT5 | HĐ có Sales phụ trách chỉ định rõ; GR kế thừa Sales phụ trách từ HĐ nguồn (C72). Chỉnh/khóa Sales: CT17. | 03 §5, ADR-0013 |
| CT11 | Chặn Thu hồi GR nếu đang là GR tham chiếu của dòng GIR chưa `CANCELED`; nếu không, vẫn qua kiểm tra tồn kho phụ thuộc; không tự chuyển GR tham chiếu (C75–C77). Lô đã phân bổ: CT14 (đã chốt). | 03 §2.2, §3a |
| CT12 | Chưa nhập kho / Nhập kho một phần / Đã nhập kho là tình trạng của **PO**; chỉ tính GR `APPROVED` còn hiệu lực (C68–C68c) | 03 §1, 02 §A.9 |
| CT13 | GIR B/D phải đủ tồn khả dụng khi Gửi duyệt, không giữ chỗ; GIR A/C Gửi duyệt khi chưa có GR; GI luôn kiểm tra lại (C62, C78, C79). Luồng B/D không có GR tham chiếu | 03 §3, §3a |
| CT14 | Thu hồi GR không SN bị chặn nếu lô đã được GI phân bổ/giữ chỗ hoặc đã xuất; không tự phân bổ lại (C80–C82) | 03 §2.2, ADR-0013 |
| CT15 | Lô giữ Sales phụ trách tại thời điểm Duyệt GR; bất biến (C83). | 03 §5, ADR-0013 |
| CT16 | GIR B/D: một HĐ nguồn → một HĐ đích, một Sales nguồn, một kho; nhiều Product; HĐ nguồn khác → GIR riêng (C84, C85) | 03 §3, ADR-0013 |
| GR tham chiếu khi Thu hồi | Thu hồi hợp lệ → chuyển sang GR `APPROVED` còn hiệu lực sớm nhất của dòng PR, không có → trống (C86, C87) | 03 §2.2, ADR-0013 |
| B/D lưu nháp | GIR B/D lưu `DRAFT` khi chưa đủ tồn; bắt buộc đủ khi Gửi duyệt, kiểm lại khi đồng ý/duyệt (D13, C88) | 03 §3 |
| CT17 | Sales phụ trách HĐ chỉnh khi `DRAFT` theo phân quyền, khóa từ `ACTIVE`; Sales trên lô ghi khi Duyệt GR, bất biến; Sales của lô đồng ý cho mượn B/D; không chuyển giao tồn giữa Sales (C83–C83b, C91) | 03 §5, §9.1, ADR-0013 |
| CT18 | GIR B/D: HĐ nguồn ≠ HĐ đích; cùng HĐ dùng A/C (C89) | 03 §3 |
| CT19 | HĐ nguồn B/D không bắt buộc `ACTIVE`, không được `CANCELED` (C90, C91) | 03 §3 |
| CT4 | Lô theo dòng GR + `inventories` làm tổng + phân bổ GI theo lô đã triển khai (migration `1731974400000`, `1732060800000`, `1734566400000`) | ADR-0013 (cập nhật INV1) |
| CT6 | Phân loại ở **cấp chứng từ**: `purchase_requisitions.category` và `goods_issue_requests.category` (`SALES_GOODS` / `MATERIAL`), không trộn trong một chứng từ; `sales_contract_line_id` nullable (dòng vật tư); `goods_issue_request_lines.purchase_requisition_line_id` + unique theo GIR. Cột mục đích sử dụng (D) để PR 7 | migration `1732147200000` |
| CT8 | Outbound → Procurement qua `ProcurementFacade` (`peekLines`, `lockLinesForIssue`, `poDoneLines`); thứ tự khóa dòng HĐ → dòng PR → GIR; Procurement không phụ thuộc Outbound (không vòng) | ARCHITECTURE §2.1a |
| CT10 | Phương án (b): giá trị mới `PURCHASE_REQUISITION` cho A/C; `SALES_CONTRACT` ngừng dùng, chỉ còn trên GIR `CANCELED` (CHECK); migration dừng nếu còn GIR `SALES_CONTRACT` chưa Hủy | migration `1732147200000` |
| CT7 | Bước 1 GIR `AVAILABLE_STOCK` giữ mã quyền `GIR.SALES_CONFIRM`; người được giao **bắt buộc** là Sales nguồn ghi trên GIR (= Sales trên lô, CT17), API `approvers` chỉ trả người đó; thay IM15 (người tạo chọn bất kỳ ai có quyền) | IM30 |

## Nội dung chuyển tiếp sau nghiệm thu PO0–PO7

- **Nhập kho.** Đã xử lý: câu hướng dẫn ghi “PO đã hoàn tất” (INV0 B14); không có phân công lập ĐNNK, người lập theo quyền và scope (INV1 BA-01, 03 GRR-AUTH-01).
- **Kiểm thử.** Nhãn danh mục fixture UAT bị lỗi dấu khi nạp qua terminal. Theo dõi mã hóa đầu vào của fixture.
- **Giới hạn đã được BA chấp nhận.** Cảnh báo chunk Vite và giới hạn picker/filter đã ghi tại PO6.2b, không chặn đóng PO.
- **Căn cứ.** [BA Final Acceptance](../runbooks/po0-gap-analysis.md#quyết-định-ba-final-acceptance) tại `d47b1ac`.
