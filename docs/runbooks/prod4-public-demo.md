# PROD4 – Public Demo Access

Người xem portfolio chọn một vai trò trên màn hình Đăng nhập và vào ngay, không cần username/password. Đăng nhập
username/password giữ nguyên. Tính năng dùng PROD hiện tại, dữ liệu giả lập dùng chung.

## 1. Cơ chế

| Thành phần | Hành vi |
|---|---|
| `GET /auth/demo-accounts` (public) | Danh sách `{username, label, description}` từ cấu hình; `[]` khi tắt. Không trả credential. |
| `POST /auth/demo-login {username}` (public) | Chỉ nhận username có trong cấu hình, tài khoản đang hoạt động, không chờ đổi mật khẩu, không có vai trò `ADMIN` và không có quyền quản trị (quy tắc dưới). Tạo session riêng đánh dấu `user_sessions.is_demo`. Audit `LOGIN_SUCCEEDED` với `metadata.method = PUBLIC_DEMO`. Lỗi chung: 403 `DEMO_UNAVAILABLE`. |
| AuthGuard, mỗi request của session demo | Kiểm lại chính sách trên dữ liệu hiện tại. Tắt tính năng, bỏ tài khoản khỏi danh sách hoặc cấp thêm quyền quản trị → session demo nhận 401 ngay request kế tiếp. Session đăng nhập thường của cùng tài khoản không bị ảnh hưởng. |
| Chặn với session demo | Đổi mật khẩu (`POST /auth/change-password`) và sửa hồ sơ cá nhân (`PATCH /me`) → 403 `DEMO_RESTRICTED`. UI ẩn mục “Đổi mật khẩu”, Hồ sơ cá nhân chỉ xem. |
| Quyền quản trị không được phép | Theo quy tắc, nên quyền thêm sau này bị chặn mặc định: mọi quyền `USER.*`, `ROLE.*`, `ORGANIZATION.*` (kể cả xem; bao trùm toàn bộ quyền `admin_only`), mọi quyền `*.MANAGE` và `*.CONFIGURE` (cấu hình hồ sơ, workflow, danh mục dùng chung `UOM.MANAGE`, `PROCUREMENT_CATALOG.MANAGE`), và vai trò `ADMIN` (`apps/api/src/modules/identity/public-demo.ts`). Quyền nghiệp vụ (VIEW, CREATE, APPROVE, RECEIVE, REASSIGN, `*_DOSSIER_MANAGE`) theo vai trò. |
| Route ghi không gắn permission | Test `public-demo.int.spec.ts` liệt kê và khóa danh sách đã review (logout, đọc thông báo của mình, workflow-groups cần `*.CONFIGURE`, gán PM kiểm `SALES_CONTRACT.ASSIGN_PM`, hai route self-service bị chặn). Route mới loại này làm test fail để buộc review. |
| Permission, data scope, workflow, audit | Dùng nguyên cơ chế hiện có của tài khoản demo. |
| Nhiều người cùng tài khoản | Mỗi lần chọn vai trò là một session độc lập; đăng xuất chỉ kết thúc session của mình. |
| Khóa đăng nhập do sai mật khẩu | Không chặn demo login (khóa bảo vệ mật khẩu, đường demo không dùng mật khẩu), để một người gõ sai không làm hỏng demo của người khác. Vô hiệu hóa tài khoản vẫn chặn. |

### Giới hạn (bảo vệ VPS)

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `PUBLIC_DEMO_LOGIN_LIMIT_PER_IP` | 20 | Lần chọn vai trò / phút / IP |
| `PUBLIC_DEMO_WRITE_LIMIT_PER_IP` | 60 | Request ghi (không phải GET) / phút / IP, mọi session demo |
| `PUBLIC_DEMO_MAX_FILE_BYTES` | 2097152 (2 MiB) | Kích thước một request upload từ session demo |
| `PUBLIC_DEMO_STORAGE_BYTES` | 104857600 (100 MiB) | Tổng dung lượng file hồ sơ một tài khoản demo đã upload, cộng các upload đang chạy của tài khoản đó; vượt → 413 `DEMO_STORAGE_FULL` |

Bộ đếm rate limit và phần giữ chỗ upload đồng thời nằm trong bộ nhớ của một API instance (như rate limit đăng nhập hiện có), reset khi restart.

## 2. Tạo tài khoản demo (script PROD4.1)

