# 05 · Effective Access (lời thoại VI — ElevenLabs Mark, 53,63 s)

Khi một nhân sự được gán nhiều vai trò, làm thế nào để quản trị viên biết chính xác người đó có những quyền gì?

Mini ERP cung cấp màn hình quyền truy cập hiệu lực, tổng hợp các quyền từ những vai trò đang được áp dụng cho người dùng.

Nếu cùng một quyền được cấp từ nhiều vai trò, hệ thống sẽ hợp nhất các phạm vi dữ liệu hợp lệ tương ứng.

Ví dụ, một nhân sự có thể được xem những hợp đồng do mình tạo hoặc phụ trách, đồng thời được xem các hợp đồng thuộc phạm vi đơn vị công tác và các đơn vị cấp dưới.

Quản trị viên cũng có thể kiểm tra từng quyền, phạm vi dữ liệu và vai trò đã cấp quyền đó.

Nhờ vậy, doanh nghiệp có thể dễ dàng rà soát quyền truy cập, xác định nguồn cấp quyền và kiểm soát việc phân quyền phù hợp với trách nhiệm của từng nhân sự.

Tuy nhiên, có quyền thực hiện một nghiệp vụ không đồng nghĩa với việc được xử lý mọi bước trong quy trình. Đây là lúc cấu hình quy trình phát huy vai trò của mình.

## Dữ liệu Test

E1001 · Nguyen Minh Anh như phân cảnh 04 (SALES + SALES_MANAGER, không đổi dữ liệu). Effective access đã kiểm tra trước khi quay:
11 quyền, 2 vai trò; SALES_CONTRACT.VIEW = Created by me + Owned by me (SALES) ∪ My organization units and descendants (SALES_MANAGER);
đơn vị trong phạm vi: SALES › SALES-HCM, SALES-HN.
