# OA6.1 – Storage, Legacy Cleanup, HĐ Notes/History/Cancel

**Trạng thái:** Chờ BA ACCEPTED OA6.1. Thiết kế: [OA6.0](oa6.0-current-state-review.md) (D02–D08). Branch `feat/document-business-refinement`.

## 1. Nội dung

| Hạng mục | Thay đổi |
|---|---|
| Storage Dev/Test | `dossierStorageRoot()` ([dossier-storage-root.ts](../../apps/api/src/modules/document-dossier/dossier-storage-root.ts)): khi `DATABASE_URL = TEST_DATABASE_URL` (integration test, Test UAT) dùng `TEST_DOSSIER_STORAGE_DIR` (mặc định `.local/dossiers-test`), bỏ qua `DOSSIER_STORAGE_DIR`. Thư mục Test trùng Dev (mặc định hoặc cấu hình) → API không khởi động. Dev giữ `DOSSIER_STORAGE_DIR` / `.local/dossiers`. |
| Lý do tách theo DB | `DossierStorage.cleanup()` xóa tệp trong thư mục mà DB của nó không biết. Trước OA6.1, API chạy trên Test DB với storage mặc định có thể xóa tệp Dev. |
| Legacy (D06) | Xóa `responsible-sales-backfill.sql`, `responsible-sales-check.sql`, `docs/runbooks/responsible-sales-backfill.md`; sửa tham chiếu IM24 ở OPEN-QUESTIONS. Giữ `inventory-reconcile.sql` (đối soát), `reset-pr-test.sql` (có guard chỉ Test, README dùng). Migration lịch sử giữ nguyên, gồm thông điệp nhắc runbook cũ trong `1731801600000`, `1731974400000` (chỉ chạy trên dữ liệu legacy, không chạy trên DB sạch). |
| Notes (D08) | `POST/GET /sales-contracts/:id/notes`: VIEW + scope, mọi trạng thái, append-only, cursor `before`, 25/trang. POST khóa HĐ `FOR SHARE` + `assertCanRead` trong transaction. |
| History (D05) | `GET /sales-contracts/:id/history`. Activity Common (`approval_histories`) cùng transaction: `CREATE` (snapshot header + dòng), `UPDATE_HEADER` (chỉ trường đổi, before/after), `ADD_LINE`/`DELETE_LINE` (snapshot dòng), `UPDATE_LINE` (before/after), `ACTIVATE`, `CANCEL` (lý do), `ASSIGN_PM` (giữ). Sửa không đổi giá trị không ghi. Không backfill. |
| Hủy (D03) | Body `{ version, reason }` bắt buộc; thứ tự kiểm: scope (404/403) → `INVALID_STATUS` → H-01 (DRAFT) → `STALE_VERSION` 409 → `REASON_REQUIRED` 422 → `SALES_CONTRACT_IN_USE`. Thành công tăng `version`, ghi `updated_by/at`, activity `CANCEL`. Chốt HĐ cũng ghi `updated_by/at`. |
| Web (tối thiểu) | `ScStatusDialog` hủy có ô "Lý do hủy" bắt buộc, gửi `version`. Không redesign UI (OA6.5). |

## 2. API / schema / config

- **API mới:** `POST /sales-contracts/:id/notes` (204), `GET /sales-contracts/:id/notes`, `GET /sales-contracts/:id/history` (`{ items, nextCursor }`).
- **API đổi:** `POST /sales-contracts/:id/cancel` cần body `{ version, reason }` (thiếu → 400). Không giữ API cũ.
- **Schema:** không đổi. **Config:** `TEST_DOSSIER_STORAGE_DIR` (mới, `.env.example`), `.gitignore` thêm `.local/dossiers-test/`.
- **Tài liệu:** README (storage), 03 §9.1, runbook Clean Reset (`oa3-migration-deployment.md`), OPEN-QUESTIONS IM24.

## 3. Kiểm thử

| Nhóm | Test | Kết quả |
|---|---|---|
| Storage | `dossier-storage-root.spec.ts` (Dev mặc định/cấu hình; Test bỏ qua `DOSSIER_STORAGE_DIR`; Test trùng Dev → lỗi); `pr-dossier.int.spec` chuyển sang `TEST_DOSSIER_STORAGE_DIR` | Pass |
| Notes | VIEW-only thêm được ở DRAFT/ACTIVE/CANCELED; trống 422, thiếu body 400; ngoài scope 404, thiếu VIEW 403, id lạ 404; không có PATCH/DELETE; phân trang 25 + cursor | Pass |
| History | 7 hành động đúng thứ tự, before/after, snapshot dòng; sửa không đổi không ghi; reader VIEW scope đọc được | Pass |
| Hủy | Thiếu lý do 400/422, stale 409, H-01 403, hủy lại `INVALID_STATUS`, không có activity khi thất bại; ma trận scope OA3 và `SALES_CONTRACT_IN_USE` (spec cũ cập nhật body) | Pass |
| Atomic/concurrency | Trigger ép lỗi khi ghi `CANCEL` → 500, HĐ giữ ACTIVE/version, không activity; hai hủy đồng thời cùng version (khóa `FOR UPDATE` giữ) → 204 + 409, một `CANCEL` | Pass |
| Targeted API | sales-contract-scope, sales-contract-eligibility, sales-contract-lines, procurement, pr-dossier, dossier, editing, outbound, inbound, pr-scope, data-scope, workflow-candidate-groups, dossier-storage-root | 12 + 62 + 49 + 111 test pass |
| Web | `sales-contracts.test.tsx` (+1: hủy bắt buộc lý do, gửi version) | 21/21 |
| Build | `pnpm --filter api build`, `tsc -b` web, `git diff --check` | Pass |

Full regression không chạy (theo phạm vi OA6.1). `procurement.int.spec` (replay migration `CommonDocumentRecords.down`) ẩn thêm dòng History `SALES_CONTRACT` trong transaction rollback, cùng cách đã làm với `USER`.

## 4. Xác minh storage

- Unit test chứng minh với Test DB không thể trả về thư mục Dev, kể cả khi `DOSSIER_STORAGE_DIR` trỏ Dev.
- Sau khi chạy các suite: `.local/dossiers` (Dev) vẫn 0 tệp như trước; không tạo tệp ngoài thư mục tạm của `pr-dossier`. Không reset DB, không xóa storage.

## 5. Deviation / ghi chú

- Lỗi validation lý do rỗng sau trim trả 422 `REASON_REQUIRED` (theo `BusinessError`), body thiếu trường trả 400 (DTO).
- History lưu id kèm tên hiển thị tại thời điểm ghi (`customerName`, `responsibleSalesName`, `unitOfMeasureCode`) để đọc được khi danh mục đổi.
- `UPDATE_HEADER` hiện chỉ có khách hàng và Sales phụ trách vì PATCH HĐ chỉ nhận các trường này; trường header mới (OA6.2 file) sẽ dùng cùng cơ chế diff.
