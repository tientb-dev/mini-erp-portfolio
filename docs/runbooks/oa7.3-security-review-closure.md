# OA7.3 – Security Review & Closure

**Trạng thái:** BA ACCEPTED tại `4a949f2`. OA7 CLOSED khi PR #25 merge vào `main`. Branch `feat/technical-debt-hardening`, baseline `b615e3c` (OA7.2 BA ACCEPTED).
**Ý nghĩa:** OA7 là phase cuối của **Organization & Authorization (OA0–OA7)**, không phải kết thúc toàn bộ mini ERP (xem §7).

## 1. Security review

Review tập trung vào rủi ro thực tế, dùng lại test và review đã có, không audit lại từ đầu.

### 1.1 Findings

| ID | Mức | Nội dung | Xử lý |
|---|---|---|---|
| S1 | Trung bình (hạ tầng test) | Bootstrap OA7.1 chỉ kiểm **tên** DB (`mini_erp_test`) trước khi `DROP DATABASE … WITH (FORCE)`. Nếu `TEST_DATABASE_URL` trỏ tới server dùng chung có DB trùng tên, DB đó sẽ bị xóa. | **Đã sửa:** thêm guard host cục bộ (`localhost`/`127.0.0.1`/`::1`) trong [test-db.ts](../../apps/api/src/test-db.ts). Dev (`mini_erp`) không bao giờ bị nhắm: chỉ drop/create đúng hai tên `mini_erp_test` và `mini_erp_test_template`, kết nối qua DB bảo trì `postgres`. |
| S2 | Thông tin | CI cần quyền CREATEDB cho bootstrap mới. | **Đạt:** service `postgres:16` tạo `POSTGRES_USER` là superuser và có sẵn DB `postgres`. Đã cập nhật comment lỗi thời trong `ci.yml`. CI chạy trên PR (§3). |
| S3 | Thấp (P3) | `/docs` (Swagger) mở không cần đăng nhập ở mọi môi trường. Chỉ lộ schema API, không lộ dữ liệu. | Backlog: chỉ bật ngoài production khi triển khai thật. |
| S4 | Thấp (P3) | Không có security headers chung (helmet). CORS một origin theo env. | Backlog cùng đợt triển khai. |
| S5 | Thấp (P3, TD-A6) | `AttemptLimiter` lưu bộ nhớ tiến trình. Khóa tài khoản 5 lần/15 phút vẫn lưu DB. | Backlog khi chạy nhiều instance. |

Không phát hiện lỗi bảo mật, phân quyền hay toàn vẹn dữ liệu nào trong runtime ứng dụng cần sửa.

### 1.2 Phạm vi đã rà và căn cứ

| Hạng mục | Căn cứ |
|---|---|
| Authentication, session, account status, password lifecycle | Suite `account-security`: khóa/mở khóa, thu hồi session khi đổi/reset mật khẩu hoặc vô hiệu hóa, `must_change_password` chỉ cho `/auth/me`, `/auth/change-password`, `/auth/logout`, không lộ hash/token; BA-N-15 (seed tạo tài khoản bắt buộc đổi mật khẩu). UAT: không token → 401. |
| Authorization & Permission | `AuthGuard` là `APP_GUARD` toàn cục; chỉ `/auth/login` là `@Public`. Rà controller: mọi route có `@RequirePermissions` trừ 3 route kiểm tại service, đã xác minh: `GET sales-contracts[/:id]/assignment-candidates` (`assertCanAct`/`hasPermission` VIEW + action), `GET pr-notifications` (chỉ thông báo của chính user). Quyền admin-only bảo vệ bằng trigger DB (OA1.1). |
| Data Scope, truy cập trực tiếp qua ID | Suite `data-scope`, `data-scope-engine`, `pr-scope`, `sales-contract-scope`. UAT: `warehouse` gọi trực tiếp `/sales-contracts/1`, file HĐ, `/admin/roles`, `/admin/workflow-groups` → 403; UI hiện "không có quyền truy cập". |
| Upload/download file, staging, storage isolation | Staging gắn `actor` + context (session/khóa UUID v4), claim sai session hoặc uploader khác → 404 (`sales-contract-file`, `pr-dossier`, `dossier`). Download: kiểm quyền + scope, `Cache-Control: private, no-store`, `nosniff`, `attachment`. Storage Test/Dev tách theo DB (`dossier-storage-root`). |
| Transaction, concurrency, toàn vẹn | Các ca khóa/đồng thời đã có (đổi PM với mutation PR, recall GR với GI, idempotency lưu HĐ, version conflict), CHECK DB (tồn, tiến độ PO, `approved_at`), `RECONCILE_SQL`. OA7.1 không đổi SQL/lock. |
| Guard bootstrap test | S1, S2. Integration test và thao tác reset chỉ trên `mini_erp_test` (local). |

