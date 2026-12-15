# Mini ERP MVP — Phân quyền, duyệt và thông báo
**Trạng thái.** Toàn bộ OA3 đã được BA nghiệm thu. OA3.5 Final Closure áp dụng Clean Reset. Quyền PO theo quyết định BA PO1–PO6. **INV1 (BA-01, BA-02, BA-08):** ĐNNK/PNK dùng Common Authorization và nhóm ứng viên theo Chi nhánh ([§Quyền ĐNNK và PNK](#quyền-đnnk-và-pnk), [ADR-0019](architecture/decisions/ADR-0019-inventory-inbound-common.md)); người lập không cần được phân công.

## 1. Nguyên tắc
> Hợp đồng bán (HĐ) và PR dùng Common Authorization Standard và ma trận grant OA3 §7.1. [ADR-0018](architecture/decisions/ADR-0018-organization-authorization.md) · [Đặc tả](architecture/ORGANIZATION-AUTHORIZATION.md)

- Ưu tiên workflow thông suốt; không phân quyền chi nhánh/phòng ban phức tạp.
- **User → Role → Permission** + Data Scope (ADR-0018). `user_warehouses` là scope `WAREHOUSE` cấu hình được và giới hạn xem tồn kho. *Superseded (INV5.1):* "ĐNXK/PXK còn giới hạn theo kho cho đến milestone xuất kho" — thay bởi [§Quyền ĐNXK và PXK](#quyền-đnxk-và-pxk). Không có role khác nhau theo từng kho.
- **Một cấp phê duyệt** là mặc định. **Ngoại lệ:** PR có bước phê duyệt và tiếp nhận (ADR-0015). PO (Duyệt → Xác nhận), PNK (Xem xét → Duyệt). *Superseded (OA6.3b):* GIR `AVAILABLE_STOCK` hai bước duyệt tuần tự đã gỡ; GIR/GI một cấp. PR dùng phân công theo luồng Sales/PM và theo vòng.
- Người tạo không được tự duyệt.
- Quyền duyệt theo loại chứng từ (permission) + scope + phân công + nhóm ứng viên. ĐNNK/PNK/ĐNXK không giới hạn cứng theo `user_warehouses`. PXK chỉ được lập tại kho được phân công (OUT-GI-02). *Superseded (INV5.1):* "ĐNXK/PXK giữ giới hạn kho đến milestone xuất kho".
- Người duyệt được phê duyệt/từ chối, không được sửa dữ liệu chứng từ. *Ngoại lệ (BA chốt INV2.6a):* người duyệt được giao ĐNNK có `GRR.VIEW_PRICE` bổ sung/chỉnh sửa trường tài chính cho phép trong thao tác Duyệt (03 GRR-FIN-07).
- Xem và ghi dữ liệu giá theo `<LOẠI>.VIEW_PRICE` ([§Quyền xem giá](#quyền-xem-giá-view_price)).
- Người tạo quản lý chứng từ của mình (tạo, sửa Nháp/Bị từ chối, Gửi duyệt, Thu hồi, Hủy khi đủ điều kiện).
- Ngoại lệ PNK (INV-Q03): nhân viên kho có `GR.DECLARE_DETAILS` sửa chi tiết hàng nhập ở Nháp/Bị từ chối; người được giao xem xét bổ sung chi tiết ở Chờ xem xét (03 GR-DET-01/02). Chỉ người tạo Gửi/Thu hồi/Hủy.
- Thu hồi GR Đã duyệt và Hủy GR do người tạo thực hiện khi thỏa quyền, scope và điều kiện 03 §2.1–2.2; người duyệt trước đó nhận thông báo kèm lý do (mục 6).
- HĐ, PR, PO, ĐNNK, PNK, ĐNXK, PXK cần VIEW và ít nhất một scope khớp trong chính permission VIEW (INV5.1). *Superseded:* "ĐNXK/PXK tiếp tục theo quy tắc kho hiện hành đến milestone xuất kho".
- Quyền xem tồn kho theo kho trong `user_warehouses`. Người xử lý GI không có quyền xem tồn đầy đủ vẫn có thể thấy số khả dụng và SN đủ điều kiện phục vụ phiếu.
- HĐ/PR kiểm riêng quyền đọc, permission và scope thao tác, cùng điều kiện nghiệp vụ. ADMIN dùng grant canonical và đi qua các kiểm tra nghiệp vụ. Cây tổ chức và lịch sử phân công không cấp permission.

## 2. Vai trò nghiệp vụ chính
| Vai trò | Trách nhiệm |
|---|---|
| Sales | Tạo, sửa, chốt (`ACTIVE`), hủy HĐ theo `SALES_CONTRACT.CREATE` và scope. Chỉ định/đổi **Sales phụ trách HĐ** khi HĐ `DRAFT`, khóa từ `ACTIVE` (CT17). Người được chỉ định phải đang hoạt động và có `SALES_CONTRACT.CREATE`. Xem HĐ theo VIEW và scope hiệu lực. Ma trận khởi tạo cấp `PR.VIEW` với CREATOR, RESPONSIBLE, ASSIGNED. Xác nhận/từ chối Product được phép giao theo quy tắc dòng HĐ. |
| PM | Được chỉ định PM phụ trách HĐ khi thuộc nhóm `SC_RESPONSIBLE_PM`; người có `SALES_CONTRACT.ASSIGN_PM` chọn PM ngay trên form Create/Edit HĐ nháp (OA6.5a P4), API lưu HĐ không cho đổi PM khi thiếu quyền này. Tạo GIR từ dòng PR (Product kế thừa từ PR). Quyền đề xuất/xác nhận mã giao (`SALES_CONTRACT.PROPOSE_PRODUCT`/`CONFIRM_PRODUCT`) đã gỡ tại OA6.3a |
| Thủ kho (`WAREHOUSE_MANAGER`) | Duyệt ĐNXK và "Xác nhận hoàn thành xuất" khi là ứng viên `GIR_APPROVE` của Nhóm kho; duyệt PXK khi là ứng viên `GI_APPROVE` tại Chi nhánh (INV5.1). Duyệt ĐNNK và xem xét PNK khi là ứng viên `GRR_APPROVE`/`GR_REVIEW` tại Chi nhánh. *Superseded:* "Phụ trách GI" |
| Nhân viên kho (`WAREHOUSE_STAFF`) | Lập PNK, khai báo chi tiết hàng nhập (`GR.DECLARE_DETAILS`); lập PXK tại kho được phân công (INV5.1) |
| Kế toán trưởng (`CHIEF_ACCOUNTANT`), COO (`COO`) | Duyệt cuối PNK khi là ứng viên `GR_APPROVE` tại Chi nhánh (ví dụ: HCM cấu hình Kế toán trưởng, HN/ĐN cấu hình COO — là cấu hình, không hardcode) |
Phân công duyệt các loại chứng từ khác giữ nguyên theo tài liệu này. GIR chỉ lập theo PR nguồn (A/C), một cấp duyệt; quyền tạo/sửa/duyệt PR, GIR và phạm vi kho áp dụng như nhau cho hàng bán và vật tư. **OA6.3b:** luồng `AVAILABLE_STOCK`, bước Sales nguồn và quyền `GIR.SALES_CONFIRM` đã gỡ.

### Scope HĐ và PR

Hợp scope giữa các Role đang hoạt động theo từng permission. Grant có permission phân scope mà thiếu scope bị từ chối ở grant đó. CREATE kiểm trạng thái dự kiến gồm người tạo, người phụ trách và owner hợp lệ. HĐ và PR giữ owner đã lưu lúc tạo. Người tạo không có membership có thể tạo chứng từ với owner NULL nếu các điều kiện scope khác khớp. ORG_UNIT dùng membership trực tiếp và ORG_UNIT_TREE bao gồm các đơn vị con.

PR cần VIEW riêng cho danh sách, chi tiết, dòng, hồ sơ, ghi chú, lịch sử và thông báo. Duyệt và Tiếp nhận cần phân công ở bước hiện tại, eligibility và scope hành động. Quyền đọc HĐ được đánh giá độc lập khi lấy dữ liệu khách hàng cho PR.

Quyết định BA PO4 Refinement thay thế BA-OA3-04 về phạm vi của ASSIGNED cho PR và PO. ASSIGNED gồm người được giao bước hiện tại còn hiệu lực và người thực sự duyệt, từ chối, tiếp nhận PR hoặc xác nhận PO ở bất kỳ vòng nào, kể cả vòng đã thu hồi. Lựa chọn cho bước chưa giao, phân công đã chuyển đi và phân công chưa xử lý bị vô hiệu khi thu hồi không cấp scope. Vẫn cần permission tương ứng. Các scope khác hợp theo OR độc lập. Lịch sử xử lý cấp quyền xem theo scope nhưng thao tác workflow vẫn cần phân công hiện tại và các điều kiện của bước. Giữ nguyên lịch sử phân công, chuyển giao và các vòng.

Picker và lưu nguồn mới kiểm quyền nguồn. Tham chiếu được che theo D04–D07 ở các đường đọc liên quan. Inventory giữ lô theo `INVENTORY.VIEW` và kho. D04 che ID/mã HĐ và ID/tên Sales nguồn khi HĐ bị ẩn; riêng trên PR, mã HĐ và tên khách hàng hiển thị làm thông tin tham chiếu, chỉ ID (điều hướng) bị che (PROD UAT R01). D07 áp dụng Sales nguồn đủ eligibility cho bước đầu GIR B/D (*Superseded OA6.3b:* B/D đã gỡ).

Dev khởi tạo catalog và ADMIN qua migration, sau đó seed theo ma trận §7.1. Seed chỉ tạo Role còn thiếu và giữ cấu hình quản trị đã lưu. Fixture quyền nằm trên Test. [Runbook Clean Reset](runbooks/oa3-migration-deployment.md)

### Quyền PO

| Permission | Scope hỗ trợ | Thao tác |
|---|---|---|
| `PO.VIEW` | ALL, CREATOR, ASSIGNED, ORG_UNIT, ORG_UNIT_TREE | Danh sách, chi tiết, dòng, hồ sơ, ghi chú và lịch sử theo scope PO |
| `PO.CREATE` | CREATOR, ORG_UNIT, ORG_UNIT_TREE | Danh sách hàng cần mua, chỉ định NCC, tạo PO, sửa/gửi/thu hồi/hủy/xác nhận PO của mình theo trạng thái và scope |
| `PO.APPROVE` | ALL, ASSIGNED, ORG_UNIT, ORG_UNIT_TREE | Duyệt hoặc từ chối khi là người được giao hiện tại |
| `PO.REASSIGN` | ALL, CREATOR, ASSIGNED, ORG_UNIT, ORG_UNIT_TREE | Chuyển giao Chờ duyệt; người tạo có `PO.CREATE` đúng scope cũng được chuyển giao |
| `PO.DOSSIER_MANAGE` | ALL, CREATOR, ASSIGNED, ORG_UNIT, ORG_UNIT_TREE | Quản lý hồ sơ theo quyền đọc và scope của PO, kể cả sau `DONE` |
| `PO.CONFIGURE` | Admin-only, không scope | Cấu hình nhóm `PO_APPROVE` |

- `PO.CREATE` mở toàn bộ nhu cầu mua đủ điều kiện, độc lập Data Scope PR. Quyền xem PO hoặc nhu cầu mua không cấp quyền đọc PR/HĐ nguồn. Liên kết PR chỉ trả khi đọc được PR. Danh sách nhu cầu không trả HĐ/khách hàng.
- Ứng viên duyệt thuộc nhóm `PO_APPROVE`, có tài khoản và nhân sự hoạt động, đủ quyền và scope và khác người tạo. Chỉ người tạo được xác nhận. Không có `PO.CONFIRM` hoặc cơ chế xác nhận thay.
- Mở chi tiết PO (và mọi chứng từ HĐ/PR/PO/ĐNNK/PNK) khi thiếu VIEW **hoặc** ngoài scope trả **403** (BA INV2.6c, COMMON-DOC-REF-001): mã chứng từ đã hiện công khai ở chứng từ tham chiếu nên không ẩn sự tồn tại. API nguồn khi tạo/lấy dòng nguồn (I-AU-01/02/04/15, I-GRR-19, I-TR-06) giữ 404, không lộ dữ liệu. Đọc được nhưng thiếu quyền thao tác trả 403. Truy cập hồ sơ và tải file kiểm tra quyền đọc của PO sở hữu.
- ĐNNK lấy nguồn PO `DONE` theo `PO.VIEW` + scope khớp PO, ở picker, API dòng PO khả dụng và khi lưu nguồn (03 GRR-AUTH-01). Không có `PO.VIEW_ALL`, không tự cấp VIEW từ `GRR.CREATE`. Không có phân công lập ĐNNK (BA-01).

### Quyền ĐNNK và PNK

**INV1 BA-01, BA-02.** Common Authorization áp dụng như PO. Ký hiệu scope: A = ALL, C = CREATOR, G = ASSIGNED, W = WAREHOUSE (kho của chứng từ thuộc `user_warehouses` của người dùng; chỉ là một loại scope cấu hình được, không phải giới hạn cứng). Scope hỗ trợ đã chốt (INV-Q06): ALL, CREATOR, ASSIGNED, WAREHOUSE. Chưa có ORG_UNIT, ORG_UNIT_TREE hay BRANCH scope cho ĐNNK/PNK. ASSIGNED kế thừa định nghĩa PO4 Refinement (người được giao bước hiện tại + người đã thực sự xử lý ở bất kỳ vòng nào).

| Permission | Scope hỗ trợ | Thao tác |
|---|---|---|
| `GRR.VIEW` | A, C, G, W | Danh sách, chi tiết, dòng, hồ sơ, ghi chú, lịch sử ĐNNK. Mã PR trên dòng chỉ hiện khi đọc được PR; tab Phiếu nhập kho chỉ liệt kê PNK đọc được theo `GR.VIEW` (I-PG-03) |
| `GRR.CREATE` | A, C | Tạo ĐNNK từ PO đọc được; sửa/gửi/thu hồi/hủy ĐNNK của mình theo trạng thái. Nút Tạo ĐNNK ở List ĐNNK chỉ hiện khi có thêm `PO.VIEW` (INV2.7) |
| `GRR.APPROVE` | A, G | Duyệt/Từ chối khi là người được giao hiện tại |
| `GRR.REASSIGN` | A, C, G | Chuyển giao bước đang chờ; người tạo có `GRR.CREATE` đúng scope cũng được chuyển giao |
| `GRR.DOSSIER_MANAGE` | A, C, G, W | Quản lý hồ sơ trong phạm vi đọc ĐNNK, mọi trạng thái trừ Đã hủy |
| `GRR.CONFIGURE` | Admin-only | Cấu hình nhóm `GRR_APPROVE` theo Chi nhánh |
| `GR.VIEW` | A, C, G, W | Như `GRR.VIEW` cho PNK, gồm chi tiết hàng nhập |
| `GR.CREATE` | A, C | Tạo PNK từ ĐNNK đọc được; khai báo chi tiết ở Nháp/Bị từ chối; gửi/thu hồi/hủy PNK của mình. Nút Tạo PNK ở List PNK chỉ hiện khi có thêm `GRR.VIEW` (INV2.7) |
| `GR.DECLARE_DETAILS` | Không scope; kết hợp `GR.VIEW` + scope và kho trong `user_warehouses` | Sửa chi tiết hàng nhập PNK Nháp/Bị từ chối của người khác (03 GR-DET-01) |
| `GR.REVIEW` | A, G | Bổ sung chi tiết và Xem xét/Từ chối khi là người được giao xem xét hiện tại |
| `GR.APPROVE` | A, G | Duyệt cuối/Từ chối khi là người được giao duyệt hiện tại |
| `GR.REASSIGN` | A, C, G | Chuyển giao bước đang chờ; người tạo có `GR.CREATE` đúng scope cũng được chuyển giao (BA INV2.7 Q1, mẫu PO) |
| `GR.DOSSIER_MANAGE` | A, C, G, W | Quản lý hồ sơ PNK |
| `GR.CONFIGURE` | Admin-only | Cấu hình nhóm `GR_REVIEW`, `GR_APPROVE` theo Chi nhánh |

*INV2.2:* `GR.REVIEW`, `GRR.CONFIGURE`, `GR.CONFIGURE` đã có trong catalog. *INV2.5 (chờ BA):* `supported_scopes` của bảng trên và bộ quyền mặc định bên dưới đã áp ([runbook](runbooks/inv2.5-inventory-authorization.md)); `*.REASSIGN`, `*.DOSSIER_MANAGE` của ĐNNK/PNK thêm cùng INV2.6/2.7.
| `BRANCH.VIEW`, `BRANCH.CREATE`, `BRANCH.UPDATE` | – | Danh mục Chi nhánh theo Common Master Data |
| `WAREHOUSE_GROUP.VIEW`, `WAREHOUSE_GROUP.CREATE`, `WAREHOUSE_GROUP.UPDATE` | – | Danh mục Nhóm kho theo Common Master Data, mặc định ADMIN (BA INV5.1a P1, mẫu Chi nhánh). Cấu hình Nhóm kho dự án: `WAREHOUSE_GROUP.UPDATE`. Người có `WAREHOUSE.CREATE`/`WAREHOUSE.UPDATE` tra cứu Nhóm kho Active cho form kho (chỉ `id`, `code`, `name`) như BA R03; Nhóm kho đã lưu của kho hiển thị theo `WAREHOUSE.VIEW` |
| (Vị trí lưu, INV2.7) | – | Danh mục Vị trí lưu (STORAGE-LOC-001) dùng quyền kho: xem với `WAREHOUSE.VIEW`, tạo/sửa/ngừng với `WAREHOUSE.UPDATE`. Người có `GR.VIEW` tra cứu vị trí Active của một kho để chọn trên PNK (chỉ `id`, `code`, `name`); backend kiểm lại khi lưu. Không thêm permission mới. |
| (tra cứu Chi nhánh) | – | Người có `WAREHOUSE.CREATE` hoặc `WAREHOUSE.UPDATE` đọc được danh sách Chi nhánh Active cho trường Chi nhánh trên form kho mà không cần `BRANCH.VIEW` (BA R03): chỉ `id`, `code`, `name`; không có kho Active, lịch sử hay thông tin quản trị. Chi nhánh đã lưu của kho hiển thị theo quyền `WAREHOUSE.VIEW`. Lịch sử Kho: `WAREHOUSE.VIEW` |

**Bộ quyền mặc định (INV-Q05, INV-Q06).** Chỉ mô tả quyền nghiệp vụ nhập kho; seed bổ sung VIEW, `*.DOSSIER_MANAGE` (DOSSIER-PERM-001) và quyền phụ thuộc cần để thao tác (ví dụ `PO.VIEW` CREATOR của Mua hàng để chọn PO nguồn, `GRR.VIEW` để Nhân viên kho chọn ĐNNK nguồn, `INVENTORY.VIEW`, `PRODUCT.VIEW`). Identifier role theo convention UPPER_SNAKE hiện có.

| Role | `GRR.CREATE` | `GR.CREATE` | `GR.DECLARE_DETAILS` | `GRR.APPROVE` | `GR.REVIEW` | `GR.APPROVE` | `GRR.VIEW` | `GR.VIEW` |
|---|---|---|---|---|---|---|---|---|
| Mua hàng `PURCHASING` | C | C | – | – | – | – | C | C |
| Nhân viên kho `WAREHOUSE_STAFF` (mới) | – | C | ✓ | – | – | – | W | W |
| Thủ kho `WAREHOUSE_MANAGER` | – | – | – | G | G | – | W + G | W + G |
| Kế toán trưởng `CHIEF_ACCOUNTANT` (mới) | – | – | – | – | – | G | – | G |
| COO `COO` (mới) | – | – | – | – | – | G | – | G |
| ADMIN | A | A | ✓ | A | A | A | A | A |

- *Superseded:* WAREHOUSE_MANAGER giữ cả `GRR.CREATE`, `GR.CREATE`, `GR.DECLARE_DETAILS`, `GR.APPROVE` (seed baseline) bị thay bằng bảng trên ở INV2.5.
- Admin cấp/thu hồi bất kỳ quyền nào cho role tùy chỉnh không cần sửa code; API/UI không kiểm tên role.
- Nhân viên kho chọn ĐNNK nguồn theo `GRR.VIEW` W; Kế toán trưởng/COO chỉ đọc PNK được giao (không cần đọc ĐNNK nguồn để duyệt; nguồn hiển thị như tham chiếu mã theo TRACE-04).
- Người lập không bắt buộc thuộc kho/Chi nhánh và không cần được phân công. Tạo cần CREATE + scope và quyền đọc chứng từ nguồn (`PO.VIEW` cho ĐNNK, `GRR.VIEW` cho PNK). Nguồn không đọc được trả 404; đọc được nhưng thiếu quyền thao tác trả 403.
- Đọc không ngầm qua người tạo hay người được giao (BA-AUTH-03); ngoại lệ đọc kho tạm thời của ADR-0018 §7 chấm dứt với ĐNNK/PNK.
- **Ứng viên trên chứng từ:** thành viên nhóm tại Chi nhánh của kho (trực tiếp hoặc qua Role Active), tài khoản và nhân sự Active, có process permission + scope khớp chứng từ (đánh giá trên trạng thái dự kiến), có VIEW + scope khớp chứng từ, khác người tạo. Cấu hình ứng viên không cấp permission. Không có ứng viên hợp lệ → không Gửi; không fallback toàn cục.
- Đổi cấu hình ứng viên không đổi phân công đã lưu. Thao tác xử lý kiểm eligibility live; mất eligibility xử lý qua Thu hồi/Chuyển giao (như PR/PO).
- Danh sách "Chờ tôi xử lý" theo phân công hiện tại của bước (duyệt ĐNNK; xem xét hoặc duyệt PNK).
- Là ứng viên không tự cấp permission; Chi nhánh không cấp quyền xem chứng từ.
- **Kiểm soát lộ dữ liệu khi truy vết (TRACE-04, INV-Q07):** mỗi nút do module sở hữu kiểm quyền đọc. Nút không đọc được chỉ trả mã + trạng thái; không ID điều hướng, số lượng, người xử lý, SN, hồ sơ, ghi chú.
- Public Demo: các permission mới theo role demo. Tải hồ sơ lên khi đủ `*.DOSSIER_MANAGE` là **hành vi được chấp nhận** (INV-Q09), trong giới hạn bảo vệ hiện có.

### Quyền ĐNXK và PXK

**INV5.1 (Q1–Q9 INV5.0, B4–B5 INV5.0b).** Common Authorization và Common Workflow như ĐNNK/PNK; không cấp quyền ngầm định qua người tạo/người được giao, không fallback ứng viên, không hardcode chức danh. Ký hiệu scope như §Quyền ĐNNK và PNK; riêng **W**:
- **W của ĐNXK:** Nhóm kho của ĐNXK chứa ít nhất một kho thuộc `user_warehouses` của người dùng; không phụ thuộc hàng đã nhập vào kho của người dùng hay chưa (B5).
- **W của PXK:** kho của PXK thuộc `user_warehouses`.

**Điểm chuyển tiếp do BA chốt tại INV5.2.** Catalog, scope và nhóm `GIR_APPROVE` theo Nhóm kho có thể cấu hình trước. API chứng từ ĐNXK tiếp tục áp dụng bộ kiểm tra và workflow hiện hành cho đến khi W3 lưu Nhóm kho trực tiếp tại INV5.3. Phần W của ĐNXK và chọn/kiểm ứng viên trên chứng từ bắt đầu cùng W3. Xem [runbook INV5.2](runbooks/inv5.2-outbound-permissions.md).

| Permission | Scope hỗ trợ | Thao tác |
|---|---|---|
| `GIR.VIEW` | A, C, G, W | Danh sách, chi tiết, tiến độ tổng thể và tiến độ theo kho của ĐNXK, hồ sơ, ghi chú, lịch sử |
| `GIR.CREATE` | A, C | Tạo ĐNXK từ dòng PR đọc được của HĐ đọc được (không cần thuộc kho); sửa/Gửi/Thu hồi/Hủy ĐNXK của mình |
| `GIR.APPROVE` | A, G | Duyệt/Từ chối khi là người được giao hiện tại (ứng viên `GIR_APPROVE` của Nhóm kho) |
| `GIR.COMPLETE` | A, G | Xác nhận hoàn thành xuất khi thuộc nhóm ứng viên phụ trách Nhóm kho của ĐNXK; dùng chung nhóm `GIR_APPROVE` (BA O2); không bắt buộc là người đã duyệt (B4) |
| `GIR.REASSIGN` | A, C, G | Chuyển giao bước đang chờ (mẫu PO/ĐNNK) |
| `GIR.DOSSIER_MANAGE` | A, C, G, W | Hồ sơ ĐNXK (DOSSIER-PERM-001) |
| `GIR.CONFIGURE` | Admin-only | Cấu hình nhóm `GIR_APPROVE` theo Nhóm kho |
| `GI.VIEW` | A, C, G, W | Như `GIR.VIEW` cho PXK, gồm lô/SN đã chọn |
| `GI.CREATE` | A, C | Tạo PXK tại kho thuộc `user_warehouses` từ ĐNXK đọc được (`GIR.VIEW` + scope); sửa/Gửi/Thu hồi/Hủy PXK của mình |
| `GI.APPROVE` | A, G | Duyệt/Từ chối khi là người được giao hiện tại (ứng viên `GI_APPROVE` tại Chi nhánh của kho thực xuất) |
| `GI.REASSIGN` | A, C, G | Chuyển giao bước đang chờ |
| `GI.DOSSIER_MANAGE` | A, C, G, W | Hồ sơ PXK |
| `GI.CONFIGURE` | Admin-only | Cấu hình nhóm `GI_APPROVE` theo Chi nhánh |
| `GI.VIEW_PRICE` | Không scope | [§Quyền xem giá](#quyền-xem-giá-view_price) |

**Bộ quyền mặc định (Q4 INV5.0).** Quyền phụ thuộc (VIEW, `*.DOSSIER_MANAGE`, `SALES_CONTRACT.VIEW`/`PR.VIEW` của PM, `INVENTORY.VIEW`) bổ sung khi seed như INV2.5.

| Role | `GIR.CREATE` | `GIR.VIEW` | `GIR.APPROVE` | `GIR.COMPLETE` | `GI.CREATE` | `GI.VIEW` | `GI.APPROVE` |
|---|---|---|---|---|---|---|---|
| PM `PM` | C | C | – | – | – | – | – |
| Nhân viên kho `WAREHOUSE_STAFF` | – | W | – | – | C | W | – |
| Thủ kho `WAREHOUSE_MANAGER` | – | W + G | G | G | – | W + G | G |
| ADMIN | A | A | A | A | A | A | A |

- **BA O4:** PM mặc định `GIR.CREATE` và `GIR.VIEW` scope CREATOR. `SALES` **không** được cấp mặc định `GIR.CREATE`/`GIR.VIEW`; Admin cấu hình thêm theo Common Authorization. Không thêm scope theo HĐ phụ trách, không ngoại lệ theo chức danh, không tự động chuyển `GIR.VIEW` không scope cũ thành ALL. Phương án xử lý grant legacy (seed hiện cấp `GIR.VIEW` không scope cho SALES/PM) ghi tại INV5.2 và bảo vệ quyền tùy chỉnh hiện hữu. *Superseded:* Thủ kho giữ `GI.CREATE` (seed baseline) — thay bằng bảng trên; migration chỉ thêm grant, Admin thu hẹp theo báo cáo (như INV2.5 M4).
- **Ứng viên:** `GIR_APPROVE` khóa theo **Nhóm kho** của ĐNXK; `GI_APPROVE` khóa theo **Chi nhánh** của kho thực xuất (mẫu INV2.2). Điều kiện ứng viên như ĐNNK: thành viên nhóm, tài khoản và nhân sự Active, process permission + VIEW + scope khớp chứng từ, khác người tạo.
- **B5 — không mở rộng dữ liệu:** quyền đọc ĐNXK cho xem tiến độ tổng thể và theo kho của chính ĐNXK; quyền đọc PXK, tồn kho, lô/SN và tài chính được kiểm độc lập. Trên Document Page ĐNXK, mã PXK/PNK liên quan luôn là hyperlink theo COMMON-DOC-REF-001. Tham chiếu được trả định danh điều hướng, mã và trạng thái; màn đích kiểm VIEW + scope và trả 403 khi thiếu quyền. Tham chiếu PXK ngoài quyền không chứa dữ liệu chi tiết. Trên truy vết SN/dòng PR, áp dụng TRACE-04: nút ngoài quyền chỉ có mã và trạng thái, không có định danh điều hướng, hyperlink hoặc dữ liệu chi tiết.
- PXK: người lập phải thuộc kho (`user_warehouses`), ngoại lệ có chủ đích so với ĐNNK/PNK (SG-05 INV1 R01). Người lập ĐNXK không cần thuộc kho.
- Picker nguồn: popup dòng PR kiểm `GIR.CREATE` + quyền đọc HĐ/PR. Dòng HĐ, PN, tên hàng, khách hàng, Sales và PM lấy từ HĐ đọc được. Picker chỉ trả tổng đã nhập và mã kho từ PNK đã duyệt của đúng dòng PR và mã chính đủ điều kiện. Quyền đọc PNK, tồn kho và lô/SN kiểm độc lập. List Source Selection của PXK chỉ liệt kê ĐNXK đọc được, đủ điều kiện OUT-GI-01 và có kho thỏa OUT-GI-02.

### Quyền xem giá (VIEW_PRICE)

**BA-IMP-03…07, BA-IMP-12, PQ01–PQ14 (BA chốt INV2.6a Finalization).** Quy tắc: [03 §1g](03-BUSINESS-RULES.md). Thiết kế: [ADR-0020](architecture/decisions/ADR-0020-price-authorization-and-purchase-type.md).

| Permission | Scope | Ý nghĩa |
|---|---|---|
| `PR.VIEW_PRICE` | Không scope; hiệu lực trong `PR.VIEW` + scope | Đơn giá hạn mức, thuế suất, tỷ giá, thành tiền, tổng của PR |
| `PO.VIEW_PRICE` | Không scope; hiệu lực trong `PO.VIEW` + scope | Đơn giá, thuế, tỷ giá, tổng của PO, kể cả đơn giá PR đã duyệt hiển thị trên PO (PRICE-AUTH-03) |
| `GRR.VIEW_PRICE` | Không scope; hiệu lực trong `GRR.VIEW` + scope | Tài chính ĐNNK (03 §2d), kể cả dữ liệu kế thừa từ PO |
| `GR.VIEW_PRICE` | Không scope; hiệu lực trong `GR.VIEW` + scope | Tài chính PNK kế thừa (chỉ đọc) |
| `INVENTORY.VIEW_PRICE` | Không scope; hiệu lực trong `INVENTORY.VIEW` (kho được xem) | Đơn giá nhập kho, giá trị tồn tham khảo (03 INV-FIN) |
| `GI.VIEW_PRICE` (INV5.1) | Không scope; hiệu lực trong `GI.VIEW` + scope | Giá trị xuất kho tham khảo theo lô thực xuất trên PXK (INV-FIN-04). Giá trị xuất trong Inventory theo `INVENTORY.VIEW_PRICE`. **ĐNXK không có giá**, không có `GIR.VIEW_PRICE`. `GI.CREATE` không cần `GI.VIEW_PRICE`. Mặc định (BA O3): ADMIN, CHIEF_ACCOUNTANT, COO, PURCHASING, WAREHOUSE_MANAGER; `DIRECTOR` do Admin cấp thủ công. Không thay thế quyền đọc chứng từ và scope. INV5.5: migration `GoodsIssueViewPrice` chỉ thêm grant mặc định, không cấp cho role tùy chỉnh (khác PQ15 vì `GI.CREATE` không phụ thuộc `GI.VIEW_PRICE`) |

- Không tạo `SALES_CONTRACT.VIEW_PRICE` (PQ01: HĐ không có dữ liệu giá).
- Không scope riêng, cùng convention `GR.DECLARE_DETAILS` (`supported_scopes = '{}'`). Không cấp quyền VIEW chứng từ; không có `EDIT_PRICE`. ADMIN có toàn bộ theo convention catalog.
- **Phụ thuộc quyền (PRICE-AUTH-09).** `PR.CREATE` cần `PR.VIEW_PRICE`; `PO.CREATE` cần `PO.VIEW_PRICE`. `GRR.CREATE`, `GR.CREATE` không cần `VIEW_PRICE`. Thực thi bằng **validation dùng chung**, không dependency engine hay bảng cấu hình ([runbook §3.2](runbooks/inv2.6a-price-and-import-specification.md#32-permission-dependency)): INV2.6b thêm kiểm tra khi lưu role tại Role Management (cùng chỗ kiểm `SCOPE_REQUIRED`), từ chối role nắm CREATE thiếu VIEW_PRICE; backend thao tác PR/PO kiểm lại cả hai quyền (role tạo trước khi có kiểm tra). Không tự cấp tại runtime.
- Bộ mặc định (BA-IMP-12, IF-Q3), đối chiếu role code thực tế:

  | Role | `PR` | `PO` | `GRR` | `GR` | `INVENTORY` |
  |---|---|---|---|---|---|
  | `ADMIN` | ✓ | ✓ | ✓ | ✓ | ✓ |
  | `SALES_HEAD` | ✓ | – | – | – | – |
  | `SALES` | ✓ | – | – | – | – |
  | `PM_HEAD` | ✓ | – | – | – | – |
  | `PM` | ✓ | – | – | – | – |
  | `PURCHASING` | ✓ | ✓ | ✓ | ✓ | ✓ |
  | `WAREHOUSE_STAFF` | – | – | – | – | – |
  | `WAREHOUSE_MANAGER` (Thủ kho) | – | – | ✓ | ✓ | ✓ |
  | `CHIEF_ACCOUNTANT` | ✓ | ✓ | ✓ | ✓ | ✓ |
  | `COO` | ✓ | ✓ | ✓ | ✓ | ✓ |

- **`DIRECTOR` (PQ02)** là role tùy chỉnh (PROD4), không thuộc seed/migration. Checklist phát hành: Admin cấp thủ công `PR/PO/GRR/GR.VIEW_PRICE` qua Role Management (INV2.6b–2.7) và `INVENTORY.VIEW_PRICE` (INV3.1). Migration và seed Inventory theo [runbook INV3.1](runbooks/inv3.1-stock-and-lots.md).
- Migration chỉ **thêm** grant cho role mặc định còn thiếu (như M4/M5); không thu hồi grant hiện hữu. **Ngoại lệ có chủ đích (PQ15, BA chốt):** để giữ khả năng nghiệp vụ hiện tại và thỏa phụ thuộc, mọi role (kể cả tùy chỉnh) đang nắm `PR.CREATE`/`PO.CREATE` được cấp `PR.VIEW_PRICE`/`PO.VIEW_PRICE` (hôm nay họ đã thấy giá). Migration additive, idempotent (`ON CONFLICT DO NOTHING`), không đổi Data Scope, xuất báo cáo các role được bổ sung. Có thể có role nắm `VIEW_PRICE` mà thiếu VIEW (ví dụ `CHIEF_ACCOUNTANT` với PR): không có tác dụng đến khi có VIEW + scope.
- Public Demo hiển thị giá theo grant của role demo; không có xử lý riêng.

## 3. Người duyệt mặc định

**OA4.0 BA Accepted.** `SALES_CONTRACT.CONFIGURE` và `PR.CONFIGURE` chỉ quản lý nhóm của loại chứng từ tương ứng (admin-only, unscoped). `SALES_CONTRACT.ASSIGN_PM` là quyền nghiệp vụ riêng, hỗ trợ ALL/CREATOR/RESPONSIBLE/ORG_UNIT/ORG_UNIT_TREE; mặc định ADMIN ALL, SALES CREATOR/RESPONSIBLE. Tạo/sửa/gửi lại PR giữ điều kiện OA3 và hai Creator Route SALES/PM. Purchasing tiếp nhận theo phân công và không tạo hoặc sửa PR thay creator. Duyệt/tiếp nhận kiểm nhóm live cùng VIEW, action scope và node hiện tại. Eligibility mất giữa các bước giữ assignment/task và cách tính badge. OA4.1 thêm catalog/Group API, OA4.2–OA4.3 áp vào chứng từ. [Ma trận khởi tạo](architecture/ORGANIZATION-AUTHORIZATION.md#71-ma-trận-grant-khởi-tạo-ba-duyệt-oa30-và-oa40) · [D01–D07](runbooks/oa4.0-current-state-review.md#5-quyết-định-ba-đã-duyệt)

**PR sau UAT (ADR-0015).** Organization độc lập với Authorization. Cây tổ chức không cấp hoặc kế thừa quyền. Quyền nghiệp vụ dựa trên permission và cấu hình eligibility, không hardcode tên Role. `PR.CONFIGURE` quản lý ba nhóm ứng viên PR qua `/admin/workflow-groups`. `PR.REASSIGN` cho phép phân công lại PR trong phạm vi đọc được cấp. Creator có `PR.CREATE` được đổi bước hiện tại trên PR của mình. Người tiếp nhận hiện tại còn đủ eligibility được chuyển giao bước tiếp nhận. Vai trò người phê duyệt không tự cấp quyền chuyển giao. Thu hồi eligibility có hiệu lực ngay.

Quyền xem PR cho phép đọc và thêm ghi chú ở mọi trạng thái, kể cả Hoàn tất (ADR-0016).

Danh mục hãng, mã tạm, tiền tệ và thuế dùng `PRODUCT.VIEW` để đọc và `PROCUREMENT_CATALOG.MANAGE` để quản lý. Xem NCC theo hãng cần `SUPPLIER.VIEW`; thay quan hệ hãng–NCC cần cả quyền đọc NCC lẫn quyền quản lý danh mục. Quản lý ĐVT dùng `UOM.MANAGE` và đọc ĐVT giữ `PRODUCT.VIEW`. Sửa khách hàng và NCC lần lượt dùng `CUSTOMER.UPDATE` và `SUPPLIER.UPDATE`. Các endpoint `PATCH /<danh-mục>/:id/status` dùng quyền cập nhật hoặc quản lý tương ứng của từng danh mục, giữ nguyên quyền đọc.
- Hệ thống tự điền người duyệt theo role/bước duyệt; có dropdown cho chọn người khác đủ điều kiện.
- Người duyệt mặc định cấu hình theo role hoặc bước duyệt, không dùng một flag chung cho mọi nghiệp vụ.
- Không có mặc định và có nhiều người hợp lệ → người tạo phải chọn.
- Backend kiểm tra quyền của người được chọn khi Gửi duyệt.
- Không xác định được duy nhất một người mặc định (kể cả khi nhiều kho tham gia) → người tạo chọn từ dropdown người hợp lệ.
- **Người được giao duyệt (assigned approver)**: chỉ người này thấy chứng từ trong "Chờ tôi duyệt", nhận thông báo và được Duyệt/Từ chối — kiểm tra ở mức dữ liệu ngoài permission `FUNCTION.ACTION`.

## 4. Danh sách
- **Chờ tôi duyệt:** chứng từ Chờ duyệt (ở bước hiện tại) mà người dùng là người được giao duyệt và không phải người tạo.
- **Chứng từ của tôi:** tất cả chứng từ do người dùng tạo.
- Với HĐ/PR, danh sách con, tổng và chi tiết áp dụng VIEW + scope của chứng từ con. Các chứng từ legacy còn lại theo quy tắc phân hệ.
- **Common Document Reference (BA INV2.6c, thay PROD UAT R01/R02 về liên kết):** mã chứng từ tham chiếu (HĐ trên PR, PR trên PO/dòng PO/ĐNNK, PO trên ĐNNK, PNK trên ĐNNK) **luôn** là hyperlink khi có chứng từ nguồn; "—" chỉ khi thực sự không có. Màn đích kiểm VIEW + scope và trả 403 khi không có quyền. Chỉ lộ mã chứng từ; dòng HĐ, lịch sử và dữ liệu chi tiết chứng từ nguồn vẫn theo VIEW + scope của nguồn.
- Danh sách chứng từ liên quan (tab PR trên HĐ, tab Nhập kho trên PO) vẫn chỉ liệt kê chứng từ người xem đọc được.

## 5. SN và GR
- **INV3.5.** `INVENTORY.VIEW` + kho trong `user_warehouses` cho phép đọc thông tin hiện tại, giá trị khởi tạo và lịch sử cập nhật, kể cả khi thiếu `GR.VIEW`. Ghi yêu cầu thêm `INVENTORY.UPDATE_INFO` (mặc định ADMIN, WAREHOUSE_MANAGER, WAREHOUSE_STAFF), cùng điều kiện kho và trạng thái tồn. API trả 403 khi thiếu permission, 404 khi mục tiêu nằm ngoài kho được xem. Hyperlink PNK luôn hiện khi có nguồn. Màn PNK kiểm quyền đọc và trả 403 theo COMMON-DOC-REF-001.
- Xem chi tiết PNK theo `GR.VIEW` + scope (§Quyền ĐNNK và PNK). Sửa chi tiết: người lập ở Nháp/Bị từ chối; người được giao xem xét ở Chờ xem xét; khóa từ Chờ duyệt (03 §2b).
- Tồn kho, lô, lịch sử giao dịch và SN (03 §5a) đọc theo `INVENTORY.VIEW` + kho trong `user_warehouses`. SN chỉ tìm thấy khi thuộc kho được xem; không tiết lộ sự tồn tại của SN ngoài quyền. Không thêm `SN_HISTORY.VIEW` (INV-Q11); nếu khi triển khai thấy cơ chế này không đủ, báo BA trước khi mở rộng model.
- Lịch sử có thể cho xem chuỗi tham chiếu chứng từ, nhưng mở toàn bộ chứng từ cần quyền tương ứng.
- Lịch sử giao dịch tồn trả mã và liên kết PNK/PXK của giao dịch trong phạm vi kho. Màn đích và API chi tiết kiểm quyền VIEW và phạm vi của chứng từ. Thiếu quyền trả 403 theo COMMON-DOC-REF-001.
- Chip lô trong Inventory chỉ nhận mã PNK gốc khi lô còn hiệu lực và nằm trong phạm vi kho được phép xem bằng `INVENTORY.VIEW`. Tra cứu SN tại INV3.4 áp dụng D04 cho tham chiếu HĐ nguồn và HĐ đích ở vùng thông tin SN: ẩn mã, ID và thông tin phụ thuộc khi thiếu quyền đọc HĐ. Trong vùng luồng truy vết, TRACE-04 áp dụng theo từng chứng từ: nút ngoài quyền chỉ có mã và trạng thái, không trả ID, workflow, người xử lý, thời điểm, tài chính hoặc dữ liệu chi tiết. API chi tiết vẫn kiểm tra quyền của module sở hữu.
- Ghi nhận người chỉnh sửa cuối và thời điểm trên chi tiết GR; không yêu cầu audit diff từng ô.

## 6. Thông báo trong ứng dụng
- Gửi duyệt → người được giao duyệt của bước hiện tại. ĐNXK/PXK (INV5.1) kế thừa toàn bộ quy tắc thông báo Common của ĐNNK (Gửi, Duyệt, Từ chối, Thu hồi, Chuyển giao). Hoàn thành xuất → người lập ĐNXK, phân biệt hoàn thành đủ/thiếu, dẫn đến chi tiết ĐNXK (BA O5). *Superseded:* "GIR: một người duyệt có `GIR.APPROVE` trong kho, OA6.3b". PNK: Gửi → người xem xét; Xem xét thành công → người duyệt cuối.
- Duyệt/Từ chối → người tạo (GIR: PM tạo GIR). PNK: Từ chối ở bước xem xét hoặc duyệt → người tạo.
- ĐNNK/PNK kế thừa quy tắc thông báo Common của PO cho Thu hồi khi đang chờ và Chuyển giao.
- Thu hồi khi Chờ duyệt → không gửi thông báo mới, ngoại trừ PR. Thu hồi PR đóng task và thông báo người được phân công ở bước đang chờ (ADR-0015).
- Phân công lại PR đóng task cũ, gửi sự kiện chuyển giao cho người cũ và giao task cho người mới. Quyền xem/ghi chú của người cũ được đánh giá theo phạm vi đọc hiện hành.
- Thu hồi/Hủy chứng từ Đã duyệt → thông báo người duyệt trước đó kèm lý do.
- Hủy Nháp/Bị từ chối → không thông báo.
- Thông báo cũ không xóa khi chứng từ đổi trạng thái.
- Đọc/chưa đọc độc lập trạng thái chứng từ; mở thông báo đánh dấu đã đọc; có đánh dấu tất cả đã đọc.

## Quy ước thuật ngữ và tên bảng
PR = Purchase Requisition (`purchase_requisitions`); PO = Purchase Order (`purchase_orders`); GRR = Goods Receipt Request (`goods_receipt_requests`); GR = Goods Receipt (`goods_receipts`); GIR = Goods Issue Request (`goods_issue_requests`); GI = Goods Issue (`goods_issues`). Các bảng dòng dùng hậu tố `_lines`. Tham chiếu chi tiết xem `01-MVP-SCOPE.md`.

## Quyền Common Dossier

- `DOSSIER_TYPE.VIEW` đọc danh mục loại hồ sơ. `DOSSIER_TYPE.MANAGE` tạo, sửa và đổi trạng thái. Loại hồ sơ áp dụng vòng đời Active/Inactive của Master Data.
- `DOSSIER_CONFIG.MANAGE` đọc và cập nhật cấu hình, kèm quyền đọc danh sách loại hồ sơ trong picker cấu hình.
- `PR.DOSSIER_MANAGE` cho phép cập nhật Có bản giấy và metadata chung của hồ sơ, tải tạm, thay thế, gỡ liên kết và lưu hồ sơ trong phạm vi đọc của PR. Procurement kiểm tra lại quyền, phạm vi và trạng thái khác Đã hủy ở lần lưu. Quyền này độc lập với `PR.CREATE`. Tạo PR có upload tạm cần cả hai quyền. Người có quyền đọc PR xem hồ sơ và tải file đã lưu trong cùng phạm vi, kể cả khi PR đã hủy. File tạm chỉ truy cập được từ ngữ cảnh chỉnh sửa của người tải lên.
- Migration và seed cấp bốn quyền trên cho Admin theo convention của hệ thống.
- **DOSSIER-PERM-001 (INV1 BA-08).** Role mặc định có quyền CREATE của một loại chứng từ thì mặc định có `<loại>.DOSSIER_MANAGE` với scope CREATOR: SALES và PM với `PR.DOSSIER_MANAGE`, PURCHASING với `PO.DOSSIER_MANAGE`, role mặc định có `GRR.CREATE`/`GR.CREATE` với `GRR.DOSSIER_MANAGE`/`GR.DOSSIER_MANAGE`. CREATE và DOSSIER_MANAGE vẫn là hai permission độc lập; không tự cấp tại runtime; Admin tùy chỉnh được; không tự cấp cho role tùy chỉnh. Seed mới có bộ mặc định. Migration hệ thống hiện hữu (INV-Q09) chỉ **thêm** grant còn thiếu cho role mặc định đang có CREATE tương ứng, không ghi đè/thu hồi grant nào. BA chấp nhận migration có thể cấp lại grant Admin từng chủ động thu hồi (hệ thống không lưu nguồn gốc grant); không xây cơ chế provenance. Kế hoạch: [INV1 §9](runbooks/inv1-inventory-specification.md#9-migration-và-compatibility-plan).
