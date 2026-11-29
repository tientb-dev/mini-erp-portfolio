# OA5.3 — Người dùng & Quyền hiệu lực (W3)

**Trạng thái: BA ACCEPTED** (Minor Revision §8: FIX01–FIX04 đạt). D12 giữ để kiểm chứng trên Chrome thật tại OA5.5. D13 giữ 7 tab theo D08. §8 có hiệu lực cao hơn §1–§7 nếu khác nhau. Nhánh `feat/admin-ux-refinement`. OA5.2 + D11 đã commit (`5898a4c`, BA ACCEPTED). OA5.3 **chưa commit**.

Căn cứ: [OA5.0](oa5.0-current-state-review.md) §5.3 W3, §6 D01–D10 (D08: 7 tab), §8 OA5.3, §10 (F14/F35 bắt buộc, số quyền hiệu lực loại trừ quyền không có nguồn hợp lệ) · [OA5.1](oa5.1-common-admin-ui.md) · [OA5.2](oa5.2-role-permissions.md).

Không đổi API (ngoài D11 thuộc OA5.2), schema, migration, catalog, RBAC, Data Scope, Workflow Eligibility hay vòng đời nghiệp vụ. Không làm F16. Không đụng OA4.4, OA5.4, OA5.5.

## 1. Danh sách tab

Yêu cầu triển khai liệt kê "Vai trò & Kho" và "Ghi chú nếu thuộc thiết kế đã duyệt". Đối chiếu runbook đã duyệt thì **D08 chốt 7 tab: Thông tin chung / Tài khoản / Tổ chức / Vai trò / Kho / Quyền hiệu lực / Lịch sử**, Vai trò và Kho là hai tab riêng, không có tab Ghi chú. Triển khai theo D08 và không thêm chức năng Ghi chú.

## 2. Đối chiếu acceptance criteria

