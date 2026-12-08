# ADR-0018: Organization & Authorization

- **Trạng thái.** Kiến trúc được chấp nhận ngày 27/11/2026. OA0–OA3 đã được BA nghiệm thu. OA3.5 Final Closure áp dụng Clean Reset theo quyết định BA.
- **OA4.0 và OA4.1 · BA Accepted.** D01–D07 chốt Workflow Eligibility. BA đã nghiệm thu Candidate Group Foundation. [Quyết định OA4.0](../../runbooks/oa4.0-current-state-review.md) · [Báo cáo OA4.1](../../runbooks/oa4.1-ba-review.md)
- **Một phần thay thế:** [ADR-0006](ADR-0006-permission-model.md) (VIEW toàn cục, "không phân quyền phòng ban", "người tạo luôn xem chứng từ của mình")
- **Thay thế:** [ADR-0014](ADR-0014-scoped-pr-read-for-responsible-sales.md) (đọc PR ngầm của Sales phụ trách)
- **Sửa đổi:** [ADR-0015](ADR-0015-purchase-requisition-workflow.md), gồm pool Role + User và bỏ đọc PR ngầm theo quyền thao tác. Quy tắc workflow và Reassign giữ nguyên.
- **Đặc tả:** [ORGANIZATION-AUTHORIZATION.md](../ORGANIZATION-AUTHORIZATION.md). Các mã BA-* ở §2 của đặc tả.
- **Mở rộng bởi:** [ADR-0019](ADR-0019-inventory-inbound-common.md) (INV1): áp Common Authorization cho ĐNNK/PNK, nhóm ứng viên theo Chi nhánh (`branch_scoped`), chấm dứt ngoại lệ đọc kho của §7 với ĐNNK/PNK.

## Bối cảnh

- RBAC hiện có đúng hướng nhưng chưa quản trị được.
- VIEW là toàn cục, và có nhiều đường đọc ngầm qua người tạo, người phụ trách, người được giao.
- Organization chưa có.
- Truy vấn grant rải rác ở 5 nơi.
- BA đã chốt toàn bộ Q-01…Q-16 và Common Authorization Standard.

## Quyết định

1. **RBAC:** giữ `User → Role → Permission`. Quyền là hợp các Role đang hoạt động. Không cấp trực tiếp, không kế thừa, không DENY. Catalog do hệ thống định nghĩa.
2. **Chỉ Role hệ thống ADMIN quản trị hệ thống.** Permission quản trị (`admin_only`) không gán được cho Role thường. Quản lý nghiệp vụ (`PR.REASSIGN`, `PR.DOSSIER_MANAGE`) không phải quản trị. Không có Delegated Administration. Có bảo vệ Admin cuối cùng; ADMIN không tự đổi Role, tài khoản, trạng thái nhân sự của mình; từ AO3.1 được tự sửa membership và kho (BA-N-11 sửa đổi).
3. **Common Authorization Standard** (BA-AUTH-01…12):
   - Đọc chứng từ cần `X.VIEW` + Data Scope khớp.
   - Không có quyền đọc ngầm qua người tạo, người phụ trách, người được phân công hay Organization.
   - Thiếu scope thì từ chối.
   - Thao tác cần quyền hành động + scope + quyền đọc + Business Rules. CREATE đánh giá trên trạng thái dự kiến tạo.
   - Business Rules thuộc từng phân hệ; không có quy tắc "chỉ người tạo được sửa" cho toàn ERP.
   - ADMIN vẫn tuân thủ Business Rules.
4. **Data Scope** cấu hình theo cặp Role–Permission với 7 loại cố định. Mỗi permission khai báo scope hỗ trợ. Hợp scope trong cùng permission.

   Quyết định BA PO4 Refinement thay thế BA-OA3-04 về phạm vi của ASSIGNED cho PR và PO. ASSIGNED gồm người được giao bước hiện tại còn hiệu lực và người thực sự duyệt, từ chối, tiếp nhận PR hoặc xác nhận PO ở bất kỳ vòng nào, kể cả vòng đã thu hồi. Lựa chọn cho bước chưa giao, phân công đã chuyển đi và phân công chưa xử lý bị vô hiệu khi thu hồi không cấp scope. Vẫn cần permission tương ứng. Các scope khác hợp theo OR độc lập. Lịch sử xử lý cấp quyền xem theo scope nhưng thao tác workflow vẫn cần phân công hiện tại và các điều kiện của bước. Giữ nguyên lịch sử phân công, chuyển giao và các vòng.

