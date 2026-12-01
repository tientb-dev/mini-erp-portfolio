# OA6.2 – File hợp đồng

**Trạng thái: BA ACCEPTED OA6.2.** Seed-demo kiểm tại OA6.6. Thiết kế: [OA6.0 §5.3](oa6.0-current-state-review.md) (D02, BA điều chỉnh: bắt buộc khi chốt). Branch `feat/document-business-refinement`.

## 1. Phương án tái sử dụng Common Storage

- Bảng file Common `document_dossier_files` đứng riêng khỏi cấu hình hồ sơ (không FK tới dossier/snapshot). HĐ trỏ trực tiếp: `sales_contracts.contract_file_id`.
- Tái dùng nguyên `DossierStorage`: `stage` (validation định dạng/dung lượng, ghi đĩa + fsync, hạn staging 24h), `claim` (chỉ người upload, đúng context, chưa hết hạn, khóa `FOR UPDATE`, kiểm tệp tồn tại), `open` (stream), `cleanup` (chỉ xóa tệp **chưa commit** đã hết hạn và tệp mồ côi trên đĩa).
- Thay đổi Common duy nhất: file staging được phép có context mà không có loại hồ sơ (`staging_type_id` NULL). `claim` so khớp `IS NOT DISTINCT FROM`, nên hành vi PR (luôn có loại) không đổi. Context HĐ `SC:<session>` không trùng `PR:…`.
- Không đưa HĐ vào cấu hình hồ sơ Admin, không snapshot, không bảng file riêng.

## 2. Nội dung

| Hạng mục | Hành vi |
|---|---|
| Lưu nháp | `POST /sales-contracts` và `PATCH /sales-contracts/:id` nhận `fileId` + `fileSession` (tùy chọn). PATCH: bỏ trống = giữ, `null` = xóa, id khác = claim file mới. Claim chạy trong transaction lưu HĐ, sau `lockDraft` (version, scope VIEW+CREATE, H-01). |
| Chốt | Backend kiểm `contract_file_id` sau các điều kiện hiện có (dòng, Sales phụ trách, eligibility) → `CONTRACT_FILE_REQUIRED` 422. |
| ACTIVE/CANCELED | PATCH bị `INVALID_STATUS` như trước; file giữ nguyên, chỉ tải. |
| Rollback | Claim/ghi lỗi → toàn bộ transaction rollback: HĐ giữ file hiện hành, file staging vẫn chưa commit (cleanup dọn khi hết hạn). |
| History | `CONTRACT_FILE` với `fileAction` `UPLOAD`/`REPLACE`/`REMOVE`, `before/after.contractFile` (id, tên, loại, dung lượng); `CREATE` snapshot có `contractFile`. |
| Bảo toàn | File bị thay/xóa vẫn `committed` nên cleanup không xóa; tải được nếu được History của chính HĐ tham chiếu. |
| Download | `GET /sales-contracts/:id/files/:fileId`: `assertCanRead` (ngoài scope 404, thiếu VIEW 403) + file là file hiện hành hoặc nằm trong History của HĐ đó, khóa `FOR SHARE`; header `private, no-store`, `nosniff`, `attachment`. |
| Staging | `POST /sales-contracts/file-staging/:session` (UUID v4), quyền VIEW + CREATE; scope/DRAFT/H-01 kiểm khi lưu HĐ. |
| Không làm | Không copy file sang PR/PO, không xác minh chữ ký, không duyệt pháp lý, không versioning hợp đồng; không tải file staging trước khi lưu (chưa có yêu cầu). |

**Frontend (tối thiểu, OA6.5 hoàn thiện):** `contract-file.ts` (type, staging, download, định dạng dung lượng). Dialog Sửa thông tin/Tạo HĐ có trường "File hợp đồng" (chọn, hiển thị tên/dung lượng, thay, xóa; thay đổi tham gia dirty state; gợi ý "Không bắt buộc khi lưu nháp; bắt buộc khi chốt hợp đồng."). Thông tin chung hiển thị file và nút Tải xuống. Bấm Chốt khi chưa có file → lỗi tại trường file "Vui lòng đính kèm file hợp đồng trước khi chốt.", không gọi API. Sửa nhanh từ danh sách (không có dữ liệu file) không hiển thị trường file.

## 3. Schema / API

- Migration `1734307200000-SalesContractFile`: nới `dossier_staging_pair` thành `staging_type_id IS NULL OR staging_context IS NOT NULL`; thêm `sales_contracts.contract_file_id` FK + unique index một-file-một-HĐ. `down()` dừng nếu còn file HĐ.
- API mới: staging, download. API đổi: create/PATCH nhận `fileId`/`fileSession`; detail trả `contractFile`; activate có lỗi mới `CONTRACT_FILE_REQUIRED`; lỗi `CONTRACT_FILE_SESSION_REQUIRED` (400) khi gửi `fileId` thiếu session.
- Fixture Test: `attachContractFile(ds, id)` (`test-utils.ts`) chèn một file đã commit cho HĐ trước khi chốt trong các spec cũ; `seed-demo` stage và claim một PDF mẫu qua service.

## 4. Kiểm thử

| Nhóm | Kết quả |
|---|---|
| `sales-contract-file.int.spec.ts` (4 test, storage Test tạm qua `TEST_DOSSIER_STORAGE_DIR`) | Pass: nháp có/không file; chốt không file 422 (HĐ không đổi); chốt có file; thêm/thay/xóa + History before/after; session sai / file người khác / file đã claim → 404 và file hiện hành giữ nguyên; stale version 409; H-01 403; ACTIVE/CANCELED khóa file; download reader 200, ngoài scope 404, thiếu VIEW 403, id lạ/HĐ khác 404; staging thiếu CREATE 403, sai định dạng 400, quá dung lượng 413, session không phải UUID 400; cleanup xóa file staging hết hạn, giữ file hiện hành và file đã thay (DB + đĩa) |
| Spec cũ cập nhật fixture chốt (editing, inbound, outbound, pr-dossier, pr-scope, procurement, sales-contract-eligibility/-lines/-scope) | Pass |
| Migration down/up (`workflow-candidate-groups` lùi thêm `SalesContractFile`; `data-scope` bỏ migration mới khỏi bộ OA3) | Pass |
| Targeted API tổng | 4 + 214 test pass (13 suite liên quan) |
| Web `sales-contracts.test.tsx` (+2: chốt thiếu file, dialog stage + lưu với session) | 23/23 |
| API build, Web build, `git diff --check` | Pass |

Không chạy full regression; không reset Dev/Test; chỉ chạy trên Test DB và storage Test.

## 5. Deviation / ghi chú

- Chốt khi chưa có file bị chặn ở UI bằng lỗi tại trường file (nút Chốt vẫn bấm được để hiện lỗi); các điều kiện cũ (dòng, Sales phụ trách) giữ cách disable cũ.
- Quyền staging chỉ kiểm permission, không kiểm scope từng HĐ (file staging chỉ người upload claim được; kiểm đầy đủ khi lưu). PR existing-doc staging có kiểm scope trước — HĐ đơn giản hơn vì một endpoint cho cả tạo mới và sửa.
- Trong spec concurrency của eligibility, fixture file được gắn trước khi giữ khóa để không chặn chính test.
