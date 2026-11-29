# OA5.2 — Vai trò & Phân quyền (W1, W2)

**Trạng thái: BA ACCEPTED** (Minor Revision §7 và D11 §8 đã duyệt). Nhánh `feat/admin-ux-refinement`. OA5.0 (`70d0c99`) và OA5.1 (`6be330e`) đã commit theo nghiệm thu BA. OA5.2 **chưa commit**. Các mục §1–§5 là bản BA Review đầu; §7 ghi thay đổi của Minor Revision và hạng mục còn chờ quyết định, có hiệu lực cao hơn nếu khác nhau.

Căn cứ: [OA5.0](oa5.0-current-state-review.md) §5.1, §5.2, §8, §10 · [OA5.1](oa5.1-common-admin-ui.md).

Không đổi API, schema, migration, catalog quyền, RBAC, Data Scope, Workflow Eligibility hay payload mutation. Không mở rộng sang OA5.3–OA5.5.

## 1. Đối chiếu acceptance criteria

| Tiêu chí | Kết quả | Bằng chứng |
|---|---|---|
| Một cấp accordion theo module. Đối tượng là hàng nhóm, không accordion lồng | Đạt | Test `lists modules, objects and actions…` (0 accordion lồng). Ảnh 1. |
| Ánh xạ đối tượng qua i18n (D10), fallback, bao phủ catalog | Đạt | `permission-objects.ts` + `roles.objects` VI/EN. Test quét mọi mã quyền trong migration (55 mã): mọi tiền tố có nhãn VI/EN, mọi thao tác có thứ tự. Đối tượng lạ hiện mã, không bị bỏ. |
| Thao tác theo trình tự nghiệp vụ | Đạt | Xem → Tạo → Sửa → … → Duyệt → Tiếp nhận → … → Cấu hình (`ACTION_ORDER`). Ví dụ PR: Xem, Tạo, Quản lý hồ sơ, Phê duyệt, Tiếp nhận, Phân công lại, Cấu hình. |
| Hàng ~36px, ≥10 hàng ở 1366×768 | Đạt | Chromium/Test: 55/55 hàng cao 36px. **10 hàng** nhìn thấy trọn vẹn ở 1366×768 (trước: 6), **16 hàng** ở 1920×1080, đo từ đáy header tới đáy vùng cuộn (đính chính ở §7.3). Không cắt chữ, không cuộn ngang. Hàng có cảnh báo thiếu quyền Xem cao hơn để không cắt chữ (§10). |
| Tên quyền chính, mã kỹ thuật phụ | Đạt | Tên `body2`, mã `caption` monospace màu phụ cùng dòng. |
| Hai cột Quyền / Phạm vi dữ liệu | Đạt | Tỷ lệ 11:9. Nhãn "Phạm vi dữ liệu" (kèm ⓘ giải thích OR) nằm trên hàng tiêu đề module, thẳng cột phạm vi. |
| Tìm theo tên và mã | Đạt | Test `po.c` → PO.CREATE, `kho` → WAREHOUSE.VIEW. |
| Bộ lọc Tất cả / Đã cấp / Thiếu phạm vi dữ liệu / Chưa cấp, Đã cấp gồm thiếu phạm vi | Đạt | Chip có số đếm (`aria-pressed`). Test: Đã cấp 3 gồm PR.APPROVE đang thiếu phạm vi. |
| Số đã chọn, số thiếu phạm vi, điều hướng tới quyền lỗi | Đạt | Số trên chip và trên tiêu đề module ("1 thiếu phạm vi"). Nút "Đến quyền thiếu phạm vi" lần lượt qua từng quyền lỗi. |
| Điều hướng tự mở module, gỡ tìm kiếm/bộ lọc đang che | Đạt | Test và Chromium: module đóng + bộ lọc "Chưa cấp" + từ khóa "kho" → bộ lọc chuyển "Thiếu phạm vi dữ liệu", xóa từ khóa, mở module, cuộn và focus ô phạm vi của PR.APPROVE. Bấm Lưu khi còn thiếu cũng nhảy tới quyền đầu tiên. |
| Phân biệt chưa cấp / không yêu cầu phạm vi / Toàn bộ dữ liệu | Đạt | Chưa cấp: checkbox trống, ô phạm vi trống. Không yêu cầu: chữ nghiêng "Không yêu cầu phạm vi dữ liệu". Toàn bộ: chip "Toàn bộ dữ liệu". Thiếu: nền + viền trái cảnh báo, ô chọn "Chọn phạm vi dữ liệu" viền đỏ. Khóa hệ thống: 🔒 "Chỉ dành cho vai trò hệ thống ADMIN". |
| Thứ tự phạm vi OA5.1, canonical ALL | Đạt | Menu theo `sortScopes`, chỉ các scope thuộc `supportedScopes`. Chọn Toàn bộ bỏ các scope khác, chọn scope khác bỏ ALL. Dòng chú thích trong menu. Test payload `['ALL']`. |
| D03: cảnh báo thiếu Xem, Cấp quyền xem chủ động | Đạt | Dòng phụ "Vai trò này chưa có quyền xem PO.VIEW." + nút "Cấp quyền xem". Chỉ tích VIEW, không chọn phạm vi, không thêm điều kiện chặn lưu. |
| Không áp phạm vi hàng loạt | Đạt | Không có thao tác này. |
| Toolbar gọn, mở/đóng tất cả, giữ trạng thái khi chuyển tab/bộ lọc | Đạt | Toolbar 52px (trước 120px): ô tìm, 4 chip, nút điều hướng lỗi, mở/đóng tất cả trên một hàng. Trạng thái tìm/lọc/mở module giữ ở trang (`PermissionView`). Test chuyển tab giữ bộ lọc, từ khóa và bản nháp. |
| W2 dùng ImpactConfirmDialog | Đạt | `RoleSaveConfirm`. Ảnh 2. |
| Số cấp thêm / thu hồi / đổi phạm vi, không đếm trùng | Đạt | `permissionChanges` phân loại loại trừ nhau. Test 1 cấp + 1 thu hồi + 1 đổi phạm vi. Quyền mới cấp chỉ là "Cấp thêm". |
| Chi tiết trước/sau | Đạt | Bảng Quyền / Thay đổi (+ − ~ kèm chữ) / Trước / Sau, theo thứ tự module → đối tượng → thao tác. |
| Thành viên: thêm / gỡ / giữ nguyên | Đạt | Khối "Thành viên vai trò sau khi lưu (n)": mở sẵn khi thành viên đổi, thu gọn khi chỉ đổi quyền. |
| Không gọi là người bị ảnh hưởng | Đạt | Ghi chú: "Danh sách trên là thành viên của vai trò, không phải số người thay đổi quyền hiệu lực: quyền nhận từ các vai trò khác của họ không thay đổi." Vai trò ngừng hoạt động có ghi chú riêng. |
| Chỉ đổi tên/mô tả | Đạt | Lưu trực tiếp, không dialog, không khối diff/thành viên (OA5.0 §10). Test hiện có giữ nguyên. |
| `footerAside` tóm tắt thay đổi chưa lưu | Đạt | "Chưa lưu: Cấp thêm 2 quyền · Thu hồi 1 quyền · Đổi phạm vi dữ liệu 1 quyền · Thêm 2 thành viên · Gỡ 1 thành viên". Thêm "Thông tin chung" khi đổi tên/mô tả. |
| Giữ dirty guard, validation, lỗi API, bảo vệ vai trò hệ thống | Đạt | Test cũ giữ nguyên: FE-VALIDATION-001, xung đột version, mã trùng, sao chép, tự gỡ mình, ADMIN chỉ đọc, ADMIN-only khóa. Mới: lưu lỗi 500 giữ phạm vi đã chọn, Hủy xác nhận giữ bản nháp. |

