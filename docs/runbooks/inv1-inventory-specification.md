# INV1 — Inventory Business Specification & Documentation

**Trạng thái:** INV1 Finalization — **BA đã nghiệm thu PASS** (08/12/2026). Chỉ sửa tài liệu: không đổi application code, schema, migration, executable test hay cấu hình môi trường. INV2 bắt đầu theo chỉ đạo riêng của BA.
**Ngày:** 08/12/2026 · **Tiếp nối:** [INV0](inv0-inventory-discovery.md) · **Thiết kế:** [ADR-0019](../architecture/decisions/ADR-0019-inventory-inbound-common.md)
**Thuật ngữ:** ĐNNK = GRR, PNK = GR, ĐNXK = GIR, PXK = GI. **[ĐX]** = thiết kế kỹ thuật/UI đề xuất để hiện thực nghiệp vụ đã chốt; không được mâu thuẫn với nghiệp vụ canonical.

## 1. Executive summary

BA đã chốt BA-01…BA-09 và INV-Q01…INV-Q12. Các quyết định đã được đưa vào tài liệu canonical (03, 04, 02, 05, ADR-0019, FRONTEND, ARCHITECTURE, ORGANIZATION-AUTHORIZATION, OPEN-QUESTIONS). Không còn câu hỏi nghiệp vụ INV nào mở. Thay đổi lớn so với INV1 bản đầu:

- **INV-Q12 thay quyết định hạn mức cũ.** Mọi ĐNNK chưa Hủy, kể cả Nháp và Bị từ chối, giữ số lượng dòng PO. Code hiện tại chưa làm như vậy; INV2.6 sẽ sửa.
- **Giữ `GR.DECLARE_DETAILS`** (Q03). Cho phép **cùng một người** vừa xem xét vừa duyệt PNK (Q04).
- **Thêm ba role mặc định** `WAREHOUSE_STAFF`, `CHIEF_ACCOUNTANT`, `COO` (Q05). Scope là A/C/G/W (Q06).
- **Khóa Chi nhánh của kho** từ lần đầu kho được dùng trên chứng từ (Q02).
- **Truy vết:** nút không có quyền chỉ hiện mã và trạng thái (Q07).
- **QTY-001** áp dụng cả cho HĐ, mã tạm và validation xuất kho (Q08).

BA nghiệm thu: **PASS**.

## 2. Baseline

| Mục | Giá trị |
|---|---|
| Branch | `main` |
| HEAD | `8df89e35099d7c0c507c659d3743e122e595dc81` (PROD4.1) |
| Working tree trước INV1 | `M AGENTS.md` (thay đổi có sẵn của người dùng), `?? docs/runbooks/inv0-inventory-discovery.md`, một runbook PROD riêng tư untracked (không thuộc repo). Cả ba giữ nguyên |
| Working tree trước Finalization | Như trên, cộng các thay đổi INV1 bản đầu chưa commit: 15 file `docs/` sửa, `ADR-0019` và runbook này là file mới |
| Môi trường | Không chạy Dev/Test/PROD; không truy cập DB. Hiện trạng implementation xác minh bằng đọc source (chỉ đọc) |

## 3. Decision traceability matrix

