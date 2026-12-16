# PROD5.4 — User & Organization Management UX

Phạm vi BA duyệt: UX-01 (User Management Direct Actions), UX-02 (Organization Autocomplete), ORG-01 (Safe Organization Deletion). Acceptance: [P54-AC01…13](../05-ACCEPTANCE-TESTS.md). Spec: [ORGANIZATION-AUTHORIZATION](../architecture/ORGANIZATION-AUTHORIZATION.md) BA-UI-04, §4.3.

## 1. Quyết định nghiệp vụ

- **UX-01** supersede "lưu tập trung" và Edit mode của BA-UI-04 **cho Detail**. Create giữ nguyên (một request, footer Hủy bỏ → Lưu).
  - Detail không có Chỉnh sửa/Lưu toàn trang. Footer: Quay lại (Common) và Ngừng/Kích hoạt nhân sự.
  - Thông tin chung: editable theo quyền như trước (tự sửa chỉ email/SĐT); Hủy bỏ → Lưu dưới form, căn phải, disabled khi chưa đổi; Lưu gửi `{profile, version}`.
  - Tài khoản: action như cũ, căn phải dưới form; luôn khả dụng (không còn "chỉ ở chế độ xem").
  - Tổ chức/Vai trò/Kho: thao tác xong → Confirm tác động (COMMON-CONFIRM-001) → lưu ngay chỉ danh sách đó + `version`. Hủy Confirm hoặc API lỗi → hiển thị lại dữ liệu đã lưu.
  - `?mode=edit` không còn ý nghĩa; List mở Detail.
- **UX-02** Đơn vị trong dialog phân công: Autocomplete lọc cục bộ trên cây đã tải (mã hoặc tên, `Mã · Tên`), chỉ đơn vị ACTIVE chưa gán. Membership cũ vào đơn vị ngừng vẫn hiện ở bảng.
- **ORG-01** Xóa vật lý đơn vị **chưa từng dùng**: không có con (mọi trạng thái), không có membership ACTIVE/ENDED (head luôn là member), không là `owner_org_unit_id` của HĐ/PR/PO. Đây là toàn bộ FK trỏ tới `org_units` (rà migration). Quyền `ORGANIZATION.MANAGE` (không thêm permission). Không cascade, không gỡ tham chiếu. Lịch sử `ORG_UNIT` (không FK) giữ nguyên, thêm `ORG_UNIT_DELETED`. Không có quy tắc root/system unit riêng: đơn vị gốc chưa dùng và không có con cũng xóa được.

## 2. Implementation

| ID | Thay đổi |
|---|---|
| UX-01 | `UserDetail.tsx` (lưu theo phần, revert khi hủy/lỗi), `UserGeneralTab.tsx`, `UserAccount.tsx`, `UsersPage.tsx` (bỏ `?mode=edit`, bỏ kết quả trả về list) |
| UX-02 | `MembershipDialog.tsx` (MUI Autocomplete cùng kiểu ServerAutocomplete) |
| ORG-01 | `org-unit-admin.ts`: `DELETE /admin/org-units/:id {version}`, `orgUnitDeleteBlocker`, `deleteBlocker` trong `GET :id`; `OrgUnitsPage.tsx`: nút Xóa (disabled + lý do), Confirm "không thể hoàn tác", sau xóa chọn đơn vị cha; i18n |

Concurrency ORG-01: gate exclusive → `org-tree` → `org_units FOR UPDATE` (giống mọi thao tác đơn vị); membership/đơn vị con lấy `org-tree` nên tuần tự hóa; FK chứng từ lấy KEY SHARE nên chờ khóa dòng, FK là chốt cuối.

Migration/seed: không có.

## 3. Gap Analysis