| Tiêu chí (OA5.0 §8 + yêu cầu OA5.3) | Kết quả | Bằng chứng |
|---|---|---|
| 7 tab theo D08, vừa một hàng ở 1366 | Đạt | Test `shows the seven W3 tabs…`. Chromium: thanh tab 1045/1045px ở 1366, 1598/1598px ở 1920, không cuộn. |
| Header phân biệt trạng thái nhân sự và tài khoản (F35) | Đạt | Hai chip: "Đang làm việc" và "Tài khoản: Hoạt động / Khóa tạm thời / Vô hiệu hóa / Không có". `AccountChip` thêm tiền tố tùy chọn. |
| Tách tài khoản đăng nhập khỏi nhân sự | Đạt | Tab Thông tin chung chỉ còn hồ sơ (mã NV, họ tên, email, điện thoại). Tab Tài khoản: khi tạo mới là ô tạo tài khoản kèm theo; khi đã lưu là `AccountPanel` hiện có (tạo, reset, vô hiệu hóa/kích hoạt, mở khóa) với dialog, version và chặn tự thao tác giữ nguyên. Lỗi `USERNAME_TAKEN`/`PASSWORD_POLICY` và lỗi kiểm tra tên đăng nhập/mật khẩu chuyển sang tab Tài khoản, tab được đánh dấu `*`. |
| Tách cấu hình vai trò, kho khỏi quyền hiệu lực | Đạt | Ba tab riêng: Vai trò, Kho, Quyền hiệu lực. Lỗi `UNKNOWN_WAREHOUSE`/`WAREHOUSE_INACTIVE` chuyển sang tab Kho. |
| F13: gán vai trò khi chưa có tài khoản | Đạt | Tab Vai trò hiện lý do kèm nút "Đến tab Tài khoản", ở cả chế độ xem và sửa. |
| Quyền hiệu lực: tóm tắt | Đạt | "n quyền hiệu lực" (**loại trừ quyền không có nguồn hợp lệ**, §10), "n vai trò đang áp dụng" + mã các vai trò, "n quyền có nguồn cấp thiếu phạm vi". |
| Tìm kiếm, bộ lọc | Đạt | Ô "Tên hoặc mã quyền". Chip lọc loại trừ nhau, có số đếm: Tất cả / Không yêu cầu phạm vi / Có phạm vi hợp lệ / Nguồn thiếu phạm vi / Không có nguồn hợp lệ. |
| Thứ tự module/đối tượng/thao tác như OA5.2 | Đạt | Dùng `groupCatalog` (thứ tự module của sidebar, đối tượng, thao tác nghiệp vụ). Có hàng nhóm đối tượng khi module có nhiều đối tượng. Chromium (UAT01): Hợp đồng bán → Đề nghị mua hàng → Đơn đặt hàng → Xuất kho → Tồn kho → Danh mục; PR: Xem → Tạo → Phê duyệt → Tiếp nhận. Test khẳng định thứ tự trên màn thật (không chỉ helper), đóng carryover OA5.1/OA5.2. |
| Mã vai trò nguồn trực tiếp, xem chi tiết nguồn và phạm vi | Đạt | Cột "Nguồn cấp" là chip mã vai trò (tooltip tên vai trò). Nguồn thiếu phạm vi có chip cảnh báo. Mở hàng: từng vai trò "MÃ · Tên" với phạm vi hoặc "Thiếu phạm vi dữ liệu · Nguồn cấp thiếu phạm vi dữ liệu không tạo quyền hiệu lực.", cây đơn vị khi có phạm vi theo đơn vị. |
| Phân biệt 4 trạng thái | Đạt | `accessState` theo semantics OA3 của API (không tính lại): `null` → **Không yêu cầu phạm vi dữ liệu** (chữ nghiêng). Mảng không rỗng, mọi nguồn có phạm vi → **phạm vi hợp lệ** (chip). Mảng không rỗng nhưng có nguồn thiếu → **vẫn hiệu lực nhờ vai trò khác** (chip + dòng giải thích). Mảng rỗng → **Không có nguồn cấp hợp lệ** (hàng nền cảnh báo, viền trái, dòng "Mọi vai trò cấp quyền này đều thiếu phạm vi dữ liệu nên quyền không có hiệu lực."). |
| Chỉ đọc | Đạt | Không checkbox, không ô chọn. Test kiểm 0 control. |
| Không hiển thị bản chưa lưu như đã hiệu lực | Đạt | Khi đang sửa vai trò/kho/tổ chức: thông báo "Quyền bên dưới theo cấu hình đã lưu…" trên đầu. Dữ liệu vẫn là bản đã lưu (D05, không preview). |
| Không có tài khoản / tài khoản vô hiệu | Đạt | Thông báo riêng thay cho danh sách rỗng: "Người dùng chưa có tài khoản đăng nhập…", "Tài khoản đang ngừng hoạt động…". Theo `v_user_grants`, chỉ tài khoản hoạt động mới có quyền. |
| ImpactConfirmDialog cho thao tác quản trị đã duyệt (F14) | Đạt | Dialog lưu Người dùng dùng `ImpactConfirmDialog` và mở khi đổi vai trò, kho **hoặc phân công tổ chức** (mới, F14). Tóm tắt: "Thêm/Gỡ n vai trò", "Cấp/Gỡ n kho", "Thay đổi phân công tổ chức". Ghi chú: hiệu lực từ thao tác tiếp theo, quyền từ vai trò còn lại không đổi; khi đổi tổ chức thêm "Quyền có phạm vi Đơn vị tham gia hoặc Đơn vị và cấp dưới **có thể** thay đổi…". Khối chi tiết theo loại. Không đếm số quyền hay số người bị ảnh hưởng. Các dialog tài khoản/nhân sự (khóa, reset, ngừng làm việc) giữ nguyên dialog hậu quả hiện có (D06). |
| Giữ dirty guard, validation, version conflict, bảo vệ ADMIN, quy tắc tài khoản/nhân sự | Đạt | Test hiện có giữ nguyên, chỉ thêm bước chọn tab: tạo nhân sự + tài khoản + vai trò một request, sửa gửi đúng danh sách đổi kèm version, 409 giữ bản nháp, mở khóa có version, chỉ đọc khi không có quyền, picker vai trò > 100, đơn vị chính, lịch sử. Mã lỗi `LAST_ADMIN`, `NO_ACCOUNT` vẫn chuyển về tab Vai trò. |
| Tái sử dụng Common | Đạt | `StickyPanelHeader`, `ImpactConfirmDialog`, `FilterToolbar`, `SearchInput`, `ScopeChips`, `groupCatalog`. Không thêm component Common mới. |

