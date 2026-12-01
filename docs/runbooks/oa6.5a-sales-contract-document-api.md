# OA6.5a – Schema, API và nghiệp vụ HĐ (Phase 5.2.3)

**Trạng thái:** BA ACCEPTED (2026-12-01), gồm 5 deviation §5 báo cáo. Branch `feat/document-business-refinement`. Quyết định: [OA6.5 review §8](oa6.5-ui-review.md#8-quyết-định-ba-2026-11-30). Nghiệp vụ: [03 §9.1–9.2](../03-BUSINESS-RULES.md#9-hđ-bán).

## 1. Schema

Migration `1734739200000-SalesContractDocument` (mới, không sửa migration cũ, không backfill):

- `sales_contracts`: `name varchar(300) NOT NULL` (CHECK không rỗng), `contract_date date NOT NULL`, `external_number varchar(100)` (CHECK không rỗng nếu có), `expected_delivery_date date`, `description text`, `create_request_key uuid`, `create_request_fingerprint text`.
- Unique index `uq_sales_contract_external_number` trên `lower(external_number)` (mọi trạng thái); `uq_sales_contract_create_request (created_by, create_request_key)`.
- `sales_contract_lines`: bỏ `product_id`, `temporary_product_id`, `chk_sc_line_catalog_source` (S05); thêm `note text`.
- `up`/`down` dừng nếu còn HĐ (cần Clean Reset OA6.6, D07). Dev chưa chạy.

## 2. API

| Endpoint | Thay đổi |
|---|---|
| `POST /sales-contracts` | Toàn chứng từ: `intent` (`DRAFT`/`ACTIVATE`), `requestKey`, `name`, `customerId`, `responsibleSalesUserId`, `contractDate`, `externalNumber?`, `expectedDeliveryDate?`, `description?`, `responsiblePmUserId?`, `fileId?`+`fileSession?`, `lines[]` (`itemCode`, `itemName`, `itemDescription?`, `note?`, `unitOfMeasureId`, `quantity`), `ownerOrgUnitId?`. |
| `PUT /sales-contracts/:id` | Lưu toàn chứng từ DRAFT + `version`; dòng có `id` giữ ID, thiếu thì xóa, mới thì thêm; `responsiblePmUserId` bỏ trống = giữ; `pmReason` khi thay PM đã lưu; `intent: ACTIVATE` chốt trong cùng transaction (version tăng 1). |
| Đã gỡ | `PATCH /sales-contracts/:id`, `POST /sales-contracts/:id/activate`, `POST /sales-contracts/:id/lines`, `PATCH/DELETE /sales-contract-lines/:id`. |
| `GET /sales-contracts/:id` | Thêm trường mới, `note` dòng, `canCancel`, `cancelBlockedReason`, `canCreatePr`; bỏ `productId`/`temporaryProductId` dòng. |
| `GET /sales-contracts` | Projection trường mới; `q` theo mã HĐ, số HĐ, tên HĐ, khách hàng; `contractDateFrom/To`; `sort=contractDate`. |
| `GET /sales-contracts/assignment-candidates` | Thêm `slot=PM` + `responsibleSalesUserId` cho form Create. |
| `PUT /sales-contracts/:id/responsible-pm` | Giữ cho ACTIVE; không cho gỡ PM của HĐ ACTIVE (`RESPONSIBLE_PM_REQUIRED`). |
| Tab PR (P6) | Dùng sẵn `GET /purchase-requisitions?salesContractId=&page=&size=` (đủ cột, server paging, PR.VIEW + scope). Không đổi API. |

Mã lỗi mới: `SC_NAME_REQUIRED`, `SC_EXTERNAL_NUMBER_DUPLICATE` (409), `SC_REQUEST_REUSED` (409), `SC_LINE_CODE_REQUIRED`, `SC_LINE_NAME_REQUIRED`, `SC_LINE_QUANTITY_INVALID`, `DUPLICATE_LINE`, `RESPONSIBLE_PM_REQUIRED`. Lỗi trường kèm `fieldIssue` (`{ field }` hoặc `{ index, field }`).

## 3. Transaction, quyền, History

- Một transaction: khóa HĐ `FOR UPDATE` → quyền/scope/H-01/version → header → dòng → PM → file → History → (chốt). Lỗi bất kỳ rollback cả file staging (chưa bị claim).
- Create idempotent: advisory lock theo người tạo + key; cùng payload trả lại HĐ, khác payload 409.
- PM: đổi PM cần `ASSIGN_PM` + scope trên HĐ dự kiến và ứng viên `SC_RESPONSIBLE_PM`; Sales đổi vẫn kiểm prospective scope như cũ.
- History: `UPDATE_HEADER` có trường mới, `ASSIGN_PM` (kèm lý do) tách khỏi header, `CONTRACT_FILE`, `ADD/UPDATE/DELETE_LINE` có `note`; lưu không đổi gì không tạo History. `ACTIVATE` trong cùng lần lưu.

## 4. Kiểm thử (Test DB)

- Mới: `sales-contract-document.int.spec.ts` (11): migration down/up + guard, validation, số HĐ trùng, idempotency + đồng thời, chốt từ Create/Edit, rollback, version conflict, PM/ASSIGN_PM, ứng viên PM, P3/P6, danh sách.
- Cập nhật: `sales-contract-lines`, `-scope`, `-file`, `-eligibility`, `editing`, `inbound`, `outbound`, `procurement`, `pr-scope`, `pr-dossier`. Helper Test: `scBody`, `scSaveBody`, `activateContract` (gán PM bằng SQL fixture khi HĐ chưa có PM).
- Kết quả: 11 suite, tất cả pass. Web: `tsc` + Vitest procurement/sales-contracts pass. `pnpm --filter api build`, `git diff --check` đạt. `seed:demo` chạy trên Test.

## 5. Chuyển tiếp OA6.5a → OA6.5b

UI HĐ hiện tại **không lưu được**: dialog Tạo/Sửa thông tin, thêm/sửa/xóa dòng và Chốt gọi API đã gỡ. Xem danh sách/chi tiết, Hủy, Phân công PM (ACTIVE), Ghi chú/Lịch sử API vẫn chạy. Web PR bỏ gợi ý tự map dòng HĐ theo FK danh mục (S05); người dùng chọn dòng HĐ theo ID như trước.
