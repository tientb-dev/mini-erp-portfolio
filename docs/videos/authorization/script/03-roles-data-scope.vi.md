# 03 · Vai trò và phạm vi dữ liệu (VI)

Voice: ElevenLabs Mark — `source/audio/vi/ElevenLabs_Mark_03-roles-data-scope.mp3` (59,79 s). Bản cũ để đối chiếu: `MiniMax_Serene_03-roles-data-scope.mp3` (58,49 s).

Trên nền tảng cơ cấu tổ chức, Mini ERP sử dụng vai trò để quản lý quyền truy cập theo trách nhiệm công việc.

Mỗi vai trò tập hợp các quyền thao tác, chẳng hạn như xem hợp đồng, tạo đề nghị mua hàng hoặc phê duyệt chứng từ.

Tuy nhiên, có quyền thực hiện một thao tác không đồng nghĩa với việc được thực hiện thao tác đó trên toàn bộ dữ liệu của doanh nghiệp.

Đó là lý do Mini ERP kết hợp quyền thao tác với phạm vi dữ liệu.

Tùy theo từng quyền, phạm vi dữ liệu có thể được xác định dựa trên người tạo, người chịu trách nhiệm, người được phân công, đơn vị tổ chức, hoặc toàn bộ dữ liệu.

Ví dụ, một nhân viên kinh doanh có thể xem những hợp đồng do mình phụ trách, trong khi trưởng phòng kinh doanh có thể xem hợp đồng thuộc phòng ban và các nhóm trực thuộc.

Điểm quan trọng là phạm vi dữ liệu được cấu hình riêng cho từng quyền trong vai trò.

Một người dùng có thể được xem dữ liệu trên phạm vi rộng, nhưng chỉ được chỉnh sửa hoặc phê duyệt trong phạm vi hẹp hơn.

Với cách tiếp cận này, doanh nghiệp có thể xây dựng các vai trò phù hợp với trách nhiệm thực tế, đồng thời kiểm soát quyền truy cập theo nguyên tắc cấp quyền tối thiểu cần thiết.

## Shot list (video time, audio starts at 0.3 s)

| Time | Shot | Visual |
|---|---|---|
| 0.0–6.5 | A | Roles list (real UI) continuing scene 02, tag "Roles" → highlight SALES, PURCHASING, WAREHOUSE_MANAGER |
| 6.5–11.5 | B | Role SALES › Permissions: View sales contracts, Create purchase requisitions |
| 11.5–12.9 | B | Role SALES_HEAD › Permissions: Approve purchase requisitions |
| 12.9–23.4 | C | Graphic (ref. 03-A): Permission → Data Scope → "View contracts I am responsible for" |
| 23.4–32.0 | D | Graphic (ref. 03-B): Person-based → Organization-based → Enterprise-wide |
| 32.0–40.1 | E | Graphic (ref. 03-C): same permission, employee (Responsible person) vs manager (Unit & descendants), SALES → SALES-HCM / SALES-HN |
| 40.1–50.6 | F | Test role SALES_MANAGER › Permissions: View = My organization units and descendants; Create and update = Owned by me; Approve PR = Assigned to me |
| 50.6–58.3 | G | Graphic: Permission + Data Scope → Principle of least privilege |
| 58.3–59.6 | → 04 | Users › E1001 › Roles + tag "User roles" |
