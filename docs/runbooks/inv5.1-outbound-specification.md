# INV5.1 — Outbound BA Specification & Canonical Documentation

**Trạng thái:** **CLOSED · BA PASS** (14/12/2026), O1–O5 đã chốt. INV5.1a: **CLOSED · BA PASS** 14/12/2026 ([runbook](inv5.1a-warehouse-group-inbound.md)). Chỉ sửa tài liệu: không đổi code, schema, migration, test hay dữ liệu Dev/Test/PROD; không M2d.
**Ngày:** 14/12/2026 · **Tiếp nối:** [INV5.0](inv5.0-outbound-discovery.md), [INV5.0b](inv5.0b-warehouse-group-discovery.md) · **Thiết kế:** [ADR-0021](../architecture/decisions/ADR-0021-outbound-common-warehouse-group.md)
**Thuật ngữ:** ĐNXK = GIR, PXK = GI. Phương án chọn: **PA2** — ĐNXK theo Nhóm kho, PXK theo kho vật lý.

## 1. Tóm tắt

BA chấp thuận discovery INV5.0 (Q1–Q9, điều chỉnh theo Nhóm kho) và INV5.0b (B1–B11). Quyết định đã đưa vào canonical; runbook này chỉ truy vết, không lặp lại quy tắc. BA chốt O1–O5 (§7) và nghiệm thu INV5.1; không còn điểm nghiệp vụ mở.

## 2. Ma trận truy vết quyết định

| Quyết định | Nội dung tóm tắt | Canonical |
|---|---|---|
| Q1 | Scope A/C/G/W, không đọc ngầm, W theo Nhóm kho (ĐNXK) / kho (PXK) | 04 §1, §Quyền ĐNXK và PXK |
| Q2 | PM lập ĐNXK không cần thuộc kho; PXK lập tại kho được phân công | 03 §3, OUT-GI-02; 04 |
| Q3 | Ứng viên: `GIR_APPROVE` theo Nhóm kho, `GI_APPROVE` theo Chi nhánh; không fallback | 03 §10.2; 04; ADR-0021 §6 |
| Q4 | Nhân viên kho lập PXK; Thủ kho duyệt ĐNXK/PXK; không hardcode chức danh | 04 §2, bảng mặc định |
| Q5–Q6 | Common Workflow, Chuyển giao, hồ sơ, ghi chú, lịch sử, thông báo | 03 §12; 04 §6; ADR-0021 §5 |
| Q7 | HĐ List → Xuất hàng cho HĐ → popup dòng PR → Create; số lượng mặc định = còn được đề nghị; một phân loại; không tạo record trước Lưu | 03 OUT-GIR-01; 02 §B.5; FRONTEND OUT-UI-001 |
| Q7 (PXK) | Tạo PXK từ ĐNXK Đã duyệt qua List Source Selection | 02 §B.5; OUT-UI-001 |
| Q8 | `GI.VIEW_PRICE`, `INVENTORY.VIEW_PRICE`; ĐNXK không giá | 04 §Quyền xem giá |
| Q9 | Không kho khách hàng ảo | OPEN-QUESTIONS §4 |
| B1–B3 | Nhóm kho, một kho một nhóm, Nhóm kho dự án cấu hình duy nhất, độc lập Chi nhánh; ĐNXK tự xác định nhóm; ĐNNK chỉ kho thuộc nhóm; PNK kế thừa kho; nhiều PXK nhiều kho | 03 WH-GROUP-001/002, GRR-01, §3, §4 |
| B4 | Hoàn thành xuất: `GIR.COMPLETE` + nhóm ứng viên Nhóm kho; xét mọi PXK | 03 §10.3, OUT-INV-07; 04 |
| B5 | W của ĐNXK; xem tiến độ tổng thể; không mở rộng PXK/Inventory; TRACE-04 | 04 §Quyền ĐNXK và PXK |
| B6–B7 | A và C nhập Nhóm kho dự án; tiến độ theo kho chỉ ở chi tiết; duyệt khi `PO done`; thông tin động khi đọc | 03 OUT-GIR-02/03, OUT-INV-05/06/08 |
| B8 | Lifecycle Nhóm kho | 03 WH-GROUP-003 (điều kiện đổi cấu hình: O1) |
| B9 | Lifecycle kho sau khi GIR không tham chiếu kho | 03 §1d, BRANCH-002 (ghi chú INV5.1); ARCHITECTURE §2.2 |
| B10 | Điều kiện lập PXK (thay đề xuất lập PXK trước khi có hàng và Q13) | 03 OUT-GI-01…05 |
| B11 | Migration theo mẫu Chi nhánh; preflight; không reset Dev mặc định | ADR-0021 §10; 05 J-MG-01/02; §5 |
| 8 invariant INV5.0b §5 | OUT-INV-01…08 | 03 §3b; 05 §J |

## 3. Tài liệu đã cập nhật

