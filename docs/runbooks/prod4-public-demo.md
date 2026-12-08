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

## 2. Tạo tài khoản demo (Admin, trên giao diện)

Vai trò demo mẫu (dùng vai trò nghiệp vụ có sẵn; Giám đốc là vai trò mới Admin tạo):

| Username | Vai trò (role) | Việc trong luồng HĐ → PR → PO |
|---|---|---|
| `demo.sales` | Sales | Lập HĐ bán (kèm file hợp đồng), chốt HĐ, tạo và gửi duyệt PR |
| `demo.sales-head` | Trưởng bộ phận Sales | Duyệt PR do Sales gửi (nhóm `PR_APPROVE_SALES`) |
| `demo.pm` | PM | Theo dõi HĐ được phân công làm PM, lập PR cho dự án |
| `demo.pm-head` | Trưởng bộ phận PM | Duyệt PR do PM gửi (nhóm `PR_APPROVE_PM`) |
| `demo.purchaser` | Mua hàng | Tiếp nhận PR đã duyệt (nhóm `PR_RECEIVE`), lập PO, gửi duyệt, xác nhận đặt hàng |
| `demo.director` | Giám đốc | Duyệt PO (nhóm `PO_APPROVE`) |

1. Vai trò **Giám đốc** (Quản trị → Vai trò → Thêm): `PRODUCT.VIEW`, `WAREHOUSE.VIEW`, `INVENTORY.VIEW`,
   `SALES_CONTRACT.VIEW` (ALL), `PR.VIEW` (ALL), `PO.VIEW` (ALL), `PO.APPROVE` (ASSIGNED). Không thêm quyền ở mục 1.
2. Quản trị → Người dùng → Thêm người dùng cho từng dòng bảng trên, gán **một** vai trò, đơn vị như người dùng thật.
3. Mật khẩu ban đầu: chuỗi ngẫu nhiên dài (`openssl rand -hex 24`), không lưu, không chia sẻ. Tài khoản mới phải đổi
   mật khẩu lần đầu: đăng nhập một lần bằng mật khẩu đó, đổi sang một chuỗi ngẫu nhiên khác, rồi bỏ đi. Tài khoản còn
   `must_change_password` không vào được qua demo.
4. Quản trị → Nhóm ứng viên workflow: thêm tài khoản demo vào nhóm ghi trong bảng; thêm `demo.sales`/`demo.pm` vào
   `SC_RESPONSIBLE_SALES`/`SC_RESPONSIBLE_PM` để chọn được làm người phụ trách HĐ.

Người xem đi trọn luồng: Sales lập và chốt HĐ, tạo PR, gửi duyệt → đăng xuất, chọn Trưởng bộ phận Sales, duyệt → Mua hàng
tiếp nhận PR, lập PO, gửi Giám đốc → Giám đốc duyệt → Mua hàng xác nhận đặt hàng (PO Hoàn tất). Đã kiểm chứng trên Test
(`docs/screenshots/prod4/04-…09-…`) và tự động trong `apps/api/src/public-demo-flow.int.spec.ts`.

## 3. Bật / tắt

Trong `deploy/.env.prod` (server, `chmod 600`):

```dotenv
PUBLIC_DEMO_ENABLED=true
PUBLIC_DEMO_ACCOUNTS='[{"username":"demo.sales","label":"Nhân viên Sales","description":"Lập hợp đồng bán (HĐ), tạo và gửi duyệt đề nghị mua hàng (PR)"},{"username":"demo.sales-head","label":"Trưởng bộ phận Sales","description":"Duyệt PR do Sales gửi"},{"username":"demo.pm","label":"Quản lý dự án (PM)","description":"Theo dõi HĐ được phân công, lập PR cho dự án"},{"username":"demo.pm-head","label":"Trưởng bộ phận PM","description":"Duyệt PR do PM gửi"},{"username":"demo.purchaser","label":"Nhân viên Mua hàng","description":"Nhận PR đã duyệt, lập và xác nhận đơn đặt hàng (PO)"},{"username":"demo.director","label":"Giám đốc","description":"Duyệt đơn đặt hàng (PO)"}]'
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