## 3. File thay đổi

| File | Nội dung |
|---|---|
| `apps/web/src/features/administration/UserDetail.tsx` | 7 tab, header hai chip, ánh xạ lỗi theo tab, xác nhận khi đổi tổ chức, `ImpactConfirmDialog` |
| `apps/web/src/features/administration/UserGeneralTab.tsx` | Tách `AccountTab` khỏi `GeneralTab` |
| `apps/web/src/features/administration/UserRelationTabs.tsx` | `blockedAction` (F13), lý do chặn hiện cả khi xem |
| `apps/web/src/features/administration/UserChips.tsx` | `AccountChip` tiền tố tùy chọn |
| `apps/web/src/features/administration/EffectiveAccess.tsx` | Viết lại W3: tóm tắt, chip lọc 4 trạng thái, thứ tự OA5.2, nguồn cấp trực tiếp, lý do không có quyền |
| `apps/web/src/config/i18n.ts` | Nhãn tab, trạng thái, tóm tắt, dialog (VI/EN). Bỏ khóa không còn dùng (`users.tabScope`, `users.accountSection`, `scope.saved`, `allPermissions`, `scopedPermissions`, `roleCount`). |
| `apps/web/src/features/administration/EffectiveAccess.test.tsx` | Viết lại: 4 trạng thái, tóm tắt, thứ tự module/đối tượng/thao tác, bộ lọc, tìm kiếm, chi tiết nguồn, không có tài khoản |
| `apps/web/src/features/administration/users.test.tsx` | Theo tab mới + 4 test OA5.3 (7 tab và header, không tài khoản, tài khoản vô hiệu, F14) |
| `docs/runbooks/oa5.3-user-effective-access.md`, `docs/screenshots/oa5.3/` | Bàn giao |

## 4. Kiểm chứng

| Lệnh | Kết quả |
|---|---|
| Full Web regression | **26 file, 202/202 pass** (OA5.2: 194) |
| `pnpm build` (web) | Pass (còn cảnh báo kích thước chunk có từ trước) |
| `git diff --check` | Sạch |
| API | Không đổi trong OA5.3. Suite API 342/342 đã chạy ở bước D11. |

**Chromium với API thật** (`mini_erp_test`, API :3101, Web :5181; không dùng Dev DB). Dữ liệu UAT tạo trên Test:

- UAT01 có 4 vai trò SALES, PM, PURCHASING, UAT_THIEU_PV.
- UAT02 không có tài khoản.
- UAT03 có tài khoản bị vô hiệu hóa.

API chặn tạo vai trò thiếu phạm vi (`SCOPE_REQUIRED`), nên trạng thái "thiếu phạm vi" chỉ có từ dữ liệu cũ. Để tạo trạng thái này, tôi tạo `UAT_THIEU_PV` hợp lệ qua API rồi xóa 2 dòng `role_permission_scopes` (PR.VIEW, PR.APPROVE) **trực tiếp trên Test DB**. Kiểm xong không lưu thay đổi nào (đã đối chiếu DB: vai trò và phân công của UAT01 giữ nguyên).

| Kiểm tra | Kết quả |
|---|---|
| UAT01 – tóm tắt | "21 quyền hiệu lực · 4 vai trò đang áp dụng (PM, PURCHASING, SALES, UAT_THIEU_PV) · 2 quyền có nguồn cấp thiếu phạm vi". Chip: Tất cả 22 / Không yêu cầu 15 / Hợp lệ 5 / Nguồn thiếu 1 / Không có nguồn hợp lệ 1. 21 = 22 − 1 quyền không có nguồn hợp lệ. |
| UAT01 – trạng thái | SALES_CONTRACT.VIEW hợp lệ (2 nguồn trùng PM, SALES), PR.VIEW "nguồn thiếu" (PM/PURCHASING/SALES hợp lệ + UAT_THIEU_PV thiếu, phạm vi hiệu lực "Toàn bộ dữ liệu"), PR.APPROVE "không có nguồn hợp lệ", PRODUCT.VIEW "không yêu cầu phạm vi". |
| Thứ tự module thực tế | Hợp đồng bán → Đề nghị mua hàng → Đơn đặt hàng → Xuất kho → Tồn kho → Danh mục |
| UAT02 | Header "Tài khoản: Không có". Tab Vai trò có lý do + "Đến tab Tài khoản". Tab Quyền hiệu lực có thông báo chưa có tài khoản. |
| UAT03 | Header "Tài khoản: Vô hiệu hóa". Vai trò SALES vẫn liệt kê ở tab Vai trò. Quyền hiệu lực: thông báo tài khoản ngừng hoạt động, 0 quyền. |
| Xác nhận lưu (gỡ PURCHASING + thêm phân công KD) | Tóm tắt "Gỡ 1 vai trò · Thay đổi phân công tổ chức". Ghi chú có câu phạm vi theo đơn vị "có thể thay đổi". Khối Vai trò và Phân công tổ chức sau khi lưu. Hủy, không lưu. |
| 1366×768 / 1920×1080 | Tab một hàng, không cuộn ngang trang. Không lỗi console. |

