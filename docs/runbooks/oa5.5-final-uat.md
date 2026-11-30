# OA5.5 — UAT và nghiệm thu tổng thể OA5

**Trạng thái: BA ACCEPTED** (OA5.5 và toàn bộ OA5). Nhánh `feat/admin-ux-refinement`. OA5.4 đã đóng (BA ACCEPTED, D14) và commit `ac40f36`. OA5.5 **chưa commit**.

Căn cứ: [OA5.0](oa5.0-current-state-review.md) (§7–§10), [OA5.1](oa5.1-common-admin-ui.md), [OA5.2](oa5.2-role-permissions.md), [OA5.3](oa5.3-user-effective-access.md), [OA5.4](oa5.4-org-dossier-refinement.md), [Clean Reset](oa3-migration-deployment.md).

## 1. Đóng OA5.4

Câu cảnh báo di chuyển đơn vị đổi theo BA (VI): "Việc di chuyển đơn vị có thể làm thay đổi phạm vi truy cập và xử lý chứng từ của người dùng có phạm vi ‘Đơn vị và cấp dưới’ tại các đơn vị cấp trên cũ hoặc mới." Đã cập nhật bản EN tương ứng và test so khớp nguyên câu. Runbook OA5.4 chuyển BA ACCEPTED, ghi D14. Commit `ac40f36`, working tree sạch.

## 2. Ma trận nghiệm thu OA5

| CP | Phạm vi | Trạng thái | Bằng chứng nghiệm thu OA5.5 |
|---|---|---|---|
| OA5.0 | Khảo sát, thiết kế W1–W3, D01–D10 | BA ACCEPTED | `70d0c99` |
| OA5.1 | Thuật ngữ D01, thứ tự scope/module D02/F31, `ImpactConfirmDialog`, `footerAside`, loading/lỗi chung | BA ACCEPTED | Regression Web, UAT dùng các dialog này |
| OA5.2 | W1 bảng phân quyền, W2 xác nhận lưu, `StickyPanelHeader`, D11 mã nhân sự | BA ACCEPTED | UAT §4.1 (lưu thật, kiểm DB, version conflict, lịch sử) |
| OA5.3 | W3 7 tab, quyền hiệu lực, F14 xác nhận đổi tổ chức, FIX01–FIX04 | BA ACCEPTED | UAT §4.2 (lưu thật, quyền hiệu lực sau lưu) |
| OA5.4 | F17, F18, F23, F24 một phần, F29, F30, F34 | BA ACCEPTED | UAT §4.3–§4.4 (di chuyển thật, D04 end-to-end) |
| OA5.5 | Regression, UAT, D12, dọn Test | BA ACCEPTED | Runbook này |

Carryover giữ nguyên: D09 tên quyền legacy → OA6; i18n Cấu hình quy trình và technical debt → OA7; F16 chưa duyệt; lịch sử cấu hình hồ sơ (cần API).

## 3. Regression và build

| Hạng mục | Kết quả |
|---|---|
| Full API regression (`mini_erp_test`) | **24 suite, 342/342 pass**. Chạy trước UAT; API không đổi trong OA5.5 |
| Full Web regression | **27 file, 218/218 pass** (sau các sửa ở §5; OA5.4: 215) |
| Build API (`nest build`) | Pass |
| Build Web (`tsc --noEmit && vite build`) | Pass (cảnh báo kích thước chunk có từ trước) |
| `git diff --check` | Sạch |

Không sửa test nào để "cho pass": 3 test mới chỉ bổ sung cho 3 lỗi tìm thấy ở §5. Test cũ duy nhất đổi là câu cảnh báo của OA5.4 theo yêu cầu BA.

## 4. UAT với API thật

**Môi trường:**
- API build hiện tại ở :3101 với `DATABASE_URL=mini_erp_test`; Web Vite ở :5181. Không dùng Dev.
- Trình duyệt là **Google Chrome 158 có giao diện, dùng GPU** (RTX 4060, cửa sổ 2048×1104, UA không có "Headless"). Viewport 1366×768, và 1920×1080 ở các bước có ghi chú.