## 2. File thay đổi

| File | Nội dung |
|---|---|
| `apps/web/src/features/administration/permission-objects.ts` (mới) | Thứ tự đối tượng/thao tác, `groupCatalog`, `displayOrder`, `viewOf` |
| `apps/web/src/features/administration/PermissionEditor.tsx` (mới) | Bảng phân quyền W1 |
| `apps/web/src/features/administration/RoleSaveConfirm.tsx` (mới) | Diff quyền/thành viên, tóm tắt, dialog W2 |
| `apps/web/src/features/administration/RoleDetail.tsx` | Dùng W1/W2, `footerAside`, nhảy tới quyền lỗi khi Lưu. Bỏ editor/diff/impact cũ. |
| `apps/web/src/config/i18n.ts` | Thêm `roles.objects`, bộ lọc, tóm tắt, W2 (VI/EN). Bỏ khóa không còn dùng (`roles.impact`, `onlySelected`, `totalSelected`, `selectedCount`, `confirm*`, `scope.confirm`, `assignedUsers`, `affected`, `requiredPermissions`). |
| `apps/web/src/shared/components/DetailPageLayout.tsx` | Footer giữ một cấu trúc dù có hay không `footerAside` (xem §3.4) |
| `apps/web/src/shared/components/ImpactConfirmDialog.tsx` | Khoảng cách trước số đếm khối thu gọn |
| `apps/web/src/features/administration/permission-editor.test.tsx` (mới) | 8 test W1/D10 |
| `apps/web/src/features/administration/roles.test.tsx` | Cập nhật theo W1/W2, thêm test cấp/thu hồi/đổi phạm vi |
| `apps/web/src/shared/components/ImpactConfirmDialog.test.tsx` | Test footer không mount lại |
| `docs/runbooks/oa5.2-role-permissions.md`, `docs/screenshots/oa5.2/` | Bàn giao |