| Quyết định | Nội dung tóm tắt | Canonical |
|---|---|---|
| BA-01 Authorization | Common Authorization; người lập không cần thuộc kho/Chi nhánh và không cần phân công; kiểm quyền đọc nguồn | 03 GRR-AUTH-01/02, GR-AUTH-01/02; 04 §1, §Quyền ĐNNK và PNK |
| BA-01 Candidates | Nhóm Global/Branch; không fallback; lưu Nháp được nhưng chặn Gửi; đổi kho thì kiểm lại; đổi cấu hình không chuyển giao chứng từ | 03 GRR-WF-02/03, GR-WF-02; 04; ADR-0019 §4; ORGANIZATION-AUTHORIZATION §4.5 |
| BA-02 Workflow | ĐNNK một cấp; PNK Xem xét → Duyệt; Xem xét lưu chi tiết và chuyển trạng thái trong một transaction | 03 §2a, §2b, §6; 02 §A.8–8e; 04 §6 |
| BA-03 Kế thừa | PNK kế thừa nguyên ĐNNK; tối đa một PNK chưa Hủy | 03 §2, GR-01; 02 §A.6, 8f |
| BA-04 Tiến độ PO | Bốn đại lượng, tính khi đọc | 03 §2c (đã cập nhật theo Q12); 02 §A.9a |
| BA-05 Common Document | Hồ sơ, ghi chú, lịch sử, thông báo | 03 GRR-DOC-01, GR-DOC-01, §12; 02 §F |
| BA-06 Inventory | Không dùng reversal ledger; tra cứu tồn/lô/giao dịch/SN; truy vết | 03 §2.2, §5, §5a; 02 §E, §G; ADR-0019 §8 |
| BA-07 Số lượng | QTY-001 | 03 §1e |
| BA-08 Hồ sơ | DOSSIER_MANAGE CREATOR mặc định | 04 DOSSIER-PERM-001 |
| BA-09 Docs First | Đánh dấu ADR/quy tắc lịch sử | §5 bên dưới |
| INV-Q01 | Chi nhánh là Master Data riêng, không dùng đơn vị tổ chức, không cây, không làm scope | 03 BRANCH-001; ADR-0019 §1–3 |
| INV-Q02 | Chặn ngừng Chi nhánh còn kho Active; khóa Chi nhánh của kho từ lần dùng đầu | 03 BRANCH-002; ADR-0019 §3; FRONTEND INV-UI-001; 05 I-BR-06…10 |
| INV-Q03 | Giữ `GR.DECLARE_DETAILS`; quyền sửa chi tiết theo từng trạng thái | 03 GR-DET-01/02; 04 §1, bảng quyền; 05 I-GR-07, 20, 21, B08 |
| INV-Q04 | Cho phép cùng người xem xét và duyệt; kiểm eligibility độc lập, không bỏ bước | 03 GR-WF-03; 02 §A.8d; 05 I-GR-22 |
| INV-Q05 | Role mặc định và bộ quyền nghiệp vụ | 04 §2, §Quyền ĐNNK và PNK (bảng mặc định); 05 I-AU-12/13 |
| INV-Q06 | Scope A/C/G/W; VIEW mặc định; chưa có ORG_UNIT/BRANCH | 04 §Quyền ĐNNK và PNK; 05 I-AU-10/11/14 |
| INV-Q07 | Truy vết gốc dòng PR; nút không có quyền chỉ hiện mã và trạng thái; backend giới hạn dữ liệu | 03 TRACE-01…06; 04; 02 §G; ADR-0019 §8; 05 I-TR-* |
| INV-Q08 | QTY-001 từ HĐ đến PXK; mã tạm; chặn xác định mã chính có SN khi số lượng lẻ; INV2.4 chuẩn hóa validation xuất kho | 03 §1e, §9.2; 05 I-QT-01…09 |
| INV-Q09 | Migration chỉ thêm grant thiếu; Public Demo được tải hồ sơ khi đủ quyền | 04 DOSSIER-PERM-001, §Quyền ĐNNK và PNK; 05 I-DP-* |
| INV-Q10 | PROD chưa có ĐNNK/PNK; không chuyển đổi workflow cũ; preflight dừng nếu giả định sai | §7 M6; 05 I-MG-03 |
| INV-Q11 | Dùng `INVENTORY.VIEW` + kho; không thêm `SN_HISTORY.VIEW` | 04 §5; 03 INV-LOOKUP-04; 05 I-INV-03/04 |
| INV-Q12 | Giữ số lượng từ Nháp; chỉ giảm số lượng hoặc Hủy mới giải phóng | 03 §1, GRR-LIMIT-01, §2c; 02 §A.5, 9a; ADR-0019 §6; ARCHITECTURE §2.2; 05 I-GRR-07, 10…17, I-PG-01/02 |