5. **Organization** gồm cây đơn vị, chức danh, membership có lịch sử. Organization không cấp quyền. HĐ và PR lưu `owner_org_unit_id` lúc tạo. PO và kho áp dụng ở phase nghiệp vụ.
6. **Tài khoản:**
   - Mật khẩu ≥ 12 ký tự.
   - Bắt đổi mật khẩu khởi tạo và sau reset.
   - Sai 5 lần liên tiếp thì khóa 15 phút; ADMIN mở khóa được.
   - Phiên lưu trong `user_sessions`: logout thu hồi phiên hiện tại; đổi/reset mật khẩu hoặc vô hiệu hóa thì thu hồi toàn bộ, kể cả phiên hiện tại, không cấp token mới. Token cũ không sống lại khi kích hoạt lại tài khoản. Rate limit đăng nhập và kiểm tra mật khẩu hiện tại bổ trợ cho khóa tài khoản; đăng nhập thất bại với username không tồn tại ghi vào `auth_events` append-only.
7. **Nhóm ứng viên** Role + User có ID số, năm nhóm rỗng khi khởi tạo. Hợp theo User ID và giữ nguồn membership. Grant hiệu lực có thể đến từ Role ngoài nhóm. Cho cấu hình thành viên thiếu eligibility; khóa đăng nhập tạm và bắt đổi mật khẩu chỉ chi phối đăng nhập. Tầng chứng từ kiểm scope dự kiến với OA3. PM cần PR.CREATE và PR.VIEW đều có scope hiệu lực không rỗng, cùng HĐ.VIEW trên HĐ sau phân công. Owner PR tương lai không tham gia phép kiểm. Nhóm phụ trách kiểm lúc phân công, kiểm lại Sales khi chốt. Nhóm duyệt/tiếp nhận kiểm live khi xử lý. Creator Route giữ SALES/PM.
8. **Authorization tập trung** (`modules/identity/authorization.ts`, module hàm, không phải Nest provider) nhận `EntityManager` của transaction. Có `v_user_grants` cho đường đọc, `grantRole(..., lock)` (`FOR SHARE` trên bảng gốc) giữ live grant check của PR. Role ADMIN được bảo vệ bằng trigger DB. Bảo vệ Admin cuối cùng có mặt ngay từ phase đầu tiên có API thay đổi trạng thái hoặc quyền của Admin. Thao tác thu hồi grant lấy advisory lock `grants` exclusive, kiểm tra quyền trực tiếp lấy shared, theo thứ tự admin-guard → grants → users → roles → grant rows.
9. **Clean Reset.** Dev/Test có thể reset cùng storage sau khi BA duyệt và xác minh đích. Ưu tiên một kiến trúc đích. Seed theo ma trận §7.1 và giữ cấu hình Role đã lưu khi chạy lại. Fixture giới hạn ở Test. Migration, rollback, transaction, audit và ràng buộc toàn vẹn vẫn áp dụng. [Runbook Clean Reset](../../runbooks/oa3-migration-deployment.md)
10. **Không xây:** Rule Engine, Workflow Engine động, Field-level Permission, MFA, SSO, HRM, microservices.
11. **Quyền OA4.** `SALES_CONTRACT.CONFIGURE` là admin-only, unscoped. `PR.CONFIGURE` giữ vai trò cấu hình PR. `SALES_CONTRACT.ASSIGN_PM` hỗ trợ ALL/C/R/O/T, mặc định ADMIN ALL và SALES C/R. DRAFT giữ H-01, ACTIVE cho đổi PM, CANCELED cấm. Mutation kiểm VIEW và action scope trước/sau, có version và audit, nhận null và yêu cầu lý do khi đổi/gỡ PM đã lưu. Cấu hình nhóm lấy grants exclusive, nghiệp vụ lấy shared trước khóa chứng từ. Clean Reset và gỡ pool cũ ở OA4.5, bỏ dữ liệu pool legacy.

## Hệ quả

- Ba lớp kiểm tra của ADR-0006 trở thành: Action Permission → Data Scope (gồm kho) → Business Rules.
- Test hiện có dựa vào đọc ngầm PR phải cập nhật có chủ đích.
- Chứng từ kho còn đọc ngầm (người tạo, người được giao) đến phase kho. Đây là lệch đã biết, có kế hoạch xử lý.
- Grant HĐ và PR cấu hình lại theo bảng BA duyệt trước OA3.
- Roadmap tuần tự OA0 → OA7. UI đi cùng từng phase.
