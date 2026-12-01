# OA7.1 – Backend & Test Hardening

**Trạng thái:** Chờ BA review. Branch `feat/technical-debt-hardening`, baseline `1027d61` (OA7.0 BA ACCEPTED).
**Phạm vi:** TD-A1/B2, TD-B1, TD-A2, TD-A5, TD-A3, TD-D4 theo [OA7.0 §6](oa7.0-technical-debt-review.md#6-quyết-định-ba-chốt-scope). Không thêm migration, không đổi API contract, permission hay nghiệp vụ. Không đổi Web.

## 1. Kết quả theo TD

| TD | Kết quả | Vị trí |
|---|---|---|
| A1/B2 Bootstrap | **Template database.** Jest `globalSetup` dựng `mini_erp_test` **một lần** (39 migration → `seed --fixture-users` → Test fixture → dữ liệu fixture Jest), rồi `CREATE DATABASE mini_erp_test_template TEMPLATE mini_erp_test`. Mỗi suite `bootTestApp` thực hiện `DROP DATABASE mini_erp_test WITH (FORCE)` → `CREATE DATABASE … TEMPLATE mini_erp_test_template`. Suite luôn nhận bản sao sạch, gồm cả schema, nên không phụ thuộc thứ tự, không rò dữ liệu, và suite down/up trên `public` (`workflow-candidate-groups`) cô lập tự nhiên. `globalTeardown` clone lại lần cuối để Test trở về trạng thái sạch. Guard: URL phải là `mini_erp_test`; chỉ `mini_erp_test` và template bị drop/create (thao tác qua DB bảo trì `postgres`). Jest config: `testTimeout: 30000`, `maxWorkers: 1` (các suite dùng chung một DB Test); `pnpm test` không cần cờ CLI. | [test-db.ts](../../apps/api/src/test-db.ts), [test-utils.ts](../../apps/api/src/test-utils.ts), [test-global-setup.ts](../../apps/api/src/test-global-setup.ts), [test-global-teardown.ts](../../apps/api/src/test-global-teardown.ts), `apps/api/package.json` |
| B1 Down/up | `revertTo(ds, name)`: undo đến khi `name` là migration cuối đã chạy. `migrationNames(name)`: danh sách migration trước/sau `name` theo thứ tự đăng ký. `authorization` dùng `revertTo` thay chuỗi 16 lần undo. `workflow-candidate-groups` dùng `revertTo` theo mốc, giữ nguyên mọi assertion trung gian; danh sách chạy lại lấy từ `migrationNames(...).after`. `data-scope` dừng ở `DataScope` bằng `migrationNames` thay danh sách loại trừ viết tay. Migration mới không cần sửa ba spec. | [test-utils.ts](../../apps/api/src/test-utils.ts), ba spec |
| A2 pg warning | Trace (`--trace-deprecation`) cho thấy **một nguồn duy nhất**: `ProcurementService.scopedOn` chạy `Promise.all(inScope…)` trên `EntityManager` của transaction (một client). Đổi thành vòng tuần tự, SQL và kết quả giữ nguyên. Các `Promise.all` khác không phát cảnh báo nên không sửa. | [procurement.service.ts:714](../../apps/api/src/modules/procurement/procurement.service.ts#L714) |
| A5 Fixture Test | `applyTestFixture` (idempotent, guard `mini_erp_test`): tắt `must_change_password`, điền 5 nhóm ứng viên như OA6.6 §7 bước 5. CLI `pnpm seed:test-fixture` luôn nhắm `TEST_DATABASE_URL`. Seed Dev và `seed` không đổi; BA-N-15 vẫn được kiểm (`account-security`: seed tạo tài khoản bắt buộc đổi mật khẩu). README cập nhật quy trình. | [test-fixture.ts](../../apps/api/src/database/test-fixture.ts) |
| A3 Ranh giới module | **Giữ shortcut.** Procurement và Outbound đều import `SalesContractFacade` nên facade ngược tạo vòng phụ thuộc. Kiến trúc đích (dấu tham chiếu do module dùng ghi, ARCHITECTURE) cần migration, ngoài phạm vi OA7. Ghi ngoại lệ có chủ đích cho cả Hủy HĐ và Inbound → Outbound vào ARCHITECTURE; cập nhật comment `shortcut:`. | [ARCHITECTURE](../architecture/ARCHITECTURE.md), [sales-contracts.service.ts](../../apps/api/src/modules/sales-contracts/sales-contracts.service.ts) |
| D4 Thu hồi GR | Coverage end-to-end **đã có** (`outbound.int.spec` "recall undoes the receipt…": API thu hồi, `approved_at` NULL, tồn/lô/serial/giao dịch, trạng thái PO, lịch sử, duyệt lại). Ghi chú IM25 "chỉ kiểm mức facade" đã lỗi thời. Bổ sung assertion `receivedQuantity` từng dòng PO về 0 vào test hiện có thay vì viết test trùng; cập nhật IM25. | [outbound.int.spec.ts](../../apps/api/src/outbound.int.spec.ts), [OPEN-QUESTIONS](../architecture/OPEN-QUESTIONS.md) |

## 2. Đo lường

| Chỉ số | Trước (`1027d61`) | Sau |
|---|---|---|
| Full API (`jest`, wall) | 173 s (`--runInBand --testTimeout=30000`) | **155 s** (`pnpm test`) |
| Bootstrap mỗi suite | ~1,6 s (drop schema + 39 migration + seed + fixture) × 27 | ~0,1 s clone; dựng template ~1,6 s một lần |
| Kết quả | 357/357, 27 suite | **357/357**, 27 suite |
| Cảnh báo pg concurrent query | 6 | **0** |

Phần lớn thời gian còn lại nằm ở chính các test (hash mật khẩu, khởi tạo Nest mỗi suite, test concurrency có chờ khóa), không còn ở bootstrap.

## 3. Kiểm chứng

- Targeted: `app`, `procurement` (31), `procurement`/`role-admin`/`sales-contract*`/`pr-*` có trace (131, 0 cảnh báo), test thu hồi GR.
- Full API một lần: 27 suite, 357/357 pass. API build (`nest build`), `tsc --noEmit`, `git diff --check` đạt. Web không đổi nên không chạy.
- `pnpm seed:test-fixture` chạy hai lần trên Test: idempotent.
- Chỉ thao tác trên Test (`mini_erp_test`, thêm `mini_erp_test_template`). Dev không đổi.

## 4. Deviation

1. TD-A3 giữ shortcut (đúng điều kiện BA: giải pháp đúng cần migration/refactor).
2. TD-D4 không thêm test mới vì đã có test end-to-end; chỉ thêm một assertion.
3. Thêm database `mini_erp_test_template` (chỉ Test) và `globalTeardown`: sau mỗi lần `pnpm test`, `mini_erp_test` sạch (không còn dữ liệu của suite cuối như trước).
4. `maxWorkers: 1` thay cho cờ `--runInBand` trong script.