Tất cả INV-Q đã chuyển sang [OPEN-QUESTIONS §4](../architecture/OPEN-QUESTIONS.md#4-đã-đóng).

## 4. Kết quả R01–R04

### R01 — Phân loại security findings

Đã đối chiếu source: `inbound.controller.ts`, `inbound.service.ts` (`checkGrrLimits`, `grrsAvailableForGr`, khai báo chi tiết dòng 248–253), `seed.ts`.

| ID | Phát hiện | Phân loại | Đối ứng | Test |
|---|---|---|---|---|
| SG-01 | API dòng PO khả dụng và tạo ĐNNK chỉ cần `GRR.CREATE` (`inbound.controller.ts:61-65`), không kiểm `PO.VIEW` + scope. Từ OA, PO đã dùng Data Scope | **Lỗ hổng authorization thực tế:** người có `GRR.CREATE` đọc được dòng PO ngoài scope PO | INV2.5: kiểm quyền đọc PO ở picker, API dòng và khi lưu; trả 404 | I-AU-01…03, I-AU-15 |
| SG-02 | Tạo PNK từ ĐNNK chỉ kiểm `GR.CREATE` + kho | **Khoảng cách với mục tiêu.** Theo model hiện hành, ĐNNK đọc theo kho và picker lọc theo kho của người gọi, nên hành vi nhất quán với model đó | INV2.5: kiểm `GRR.VIEW` + scope | I-AU-04 |
| SG-03 | Người tạo đọc ĐNNK/PNK ngoài kho (đọc ngầm) | **Khoảng cách với mục tiêu.** Đây là ngoại lệ tạm đã ghi nhận ở ADR-0018 §7 | INV2.5: đọc theo VIEW scope C/G | I-AU-06 |
| SG-04 | Người duyệt là bất kỳ ai có quyền duyệt và thuộc kho | **Khoảng cách với mục tiêu** | INV2.2/2.6: dùng ứng viên theo Chi nhánh | I-CD-* |
| SG-05 | `assertWarehouse` bắt người lập phải thuộc kho | **Khoảng cách với mục tiêu.** Hiện chặt hơn mục tiêu, không phải lỗ hổng | INV2.5: bỏ với ĐNNK/PNK; giữ cho outbound | I-AU-05 |
| SG-06 | `GR.DECLARE_DETAILS` cho sửa chi tiết PNK của người khác trong kho | **Hành vi BA chấp nhận** (Q03). Code hiện chỉ kiểm permission + kho; mục tiêu bổ sung `GR.VIEW` + scope và giới hạn ở Nháp/Bị từ chối | INV2.7 | I-GR-07, 20, 21 |
| SG-07 | Truy vết, tra cứu SN và tham chiếu nguồn có thể lộ chứng từ ngoài quyền | **Rủi ro cần kiểm soát khi xây tính năng mới** | INV3.3/3.4: kiểm quyền từng nút ở backend; nút không có quyền chỉ trả mã và trạng thái | I-TR-04/06, I-INV-03/04 |
| SG-08 | Public Demo tải được hồ sơ khi có `*.DOSSIER_MANAGE` | **Hành vi BA chấp nhận** (Q09), trong giới hạn bảo vệ hiện có | Không đổi | I-DP-05 |
| SG-09 | Kế toán trưởng/COO không có `GRR.VIEW` nhưng duyệt PNK | **Rủi ro khi xây tính năng mới:** workflow có thể không thực hiện được nếu màn duyệt đòi quyền đọc nguồn | INV2.7: duyệt PNK không đòi đọc ĐNNK; nguồn hiển thị mã và trạng thái | I-AU-14 |

### R02 — Dọn quy tắc lịch sử

Mỗi nội dung bị thay thế được đánh dấu **Superseded** ngay tại chỗ, kèm tham chiếu quyết định thay thế. Danh sách ở §5.

### R03 — Phạm vi số lượng

QTY-001 áp dụng từ HĐ đến PXK (03 §1e, §9.2). INV2.4 chỉ chuẩn hóa validation số lượng của ĐNXK/PXK, gồm việc bỏ CHECK chỉ nhận số nguyên của PXK; không đổi workflow xuất kho (I-QT-08).

### R04 — Migration Chi nhánh

Xem §7 M2. Thứ tự: preflight → thêm schema nullable → gán theo file BA xác nhận → kiểm đủ → NOT NULL ở bước sau, có điều kiện dừng.

## 5. Quy tắc lịch sử đã Superseded

| Quy tắc cũ | Vị trí đánh dấu | Thay bởi |
|---|---|---|
| Hạn mức ĐNNK chỉ tính Chờ duyệt + Đã duyệt; Nháp không chiếm; Từ chối giải phóng | 03 §1, GRR-LIMIT-01; ADR-0019 §1.5, §6; ARCHITECTURE §2.2 | INV-Q12 |
| Bộ đếm "cam kết" trên dòng PO | ADR-0003; ADR-0019 §6 | ADR-0019 §6 |
| PNK duyệt một bước | ADR-0007 (ghi chú sửa đổi); 03 §2b | BA-02 |
| Người duyệt kho theo `user_warehouses` (`wf.eligibleApprovers`) | ADR-0006, ADR-0018 §7, 04 §1 | Ứng viên theo Chi nhánh (BA-01) |
| Người tạo luôn đọc được chứng từ của mình (ĐNNK/PNK) | ADR-0006 (dòng ngoại lệ); ORGANIZATION-AUTHORIZATION §7 | BA-01, Q06 |
| `WAREHOUSE_MANAGER` giữ cả quyền lập và duyệt ĐNNK/PNK | 04 §Quyền ĐNNK và PNK | Q05 |
| Số lượng tối đa 3 chữ số thập phân (DEC-19-07, dòng HĐ, IM8) | 03 §1d, §1e, §9.2; OPEN-QUESTIONS IM8 | QTY-001, Q08 |
| FIFO, luồng B/D `AVAILABLE_STOCK` | Khối lịch sử 03 §3, §5; 02 §B, §D; ADR-0013 | OA6.3a/b/c (đã có từ INV1) |
| Đề xuất INV1 bản đầu: gỡ `DECLARE_DETAILS`, cấm cùng người hai bước, câu hỏi INV-Q mở | OPEN-QUESTIONS §4; ADR-0019 §2 | Q03, Q04, Q01…Q12 |

## 6. Tài liệu thay đổi

| Tài liệu | Thay đổi trong Finalization |
|---|---|
| [03](../03-BUSINESS-RULES.md) | BRANCH-002; §1 hạn mức ĐNNK; §1e mã tạm, xác định mã chính, xuất kho; §2 tham chiếu GR-DET; GRR-WF-02 (lưu Nháp, cấu hình); GRR-LIMIT-01 viết lại; GR-WF-03; GR-DET-01 (bảng quyền)/02; §2c; TRACE-02/04; INV-LOOKUP-04; §9.2 |
| [04](../04-PERMISSIONS.md) | §1 ngoại lệ PNK; §2 vai trò; scope đã chốt; `GR.DECLARE_DETAILS`; bảng quyền mặc định; Candidate không cấp quyền; truy vết; Public Demo; §5 SN; DOSSIER-PERM-001 |
| [02](../02-BUSINESS-FLOWS.md) | §A.5 giữ số lượng; §A.8, 8c, 8d; §A.9a; §G |
| [05](../05-ACCEPTANCE-TESTS.md) | B08; §I: thêm I-BR-06…10, I-CD-09…11, I-AU-10…15, I-GRR-10…17, I-GR-20…22, I-QT-06…08, I-INV-04, I-TR-06, I-DP-04/05, I-MG-03 (viết lại)/04, I-RG-01; sửa I-GRR-07, I-PG-01/02, I-TR-04, I-DP-03 |
| [ADR-0019](../architecture/decisions/ADR-0019-inventory-inbound-common.md) | Trạng thái; quyết định 3, 5, 7…10; phương án loại; §3 vòng đời; §6; §8 |
| [ADR-0006](../architecture/decisions/ADR-0006-permission-model.md) | Ghi chú Superseded |
| [ARCHITECTURE](../architecture/ARCHITECTURE.md) §2.2 | Cơ chế hạn mức ĐNNK |
| [ORGANIZATION-AUTHORIZATION](../architecture/ORGANIZATION-AUTHORIZATION.md) §4.5, §7 | Đổi trạng thái đã chốt; `DECLARE_DETAILS` |
| [OPEN-QUESTIONS](../architecture/OPEN-QUESTIONS.md) | Chuyển INV-Q01…Q12 từ §1 sang §4 |
| [FRONTEND](../architecture/FRONTEND.md) INV-UI-001 | Khóa Chi nhánh, giữ số lượng, khai báo chi tiết của nhân viên kho, truy vết |
| Runbook này | Viết lại cho Finalization |

Các thay đổi INV1 bản đầu (01, ADR-0003/0004/0007/0013/0018) vẫn giữ nguyên.

## 7. Migration plan

Chỉ lập kế hoạch; không thực thi, không truy cập PROD.

| Bước | Nội dung | Điều kiện dừng / kiểm soát |
|---|---|---|
| M0 Backup | Backup DB và storage hồ sơ theo [PROD2](prod2-production-deployment.md); ghi lại phiên bản | Diễn tập restore trên bản sao |
| M1 Preflight (read-only) | Liệt kê kho; tìm giá trị số lượng quá 2 chữ số thập phân trên mọi cột số lượng (gồm dòng HĐ); hàng SN có số lẻ; **số ĐNNK/PNK hiện có** (giả định Q10 là 0 trên PROD); grant hiện tại của các role mặc định; danh sách role đã tồn tại có mã trùng `WAREHOUSE_STAFF`/`CHIEF_ACCOUNTANT`/`COO` | Bất kỳ giả định nào sai → dừng, báo cáo BA |
| M2a Chi nhánh — schema | Migration tạo `branches` và `warehouses.branch_id` **nullable**, chưa có NOT NULL. Ứng dụng bắt buộc chọn Chi nhánh khi tạo/sửa kho. Kho chưa có Chi nhánh không có ứng viên nên không Gửi được (không fallback) | Không ảnh hưởng dữ liệu cũ |
| M2b Gán Chi nhánh | BA cung cấp file đã xác nhận: Chi nhánh (mã, tên) và kho → Chi nhánh. Admin tạo Chi nhánh và gán kho qua UI/API thông thường (có Activity History) | Không suy từ tên kho hay đơn vị tổ chức. Kho thiếu trong file → không gán, báo cáo |
| M2c Kiểm tra | `SELECT … WHERE branch_id IS NULL` phải rỗng | Còn kho chưa gán → không chuyển sang M2d |
| M2d NOT NULL | Migration riêng, phát hành ở **bản sau** khi M2c đạt trên môi trường đích. Đầu migration kiểm còn NULL thì raise lỗi và rollback toàn bộ, không đặt constraint | Mọi môi trường (BA R01/R02): bản 1 chỉ M2a; Admin gán qua UI; bản 2 đăng ký M2d. Không script/file mapping, không Clean Reset DEV. Trạng thái: M2a + M2b/M2c đạt trên DEV (08/12/2026); M2d chưa đăng ký, chờ PROD mapping |
| M3 Ứng viên | Thêm `branch_scoped`/`branch_id`; tạo nhóm mới rỗng. Admin cấu hình theo Chi nhánh trước khi mở cho người dùng. Nhóm PR/PO giữ nguyên. *Đã triển khai INV2.2:* `BranchWorkflowCandidates1735603200000` | I-CD-07 |
| M4 Permission/role | Thêm mã quyền mới và grant ADMIN theo convention. Tạo role `WAREHOUSE_STAFF`, `CHIEF_ACCOUNTANT`, `COO` nếu chưa có. Grant mặc định (04) chỉ **thêm** khi chưa có; không sửa/xóa grant hiện có. Việc thu hẹp quyền của `WAREHOUSE_MANAGER` chỉ áp vào seed mới; trên hệ thống đã triển khai, Admin tự quyết định theo báo cáo M1 vì migration không thu hồi grant | I-AU-12, I-DP-03 |
| M5 Quyền hồ sơ | Thêm `X.DOSSIER_MANAGE` C cho role mặc định đang có `X.CREATE` mà chưa có grant đó. Không áp cho role tùy chỉnh. Chấp nhận có thể cấp lại grant Admin từng thu hồi (Q09). *Đã triển khai INV2.3 (PR/PO):* `DefaultDossierPermissions1735689600000`; GRR/GR theo INV2.6/2.7 | I-DP-01…04 |
| M6 Chứng từ trung gian | Q10: PROD không có ĐNNK/PNK. Không viết logic chuyển đổi. Nếu M1 tìm thấy ĐNNK/PNK → dừng, báo cáo BA. Dev/Test: reset | I-MG-03 |
| M7 Số lượng | Cột số lượng thành `numeric` không ép scale + CHECK ≤ 2 chữ số thập phân (dòng chứng từ thêm ≤ 999.999.999,99) để DB từ chối thay vì làm tròn (BA01, BA02); preflight trong chính migration, có vi phạm thì raise lỗi và liệt kê, không sửa dữ liệu | I-QT-03, I-QT-05, I-QT-09 |
| M8 Xác minh | `RECONCILE_SQL`; đếm chứng từ/lô/SN trước và sau; kiểm quyền demo; smoke test theo role | I-MG-02, I-MG-04 |
| M9 Rollback | Down migration: scale về 18,3 không mất dữ liệu; bỏ `branch_id` sau khi xuất file gán; bỏ nhóm/role mới khi chưa được dùng. Nếu đã có chứng từ dùng trạng thái mới hoặc grant mới → restore backup M0 | Diễn tập trên bản sao |

## 8. Acceptance criteria coverage

[05 §I](../05-ACCEPTANCE-TESTS.md#i-nhập-kho-theo-common-inv1) có 106 ca: Chi nhánh 10, ứng viên 11, authorization 15, ĐNNK 17, PNK 22, số lượng 8, tiến độ PO 3, tồn/SN 4, truy vết 6, hồ sơ 5, migration 4, regression 1.

| Yêu cầu §8 của BA | Ca |
|---|---|
| Vòng đời Chi nhánh, khóa Chi nhánh của kho | I-BR-01…10 |
| Ứng viên Global/Branch, thiếu ứng viên | I-CD-01…11 |
| Đổi kho và eligibility | I-GRR-03, I-CD-06 |
| Authorization theo scope; nguồn qua API trực tiếp | I-AU-01…15 |
| Quyền mặc định và migration grant | I-AU-12/13, I-DP-01…05 |
| Giữ số lượng ĐNNK mọi trạng thái; đồng thời; giải phóng | I-GRR-07, 10…17 |
| Tiến độ PO không double-count | I-PG-01/02 |
| PNK kế thừa, dòng bất biến | I-GR-01/02, 08 |
| Quyền khai báo chi tiết theo trạng thái | I-GR-07, 11, 20, 21 |
| Xem xét atomic; trùng người xem xét/duyệt; optimistic concurrency | I-GR-05/06, 22, 09, 19 |
| Duyệt cuối và nhất quán tồn kho; Thu hồi và ràng buộc downstream | I-GR-12…14, 17; B16–B26 |
| Số lượng; mã tạm → mã chính | I-QT-01…08 |
| Truy vết an toàn theo quyền; quyền xem lịch sử SN | I-TR-01…06, I-INV-03/04 |
| Preflight migration, bảo toàn dữ liệu | I-MG-01…04, I-QT-05 |
| Regression PR/PO/Common/Public Demo | I-CD-07, I-RG-01, I-DP-05 |

## 9. Backlog

| ID | Backlog | Phân loại | Checkpoint |
|---|---|---|---|
| B01 | Phân công lập ĐNNK | Đóng bởi BA-01 | — |
| B02 | Sao chép PR | Backlog riêng, chỉ áp dụng cho PR | Ngoài INV |
| B03 | Breadcrumb PO/ĐNNK/PNK | PO, ĐNNK xong ở INV2.6c; PNK xong ở INV2.7 | INV2.6 |
| B04 | Quyền hồ sơ mặc định | Q09 | INV2.3 |
| B05 | Lưu và tạo tiếp nhân viên | Backlog riêng | — |
| B06 | Helper permission/scope cho ứng viên | Làm cùng Inventory | INV2.2 |
| B07 | Tooltip/validation số lượng | **CLOSED** (INV2.4, BA nghiệm thu PASS) | INV2.4 |
| B08 | DocumentTotals trên mobile | Hoãn | — |
| B09 | Helper text, toolbar PR | Backlog riêng | — |
| B10 | Picker PO (tìm/lọc, giới hạn số lượng khả dụng) | Làm cùng Inventory | INV2.6 |
| B11 | Fixture tiếng Việt | Làm cùng Inventory | INV2.6, INV2.7, INV4 |
| B12 | Vite bundle | Nợ kỹ thuật riêng | — |
| B13 | Picker/MUI overlay | Hoãn | — |
| B14 | Hint ĐNNK | Đã xử lý | — |
| B15 | Common Document cho ĐNNK/PNK | BA-05 | INV2.6, INV2.7 |
| B16 | Lịch sử giao dịch tồn kho; lịch sử SN | BA-06, Q11 | INV3.2, INV3.3 |
| B17 | Tài liệu stale | Hoàn tất ở INV1 | — |
| B18 | Scope/Reassign kho | Q06 | INV2.5–2.7 |
| B19 | Bảo mật/vận hành, Orval | Backlog riêng | — |
| B20 | Thu hồi PNK đã duyệt: tác động tồn kho (theo [Gap Analysis](inv0-inventory-discovery.md)) | PRE-INV3 xác nhận luồng thu hồi theo 03 §2.2. Kiểm chứng I-IVF-05 và BA UAT đã PASS | [INV3.1](inv3.1-stock-and-lots.md) · CLOSED |
| — | Truy vết hàng hóa (trước đây ghi nhầm mã B20, trùng Gap B20; không có mã backlog riêng) | Q07 | INV3.4 |
| B24 | Quản lý thông tin hiện tại của hàng trong kho | INV-CUR-01…03 (03 §5b) | INV3.5 |

## 10. Roadmap

Mỗi checkpoint là một PR theo skill `feature-pr`. Mỗi PR chạy migration up/down/up trên Test và regression PR/PO. **Gate:** acceptance của checkpoint đạt và BA nghiệm thu thì mới bắt đầu checkpoint phụ thuộc.

| Checkpoint | Phạm vi | Phụ thuộc | Acceptance gate |
|---|---|---|---|
| INV2.1 Chi nhánh và kho — *BA PASS DEV UAT 08/12/2026; M2d chờ PROD mapping* ([runbook](inv2.1-branch-warehouse.md)) | `branches`, `BRANCH.*`, danh mục UI, trường Chi nhánh trên kho, BRANCH-002, M2a (M2d ở bản sau) | — | I-BR-*, I-MG-01 |
| INV2.2 Ứng viên theo Chi nhánh — *BA PASS 08/12/2026* ([runbook](inv2.2-branch-workflow-candidates.md)) | ADR-0019 §4, cấu hình UI theo Chi nhánh, helper ứng viên theo Chi nhánh của kho cho module chứng từ (endpoint picker trên chứng từ ở INV2.6/2.7), B06 | 2.1 | I-CD-*; regression OA4.5 |
| INV2.3 Quyền hồ sơ mặc định — *BA PASS 08/12/2026* ([runbook](inv2.3-default-dossier-permissions.md)) | DOSSIER-PERM-001 cho PR/PO; seed; M5 (`DefaultDossierPermissions1735689600000`). GRR/GR chuyển INV2.6/2.7 | — | I-DP-01…05 |
| INV2.4 Số lượng — **BA Acceptance: PASS** ([runbook](inv2.4-quantity-validation.md)) | QTY-001 từ HĐ đến PXK, mã tạm và xác định mã chính, thành phần số lượng dùng chung, B07, M7, validation xuất kho; BA01 (DB từ chối, không làm tròn), BA02 (tối đa 999.999.999,99) | — | I-QT-*; regression 05 §A–§E |
| INV2.5 Authorization và Data Scope — **CLOSED, BA Acceptance: PASS** (PR #42, `4c2ce31`) ([runbook](inv2.5-inventory-authorization.md)) | Permission/scope/role mới, bộ quyền mặc định, SG-01…05, bỏ đọc ngầm, M4 | 2.1 | I-AU-* |
| INV2.6 ĐNNK | Common Document/Workflow, `GRR_APPROVE`, giữ số lượng Q12, tiến độ PO, luồng tạo: danh sách PO `DONE` đủ điều kiện → action dòng → màn Create riêng kế thừa dòng PO, kho nhập tại header, số lượng mặc định Còn được lập (giảm/bỏ dòng) (B10, thay popup legacy; BA 09/12/2026), breadcrumb (B03), fixture (B11) | 2.2, 2.4, 2.5 (2.3 nếu cần hồ sơ mặc định) | I-GRR-*, I-PG-* |
| *INV2.6 tách* — INV2.6a **CLOSED, BA Acceptance: PASS** (PR #44, `0cd04f7`) ([runbook](inv2.6a-price-and-import-specification.md)) · INV2.6b **CLOSED, BA Acceptance: PASS** (PR #46, `e9361fd`) ([runbook](inv2.6b-common-price-authorization.md)) | **2.6a** đặc tả quyền xem giá, loại mua hàng, tài chính ĐNNK/Inventory; **2.6b** Common Price Authorization PR/PO; **2.6c** = phạm vi INV2.6 ở dòng trên, **CLOSED, BA Acceptance: PASS** ([runbook](inv2.6c-grr-common-workflow.md)); **2.6d** loại mua hàng + tài chính/hồ sơ nhập khẩu ĐNNK, **BA PASS** ([runbook](inv2.6d-purchase-type-grr-finance.md)) | 2.5 | I-PRC-*, I-PT-*, I-GRF-* |
| INV2.7 PNK hai bước — **CLOSED, BA Acceptance: PASS** ([runbook](inv2.7-gr-common-workflow.md)) | `WAITING_FOR_REVIEW`, Xem xét atomic, `GR.DECLARE_DETAILS` theo trạng thái, trùng người hai bước, Common Document, M6 preflight; kế thừa tài chính ĐNNK chỉ đọc theo `GR.VIEW_PRICE` (GR-FIN-01) | 2.6 (2.6c, 2.6d) | I-GR-*; B03–B26; I-GRF-15 |
| [INV3.1 Tồn và lô](inv3.1-stock-and-lots.md) · **CLOSED · BA PASS** | Tồn hiện tại gồm Tổng hợp và Theo lô theo Common List, drill-down đúng Kho + PN. Thực tế / giữ chỗ / khả dụng và giá trị tồn tham khảo theo INV-FIN trong phạm vi `INVENTORY.VIEW_PRICE`. Kiến trúc Inventory theo [INV-UI-001](../architecture/FRONTEND.md#inv-ui-001) | INV2 | I-INV-01, I-IVF-01…06 và 8/8 ca UAT bổ sung UI/UX PASS |
| [INV3.2 Lịch sử giao dịch](inv3.2-inventory-transactions.md) · **CLOSED · BA PASS** | Giao dịch nhập/xuất còn hiệu lực, Common List và drill-down Kho + PN hoặc lô | 3.1 | I-INV-02. BA kiểm UAT-01–06 và chấp nhận kết quả UAT-07–10 do agent kiểm trên Test |
| INV3.3 SN · CLOSED · BA PASS | Tồn hiện tại theo SN, tra SN đã xuất và lịch sử nhập/xuất còn hiệu lực với liên kết PNK/PXK. BA nghiệm thu 6/6 ca UAT và đối ứng UI/UX. | INV3.1, INV3.2 | I-INV-03/04; E03a, E03a.1, E04. [Bằng chứng](inv3.3-serial-history.md) |
| [INV3.4 Truy vết và Tra cứu SN](inv3.4-serial-lookup-trace.md) · **CLOSED · BA PASS** | Thêm menu Tra cứu SN, thông tin hàng hóa và truy vết hai cấp chứng từ/workflow. Giữ phạm vi truy vết theo dòng PR, tích hợp điều hướng Inventory và kiểm quyền từng nút theo INV-UI-001. | INV3.1–3.3 | I-TR-* và E03b được BA chấp nhận, gồm UI-01–06. E03 tổng thể CLOSED sau E03a và E03b. |
| INV3.5 Thông tin hiện tại của hàng trong kho (B24) · **CLOSED · BA PASS** | Cập nhật vị trí trong cùng kho và bảo hành tại Inventory, gồm Tra cứu SN, theo INV-CUR-01…03. | INV3.4 | I-CUR-01…03 · [Runbook INV3.5](inv3.5-current-inventory-information.md) |
| [INV4 Tích hợp và sẵn sàng](inv4-integration-readiness.md) · *CLOSED · BA PASS* | Tích hợp, E2E, BA UAT, phát hành (diễn tập M0–M9). BA Q1: Public Demo mở rộng đến Inventory; Q2: giữ quyết định `WAREHOUSE_MANAGER`; Q3: BA chỉ UAT một kịch bản E2E | INV2, INV3 (gồm 3.5) | 05 §B, §E, §I; I-RG-01 |
| INV5+ | Outbound theo Common, truy vết outbound — roadmap INV5.1–INV5.6 tại [runbook INV5.1 §6](inv5.1-outbound-specification.md#6-roadmap) | INV4 | 05 §J |

**INV3 · CLOSED · BA PASS.** Toàn bộ checkpoint INV3.1–INV3.5 đã được BA nghiệm thu. INV4 là checkpoint riêng trên roadmap.

INV2.1, 2.3, 2.4 không phụ thuộc nhau. INV2.6 phụ thuộc 2.4 vì giới hạn số lượng ĐNNK dùng precision mới.

## 11. Self-review

| Kiểm tra | Kết quả |
|---|---|
| Q01…Q12 có trong canonical | Đạt (§3) |
| BA-01…09 được bảo toàn | Đạt. Chỉ BA-04 (hạn mức) bị thay bởi Q12 và đã đánh dấu |
| Quy tắc cũ còn xuất hiện như đang hiệu lực | Đã grep "Chờ duyệt + Đã duyệt", "Nháp không chiếm", "INV-Q0", "chờ BA", "DECLARE_DETAILS", "ba chữ số", "đề xuất" trên 01–05, ADR, architecture. Phần còn lại nằm trong ghi chú Superseded hoặc là [ĐX] kỹ thuật |
| Nhất quán 02/03/04/05/ADR/roadmap | Đạt: bốn đại lượng tiến độ cùng công thức ở 03 §2c, 02 §A.9a, I-PG; bảng role ở 04 khớp I-AU-12 |
| Agent mới triển khai INV2.1–2.7 được | Đạt: mỗi checkpoint có rule canonical, thiết kế ADR-0019, acceptance gate và migration bước tương ứng |
| Phạm vi git | Chỉ `docs/`; `AGENTS.md`, `inv0`, runbook PROD riêng tư không đổi trong Finalization |
| Xác minh runtime | **Không.** Chỉ audit tài liệu và đọc source |

Phát hiện khi self-review, đã xử lý:

- Kế toán trưởng/COO không có `GRR.VIEW` → thêm SG-09 và I-AU-14. Theo Q06, duyệt PNK không đòi quyền đọc ĐNNK.
- Q12 kết hợp với hai bước PNK: Thu hồi PNK Đã duyệt làm số lượng chuyển từ "Đã nhập" về "Đang giữ chưa nhập" và không thay đổi "Còn được lập" (I-PG-02).

## 12. Vấn đề còn mở

Không còn quyết định nghiệp vụ nào mở. Các điểm sau là việc kỹ thuật hoặc vận hành, không cần BA quyết định lại:

1. **Thu hẹp quyền `WAREHOUSE_MANAGER` trên hệ thống đã triển khai.** Migration không thu hồi grant theo Q09/M4, nên role này vẫn giữ `GRR.CREATE`/`GR.APPROVE` cũ cho đến khi Admin chỉnh. Báo cáo M1 sẽ liệt kê để Admin xử lý. Nếu BA muốn migration tự thu hồi thì cần một quyết định mới.
2. **Danh sách quyền phụ thuộc chính xác của từng role mới:** đã chốt ở INV2.5 ([runbook §3](inv2.5-inventory-authorization.md#3-bộ-quyền-mặc-định-seed-sạch-và-m4)).
3. **Trường người xử lý trong lịch sử ĐNNK/PNK cũ** cần xác minh từng cột ở INV3.4. Q10 cho biết PROD không có dữ liệu này.

## 13. Đề xuất

**PASS — BA đã nghiệm thu (08/12/2026).** Tài liệu canonical đủ và nhất quán để triển khai INV2.1–INV2.7.
