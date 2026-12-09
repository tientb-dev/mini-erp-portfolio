# ADR-0019: Nhập kho theo Common (Chi nhánh, ứng viên theo Chi nhánh, ĐNNK/PNK, số lượng, truy vết)

- **Trạng thái.** Nghiệp vụ BA-01…BA-09 và INV-Q01…Q12 **đã chốt** (INV1 Finalization, 08/12/2026; INV-Q12 thay quyết định hạn mức ban đầu). **BA đã nghiệm thu INV1: PASS.** Thiết kế kỹ thuật §3–§8 là **đề xuất [ĐX]** để INV2/INV3 hiện thực, không được mâu thuẫn với nghiệp vụ canonical. Báo cáo: [INV1](../../runbooks/inv1-inventory-specification.md); quyết định: [OPEN-QUESTIONS §4](../OPEN-QUESTIONS.md#4-đã-đóng).
- **Thay thế một phần:** [ADR-0006](ADR-0006-permission-model.md) với ĐNNK/PNK (giới hạn cứng `user_warehouses`, đọc ngầm của người tạo); [ADR-0003](ADR-0003-procurement-inbound-progress.md) phần "bộ đếm cam kết trên dòng PO" (§6); quy tắc DEC-19-07 về số lượng 3 chữ số thập phân (§5).
- **Sửa đổi:** [ADR-0007](ADR-0007-workflow.md) (PNK hai bước), [ADR-0018](ADR-0018-organization-authorization.md) §4.5 (nhóm ứng viên theo Chi nhánh), 03 §2, §6, §12; 04 §1, §5, §6.
- **Đặc tả nghiệp vụ canonical:** [03 §2a, §2b, QTY-001, §5a](../../03-BUSINESS-RULES.md), [04 §Quyền ĐNNK/PNK](../../04-PERMISSIONS.md#quyền-đnnk-và-pnk), [02 §A, §E, §G](../../02-BUSINESS-FLOWS.md), [05 §I](../../05-ACCEPTANCE-TESTS.md#i-nhập-kho-theo-common-inv1).

## Bối cảnh

INV0 xác định ĐNNK (GRR) và PNK (GR) dùng engine workflow cũ: quyền + `user_warehouses`, người duyệt là bất kỳ ai có quyền duyệt trong kho, không hồ sơ/ghi chú/thông báo/Data Scope; còn HĐ/PR/PO dùng Common Authorization, nhóm ứng viên, Common Document. Lõi số lượng, tồn kho, lô, SN và thu hồi đã đúng và giữ nguyên.

## 1. Quyết định nghiệp vụ (BA)

1. ĐNNK/PNK dùng Common Authorization, Common Workflow, Common Document (BA-01, BA-02, BA-05).
2. Chi nhánh là danh mục; mỗi kho thuộc đúng một Chi nhánh; Chi nhánh của kho xác định ứng viên workflow (BA-01).
3. ĐNNK duyệt một cấp; PNK hai bước Xem xét → Duyệt; người được giao xem xét bổ sung chi tiết khi Xem xét; giữ `GR.DECLARE_DETAILS` cho nhân viên kho ở Nháp/Bị từ chối (BA-02, INV-Q03); cùng một người được xem xét và duyệt (INV-Q04).
4. PNK kế thừa nguyên ĐNNK; một ĐNNK tối đa một PNK chưa hủy; không nhập từng phần ở cấp ĐNNK (BA-03).
5. ~~Giữ công thức hạn mức ĐNNK (Chờ duyệt + Đã duyệt)~~ **Superseded bởi INV-Q12:** mọi ĐNNK chưa Hủy giữ số lượng dòng PO từ Nháp; không hết hạn, không tự giải phóng; theo dõi tiến độ trên PO (BA-04).
6. Giữ cơ chế xóa giao dịch tồn khi thu hồi; không reversal ledger; bổ sung tra cứu và truy vết hàng hóa từ dòng PR (BA-06).
7. Số lượng: hàng SN nguyên dương; hàng không SN và mã tạm dương, tối đa 2 chữ số thập phân, xuyên chuỗi HĐ → PXK (BA-07, INV-Q08).
8. Role mặc định có CREATE thì mặc định có `DOSSIER_MANAGE` CREATOR của cùng loại chứng từ; migration chỉ thêm grant thiếu (BA-08, INV-Q09).
9. Role mặc định `WAREHOUSE_STAFF`, `CHIEF_ACCOUNTANT`, `COO` mới; scope ĐNNK/PNK ALL/CREATOR/ASSIGNED/WAREHOUSE (INV-Q05, Q06).
10. Truy vết gốc dòng PR; nút không có quyền chỉ lộ mã + trạng thái (INV-Q07). SN dùng `INVENTORY.VIEW` (INV-Q11).

## 2. Phương án bị loại

| Phương án | Lý do loại |
|---|---|
| Dùng `org_units` làm Chi nhánh | Cây tổ chức mô tả nhân sự và scope `ORG_UNIT`; BA-AUTH-04 không cho tổ chức cấp quyền và BA loại trừ data scope/phân công nhân viên theo Chi nhánh. BA loại (INV-Q01) |
| Cấm một người vừa xem xét vừa duyệt PNK | BA cho phép (INV-Q04) |
| Gỡ `GR.DECLARE_DETAILS` | BA giữ (INV-Q03) |
| Quyền riêng `SN_HISTORY.VIEW` | `INVENTORY.VIEW` đủ (INV-Q11) |
| Nhóm ứng viên riêng cho từng Chi nhánh (`GRR_APPROVE_HCM`…) | Mã nhóm do hệ thống định nghĩa; thêm Chi nhánh sẽ phải đổi code/migration và hardcode tên |
| Fallback sang ứng viên toàn cục khi Chi nhánh chưa cấu hình | BA cấm |
| Reversal ledger tồn kho | BA-06 giữ cơ chế hiện hành |
| Bảng lưu luồng truy vết | Dữ liệu đã có quan hệ dòng–dòng; read model tính khi đọc đủ (§8) |

## 3. Chi nhánh — **đã hiện thực ở INV2.1** ([runbook](../../runbooks/inv2.1-branch-warehouse.md))

```sql
CREATE TABLE branches (
  id serial PRIMARY KEY, code varchar(50) NOT NULL, name varchar(200) NOT NULL,
  address text NULL, description text NULL, is_active boolean NOT NULL DEFAULT true,
  version int NOT NULL DEFAULT 1, created_at, created_by, updated_at, updated_by);
CREATE UNIQUE INDEX ux_branches_code ON branches (lower(code));
ALTER TABLE warehouses ADD COLUMN branch_id int NOT NULL REFERENCES branches(id);  -- sau bước gán dữ liệu (§9)
```

- Quyền `BRANCH.VIEW`, `BRANCH.CREATE`, `BRANCH.UPDATE` theo mẫu `WAREHOUSE.*`; CRUD, validation, Active/Inactive, Activity History và UI theo COMMON-MASTER-DATA-001/STATUS-001.
- Không xóa Chi nhánh (giống mọi Master Data); FK chặn ở mức DB.
- Chi nhánh Inactive: không chọn khi tạo/sửa kho, không chọn khi thêm cấu hình ứng viên; kho, cấu hình và chứng từ đã lưu giữ nguyên và hiển thị.
- Ngừng Chi nhánh: khóa hàng Chi nhánh, chặn nếu còn kho Active (`BRANCH_HAS_ACTIVE_WAREHOUSE`). Đổi Chi nhánh của kho: khóa hàng kho, chặn nếu kho đã có trong bất kỳ `goods_receipt_requests`, `goods_receipts`, `goods_issue_requests`, `goods_issues` (mọi trạng thái) (`WAREHOUSE_BRANCH_LOCKED`); API trả cờ `branch_locked` để UI hiện lý do (03 BRANCH-002).
- **Khác biệt khi hiện thực (INV2.1):** `branches` không có cột `version` (danh mục Common Master Data hiện không dùng optimistic lock; tuần tự hóa bằng khóa hàng); `created_by`/`updated_by` nullable để seed chạy không cần người dùng. Kho chưa gán (giai đoạn M2a) được gán lần đầu dù đã có chứng từ, vì không có Chi nhánh cũ để giữ; từ khi có Chi nhánh thì áp khóa. Chọn Chi nhánh Inactive trả `BRANCH_INACTIVE`. NOT NULL tách thành migration riêng `WarehouseBranchRequired` (M2c+M2d), dừng và liệt kê kho chưa gán; theo BA R01 chưa đăng ký trong bản INV2.1, Admin gán kho qua UI rồi bản sau mới đăng ký. Kho chưa gán không dùng được cho nhập kho mới. Kho có Activity History Common (`WAREHOUSE`). Người có `WAREHOUSE.CREATE/UPDATE` đọc tra cứu Chi nhánh Active (chỉ trường tham chiếu).

## 4. Ứng viên workflow theo Chi nhánh [ĐX]

```sql
ALTER TABLE workflow_candidate_groups ADD COLUMN branch_scoped boolean NOT NULL DEFAULT false;
ALTER TABLE workflow_candidate_members ADD COLUMN branch_id int NULL REFERENCES branches(id);
-- branch_scoped ⇔ branch_id NOT NULL: kiểm bằng trigger hoặc trong service dưới khóa nhóm.
-- Unique (group_id, branch_id, role_id) và (group_id, branch_id, user_id) với NULLS NOT DISTINCT (PostgreSQL ≥ 15; xác minh phiên bản lúc triển khai).
```

| Nhóm mới | Loại chứng từ | Process permission | Configure permission | Theo Chi nhánh |
|---|---|---|---|---|
| `GRR_APPROVE` | GRR | `GRR.APPROVE` | `GRR.CONFIGURE` | Có |
| `GR_REVIEW` | GR | `GR.REVIEW` | `GR.CONFIGURE` | Có |
| `GR_APPROVE` | GR | `GR.APPROVE` | `GR.CONFIGURE` | Có |

- Sáu nhóm hiện có (`SC_*`, `PR_*`, `PO_APPROVE`) giữ `branch_scoped = false`, `branch_id NULL`; hành vi, API và dữ liệu không đổi.
- Một User/Role được là thành viên nhóm tại nhiều Chi nhánh. Thành viên không cần thuộc Chi nhánh về tổ chức.
- **Ứng viên trên chứng từ** = quy tắc hai mức của [ORGANIZATION-AUTHORIZATION §4.5](../ORGANIZATION-AUTHORIZATION.md#45-nhóm-ứng-viên), với nhóm lọc theo `branch_id` = Chi nhánh của kho chứng từ. Không có thành viên hợp lệ → không có ứng viên, không gửi được (`WORKFLOW_NO_ELIGIBLE_CANDIDATE`). Không fallback.
- Cấu hình thay đổi không đổi assignment đã lưu. Thao tác xử lý kiểm eligibility live như nhóm duyệt PR/PO; mất eligibility xử lý qua Thu hồi/Chuyển giao.
- **[HT] INV2.2** ([runbook](../../runbooks/inv2.2-branch-workflow-candidates.md)): trigger bảo đảm `branch_scoped ⇔ branch_id NOT NULL`; `version` ở cấp nhóm; API `/admin/workflow-groups` nhận `branchId` (bắt buộc với nhóm theo Chi nhánh, bị từ chối với nhóm toàn cục); Chi nhánh Inactive chỉ gỡ thành viên; catalog thêm `GR.REVIEW`, `GRR.CONFIGURE`, `GR.CONFIGURE` (scope và role mặc định ở INV2.5).
- **[HT] INV2.5** ([runbook](../../runbooks/inv2.5-inventory-authorization.md)): ĐNNK/PNK đọc và thao tác qua Data Scope A/C/G/W (ASSIGNED tạm dựa trên người được giao + lịch sử Duyệt/Từ chối đến khi có node workflow Common); kiểm quyền đọc PO/ĐNNK nguồn (404); bỏ ràng buộc người lập thuộc kho; M4 chỉ thêm grant.
- UI Cấu hình quy trình: nhóm theo Chi nhánh có bộ chọn Chi nhánh, danh sách thành viên và xem trước ứng viên theo từng Chi nhánh; cảnh báo ứng viên thiếu permission/scope (B06, BA-AUTH-11).

## 5. Số lượng (QTY-001) [HT INV2.4, BA PASS — [runbook](../../runbooks/inv2.4-quantity-validation.md)]

- Mọi cột số lượng nghiệp vụ và tổng hợp từ HĐ đến PXK, gồm `inventories`, `inventory_lots`, `received_quantity`, phân bổ: `numeric` **không ép scale** + CHECK `q = round(q, 2)`; cột dòng chứng từ thêm `q <= 999999999.99` (BA02). Lý do (BA01): cột có scale cố định (`numeric(18,2)`) khiến PostgreSQL làm tròn giá trị **trước** khi CHECK chạy, nên không thể từ chối 1,255; không dùng trigger. Thay thế đề xuất `numeric(18,2)` ban đầu.
- Hàng SN nguyên: kiểm ở service theo `products.is_serial_tracked` khi lưu/gửi/duyệt (CHECK DB không join được Product). Bỏ CHECK `quantity = trunc(quantity)` của `goods_issue_lines`/`goods_issue_line_allocations`, thay bằng kiểm service theo cờ SN, **cùng checkpoint** đổi scale để chuỗi không lệch.
- Migration chạy precheck và **dừng** nếu có giá trị > 2 chữ số thập phân, dòng chứng từ > 999999999.99 hoặc hàng SN có số lẻ; không sửa dữ liệu. Đổi kiểu dùng `USING round(q, 2)` — chính xác vì precheck bảo đảm không có chữ số thứ ba, chỉ để dữ liệu cũ (scale 3) hiển thị thống nhất. Down migration bỏ CHECK, trả `numeric(18,3)` không mất dữ liệu; dừng nếu giá trị không vừa `numeric(18,3)` hoặc PXK đã có số lẻ.
- Cột không ép scale giữ nguyên dạng văn bản lúc ghi (`2`, `2.5`, `2.00` cùng giá trị). Client đọc bằng giá trị số, không so chuỗi; nơi so chuỗi để ghi lịch sử (dòng HĐ) đọc `round(q, 2)`.
- Frontend dùng một thành phần nhập/định dạng số lượng chung: SN nguyên, không SN tối đa 2 chữ số; không tự làm tròn; hiển thị bỏ số 0 dư (03 §1d).
- **Hiện thực INV2.4:** `common/quantity.ts` (API) và `shared/utils/quantity.ts` (Web) cùng một biểu thức: dương, ≤ 2 chữ số thập phân, phần nguyên ≤ 9 chữ số (BA02). Kiểm SN theo `products.is_serial_tracked` bằng SQL trên sản phẩm hiệu lực của dòng (PO: thay thế → mã PR → mapping mã tạm) ở Lưu, Gửi duyệt, Duyệt của PR, PO, ĐNNK, ĐNXK, PXK; mapping/đổi mã bị từ chối trong cùng transaction nên không đổi gì. Cộng/trừ/so sánh số lượng trong JS (tồn, giữ chỗ, phân bổ lô, còn lại ĐNXK/PXK) qua số nguyên phần trăm (`quantityHundredths`); một dòng ≤ 1e11 phần trăm nên tổng ~90.000 dòng tối đa vẫn < 2^53; giá trị hoặc tổng (`sumHundredths`) ngoài vùng số nguyên an toàn bị từ chối (throw), không tính tiếp. SQL dùng `numeric` chính xác. M7 = `QuantityPrecision1735776000000`.

## 6. Hạn mức và tiến độ ĐNNK trên PO (cập nhật INV-Q12)

Σ dòng ĐNNK **chưa `CANCELED`** theo dòng PO tính bằng `SUM` dưới khóa `FOR UPDATE` dòng PO (thứ tự id tăng dần để tránh deadlock), chạy ở tạo, lưu, Gửi duyệt, Duyệt; khi sửa, trừ phần của chính ĐNNK trước khi so sánh. `received_quantity` là số tổng hợp duy nhất do Inbound ghi qua facade. Không thêm cột "đã giữ". Bốn đại lượng hiển thị (03 §2c) tính khi đọc. *Superseded:* bộ đếm cam kết (ADR-0003), "Σ Chờ duyệt + Đã duyệt" (INV1 bản đầu, code hiện tại `checkGrrLimits`).

## 7. Workflow ĐNNK/PNK [ĐX kỹ thuật]

- Chuyển GRR/GR sang mô hình workflow của PO (node/bước, phân công, task, lịch sử theo vòng, thông báo, Chuyển giao); bỏ `wf.eligibleApprovers` theo kho.
- `goods_receipts.approval_status` thêm `WAITING_FOR_REVIEW`. Mã chuyển trạng thái và quy tắc ở 03 §2b.
- Xem xét = một endpoint nhận chi tiết hàng nhập + `version` + vòng/bước; lưu chi tiết, ghi lịch sử thay đổi và chuyển trạng thái trong một transaction; lỗi → rollback toàn bộ.
- Duyệt cuối giữ nguyên transaction ghi tồn hiện có (`approveGr`): khóa, kiểm SN, lô, tiến độ PO.

## 8. Tra cứu tồn và truy vết [ĐX]

- Tồn, lô, lịch sử giao dịch, SN đọc từ `inventories`, `inventory_lots`, `inventory_transactions`, `inventory_serials`, `serial_transactions` hiện có; không bảng mới.
- Truy vết luồng hàng hóa: read model theo quan hệ dòng: dòng PR ← dòng PO (`purchase_requisition_line_id`) ← dòng ĐNNK ← dòng PNK ← lô (`goods_receipt_line_id`, `purchase_requisition_line_id`) / SN (`goods_receipt_detail_id`) → dòng ĐNXK (`purchase_requisition_line_id`) → PXK (phân bổ lô, SN). Người xử lý lấy từ lịch sử workflow thực tế.
- Mỗi nút được kiểm quyền đọc chứng từ của nút bởi module sở hữu; nút không đọc được chỉ trả `{document_number, status, readable:false}` (INV-Q07).

## 9. Migration và tương thích

Kế hoạch chi tiết: [báo cáo INV1 §9](../../runbooks/inv1-inventory-specification.md#9-migration-và-compatibility-plan). Nguyên tắc: không suy Chi nhánh từ tên kho; dữ liệu gán do BA cung cấp; migration dừng khi thiếu; không làm tròn; giữ assignment, lịch sử, cấu hình Admin và Public Demo; backup trước, rollback bằng down migration hoặc restore.

## Hệ quả

- Một mô hình authorization/workflow cho HĐ, PR, PO, ĐNNK, PNK. ĐNXK/PXK áp cùng mẫu ở INV5+; trong thời gian chuyển tiếp outbound còn dùng `user_warehouses`.
- `user_warehouses` còn dùng cho `INVENTORY.VIEW`, scope tùy chọn `WAREHOUSE` và outbound cũ.
- Phải cấu hình ứng viên theo Chi nhánh trước khi người dùng gửi được ĐNNK/PNK sau cutover.
- *INV2.6a (chờ BA Review):* loại mua hàng, tài chính và hồ sơ nhập khẩu ĐNNK, quyền xem giá bổ sung ở [ADR-0020](ADR-0020-price-authorization-and-purchase-type.md); không đổi các quyết định trên.