**Ảnh** (ngân sách OA5.0):

1. [01-user-effective-access.png](../screenshots/oa5.3/01-user-effective-access.png): 1920×1080, UAT01 tab Quyền hiệu lực, đủ 4 trạng thái, chi tiết nguồn PR.VIEW đang mở.
2. [02-user-save-confirm.png](../screenshots/oa5.3/02-user-save-confirm.png): 1366×768, xác nhận lưu khi gỡ vai trò và đổi phân công tổ chức.

## 5. Hạn chế và vấn đề còn tồn tại

- **Vệt chữ mờ dưới thanh tab sau khi cuộn (Chromium headless):** trên tab Quyền hiệu lực, sau khi cuộn bằng chuột, ảnh chụp có một dải chữ mờ ~6px ngay dưới đường kẻ tab. Đã kiểm:
  - Hit-test tại đó trả về header dính.
  - Không phần tử nào trong vùng có z-index/transform cao hơn.
  - Gán `clip-path: inset(0)` cho panel, `opacity: 0` cho toàn bộ accordion, `will-change`/`contain: paint` cho panel đều **không làm dải này biến mất**.
  - Ở trạng thái chưa cuộn, ảnh sạch.

  Vì dải không phụ thuộc DOM đang hiển thị, nhiều khả năng đây là lỗi raster/composite của Chromium headless. Tôi chưa xác nhận được trên trình duyệt thật. Ở OA5.2, cùng `StickyPanelHeader`, các ảnh cắt sau khi cuộn ở màn Vai trò đều sạch. Đề xuất BA kiểm trên Chrome thật (D12). Ảnh 1 chụp ở trạng thái chưa cuộn.
- Bộ lọc của tab Quyền hiệu lực không giữ khi chuyển tab (khác màn Vai trò). Màn chỉ đọc nên tôi không đưa trạng thái lên trang. Có thể làm nếu BA muốn.
- Khối "Phân công tổ chức sau khi lưu" trong dialog liệt kê toàn bộ phân công sau khi lưu, không tách thêm/sửa/kết thúc. Lịch sử chi tiết vẫn ghi ở tab Lịch sử.
- Người không có tài khoản vẫn thấy thanh lọc với số 0. Đây là hành vi nhất quán, không ẩn riêng.
- Dữ liệu UAT trên `mini_erp_test` (gồm vai trò có scope bị xóa bằng SQL) sẽ mất khi chạy lại regression API.

## 6. Quyết định cần BA xác nhận

| Mã | Nội dung | Đề xuất |
|---|---|---|
| D12 | Vệt chữ mờ dưới thanh tab sau khi cuộn chỉ tái hiện trong Chromium headless, không tìm ra nguyên nhân DOM | BA kiểm trên Chrome thật trong UAT OA5.5. Nếu tái hiện, mở checkpoint Common riêng. |
| D13 | Danh sách tab: dùng D08 (Vai trò, Kho tách riêng; không có Ghi chú) thay vì "Vai trò & Kho" và "Ghi chú" trong yêu cầu OA5.3 | Giữ theo D08 đã duyệt. |

## 7. Git status

