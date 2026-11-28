# OA4.1 — Candidate Group Foundation

**BA Accepted.** Nhánh `feat/workflow-eligibility`, baseline `285ea3f`. OA4.0 đã được BA nghiệm thu. Các quyết định D01–D07 đã được đồng bộ vào báo cáo OA4.0, đặc tả, ADR và tài liệu nghiệp vụ. [Quyết định BA](oa4.0-current-state-review.md#5-quyết-định-ba-đã-duyệt)

## Schema, migration và quyền

- Migration `1734134400000` tạo `workflow_candidate_groups` với ID số, mã duy nhất, mapping cố định giữa loại chứng từ, process permission và configure permission, FK catalog và version dương. `workflow_candidate_members` có FK group, Role/User, người tạo, thời điểm tạo, XOR Role/User và hai partial unique index. Target audit `WORKFLOW_CANDIDATE_GROUP` dùng bảng lịch sử append-only hiện có.
- Migration khởi tạo năm nhóm rỗng. Seed dùng registry và `ON CONFLICT (code) DO NOTHING`, giữ thành viên, version và cấu hình đã lưu. Migration cấp quyền **mới** ASSIGN_PM cho Role SALES nếu đã tồn tại; seed cấp mặc định khi tạo SALES mới. ADMIN nhận grant và scope canonical từ trigger catalog.
- Down trên môi trường diễn tập gỡ hai bảng, hai permission và target audit, giữ pool đang phục vụ consumer cũ. Down từ chối khi có thành viên hoặc lịch sử nhóm, bảo toàn audit append-only.

| Mã nhóm | Process permission | Configure permission |
|---|---|---|
| `SC_RESPONSIBLE_SALES` | `SALES_CONTRACT.CREATE` | `SALES_CONTRACT.CONFIGURE` |
| `SC_RESPONSIBLE_PM` | `PR.CREATE` | `SALES_CONTRACT.CONFIGURE` |
| `PR_APPROVE_SALES` | `PR.APPROVE` | `PR.CONFIGURE` |
| `PR_APPROVE_PM` | `PR.APPROVE` | `PR.CONFIGURE` |
| `PR_RECEIVE` | `PR.RECEIVE` | `PR.CONFIGURE` |

| Quyền | Scope hỗ trợ | ADMIN | SALES | Role khác |
|---|---|---|---|---|
| `SALES_CONTRACT.CONFIGURE`, `PR.CONFIGURE` | Unscoped, admin-only | Có | — | — |
| `SALES_CONTRACT.ASSIGN_PM` | ALL, CREATOR, RESPONSIBLE, ORG_UNIT, ORG_UNIT_TREE | ALL | CREATOR, RESPONSIBLE | Không cấp mặc định |

## Group API

Prefix `/admin/workflow-groups`. Mọi route xác thực phiên và kiểm configure permission tương ứng từng nhóm. Actor thiếu quyền nhận 403. ID hợp lệ không tồn tại nhận 404 khi actor có ít nhất một quyền cấu hình nhóm. DTO sai nhận 400.

| Method và đường dẫn | Contract |
|---|---|
| `GET /` | Mảng nhóm thuộc quyền actor. Mỗi nhóm có `id, code, documentType, processPermission, configurePermission, name, version`. |
| `GET /:id` | Thêm `members`, mỗi phần tử có `kind, id, code, name, active`. |
| `GET /:id/member-options` | `kind=ROLE\|USER`, tìm `q`, sort `code\|name\|active`, direction, page, pageSize. Trả `{items,total}`. Thành viên đã thêm có `isLocked`. |
| `GET /:id/candidates` | `q`, `status=ELIGIBLE\|INELIGIBLE`, sort `employeeCode\|fullName\|eligible`, direction, page, pageSize. Trả `{items,total}` theo User ID đã loại trùng. Mỗi dòng gồm `id, employeeCode, fullName, sources, eligible, reasonCodes`. |
| `PUT /:id` | `{version,roleIds,userIds}`, thay tập thành viên. Cho mảng rỗng và thành viên chưa đủ eligibility. ID trùng sai DTO (400), ID không tồn tại trả 422 `UNKNOWN_WORKFLOW_GROUP_MEMBER`, version cũ trả 409 `VERSION_CONFLICT`. Thành công trả detail; tập không đổi giữ version và lịch sử. |
| `GET /:id/history?before=` | Common Activity History mới nhất trước, trả `{items,nextCursor}`. |

Phân trang bắt đầu từ 1, mặc định 25 và tối đa 100 dòng/trang. Total tính sau tìm kiếm, lọc và loại trùng, kể cả khi trang yêu cầu rỗng.

## Eligibility, khóa và audit

- Group eligibility lấy hợp User được cấu hình trực tiếp và User thuộc Role active trong nhóm. Preview giữ cả nguồn Role inactive để giải thích. Grant lấy từ `v_user_grants` qua mọi Role hiệu lực, độc lập với nguồn vào nhóm. Kiểm tra tài khoản và nhân sự. Khóa đăng nhập tạm và yêu cầu đổi mật khẩu giữ eligibility theo D03. Evaluator trả lý do đầu tiên theo thứ tự `NOT_IN_GROUP`, `ROLE_INACTIVE`, `NO_ACCOUNT`, `EMPLOYMENT_INACTIVE`, `ACCOUNT_INACTIVE`, `MISSING_PERMISSION`. Preview nhóm chỉ liệt kê User có nguồn cấu hình; `NOT_IN_GROUP` dùng khi kiểm trực tiếp một ID.
- `loadCandidateAccess(manager, code, userId)` trả kết quả group và nạp `DataScope` OA3 khi đạt điều kiện nhóm. Consumer tương lai vẫn sở hữu ngữ cảnh thật/dự kiến, kiểm VIEW, scope và Business Rules bằng engine OA3. Preview dùng REPEATABLE READ. Khi ghi nghiệp vụ, caller lấy grants shared trước khóa chứng từ rồi gọi interface trên cùng manager.
- PUT lấy grants exclusive trước mọi row lock. Kiểm phiên actor và quyền cấu hình tương ứng, khóa group, kiểm version rồi ghi diff. Identity và Organization tiếp tục dùng khóa OA3. Đường cấu hình lấy exclusive ngay từ đầu và không nâng cấp shared lên exclusive. Preview dùng snapshot chỉ đọc.
- Audit `MEMBERS_UPDATED` ghi actor, timestamp, version, thành viên trước/sau và danh sách thêm/gỡ. Member diff, version và audit cùng transaction. Test ép lỗi ở insert audit để kiểm rollback toàn bộ.

## Kiểm thử

Đích kiểm chứng là container PostgreSQL 16.16 `mini-erp-oa41-test`, cổng loopback `5542`, DB `mini_erp_test`, owner `oa41_test`, PostgreSQL storage tmpfs và không gắn volume của dự án. Xác minh metadata Docker và truy vấn danh tính DB trước migration. Regression dùng fixture bootstrap chuẩn trên instance biệt lập. Dev và Test hiện có không bị reset hay thay đổi.

| Kiểm tra | Kết quả |
|---|---|
| PostgreSQL fresh/up/down/up | Đạt. Fresh áp 32 migration. Down gỡ bảng nhóm và hai permission, giữ pool cũ. Up lại đủ 32 migration, 5 nhóm, 0 thành viên. Kiểm guard từ chối down khi có audit append-only. |
| Kiểm thử API theo phạm vi | 32/32 test, 3 suite đạt. Bao gồm seed chạy lại, bảo toàn cấu hình, Role/User union và dedup, grant từ Role ngoài nhóm, Role inactive, nhân sự/tài khoản, lockout và đổi mật khẩu, ADMIN canonical, authorization từng nhóm, validation, pagination/count, version và rollback audit. |
| Concurrency PostgreSQL | Đạt. PUT cấu hình chờ khi transaction Role/grant/account giữ grants exclusive. Xác định backend chờ qua blocker PID, advisory key, lock mode và `pg_stat_activity`. Ở chiều ngược, khóa dòng nhóm để giữ PUT tại điểm ghi, xác minh API vô hiệu tài khoản chờ đúng advisory lock của backend PUT. PUT với version cũ sau commit nhận 409. |
| Full API | 307/307 test, 23 suite đạt. Lượt đầu phát hiện hai quyền mới có thứ tự mặc định đứng đầu danh mục Role. Đã đặt thứ tự 211/212 sau các quyền HĐ hiện có và chạy lại toàn bộ. Cảnh báo pg driver từ baseline vẫn xuất hiện. |
| Full Web | 164/164 test, 21 file đạt. |
| Build API/Web | Đạt. Web có cảnh báo kích thước chunk trên 500 kB. |
| Git diff | `git diff --check` và kiểm whitespace cho các file mới đều đạt. |

## File thay đổi

| Phần | File |
|---|---|
| Migration, catalog và seed | `apps/api/src/database/migrations/1734134400000-WorkflowCandidateGroups.ts`, `data-source.ts`, `oa3-default-scopes.ts`, `seed.ts` trong `apps/api/src/database/` |
| Group Foundation | `apps/api/src/modules/workflow/candidate-group-registry.ts`, `candidate-groups.ts`, `candidate-eligibility.ts` |
| Đăng ký module và logic dùng chung | `apps/api/src/app.module.ts`, `apps/api/src/modules/identity/authorization.ts`, `apps/api/src/modules/document-records/document-records.ts` |
| Test | `apps/api/src/workflow-candidate-groups.int.spec.ts`, `authorization.int.spec.ts`, `data-scope.int.spec.ts` |
| Tài liệu | `docs/runbooks/oa4.0-current-state-review.md`, `docs/runbooks/oa4.1-ba-review.md`, `docs/architecture/ORGANIZATION-AUTHORIZATION.md` (§11.0, §15), ADR-0009, ADR-0015, ADR-0018 và `docs/02-BUSINESS-FLOWS.md`, `03-BUSINESS-RULES.md`, `04-PERMISSIONS.md` |

## Blocker và carryover F01–F05

Không có blocker đối với Foundation. OA4.2 tích hợp phân công HĐ theo D01/D02/D06. OA4.3 chuyển picker và workflow PR theo D04/D07, giữ route SALES/PM và vòng đời đã duyệt. OA4.4 dựng hai panel với nhóm gắn từng bước, sửa bằng `FormDialog`, preview và lịch sử riêng. Visual evidence Chromium thuộc OA4.4.

BA Review chuyển F01–F05 sang các checkpoint tiếp theo. Nội dung được cung cấp xác định các trọng tâm dưới đây. Chi tiết tương ứng từng mã F01–F05 chưa có trong hồ sơ bàn giao này.

| Carryover | Checkpoint và tiêu chí kiểm |
|---|---|
| Document eligibility | OA4.2–OA4.3 dùng Scope Engine OA3 cho HĐ/PR. Kiểm VIEW, action scope, quy tắc nghiệp vụ và trạng thái dự kiến theo từng chứng từ. Kiểm lại trong transaction khi phân công hoặc xử lý workflow. |
| N+1 query | OA4.2–OA4.3 kiểm số truy vấn ở picker nhiều ứng viên. Tải scope theo lô khi cần, giữ semantics OA3 và tính tổng sau khi lọc eligibility. Đường ghi kiểm ứng viên được chọn trong transaction. |
| Pool legacy | Pool cũ chỉ phục vụ consumer chưa chuyển đổi. OA4.5 gỡ bảng, API, helper và các tham chiếu seed/fixture legacy sau khi chuyển hết consumer. Clean Reset theo D05, bỏ dữ liệu pool cũ. |

OA4.1 kết thúc ở trạng thái BA Accepted. Lần cập nhật trạng thái chỉ sửa tài liệu và dùng kết quả kiểm thử đã ghi ở trên.