**Chuẩn bị Test theo README:**
1. Seed `--fixture-users`.
2. Cấu hình nhóm ứng viên qua `/admin/workflow-groups`: `SC_RESPONSIBLE_SALES`=SALES, `PR_APPROVE_SALES`=SALES_HEAD, `PR_RECEIVE`=PURCHASING.
3. Tạo đơn vị `UAT-CTY > UAT-KD > UAT-KD1`, `UAT-CTY > UAT-MH`, chức danh `UAT-NV`, loại hồ sơ `UAT-A/B/C`, cấu hình PR = [UAT-A, UAT-B].

### 4.1 Vai trò (PM)

| Bước | Kết quả |
|---|---|
| Sửa trong UI: cấp `PR.APPROVE` (Được giao xử lý), thu hồi `GIR.CREATE`, thêm phạm vi "Đơn vị và cấp dưới" cho `PR.VIEW`, gỡ thành viên `pm`, thêm `warehouse` | Footer "Chưa lưu: Cấp thêm 1 quyền · Thu hồi 1 quyền · Đổi phạm vi dữ liệu 1 quyền · Thêm 1 thành viên · Gỡ 1 thành viên" |
| Version conflict: phiên khác đổi mô tả vai trò qua API, sau đó Lưu → xác nhận | "Lưu vai trò không thành công / Dữ liệu vừa được người khác cập nhật…", bản nháp giữ nguyên |
| Tải lại, làm lại, Lưu → xác nhận W2 | W2 đúng 5 dòng tóm tắt; thành viên "Được thêm (1) WAREHOUSE_MANAGER · …", "Bị gỡ (1) PM · …" (mã nhân sự, D11). **Lưu thành công** |
| DB sau lưu | `role_permissions` có PR.APPROVE, không còn GIR.CREATE; scope PR.APPROVE=ASSIGNED; PR.VIEW=ASSIGNED,CREATOR,ORG_UNIT_TREE,RESPONSIBLE; thành viên = warehouse; `roles.version`=3 |
| Lịch sử | Đủ các dòng Thêm/Gỡ người dùng, Thêm/Gỡ quyền, Sửa thông tin (từ phiên khác), **Đổi phạm vi dữ liệu** (sau sửa §5.1) |

### 4.2 Người dùng (`sales`)

| Bước | Kết quả |
|---|---|
| Thêm vai trò PM, cấp kho HN, thêm phân công UAT-KD1 (chính) → Lưu → xác nhận | Tóm tắt "Thêm 1 vai trò · Cấp 1 kho · Thêm 1 phân công". **Lưu thành công** |
| DB sau lưu | Vai trò PM,SALES; kho HCM,HN; phân công UAT-KD1 (chính); `users.version`=4 |
| Quyền hiệu lực sau lưu | "15 quyền hiệu lực · 2 vai trò đang áp dụng PM, SALES". `PR.APPROVE` phạm vi "Được giao xử lý", nguồn PM, phản ánh luôn thay đổi ở §4.1 |
| Lịch sử | "Thêm vai trò PM", "Thay đổi tổ chức: UAT-KD1 … (Chính)", "Thay đổi kho được cấp: HN" (thời gian tới giây) |

### 4.3 Cơ cấu tổ chức (di chuyển thật và tác động phạm vi)

Để đo tác động, `sales-head` (qua API trên Test) được phân công vào UAT-KD và gán thêm PM, nên có `PR.VIEW` với phạm vi "Đơn vị và cấp dưới".

| Bước | Phạm vi cây của `sales-head` (API effective-access) |
|---|---|
| Trước di chuyển | UAT-KD, UAT-KD1 |
| UI: UAT-KD1 → UAT-MH (tìm "mua", xác nhận "Trước UAT-CTY › UAT-KD › UAT-KD1 / Sau UAT-CTY › UAT-MH › UAT-KD1", "0 đơn vị con · 1 phân công…") → **Lưu thành công** | UAT-KD |
| UI: UAT-KD1 → UAT-KD | UAT-KD, UAT-KD1 |