```
## feat/admin-ux-refinement (OA5.3 chưa commit)
 M apps/web/src/config/i18n.ts
 M apps/web/src/features/administration/EffectiveAccess.test.tsx
 M apps/web/src/features/administration/EffectiveAccess.tsx
 M apps/web/src/features/administration/UserChips.tsx
 M apps/web/src/features/administration/UserDetail.tsx
 M apps/web/src/features/administration/UserGeneralTab.tsx
 M apps/web/src/features/administration/UserRelationTabs.tsx
 M apps/web/src/features/administration/users.test.tsx
?? docs/runbooks/oa5.3-user-effective-access.md
?? docs/screenshots/oa5.3/
```

## 8. Minor Revision (BA)

### 8.1 Kết quả từng FIX

| Mã | Yêu cầu | Kết quả |
|---|---|---|
| FIX01 | Đổi nhãn bộ lọc, thêm tooltip, giữ logic | Đạt. Chip "Có nguồn thiếu phạm vi" (EN "Has a source missing scope"). Tooltip (`describeChild`, tên chip giữ nguyên): "Quyền vẫn có hiệu lực nhờ nguồn cấp hợp lệ từ vai trò khác; ít nhất một vai trò cấp quyền này chưa chọn phạm vi dữ liệu." Chip "Không có nguồn hợp lệ" cũng có tooltip giải thích. `accessState` và cách đếm không đổi (UAT01 vẫn 22/15/5/1/1). |
| FIX02 | Giữ trạng thái khi chuyển tab, không mang sang người khác | Đạt. `AccessView` (từ khóa, bộ lọc, module đóng, dòng chi tiết mở) giữ ở `UserDetailPage`, giống `PermissionView` của OA5.2. `UsersPage` gắn key trang chi tiết theo id người dùng nên người khác luôn bắt đầu trạng thái mặc định. Chromium: chuyển Vai trò → Quyền hiệu lực vẫn giữ "đề nghị", bộ lọc "Có nguồn thiếu phạm vi 1" và chi tiết PR.VIEW. Sang UAT03 rồi quay về UAT01 (điều hướng trong app) thì trạng thái trở về mặc định. |
| FIX03 | Không có quyền: chỉ thông báo | Đạt. Khi chưa có tài khoản hoặc tài khoản vô hiệu, tab chỉ hiện thông báo giải thích, không có tóm tắt, ô tìm, bộ lọc hay bảng. Chromium: UAT02/UAT03 tab chỉ còn một dòng thông báo, 0 ô nhập. |
| FIX04 | Dialog theo thay đổi thực tế | Đạt. Helper thuần `membershipChanges` so phân công đã lưu với bản nháp theo đơn vị: **Thêm / Sửa / Kết thúc / Giữ nguyên**. Mục "Sửa" liệt kê trước → sau đúng trường thay đổi (Chức danh, Quản lý trực tiếp, Đơn vị chính: Chính ↔ Kiêm nhiệm). Vai trò/Kho: dòng "+ Thêm" / "− Gỡ" với mã · tên. Tóm tắt đếm theo loại thực tế: "Gỡ n vai trò · Cấp n kho · Thêm/Sửa/Kết thúc n phân công". Mục không đổi không xuất hiện trong tóm tắt. Dùng lại `ImpactConfirmDialog`. Không dự đoán quyền hay phạm vi bị ảnh hưởng; ghi chú vẫn dùng "có thể thay đổi". |

### 8.2 Kiểm chứng

- Test mới:
  - `membership-changes.test.ts` (2): thêm, sửa có trường, kết thúc, giữ nguyên, chuyển đơn vị chính, không đổi.
  - `EffectiveAccess.test.tsx`: FIX01 tooltip/nhãn/đếm; FIX03 chỉ thông báo.
  - `users.test.tsx`:
    - FIX02 giữ trạng thái qua tab.
    - FIX04 nhiều loại thay đổi cùng lúc + Hủy giữ bản nháp, không gửi PUT.
    - FIX04 version conflict sau khi xác nhận giữ bản nháp.
    - FIX03 qua trang Người dùng.
    - Test F14 cũ cập nhật: chuyển đơn vị chính = "Sửa 2 phân công" với trước/sau.
