# 04 · User Assignments (lời thoại VI — ElevenLabs Mark, 37,72 s; bản cũ MiniMax Serene 36,00 s)

Sau khi xác định cơ cấu tổ chức và xây dựng các vai trò, doanh nghiệp có thể phân công quyền truy cập cho từng nhân sự.

Trong Mini ERP, một nhân sự có thể được gán nhiều vai trò, phù hợp với những trách nhiệm công việc mà họ đang đảm nhiệm.

Việc gán vai trò được quản lý độc lập với chức danh và đơn vị công tác, giúp doanh nghiệp linh hoạt hơn trong việc phân công nhiệm vụ.

Đối với các nghiệp vụ kho, hệ thống còn cho phép xác định những kho mà người dùng được phép truy cập, bên cạnh quyền thao tác tương ứng.

Khi trách nhiệm công việc thay đổi, quản trị viên có thể điều chỉnh vai trò, đơn vị công tác hoặc phạm vi kho của nhân sự.

Từ những thông tin này, hệ thống xác định quyền truy cập hiệu lực của từng người dùng.

## Dữ liệu Test (dùng lại cho phân cảnh 05)

E1001 · Nguyen Minh Anh (tài khoản `minh.anh`):
- Organization: SALES-HCM · Sales Executive (primary), SALES · Key Account Manager.
- Roles: **SALES** (Sales) + **SALES_MANAGER** (Sales Manager) — gán thật qua UI Test khi quay (`04-user-assignments.json`, shot `roles-saved`).
- Warehouses: không cấp (không có trách nhiệm kho).
- Effective access: 11 quyền; ví dụ SALES_CONTRACT.VIEW = Created by me + Owned by me (SALES) ∪ My organization units and descendants (SALES_MANAGER); PR.APPROVE = Assigned to me (chỉ SALES_MANAGER).
