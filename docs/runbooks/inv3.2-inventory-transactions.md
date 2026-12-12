# INV3.2 — Lịch sử giao dịch tồn

**Trạng thái** CLOSED · BA PASS ngày 12/12/2026. BA trực tiếp kiểm chứng UAT-01 đến UAT-06 và chấp nhận kết quả agent kiểm UAT-07 đến UAT-10. BA nghiệm thu Common Error Handling, hyperlink chứng từ nguồn và hiển thị số lượng +/−. Baseline `main` và `origin/main` ở `a73c4e2`, merge INV3.1 (#55). [CI main 48945118531](https://github.com/tientb-dev/mini-erp-portfolio/actions/runs/48945118531) PASS.

[Nghiệp vụ INV-LOOKUP-02/04](../03-BUSINESS-RULES.md#5a-tra-cứu-tồn-kho-và-truy-vết-hàng-hóa--đã-chốt-inv1-ba-06) · [Quyền §5](../04-PERMISSIONS.md#5-sn-và-gr) · [UI Inventory](../architecture/FRONTEND.md#inv-ui-001) · [ADR-0004](../architecture/decisions/ADR-0004-inventory-model.md) · [ADR-0013](../architecture/decisions/ADR-0013-inventory-provenance.md)

## Audit

- `inventory_transactions` đã ghi một biến động theo dòng chứng từ khi PNK/PXK được duyệt. Thu hồi PNK xóa giao dịch của lần duyệt, giữ sự kiện trong Lịch sử PNK. API và menu Inventory trước phase chỉ có danh sách tồn và lô.
- Giao dịch OUT theo dòng PXK có thể dùng nhiều lô. Số xuất theo lô phải đọc từ `goods_issue_line_allocations`, kể cả khi lô đã hết. Lần nhập của lô xác định theo ID dòng PNK. Tái dùng các bảng hiện có theo ADR-0004 và ADR-0013.
- Dùng cùng bố cục và hành vi URL của Tồn hiện tại đã nghiệm thu và Common List của PO. Tên hàng nhận phần chiều rộng còn dư, bảng cuộn ngang trên màn hẹp.
- **Fixture thu hồi.** `GR-2026-000001` và `GR-2026-000002` đều nhập cho dòng PR ID 4. `GIR-2026-000001` chứa dòng PR này và đã có `GI-2026-000001` đang Đã duyệt. GI phân bổ 1 đơn vị ở lô 2 của PNK 1. CT11 chặn thu hồi mọi PNK của dòng PR đó khi PXK chưa hủy, nên cả hai PNK trả 409 `GR_LINKED_TO_GOODS_ISSUE`. Bổ sung `GR-2026-000003` với PN và PR riêng.
- **Phân loại 409.** `DocActionDialog` dùng HTTP 409 để bật Conflict Alert và che lỗi gốc. Common workflow dùng mã lỗi để giữ hành vi tải lại cho xung đột phiên bản/ngữ cảnh. Business conflict hiển thị bản dịch theo mã và giữ lý do đã nhập. Kiểm phạm vi thấy lưu hồ sơ PR/PO có nhánh 409 riêng, với một số lỗi backend chưa có mã phân biệt. Luồng hồ sơ nằm ngoài sửa lỗi workflow này.

## Hợp đồng API

- `GET /inventories/transactions` trả `{ items, total }`, yêu cầu `INVENTORY.VIEW`, giới hạn theo kho của người dùng trước khi tìm kiếm, lọc, đếm và phân trang. Phản hồi có `Cache-Control: private, no-store`.
- `q` tìm chuỗi con theo PN hoặc tên hàng, không phân biệt hoa thường. Bộ lọc `warehouseId`, `productId`, `lotId`, `movementType=IN|OUT`, `from` và `to`. Hai ngày nhận `YYYY-MM-DD`, bao gồm cả ngày đầu và ngày cuối theo `Asia/Ho_Chi_Minh`. Ngày sai hoặc khoảng ngày ngược trả 400.
- `page` bắt đầu từ 1, `size` nhận 25/50/100, mặc định 25. Cột sort được phép gồm `createdAt`, `warehouseCode`, `partNumber`, `productName`, `movementType`, `quantity`, `documentNumber`. Mặc định thời điểm giao dịch mới nhất trước, dùng ID giảm dần để phá hòa.
- Mỗi dòng trả ID giao dịch, thời điểm ghi, Kho, PN, tên hàng, ĐVT, loại nhập/xuất, số lượng dạng chuỗi thập phân và loại/mã chứng từ nguồn. Khi lọc theo lô, số lượng OUT là phần phân bổ của lô. Khi xem theo Kho + PN, số lượng OUT là số lượng của cả dòng PXK. Payload chỉ có dữ liệu vận hành.
- `documentId` và mã chứng từ của giao dịch trong kho được cấp tạo hyperlink theo [COMMON-DOC-REF-001](../architecture/FRONTEND.md#common-doc-ref-001). API chi tiết PNK kiểm `GR.VIEW` và scope Inbound. API chi tiết PXK kiểm `GI.VIEW` và phạm vi Outbound. Khi thiếu quyền, màn đích và API chi tiết trả 403 theo cơ chế hiện có.
- UI thêm dấu `+` khi nhập và `−` khi xuất. API và nghiệp vụ tồn kho giữ số lượng dương theo loại giao dịch.

## BA UAT trên Test

Web [localhost:5182](http://localhost:5182/inventory-transactions), API `localhost:31432`, PostgreSQL Test riêng `127.0.0.1:55432/mini_erp_test`, 59 migrations. Tài khoản `admin` và `approver` dùng mật khẩu Test từ `SEED_ADMIN_PASSWORD` và `SEED_APPROVER_PASSWORD`. `warehouse-staff` và `chief-accountant` dùng mật khẩu Test `role-users-test`.

1. Đăng nhập Admin, mở **Tồn kho → Lịch sử giao dịch**. Tìm `CB-INV31-CAT6` hoặc `Cáp mạng` và chọn Kho HCM. Kỳ vọng hai dòng nhập 3 từ `GR-2026-000001`, `GR-2026-000002` và một dòng xuất 1 từ `GI-2026-000001`. Lọc Xuất kho còn một dòng. Thử sort, đổi cỡ trang, reload và Làm mới.
2. Mở **Tồn hiện tại**, tìm cùng PN. Số tồn thực tế và khả dụng là 5. Bấm **Lịch sử** để xem ba dòng đúng Kho + PN. Back về Tổng hợp, bấm PN để xem Theo lô. Bấm **Lịch sử** trên lô của `GR-2026-000001` thấy nhập 3 và xuất 1. Lô của `GR-2026-000002` chỉ có nhập 3.
3. Mở mã PNK và PXK bằng Admin. Với Nhân viên kho, mã PXK vẫn là hyperlink. Màn đích và API PXK trả 403. Kế toán trưởng thiếu `INVENTORY.VIEW` nhận 403 khi tra API tồn.
4. PNK thu hồi độc lập là `GR-2026-000003`, PN `CB-INV32-RECALL`, nhập 2 tại HCM. Với Admin, thu hồi kèm lý do rồi xem lịch sử tồn và Lịch sử PNK. Gửi xem xét, xem xét và duyệt lại bằng tài khoản Test để khôi phục giao dịch.
5. Tài khoản `inv32-warehouse-scope` dùng mật khẩu Test `role-users-test`, có role Nhân viên kho và chỉ được gán kho `INV32-UAT` (ID 3). Dùng tài khoản này để truy cập URL/API của HCM (ID 1).

Để tái tạo dữ liệu nhập/xuất gốc, dùng fixture Test và `pnpm --filter api seed:demo --inventory-uat` theo [runbook INV3.1](inv3.1-stock-and-lots.md#ba-uat-trên-test). Trên HĐ của fixture, tạo và duyệt ĐNXK số lượng 1 cho dòng PR của hai lô `CB-INV31-CAT6` tại HCM. Tạo và duyệt PXK xuất 1 từ lô PNK đầu. Trên cùng Test DB, chạy `pnpm --filter api seed:demo --inventory-recall-uat` để thêm PNK độc lập. Tạo một kho trống và một tài khoản Nhân viên kho chỉ gán kho đó để tái tạo kiểm scope.

## Kiểm chứng

- **PASS PostgreSQL, 2 ca tích hợp có mở rộng assertions.** Inbound kiểm API trước và sau thu hồi qua luồng PNK thật, sự kiện Thu hồi, phân trang, sort, lọc ngày, kho ngoài scope, 403 khi thiếu quyền và trường dữ liệu được phép. Outbound kiểm giữ chỗ chưa sinh giao dịch, duyệt một dòng PXK dùng hai lô, lượng xuất từng lô và quyền mở PXK.
- **PASS web, 16 ca** trong Inventory, SideNav và architecture. Build API/web, typecheck web sau lượt chỉnh UI và `git diff --check` PASS. Full regression thuộc CI khi có PR.
- **PASS Chromium lượt đầu trên PostgreSQL Test.** Kiểm ở 1366×768 và 768×1024, thêm kiểm tràn ngang cấp trang ở 390×844. Đã sửa độ rộng ô tìm kiếm và ô ngày sau khi thấy placeholder bị cắt. Bảng cuộn ngang ở tablet để tới Chứng từ nguồn. Đã kiểm tìm theo tên, lọc loại và ngày, sort, Làm mới, reload/Back và hai đường drill-down. Đối chiếu [màn Theo lô đã nghiệm thu](../screenshots/inv3.1/06-theo-lo-drill-down.png). Ảnh baseline trước phản hồi BA: [Kho + PN](../screenshots/inv3.2/01-lich-su-kho-pn.png) và [Theo lô trên tablet](../screenshots/inv3.2/02-lich-su-theo-lo-tablet.png).
- **Graphify AST đã cập nhật.** Trình trích xuất báo thiếu parser tree-sitter cho 3 file SQL và giữ 42 nút từ 4 file ra ngoài tập quét hiện tại. Truy vấn INV3.2 đã chạy qua PostgreSQL Test. Đồ thị nằm trong `graphify-out/` cục bộ.

### Kết quả UAT được BA ủy quyền

Chạy trên Chromium 1366×768, API thật và PostgreSQL Test ở cổng 55432. UAT-01 đến UAT-06 đã BA PASS. Lượt này kiểm trực tiếp các phần chịu ảnh hưởng gồm dấu lượng, link nguồn và phân loại lỗi. Bộ ba giao dịch gốc của `CB-INV31-CAT6` trùng khớp trước và sau lượt kiểm.

| Ca | Kỳ vọng | Thực tế | Bằng chứng |
|---|---|---|---|
| UAT-07 | Thu hồi PNK đủ điều kiện, ghi audit và bỏ giao dịch nhập còn hiệu lực | **PASS.** Thu hồi `GR-2026-000003` từ UI trả 204. PNK về `DRAFT`, audit `RECALL`, giao dịch ID 5 biến mất và API trả `total: 0`. | [Danh sách sau thu hồi](../screenshots/inv3.2/05-uat07-sau-thu-hoi.png) |
| UAT-08 | Duyệt lại tạo đúng một giao dịch mới | **PASS.** Gửi xem xét, xem xét và duyệt qua REST API thật đều trả 204. PNK về `APPROVED`, audit `APPROVE`. API trả đúng một giao dịch IN ID 6, lượng `2`, trên UI là `+2`. | [Danh sách sau duyệt lại](../screenshots/inv3.2/06-uat08-sau-duyet-lai.png) |
| UAT-09 | Tài khoản chỉ có kho 3 không đọc được giao dịch HCM qua URL hoặc API | **PASS.** `/auth/me` trả kho `[3]`. URL gắn kho 1 hiện danh sách rỗng và nhãn kho được che. API trả 200 với `items: []`, `total: 0` khi gắn kho 1, kết hợp PN, chỉ gắn PN hoặc bỏ lọc. Admin xem được giao dịch HCM cùng truy vấn. | [Truy cập ngoài phạm vi kho](../screenshots/inv3.2/07-uat09-ngoai-pham-vi-kho.png) |
| UAT-10 | Quyền Inventory cho xem biến động và hyperlink. Quyền chứng từ kiểm ở đích | **PASS.** `warehouse-staff` có `INVENTORY.VIEW` và thiếu `GI.VIEW`. Lịch sử HCM có ba dòng, hiển thị `+3`, `+3`, `−1`. Link PXK trỏ `/goods-issues/1`. Khi bấm, trang đích hiện 403. API chi tiết cũng trả 403. | [Hyperlink trên lịch sử](../screenshots/inv3.2/08-uat10-link-pxk.png) · [403 tại đích](../screenshots/inv3.2/09-uat10-pxk-403.png) |

- **Common 409 PASS.** Cả hai PNK cũ đều trả 409 `GR_LINKED_TO_GOODS_ISSUE`. Dialog hiển thị lý do nghiệp vụ tiếng Việt và giữ lý do đã nhập. Gửi phiên bản cũ tới API thật trả 409 `STALE_WORKFLOW_CONTEXT` và hiển thị nút Tải lại dữ liệu. [Lỗi nghiệp vụ](../screenshots/inv3.2/03-loi-nghiep-vu-thu-hoi.png) · [Cảnh báo phiên bản](../screenshots/inv3.2/04-xung-dot-phien-ban.png)
- **Kiểm tự động lượt đối ứng PASS.** 20 ca web trong Workflow, PNK và Inventory, gồm bốn mã 409. Hai ca PostgreSQL trên instance regression riêng ở cổng 55433 PASS. Build API/web và `git diff --check` PASS. Browser không phát hiện page error. Review độc lập xác nhận thông báo, liên kết, dấu số và 403. Ảnh cảnh báo phiên bản được chụp lại sau hiệu ứng chuyển cảnh.
- **Backlog.** Common Input Double Padding được tách riêng khi bàn giao INV3.2 và đã nghiệm thu ở [B27](b27-common-input-padding.md). Full regression thuộc CI khi có PR.
