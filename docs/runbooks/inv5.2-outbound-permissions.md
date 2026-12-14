# INV5.2 — Quyền và ứng viên phê duyệt xuất kho

**Trạng thái.** **CLOSED · BA PASS** (14/12/2026). BA nghiệm thu toàn bộ phạm vi INV5.2 và chấp nhận 7/7 ca UAT cùng evidence. Các hạng mục deferred giữ nguyên theo roadmap INV5.3–INV5.5. Quyết định đích tại [04 §Quyền ĐNXK và PXK](../04-PERMISSIONS.md#quyền-đnxk-và-pxk) và [ADR-0021](../architecture/decisions/ADR-0021-outbound-common-warehouse-group.md).

## Quyết định BA về W3

[Roadmap INV5](inv5.1-outbound-specification.md#6-roadmap) giao kiểm scope W và ứng viên `GIR_APPROVE` theo Nhóm kho cho INV5.2. W3 tại INV5.3 mới lưu `warehouse_group_id` trên ĐNXK. Baseline lưu `warehouse_id` trên ĐNXK và cho phép kho hiện hữu chưa gán nhóm. Dùng nhóm hiện tại của kho sẽ làm quyền đọc/duyệt ĐNXK phụ thuộc một phép suy diễn chưa được duyệt. Dùng nhóm dự án hiện tại cho mọi ĐNXK cũng sẽ gán cùng phạm vi cho chứng từ cũ dù kho trên chứng từ có thể thuộc nhóm khác hoặc chưa được cấu hình.

BA chốt giữ quyền và workflow hiện hành trên ĐNXK đến INV5.3. INV5.2 chuẩn bị catalog, grant mặc định, scope W và nhóm `GIR_APPROVE` theo Nhóm kho. INV5.3 áp dụng scope và eligibility trên chứng từ sau khi W3 lưu `warehouse_group_id`. INV5.2 không suy diễn Nhóm kho từ kho trên ĐNXK. Vị trí nghiệm thu đã cập nhật tại roadmap và 05 §J.6.

## Đối chiếu baseline

| Điểm kiểm | Baseline và tác động |
|---|---|
| Quyền đọc | `gir.service.ts`, `gi.service.ts` và `outbound-read.ts` xét kho, người lập hoặc người được giao. Guard kiểm mã permission. Muốn bỏ đọc ngầm cần kiểm scope trên cả list, detail và điểm gọi chéo, gồm kho/lô/SN và liên kết chứng từ. |
| Duyệt | `workflow.ts` còn tìm ứng viên Outbound bằng permission và kho. Cấu hình Common hiện có nhóm toàn cục và theo Chi nhánh. ĐNXK cần khóa riêng theo Nhóm kho, PXK theo Chi nhánh của kho thực xuất. Điều kiện VIEW/process scope kiểm trên projection của chứng từ và kiểm lại khi xử lý. |
| Seed | `seed.ts` còn cấp `GIR.VIEW` cho SALES và PM, `GI.CREATE` cho Thủ kho. Seed tạo role thiếu và giữ cấu hình của role đã có. Hệ thống hiện hữu cần W4 để chuyển catalog và bổ sung scope mặc định. |
| UI quản trị | Dùng màn hình đã nghiệm thu ở [INV2.2](inv2.2-branch-workflow-candidates.md#6-test-evidence) làm mẫu. Admin cần nhận diện chiều cấu hình ngay tại picker và kiểm thử thành viên theo mỗi nhóm. Điều kiện trên chứng từ vẫn do module Outbound đánh giá. |

## Triển khai W4

Migration `OutboundAuthorization1736812800000` bổ sung catalog, scope và grant mặc định, theo tiền lệ [INV2.5](inv2.5-inventory-authorization.md). PM nhận CREATOR. SALES trên seed sạch không nhận quyền ĐNXK mặc định. Hệ thống nâng cấp giữ các dòng grant cũ, gồm `SALES → GIR.VIEW` và `WAREHOUSE_MANAGER → GI.CREATE` nếu đã có. API áp scope sẽ từ chối grant thiếu scope. Riêng API chứng từ ĐNXK áp quyền hiện hành trong giai đoạn BA đã chốt.

Seeder và migration tạo hai nhóm trống, giữ cấu hình thành viên do Admin lưu. API quản trị Common dùng `warehouseGroupId` cho `GIR_APPROVE`, `branchId` cho `GI_APPROVE`. DB ràng buộc khóa ngoại, phạm vi và tính duy nhất thành viên theo mỗi Nhóm kho/Chi nhánh. Lưu nhóm theo version và ghi lịch sử trong cùng transaction. Duyệt PXK kiểm lại hồ sơ đang chờ, người được giao, thành viên nhóm tại Chi nhánh, tài khoản, quyền đọc và quyền duyệt. Mất eligibility giữ phân công cũ và chặn xử lý. Kho và Nhóm kho cấu hình qua Master Data.

Rollback W4 bỏ grant có ghi nhận do migration thêm và gỡ catalog mới khi có thể. Nếu có cấu hình hoặc lịch sử nhóm Outbound, hoặc grant/scope tùy chỉnh sẽ bị mất, rollback bằng cách phục hồi backup trước W4. Migration không gán Nhóm kho vào chứng từ, sửa nghiệp vụ hay thay đổi tồn.

Dùng báo cáo chỉ đọc sau W4 để BA/Admin rà soát các grant thiếu scope:

```sql
SELECT r.code AS role, p.code AS permission,
  (SELECT count(*) FROM user_roles ur JOIN users u ON u.id = ur.user_id
    WHERE ur.role_id = r.id AND u.is_active AND u.employment_status = 'ACTIVE') AS active_users
FROM role_permissions rp
JOIN roles r ON r.id = rp.role_id AND NOT r.is_system
JOIN permissions p ON p.id = rp.permission_id AND p.module = 'OUTBOUND'
WHERE cardinality(p.supported_scopes) > 0
  AND NOT EXISTS (SELECT 1 FROM role_permission_scopes s
    WHERE s.role_id = rp.role_id AND s.permission_id = rp.permission_id)
ORDER BY r.code, p.code;
```

## Kiểm chứng và UAT

- PostgreSQL Test cô lập. So sánh seed sạch với DB nâng cấp có role tùy chỉnh, grant không scope và cấu hình nhóm có sẵn. Kiểm chạy lại seeder, rollback và lịch sử cấu hình.
- Fixture hai Nhóm kho và hai Chi nhánh độc lập. Kiểm J-AU-01–04, J-AU-06–08, J-GIR-08 và J-GI-10 với người lập, người được giao, thành viên User/Role, người thiếu VIEW, tài khoản ngừng, kho và nhóm khác phạm vi. J-AU-05 về giá trị xuất thuộc INV5.5 theo roadmap.
- BA UAT cấu hình nhóm trong UI với Admin, sau đó dùng tài khoản PM, Nhân viên kho và Thủ kho để xác nhận danh sách, chi tiết, chọn người duyệt và hành vi đổi cấu hình. Kiểm mã PXK ngoài phạm vi, nhóm chưa có ứng viên và Chi nhánh của kho thực xuất.
- Baseline `fe1bf25` đã đồng bộ giữa local `main` và `origin/main`. Feature branch `feat/inv5.2-outbound-permissions` tách tại commit này. CI lần đầu FAIL UAT-01 chuyển hướng sau đăng nhập, lần chạy lại PASS. [CI của baseline](https://github.com/tientb-dev/mini-erp-portfolio/actions/runs/49207326563).
- PASS 89 test API qua bảy suite chạy có mục tiêu. Các suite kiểm Outbound, nhóm ứng viên, catalog và quyền mặc định, nâng cấp từ OA0, seeder PROD trong Test và rollback/replay các migration liên quan. Hai suite hồi quy có kỳ vọng về catalog cũ được sửa và chạy lại PASS. PostgreSQL 16 chạy trong instance Docker riêng ở cổng 55452, Test DB `mini_erp_test`.
- PASS 17 test Web qua ba suite Workflow, Outbound và nhãn permission. Test UAT-01 về chuyển hướng đăng nhập cũng PASS khi chạy có mục tiêu. Build API/Web, typecheck, `git diff --check` và `graphify update .` PASS. Full regression của nhánh do CI chạy sau khi có PR.
- Chromium 1366×768 với API và PostgreSQL 16 cô lập. Đối chiếu mẫu ĐNNK đã nghiệm thu, mở Nhóm kho TRADE của ĐNXK, thêm người dùng qua Common Picker, lưu, kiểm lịch sử theo Nhóm kho, chuyển qua PXK và lấy Chi nhánh HN. Ảnh xác nhận Nhóm kho và Chi nhánh hiển thị cạnh bảng thành viên, thao tác chỉnh sửa và lưu trong vùng nhìn, trạng thái trống rõ. Kiểm Escape khi đóng dialog sạch và không ghi nhận lỗi JavaScript. Trên PXK chờ duyệt đã đối chiếu nút Duyệt/Từ chối khi người được giao là ứng viên tại HCM và khi người được giao không thuộc nhóm tại HN. [Editor ĐNXK](../screenshots/inv5.2/01-gir-warehouse-group-editor.png), [cấu hình Chi nhánh PXK](../screenshots/inv5.2/02-gi-branch.png).
- Quyền chuyển giao và hồ sơ Outbound đã có trong catalog. Tích hợp thao tác trên Common Document theo roadmap INV5.3/INV5.4. Quyền xem giá và giá trị xuất thuộc INV5.5. Các ca này chưa được ghi PASS tại INV5.2.

### Evidence BA UAT — 14/12/2026

BA PASS 7/7 ca và chấp nhận evidence bên dưới.

Dùng lại PostgreSQL 16 `mini_erp_inv52_ui` trên instance Test cổng 55452, API 3513 và Chromium 1366×768. Bổ sung ba tài khoản Test mang đúng một role mặc định và một PXK Nháp tại HN. Không chạy migration, reset hoặc seed lại.

| Ca | Kỳ vọng | Thực tế | Kết quả |
|---|---|---|---|
| UAT-01 · `GIR_APPROVE` theo Nhóm kho | Admin chọn Nhóm kho, thêm và lưu thành viên, lịch sử ghi đúng Nhóm kho. | Evidence đã có: thêm Administrator tại TRADE, lưu thành công, lịch sử ghi TRADE. Lượt này đọc lại cấu hình qua API thấy đúng thành viên. [Ảnh editor](../screenshots/inv5.2/01-gir-warehouse-group-editor.png) | PASS · dùng lại evidence |
| UAT-02 · `GI_APPROVE` theo Chi nhánh | Admin chọn Chi nhánh, thêm và lưu thành viên, lịch sử ghi phạm vi và thay đổi. | Thêm role `WAREHOUSE_MANAGER` tại HCM qua UI. Lịch sử ghi Administrator, phiên bản 1 → 2, Chi nhánh HCM và đúng role được thêm. API trả về cả role mới và thành viên đã có. [Ảnh lịch sử](../screenshots/inv5.2/03-uat-gi-branch-history.png) | PASS |
| UAT-03 · Phạm vi cấu hình độc lập | Thêm thành viên ở một Nhóm kho/Chi nhánh không làm xuất hiện thành viên ở nơi khác. | API trả TRADE có Administrator, Nhóm kho dự án rỗng. HCM có Administrator và `WAREHOUSE_MANAGER`, HN rỗng. | PASS |
| UAT-04 · Quyền mặc định | Ma trận permission và scope của PM, Nhân viên kho và Thủ kho khớp 04 §Quyền ĐNXK và PXK. | Đăng nhập ba tài khoản Test và đối chiếu `/auth/me` với scope lưu trên DB. PM có GIR.CREATE/VIEW C và hồ sơ C, List PXK trả 403. Nhân viên kho có GIR/ GI VIEW W, GI.CREATE và hồ sơ GI C. Thủ kho có GIR/GI VIEW W+G, GIR.APPROVE/GIR.COMPLETE/GI.APPROVE G. Thủ kho không có GI.CREATE. | PASS |
| UAT-05 · PXK ngoài phạm vi | PXK ngoài kho được phân công và ngoài scope khác không xuất hiện trong danh sách, mở trực tiếp bị từ chối. | Nhân viên kho HN thấy PXK HN và bị 403 khi mở trực tiếp PXK HCM. Thủ kho HCM chỉ thấy PXK HCM và bị 403 khi mở PXK HN. Thử trên UI với Nhân viên kho và đối chiếu API của cả hai tài khoản. | PASS |
| UAT-06 · Chi nhánh chưa có ứng viên | PXK Nháp vẫn mở được. Danh sách người duyệt rỗng và Gửi duyệt bị khóa. | Mở `GI-INV52-UAT-EMPTY` tại HN bằng tài khoản Nhân viên kho. API ứng viên trả `200 []`. Popup báo không có người duyệt đủ quyền và vô hiệu nút Gửi duyệt. [Ảnh popup](../screenshots/inv5.2/04-uat-gi-no-candidates.png) | PASS |
| UAT-07 · Người được giao mất eligibility | Phân công cũ được giữ, người mất eligibility không thấy nút duyệt/từ chối và API chặn duyệt. | Evidence đã có từ test Outbound chuyển thành viên sang Chi nhánh khác sau khi gửi: `assignedApproverId` giữ nguyên, `canApprove: false`, POST duyệt trả 403. Chromium đã đối chiếu nút hiển thị ở HCM và ẩn ở HN với người được giao ngoài nhóm. | PASS · dùng lại evidence |

Không phát hiện finding blocking hoặc non-blocking trong các ca trên. Ba ca phụ thuộc scope/eligibility ĐNXK tại INV5.3 và các ca giá xuất INV5.5 giữ trạng thái deferred theo 05 §J.6.