Lịch sử đơn vị ghi "Đơn vị cha: UAT-KD → UAT-MH". Ở lần di chuyển thứ nhất, UAT phát hiện lỗi F29 (§5.2), đã sửa và kiểm lại ở lần thứ hai.

### 4.4 Cấu hình hồ sơ: D04 end-to-end

| Bước | Kết quả |
|---|---|
| `seed:demo` lần 1 (tạo PR qua service thật, snapshot khi tạo) | PR-2026-000001, -000002: [UAT-A, UAT-B] |
| UI: thêm UAT-C, gỡ UAT-B, đưa UAT-C lên đầu → xác nhận → **Lưu thành công** | DB cấu hình PR version 2 = [UAT-C, UAT-A] |
| `seed:demo` lần 2 | PR-2026-000003, -000004: [UAT-C, UAT-A]; **PR-1, PR-2 giữ nguyên [UAT-A, UAT-B]** |

Kết luận: cấu hình mới áp dụng cho chứng từ khởi tạo hồ sơ sau khi lưu; snapshot đã tồn tại giữ nguyên. Suite API `dossier.int.spec` (snapshot một lần, bỏ qua cấu hình đổi) cũng pass.

### 4.5 Tài khoản quyền hạn chế (`viewer`, `sales`)

Mật khẩu fixture trong `.env` không khớp vì người dùng đã có sẵn từ regression và seed không đặt lại. Admin dùng thao tác "Đặt lại mật khẩu" trên Test; mỗi người dùng đổi mật khẩu tạm bắt buộc trước khi kiểm.

| Kiểm tra | `viewer` | `sales` |
|---|---|---|
| Quyền quản trị trong `/auth/me` | không có | không có |
| `GET /admin/roles`, `/admin/roles/3`, `/admin/users`, `/admin/users/3/effective-access`, `/admin/org-units/tree`, `/dossier-configurations/PR`, `/admin/workflow-groups` | 403 tất cả | 403 tất cả |
| `PUT /admin/roles/3` | 403 | 403 |
| UI: menu quản trị | — | Không có mục Vai trò/Người dùng/Cơ cấu/Chức danh/Cấu hình |
| UI: mở thẳng `/roles/3`, `/users/3`, `/org-units/3`, `/dossier-configurations/PR`, `/workflow-configuration` | — | "Không tìm thấy trang hoặc bạn không có quyền truy cập." |

Các màn quản trị OA5 dùng quyền admin-only (`ROLE.*`, `USER.*`, `ORGANIZATION.*`, `DOSSIER_CONFIG.MANAGE`), nên tài khoản không phải ADMIN không thể là "quản trị viên hạn chế". UAT này xác nhận chặn đúng ở UI và API.

### 4.6 Hủy xác nhận, bản nháp, dirty guard, viewport

- Đã kiểm ở OA5.2–OA5.4 và kiểm lại trong OA5.5 khi UAT:
  - Hủy xác nhận ở Vai trò, Người dùng, Tổ chức và Hồ sơ đều giữ bản nháp.
  - Rời trang có thay đổi bị `beforeunload` chặn (Hồ sơ).
  - Bản nháp còn sau version conflict (Vai trò, Người dùng).
- 1366×768 và 1920×1080: các dialog không tràn; tab Phân quyền 10/16 hàng; tab W3 vừa một hàng; vệt D12 kiểm ở cả hai viewport (§5.3).

## 5. Lỗi phát hiện trong UAT và đã sửa (phạm vi OA5)

### 5.1 Lịch sử vai trò: thay đổi phạm vi hiện mã thô và rỗng

- **Hiện tượng:** hành động hiện "SCOPES_UPDATED" và nội dung "PR.VIEW: →".
- **Nguyên nhân:** `before/after` là mảng scope, nhưng `show()` của `ActivityHistoryTable` chỉ xử lý chuỗi và object (in mảng thành rỗng). Ngoài ra thiếu nhãn i18n cho `roles.history.SCOPES_UPDATED`.
- **Sửa:**
  - Common `show()` hiển thị mảng theo từng phần tử, qua `formatItem` của màn nếu có.
  - Màn Vai trò dịch mã scope sang nhãn D01.
  - Thêm nhãn "Đổi phạm vi dữ liệu" / "Data scope changed".