## 3. Quyết định kỹ thuật

1. **Hàng tiêu đề module kiêm tiêu đề cột.** Một hàng tiêu đề cột riêng trong toolbar tốn 34px và chỉ cho 9 hàng ở 1366×768. Đưa nhãn "Phạm vi dữ liệu" lên hàng module (chỉ khi mở) đạt 10 hàng mà vẫn giữ hai cột.
2. **Ô tìm kiếm không nhãn nổi.** Placeholder "Tên quyền hoặc mã kỹ thuật" là tên truy cập. Toolbar còn đúng một hàng control.
3. **Thông điệp "n quyền chưa chọn phạm vi dữ liệu"** chuyển vào tooltip (`describeChild`) của nút điều hướng. Số đếm đã có trên chip và tiêu đề module, không cần dòng cảnh báo riêng.
4. **DetailPageLayout giữ một cấu trúc footer.** Khi `footerAside` xuất hiện lúc bắt đầu sửa, bản OA5.1 đổi cây DOM và mount lại nút Lưu (phát hiện qua test FE-VALIDATION-001). Nay footer luôn là `Stack` + `Box`. Test mới khẳng định nút không mount lại. Các footer hiện có hiển thị như cũ.
5. **Thanh công cụ dính dùng Common `StickyPanelHeader`** (Minor Revision, §7). Kỹ thuật cũ `top: -16px / mt: -2 / pt: 2` đã bỏ.
6. **Đối tượng theo tiền tố mã (D10).** Không thêm cột catalog. Mã lạ xếp cuối và hiện mã làm nhãn. Test đọc migration để bao phủ catalog thật, nên thêm quyền mới mà thiếu nhãn/thứ tự sẽ làm test đỏ.
7. **Trạng thái xem (`PermissionView`) giữ ở RoleDetail**, vì DetailTabs chỉ mount tab đang mở.
8. **Phân loại diff loại trừ nhau**: `added` (trước chưa cấp), `removed` (sau chưa cấp), `rescoped` (cả hai đều cấp, tập phạm vi khác). Dùng chung cho dialog, `footerAside` và dirty.

## 4. Kết quả kiểm chứng