| Gap | Trạng thái |
|---|---|
| Detail người dùng phải vào Edit toàn trang mới sửa được | Đóng (UX-01) |
| Vai trò có luồng lưu riêng ở View, tổ chức/kho thì không (không nhất quán) | Đóng: ba tab cùng một cơ chế |
| Chọn đơn vị bằng dropdown dài, không tìm được | Đóng (UX-02) |
| Không xóa được đơn vị tạo nhầm (vd. WAREHOUSE + 6 con) | Đóng (ORG-01). Dữ liệu PROD chưa xóa; admin tự xóa từ con lên cha nếu đủ điều kiện |
| Hàng của List vẫn dùng icon/nhãn "Chỉnh sửa" dẫn vào Detail | Đóng (BA duyệt): Common "Xem chi tiết" (`common.viewDetail`, icon `VisibilityOutlined`), vẫn mở `/users/:id` |
| Lịch sử của đơn vị đã xóa không xem được trên UI (chỉ còn trong DB) | BA chấp nhận giới hạn, không mở rộng phạm vi |
| Chuyển tab giữ draft chưa lưu (không hỏi khi chuyển tab); dirty guard khi rời trang vẫn hoạt động | BA chấp nhận |
| Không có test API chứng từ PR/PO chặn xóa riêng (dùng cùng câu truy vấn với HĐ) | Chấp nhận |

## 4. Verification

- API (PostgreSQL, `mini_erp_test`): `org-unit-admin.int.spec.ts` 9/9 (gồm 2 test ORG-01: xóa thành công, chặn con/membership hiện tại và lịch sử/chứng từ/version, đồng thời xóa vs thêm con/membership, quyền 403); `user-membership`, `data-scope-engine` PASS — tổng 56/56.
- Web (Vitest): `features/administration` 85/85.
- Build `pnpm -r build` PASS.
- Browser review (dev, admin): User Detail 7 tab, Thông tin chung trước/sau sửa và sau lưu, Tài khoản, Autocomplete đơn vị, thêm/kết thúc phân công lưu trực tiếp, Create, Cơ cấu tổ chức (Xóa disabled, Confirm, xóa thành công) ở 1366×768; header Cơ cấu tổ chức ở 1920×1080. Quyền chỉ xem: kiểm bằng Vitest, chưa kiểm trên trình duyệt.
- Lỗi phát hiện khi review và đã sửa: (1) Lưu của Thông tin chung là contained → primary outlined theo C3-AC04; (2) ở 1366 nút Xóa làm header đơn vị bị chèn, tên/mã xuống dòng → dưới `xl` nhóm action xuống dòng dưới tiêu đề; (3) sau khi xóa, UI tải lại đơn vị đã xóa (404 console) → làm mới bỏ qua query của đơn vị đó.
- Evidence: [screenshots/prod5.4](../screenshots/prod5.4/).

## 5. Independent review

Một agent riêng (chỉ đọc) đã review toàn bộ diff.

- **Bug (đã sửa):** sau Hủy bỏ ở dialog xác nhận, Hủy bỏ ở tab Thông tin chung, hoặc khi lưu quan hệ thất bại, draft vẫn giữ version đã ghi nhận lúc bắt đầu sửa. Nếu user đã bị đổi trong lúc đó, lần lưu tiếp theo báo `VERSION_CONFLICT` sai. Cách sửa: khi không còn phần nào chưa lưu, `revert` xóa draft. Test: "after a cancelled confirmation the next save sends the reloaded version".
- **Nit (không phải lỗi):** `remove()` kiểm version qua `lock()`, giống `setStatus`. Đã xác nhận `lock()` trả 409 `VERSION_CONFLICT` và có test.
- **Agent xác nhận đúng:** khóa ngoại tới `org_units` được kiểm đủ; ghi lịch sử trước khi xóa, trong cùng transaction, không cascade; chặn gửi trùng bằng `pending`; người dùng không tự đổi được quan hệ của chính mình.

## 6. BA nghiệm thu

BA đã duyệt UX-01, UX-02, ORG-01, UI/UX review và independent review. Điều chỉnh trước khi commit: action ở dòng của User List đổi thành "Xem chi tiết". Đã kiểm bằng Vitest: test bấm vào action và mở đúng route Detail. Dữ liệu dev và audit history phát sinh trong lúc kiểm chứng được giữ nguyên.
