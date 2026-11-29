# OA5.1 — Common UI & chuẩn hóa thuật ngữ

**Trạng thái: chờ BA Review.** Nhánh `feat/admin-ux-refinement` (từ `main` `eb7628d`), chưa commit. Căn cứ: [OA5.0](oa5.0-current-state-review.md) §6 và §10 (BA ACCEPTED), [FRONTEND.md](../architecture/FRONTEND.md).

Phạm vi: F05, D02/F31, F26, F20, F28. Không đổi API, schema, migration, permission, RBAC, Data Scope, Workflow Eligibility hay payload mutation. Chưa triển khai W1–W3, Parent Picker, thiết kế lại Cấu hình hồ sơ. Không đụng Cấu hình quy trình OA4.4.

## 1. Thay đổi

### A. Thuật ngữ (F05, D01)

Chỉ sửa chuỗi hiển thị trong [i18n.ts](../../apps/web/src/config/i18n.ts). Khóa i18n, mã quyền, tên quyền catalog và API giữ nguyên.

| Khóa | Trước (VI) | Sau (VI) | Sau (EN) |
|---|---|---|---|
| `scope.functional` | Quyền chức năng | Quyền | Permission |
| `scope.scopedPermissions` | Quyền có Data Scope | Quyền có phạm vi dữ liệu | (giữ) Permissions with data scope |
| `scope.missingGrant` | Grant thiếu phạm vi không đóng góp vào quyền hiệu lực. | Nguồn cấp thiếu phạm vi dữ liệu không tạo quyền hiệu lực. | A grant without a data scope does not create effective access. |
| `scope.union` | … khớp một trong các phạm vi đã cấp (OR). | Dữ liệu chỉ cần thuộc một trong các phạm vi đã chọn. | Data needs to match only one selected scope. |
| `scope.missing` | Thiếu cấu hình phạm vi | Thiếu phạm vi dữ liệu | Missing data scope |
| `scope.unscoped` | Không phân phạm vi | **Không yêu cầu phạm vi dữ liệu** | No data scope required |
| `scope.missingView` | … chưa cấp quyền đọc {{code}}. | Vai trò này chưa có quyền xem {{code}}. | This role does not have the view permission {{code}}. |
| `scope.requiredPermissions` | Chọn phạm vi cho quyền … | Chọn phạm vi dữ liệu cho quyền … | Select a data scope for … |
| `scope.source` | Vai trò nguồn | Nguồn cấp | Granted by |
| `scope.hints.ORG_UNIT(_TREE)` | … membership ACTIVE … | … đơn vị người dùng đang được phân công (… hoặc đơn vị cấp dưới) | (giữ) |

"Toàn bộ dữ liệu" (`scope.types.ALL`) là một phạm vi, còn "Không yêu cầu phạm vi dữ liệu" dùng cho quyền có `supportedScopes` rỗng: hai nhãn tách biệt.

### B. Thứ tự phạm vi và module (D02, F31)

[scope-order.ts](../../apps/web/src/features/administration/scope-order.ts):

- `SCOPE_ORDER`: Do mình tạo → Được giao xử lý → Do mình phụ trách → Kho được cấp → Đơn vị tham gia → Đơn vị và cấp dưới → Toàn bộ dữ liệu. Chỉ là thứ tự hiển thị.
- `MODULE_ORDER`: theo thứ tự nghiệp vụ của sidebar: Hợp đồng bán → Đề nghị mua hàng → Đơn đặt hàng → Nhập kho → Xuất kho → Tồn kho → Danh mục → Hồ sơ chứng từ → Quản trị hệ thống.
- `sortScopes` / `sortModules` trả **bản sao**. Mảng `supportedScopes` gốc không bị sửa. Giá trị chưa có trong danh sách xếp cuối theo alphabet, không bị ẩn.

Áp dụng:

- `ScopeChips` sắp chip theo `sortScopes`, vẫn chỉ hiện "Toàn bộ dữ liệu" khi có `ALL` (canonical ALL).
- Role editor: thứ tự accordion module, thứ tự mục trong menu phạm vi (chỉ các scope thuộc `supportedScopes` của quyền), thứ tự hàng trong dialog diff (module rồi mã quyền, `sortDiff`).
- Quyền hiệu lực: thứ tự module (trước đây theo mã quyền: Xuất kho đứng đầu).
- Logic chọn `ALL` (thay thế các scope khác) và payload gửi đi không đổi.

