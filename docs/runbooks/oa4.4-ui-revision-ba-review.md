# OA4.4 UI Revision – BA Accepted

Nhánh `feat/workflow-eligibility`. Ngày 29/11/2026, BA xác nhận PASS và chấp nhận toàn bộ OA4.4, gồm UI01–UI08 và FIX01–FIX06. D01–D07, phân quyền, khóa giao dịch, audit và vòng đời nghiệp vụ tiếp tục theo OA4.4.

## Ma trận UI01–UI08

| Mục | Triển khai | Kiểm chứng | Ảnh trong `docs/screenshots/oa4.4-revision/` |
| --- | --- | --- | --- |
| UI01 | Hai panel và URL state. Card HĐ song song. Hai nhánh PR nối bằng CSS và hội tụ tại Tiếp nhận PR | Chromium kiểm bố cục và lựa chọn loại chứng từ | `01`, `02` |
| UI02 | Phân biệt chưa cấu hình, thiếu ứng viên, đủ điều kiện, đang tải và lỗi. Giải thích cách tính eligibility cấp nhóm | Unit/API kiểm nhóm rỗng và cấu hình thiếu quyền. Chromium kiểm card cảnh báo | `03` |
| UI03 | Hai tab giữ cùng draft, DataTable thành viên với thao tác gỡ có tooltip, preview và số tổng toàn tập | Chromium chuyển tab, đối chiếu nguồn Vai trò/Người dùng, kiểm scroll và lưu sau xung đột. API kiểm dedup và aggregate | `04`, `05`, `15` |
| UI04 | Cột chuyên biệt cho vai trò, người dùng quản trị và người xử lý chứng từ. Radio cho picker đơn. Khóa thành viên đã thêm | Web kiểm phân trang, select-all, tìm kiếm, refetch và phản hồi cũ. Chromium mở ba picker | `06`–`08` |
| UI05 | Common Picker Field đưa tìm và xóa vào input, có tên truy cập. Trường chỉ đọc ẩn icon | Web kiểm xóa tường minh và phản hồi theo ngữ cảnh. Chromium kiểm HĐ, PM và PR | `09`, `10`, `16`–`18` |
| UI06 | Trạng thái Khởi tạo theo bước. Cảnh báo riêng cho PR nháp, người đang được giao và receiver tương lai | API kiểm D04/D07. Chromium kiểm duyệt hợp lệ và cảnh báo trước/sau khi chuyển bước | `10`–`12` |
| UI07 | Conflict Alert chung. Nhóm tải lại và áp diff theo ID trên phiên bản mới. PR và PM giữ lý do và lựa chọn để kiểm lại ngữ cảnh | Chromium dùng hai phiên để kiểm giữ chỉnh sửa độc lập và tải lại phân công PR. API kiểm version và quyền mutation | `13a`–`14b` |
| UI08 | Nhãn chứng từ và thao tác theo thuật ngữ nghiệp vụ. Common FormDialog, DataTable, Button và Activity History | Chromium kiểm tiếng Việt và cách hiển thị chữ dài | `01`, `02`, `15` |

## Common UI và hợp đồng API

- `PeoplePicker` chia cột theo ngữ cảnh, phân trang phía server, giữ lựa chọn theo ID. `PersonPickerField` dùng nút tìm/xóa trong input. `PickerSelection` loại dòng khóa trước khi tính trạng thái select-all.
- `ConflictAlert` gom hướng dẫn và hành động tải lại trong một cảnh báo. Cấu hình nhóm áp hành động thêm/gỡ từ baseline cũ lên thành viên của phiên bản mới. Nếu hai phiên cùng thêm hoặc cùng gỡ một ID, mục đó đã đạt trạng thái mong muốn. Sửa độc lập của phiên khác được giữ. Preview chạy lại trước bước xác nhận.
- PR Reassign tải lại version và người được giao, kiểm vòng/bước và capability từ API. Picker chạy lại trên ngữ cảnh mới. PM lấy version và quyền của HĐ vừa tải. Mutation cần thao tác xác nhận tiếp theo của người dùng.
- Preview nhóm đã lưu/chưa lưu bổ sung `eligibleTotal` và `ineligibleTotal` tính từ tập ứng viên đã dedup, trước bộ lọc và phân trang. `total` tiếp tục là số hàng khớp bộ lọc. Không có migration.

## Môi trường, regression và bàn giao

