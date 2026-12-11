# PRE-INV3 — Inventory Readiness

**Trạng thái:** **CLOSED — BA PASS** (12/12/2026). Quyết định BA ở §5. Baseline `main` `32b0d46`. Chỉ sửa tài liệu; không đổi application code, schema hay test. Không đăng ký hay chạy M2d. Không tác động Test DB và PROD.

BA đã duyệt Q1–Q4 của báo cáo Inventory Roadmap: migrate Dev giữ dữ liệu; B20 là Thu hồi PNK đã duyệt; B24 thành INV3.5; đánh giá B20 trước INV3.1.

## 1. Đồng bộ Dev DB

| Bước | Kết quả |
|---|---|
| Trạng thái trước | `localhost:5442/mini_erp`: 47/58 migration, cuối `Branches1735430400000` (khớp [B23 §Môi trường](b23-common-document-save.md)) |
| Preflight chỉ đọc | ĐNNK/PNK `WAITING_FOR_APPROVE` 0 (M6); chi tiết PNK có vị trí/bảo hành dạng text 0; role trùng mã `WAREHOUSE_STAFF`/`CHIEF_ACCOUNTANT`/`COO` 0 (M1); kho chưa có Chi nhánh 0; ĐNNK 0, PNK 0 |
| Backup | `pg_dump -Fc` ra file ngoài repository (`mini-erp-backups/dev-pre-inv3-20261212.dump`, 67 bảng dữ liệu, `pg_restore -l` đọc được) |
| Áp dụng | `pnpm migration:run`: 11 migration thành công, từ `BranchWorkflowCandidates1735603200000` đến `DocumentDraftApprovers1736467200000`. Preflight QTY-001 không phát hiện vi phạm |
| Trạng thái sau | Dev 58/58, khớp danh sách đăng ký trong `data-source.ts`. M2d chưa đăng ký. Test DB vẫn 58, không bị tác động |

Rollback: restore bản backup trên. Các migration có `down` chặn khi đã phát sinh dữ liệu mới, theo M9.

## 2. Đồng bộ roadmap