### C. ImpactConfirmDialog (F26)

[ImpactConfirmDialog.tsx](../../apps/web/src/shared/components/ImpactConfirmDialog.tsx), export từ `shared/components`.

- Dựng trên `FormDialog`, nên kế thừa: tiêu đề + nút đóng, footer Hủy/xác nhận, khóa đóng và nút khi `pending`, `ErrorAlert` cho lỗi API, nội dung cuộn giữa heading/footer cố định, chiều rộng co theo viewport.
- Props: `title`, `target` (đối tượng), `summary` (mảng dòng tóm tắt, tự bỏ giá trị rỗng/false), `sections` (`{ key, title, count?, content, collapsible?, defaultExpanded? }`), `note` + `noteSeverity` (info/warning), `submitLabel`, `submitAction`, `pending`, `error`, `width` (mặc định 820), `onConfirm`, `onClose`.
- Khối thu gọn: nút có `aria-expanded`/`aria-controls`, vùng `role="region"` được gắn nhãn. Khối đóng không render nội dung.
- Chỉ trình bày. Không tính diff, không đếm, không registry, không API. Chưa thay dialog nào hiện có: việc chuyển Role (W2), User (F14), Tổ chức (F18), Hồ sơ (F23) thuộc OA5.2–OA5.4.

### D. Layout và trạng thái (F28, F20)

- `DetailPageLayout.footerAside`: dòng trạng thái bên trái footer (`role="status"`), nút giữ bên phải, giống `FormDialog.footerAside`. Không truyền prop thì footer render y như cũ, nên các màn hiện có không đổi.
- Loading/lỗi dùng chung:
  - [EffectiveAccess](../../apps/web/src/features/administration/EffectiveAccess.tsx): chữ "Đang tải" → `LinearProgress` có nhãn (giống `DetailPageLayout`).
  - [OrgUnitsPage](../../apps/web/src/features/administration/OrgUnitsPage.tsx): panel chi tiết dùng `ErrorAlert` (trước đây in `error.message` thô, bỏ qua dịch mã lỗi) và `LinearProgress`. Tab Lịch sử có thêm nhánh lỗi.
  - [UserDetail](../../apps/web/src/features/administration/UserDetail.tsx): tab Lịch sử cùng cách xử lý.
- Không tạo component loading mới: dùng `LinearProgress` + `ErrorAlert` sẵn có.

## 2. Quyết định kỹ thuật

1. Thứ tự module lấy theo sidebar (`NAV`) vì đó là thứ tự admin đã quen khi dùng hệ thống. Không phụ thuộc DB hay mã quyền.
2. Helper đặt trong `features/administration` (chưa có màn ngoài khu quản trị dùng), cạnh `scope-labels`. Chuyển sang `shared` khi có consumer thứ hai (F27).
3. Test thuật ngữ chỉ quét **giá trị** dịch của các nhóm `scope`, `roles`, `users`, `orgUnits`, `jobTitles`, không quét khóa (khóa như `missingGrant` là code).
4. Tiếng Anh giữ "grant" vì D01 duyệt "Grant" là thuật ngữ EN. Chỉ bỏ "(OR)" và "Unscoped".
5. `ImpactConfirmDialog` không thêm trạng thái `dirty`: đây là bước xác nhận, không phải form nhập liệu.

## 3. File thay đổi

| File | Loại |
|---|---|
| `apps/web/src/config/i18n.ts` | Sửa chuỗi VI/EN |
| `apps/web/src/features/administration/scope-order.ts` | Mới |
| `apps/web/src/features/administration/scope-order.test.tsx` | Mới |
| `apps/web/src/features/administration/scope-labels.tsx` | Sắp chip |
| `apps/web/src/features/administration/RoleDetail.tsx` | Thứ tự module, menu scope, dialog diff |
| `apps/web/src/features/administration/EffectiveAccess.tsx` | Thứ tự module, loading |
| `apps/web/src/features/administration/OrgUnitsPage.tsx` | ErrorAlert, loading |
| `apps/web/src/features/administration/UserDetail.tsx` | ErrorAlert, loading tab Lịch sử |
| `apps/web/src/features/administration/EffectiveAccess.test.tsx`, `roles.test.tsx` | Cập nhật nhãn mới, giữ nguyên assertion |
| `apps/web/src/shared/components/ImpactConfirmDialog.tsx` | Mới |
| `apps/web/src/shared/components/ImpactConfirmDialog.test.tsx` | Mới (gồm test `footerAside`) |
| `apps/web/src/shared/components/DetailPageLayout.tsx` | Prop `footerAside` |
| `apps/web/src/shared/components/index.ts` | Export |
| `docs/runbooks/oa5.0-current-state-review.md` | Quyết định cuối BA (§10) |
| `docs/runbooks/oa5.1-common-admin-ui.md` | Mới |

