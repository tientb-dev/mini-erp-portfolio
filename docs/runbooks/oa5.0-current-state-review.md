# OA5.0 — Khảo sát hiện trạng và thiết kế UX quản trị

**Trạng thái: BA ACCEPTED (29/11/2026).** Quyết định cuối ở §10 có hiệu lực cao hơn các mục trước nếu khác nhau. Nhánh `feat/admin-ux-refinement`. Chỉ khảo sát và thiết kế: không sửa source, API, schema, permission, RBAC, Data Scope, Workflow Eligibility; không migration, không reset.

Revision 2 bổ sung khảo sát UI thực tế (§3), ghi quyết định BA D01–D08 (§6), điều chỉnh W1–W3 (§5), thêm findings F29–F35 và cập nhật checkpoint (§8).

## 1. Baseline và căn cứ

- `main` local = `origin/main` = `eb7628de12ae4a29365bbffbfc1d2e2613beb623` (merge PR #22, OA4 CLOSED). Working tree sạch khi tạo nhánh.
- Số liệu nhận từ bàn giao OA4: API 342/342, Web 171/171, 33 migration. Không chạy lại regression.
- Căn cứ: [AGENTS.md](../../AGENTS.md), [CLAUDE.md](../../CLAUDE.md), [Roadmap OA](../architecture/DOCUMENT-DOSSIER-ORGANIZATION-ROADMAP.md), [Đặc tả OA](../architecture/ORGANIZATION-AUTHORIZATION.md), [Frontend/Common UI](../architecture/FRONTEND.md), [Quyền](../04-PERMISSIONS.md), [ADR-0018](../architecture/decisions/ADR-0018-organization-authorization.md), runbook [OA4.0](oa4.0-current-state-review.md), [OA4.4 UI](oa4.4-ui-revision-ba-review.md).

## 2. Inventory

| Màn hình | Route / quyền xem | File chính | Common Component dùng |
|---|---|---|---|
| Cơ cấu tổ chức | `/org-units/:id`, `ORGANIZATION.VIEW` | [OrgUnitsPage](../../apps/web/src/features/administration/OrgUnitsPage.tsx), [OrgUnitMembers](../../apps/web/src/features/administration/OrgUnitMembers.tsx), [MembershipDialog](../../apps/web/src/features/administration/MembershipDialog.tsx) | ListPageLayout (fill), DetailTabs, FormDialog, ActionResultDialog, ReadOnlyField, DocumentFormGrid |
| Chức danh | `/job-titles/:id`, `ORGANIZATION.VIEW` | [JobTitlesPage](../../apps/web/src/features/administration/JobTitlesPage.tsx) | ListPageLayout, FilterToolbar, DataTable, FormDialog |
| Người dùng | `/users/:id`, `USER.VIEW` | [UsersPage](../../apps/web/src/features/administration/UsersPage.tsx), [UserDetail](../../apps/web/src/features/administration/UserDetail.tsx), [UserGeneralTab](../../apps/web/src/features/administration/UserGeneralTab.tsx), [UserAccount](../../apps/web/src/features/administration/UserAccount.tsx), [UserRelationTabs](../../apps/web/src/features/administration/UserRelationTabs.tsx), [EffectiveAccess](../../apps/web/src/features/administration/EffectiveAccess.tsx) | ListPageLayout, DataTable, ServerAutocomplete, DetailPageLayout, DetailTabs, RouteDiscardGuard, Picker |
| Vai trò & Phân quyền | `/roles/:id`, `ROLE.VIEW` | [RolesPage](../../apps/web/src/features/administration/RolesPage.tsx), [RoleDetail](../../apps/web/src/features/administration/RoleDetail.tsx), [scope-labels](../../apps/web/src/features/administration/scope-labels.tsx) | ListPageLayout, DetailPageLayout, DetailTabs, FilterToolbar, FormDialog, Picker |
| Cấu hình quy trình | `/workflow-configuration`, `SALES_CONTRACT.CONFIGURE` | [WorkflowConfigurationPage](../../apps/web/src/features/workflow/WorkflowConfigurationPage.tsx) | ListPageLayout, FormDialog (tabs), DataTable |
| Cấu hình hồ sơ chứng từ | `/dossier-configurations/:type`, `DOSSIER_CONFIG.MANAGE` | [DossierConfigurationPage](../../apps/web/src/features/document-dossier/DossierConfigurationPage.tsx) | ListPageLayout, DetailPageLayout, ScrollTable, Picker |

Catalog: 55 permission trong 9 module. Nhãn scope hiện hành (i18n): `CREATOR` Do mình tạo · `ASSIGNED` Được giao xử lý · `RESPONSIBLE` Do mình phụ trách · `WAREHOUSE` Kho được cấp · `ORG_UNIT` Đơn vị tham gia · `ORG_UNIT_TREE` Đơn vị và cấp dưới · `ALL` Toàn bộ dữ liệu.

## 3. Khảo sát UI thực tế

**Môi trường.** PostgreSQL Compose cục bộ, database `mini_erp_test` (đã ở 33 migration). API build hiện tại chạy cổng 3101 với `DATABASE_URL` trỏ `mini_erp_test`. Web Vite cổng 5181, `VITE_API_BASE_URL=http://localhost:3101`. Chromium (Playwright), viewport 1366×768, đăng nhập `admin`. Dev DB `mini_erp` không bị đụng tới (kiểm tra `org_units` của Dev vẫn 0 sau khi tạo dữ liệu Test).

**Dữ liệu Test tạo qua API thật (chỉ trên `mini_erp_test`).** Admin Test bị buộc đổi mật khẩu lần đầu nên đã đổi sang mật khẩu UAT. Tạo 4 chức danh, 9 đơn vị (4 cấp, có tên dài, đơn vị rỗng `RONG`), 6 nhân sự (5 có tài khoản, mỗi người 2 vai trò seed, 1 người không tài khoản), 4 loại hồ sơ (`HD` sau đó ngừng dùng), cấu hình hồ sơ PR = BG, SS, HD. Không lưu thay đổi nào qua UI trong lúc khảo sát. Regression API sau này tạo lại schema Test nên dữ liệu này không cần dọn riêng.

**Ảnh (4/4):**

| # | Ảnh | Nội dung |
|---|---|---|
| 1 | [01-role-permissions.png](../screenshots/oa5.0/01-role-permissions.png) | Vai trò SALES, tab Phân quyền, chế độ sửa |
| 2 | [02-user-effective-access.png](../screenshots/oa5.0/02-user-effective-access.png) | Người dùng NV001, tab "Phạm vi dữ liệu" (quyền hiệu lực hiện tại) |
| 3 | [03-org-parent-select.png](../screenshots/oa5.0/03-org-parent-select.png) | Sửa đơn vị KD2A, mở chọn đơn vị cha |
| 4 | [04-dossier-configuration.png](../screenshots/oa5.0/04-dossier-configuration.png) | Cấu hình hồ sơ PR, đang có thay đổi chưa lưu |

**Số đo và quan sát chính:**

| Màn | Quan sát | Đối chiếu finding |
|---|---|---|
| Vai trò – Phân quyền | 55 hàng, mỗi hàng cao **58px**. Toolbar sticky cao **118px**. Vùng danh sách còn ~355px, nên chỉ **6/55 hàng** hiển thị cùng lúc (ảnh 1). 9 accordion module, "Danh mục" một mình 14 quyền thuộc 5 đối tượng (hàng hóa, kho, khách hàng, NCC, ĐVT). Quyền không yêu cầu scope để **trống** cột phạm vi, không phân biệt được với hàng chưa chọn. | Xác nhận F01, F02. Bổ sung F02: ô trống cho quyền không yêu cầu scope. |
| Vai trò – thiếu scope | Tích `PR.APPROVE` rồi bấm Lưu: không mở dialog, chỉ có alert "Chọn phạm vi cho quyền PR.APPROVE." ở toolbar. Danh sách lúc đó đang cuộn sâu (~1.550px) nên người dùng không thấy hàng lỗi. Tab Phân quyền không đổi trạng thái lỗi. | Xác nhận F02. |
| Vai trò – menu scope | Menu `PR.APPROVE`: **Toàn bộ dữ liệu** đứng đầu, sau đó Được giao xử lý, Đơn vị tham gia, Đơn vị và cấp dưới. Với `PR.VIEW` thứ tự chip là Được giao xử lý, Do mình tạo, Do mình phụ trách. Thứ tự khác nhau giữa các quyền. | Xác nhận F04. |
| Vai trò – thiếu VIEW | Tích `PO.CREATE` khi chưa có `PO.VIEW`: chỉ một dòng caption "Vai trò này chưa cấp quyền đọc PO.VIEW." | Xác nhận F03. |
| Vai trò – xác nhận | Dialog: "Thêm 1 và gỡ 0 quyền. Số người dùng được gán vai trò: 2. 2 người dùng tiếp tục được gán vai trò. Quyền từ các vai trò khác không thay đổi." + bảng trước/sau "Chưa cấp quyền → Không phân phạm vi". Không có danh sách người dùng. | Xác nhận F06. |
| Vai trò – nhãn quyền | Có quyền tên "Xác nhận mã giao **(legacy)**" (`SALES_CONTRACT.CONFIRM_PRODUCT`). Tên lấy từ catalog DB. | Mới: F32 / D09. |
| Người dùng – list | 10 cột. Lưới rộng 1.440px trong vùng 1.077px nên phải cuộn ngang ~360px. | Xác nhận F16 (BA chưa duyệt). |
| Người dùng – detail | 5 tab hiện tại chiếm ~545px trên ~1.077px. 7 tab theo D08 vẫn vừa một hàng, không cần cuộn tab. Header chỉ có chip Nhân sự, không có trạng thái tài khoản. | F10, mới F35. |
| Người dùng – quyền hiệu lực | Nằm dưới bảng kho (bảng rỗng vẫn có footer phân trang). Người dùng phải cuộn mới tới. Module xếp theo **mã quyền**: Xuất kho → Tồn kho → Đơn đặt hàng → Đề nghị mua hàng → Danh mục, khác thứ tự module ở editor Vai trò (ảnh 2). Cột "Vai trò nguồn" chỉ ghi "1 vai trò"/"2 vai trò". | Xác nhận F10, F11. Mới F31. |
| Tổ chức – cây | Chọn đơn vị (hoặc mở link `/org-units/5`) làm cây **thu gọn về gốc**, đơn vị đang chọn bị ẩn. Hover tên đơn vị phát sinh lỗi console `TypeError: Cannot read properties of null (reading 'scrollWidth')` từ `OverflowTooltip`. | Mới F29, F30. |
| Tổ chức – chọn cha | Select phẳng 9 lựa chọn, không thụt cấp, không tìm kiếm. Tên dài KD1 làm menu rộng tràn ra ngoài dialog (ảnh 3). Ô Trưởng đơn vị khi chưa chọn hiển thị trống, không phải "Chưa chỉ định". | Xác nhận F17. Mới F34. |
| Hồ sơ chứng từ | Trang luôn ở chế độ sửa. Mục mới thêm nằm **sau** mục đã ngừng dùng `HD`. Mục ngừng dùng vẫn sắp xếp được. Không có chỉ báo "có thay đổi chưa lưu" ngoài nút Lưu sáng. Không có câu giải thích phạm vi áp dụng (ảnh 4). | Xác nhận F23, F24. |
| Chức danh | Mẫu Master List với Switch trạng thái, nhất quán với các danh mục phẳng. | F22, giữ theo D07. |
| Cấu hình quy trình | Bố cục OA4.4 hoạt động như đã nghiệm thu. Khi chưa cấu hình hiện "0 vai trò · 0 người dùng / Chưa cấu hình thành viên". | Giữ (F25). |

## 4. Findings

Ưu tiên: **P1** bắt buộc trong OA5, **P2** nên làm trong OA5, **P3** tùy chọn. Lớp: **S** lỗi tại màn hình, **C** lỗi thuộc Common Component. "UI" = đã xác minh trên giao diện thực tế ở §3.

### D. Vai trò & Phân quyền

| Mã | Hiện trạng → vấn đề → ảnh hưởng | Vị trí | Lớp | Ưu tiên | Đề xuất |
|---|---|---|---|---|---|
| F01 (UI) | Mỗi quyền một hàng 58px, chỉ 6/55 hàng hiển thị. Hành động của cùng đối tượng nằm rải trong module rộng (Danh mục 14 quyền/5 đối tượng). Admin cuộn nhiều và dễ cấp lệch giữa các hành động. | [RoleDetail:285](../../apps/web/src/features/administration/RoleDetail.tsx#L285) | S | P1 | Bảng compact W1 (§5.1). |
| F02 (UI) | Ba trạng thái chỉ dựa vào checkbox. Thiếu scope chỉ báo bằng alert liệt kê mã, không đưa tới hàng. Quyền không yêu cầu scope để trống. | [RoleDetail:304](../../apps/web/src/features/administration/RoleDetail.tsx#L304), [:358](../../apps/web/src/features/administration/RoleDetail.tsx#L358) | S | P1 | Bộ lọc trạng thái có số đếm, hàng thiếu scope nổi bật, điều hướng tới hàng, ghi rõ "Không yêu cầu phạm vi dữ liệu". |
| F03 (UI) | Thiếu VIEW chỉ là caption. | [RoleDetail:340](../../apps/web/src/features/administration/RoleDetail.tsx#L340) | S | P1 | Theo D03: cảnh báo + nút "Cấp quyền xem". Không tự tích, không sao chép scope, không chặn lưu. |
| F04 (UI) | Thứ tự scope không cố định, "Toàn bộ dữ liệu" đứng đầu menu. ✓ tự vẽ, không phải checkbox. | [RoleDetail:362](../../apps/web/src/features/administration/RoleDetail.tsx#L362) | S/C | P1 | Thứ tự hiển thị theo D02, chỉ ở FE. Menu checkbox. Giữ canonical `ALL` và `supportedScopes`. |
| F05 | Thuật ngữ trộn "Data Scope", "Grant", "(OR)", "Không phân phạm vi". | [i18n:14](../../apps/web/src/config/i18n.ts#L14) | C | P1 | Bảng thuật ngữ D01 (§6). |
| F06 (UI) | Dialog xác nhận chỉ có số thành viên, không có danh sách. Câu "Số người dùng được gán" dễ bị đọc là số người chịu ảnh hưởng. | [RoleDetail:223](../../apps/web/src/features/administration/RoleDetail.tsx#L223), [:493](../../apps/web/src/features/administration/RoleDetail.tsx#L493) | S | P1 | W2 (§5.2). |
| F07 | Khi sửa, footer không cho biết đang có bao nhiêu thay đổi. | [RoleDetail:183](../../apps/web/src/features/administration/RoleDetail.tsx#L183) | C | P2 | `footerAside` cho DetailPageLayout (F28). |
| F08 | ADMIN chỉ đọc ✓/· trên toàn bộ 55 hàng. | [RoleDetail:349](../../apps/web/src/features/administration/RoleDetail.tsx#L349) | S | P3 | Giữ hành vi. Trong W1, hàng ADMIN là bảng chỉ đọc cùng bố cục. |
| F09 | Danh sách vai trò hợp lý. | [RolesPage](../../apps/web/src/features/administration/RolesPage.tsx) | — | Giữ | — |
| F32 (UI, mới) | Tên quyền "Xác nhận mã giao (legacy)" lộ thuật ngữ kỹ thuật trong editor. Tên nằm trong catalog DB. | catalog `permissions.name` | — | Cần quyết định | D09. |

### C. Người dùng

| Mã | Hiện trạng → vấn đề → ảnh hưởng | Vị trí | Lớp | Ưu tiên | Đề xuất |
|---|---|---|---|---|---|
| F10 (UI) | Tab "Phạm vi dữ liệu" gộp bảng kho và quyền hiệu lực. Quyền hiệu lực chỉ thấy sau khi cuộn qua bảng kho. Tài khoản lẫn trong Thông tin chung. | [UserDetail:165](../../apps/web/src/features/administration/UserDetail.tsx#L165) | S | P1 | 7 tab theo D08 (W3). |
| F11 (UI) | Quyền hiệu lực không có tóm tắt. Nguồn chỉ ghi "n vai trò". Không phân biệt quyền vẫn hiệu lực nhờ nguồn hợp lệ khác với quyền mà mọi nguồn đều thiếu scope. | [EffectiveAccess:100](../../apps/web/src/features/administration/EffectiveAccess.tsx#L100) | S | P1 | W3 (§5.3). Dùng dữ liệu `grants`/`sources` hiện có, không đổi API. |
| F12 | Khi đang sửa, tab hiển thị bản đã lưu kèm thông báo. Đúng semantics. | [EffectiveAccess:55](../../apps/web/src/features/administration/EffectiveAccess.tsx#L55) | S | P2 | Giữ hành vi. Thông báo đặt đầu tab: "Đang hiển thị quyền đã lưu. Thay đổi chưa lưu chưa có hiệu lực." (D05: không preview). |
| F13 | Gán vai trò bị chặn khi chưa có tài khoản, nhưng thao tác tạo tài khoản nằm chỗ khác. | [UserDetail:174](../../apps/web/src/features/administration/UserDetail.tsx#L174) | S | P2 | Thông báo chặn có link "Đến tab Tài khoản". |
| F14 | Xác nhận lưu User chỉ khi đổi vai trò/kho. Đổi membership (ảnh hưởng ORG_UNIT/ORG_UNIT_TREE) không xác nhận. | [UserDetail:139](../../apps/web/src/features/administration/UserDetail.tsx#L139) | S | P2 | Xác nhận cả khi đổi membership, câu chữ không khẳng định chắc chắn đổi quyền. |
| F15 | Thao tác tài khoản/nhân sự có dialog hậu quả, version, chặn tự thao tác. | [UserAccount](../../apps/web/src/features/administration/UserAccount.tsx) | — | Giữ | Chuyển sang tab Tài khoản. D06: không nhập lại mã. |
| F16 (UI) | Lưới 1.440px trong vùng 1.077px, cuộn ngang. | [UsersPage:62](../../apps/web/src/features/administration/UsersPage.tsx#L62) | S | Chưa duyệt | BA chưa phê duyệt. Giữ nguyên trong OA5. |
| F35 (UI, mới) | Header User chỉ có chip Nhân sự. Trạng thái tài khoản (khóa/vô hiệu) không thấy ở tab khác. | [UserDetail:165](../../apps/web/src/features/administration/UserDetail.tsx#L165) | S | P2 | Thêm chip tài khoản cạnh chip nhân sự. Cần khi tách tab Tài khoản. |

### A–B. Cơ cấu tổ chức, Chức danh

| Mã | Hiện trạng → vấn đề → ảnh hưởng | Vị trí | Lớp | Ưu tiên | Đề xuất |
|---|---|---|---|---|---|
| F17 (UI) | Chọn cha là select phẳng, không thụt cấp, không tìm kiếm. Tên dài tràn khỏi dialog. | [OrgUnitsPage:282](../../apps/web/src/features/administration/OrgUnitsPage.tsx#L282) | S | P1 | MUI `Autocomplete` có sẵn: tìm theo mã/tên, option hiện mã + tên + đường dẫn cha, chữ dài cắt ellipsis + tooltip. Loại chính nó, cây con và đơn vị ngừng hoạt động (trừ giá trị hiện tại) như quy tắc hiện hành. |
| F18 | Xác nhận di chuyển viết theo tương lai, không nói phạm vi ảnh hưởng. | [i18n:154](../../apps/web/src/config/i18n.ts#L154) | S | P1 | Dialog từ cha cũ → cha mới. Hiện số đơn vị con (từ cây đã tải, tin cậy) và số nhân sự đang phân công trong cây con (`memberCount` cộng dồn, tin cậy). Câu: "Người dùng có phạm vi *Đơn vị và cấp dưới* tại các đơn vị cấp trên cũ/mới **có thể** thay đổi quyền xem chứng từ." Không đưa số người dùng bị đổi quyền. |
| F19 | Dòng phụ "n đơn vị con · m nhân sự" lặp trên mọi node. | [OrgUnitsPage:93](../../apps/web/src/features/administration/OrgUnitsPage.tsx#L93) | S | P3 | Tùy chọn. |
| F20 | Panel/tab tự render lỗi, loading bằng Typography. | [OrgUnitsPage:175](../../apps/web/src/features/administration/OrgUnitsPage.tsx#L175), [EffectiveAccess:45](../../apps/web/src/features/administration/EffectiveAccess.tsx#L45) | C | P2 | Dùng `ErrorAlert` + trạng thái loading chung. |
| F21 | Trưởng đơn vị chọn từ thành viên, sau khi tạo. | [OrgUnitsPage:288](../../apps/web/src/features/administration/OrgUnitsPage.tsx#L288) | — | Giữ | — |
| F22 | Chức danh dùng Switch trên lưới. | [JobTitlesPage:80](../../apps/web/src/features/administration/JobTitlesPage.tsx#L80) | — | Giữ (D07) | Ghi quy ước vào FRONTEND.md. |
| F29 (UI, mới) | Chọn đơn vị hoặc mở deep link làm cây thu gọn về gốc, đơn vị đang chọn bị ẩn. Admin mất ngữ cảnh mỗi lần chọn. | [OrgUnitsPage](../../apps/web/src/features/administration/OrgUnitsPage.tsx) (state `expanded` khởi tạo rỗng) | S | P1 | Giữ trạng thái mở khi đổi đơn vị. Tự mở đường dẫn tới đơn vị đang chọn và cuộn tới node. |
| F30 (UI, mới) | Hover tên đơn vị phát sinh `TypeError` trong console: `onOpen` đọc `event.currentTarget` sau `enterDelay`, lúc đó đã là null. Tooltip tên dài không hoạt động. | [OrgUnitsPage](../../apps/web/src/features/administration/OrgUnitsPage.tsx) `OverflowTooltip` | S | P1 | Giữ ref tới phần tử thay vì đọc `currentTarget` trong callback trễ. Lỗi kỹ thuật nhỏ, không phải nghiệp vụ/bảo mật. |
| F34 (UI, mới) | Ô Trưởng đơn vị trống khi chưa chỉ định. | [OrgUnitsPage:288](../../apps/web/src/features/administration/OrgUnitsPage.tsx#L288) | S | P3 | Hiển thị "Chưa chỉ định" (`displayEmpty`). |

### E–F. Cấu hình quy trình, Cấu hình hồ sơ chứng từ

| Mã | Hiện trạng → vấn đề → ảnh hưởng | Vị trí | Lớp | Ưu tiên | Đề xuất |
|---|---|---|---|---|---|
| F23 (UI) | Lưu không xác nhận, không giải thích phạm vi áp dụng. Không có chỉ báo thay đổi chưa lưu. | [DossierConfigurationPage:62](../../apps/web/src/features/document-dossier/DossierConfigurationPage.tsx#L62), [dossier-snapshot:19](../../apps/api/src/modules/document-dossier/dossier-snapshot.ts#L19) | S | P1 | Dòng giải thích cố định theo D04. Dialog xác nhận: thêm/gỡ/đổi thứ tự. Footer có "Có n thay đổi chưa lưu". |
| F24 (UI) | Tự viết DiscardDialog/beforeunload. Mục mới thêm nằm sau mục ngừng dùng. Mục ngừng dùng vẫn sắp xếp được, chỉ có chip nhạt. | [DossierConfigurationPage:149](../../apps/web/src/features/document-dossier/DossierConfigurationPage.tsx#L149) | C/S | P2 | Dùng `RouteDiscardGuard`. Hàng ngừng dùng có cảnh báo "Loại hồ sơ đã ngừng sử dụng, nên gỡ khỏi cấu hình". Không tự gỡ. |
| F25 | Cấu hình quy trình OA4.4: giữ thiết kế đã nghiệm thu. Chuỗi tiếng Việt hardcode. | [WorkflowConfigurationPage:59](../../apps/web/src/features/workflow/WorkflowConfigurationPage.tsx#L59) | — | Giữ / OA7 | Không mở lại. i18n thuộc OA7. |

### G. Common UI

| Mã | Vấn đề | Lớp | Ưu tiên | Đề xuất |
|---|---|---|---|---|
| F26 | Thiếu bố cục xác nhận có tác động thống nhất. | C | P1 | `ImpactConfirmDialog` **chỉ chuẩn hóa bố cục** trên FormDialog: tiêu đề, đối tượng, dòng tóm tắt (số đếm), các khối nội dung do feature truyền vào (bảng/danh sách thu gọn), ghi chú, nút. Feature tính và diễn giải tác động. Không có registry, rule engine hay API mới. |
| F27 | `ScopeChips`/`PermissionLabel` nằm trong feature. | C | P3 | Giữ. Thêm helper sắp xếp scope (D02) cạnh `ScopeChips`. |
| F28 | DetailPageLayout không có `footerAside`. | C | P2 | Thêm prop giống FormDialog. |
| F31 (UI, mới) | Quyền hiệu lực xếp module theo mã quyền, khác thứ tự module của editor Vai trò. | C/S | P1 | Một thứ tự module dùng chung (theo `roles.modules`) cho Role editor, Quyền hiệu lực và dialog diff. |
| F33 | Lỗi (thiếu scope) không đánh dấu tab Phân quyền khi người dùng đang ở tab khác, chỉ đánh dấu sau khi bấm Lưu. | C | P3 | `DetailTabs.invalid` đã có, giữ hành vi hiện tại. |

**Lỗi nghiệp vụ/bảo mật:** không phát hiện. F30 là lỗi kỹ thuật UI (exception console, không mất dữ liệu).

## 5. Thiết kế đích

### 5.1 W1 — Role Permission Editor (bảng compact)

Nguyên tắc: **một bảng**, hai cột chính Quyền | Phạm vi dữ liệu. Một cấp accordion theo module, đối tượng là **hàng nhóm** trong bảng (không card, không accordion lồng). Hàng quyền cao ~36px: tên quyền + mã kỹ thuật cùng dòng (mã monospace nhỏ, màu phụ). Không thêm chữ "Đã cấp", checkbox đã thể hiện trạng thái.

Ước tính ở 1366×768: toolbar còn ~72px (gộp alert vào dòng bộ lọc), vùng bảng ~400px → khoảng **10–11 hàng** hiển thị, so với 6 hiện tại. Hàng nhóm đối tượng ~28px.

```
┌ Phân quyền ──────────────────────────────────────────────────────────────────────┐
│ [🔍 Tên quyền hoặc mã…   ]  (Tất cả 55)(Đã cấp 12)(⚠ Thiếu phạm vi 1)(Chưa cấp 43)  │ sticky
│ ⚠ 1 quyền chưa chọn phạm vi dữ liệu.  [Đến quyền tiếp theo ↓]      Mở tất cả · Đóng │
├──────────────────────────────────────────────────────────────────────────────────┤
│ ▾ Đề nghị mua hàng                                      2/7  · ⚠ 1               │
│   Quyền                                         │ Phạm vi dữ liệu                 │
│   ─ Đề nghị mua hàng (PR) ─────────────────────┼─────────────────────────────────│
│   ☑ Xem đề nghị mua hàng           PR.VIEW      │ Do mình tạo, Được giao xử lý, … ▾│
│   ☑ Tạo đề nghị mua hàng           PR.CREATE    │ Do mình tạo, Do mình phụ trách ▾│
│ ▌ ☑ Duyệt đề nghị mua hàng         PR.APPROVE   │ ⚠ Chọn phạm vi dữ liệu        ▾│  ← nền vàng nhạt, viền trái cảnh báo
│   ☐ Tiếp nhận đề nghị mua hàng     PR.RECEIVE   │                                  │
│   ☐ Cấu hình quy trình PR          PR.CONFIGURE │ 🔒 Chỉ vai trò hệ thống ADMIN    │  ← checkbox khóa, chữ phụ
│ ▾ Danh mục                                              4/14                     │
│   ─ Hàng hóa ──────────────────────────────────┼─────────────────────────────────│
│   ☑ Xem hàng hóa và danh mục mua hàng PRODUCT.VIEW │ Không yêu cầu phạm vi dữ liệu │  ← chữ nghiêng màu phụ
│   ☐ Tạo hàng hóa                   PRODUCT.CREATE  │                               │
│   ─ Kho ──── …                                                                    │
│ ▾ Xuất kho                                              2/8                      │
│   ☑ Tạo đề nghị xuất kho           GIR.CREATE   │ Không yêu cầu phạm vi dữ liệu    │
│   ☐ Tạo đơn mua hàng               PO.CREATE    │                                  │
│     ⚠ Vai trò chưa có quyền Xem đơn mua hàng. [Cấp quyền xem]                    │  ← dòng phụ khi D03
└──────────────────────────────────────────────────────────────────────────────────┘
```

- **Trạng thái:** chưa cấp = checkbox trống, cột phạm vi trống. Đã cấp = checkbox tích + chip/select phạm vi. **Thiếu phạm vi** = hàng nền cảnh báo + viền trái + chữ "Chọn phạm vi dữ liệu" trong ô select. **Khóa hệ thống** = checkbox disabled + 🔒 "Chỉ vai trò hệ thống ADMIN".
- **Không yêu cầu phạm vi vs Toàn bộ dữ liệu:** quyền có `supportedScopes` rỗng hiện chữ nghiêng "Không yêu cầu phạm vi dữ liệu", không có select. "Toàn bộ dữ liệu" là một chip phạm vi như các chip khác.
- **Đối tượng:** nhóm theo tiền tố mã (`PR`, `PRODUCT`, `WAREHOUSE`…). Hàng nhóm chỉ hiện khi module có từ 2 đối tượng trở lên (ví dụ Danh mục, Xuất kho có GIR/GI). Tên đối tượng lấy từ i18n FE, không đổi catalog.
- **Điều hướng:** "Đến quyền tiếp theo" cuộn và focus select của hàng thiếu phạm vi kế tiếp. Bấm Lưu khi còn thiếu cũng nhảy tới hàng đầu tiên. Bộ lọc dạng chip có số đếm thay cho switch "Chỉ hiển thị quyền đã chọn".
- **Menu phạm vi:** checkbox, thứ tự D02, chỉ liệt kê `supportedScopes` của quyền đó. Chọn "Toàn bộ dữ liệu" thay thế các mục khác (canonical `ALL`), có chú thích trong menu.
- **D03:** dòng phụ cảnh báo thiếu quyền Xem cùng vai trò, nút "Cấp quyền xem" chỉ tích VIEW. Nếu VIEW cần scope, hàng VIEW chuyển sang trạng thái thiếu phạm vi để admin tự chọn.
- **Không làm:** áp phạm vi hàng loạt.
- **Chế độ xem/ADMIN:** cùng bảng, checkbox chỉ đọc giữ màu, chip phạm vi chỉ đọc.

Vì sao tốt hơn: gấp đôi số hàng nhìn thấy, quyền cùng đối tượng đứng cạnh nhau, trạng thái đọc được ngay từ hàng, lỗi dẫn tới đúng chỗ, và không đổi payload hay semantics.

### 5.2 W2 — Xác nhận lưu Role (ImpactConfirmDialog)

```
┌ Xác nhận lưu vai trò ─────────────────────────────────────────────────────────┐
│ SALES · Sales                                                                 │
│ Cấp thêm 2 quyền · Thu hồi 1 quyền · Đổi phạm vi 1 quyền                      │
│ ▾ Thay đổi phân quyền (4)                                                     │
│   Quyền                         Trước                    Sau                  │
│   Đề nghị mua hàng · Duyệt      Chưa cấp                 Được giao xử lý  (+) │
│   Đơn đặt hàng · Tạo            Chưa cấp                 Không yêu cầu PVDL(+)│
│   Đề nghị mua hàng · Xem        Do mình tạo              Toàn bộ dữ liệu  (~) │
│   Khách hàng · Tạo              Không yêu cầu PVDL       Chưa cấp         (−) │
│ ▾ Người dùng được gán vai trò này (sau khi lưu: 3)                            │
│   + Được thêm (1):  NV006 · Đỗ Quang Huy                                      │
│   − Bị gỡ (1):      NV003 · Lê Hoàng Cường                                    │
│     Giữ nguyên (2): NV001 · Nguyễn Văn An, NV002 · Trần Thị Bình  [xem thêm]   │
│ ⓘ Thay đổi áp dụng từ thao tác tiếp theo của người dùng. Quyền nhận từ các   │
│   vai trò khác của họ không thay đổi, nên quyền hiệu lực thực tế có thể giữ   │
│   nguyên với một số người.                                                    │
│ (Vai trò đang ngừng hoạt động: thay đổi chưa cấp quyền cho ai cho tới khi    │
│   kích hoạt lại.)                                                             │
│                                                      [Quay lại] [Lưu vai trò] │
└───────────────────────────────────────────────────────────────────────────────┘
```

- Danh sách là **thành viên vai trò**, không gọi là "người chịu ảnh hưởng" hay "người mất quyền". Dữ liệu từ `users` của draft, không gọi API mới.
- Danh sách dài thu gọn sau 5 dòng, mở rộng tại chỗ (cuộn trong dialog).
- Hàng diff nhóm theo thứ tự module chung (F31). Thu hồi tô màu lỗi, cấp thêm màu thành công, đổi phạm vi màu trung tính, kèm ký hiệu (+/−/~) để không phụ thuộc màu.
- Chỉ đổi thành viên (không đổi quyền): ẩn khối diff, vẫn hiện danh sách thêm/gỡ.

### 5.3 W3 — User Detail, 7 tab

```
[←] Người dùng NV001 (Đang làm việc) (Tài khoản: Hoạt động)
    Nguyễn Văn An
Thông tin chung | Tài khoản | Tổ chức | Vai trò | Kho | Quyền hiệu lực | Lịch sử
```

- **Thông tin chung:** hồ sơ nhân sự. **Tài khoản:** AccountPanel hiện có (tạo, reset, vô hiệu hóa, mở khóa). **Tổ chức:** membership. **Vai trò:** danh sách vai trò, thông báo khi chưa có tài khoản kèm link sang tab Tài khoản. **Kho:** danh sách kho được cấp. **Lịch sử:** như hiện tại. 7 tab vừa một hàng ở 1366 (đo: 5 tab hiện tại ~545px/1.077px).

Tab **Quyền hiệu lực** (chỉ đọc):

```
ⓘ Đang hiển thị quyền đã lưu. Thay đổi chưa lưu ở tab Vai trò/Kho/Tổ chức chưa có hiệu lực.   (chỉ khi đang sửa)
┌───────────────────────────────────────────────────────────────────────────────┐
│ 23 quyền hiệu lực · 2 vai trò đang áp dụng: PM · PM phụ trách, PURCHASING · Mua hàng│
│ ⚠ 1 quyền có nguồn cấp thiếu phạm vi                                           │
└───────────────────────────────────────────────────────────────────────────────┘
[🔍 …]  (Tất cả)(Có phạm vi dữ liệu)(⚠ Nguồn cấp thiếu phạm vi)
▾ Đề nghị mua hàng
  Quyền                         Phạm vi hiệu lực                 Nguồn cấp
  Xem đề nghị mua hàng PR.VIEW  Toàn bộ dữ liệu                  PM · PURCHASING           ▸
  Duyệt đề nghị mua hàng …      Được giao xử lý                  PM ✓ · SALES_HEAD ⚠       ▸   ← còn hiệu lực nhờ nguồn khác
  Tiếp nhận đề nghị …           ⚠ Không có nguồn cấp hợp lệ      PURCHASING ⚠              ▸   ← mọi nguồn thiếu scope
  Tạo đơn mua hàng PO.CREATE    Không yêu cầu phạm vi dữ liệu    PURCHASING
```

- Cột **Nguồn cấp** hiện mã vai trò (tooltip tên), tối đa 3 + "+n". Nguồn thiếu scope có ⚠.
- **Phân biệt:** quyền có ít nhất một nguồn hợp lệ hiện phạm vi hiệu lực bình thường, các nguồn thiếu scope chỉ đánh dấu ⚠ ở cột Nguồn. Quyền mà mọi nguồn đều thiếu scope (theo OA3 là không có hiệu lực) hiện "⚠ Không có nguồn cấp hợp lệ" ở cột phạm vi. Điều kiện suy ra từ `grants[code]` (rỗng) và `sources[code]`, giữ nguyên semantics OA3. API hiện tại đã trả trường hợp này dưới dạng `grants[code] = []`, nên UI hiện đang hiển thị "Thiếu cấu hình phạm vi" ([EffectiveAccess:98](../../apps/web/src/features/administration/EffectiveAccess.tsx#L98)).
- Mở hàng: phạm vi từng vai trò và cây đơn vị như hiện tại.
- Module theo thứ tự chung (F31).
- Không dùng chung bố cục với W1: W1 để cấu hình, W3 để chẩn đoán.

### 5.4 Cơ cấu tổ chức

- Chọn đơn vị cha (F17):

```
Đơn vị cha *  [🔍 Nhập mã hoặc tên…                         ▾]
 ┌──────────────────────────────────────────────────────────┐
 │ — Đơn vị gốc —                                            │
 │ CTY · Công ty Cổ phần Thiết bị Công nghiệp Miền Bắc       │
 │ KD · Khối Kinh doanh                    CTY                │
 │ KD1 · Phòng Kinh doanh Dự án Hạ tầng…   CTY › KD           │
 │ KD2 · Phòng Kinh doanh 2                CTY › KD           │
 │ MH · Phòng Mua hàng                     CTY                │
 └──────────────────────────────────────────────────────────┘
```

  Popup không rộng hơn ô nhập. Tên dài cắt ellipsis + tooltip. Sắp theo thứ tự cây. Loại chính nó + cây con + đơn vị ngừng hoạt động (giữ giá trị hiện tại nếu đang là ngừng).
- Xác nhận di chuyển (F18) qua ImpactConfirmDialog: "KD2A · Nhóm KD 2A: từ CTY › KD › KD2 sang CTY › MH. Di chuyển kèm 0 đơn vị con và 1 nhân sự đang phân công." Ghi chú: "Người dùng có phạm vi *Đơn vị và cấp dưới* tại đơn vị cấp trên cũ hoặc mới có thể thay đổi quyền xem chứng từ thuộc nhánh này."
- Cây giữ trạng thái mở và tự mở tới đơn vị đang chọn (F29). Sửa tooltip (F30).

### 5.5 Cấu hình hồ sơ chứng từ

- Dòng cố định trên bảng (D04): "Cấu hình áp dụng cho chứng từ khởi tạo hồ sơ sau khi lưu. Chứng từ đã khởi tạo hồ sơ giữ nguyên danh sách hiện có."
- Lưu mở ImpactConfirmDialog: thêm (danh sách), gỡ (danh sách), "Thứ tự thay đổi" nếu có, cùng ghi chú D04.
- Footer: "Có thay đổi chưa lưu". Hàng ngừng dùng có cảnh báo (F24). Dùng `RouteDiscardGuard`.

## 6. Quyết định BA

| Mã | Quyết định (BA đã duyệt) |
|---|---|
| D01 | Chấp nhận bảng thuật ngữ dưới đây, dùng **"Không yêu cầu phạm vi dữ liệu"** thay "Áp dụng chung". |
| D02 | Thứ tự hiển thị scope: Do mình tạo → Được giao xử lý → Do mình phụ trách → Kho được cấp → Đơn vị tham gia → Đơn vị và cấp dưới → Toàn bộ dữ liệu. Đây là **thứ tự hiển thị cố định**, không ngụ ý quan hệ bao hàm. |
| D03 | Cảnh báo khi thiếu quyền Xem trong cùng vai trò. Cho phép cấp quyền Xem chủ động. Không tự tích, không sao chép scope, không chặn lưu vì thiếu VIEW. |
| D04 | Cấu hình hồ sơ áp dụng khi chứng từ khởi tạo snapshot sau thời điểm lưu. Snapshot đã tồn tại giữ nguyên. |
| D05 | Không bổ sung API preview quyền hiệu lực. |
| D06 | Không yêu cầu nhập lại mã khi vô hiệu hóa tài khoản/ngừng nhân sự. |
| D07 | Switch cho danh mục phẳng. Nút thao tác trong detail cho đối tượng có trang chi tiết. |
| D08 | User Detail 7 tab: Thông tin chung / Tài khoản / Tổ chức / Vai trò / Kho / Quyền hiệu lực / Lịch sử. |

Bảng thuật ngữ (D01):

| Khái niệm | VI | EN |
|---|---|---|
| Permission | Quyền | Permission |
| Grant | Cấp quyền / quyền đã cấp / nguồn cấp | Grant |
| Data Scope | Phạm vi dữ liệu | Data scope |
| Effective Access | Quyền hiệu lực | Effective access |
| Thiếu scope | Thiếu phạm vi dữ liệu | Missing scope |
| Không có scope | Không yêu cầu phạm vi dữ liệu | No data scope required |
| Union | "Dữ liệu chỉ cần thuộc một trong các phạm vi đã chọn." | "Data needs to match only one selected scope." |

**Quyết định mới cần BA:**

| Mã | Câu hỏi | Đề xuất |
|---|---|---|
| D09 | Tên quyền "Xác nhận mã giao (legacy)" (`SALES_CONTRACT.CONFIRM_PRODUCT`) nằm trong catalog DB. Đổi tên là thay đổi dữ liệu catalog (migration), ngoài ràng buộc OA5. | Giữ nguyên trong OA5. Ghi vào OA6 (thuộc HĐ) hoặc OA7 để đổi tên/loại bỏ khi rà quyền legacy. |
| D10 | Tên đối tượng trong W1 (hàng nhóm "Hàng hóa", "Kho", "Đề nghị xuất kho"…) do FE ánh xạ từ tiền tố mã quyền, không thêm cột catalog. | Chấp nhận: thêm khóa i18n, test đảm bảo mọi tiền tố trong catalog có nhãn (thiếu nhãn thì hiện mã). |

## 7. Phân loại phạm vi

- **Bắt buộc OA5:** F01, F02, F03, F04, F05, F06, F10, F11, F17, F18, F23, F26, F29, F30, F31.
- **Nên làm trong OA5:** F07/F28, F12 (câu chữ), F13, F14, F20, F24, F35.
- **Tùy chọn:** F08, F19, F27, F33, F34.
- **Giữ nguyên:** F09, F15, F21, F22 (D07), F25 (OA4.4).
- **Chưa duyệt / không làm trong OA5:** F16. Áp phạm vi hàng loạt. API preview (D05).
- **Ngoài phạm vi:** đổi tên quyền catalog (D09), i18n Cấu hình quy trình và technical debt (OA7), bố cục HĐ (OA6), lịch sử cấu hình hồ sơ (cần API), mọi thay đổi API/schema/permission/RBAC/Data Scope/Eligibility.

## 8. Checkpoint OA5.1–OA5.5

| CP | Nội dung | Phụ thuộc | Acceptance criteria |
|---|---|---|---|
| OA5.1 Common & thuật ngữ | F05 (D01), F26 ImpactConfirmDialog (chỉ bố cục), F28 `footerAside`, F20, helper thứ tự scope (D02), thứ tự module chung (F31) | — | Chuỗi VI khu quản trị không còn "Grant", "Data Scope", "(OR)", "Không phân phạm vi". Scope hiển thị cùng thứ tự ở mọi nơi. Module cùng thứ tự ở Role editor, Quyền hiệu lực, dialog diff. ImpactConfirmDialog có test component (tóm tắt, khối thu gọn, pending, đóng). Không đổi API. |
| OA5.2 Role editor & xác nhận | W1 (F01–F04, F08), W2 (F06), F07, D03, D10 | OA5.1 | Bảng compact một cấp accordion. Ở 1366×768 thấy ≥10 hàng quyền. Bộ lọc 4 trạng thái có số đếm đúng. Điều hướng tới hàng thiếu phạm vi kế tiếp, Lưu khi thiếu thì focus hàng đầu tiên. "Không yêu cầu phạm vi dữ liệu" khác "Toàn bộ dữ liệu". Quyền ADMIN-only khóa. Cấp quyền Xem không tự tích/không sao chép scope. W2 hiện số cấp/thu hồi/đổi phạm vi, bảng trước/sau, danh sách thành viên thêm/gỡ/giữ, không gọi là người chịu ảnh hưởng. Payload PUT/POST không đổi. |
| OA5.3 User detail | W3: 7 tab (D08), Quyền hiệu lực (F11, F12), F13, F14, F35 | OA5.1 | 7 tab vừa một hàng ở 1366. Tab Tài khoản giữ đủ thao tác và dialog hiện có. Tóm tắt số quyền, vai trò, nguồn thiếu phạm vi đúng với dữ liệu API. Nguồn hiện mã vai trò. Phân biệt "còn hiệu lực nhờ nguồn khác" và "không có nguồn cấp hợp lệ" theo semantics OA3. Không hiển thị quyền chưa lưu như đã hiệu lực. Không đổi API. |
| OA5.4 Tổ chức & hồ sơ | F17, F18, F29, F30, F23, F24 (+ F34 nếu làm) | OA5.1 | Chọn cha bằng tìm kiếm, có đường dẫn, loại chính nó/cây con/ngừng hoạt động. Xác nhận di chuyển có cha cũ → mới, số đơn vị con và nhân sự lấy từ dữ liệu cây, câu chữ "có thể". Cây giữ trạng thái mở và hiện đơn vị đang chọn khi deep link. Không còn lỗi console khi hover. Hồ sơ: dòng D04, xác nhận lưu, chỉ báo chưa lưu, dùng guard chung. |
| OA5.5 UAT & đóng | Ảnh UAT (ngân sách riêng), cập nhật FRONTEND.md (D07, ImpactConfirmDialog, thứ tự scope), runbook BA review | OA5.2–5.4 | BA duyệt UAT. Full regression API/Web xanh. |

## 9. Kế hoạch kiểm thử và UAT

- **Component (Vitest) theo checkpoint:** nhóm đối tượng theo tiền tố + nhãn D10, số đếm bộ lọc, điều hướng hàng thiếu phạm vi, thứ tự D02, `ALL` thay thế, "Cấp quyền xem" (không tự tích, không sao chép scope), dữ liệu W2 (thêm/gỡ/giữ), phân loại nguồn W3, Autocomplete cha loại subtree, cây tự mở tới đơn vị chọn, dialog D04. Test hiện có chỉ đổi nhãn, giữ assertion payload.
- **API:** không đổi contract, chạy suite hiện có ở OA5.5.
- **Chromium 1366×768 trên `mini_erp_test`:** dùng lại cách chạy ở §3. Không chạy cùng lúc với regression API (regression tạo lại schema Test).
- **Kịch bản UAT tối thiểu:**
  1. Cấp `PR.APPROVE` không chọn phạm vi → Lưu → được đưa tới hàng → chọn phạm vi → dialog W2 đúng số đếm và thành viên.
  2. Cấp `PO.CREATE` khi thiếu `PO.VIEW` → cảnh báo → "Cấp quyền xem" → VIEW tích, phạm vi để admin chọn nếu cần.
  3. Thêm và gỡ thành viên trong cùng lần lưu → W2 tách thêm/gỡ/giữ.
  4. User có hai vai trò, một vai trò thiếu phạm vi → Quyền hiệu lực phân biệt đúng hai trường hợp.
  5. Di chuyển đơn vị có con → chọn cha bằng tìm kiếm → xác nhận → cây giữ ngữ cảnh.
  6. Cấu hình hồ sơ: thêm, đổi thứ tự, gỡ mục ngừng dùng → xác nhận nêu D04.
  7. ADMIN chỉ đọc. Không tự sửa vai trò/tài khoản của chính mình.

## 10. Quyết định cuối của BA (nghiệm thu OA5.0)

- **D01–D08:** giữ nguyên như §6.
- **D09:** giữ nguyên tên quyền có nhãn legacy trong catalog. Rà soát chuyển sang **OA6** cùng nghiệp vụ HĐ.
- **D10:** chấp nhận. Frontend ánh xạ đối tượng theo tiền tố mã quyền qua i18n, có fallback (hiện mã khi thiếu nhãn) và test độ bao phủ mọi tiền tố trong catalog.
- **F14, F34, F35:** nâng thành **bắt buộc** OA5. F14 và F35 thuộc OA5.3, F34 thuộc OA5.4.
- **Bộ lọc W1:** "Đã cấp" bao gồm cả quyền thiếu phạm vi. "Thiếu phạm vi" là tập con của "Đã cấp".
- **Điều hướng tới quyền lỗi:** tự mở accordion module chứa hàng. Nếu bộ lọc/tìm kiếm đang che hàng thì chuyển về trạng thái hiện được hàng (bỏ từ khóa hoặc chuyển bộ lọc sang "Thiếu phạm vi") trước khi cuộn và focus.
- **Chiều cao hàng W1:** mục tiêu ~36px chỉ là ước tính. Không ép chiều cao nếu làm giảm khả năng đọc (tên dài, chip phạm vi xuống dòng). Tiêu chí OA5.2 "≥10 hàng" đổi thành "tăng rõ số hàng nhìn thấy so với 6 hàng hiện tại, không cắt chữ".
- **Dialog lưu vai trò:** nếu chỉ đổi tên/mô tả thì không hiện khối diff phân quyền và khối thành viên.
- **Số quyền hiệu lực (W3):** loại trừ quyền không có nguồn cấp hợp lệ (mọi nguồn đều thiếu phạm vi). Các quyền này được đếm riêng trong cảnh báo.
- **OA5.5:** bổ sung UAT bằng tài khoản có quyền hạn chế (không phải ADMIN).

**OA5.0 đóng.** Triển khai tiếp tại [OA5.1](oa5.1-common-admin-ui.md).