## 2. Focused browser UAT (Chromium 1366×768, Test DB, `seed:demo`)

| Hạng mục | Kết quả | Bằng chứng |
|---|---|---|
| Cấu hình quy trình | Wording/label đúng nguyên văn; tên quyền bắt buộc hiển thị đúng ("Tiếp nhận đề nghị mua hàng"); People Picker (tiêu đề, cột, "Đã chọn 0"); confirm "Thêm 1 · Gỡ 0" + cảnh báo; lưu thành công, thẻ cập nhật 2 người dùng | `docs/screenshots/oa7.3/01`–`04` |
| ReadOnlyField | HĐ View: Ngày giao dự kiến và Diễn giải trống → "—" muted; "Chưa có đơn vị" muted (placeholder caller). Đơn vị tổ chức: Số đơn vị con/nhân sự = **0** hiển thị màu thường; Mô tả trống → "—" muted | `06`, `07` |
| GridText | Danh sách HĐ và lưới Hàng hóa (nhánh `trailing`) giữ layout; console **0 warning, 0 error** suốt phiên admin | `05`, `08` |
| Smoke | Đăng nhập admin, `warehouse`; menu theo quyền (warehouse không thấy Bán hàng/Hệ thống); truy cập trực tiếp HĐ bị chặn ở UI và API | `09` |

Ghi nhận: placeholder do caller tự đặt mà không truyền `muted` (ví dụ "Chưa chỉ định", "— Đơn vị gốc —") giữ màu cũ, đúng phạm vi TD-C2 (không polish từng màn).

## 3. Final regression

| Kiểm tra | Kết quả |
|---|---|
| Full API (`pnpm test`, không cờ) | 27 suite, **357/357** |
| Full Web (`pnpm test`) | 27 file, **216/216** |
| Cảnh báo pg concurrent query | **0** |
| Cảnh báo Emotion `:nth-child` | **0** (log test và console trình duyệt) |
| Typecheck + build API/Web (`pnpm build`) | Đạt; còn cảnh báo chunk Vite > 500 kB (P3) |
| `git diff --check` | Đạt |
| Migration | 39, không thêm |
| Clean Reset Dev/Test | Không thực hiện (BA). Test có dữ liệu UAT (`seed:demo`, đơn vị `UAT-OA73`, thành viên PM_HEAD ở nhóm Tiếp nhận PR); lần `pnpm test` kế tiếp dựng lại Test sạch |
| CI | Xem báo cáo PR |

**Deviation:** full Web lần đầu có một test (`magnifier … quantity stays`) timeout 5 s. Kiểm lại thì không phải regression: trên baseline test này mất khoảng 3 s, và các luồng editor dùng MUI DataGrid trong jsdom mất 2–5 s khi chạy song song. Xử lý bằng `testTimeout: 15000` trong `vite.config.ts` (theo cách TD-A1, không dùng cờ CLI), không sửa test.

## 4. Đối chiếu technical debt

| TD | Trạng thái | Checkpoint |
|---|---|---|
| A1/B2 bootstrap test | Đã xử lý (template database) + guard host (S1) | OA7.1, OA7.3 |
| A2 cảnh báo pg | Đã xử lý (nguồn duy nhất) | OA7.1 |
| A3 ranh giới module | Giữ shortcut có lý do, ghi ngoại lệ ARCHITECTURE | OA7.1 |
| A4 hardcode workflow backend | Đóng (không còn) | OA7.0 |
| A5 fixture Test | Đã xử lý (`seed:test-fixture`) | OA7.1 |
| B1 down/up | Đã xử lý (`revertTo`, `migrationNames`) | OA7.1 |
| B3 Dirty Guard | Đã xử lý (2 test data router) | OA7.2 |
| C1 i18n | Đã xử lý | OA7.2 |
| C2 ReadOnlyField | Đã xử lý | OA7.2 |
| C3 Emotion | Đã xử lý · chunk Vite → backlog | OA7.2 |
| D4 thu hồi GR | Đã có coverage, bổ sung assertion | OA7.1 |
| D6 security review + closure | Runbook này | OA7.3 |
| A6, A7, C4, C5, C6, D1, D3, D5 | Backlog (§6) | — |