## 4. Kiểm chứng

| Lệnh | Kết quả |
|---|---|
| `vitest run` test liên quan (`shared/components/ImpactConfirmDialog`, `features/administration`) | 48/48 pass |
| Full Web regression `vitest run` | **24 file, 180/180 pass** (baseline 171 + 9 test mới) |
| `pnpm build` (web: `tsc --noEmit && vite build`) | Pass. Còn cảnh báo kích thước chunk của Vite, có từ trước, không liên quan. |
| `git diff --check` | Sạch |

Test mới:

- Thứ tự scope và module, giá trị lạ xếp cuối, không sửa mảng gốc, mọi module trong `roles.modules` có vị trí.
- `ScopeChips` theo thứ tự D02, canonical ALL hiện một chip.
- Thuật ngữ VI không còn Grant/Data Scope/(OR)/Không phân phạm vi. Nhãn "Không yêu cầu phạm vi dữ liệu", "Toàn bộ dữ liệu", "Thiếu phạm vi dữ liệu". EN không còn (OR)/Unscoped. Đủ nhãn và gợi ý cho mọi loại scope ở cả hai ngôn ngữ.
- ImpactConfirmDialog: render đối tượng, tóm tắt, khối, ghi chú. Xác nhận/hủy. Thu gọn/mở rộng và trạng thái ban đầu. Khóa khi pending (nút, Escape). Nội dung dài nằm trong vùng cuộn, tiêu đề/nút ngoài vùng cuộn.
- `footerAside` hiện bên trái footer. Footer không có prop giữ nguyên cấu trúc cũ.

Không chạy Chromium: thay đổi là nền tảng và đã kiểm bằng assertion. Không chụp ảnh. API không đổi nên không chạy suite API.

## 5. Tồn tại và carryover

- Chưa có màn nào dùng `ImpactConfirmDialog` hay `footerAside`. Áp dụng ở OA5.2 (W2, dirty summary Role), OA5.3 (F14), OA5.4 (F18, F23).
- Chưa có test tích hợp khẳng định thứ tự module trên chính màn Role editor và Quyền hiệu lực: hiện chỉ test qua helper. Bổ sung khi viết lại hai màn này ở OA5.2/OA5.3.
- Tab User vẫn tên "Phạm vi dữ liệu" (chứa kho + quyền hiệu lực) cho tới khi tách 7 tab ở OA5.3.
- Ánh xạ đối tượng theo tiền tố (D10) và test độ bao phủ thuộc OA5.2.
- i18n Cấu hình quy trình: OA7. Tên quyền legacy: OA6 (D09).
- Test DB `mini_erp_test` còn dữ liệu khảo sát OA5.0 (admin đã đổi mật khẩu UAT). Regression API tạo lại schema Test khi chạy.

## 6. Git status

```
## feat/admin-ux-refinement (chưa commit)
 M apps/web/src/config/i18n.ts
 M apps/web/src/features/administration/EffectiveAccess.test.tsx
 M apps/web/src/features/administration/EffectiveAccess.tsx
 M apps/web/src/features/administration/OrgUnitsPage.tsx
 M apps/web/src/features/administration/RoleDetail.tsx
 M apps/web/src/features/administration/UserDetail.tsx
 M apps/web/src/features/administration/roles.test.tsx
 M apps/web/src/features/administration/scope-labels.tsx
 M apps/web/src/shared/components/DetailPageLayout.tsx
 M apps/web/src/shared/components/index.ts
?? apps/web/src/features/administration/scope-order.test.tsx
?? apps/web/src/features/administration/scope-order.ts
?? apps/web/src/shared/components/ImpactConfirmDialog.test.tsx
?? apps/web/src/shared/components/ImpactConfirmDialog.tsx
?? docs/runbooks/oa5.0-current-state-review.md
?? docs/runbooks/oa5.1-common-admin-ui.md
?? docs/screenshots/oa5.0/
```

**Dừng tại OA5.1 — BA Review.** Không commit, không chuyển sang OA5.2.