- Full Web regression **27 file, 209/209 pass**. Web build pass. `git diff --check` sạch.
- Chromium với API thật (`mini_erp_test`), 1366×768 và 1920×1080:
  - Dialog có cùng lúc gỡ vai trò, cấp kho, thêm/sửa/kết thúc phân công. Tóm tắt "Gỡ 1 vai trò · Cấp 1 kho · Thêm 1 phân công · Sửa 1 phân công · Kết thúc 1 phân công", không cần cuộn ở 1366.
  - Hủy: dialog đóng, bản nháp và chế độ sửa giữ nguyên.
  - Version conflict thật: một phiên khác đổi số điện thoại UAT01 qua API, sau đó Lưu → "Lưu người dùng không thành công / Dữ liệu vừa được người khác cập nhật…", bản nháp giữ nguyên, không ghi gì.
  - Lỗi console duy nhất là HTTP 409 của bước này (dự kiến).
- Ảnh (2):
  1. [01-user-effective-access.png](../screenshots/oa5.3/01-user-effective-access.png): 1920×1080, nhãn bộ lọc mới và tooltip, chi tiết nguồn PR.VIEW đang mở.
  2. [02-user-save-confirm.png](../screenshots/oa5.3/02-user-save-confirm.png): 1366×768, dialog đủ 5 loại thay đổi.

### 8.3 File thay đổi thêm

`features/administration/membership-changes.ts` (+ test, mới), `EffectiveAccess.tsx`, `UserDetail.tsx`, `config/i18n.ts`, `EffectiveAccess.test.tsx`, `users.test.tsx`.

### 8.4 Quyết định BA ghi nhận

- **D12:** chuyển kiểm tra vệt chữ khi cuộn sang OA5.5. Chưa kết luận nguyên nhân là Chromium headless. Không sửa trong checkpoint này.
- **D13:** giữ đúng 7 tab theo D08.

### 8.5 Fixture trên Test DB cần dọn trước nghiệm thu OA5.5

Tất cả trên `mini_erp_test`, không chạm Dev DB:

| Dữ liệu | Cách tạo |
|---|---|
| Admin Test đổi sang mật khẩu UAT | API `change-password` |
| Chức danh `NVKD`. Đơn vị `CTY`, `KD`, `KD1`. Người dùng `UAT01`, `UAT02` (không tài khoản), `UAT03` (tài khoản vô hiệu) | API |
| Vai trò `UAT_THIEU_PV` gán cho UAT01, **bị xóa 2 dòng `role_permission_scopes` (PR.VIEW, PR.APPROVE) bằng SQL** để mô phỏng dữ liệu thiếu phạm vi (API chặn `SCOPE_REQUIRED`) | API + SQL |
| UAT01 thêm phân công `KD` (kiêm nhiệm); số điện thoại đổi thành `0900000001` để tạo version conflict | API |

Cách dọn: chạy lại regression API (tạo lại schema Test) hoặc reset Test theo [runbook Clean Reset](oa3-migration-deployment.md). Không áp dụng cho Dev.

### 8.6 Còn tồn tại

- D12 (vệt chữ khi cuộn) chuyển OA5.5.
- Dialog phân công so theo đơn vị. Kết thúc rồi thêm lại cùng đơn vị trong một lần sửa được hiểu là "Sửa"/"Giữ nguyên", không phải kết thúc + thêm. Cách hiểu này khớp với dữ liệu gửi đi (một phân công cho mỗi đơn vị).

## 9. Git status

```
## feat/admin-ux-refinement (OA5.3 chưa commit)
 M apps/web/src/config/i18n.ts
 M apps/web/src/features/administration/EffectiveAccess.test.tsx
 M apps/web/src/features/administration/EffectiveAccess.tsx
 M apps/web/src/features/administration/UserChips.tsx
 M apps/web/src/features/administration/UserDetail.tsx
 M apps/web/src/features/administration/UserGeneralTab.tsx
 M apps/web/src/features/administration/UserRelationTabs.tsx
 M apps/web/src/features/administration/users.test.tsx
?? apps/web/src/features/administration/membership-changes.test.ts
?? apps/web/src/features/administration/membership-changes.ts
?? docs/runbooks/oa5.3-user-effective-access.md
?? docs/screenshots/oa5.3/
```

**OA5.3 đóng — BA ACCEPTED.**