| Mã NV | Username | Vai trò (role code) | Nhóm ứng viên | Việc trong luồng HĐ → PR → PO → ĐNNK → PNK → Inventory |
|---|---|---|---|---|
| DEMO001 | `demo.sales` | `SALES` | `SC_RESPONSIBLE_SALES` | Lập HĐ bán (kèm file hợp đồng), chốt HĐ, tạo và gửi duyệt PR |
| DEMO002 | `demo.sales-head` | `SALES_HEAD` | `PR_APPROVE_SALES` | Duyệt PR do Sales gửi |
| DEMO003 | `demo.pm` | `PM` | `SC_RESPONSIBLE_PM` | Theo dõi HĐ được phân công làm PM, lập PR cho dự án |
| DEMO004 | `demo.pm-head` | `PM_HEAD` | `PR_APPROVE_PM` | Duyệt PR do PM gửi |
| DEMO005 | `demo.purchaser` | `PURCHASING` | `PR_RECEIVE` | Tiếp nhận PR đã duyệt, lập PO, gửi duyệt, xác nhận đặt hàng; lập và gửi duyệt ĐNNK (INV4: dùng lại tài khoản) |
| DEMO006 | `demo.director` | `DIRECTOR` | `PO_APPROVE` | Duyệt PO |
| DEMO007 | `demo.warehouse-manager` | `WAREHOUSE_MANAGER` | `GRR_APPROVE`, `GR_REVIEW` tại Chi nhánh | Duyệt ĐNNK, xem xét PNK, cập nhật thông tin hàng trong kho (kho được gán) |
| DEMO008 | `demo.warehouse-staff` | `WAREHOUSE_STAFF` | — | Lập PNK, khai báo SN, gửi xem xét; tra cứu tồn, lô, SN, lịch sử (kho được gán) |
| DEMO009 | `demo.chief-accountant` | `CHIEF_ACCOUNTANT` | `GR_APPROVE` tại Chi nhánh | Duyệt cuối PNK |

**INV4 (BA Q1).** Ba vai trò kho dùng role mặc định và bộ quyền INV2.5 nguyên trạng; script không cấp thêm quyền. Nhóm
`GRR_APPROVE`/`GR_REVIEW`/`GR_APPROVE` là nhóm theo Chi nhánh: tài khoản được thêm vào nhóm tại Chi nhánh ghi trong
cấu hình (`branch`). Thủ kho và Nhân viên kho có scope W nên cần `warehouses` (mã kho Active); thiếu, thừa hoặc sai
→ dừng. Tài khoản đã có không được sửa: thiếu kho đã cấu hình → dừng, Admin gán qua Quản trị người dùng rồi chạy lại.
Kế toán trưởng có `INVENTORY.VIEW_PRICE` nhưng không có `INVENTORY.VIEW` theo 04, nên không xem Tồn kho; Nhân viên kho
xem Tồn kho không có giá (INV-FIN-03).

Script `dist/database/provision-demo.js` (có trong API image từ release PROD4.1) tạo các tài khoản trên bằng chính
service Quản trị người dùng (`UserAdminService.create`, audit `EMPLOYEE_CREATED`/`ACCOUNT_CREATED` ghi tên người chạy)
và service Nhóm ứng viên workflow. Toàn bộ chạy trong **một transaction**: lỗi ở bất kỳ bước nào → không ghi gì.

- Mật khẩu: ngẫu nhiên 256 bit, hash bằng cơ chế hiện có, **không in ra, không lưu**; tài khoản demo chỉ vào qua Public Demo.
  `must_change_password = false` (không ai giữ mật khẩu để đổi lần đầu).
- Tài khoản đã có (username **và** mã NV cùng một người) → giữ nguyên (không reset mật khẩu, không sửa); chỉ kiểm tra
  còn hoạt động, đúng vai trò, đủ điều kiện Public Demo, và bổ sung vào nhóm ứng viên nếu chưa đủ điều kiện.
- Username hoặc mã NV thuộc người khác / chỉ khớp một bên → dừng (`Conflict for …`).
- Vai trò thiếu, không hoạt động hoặc có quyền quản trị (cùng quy tắc `isDemoDeniedPermission`) → dừng. Script không
  sửa vai trò. Sau khi tạo, kiểm tra từng tài khoản bằng đúng `demoAllowed` của Public Demo và `loadCandidateAccess` của nhóm.
- Không bật `PUBLIC_DEMO_ENABLED`; chỉ in giá trị `PUBLIC_DEMO_ACCOUNTS` để dùng ở mục 3.