- **Kiểm chứng:** test `OA5.5 role history`. Chromium hiện "Đổi phạm vi dữ liệu · PR.VIEW: Được giao xử lý, Do mình tạo, Do mình phụ trách → … Đơn vị và cấp dưới …".
- **Giới hạn:** thứ tự scope trong dòng lịch sử theo dữ liệu đã ghi, chưa sắp theo D02.

### 5.2 F29: sau khi di chuyển, đơn vị đang chọn biến mất khỏi cây

- **Hiện tượng:** di chuyển UAT-KD1 sang UAT-MH, cây tải lại nhưng UAT-MH vẫn đóng nên không thấy đơn vị đang chọn.
- **Nguyên nhân:** việc tự mở tới đơn vị chỉ chạy một lần cho mỗi id.
- **Sửa:** chạy lại khi đường dẫn cha của đơn vị đang chọn thay đổi.
- **Kiểm chứng:**
  - Test mới mô phỏng cây tải lại sau di chuyển ("Làm mới"). Test này **fail khi bỏ bản sửa** và pass khi có.
  - Chromium: sau di chuyển, node vẫn hiện và được chọn.

### 5.3 D12: vệt chữ khi cuộn dưới thanh tab

- **Tái hiện:** có, trên Chrome thật có giao diện và GPU, ở 2 màn (Phân quyền, Quyền hiệu lực), nhiều vị trí cuộn, cả khi cuộn đã dừng 1,5 giây.
- **Giả thuyết cũ bị bác bỏ:** giả thuyết "Chromium headless" ở OA5.3 sai vì trình duyệt dùng suốt OA5 không phải headless.
- **Nguyên nhân (đo bằng thực nghiệm):**
  - Panel bắt đầu ở toạ độ lẻ (`top = 181.6px`), header dính đặt đúng mép này (lệch 0).
  - Nội dung cuộn và header dính được ghép thành hai lớp, mỗi lớp làm tròn mép lẻ khác nhau, nên lộ một khe dưới 1px của hàng đang trượt qua (ví dụ hàng `PR.CONFIGURE` 168.8–204.8px vắt qua mép).
  - Phép thử: `clip-path: inset(0)` trên panel **không** hết vệt; ẩn hàng thì hết; phủ thêm dải nền 3–4px phía trên header thì hết.
- **Sửa tại Common `StickyPanelHeader`:** thêm `box-shadow: 0 -4px 0 <paper>` phía trên header. Panel cắt phần này nên không ảnh hưởng gì ngoài panel.
- **Kiểm chứng:**
  - Ảnh ghép phóng to dải mép ở 24 vị trí (2 màn × 2 viewport × 6 vị trí cuộn): bản gốc có vệt ở nhiều vị trí, bản sửa sạch tất cả.
  - Test component kiểm rule CSS.
- **Ảnh:**
  - [01-d12-before-vs-fix.png](../screenshots/oa5.5/01-d12-before-vs-fix.png): mỗi dòng là dải 14px quanh mép panel, phóng ×2; "base" = trước, "FIX" = sau.
  - [02-d12-after-1366-1920.png](../screenshots/oa5.5/02-d12-after-1366-1920.png): bản sửa thật ở 1366×768 và 1920×1080.
- **Giới hạn:** đã kiểm trên một máy (Windows, GPU NVIDIA, DPR ≈ 1). Đề nghị BA nhìn nhanh trên máy BA (DPR/zoom khác) khi nghiệm thu.

## 6. Trạng thái Dev/Test sau kiểm thử