- [inv1 §9](inv1-inventory-specification.md#9-backlog): B20 theo nghĩa của Gap Analysis là Thu hồi PNK đã duyệt. Truy vết hàng hóa không còn mã B20 và vẫn thuộc INV3.4; không tạo backlog mới.
- [inv1 §10](inv1-inventory-specification.md#10-roadmap): thêm INV3.5 (B24) sau INV3.4, trước INV4; INV4 phụ thuộc cả INV3.5.
- [Gap Analysis](inv0-inventory-discovery.md): B20 chuyển sang ASSESSED; B24 chuyển sang FIX WITH INVENTORY với mã INV3.5.
- [03 §5b](../03-BUSINESS-RULES.md): dẫn chiếu INV3.5. Nội dung INV-CUR-01…03 giữ nguyên.
- Lưu ý: [05 §B](../05-ACCEPTANCE-TESTS.md) dùng B01–B26 làm mã ca nghiệm thu (ví dụ B20 là ca tranh chấp Thu hồi GR và Gửi duyệt GI). Đây là không gian mã khác với Gap Bxx, nên không đổi.

## 3. Đánh giá B20

Spec: [03 §2.2](../03-BUSINESS-RULES.md). Code: `GrService.leave` → `reverseApproval` (`apps/api/src/modules/inbound/gr.service.ts`) → `InventoryFacade.reverseReceipt` (`apps/api/src/modules/inventory/inventory.service.ts`). Mọi bước chạy trong một transaction có khóa theo thứ tự: dòng PR → GIR → dòng PO → `inventories` → lô → SN.

| Yêu cầu 03 §2.2 | Implementation | Test hiện có |
|---|---|---|
| Lô có giữ chỗ, phân bổ hoặc đã xuất thì chặn | `GR_STOCK_IN_USE`: có allocation, on hand ≠ received, reserved ≠ 0, hoặc lô được chọn trên GI chưa Hủy | `outbound.int.spec.ts`: "a GR whose PR line has a live GI cannot be recalled… (C80–C82, CT11, CT14)" |
| SN trên GI chưa Hủy thì chặn, kể cả Nháp/Bị từ chối | `GR_STOCK_IN_USE` theo `goods_issue_serials` | "serials on a GI that is not canceled block the recall…" |
| GR tham chiếu đầu tiên trên GIR chưa Hủy (CT11) | `GR_REFERENCED_BY_GIR` | "the first GR shown on a live GIR cannot be recalled…" |
| GIR đã có GI chưa Hủy thì chặn mọi GR của dòng PR | `GR_LINKED_TO_GOODS_ISSUE` | C80–C82 ở trên |
| Không hoàn tác một phần | Kiểm hết rồi mới xóa; lỗi thì rollback | Ngầm định qua các test chặn |
| Hoàn tác tồn, lô, SN, giao dịch, tiến độ PO; giữ `goods_receipt_details` và lịch sử | Trừ `inventories.on_hand`, xóa lô/SN/giao dịch IN, `applyReceipt(-1)` | "recall undoes the receipt (stock, lots, serials, movements, PO progress) and keeps details + history; re-approval records it once" |
| Duyệt lại ghi nhận theo dữ liệu GR tại thời điểm đó | Duyệt chạy lại đường ghi nhận lô/SN | Test trên ("re-approval records it once"); I-PG-01/02 trong `inbound.int.spec.ts` |
| Tranh chấp với GI | Thứ tự khóa của ADR-0004/ADR-0013 | "recall racing a GI submit on the same lot…", "a GI being created on the GIR meanwhile is serialized…" |
| List PNK khớp Detail | `canRecall` dùng chung | "GR rows (BA01): Thu hồi/Hủy flags equal the detail…" |

**Kết luận:** không phát hiện lỗi hay gap chặn INV3.1. Hệ quả cho INV3:

- Không có ledger đảo. INV3.1 (I-IVF-05) và INV3.2 (I-INV-02) chỉ đọc lô và giao dịch còn hiệu lực. Lịch sử Thu hồi nằm ở Activity History của PNK.
- Chưa có test nào ghi tên I-IVF-05 vì giá trị tồn chưa tồn tại. Cần bổ sung ở INV3.1.
- Lưu ý cho INV3.5: thu hồi xóa `inventory_serials` và lô. Nếu INV3.5 lưu thông tin hiện tại (vị trí, bảo hành) và lịch sử theo SN/lô, thì cần quyết định cách xử lý khi thu hồi (xem §5).

## 4. Phạm vi đề xuất INV3.1 — Tồn và lô

Hiện trạng: đã có `GET /inventories` (Kho + PN: thực tế, giữ chỗ, khả dụng) và `GET /inventories/lots` (lô: nguồn HĐ, Sales, PNK, thực tế/giữ chỗ/khả dụng, số SN theo trạng thái), cùng `InventoryPage` và `InventoryLotsPage`. Cả hai đọc theo `INVENTORY.VIEW` và `user_warehouses` (04 §5). `INVENTORY.VIEW_PRICE` chưa có trong catalog: PriceAuthorization và seed ghi "follows at INV3".

Phạm vi:

1. Permission `INVENTORY.VIEW_PRICE` theo INV-FIN-03 và I-IVF-06: mặc định **ADMIN, CHIEF_ACCOUNTANT, COO, PURCHASING, WAREHOUSE_MANAGER** (5 role). ADMIN nhận quyền qua catalog trigger khi migration thêm mã quyền, nên migration chỉ cần **thêm** grant cho 4 role nghiệp vụ còn lại. Không cấp WAREHOUSE_STAFF. DIRECTOR do Admin cấp thủ công. Seed được cập nhật tương ứng.
2. Đơn giá nhập kho tham khảo của lô đọc qua chuỗi lô → dòng PNK → dòng ĐNNK → dòng PO, không snapshot (INV-FIN-01, INV-FIN-06, ADR-0020).
3. Giá trị tồn tham khảo theo lô và tổng hợp theo Kho + PN bằng Σ lô (INV-FIN-02). Chi tiết lô gồm đơn giá nguyên tệ, tỷ giá và đơn giá VND (INV-FIN-05).
4. Backend bỏ trường giá khi người dùng thiếu `VIEW_PRICE`; không thấy lô ngoài kho được xem (I-IVF-04, INV-LOOKUP-04).
5. Hiển thị riêng thực tế, giữ chỗ và khả dụng theo Kho + PN và theo lô (INV-LOOKUP-01, I-INV-01). Phần này cơ bản đã có; cần rà lại theo Common List.
6. Lô của PNK đã thu hồi không còn giá trị (I-IVF-05).

Acceptance gate: I-INV-01, I-IVF-01…06; regression price authorization (I-PRC-*) và thu hồi PNK.

Dependency: Dev và Test đủ 58 migration (đạt). Không phụ thuộc M2d. Không nằm trong phạm vi: lịch sử giao dịch (INV3.2), SN (INV3.3), truy vết (INV3.4), INV-CUR (INV3.5), giá trị xuất (INV-FIN-04, outbound).

## 5. Quyết định BA

BA PASS ngày 12/12/2026.

1. **Q1.** Trong INV3.1, chuẩn hóa hai trang Inventory theo Common List: search, filter, sort và pagination phía server, URL state theo quy chuẩn hiện có.
2. **Q2.** Giá trị tồn tham khảo hiển thị bằng VND. Chi tiết lô hiển thị đơn giá nguyên tệ, tỷ giá và đơn giá nhập kho tham khảo. Tuân thủ INV-FIN. Người thiếu `INVENTORY.VIEW_PRICE` không nhận bất kỳ thông tin tài chính nào, ở cả API và UI.
3. **Q3.** Hoãn quyết định về Thu hồi PNK sau khi đã cập nhật vị trí/bảo hành đến lúc đặc tả INV3.5.
4. **B20.** Chấp nhận trạng thái ASSESSED, không có blocker. INV3.1 bổ sung kiểm chứng I-IVF-05.
5. **`INVENTORY.VIEW_PRICE`.** Giữ nguyên canonical: 5 role mặc định (gồm ADMIN), DIRECTOR cấp thủ công (§4 mục 1).

## 6. Xác minh

Theo VERIFY-001: chỉ đọc bảng `migrations`, chạy các truy vấn preflight và migration trên Dev. Không chạy jest, regression hay Playwright vì chỉ thay đổi tài liệu. Bằng chứng B20 dựa trên đọc source và tên test hiện có; không chạy lại test trong checkpoint này.