| Lệnh | Kết quả |
|---|---|
| Test liên quan (`features/administration`, `shared/components`) | Pass |
| Full Web regression `vitest run` | **25 file, 190/190 pass** (OA5.1: 180) |
| `pnpm build` (web) | Pass (còn cảnh báo kích thước chunk Vite có từ trước) |
| `git diff --check` | Sạch |

**Chromium với API thật** (`mini_erp_test`, API :3101, Web :5181, admin Test; không dùng Dev DB, **không lưu** thay đổi nào):

| Kiểm tra | 1366×768 | 1920×1080 |
|---|---|---|
| Hàng nhìn thấy / chiều cao | 10 / 36px | 16 / 36px |
| Toolbar | 52px, một hàng | 52px |
| Cuộn ngang trang/hàng | Không | Không |
| Điều hướng lỗi (module đóng, lọc "Chưa cấp", tìm "kho") | Focus combobox PR.APPROVE, trong vùng nhìn, lọc "Thiếu phạm vi dữ liệu 1", từ khóa trống | — |
| W2 đủ loại (2 cấp, 1 thu hồi, 1 đổi phạm vi, +2/−1 thành viên) | Tóm tắt và bảng đúng. Nội dung cuộn trong dialog, heading/footer cố định. | Không cần cuộn, ghi chú hiện đủ |
| Hủy xác nhận | Dialog đóng, `footerAside` giữ nguyên tóm tắt | — |
| ADMIN | 55 hàng chỉ đọc, 0 checkbox/combobox, không có nút điều hướng lỗi | — |

**Ảnh** (ngân sách OA5.0):

1. [01-role-permissions-w1.png](../screenshots/oa5.2/01-role-permissions-w1.png): W1 vai trò SALES, đang sửa. Có phạm vi thực tế, PR.APPROVE thiếu phạm vi, quyền khóa ADMIN, "Không yêu cầu phạm vi dữ liệu", cảnh báo thiếu quyền Xem PO.VIEW, `footerAside`.
2. [02-role-save-confirm-w2.png](../screenshots/oa5.2/02-role-save-confirm-w2.png): W2 với đủ các loại thay đổi.

## 5. Hạn chế và carryover

- ~~Vệt ~4px ở mép trên thanh công cụ dính~~: đã sửa tại Common ở Minor Revision (§7.1 mục 1).
- ~~Ghi chú hậu quả của W2 nằm cuối dialog~~: đã đưa lên ngay dưới dòng tóm tắt trong `ImpactConfirmDialog` (§7.1 mục 5).
- Hàng có cảnh báo thiếu quyền Xem cao hơn 36px (2 dòng), theo §10 không ép chiều cao.
- Tên quyền legacy trong catalog vẫn hiện "(legacy)" (D09 → OA6).
- Test thứ tự module trên màn Quyền hiệu lực vẫn thuộc OA5.3.
- Test DB `mini_erp_test` giữ dữ liệu khảo sát. OA5.2 không ghi dữ liệu nào.

## 6. Git status

```
## feat/admin-ux-refinement (OA5.2 chưa commit)
 M apps/web/src/config/i18n.ts
 M apps/web/src/features/administration/EffectiveAccess.test.tsx
 M apps/web/src/features/administration/RoleDetail.tsx
 M apps/web/src/features/administration/roles.test.tsx
 M apps/web/src/shared/components/DetailPageLayout.tsx
 M apps/web/src/shared/components/DetailTabs.tsx
 M apps/web/src/shared/components/ImpactConfirmDialog.test.tsx
 M apps/web/src/shared/components/ImpactConfirmDialog.tsx
 M apps/web/src/shared/components/index.ts
?? apps/web/src/features/administration/PermissionEditor.tsx
?? apps/web/src/features/administration/RoleSaveConfirm.tsx
?? apps/web/src/features/administration/permission-editor.test.tsx
?? apps/web/src/features/administration/permission-objects.ts
?? apps/web/src/shared/components/DetailTabs.test.tsx
?? docs/runbooks/oa5.2-role-permissions.md
?? docs/screenshots/oa5.2/
```