**Dọn Test theo [Clean Reset](oa3-migration-deployment.md):**
1. Dừng mọi tiến trình dùng Test.
2. Xác minh container `mini-erp-portfolio-postgres-1` (cổng `127.0.0.1:5442`, volume `mini-erp-portfolio_pgdata`, `data_directory=/var/lib/postgresql/data`), các DB `mini_erp`, `mini_erp_test`, `mini_erp_e2e` đều thuộc owner `mini_erp`, không còn session.
3. `DROP DATABASE mini_erp_test` → `CREATE DATABASE mini_erp_test OWNER mini_erp`.
4. `migration:run` (33 migration) và `seed` (không fixture).

Không đụng volume, `mini_erp` (Dev) hay `mini_erp_e2e`.

| DB | Migration | Users | Roles | Org units | Loại hồ sơ | PR | Vai trò UAT |
|---|---|---|---|---|---|---|---|
| `mini_erp_test` (sau dọn) | 33 | 1 (`admin`) | 7 | 0 | 0 | 0 | 0 |
| `mini_erp` (Dev) | 33 | 1 | 7 | 0 | 0 | 0 | 0 |

- Dev khớp số đếm đã ghi trước khi bắt đầu OA5.5 (1 user, 7 role, 0 đơn vị).
- Toàn bộ fixture khảo sát/UAT của OA5 đã bị loại bỏ cùng database Test cũ, gồm vai trò `UAT_THIEU_PV` có scope bị xóa bằng SQL (OA5.3), fixture OA5.3 §8.5, OA5.4 §5 và dữ liệu UAT OA5.5.
- Storage hồ sơ `.local/dossiers`: rỗng. UAT không tải tệp; giữ nguyên thư mục.
- Admin của Test mới dùng mật khẩu seed gốc (chưa đổi).

**Lưu ý môi trường:** container PostgreSQL bị tắt một lần giữa OA5.4 (máy khởi động lại); đã bật lại bằng `pnpm db:up`. Storage hồ sơ mặc định (`.local/dossiers`) dùng chung cho API chạy với Dev hay Test, trái với khuyến nghị "storage riêng" của runbook Clean Reset. OA5.5 không ghi tệp nên không ảnh hưởng, nhưng nên đặt `DOSSIER_STORAGE_DIR` riêng cho Test ở các đợt UAT có tệp.

## 7. Lỗi còn tồn tại và carryover

- D12: đã sửa; chỉ còn khuyến nghị BA nhìn lại trên máy khác (§5.3).
- Lịch sử vai trò: thứ tự scope trong một dòng lịch sử theo dữ liệu lưu, không theo D02.
- F29 nhớ trạng thái cây theo phiên (D14), không giữ qua tải lại trang.
- D09 (tên quyền legacy) → OA6. i18n Cấu hình quy trình, technical debt → OA7. F16 chưa duyệt. Lịch sử cấu hình hồ sơ cần API.
- **Bắt buộc trước UAT có upload tệp ở OA6:** tách storage hồ sơ Test/Dev (`DOSSIER_STORAGE_DIR` riêng cho Test).

## 8. Git

Commit OA5 (từ `main` `eb7628d`):

```
ac40f36 feat(admin): OA5.4 organization structure and dossier configuration refinements
7ac8914 feat(admin): OA5.3 user detail tabs and effective access
5898a4c feat(admin): OA5.2 role permission editor, save confirmation and D11 member codes
6be330e feat(admin): OA5.1 common admin UI and terminology
70d0c99 docs(admin): OA5.0 current-state review and admin UX design
```

OA5.5 (chưa commit):

```
 M apps/web/src/config/i18n.ts
 M apps/web/src/features/administration/OrgUnitsPage.tsx
 M apps/web/src/features/administration/RoleDetail.tsx
 M apps/web/src/features/administration/orgUnits.test.tsx
 M apps/web/src/features/administration/roles.test.tsx
 M apps/web/src/shared/components/ActivityHistoryTable.tsx
 M apps/web/src/shared/components/DetailTabs.test.tsx
 M apps/web/src/shared/components/DetailTabs.tsx
?? docs/runbooks/oa5.5-final-uat.md
?? docs/screenshots/oa5.5/
```

**OA5 đóng — BA ACCEPTED.**
