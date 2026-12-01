# OA6.6 – Regression, UAT và đóng OA6

**Trạng thái:** BA ACCEPTED OA6.6 bước 1–4 (`d3779f6`, gồm deviation và technical debt). Clean Reset đã thực hiện theo phạm vi người dùng xác nhận (§7). OA6 đóng khi PR được merge. Branch `feat/document-business-refinement`.
Nghiệm thu trước đó: OA6.0–OA6.5a, OA6.5b + UI Polish (`811fc6c`) BA ACCEPTED.

## 1. Chỉnh sửa cuối UI HĐ – PM

- Bỏ nút “Phân công lại”. HĐ `ACTIVE` dùng chính `PersonPickerField` ở trường PM (cùng kiểu Sales) khi có `ASSIGN_PM` trong scope; không có nút xóa (`clearable={false}`, prop Common mới, mặc định không đổi).
- Chọn PM khác → dialog xác nhận “PM cũ → PM mới”, lý do bắt buộc → `PUT /sales-contracts/:id/responsible-pm` (API hiện có). Hủy dialog hoặc lỗi API: PM cũ giữ nguyên, lỗi báo bằng Action Result. Create/DRAFT giữ chọn PM lưu cùng HĐ; `CANCELED` hoặc thiếu quyền: chỉ đọc. Đã xóa `ScPmDialog`.
- Screenshot: `docs/screenshots/oa6.6/01-active-pm-field-1366.png`, `02-active-pm-reassign-confirm-1366.png`.

## 2. Regression

| Hạng mục | Kết quả |
|---|---|
| API Jest (unit + integration, PostgreSQL Test) | 27 suite, 357 test pass (sau sửa §4) |
| Web Vitest | 27 file, 214 test pass |
| API build, Web build, `git diff --check` | Đạt (Vite giữ cảnh báo chunk > 500 kB có sẵn) |
| Migration trên Test | Từ rỗng đủ 39 migration; down/up OA6.5a trong `sales-contract-document`, chuỗi down về baseline trong `authorization`, `data-scope`, `workflow-candidate-groups` |

## 3. UAT nghiệp vụ OA6 (Test DB + Test storage)

- **HĐ (trình duyệt, OA6.5b + OA6.6):** tạo, lưu nháp, sửa, nhiều dòng + chọn từ danh mục, file, PM, chốt trực tiếp, View chỉ đọc, ghi chú, lịch sử, hủy khóa theo `canCancel`, phân công lại PM khi ACTIVE (History: “PM phụ trách: Quản lý dự án (PM) → Administrator”, lý do).
- **HĐ → PR → PO → ĐNNK → PNK:** `seed-demo` chạy qua service thật (PR có workflow duyệt/tiếp nhận theo nhóm ứng viên và vai trò người xử lý, PO, GRR, GR APPROVED, tồn + SN ở HCM).
- **ĐNXK → PXK, Hàng bán/Vật tư, đúng HĐ/dòng PR/lô, tồn còn lại, quyền/Data Scope, nghiệp vụ đã gỡ:** kiểm bằng integration test thật (`outbound`, `inbound`, `inventory`, `procurement`, `pr-scope`, `sales-contract-scope`, `pr-workflow`…). Trình duyệt: trang ĐNXK không còn luồng tồn sẵn có (B/D) hay xác nhận mã giao.
- Giới hạn: không thao tác GIR → GI bằng tay trên trình duyệt ở đợt này (đã kiểm ở OA6.3c và qua API test).

## 4. Lỗi phát hiện và đã sửa

1. Ba spec down/up migration (`authorization`, `data-scope`, `workflow-candidate-groups`) liệt kê từng migration OA6 nhưng thiếu `SalesContractDocument` (OA6.5a) → bổ sung như các checkpoint OA6 trước.
2. History của phân công lại PM khi ACTIVE chỉ có id + version (UI hiện “version: 1 → 2”) → API ghi thêm `responsiblePmName` trước/sau (giữ id/version), UI ẩn `version`. Không đổi nghiệp vụ.
3. `pageType="reassign"` của PersonPickerField đổi định dạng API ứng viên, không dùng được cho PM HĐ → thêm prop `clearable`.

## 5. Clean Reset Dev/Test – phạm vi (đã xác nhận, thực hiện ở §7)

Đã xác minh (chỉ đọc):

| Đối tượng | Hiện trạng |
|---|---|
| Container | `mini-erp-portfolio-postgres-1`, PostgreSQL 16, `127.0.0.1:5442`, volume `mini-erp-portfolio_pgdata` |
| Dev DB `mini_erp` | 33 migration (dừng ở `RetirePrCandidatePools1734220800000`, thiếu 6 migration OA6), chỉ user `admin`, 0 HĐ/PR/GIR, 0 file |
| Test DB `mini_erp_test` | 39 migration, dữ liệu fixture/demo do test dựng lại |
| Storage Dev `.local/dossiers` | Trống |
| Storage Test `.local/dossiers-test` | ~22 KB file fixture/UAT |
| Ngoài phạm vi | DB `mini_erp_e2e`, instance PostgreSQL native cổng 5432, các container `mini-erp-oa44-*`, `mini-erp-dossier41-test`, `mini-erp-phase41-*`, volume Docker |

