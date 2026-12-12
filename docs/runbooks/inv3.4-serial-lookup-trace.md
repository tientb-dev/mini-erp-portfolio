# INV3.4 — Tra cứu SN và truy vết chứng từ

**Trạng thái** CLOSED · BA PASS ngày 13/12/2026. BA nghiệm thu 5/5 ca UAT nghiệp vụ và toàn bộ UI-01–06, gồm Vertical Timeline và popup truy vết dòng PR. BA chấp nhận bằng chứng kỹ thuật và phân quyền. E03b và E03 tổng thể đã đóng. Nhánh `feat/inv3-4-serial-trace` trên baseline `4099a77`. [CI baseline 48995418819](https://github.com/tientb-dev/mini-erp-portfolio/actions/runs/48995418819) PASS.

## Căn cứ truy vết

- Chi tiết PNK → dòng PNK → dòng ĐNNK → dòng PO → dòng PR → HĐ. Lô có khóa dòng PNK và dòng PR; SN có khóa chi tiết PNK. PXK đang giữ chỗ lấy SN từ lựa chọn trên dòng PXK chờ duyệt. PXK đã xuất cần giao dịch serial OUT còn hiệu lực trỏ về đúng dòng PXK, đối chiếu lựa chọn chi tiết nhập, kho và trạng thái. ĐNXK lấy từ dòng nguồn của PXK. Luồng gốc dòng PR mở từ PR, PO, PNK, lô và SN. Nhánh PO/ĐNNK/PNK dùng khóa dòng, nhánh xuất dùng dòng ĐNXK/PXK và hiển thị liên kết lô phân bổ đã lưu.
- OA6.3b/c giới hạn xuất theo đúng dòng PR và HĐ. Khi thiếu quan hệ hoặc lịch sử, hiển thị phần có bằng chứng theo TRACE-06. Ví dụ mất bằng chứng OUT thì giữ thông tin SN và luồng nhập xác thực được. Các ca đổi hàng hoặc đổi nguồn dùng dữ liệu liên kết đã lưu.
- BA xác nhận D04 ở vùng thông tin SN và TRACE-04 ở từng nút trong luồng. [Quyền](../04-PERMISSIONS.md) và [E03b.3](../05-ACCEPTANCE-TESTS.md) ghi quy tắc cho từng vùng.

## Hợp đồng API và giao diện

| Đọc | Dữ liệu / quyền |
|---|---|
| `GET /inventories/serial-lookup?q=…` | Tìm SN trong kho được cấp `INVENTORY.VIEW`. Trả tối đa 25 ứng viên, ưu tiên SN trùng chính xác, mỗi ứng viên có ID SN và PN để chọn đúng bản ghi. |
| `GET /inventories/serial-lookup?serialId=…` | Chi tiết theo ID chính xác, bao gồm SN trong kho, đang giữ chỗ và đã xuất. Ngoài phạm vi kho trả 404. Cặp HĐ ngoài quyền trả rỗng ở vùng thông tin SN. Loại chứng từ dùng để trình bày luồng. Nút ngoài quyền chỉ có mã và trạng thái cùng cờ đọc. Nút có quyền dùng danh sách trường cho phép gồm ID điều hướng, số lượng và sự kiện workflow cần hiển thị. |
| `GET /inventories/line-trace?entry=PR\|PO\|GR\|LOT\|SN&id=…` | Kiểm quyền trên điểm vào. PR/PO/GR dùng ID dòng, LOT/SN dùng ID tồn kho. Gốc hoặc điểm vào không đọc được trả 404. Cây trả quan hệ cha theo vị trí trong kết quả. Dòng hàng HĐ hiện khi dòng PR có tham chiếu và người dùng đọc được HĐ. Lô/SN và phân bổ lô cần quyền Inventory theo kho cùng quyền đọc nút chứa thông tin. |

Workflow dùng `DocumentWorkflowStepper` 30px và `ApprovalStatusChip`. Với PR, PO, ĐNNK, PNK, lấy sự kiện theo vòng hiện hành. Với ĐNXK/PXK một cấp, lấy sự kiện từ lần gửi gần nhất và cắt tại lần thu hồi tiếp theo. HĐ dùng sự kiện lập/chốt theo lịch sử thực. Cấu hình ứng viên và người được giao hiện tại không cung cấp danh tính người đã xử lý. Vùng chi tiết tra cứu và dialog dòng PR dùng Common `ListPageLayout`, `FormDialog`, `GridText`. [INV-UI-001](../architecture/FRONTEND.md#inv-ui-001)

## Kiểm chứng theo VERIFY-001

| Phạm vi | Kết quả |
|---|---|
| E03b | REST/Test PASS với SN đã xuất nối đủ PXK, ĐNXK, PNK, ĐNNK, PO, PR và HĐ. SN giữ chỗ hiện PXK chờ duyệt; SN trong kho hiện nguồn nhập. |
| E03b.1, I-TR-01/02/05 | Test PostgreSQL PASS với 2 PO, 3 ĐNNK, 2 PNK, số lượng theo nhánh, mắt xích lô/SN và phân bổ PXK. Hai dòng PR cùng PN giữ luồng độc lập. Năm điểm vào dẫn cùng gốc. SN trùng trên hai PN trả hai ID chọn riêng. Bỏ bằng chứng OUT trong transaction kiểm thử chỉ làm mất nhánh xuất. Các ca chỉnh dữ liệu trong transaction đều rollback. |
| E03b.2, I-TR-03 | PNK đã thu hồi rồi duyệt lại dùng đúng người và thời điểm của lần duyệt hiện hành. Hủy sau thu hồi không khôi phục lần duyệt đã vô hiệu. |
| E03b.3, E04, I-TR-04/06 | REST/Test PASS. Nhân viên kho thấy HĐ ngoài quyền dưới dạng mã và trạng thái trong luồng, tham chiếu HĐ ở vùng thông tin bị che. Đọc trực tiếp HĐ/PXK bị từ chối. Điểm vào PR ngoài quyền trả 404. Tài khoản kho 3 tìm SN HCM nhận rỗng, gọi theo ID trả 404. Tài khoản thiếu quyền Inventory nhận 403. |
| Quality Gate | Chromium 1366×768 kiểm tìm/chọn SN, workflow, dialog dòng PR từ cả SN, dòng PR, dòng PO, dòng PNK và lô, xóa ô bằng bàn phím và điều hướng lịch sử theo đúng ID rồi Back. Kiểm thêm 768×768, review độc lập thêm 360×768. Đã sửa ô SN tự điền lại, nhãn tiến độ ĐNXK đã duyệt và hiện lô/SN trong cây, sau đó kiểm lại. |
| Regression | Targeted web Inventory, Procurement và architecture, build API/web, typecheck và `git diff --check`. Kết quả tổng hợp ở cuối runbook. Full regression theo CI. |

Ảnh sau vòng sửa ở 1366×768. [Tra cứu SN](../screenshots/inv3.4/01-tra-cuu-sn.png) · [Luồng dòng PR và workflow PO](../screenshots/inv3.4/02-luong-chung-tu.png)

## UAT trên Test

[Tra cứu SN](http://localhost:5184/serial-lookup) · [Tồn hiện tại](http://localhost:5184/inventory?view=serials) · [Lịch sử Theo SN](http://localhost:5184/inventory-transactions?view=serials). API `http://localhost:31434`, PostgreSQL Test `127.0.0.1:55432/mini_erp_test`. Dùng `admin` với mật khẩu Test từ `SEED_ADMIN_PASSWORD`. Dùng `warehouse-staff` hoặc `inv32-warehouse-scope` với thông tin đăng nhập Test trong [runbook INV3.2](inv3.2-inventory-transactions.md#ba-uat-trên-test).

| Bước BA | Kỳ vọng |
|---|---|
| Tìm `AX-000001-3` | Trong kho tại HCM. Nguồn nhập đi từ PNK về HĐ; không có đích xuất. |
| Tìm `AX-000001-2` | Đang giữ chỗ. Mở workflow PXK thấy bước Duyệt còn chờ. |
| Tìm `AX-000001-1` | Đã xuất. Vùng thông tin ghi là gần nhất. Kiểm đích xuất trước nguồn nhập; mở workflow PXK/PNK/PO để đối chiếu người và thời điểm. |
| Tại SN đã xuất, mở Truy vết dòng PR | Theo cây từ HĐ đến từng nhánh. Mở lô nhập và danh sách SN. Đối chiếu lô phân bổ của PXK và số lượng trên mỗi chứng từ. |
| Mở từ Tồn hiện tại hoặc Lịch sử theo SN sau khi lọc | Tra cứu kế thừa đúng SN. Back phục hồi danh sách nguồn và bộ lọc. |
| Đăng nhập `warehouse-staff` và tra SN HCM | Đối chiếu vùng thông tin HĐ bị che với nút HĐ mã/trạng thái trong luồng. Thử với tài khoản chỉ có kho 3 để xác nhận tìm SN HCM không có kết quả. |

Ba SN trên thuộc PN `RT-AX3000`, PNK `GR-2026-000001`. Fixture nền được chuẩn bị qua API nghiệp vụ ở INV3.3. Nếu làm mới Test đã được xác minh, tái tạo theo [runbook INV3.3](inv3.3-serial-history.md#ba-uat-trên-test). Ca thu hồi/duyệt lại dùng PNK độc lập của [INV3.2](inv3.2-inventory-transactions.md#ba-uat-trên-test). Kiểm thử branch và dữ liệu thiếu thực hiện trên Test bằng transaction rollback.

## Tổng hợp

Build API, build web kèm typecheck và targeted web 63/63 PASS. Vite cảnh báo kích thước chunk. Graphify AST cập nhật thành công; môi trường thiếu parser SQL nên graph không thể hiện các tệp SQL. BA đã nghiệm thu nghiệp vụ và UI-01–06. Dev và PROD không bị tác động. Fixture được giữ cho BA. INV3.5 nằm ngoài phase này.

## Đối ứng BA UI-01–06

- Tra cứu SN dùng đường nối giữa các chứng từ có quan hệ xác thực, tách đích xuất và nguồn nhập. HĐ không xác định được vai trò từ dữ liệu tham chiếu được phép đọc nằm ở nhóm HĐ liên quan. Workflow được phép đọc mở mặc định, có thể thu gọn. Mỗi nút có quyền đọc hiện tên loại, mã và trạng thái. Số lượng và tiến độ số lượng nằm ở cây PR. Vùng thông tin SN giữ vị trí khi cuộn tại desktop đủ chiều cao.
- Giữ năm điểm vào cây PR. Nút outlined có icon và tooltip nêu phạm vi. Dialog Common chỉ đọc rộng 900px ở desktop, giữ ngữ cảnh PN, tên hàng, số SN hoặc số chứng từ nếu có và mã PR đọc được. Cây có đường nối cha–con, giữ nhánh mua, nhập, xuất, lô, SN và lượng theo nhánh. Workflow thu gọn mặc định.
- Chromium 1366×768 kiểm đối ứng và sticky khi cuộn. Kiểm thêm 768×768 và 390×768, cây không tràn ngang. Review độc lập xác nhận sticky, ngữ cảnh dialog, Esc, và nút HĐ ngoài quyền không có link hoặc workflow. Popup nhiều nhánh dùng payload từ fixture PostgreSQL Test 2 PO / 3 ĐNNK / 2 PNK đã chuẩn bị và rollback. Chromium nạp payload tại điểm đọc để kiểm layout, giữ nguyên DB UAT. BA đã nghiệm thu nghiệp vụ và chấp nhận bằng chứng quyền từ lượt trước.
- [Tra cứu SN sau đối ứng](../screenshots/inv3.4/03-doi-ung-tra-cuu-sn.png) · [Vùng thông tin khi cuộn](../screenshots/inv3.4/04-giu-thong-tin-sn-khi-cuon.png) · [Cây PR nhiều nhánh](../screenshots/inv3.4/05-doi-ung-cay-pr-nhieu-nhanh.png) · [Lô, SN và nhánh xuất](../screenshots/inv3.4/06-doi-ung-nhanh-xuat-va-lo.png)

## Window focus refetch

QueryClient toàn ứng dụng chỉ cấu hình retry. TanStack Query mặc định đánh dấu dữ liệu stale ngay và refetch truy vấn stale khi nhận `visibilitychange` quay lại tab hiện. Một số truy vấn có staleTime riêng. App giữ màn đang mở khi `/auth/me` làm mới và còn cache, đồng thời xử lý phiên hết hạn và thay đổi quyền qua API client. Inventory List dùng placeholder trong cùng ngữ cảnh quyền, cùng overlay DataTable trên các dòng đã tải. DocDetail dùng trạng thái editor cục bộ và khóa lần khởi tạo editor, còn phiên bản ghi do backend kiểm. Hai bề mặt INV3.4 dùng isFetching để chèn thanh tiến trình vào luồng bố cục. Khi refetch, nội dung cache vẫn tồn tại nhưng cao độ thay đổi.

Đổi sang isLoading cho Tra cứu SN và Common dialog truy vết. Chromium headed chuyển hai tab bằng CDP và xác nhận visibility thực `hidden → visible`. Bản so sánh chỉ khôi phục điều kiện isFetching cũ qua intercept trong phiên kiểm, giữ lại cùng layout. Network dùng API Test thật và giữ request truy vết 500 ms để quan sát rõ:

| Bề mặt | Trước | Sau |
|---|---|---|
| Tra cứu SN | 6 lệnh gọi, gồm auth/me, 4 thông báo và serial-lookup. Tiêu đề luồng lệch 20 px rồi trở về. | 6 lệnh gọi cùng endpoint. Tiêu đề không dịch chuyển. |
| Dialog dòng PR | Lượt đo ghi 13 request: line-trace một lần, 6 endpoint nền hai lần. Mục đầu lệch 16 px. | Lượt đo ghi 7 request: line-trace và 6 endpoint nền. Mục đầu giữ vị trí, workflow đã mở tiếp tục mở. |

Ở lượt đo khi đã cuộn, Tra cứu SN giữ nguyên scrollTop và dialog chỉ lệch dưới 1 px. Số request dialog là số quan sát của từng lượt, vì bản sửa chỉ đổi điều kiện render thanh tiến trình, không đổi lịch refetch.

Kết luận phạm vi: cơ chế refetch là toàn hệ thống, lỗi bố cục trên hai bề mặt truy vết đã được sửa cục bộ. Giữ refetch, invalidation, optimistic locking và chính sách phiên/quyền. BA đóng backlog tối ưu window focus refetch. Giữ nguyên chính sách TanStack Query và giữ bản sửa dịch chuyển bố cục. Chỉ xem lại khi có bằng chứng hiệu năng thực tế.

Targeted web refinement PASS 124/124 ở 16 suite (Inventory, Procurement, Workflow, Common, permission và architecture). Build web, typecheck và git diff --check PASS. Graphify AST đã cập nhật. Kiểm trình duyệt đủ năm điểm mở dialog. BA đã nghiệm thu đối ứng UI.

## Đối ứng trực quan UI-01 và UI-06

- Tra cứu SN dùng timeline dọc có cột riêng cho trục và node chứng từ, theo hướng từ gần nhất về nguồn gốc. Đích xuất và nguồn nhập vẫn là các nhóm riêng. Trục ngắt ở chỗ thiếu quan hệ xác thực. Common Workflow Stepper nằm trong card, mặc định mở ở nút được phép đọc.
- Dialog dòng PR giữ tóm tắt trên đầu. Gốc HĐ → PR dẫn sang hai vùng Mua và nhập kho / Xuất kho. Cột đường cây nối tới các nhánh con, lô, SN và phân bổ đã lưu. Vùng hẹp xếp nhánh dọc. Workflow thu gọn mặc định. Engine, API, nghiệp vụ, quyền và chính sách refetch giữ nguyên.
- Review ảnh ở 1366×768 và 1920×1080. Vòng đầu cho thấy HĐ và PR xếp dọc chiếm phần đầu, còn đường cây dùng màu nền nhạt chưa nổi. Đã đưa gốc lên một hàng trên desktop, nối PR tới hai nhóm, dành thêm chiều rộng cho dialog và dùng màu primary cho đường cây. Kiểm lại đủ để phân biệt trục ngoài với bước workflow trong card, nhận ra gốc và hai nhánh từ màn đầu, theo dõi các nhánh cùng cấp khi cuộn. Kiểm thêm 768×768 và 390×768. Review độc lập xác nhận phân nhóm và trạng thái ngoài quyền.
- Dữ liệu kiểm gồm luồng nguồn nhập tuyến tính và cây Test nhiều nhánh từ payload fixture đã chuẩn bị trước. Giữ dữ liệu UAT hiện có. [Timeline 1366](../screenshots/inv3.4/07-timeline-sn-1366.png) · [Nguồn nhập khi cuộn](../screenshots/inv3.4/08-timeline-nguon-nhap-1366.png) · [Timeline 1920](../screenshots/inv3.4/09-timeline-sn-1920.png) · [Cây PR 1366](../screenshots/inv3.4/10-cay-pr-nhieu-nhanh-1366.png) · [Lô và phân bổ](../screenshots/inv3.4/11-cay-pr-lo-va-xuat-1366.png) · [Nhánh mua tuyến tính 1920](../screenshots/inv3.4/12-cay-pr-tuyen-tinh-1920.png) · [Cây PR nhiều nhánh 1920](../screenshots/inv3.4/13-cay-pr-nhieu-nhanh-1920.png)

Targeted web PASS 119/119 ở 15 suite. Build web, typecheck và git diff --check PASS. Graphify AST đã cập nhật. BA nghiệm thu đối ứng UI-01 và cây UI-06.
