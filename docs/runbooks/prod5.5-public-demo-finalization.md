# PROD5.5 — Public Demo Finalization & ORG-UX-01

Baseline: PROD chạy `4df9975`. PROD5.5a (discovery) đã được BA review. Runbook vận hành Public Demo là nguồn duy nhất:
[PROD4](prod4-public-demo.md). Runbook này ghi quyết định, thay đổi và checklist triển khai PROD5.6.

## 1. Quyết định BA

| # | Quyết định |
|---|---|
| Q1 | Demo dùng kho và master data hiện có. Không tạo Chi nhánh, kho hay workflow riêng cho demo |
| Q2 | Reset thủ công khi cần từ backup chuẩn. Không scheduler, không reset tự động |
| Q3 | Mô tả `demo.purchaser` trong code có ĐNNK |
| Q4 | Giữ nguyên quyền `demo.director` (không xem Tồn kho, không xem giá PXK) |
| — | Giữ nguyên 9 tài khoản. Tận dụng dữ liệu hiện có, bổ sung bộ chứng từ có tồn và SN để trải nghiệm Outbound. Xử lý ORG-UX-01 trong cùng checkpoint. BA chấp nhận rủi ro dùng chung tài khoản và dữ liệu |

## 2. Gap Analysis (cập nhật sau PROD5.5b)