## 7. Minor Revision (BA, OA5.2)

### 7.1 Đối chiếu

| # | Yêu cầu | Kết quả |
|---|---|---|
| 1 | Sửa vệt lộ ~4px phía trên sticky toolbar tại Common | Đạt. `DetailTabs.tsx` thêm `StickyPanelHeader` (export từ `shared/components`): `position: sticky; top: 0`, tự mang khoảng trên `pt: 2`, nền và đường kẻ. Panel bỏ padding-top khi chứa header (`&:has([data-sticky-panel-header])`). Header nằm sát mép vùng cuộn, không còn dải padding cho nội dung trượt qua. Bỏ kỹ thuật `top: -16px / mt: -2 / pt: 2`. Chromium: cuộn chuột ở 1366×768 và 1920×1080, header lệch 0px so với mép panel, ảnh cắt mép trên sạch. |
| 1b | Regression các màn dùng mẫu | Mẫu sticky toolbar trong panel chỉ có ở tab Phân quyền. Grep `position: 'sticky'` toàn web: còn lại là cột thao tác DataTable/ScrollTable và footer DetailPageLayout, không liên quan. Panel không có header giữ `padding-top: 16px`: đã kiểm bằng Chromium trên Người dùng, Vai trò (tab khác), Cơ cấu tổ chức, và có test component. |
| 2 | Placeholder "Tên hoặc mã quyền" | Đạt. EN "Permission name or code". Ô tìm của Quyền hiệu lực dùng chung khóa này. |
| 3 | Tooltip + accessible name cho Mở/Thu gọn | Đạt: "Mở tất cả module" / "Thu gọn tất cả module" (EN "Expand all modules" / "Collapse all modules"), tooltip cùng nội dung. Có test tên, tooltip và tác dụng. |
| 4 | Cảnh báo thiếu quyền Xem ưu tiên tên nghiệp vụ | Đạt: "Vai trò chưa có quyền “Xem đơn mua hàng”." rồi mã `PO.VIEW` dạng phụ. |
| 5 | Ghi chú hậu quả ngay dưới tóm tắt (Common) | Đạt trong `ImpactConfirmDialog`: tóm tắt → ghi chú → các khối, có test thứ tự. Câu W2 đổi "Danh sách trên" thành "Danh sách thành viên bên dưới". Ở 1366×768 ghi chú hiện trọn không cần cuộn. |
| 6 | Tiêu đề "Thay đổi thành viên vai trò", tổng số riêng | Đạt. Dòng "Tổng số thành viên sau khi lưu: n" đầu khối. Giữ nhóm Được thêm / Bị gỡ / Giữ nguyên. |
| 7 | Mã nhân sự + họ tên thay username | **Chưa làm, cần quyết định BA (D11)**, xem §7.2. |

### 7.2 D11 — Mã nhân sự trong danh sách thành viên vai trò

API vai trò chỉ trả `id, username, fullName, isActive` cho thành viên (`GET /admin/roles/:id` và `GET /admin/roles/user-options`, truy vấn `SELECT u.id, u.username, u.full_name …` trong `role-admin.ts`). Hiển thị mã nhân sự cần API trả thêm `employeeCode`. Ràng buộc của revision không cho đổi API nên chưa làm. Cũng không lấy từng người qua `/admin/users/:id` (N request, sai lớp).

Đề xuất: cho phép thay đổi API **chỉ đọc, chỉ bổ sung**. Thêm `u.employee_code AS "employeeCode"` vào các truy vấn thành viên, cập nhật `RoleUser` và OpenAPI. Không đổi schema, quyền, payload mutation hay lịch sử. Khi đó W2, tab Người dùng của vai trò và picker hiển thị "NV001 · Nguyễn Văn An".

### 7.3 Đính chính số hàng nhìn thấy