## 5. Đối chiếu quyết định

### 5.1 Quyết định OA7.0 (D01–D08)

Đánh số theo [OA7.0](oa7.0-technical-debt-review.md): D01 là roadmap (§6), D02–D08 là bảy mục ở §4 theo thứ tự.

| D | Quyết định BA | Thực hiện |
|---|---|---|
| D01 | Roadmap OA7.1 → OA7.2 → OA7.3, dừng review sau mỗi checkpoint | Đúng thứ tự; BA Accepted `04b5b73`, `b615e3c`, `4a949f2` |
| D02 | Nhận toàn bộ P1/P2, P3 chuyển backlog | Mọi P1/P2 xử lý (§4); P3 ở §6 |
| D03 | TD-A1 dựng schema một lần, reset giữa các suite | Template database + clone mỗi suite (OA7.1), guard host cục bộ (OA7.3 S1) |
| D04 | TD-C2 `ReadOnlyField` mặc định "—" muted | OA7.2; UAT §2 |
| D05 | TD-C1 i18n cả WorkflowConfigurationPage và chuỗi rải rác | OA7.2 |
| D06 | TD-A3 giữ Inbound → Outbound, ghi ARCHITECTURE; Hủy HĐ sửa nếu phù hợp | Cả hai giữ shortcut có lý do (facade ngược tạo vòng phụ thuộc, dấu tham chiếu cần migration), BA chấp nhận deviation |
| D07 | Không Clean Reset cuối OA7 | Không thực hiện |
| D08 | TD-C4, TD-C5, TD-C6, chunk Vite vào backlog | §6 |

### 5.2 Quyết định OA6.0 (D01–D08, OA6.0 §9)

| D | Quyết định | Trạng thái sau OA7 |
|---|---|---|
| D01 | Xuất kho luồng chính, bỏ mã giao | Giữ nguyên (OA6.3a/b/c); OA7 không đổi nghiệp vụ |
| D02 | Một file HĐ, bắt buộc khi chốt | Giữ; quyền tải file xác minh lại ở §1.2 và UAT |
| D03 | Hủy HĐ có lý do, version, activity | Giữ; điều kiện hủy đọc bảng PR/GIR là ngoại lệ ghi tại ARCHITECTURE (TD-A3) |
| D04 | `assignee_role_label` | Giữ (OA6.4) |
| D05 | History before/after đầy đủ | Giữ |
| D06 | Xóa backfill Responsible Sales | Giữ; không còn script backfill/fallback |
| D07 | Clean Reset một lần cuối OA6 | Đã thực hiện tại OA6.6; OA7 không Clean Reset (BA) |
| D08 | Notes append-only theo VIEW + scope | Giữ |

## 6. Backlog

- **Bảo mật/vận hành:** S3 Swagger, S4 security headers, S5/TD-A6 rate-limit dùng store chung, rate-limit theo IP (P2 OA cũ), argon2 (TD-D5, khi chính sách yêu cầu).
- **Kiến trúc:** TD-A7 Orval client; TD-A3 dấu tham chiếu khi có phase đổi schema HĐ.
- **UI:** TD-C4 sticky Mã HĐ (cần DataGrid Pro), TD-C5 API tải file staging HĐ, TD-C6/F16 lưới Người dùng, chunk Vite, placeholder caller chưa muted.
- **Tính năng:** báo cáo "ai có quyền X", lịch sử cấu hình hồ sơ (TD-D1, TD-D3); scope/đơn vị và Reassign cho PO/kho (phase nghiệp vụ).

## 7. Kế hoạch tiếp theo (chưa triển khai)

1. Admin Operational UAT bằng giao diện thực tế.
2. Authorization Workflow, Admin Operation Guide và Demo/Video.
3. Review nghiệp vụ PR → PO → Nhập kho → Xuất kho → Tồn kho.
4. Final UAT và Portfolio Closure.

## 8. Thay đổi trong OA7.3

- `apps/api/src/test-db.ts`: guard host cục bộ (S1); bỏ import trùng.
- `.github/workflows/ci.yml`: comment mô tả bootstrap mới và yêu cầu CREATEDB.
- `apps/web/vite.config.ts`: `testTimeout: 15000`.
- Tài liệu: ORGANIZATION-AUTHORIZATION (§11, §11.0), OPEN-QUESTIONS (dòng OA), runbook này, screenshot `docs/screenshots/oa7.3/`.
