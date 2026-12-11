# B23 — Lưu người duyệt dự kiến trên PO và ĐNNK

**CLOSED, 12/12/2026.** BA UAT PASS toàn bộ, gồm dirty state. Baseline `c9e8d02`, nhánh `feature/b23-common-document-save`. Quy tắc và ca nghiệm thu ở [COMMON-DOC-SAVE-001](../architecture/FRONTEND.md#common-doc-save-001), [03](../03-BUSINESS-RULES.md) và [05, B23-S1…S5](../05-ACCEPTANCE-TESTS.md#common-document-save--gap-b23-po-và-đnnk).

## Khảo sát

| Chứng từ | Kết quả đối chiếu |
|---|---|
| HĐ bán | Form giữ Sales và PM theo header, khôi phục từ chi tiết và áp dụng validation theo intent lưu/kích hoạt. |
| PR | Lưu người duyệt và người tiếp nhận dự kiến. Kiểm các lựa chọn đã đổi khi lưu, kiểm lại cả hai khi gửi. |
| PNK | GR14 lưu người xem xét và người duyệt dự kiến, kể cả khi mới chọn một người. |
| PO | Picker khởi tạo trống mỗi lần mở form. Dữ liệu đã tham gia dirty state nhưng payload chỉ có ID khi gửi duyệt. Header và API chi tiết thiếu trường dự kiến. |
| ĐNNK | Cùng nguyên nhân với PO. Phạm vi ứng viên phụ thuộc kho nhập và chi nhánh. |

## Implementation và dữ liệu

POST tạo và PATCH sửa PO/ĐNNK nhận `draftApproverId`. Bỏ trường giữ nguyên khi sửa, `null` xóa, ID mới phải hợp lệ. GET chi tiết trả `draftApproverId` và `draftApproverName`. Khi ĐNNK đổi kho, backend kiểm lại cả lựa chọn cũ theo GRR-WF-03. Gửi ngay từ form dùng `submitApproverId` và ghi cả người dự kiến lẫn phân công trong transaction gửi hiện hành.

Module sở hữu dùng lại bộ kiểm ứng viên, quyền, scope, trạng thái, version và transaction hiện có. Hai editor dùng lại PersonPickerField, DocumentDossierPanel và dirty guard. Edit so sánh với dữ liệu đã lưu để bật Lưu. Create cho phép lưu dữ liệu hợp lệ đã lấy từ nguồn. View hiển thị lựa chọn dự kiến ở Nháp. Ô lịch sử vẫn đọc workflow node của vòng tương ứng.

Migration `DocumentDraftApprovers1736467200000` thêm `draft_approver_id int NULL REFERENCES users(id)` trên `purchase_orders` và `goods_receipt_requests`. Bản ghi trước migration nhận NULL. Rollback xóa hai cột, làm mất giá trị dự kiến đã nhập sau migration. Node, vòng và thông báo nằm ở các bảng riêng.

Dev `localhost:5442/mini_erp` có migration cuối `Branches1735430400000`. Còn 10 migration trước B23 và migration B23. Chỉ đọc trạng thái Dev. Test UAT tại cùng instance, database `mini_erp_test`, đã đủ ba migration INV2.7 nên chỉ áp dụng B23. Jest chạy trên PostgreSQL Test cô lập ở cổng 55442 để bảo toàn dữ liệu UAT.

## Kiểm chứng

- Ba suite API PO workflow, inbound và branches có 89 ca. Lượt đầu 88 PASS, một assertion mới đọc nhầm cột ID của bảng node ĐNNK. Đã sửa truy vấn kiểm tồn tại và chạy lại ca lỗi thành công. Sau khi bổ sung tình huống đổi ứng viên và đổi kho, hai ca B23 và I-GRR-03 đều PASS. Suite branches đã kiểm rollback và migrate lại.
- Web chạy sáu suite procurement, purchase needs, PR dossier, list actions, GR và GRR finance, 49 PASS. Hai ca UI B23 bổ sung PASS. Typecheck API/web, build hai ứng dụng và kiểm tra diff thành công.
- Chromium thật kiểm tra Lưu bật khi chỉ đổi người, qua tab vẫn giữ giá trị, Hủy bỏ và điều hướng sidebar mở guard. Hủy lựa chọn rồi Gửi duyệt hiển thị lỗi tại picker. Xóa người và thêm PDF ở tab Hồ sơ trong cùng lần Lưu trả 204 ở cả hai chứng từ. Tải lại xác nhận trường trống và file đã lưu. Đổi kho ĐNNK sang HN-UAT loại người không hợp lệ và hiện lý do.
- Gửi duyệt trực tiếp sau khi chọn người và thêm PDF trên hai bản Nháp riêng trả 204. Tải lại thấy Chờ duyệt và file. Đối chiếu DB sau thao tác: mỗi bản đã gửi có một vòng và một thông báo. Hai bản chỉ lưu vẫn ở Nháp, vòng 0, không có node hay thông báo.
- Đã xem picker và footer ở 1366×768 và 2560×1440. Footer giữ thứ tự Hủy bỏ, Hủy chứng từ, Lưu, Gửi duyệt. Ảnh ở [docs/screenshots/b23/](../screenshots/b23/), gồm 01–02 cho picker hai kích thước và 03–04 cho guard khi điều hướng.

## BA UAT

1. Đăng nhập `purchaser` trên [web Test](http://localhost:5193). Mở [PO-2026-000004](http://localhost:5193/purchase-orders/4) và [GRR-2026-000001](http://localhost:5193/goods-receipt-requests/1). Hai bản Nháp có sẵn người dự kiến và hồ sơ bổ sung `B23-UAT.pdf`.
2. Xóa người, chuyển sang Hồ sơ, thử rời trang rồi chọn Tiếp tục sửa. Lưu, tải lại và kiểm tra lựa chọn trống. Chọn người khác đủ điều kiện, sửa thông tin hoặc thêm file và lưu từ tab khác.
3. Thử gửi khi thiếu người, sau đó chọn người và gửi cùng thay đổi chưa lưu. Có thể đối chiếu [PO-2026-000005](http://localhost:5193/purchase-orders/5) và [GRR-2026-000007](http://localhost:5193/goods-receipt-requests/7), đã gửi tới `approver` cùng file `B23-submit.pdf`.
4. Kiểm Create PO từ nhu cầu còn lại của PR-2026-000004. Kiểm Create ĐNNK từ PO-2026-000002. Lặp lại Lưu với picker trống hoặc đã chọn.

## Final UI fix

- PO và ĐNNK hiển thị Vai trò của người duyệt đã chọn trong thẻ workflow, lấy từ bộ kiểm ứng viên như PNK và PR. ĐNNK chỉ tra khi đã chọn kho.
- Nút lưu PO đổi từ `Lưu PO` thành `Lưu` theo Common Document Footer. Bỏ khóa i18n `needs.savePo`.
- Kiểm chứng: typecheck web, hai suite procurement và purchase needs 31 PASS, `git diff --check`. Full regression do CI chạy.