| Tài liệu | Thay đổi |
|---|---|
| [03](../03-BUSINESS-RULES.md) | Trạng thái; Vòng đời Master Data thêm Nhóm kho; BRANCH-002 ghi chú; WH-GROUP-001…003; §1d ngừng kho; GRR-01; §3 Nhóm kho, OUT-GIR-01…03; §3b OUT-INV-01…08; §4 OUT-GI-01…05; §10.2; §10.3; §12 |
| [04](../04-PERMISSIONS.md) | §1 (bốn chỗ Superseded); §2 Thủ kho/Nhân viên kho; §Quyền ĐNXK và PXK (mới); `GI.VIEW_PRICE`; §6 thông báo; D07 |
| [02](../02-BUSINESS-FLOWS.md) | §B ghi chú Nhóm kho; §B.1 1a Superseded; §B.4 mục 3; §B.5 (mới); §F |
| [05](../05-ACCEPTANCE-TESTS.md) | §C ghi chú; §D đánh dấu Superseded; §J (mới, 57 ca gồm E2E) |
| [ADR-0021](../architecture/decisions/ADR-0021-outbound-common-warehouse-group.md) | Mới |
| [ADR-0010](../architecture/decisions/ADR-0010-gir-limits-approval-completion.md) | Ghi chú Superseded một phần |
| [ARCHITECTURE](../architecture/ARCHITECTURE.md) | Module Outbound, Workflow; dòng khóa "đã dùng" |
| [FRONTEND](../architecture/FRONTEND.md) | OUT-UI-001 (mới) |
| [OPEN-QUESTIONS](../architecture/OPEN-QUESTIONS.md) | §1, §4 đóng INV5.0/0b và O1–O5; IM15/27/30 Superseded |
| [ORGANIZATION-AUTHORIZATION](../architecture/ORGANIZATION-AUTHORIZATION.md) | Hai dòng outbound đánh dấu Superseded |
| INV0, INV1, INV4, INV5.0, INV5.0b | Liên kết roadmap/trạng thái |

## 4. Nội dung Superseded

| Nội dung cũ | Thay bởi |
|---|---|
| GIR "và một kho"; "Một GIR có một kho"; GI "cùng kho" với GIR | Nhóm kho (03 §3, §4) |
| ĐNXK/PXK giới hạn theo kho đến milestone xuất kho (04 §1, ba chỗ) | 04 §Quyền ĐNXK và PXK |
| "Quản lý kho phụ trách GI" (03 §10.2, 04 §2); Thủ kho giữ `GI.CREATE` | Q4 |
| Hoàn thành xuất "Quản lý kho … từ màn hình GI" (03 §10.3, 02 §B.4) | B4 |
| GIR mở chặn ngừng kho (03 §1d) | B9 |
| Thông báo "GIR: người duyệt có `GIR.APPROVE` trong kho" (04 §6) | Common |
| Đề xuất lập PXK trước khi có hàng, Q13 trước đó | B10 |
| B/D còn sót: 04 §1 (duyệt hai bước), D07, 02 §B.1 1a `issue_type`, 05 §C/§D, IM15/27/30, ADR-0010, ARCHITECTURE | OA6.3b (chỉ đánh dấu) |

## 5. Migration (kế hoạch, không thực thi)

| Bước | Nội dung | Kiểm soát |
|---|---|---|
| W0 | Backup theo M0 | Diễn tập restore |
| W1 Preflight chỉ đọc | Đếm GIR/GI; kho chưa có Nhóm kho; ĐNNK/PNK chưa Hủy và lô còn tồn ở kho ngoài Nhóm kho dự án | Sai giả định → dừng, báo BA |
| W2a | `warehouse_groups`, `warehouses.warehouse_group_id` nullable, cấu hình Nhóm kho dự án | Không ảnh hưởng dữ liệu cũ |
| W2b | Admin tạo nhóm, gán kho qua UI (Activity History) | Không suy đoán theo tên/mã |
| W2c/W2d | Kiểm không còn NULL → NOT NULL ở bản sau | Mẫu M2c/M2d |
| W3 | GIR `warehouse_id` → `warehouse_group_id` (INV5.3) | GIR hiện có: Dev giữ dữ liệu, chỉ reset khi BA duyệt; Test reset được; PROD có GIR → dừng, báo BA |
| W4 | Grant mới chỉ thêm (như M4/M5) | Không thu hồi |

Không di chuyển tồn, không sửa chứng từ lịch sử, không M2d Chi nhánh.

## 6. Roadmap

Mỗi checkpoint một PR theo `feature-pr`; gate: acceptance đạt + BA PASS.