Bản trước báo "10 hàng" nhưng đo tới đỉnh footer, không phải đáy vùng cuộn. Đo đúng (đáy header → đáy panel) thì bản trước chỉ được 9 hàng trọn vẹn. Sau revision: header dính 52px (`StickyPanelHeader` với `pb: 0`), khoảng cách khối 6px → **10 hàng trọn vẹn** ở 1366×768 (hàng thứ 10 kết thúc 680px, đáy panel 682px), **16 hàng** ở 1920×1080. Biên ở 1366 chỉ còn 2px.

### 7.4 File thay đổi thêm

`shared/components/DetailTabs.tsx` (+ `DetailTabs.test.tsx` mới), `shared/components/index.ts`, `shared/components/ImpactConfirmDialog.tsx` (+ test), `features/administration/PermissionEditor.tsx`, `features/administration/RoleSaveConfirm.tsx`, `config/i18n.ts`, các test `permission-editor`, `roles`, `EffectiveAccess`.

### 7.5 Kiểm chứng

- Full Web regression **26 file, 194/194 pass**. Web build pass. `git diff --check` sạch.
- Chromium (`mini_erp_test`, không dùng Dev DB, không lưu thay đổi), không có lỗi console:
  - Cuộn chuột 1366×768 / 1920×1080: không lộ nội dung.
  - W2 đủ loại thay đổi: ở 1366 ghi chú hiện trọn ngay dưới tóm tắt và nội dung cuộn trong dialog; ở 1920 không cần cuộn.
- Ảnh (thay ảnh cũ):
  1. [01-role-permissions-w1.png](../screenshots/oa5.2/01-role-permissions-w1.png): 1366×768, đang cuộn giữa bảng.
  2. [02-role-save-confirm-w2.png](../screenshots/oa5.2/02-role-save-confirm-w2.png): 1920×1080, thấy đủ tóm tắt, ghi chú, bảng và khối thành viên.

### 7.6 Còn tồn tại

- D11 chờ BA. Thành viên vẫn hiển thị "Họ tên (username)".
- Ở 1366×768, khối thành viên W2 nằm dưới nếp cuộn khi có nhiều thay đổi quyền. Tóm tắt và ghi chú luôn hiện.
- Biên 2px cho tiêu chí 10 hàng (§7.3).

## 8. D11 — Mã nhân sự cho thành viên vai trò (BA duyệt)

- API (chỉ đọc, chỉ bổ sung): `GET /admin/roles/:id` (`users[]`) và `GET /admin/roles/user-options` trả thêm `employeeCode`, vẫn giữ `username`. Picker tìm được theo mã nhân sự và có thêm `sort=employeeCode` (query DTO, OpenAPI qua `@IsIn`). Thứ tự thành viên trong chi tiết vai trò giữ theo username. Không đổi schema, quyền, scope, payload mutation hay metadata lịch sử. Dự án không khai báo schema response trong OpenAPI, nên chỉ query DTO thay đổi.
- Web: `RoleUser.employeeCode` và helper `memberLabel` ("NV001 · Nguyễn Văn An") dùng cho W2. Tab Người dùng của vai trò và picker có cột "Mã NV" đầu tiên, sau đó Họ tên, Tên đăng nhập. Gợi ý tìm: "Mã NV, họ tên hoặc tên đăng nhập".
- Test: API `role-admin.int.spec` kiểm khóa response (có `employeeCode`), tìm theo mã, thành viên vai trò có `employeeCode`. Web kiểm cột Mã NV, mã trong picker, nhãn W2.
- Kết quả: **API 342/342**, **Web 194/194**, build API/Web pass, `git diff --check` sạch.
- File: `apps/api/src/modules/identity/role-admin.ts`, `apps/api/src/role-admin.int.spec.ts`, `apps/web/src/features/administration/{api.ts,RoleDetail.tsx,RoleSaveConfirm.tsx,roles.test.tsx,permission-editor.test.tsx}`, `apps/web/src/config/i18n.ts`.
- Ghi chú môi trường: regression API tạo lại schema `mini_erp_test`, nên dữ liệu khảo sát OA5.0 trên Test không còn.

**OA5.2 đóng — BA ACCEPTED.**