- API regression dùng PostgreSQL Test biệt lập `mini-erp-oa44-test` cổng 5544, UAT dùng `mini-erp-oa44-uat` cổng 5545. Hai instance dùng database `mini_erp_test`, owner `oa44_test` và tmpfs riêng.
- Chromium kết nối API thật cổng 3144 và Web cổng 5184. Evidence OA4.4 trước revision nằm tại `docs/screenshots/oa4.4/`. Ảnh revision và trace mới lưu tại `docs/screenshots/oa4.4-revision/` và `artifacts/evidence/oa4.4-revision/`.
- Full API đạt **341/341** test (24 suite), full Web đạt **171/171** test (22 file). Build API/Web và `git diff --check` đạt.
- UAT chính tại 1366×768 và 1920×1080. Kiểm thêm nhóm nhiều thành viên tại 1024×640. Fixture gồm nhân sự có mã và tên dài, người dùng không đủ điều kiện và hai phiên ghi cùng nhóm. Xung đột PM dùng chung mẫu phục hồi, visual evidence xung đột tập trung vào cấu hình nhóm và PR Reassign.
- Log giữ cảnh báo pg driver và kích thước bundle Vite đã ghi nhận ở OA4.4.

## Carryover và Git

Cutover pool legacy và Clean Reset thuộc OA4.5 theo phạm vi và phê duyệt riêng. Thiết kế lại giao diện HĐ legacy thuộc OA6. Bootstrap timeout và cảnh báo pg driver theo dõi ở OA7. Vite còn cảnh báo kích thước bundle.

## FIX01–FIX06 · Xác nhận cuối

| Mục | Kết quả |
| --- | --- |
| FIX01 | DataTable có chiều rộng theo vùng nội dung, chiều cao hữu hạn và vùng cuộn riêng. Chỉ mount bảng của tab đang mở để đo đúng cột. Chromium xác nhận bảng ứng viên rộng hơn 850 px trong dialog. |
| FIX02 | Radio và checkbox dùng cùng kiểu ô căn giữa, không hiển thị dấu ba chấm cạnh control. Mã và tên dùng GridText của DataTable để cắt chữ và hiện tooltip khi bị cắt. Giữ chọn, phân trang và khóa dòng đã thêm. |
| FIX03 | Dialog nhóm và picker giữ chiều cao theo viewport, header/footer nằm ngoài vùng cuộn. Chromium kiểm chuyển tab và tìm kiếm với kết quả rỗng hoặc đã lọc. |
| FIX04 | ConflictAlert dùng bố cục flex xuống hàng. Nút tải lại giữ chữ trên một dòng, xuống dưới và căn phải khi thiếu chỗ. Chromium kiểm trong PR Reassign. |
| FIX05 | Giảm padding và khoảng cách trong ba card, đặt cảnh báo sau các trường chính, căn hàng trạng thái và phân công lại. Chromium cuộn đến tổng thanh toán và kiểm nội dung cuối nằm trên footer. |
| FIX06 | Card cùng hàng dùng cùng chiều cao và căn nút xuống đáy, giữ đường nối theo tâm nhánh. Khi tải lại PR Reassign, so ID đã chọn với ID người xử lý mới nhất và chặn gửi lại nếu trùng. Chromium kiểm thông báo cụ thể và lý do vẫn còn. |

Đối chiếu D02 với giao diện và guard hiện hành của API cho thấy đổi hoặc gỡ PM đang lưu bắt buộc có lý do sau khi trim. Phân công lần đầu được phép bỏ trống lý do. Chưa tái hiện riêng xung đột PM trong lượt này.

Đạt 38/38 test liên quan trong 3 suite PeoplePicker, Procurement và Sales Contracts. Web build và `git diff --check` đạt. UAT tập trung dùng Chromium với API thật và PostgreSQL Test biệt lập tại 1366×768. Full regression, full UAT và viewport khác có kết quả lịch sử ở trên.

Bốn ảnh mới trong `docs/screenshots/oa4.4-revision/`

- `fix-01-bang-ung-vien-1366.png` — bảng ứng viên.
- `fix-02-common-picker-1366.png` — picker người xử lý.
- `fix-03-conflict-alert-1366.png` — nút tải lại trong PR Reassign.
- `fix-04-tab-nguoi-phe-duyet-1366.png` — ba card, danh sách hàng hóa và footer.

Trạng thái **BA Accepted**. Hai container Test/UAT OA4.4 hiện đã dừng và dùng tmpfs, nên fixture cũ cần được dựng lại khi kiểm chứng tiếp. API và Web UAT hiện đã dừng. Ca xung đột PM chưa được tái hiện riêng trên Chromium. FIX01–FIX06 dùng 38 test liên quan và UAT tại 1366×768, còn số liệu full regression và các viewport khác là kết quả trước các sửa cuối.