| Checkpoint | Phạm vi | Phụ thuộc | Acceptance |
|---|---|---|---|
| **INV5.1** BA Specification & Canonical Documentation | Tài liệu này | INV5.0, 5.0b | BA review |
| **INV5.1a** Warehouse Group Master Data & Inbound — **CLOSED · BA PASS** ([runbook](inv5.1a-warehouse-group-inbound.md)) | Danh mục Nhóm kho, trường Nhóm kho trên kho, cấu hình Nhóm kho dự án, WH-GROUP-003, GRR-01 (OUT-INV-08), W1–W2a | 5.1 | J-WG-*, J-IN-*, J-MG-01; regression 05 §I |
| **INV5.2** Authorization & Workflow Candidates — **CLOSED · BA PASS** 14/12/2026 ([runbook, 7/7 UAT](inv5.2-outbound-permissions.md#evidence-ba-uat--14122026)) | Catalog và bộ quyền mặc định ĐNXK/PXK, W4, cấu hình `GIR_APPROVE` theo Nhóm kho và `GI_APPROVE` theo Chi nhánh, scope và ứng viên trên PXK | 5.1a | J-AU-02/04 phần PXK, J-AU-06–08, J-GI-10 |
| **INV5.3** ĐNXK Common — **CLOSED · BA PASS** 14/12/2026 ([triển khai và evidence](inv5.3-gir-common-document.md)) | Common Workflow/Document, luồng Q7, GIR theo Nhóm kho (W3), scope và ứng viên trên ĐNXK, thông tin động, tiến độ theo kho | 5.2 | J-GIR-*, J-AU-01/02/03/04 phần ĐNXK, J-LC-03/04, regression 05 §C |
| **INV5.4 · CLOSED · BA PASS** 15/12/2026 PXK Common ([triển khai và evidence](inv5.4-gi-common-document.md)) | Common Workflow/Document, Source Selection, OUT-GI-01…05, grid lô/SN, Hoàn thành xuất | 5.3 | J-GI-*, J-LC-01/02, 05 §D (ca GI) |
| **INV5.5** Outbound Financial Valuation · **CLOSED · BA PASS** ([triển khai và evidence](inv5.5-outbound-valuation.md)) | INV-FIN-04, `GI.VIEW_PRICE` | 5.4 | J-AU-05, I-IVF-* liên quan |
| **INV5.6** Integration, UAT & Production Readiness · **BA nghiệm thu 15/12/2026; PR chờ CI/merge** ([runbook](inv5.6-outbound-integration-readiness.md)) | Đối ứng từ INV5.5: (1) đồng nhất bộ đếm SN hợp lệ trên giao diện; (2) phân bổ lô không còn khả dụng xử lý tương đương SN (validation feedback, tiến độ phân bổ, giá trị dự kiến). Truy vết/Tra cứu SN/Lịch sử giao dịch, Public Demo, rehearsal W0–W4, BA UAT | 5.1a–5.5 | **J-E2E-01**, J-LC-05/06, J-MG-02 |

## 7. Quyết định O1–O5 (đã đóng)

BA chốt 14/12/2026. Đề xuất ban đầu giữ ở cột cuối để truy vết.

| # | Quyết định BA | Canonical | Đề xuất ban đầu |
|---|---|---|---|
| O1 | Thiết lập Nhóm kho dự án lần đầu và đổi khi chưa phát sinh chứng từ nhập/xuất liên quan; đã phát sinh (kể cả Đã hủy) → không đổi; đổi tên vẫn được | 03 WH-GROUP-003; 05 J-WG-10/11; ADR-0021 §10 | Chặn khi còn chứng từ chưa kết thúc hoặc tồn dương |
| O2 | Hoàn thành xuất dùng chung nhóm `GIR_APPROVE`; cần `GIR.COMPLETE` + thuộc nhóm của Nhóm kho; không bắt buộc là người đã duyệt | 03 §10.3; 04; 05 J-LC-02/02a; ADR-0021 §6 | Như quyết định |
| O3 | `GI.VIEW_PRICE` mặc định ADMIN, CHIEF_ACCOUNTANT, COO, PURCHASING, WAREHOUSE_MANAGER; DIRECTOR thủ công; không thay quyền đọc và scope | 04 §Quyền xem giá; 05 J-AU-09 | Như quyết định |
| O4 | PM mặc định `GIR.CREATE` + `GIR.VIEW` C; SALES không mặc định; Admin cấu hình thêm; không scope theo HĐ, không ngoại lệ chức danh, không tự chuyển `GIR.VIEW` không scope cũ thành ALL; **INV5.2 phải ghi phương án xử lý grant legacy**, bảo vệ quyền tùy chỉnh | 04 §Quyền ĐNXK và PXK; 05 J-AU-07/08 | Bỏ `GIR.VIEW` của SALES |
| O5 | Common Notification cho người lập ĐNXK khi Hoàn thành xuất, phân biệt đủ/thiếu, dẫn tới chi tiết | 03 §10.3; 04 §6; 05 J-LC-07 | Thông báo người tạo |

Không phát hiện mâu thuẫn giữa quyết định BA và rule canonical còn hiệu lực ngoài các mục đã đánh dấu Superseded ở §4.

## 8. Kiểm chứng

| Kiểm tra | Kết quả |
|---|---|
| Phạm vi | Chỉ `docs/`; `prod3-execution.md` không đổi |
| `git diff --check` | PASS |
| Grep rule cũ còn hiệu lực | "và một kho", "cùng kho", "Quản lý kho phụ trách GI", "đến milestone xuất kho", "hai bước cho GIR" — chỉ còn trong ghi chú Superseded |
| Không chạy | Test, build, trình duyệt, DB |