**Điều kiện trước:** vai trò **Giám đốc** đã có (Quản trị → Vai trò → Thêm, code `DIRECTOR`): `PRODUCT.VIEW`,
`WAREHOUSE.VIEW`, `INVENTORY.VIEW`, `SALES_CONTRACT.VIEW` (ALL), `PR.VIEW` (ALL), `PO.VIEW` (ALL), `PO.APPROVE` (ASSIGNED).
Đơn vị và chức danh cần dùng đã có (Quản trị → Tổ chức).

**Cấu hình tổ chức** (bắt buộc, theo code; script không tự đoán). Tạo trên server `deploy/demo-accounts.json`
(không chứa bí mật). `actor`: username admin còn hoạt động có `USER.MANAGE` và quyền cấu hình nhóm (`*.CONFIGURE`).
Thứ tự khóa = thứ tự tạo: đặt người quản lý (`manager`, tùy chọn) **trước** người được quản lý.

```json
{
  "actor": "<admin username>",
  "organization": {
    "demo.director":   { "orgUnit": "<mã đơn vị>", "jobTitle": "<mã chức danh>" },
    "demo.sales-head": { "orgUnit": "<…>", "jobTitle": "<…>" },
    "demo.pm-head":    { "orgUnit": "<…>", "jobTitle": "<…>" },
    "demo.sales":      { "orgUnit": "<…>", "jobTitle": "<…>", "manager": "demo.sales-head" },
    "demo.pm":         { "orgUnit": "<…>", "jobTitle": "<…>", "manager": "demo.pm-head" },
    "demo.purchaser":  { "orgUnit": "<…>", "jobTitle": "<…>" },
    "demo.warehouse-manager": { "orgUnit": "<…>", "jobTitle": "<…>", "branch": "<mã Chi nhánh>", "warehouses": ["<mã kho>"] },
    "demo.warehouse-staff":   { "orgUnit": "<…>", "jobTitle": "<…>", "manager": "demo.warehouse-manager", "warehouses": ["<mã kho>"] },
    "demo.chief-accountant":  { "orgUnit": "<…>", "jobTitle": "<…>", "branch": "<mã Chi nhánh>" }
  }
}
```

**Chạy** (thư mục `deploy/`, alias `erp` của PROD2; config đọc từ stdin, không cần mount):

```sh
# 1. Dry-run: chạy mọi kiểm tra và bước ghi rồi rollback. Kết quả mong đợi: các dòng CREATED/GROUP và "DRY RUN: …".
erp run --rm --no-deps -T api node dist/database/provision-demo.js < demo-accounts.json
# 2. Apply (sau khi dry-run sạch). Chạy lại bất cứ lúc nào: tài khoản có sẵn báo "EXISTS … (unchanged)".
erp run --rm --no-deps -T api node dist/database/provision-demo.js --apply < demo-accounts.json
```

Lỗi in `FAILED (nothing written): <lý do>` và exit 1. Dòng cuối in `PUBLIC_DEMO_ACCOUNTS='…'` cho mục 3 (chỉ dùng sau
khi BA nghiệm thu). Dry-run không ghi dữ liệu nhưng có thể làm tăng sequence id (bình thường với PostgreSQL).