Phương án (thực hiện chỉ khi người dùng xác nhận):

1. Dừng API/Web đang trỏ tới `mini_erp`/`mini_erp_test`; xác nhận không còn session (`pg_stat_activity`).
2. `DROP DATABASE mini_erp` và `mini_erp_test`; `CREATE DATABASE` lại cùng owner `mini_erp`. Không xóa volume, không động tới `mini_erp_e2e`.
3. Xóa nội dung `.local/dossiers-test` (Dev `.local/dossiers` đã trống, chỉ xác nhận lại).
4. Dev: `pnpm migrate` (39 migration) → `pnpm seed` (admin, role mặc định, ĐVT PCS, kho HCM). Không seed demo trên Dev.
5. Test: migration + `seed --fixture-users`; cấu hình `SC_RESPONSIBLE_SALES`, `SC_RESPONSIBLE_PM`, `PR_APPROVE_SALES`, `PR_RECEIVE` qua API nhóm ứng viên; `seed:demo` khi cần UAT.
6. Kiểm: đủ 39 migration ở cả hai DB, seed chạy lại idempotent, đăng nhập admin, `pnpm test` (Test) đạt; ghi biên bản vào runbook này.

## 6. Technical debt cho OA7

- DataTable (MUI X community) chưa cố định được cột trái (Mã HĐ); cột Trạng thái phải đứng cuối để cố định phải.
- Chưa có API tải file staging của HĐ (file chưa lưu tải từ bản cục bộ).
- Hủy HĐ vẫn đọc bảng Procurement/Outbound trực tiếp (`shortcut:` trong service) thay vì facade đếm tham chiếu.
- Unit test web không phủ Dirty Guard khi đổi tab (MemoryRouter không phải data router); chỉ kiểm qua trình duyệt.
- Spec down/up liệt kê migration thủ công; mỗi migration mới phải cập nhật ba spec.
- Cảnh báo Vite chunk > 500 kB và cảnh báo Emotion `:nth-child` (có sẵn).
- `ReadOnlyField` chỉ muted khi truyền `muted`; chưa thống nhất cho mọi giá trị trống toàn hệ thống.

## 7. Biên bản Clean Reset (2026-12-01)

1. Dừng Vite/API còn chạy (cổng 5180/3100). Xác minh: container `mini-erp-portfolio-postgres-1` (project `D:\Personal projects\mini-erp-portfolio`, volume `mini-erp-portfolio_pgdata`), DB `mini_erp`/`mini_erp_test` owner `mini_erp`, không có session; storage `.local/dossiers` (0 file), `.local/dossiers-test` (32 file).
2. `DROP/CREATE DATABASE` `mini_erp`, `mini_erp_test` (owner `mini_erp`); `mini_erp_e2e` giữ OID 35507; volume, container, instance native và môi trường khác không đổi. Xóa nội dung `.local/dossiers-test`.
3. Migration: Dev 39/39, Test 39/39. Dev `pnpm seed` chạy hai lần (idempotent).
4. Full API regression: 27 suite, **357/357 pass** (suite tự dựng lại schema Test).
5. Test dựng lại sạch sau regression: DROP/CREATE `mini_erp_test`, 39 migration, `seed --fixture-users`, cờ đổi mật khẩu tắt bằng fixture SQL (chỉ Test, như `bootTestApp`), nhóm ứng viên cấu hình qua API: `SC_RESPONSIBLE_SALES` (role SALES, ADMIN), `SC_RESPONSIBLE_PM` (PM, ADMIN), `PR_APPROVE_SALES` (sales-head), `PR_APPROVE_PM` (pm-head), `PR_RECEIVE` (purchaser). Storage Test trống.
6. Smoke: Test – đăng nhập sales/pm/purchaser/warehouse/sales-head, danh sách HĐ/PR/ĐNXK, danh mục, ứng viên Sales/PM đều 200, không tạo dữ liệu. Dev – admin đăng nhập, bị yêu cầu đổi mật khẩu lần đầu (BA-N-15), API khởi động không lỗi.
7. Trạng thái cuối: Dev 39 migration, 1 user (`admin`), 0 HĐ/PR/sản phẩm/khách hàng/file; Test 39 migration, 8 user fixture, 7 thành viên nhóm ứng viên, 0 dữ liệu nghiệp vụ; cả hai storage trống. Web không đổi source nên không chạy lại Vitest/build.