| Nghiệp vụ | Code/test | PROD (cần PROD5.6) |
|---|---|---|
| HĐ, PR, PO | Đủ (PROD4) | Đã nghiệm thu |
| ĐNNK, PNK | Đủ (INV4) | Kiểm kho của Thủ kho/NV kho, nhóm `GRR_APPROVE`/`GR_REVIEW`/`GR_APPROVE` @ Chi nhánh |
| ĐNXK, PXK, hoàn thành xuất | Đủ (INV5.6: Thủ kho vào `GIR_APPROVE` @ Nhóm kho dự án, `GI_APPROVE` @ Chi nhánh) | Kiểm Thủ kho đã có hai nhóm; chưa có → `provision-demo --apply` thêm |
| Tồn kho, lô, SN, lịch sử, truy vết | Đủ cho Thủ kho/NV kho tại kho được gán | Kiểm kho được gán |
| Mô tả ở Login | **Đã sửa** (PROD5.5b): Mua hàng có ĐNNK; Thủ kho có tra cứu tồn và SN | Cập nhật `PUBLIC_DEMO_ACCOUNTS` từ output script |
| Dữ liệu trải nghiệm Outbound | — | Tạo bằng UI theo [PROD4 §4.1](prod4-public-demo.md#41-dữ-liệu-trải-nghiệm-prod55b), rồi backup chuẩn |

Rà 9 mô tả: Sales, Trưởng Sales, PM, Trưởng PM, Giám đốc, NV kho, Kế toán trưởng đúng với 04 và luồng hiện hành, không đổi.

## 3. Thay đổi

| Phạm vi | File | Nội dung |
|---|---|---|
| Mô tả demo | `apps/api/src/database/provision-demo.ts` | Chỉ `description` của `demo.purchaser` và `demo.warehouse-manager`. Không đổi danh sách, role, nhóm, scope, logic provisioning hay policy |
| Test | `apps/api/src/database/provision-demo.spec.ts` | `publicDemoAccountsValue()` đọc được qua `demoAccounts()` thật: đủ 9 tài khoản đúng thứ tự, mô tả Mua hàng có ĐNNK |
| ORG-UX-01 | `apps/web/src/features/administration/OrgUnitsPage.tsx` | `pageGuardsNavigation` cho dialog xác nhận Xóa |
| Test | `apps/web/src/features/administration/orgUnits.test.tsx` | Regression trên data router như AppShell, DELETE có độ trễ |
| Tài liệu | PROD4, FRONTEND (`FormDialog`), 05 P54-AC10, runbook này | — |

Migration/seed: **không có**. Không đổi schema, permission, role grant, seed hay fixture. Không cần `migrate.js` hay `seed.js`.

## 4. ORG-UX-01 — Xóa đơn vị không hiện thông báo

**Tái hiện.** Dev server (`vite`, StrictMode) hiện thông báo bình thường; **bản build production** (`vite build` + `vite
preview`) tái hiện đúng lỗi BA: DELETE 204, cây làm mới, nhưng URL vẫn ở đơn vị đã xóa và không có dialog. Log tạm cho thấy
`onSuccess` → `onDeleted` chạy, `navigate()` được gọi nhưng không có `pushState/replaceState`.

**Root cause.** `FormDialog` gắn `RouteDiscardGuard` (`useBlocker`) khi `dirty || pending`. TanStack Query gọi `onSuccess`
lúc mutation còn `pending`, nên lệnh `navigate()` sang đơn vị cha bị blocker chặn; effect `pending && blocked →
blocker.reset()` hủy luôn lần điều hướng. Kết quả (`listResult` trong history state) không bao giờ tới trang cha. Giả thuyết
PROD5.5a (“không remount”) **sai**: AppShell đặt `key` theo id nên trang có remount. Lỗi phụ thuộc thời gian render: chỉ lộ
khi dialog kịp render ở trạng thái `pending` trước khi DELETE trả về.

**Sửa.** `pageGuardsNavigation` cho dialog Xóa, đúng như dialog Thêm/Sửa đơn vị cùng trang đã làm (cũng điều hướng trong
`onSuccess`). Dialog xác nhận không có dữ liệu nhập nên không mất gì khi bỏ guard. Không đổi Common, backend, permission hay
quy tắc ORG-01. Lỗi 404 khi tải lại đơn vị vừa xóa (PROD5.4) vẫn được tránh: predicate làm mới bỏ qua query của đơn vị đó.
Quy tắc ghi vào FRONTEND (`FormDialog`).

## 5. Verification

| Kiểm chứng | Kết quả |
|---|---|
| API `provision-demo.spec` + `public-demo` + `public-demo-flow` (PostgreSQL cô lập, container tạm) | 3 suite, 18/18 PASS. Luồng provisioning và E2E 7 chứng từ không đổi |
| Web `src/features/administration` | 88/88 PASS. Test ORG-UX-01 **FAIL khi gỡ bản sửa**, PASS khi có |
| Typecheck api, web; architecture test web; `git diff --check` | PASS |
| Trình duyệt, bản build production, 1366×768 | Xóa đơn vị con → về đơn vị cha, "Xóa thành công" ([ảnh](../screenshots/prod5.5b/01-org-delete-success-1366.png)), tự đóng sau 3 s, history state xóa; tải lại đơn vị cha không hiện lại. Xóa đơn vị gốc (dev) → về `/org-units`, có thông báo |
| SQL preflight §6.1 | Chạy trên DB dev local (cùng migration head): đúng tên bảng/cột |

Không chạy full regression local (CI chạy trên PR). Không lặp UAT 7 chứng từ.

## 6. Checklist PROD5.6 (PO thực hiện trên VPS sau khi PR merge)

Thư mục `/opt/mini-erp`, alias `erp` theo [PROD2 §2](prod2-production-deployment.md#2-server-files-optmini-erp). Không
dán secret, mật khẩu hay nội dung `.env.prod` vào chat, ticket hay Git.

### 6.1. Preflight read-only (trước deploy)

```bash
cd /opt/mini-erp
grep '^IMAGE_TAG=' .env.prod                       # mong đợi: 4df9975…
grep -c '^PUBLIC_DEMO_ACCOUNTS=' .env.prod         # 1 nếu đã bật demo
grep '^PUBLIC_DEMO_ENABLED=' .env.prod
cat demo-accounts.json                             # mapping đang dùng (không chứa secret)
curl -fsS https://<host>/api/health
curl -s https://<host>/api/auth/demo-accounts      # danh sách đang hiện ở Login
erp exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' <<'SQL'
-- P1. Tài khoản demo: trạng thái, role, kho được gán, đơn vị/chức danh chính
SELECT u.username, u.employee_code, u.is_active, u.employment_status, u.must_change_password,
  (SELECT string_agg(r.code, ',' ORDER BY r.code) FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id) AS roles,
  (SELECT string_agg(w.code, ',' ORDER BY w.code) FROM user_warehouses uw JOIN warehouses w ON w.id = uw.warehouse_id WHERE uw.user_id = u.id) AS warehouses,
  (SELECT o.code || '/' || j.code FROM org_memberships m JOIN org_units o ON o.id = m.org_unit_id JOIN job_titles j ON j.id = m.job_title_id
    WHERE m.user_id = u.id AND m.is_primary AND m.status = 'ACTIVE') AS org_job
FROM users u WHERE u.username LIKE 'demo.%' OR u.employee_code LIKE 'DEMO%' ORDER BY u.employee_code;
-- P2. Kho: Chi nhánh và Nhóm kho
SELECT w.code, w.is_active, b.code AS branch, b.is_active AS branch_active, g.code AS warehouse_group, g.is_project, g.is_active AS group_active
FROM warehouses w LEFT JOIN branches b ON b.id = w.branch_id LEFT JOIN warehouse_groups g ON g.id = w.warehouse_group_id ORDER BY w.code;
-- P3. Nhóm kho (provision-demo dùng nhóm is_project đang hoạt động cho GIR_APPROVE)
SELECT code, is_active, is_project FROM warehouse_groups ORDER BY code;
-- P4. Thành viên nhóm ứng viên (user hoặc role), kèm Chi nhánh / Nhóm kho
SELECT g.code AS candidate_group, coalesce(u.username, 'role:' || r.code) AS member, b.code AS branch, wg.code AS warehouse_group
FROM workflow_candidate_members m JOIN workflow_candidate_groups g ON g.id = m.group_id
LEFT JOIN users u ON u.id = m.user_id LEFT JOIN roles r ON r.id = m.role_id
LEFT JOIN branches b ON b.id = m.branch_id LEFT JOIN warehouse_groups wg ON wg.id = m.warehouse_group_id
ORDER BY g.code, b.code NULLS FIRST, wg.code NULLS FIRST, member;
-- P5. Role demo tồn tại và đang hoạt động
SELECT code, is_active FROM roles WHERE code IN ('SALES','SALES_HEAD','PM','PM_HEAD','PURCHASING','DIRECTOR','WAREHOUSE_MANAGER','WAREHOUSE_STAFF','CHIEF_ACCOUNTANT') ORDER BY code;
-- P6. Session demo đang mở
SELECT count(*) AS open_demo_sessions FROM user_sessions WHERE is_demo AND revoked_at IS NULL AND expires_at > now();
SQL
```

Đối chiếu, **dừng và báo BA** nếu lệch:

| Kiểm | Mong đợi |
|---|---|
| P1 | 9 dòng DEMO001–009, `is_active = t`, `ACTIVE`, `must_change_password = f`, đúng role ở PROD4 §2. Thủ kho và NV kho có cùng kho demo |
| P2 | Kho demo Active, có Chi nhánh Active, Nhóm kho `is_project = t` Active |
| P3 | Đúng **một** nhóm `is_project` Active |
| P4 | Thủ kho có `GRR_APPROVE`, `GR_REVIEW`, `GI_APPROVE` @ Chi nhánh của kho demo và `GIR_APPROVE` @ Nhóm kho dự án; Kế toán trưởng `GR_APPROVE` @ cùng Chi nhánh. Thiếu `GIR_APPROVE`/`GI_APPROVE` là gap đã biết, bước 6.3 bổ sung |
| P5 | 9 role, `is_active = t` |
| `demo-accounts.json` | Có đủ 9 khóa; `branch` của Thủ kho/Kế toán trưởng = Chi nhánh của kho demo (P2); `warehouses` của Thủ kho/NV kho = kho demo |

### 6.2. Deploy (PROD2 §5, release không có migration)

```bash
# Tắt demo trong lúc deploy (PROD5 R-06/R-07): sửa PUBLIC_DEMO_ENABLED=false trong .env.prod bằng editor, rồi:
erp up -d api
./backup.sh                                        # giữ trạng thái trước release
# Sửa IMAGE_TAG=<sha merge của PR PROD5.5b> trong .env.prod bằng editor, rồi:
erp pull && erp up -d
curl -fsS https://<host>/api/health                # 200
# Smoke PROD2 §5: đăng nhập admin, mở một HĐ, PR, PO, tải một file hồ sơ.
```

Release không có migration hay seed: **không** chạy `migrate.js`, `seed.js`.

### 6.3. Đồng bộ Public Demo (PROD4 §2–3)

```bash
# 1. Dry run: mọi kiểm tra và bước ghi rồi rollback.
erp run --rm --no-deps -T api node dist/database/provision-demo.js < demo-accounts.json
```

Mong đợi (in theo từng tài khoản, `GROUP` ngay sau `EXISTS` của tài khoản đó): 9 dòng `EXISTS … (unchanged)`, các dòng `GROUP` cho nhóm còn thiếu (ví dụ `GROUP demo.warehouse-manager →
GIR_APPROVE @ PROJECT_GROUP`, `… → GI_APPROVE @ <Chi nhánh>`), `DRY RUN: …`, dòng `PUBLIC_DEMO_ACCOUNTS='…'` (áp cuối), dòng `PUBLIC_DEMO_ENABLED is unchanged; …` (cuối).

| Lỗi `FAILED (nothing written): …` | Xử lý |
|---|---|
| `… exists without warehouses <mã>` | Admin gán kho cho tài khoản (Quản trị → Người dùng → tab Kho), chạy lại dry run |
| `Project warehouse group not configured` | Không có Nhóm kho dự án Active nào (script không xét kho). Dừng, báo BA (nhóm do `seed.js --production` tạo, PROD2 §5) |
| `Branch … missing / not found / inactive` | Sửa `branch` trong `demo-accounts.json` theo P2 |
| `Organization mapping missing for: …` | Thêm khóa còn thiếu vào `demo-accounts.json` (PROD4 §2) |
| `Role … holds administrative permissions` / `not eligible for Public Demo` | Dừng, báo BA. Không tự sửa role |
| `Conflict for …` | Dừng, báo BA |

```bash
# 2. Apply (sau dry run sạch). Chạy lại an toàn: tài khoản có sẵn không đổi.
erp run --rm --no-deps -T api node dist/database/provision-demo.js --apply < demo-accounts.json
```

3. Mở `.env.prod` bằng editor: thay **cả dòng** `PUBLIC_DEMO_ACCOUNTS=` bằng dòng `PUBLIC_DEMO_ACCOUNTS='…'` do bước 2 in ra;
   đặt `PUBLIC_DEMO_ENABLED=true`. Không chép dòng này qua chat.
4. Áp dụng và kiểm:

```bash
grep -c '^PUBLIC_DEMO_ACCOUNTS=' .env.prod          # 1
erp up -d api
curl -fsS https://<host>/api/health                 # 200
curl -s https://<host>/api/auth/demo-accounts | grep -o '"username"' | wc -l   # 9
curl -s https://<host>/api/auth/demo-accounts | grep -o 'ĐNNK'                 # có trong mô tả Mua hàng
```

Chạy lại P4 (§6.1): Thủ kho có đủ 4 nhóm.

### 6.4. Demo acceptance

1. Màn Đăng nhập: chọn lần lượt 9 vai trò; mỗi vai trò vào được, menu đúng phạm vi (Giám đốc có `INVENTORY.VIEW` nhưng không
   được gán kho nên Tồn kho không có dữ liệu, Q4; Kế toán trưởng không có `INVENTORY.VIEW`), không có menu Quản trị, không có “Đổi mật khẩu”; đăng xuất.
2. Thủ kho và NV kho: Tồn hiện tại, Lịch sử giao dịch, Tra cứu SN chỉ hiện kho demo.
3. Inventory workflow: đi luồng Outbound theo PROD4 §2 (PM ĐNXK → Thủ kho duyệt → NV kho PXK → Thủ kho duyệt và hoàn thành
   xuất) trên dữ liệu có sẵn; tồn giảm, giao dịch xuất và truy vết SN đúng.
4. Chuẩn bị dữ liệu trải nghiệm bằng UI theo [PROD4 §4.1](prod4-public-demo.md#41-dữ-liệu-trải-nghiệm-prod55b).
5. ORG-UX-01 (admin): xóa một đơn vị chưa dùng → về đơn vị cha, hiện “Xóa thành công”.
6. Sau khi BA nghiệm thu: `./backup.sh`, ghi lại thư mục làm **bản chuẩn demo**, sao chép ra ngoài vòng xoay `KEEP`
   (PROD4 §4). Reset thủ công khi cần theo PROD4 §4.

## 7. Independent review

Agent riêng (chỉ đọc) review toàn bộ diff: không có bug code; root cause, regression test, chỉ hai mô tả thay đổi, ví dụ
`PUBLIC_DEMO_ACCOUNTS` khớp từng byte với `publicDemoAccountsValue()`, SQL khớp migration. Đã sửa 2 lỗi tài liệu: dòng
`PUBLIC_DEMO_ACCOUNTS` là dòng áp cuối (không phải cuối); lỗi `Project warehouse group not configured` nghĩa là không có
nhóm dự án Active (gán kho không giải quyết). Ghi rõ script không kiểm kho thuộc Chi nhánh/Nhóm kho dự án (preflight P2/P3).

## 8. Rủi ro còn lại

- Rủi ro dùng chung tài khoản/dữ liệu/tồn kho: BA chấp nhận ([PROD4 §5](prod4-public-demo.md#5-rủi-ro-còn-lại)).
- Mẫu “điều hướng trong `onSuccess` của `FormDialog` không có `pageGuardsNavigation`” có thể còn ở màn khác. Đã ghi quy tắc
  ở FRONTEND; ngoài phạm vi rà soát toàn hệ thống của checkpoint này.
- Thông báo kết quả nằm trong history state: tải lại **trong 3 s** trước khi dialog tự đóng thì dialog hiện lại một lần (cùng
  hành vi các màn dùng `listResult`).

## 9. Kết quả PROD5.6

Release `e86dd67` (#79) đã deploy (PO xác nhận). §6.1–6.3, §6.4.1–6.4.2 và §6.4.5 PASS (9/9 login, kho và nhóm ứng viên,
ORG-UX-01). §6.4.3 (lặp lại Outbound bằng tài khoản demo trên PROD): **WAIVED — PO Accepted Risk**. §6.4.4 (dữ liệu trải
nghiệm có tồn kho sẵn): **Deferred**. §6.4.6: Final Backup `20261216T081916Z` PASS, nhưng **không** phải bản chuẩn demo
(chưa có dữ liệu trải nghiệm). Chi tiết: [PROD5 Closure](prod5-closure.md).