Người xem đi trọn luồng: Sales lập và chốt HĐ, tạo PR, gửi duyệt → đăng xuất, chọn Trưởng bộ phận Sales, duyệt → Mua hàng
tiếp nhận PR, lập PO, gửi Giám đốc → Giám đốc duyệt → Mua hàng xác nhận đặt hàng (PO Hoàn tất). Đã kiểm chứng trên Test
(`docs/screenshots/prod4/04-…09-…`) và tự động trong `apps/api/src/public-demo-flow.int.spec.ts`.
INV4 nối tiếp: Mua hàng lập ĐNNK, gửi Thủ kho → Thủ kho duyệt → Nhân viên kho lập PNK, khai báo SN, gửi xem xét → Thủ kho
xem xét → Kế toán trưởng duyệt → Nhân viên kho xem tồn, lô, SN và lịch sử. Kiểm chứng tự động cùng file test, kể cả Thu hồi
và duyệt lại PNK. Kịch bản BA: [INV4 §8](inv4-integration-readiness.md#8-ba-uat--kịch-bản-e2e-theo-vai-trò).

## 3. Bật / tắt

Trong `deploy/.env.prod` (server, `chmod 600`):

```dotenv
PUBLIC_DEMO_ENABLED=true
PUBLIC_DEMO_ACCOUNTS='[{"username":"demo.sales","label":"Nhân viên Sales","description":"Lập hợp đồng bán (HĐ), tạo và gửi duyệt đề nghị mua hàng (PR)"},{"username":"demo.sales-head","label":"Trưởng bộ phận Sales","description":"Duyệt PR do Sales gửi"},{"username":"demo.pm","label":"Quản lý dự án (PM)","description":"Theo dõi HĐ được phân công, lập PR cho dự án"},{"username":"demo.pm-head","label":"Trưởng bộ phận PM","description":"Duyệt PR do PM gửi"},{"username":"demo.purchaser","label":"Nhân viên Mua hàng","description":"Nhận PR đã duyệt, lập và xác nhận đơn đặt hàng (PO)"},{"username":"demo.director","label":"Giám đốc","description":"Duyệt đơn đặt hàng (PO)"},{"username":"demo.warehouse-manager","label":"Thủ kho","description":"Duyệt đề nghị nhập kho (ĐNNK), xem xét phiếu nhập kho (PNK), cập nhật thông tin hàng trong kho"},{"username":"demo.warehouse-staff","label":"Nhân viên kho","description":"Lập phiếu nhập kho (PNK), khai báo SN, tra cứu tồn kho và SN"},{"username":"demo.chief-accountant","label":"Kế toán trưởng","description":"Duyệt phiếu nhập kho (PNK)"}]'
```

Áp dụng: `erp up -d api` (tạo lại container api để đọc env). Tắt: `PUBLIC_DEMO_ENABLED=false` rồi `erp up -d api`;
mọi session demo đang mở nhận 401 ở request kế tiếp. Giá trị khác `true` hoặc JSON sai đều coi là tắt (fail closed).
`label`/`description` chỉ là chữ hiển thị; không đưa mật khẩu hay thông tin nội bộ vào đây.

Kiểm tra sau khi bật: `curl -s https://<host>/api/auth/demo-accounts` trả đúng danh sách; trên màn Đăng nhập chọn từng vai trò.

## 4. Reset dữ liệu demo (thủ công)

Dùng backup/restore PROD2 (`docs/runbooks/prod2-production-deployment.md`). Restore **thay toàn bộ** DB và file hồ sơ.

Về session: bảng `user_sessions` nằm trong backup, nên session còn mở lúc backup sẽ quay lại cùng dữ liệu. Vì vậy
`deploy/restore.sh` (khi API đang dừng) cho hết hạn mọi session còn mở của bản vừa restore trước khi khởi động lại API.
Token phát hành sau thời điểm backup không có dòng session trong DB đã restore nên cũng bị từ chối. Kết quả: sau reset,
mọi người (kể cả admin và người đang xem demo) phải đăng nhập lại.

1. Chuẩn bị “bản chuẩn demo” một lần: tạo dữ liệu mẫu, `deploy/backup.sh`, ghi lại thư mục backup; đặt `KEEP` đủ lớn
   hoặc sao chép thư mục đó ra ngoài vòng xoay.
2. Reset:
   1. Tắt demo (mục 3: `PUBLIC_DEMO_ENABLED=false`, `erp up -d api`): các session demo đang mở nhận 401 ngay.
   2. `deploy/backup.sh` để giữ trạng thái trước reset.
   3. `deploy/restore.sh backups/<bản chuẩn demo>`, gõ tên project để xác nhận. Script dừng API, thay DB và file,
      cho hết hạn mọi session, rồi khởi động lại API.
   4. Kiểm tra: `erp exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT count(*) FROM user_sessions WHERE revoked_at IS NULL AND expires_at > now()"'`
      trả `0`.
3. Bật lại demo (mục 3) và chọn thử từng vai trò.

Lưu ý: restore cũng đưa tài khoản/quyền/mật khẩu admin về trạng thái của bản chuẩn.

## 5. Rủi ro còn lại

- Dữ liệu dùng chung: người xem có thể sửa/hủy chứng từ của nhau theo quyền nghiệp vụ (BA chấp nhận); reset thủ công.
- Rate limit theo IP: nhiều người sau cùng NAT chia chung hạn mức; một người đổi IP liên tục vượt được giới hạn phút
  (vẫn bị giới hạn dung lượng file theo tài khoản).
- Giới hạn file kiểm theo `Content-Length` của request multipart (thiếu header → từ chối); giới hạn chung của hệ thống (`DOSSIER_MAX_FILE_BYTES`)
  vẫn áp dụng sau đó.
