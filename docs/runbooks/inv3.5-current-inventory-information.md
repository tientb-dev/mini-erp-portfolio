# INV3.5 — Thông tin hàng hóa hiện tại (B24)

**13/12/2026 · CLOSED · BA PASS toàn bộ INV3.5 (B24).** Quy tắc đã duyệt nằm tại [03 §5b](../03-BUSINESS-RULES.md), tiêu chí I-CUR-01…03 tại [Acceptance Tests](../05-ACCEPTANCE-TESTS.md) và thứ tự checkpoint tại [roadmap INV3](inv1-inventory-specification.md#10-roadmap).

## Baseline và kết quả đối chiếu

- Local `main`, tracking ref `origin/main` và ref thực tế trên remote cùng ở `2c2317152836660aae2ca800a4756bcbd9e23930` (PR #59). [CI main đúng SHA](https://github.com/tientb-dev/mini-erp-portfolio/actions/runs/49007460980) PASS. Nhánh triển khai `feat/inv3-5-current-information`.
- PNK lưu SN, vị trí và hai ngày bảo hành tại `goods_receipt_details`. Hàng có SN có một chi tiết cho từng đơn vị, hàng không SN có một chi tiết cho cả dòng. Từ Chờ duyệt, chi tiết PNK bị khóa. Khi duyệt, Inventory tạo một lô cho mỗi dòng PNK và một bản ghi tồn cho từng SN, liên kết chi tiết PNK. Lô và SN chưa có thuộc tính vị trí/bảo hành riêng. Xem [GR service](../../apps/api/src/modules/inbound/gr.service.ts), [Inventory facade](../../apps/api/src/modules/inventory/inventory.service.ts) và [ADR-0013](../architecture/decisions/ADR-0013-inventory-provenance.md).
- Tra cứu SN hiện join vị trí/bảo hành từ chi tiết PNK và ẩn các trường này khi PNK nguồn không đọc được. Kết quả tìm SN giới hạn theo kho. `INVENTORY.VIEW` và `user_warehouses` bảo vệ các màn Inventory. Danh sách Theo SN có `IN_STOCK` và `RESERVED`. Tra cứu SN còn đọc được `ISSUED` và xác định chứng từ xuất có hiệu lực. Chưa có quyền cập nhật hoặc lịch sử thuộc tính hàng hóa trong Inventory. Xem [Inventory controller](../../apps/api/src/modules/inventory/inventory.controller.ts), [tra cứu SN](../../apps/api/src/modules/inventory/inventory-trace.ts) và [Permissions §5](../04-PERMISSIONS.md#5-sn-và-gr).
- Danh mục có kiểm tra vị trí Active, cùng kho và khóa chia sẻ với thao tác sửa/ngừng vị trí. Điều kiện khóa đổi kho hiện chỉ xét tham chiếu từ chi tiết PNK. PNK kiểm cặp ngày bảo hành và thứ tự ngày theo GR-DET-05. Vị trí đang dùng mà sau đó ngừng hoạt động vẫn xem được trên chứng từ. Xem [Storage Locations](../../apps/api/src/modules/master-data/storage-locations.ts) và [Business Rules](../03-BUSINESS-RULES.md).
- Thu hồi PNK đã duyệt kiểm điều kiện ở module sở hữu và đảo tác động Inventory trong một transaction. Khi đủ điều kiện, facade xóa lô, SN và giao dịch nhập còn hiệu lực, giảm số dư, giữ chi tiết PNK và lịch sử workflow. Duyệt lại tạo ID lô/SN mới từ chi tiết PNK sau khi chỉnh. SN đã được xuất qua PXK có hiệu lực chặn thu hồi. [ADR-0004](../architecture/decisions/ADR-0004-inventory-model.md) giữ cơ chế này. [PRE-INV3 Q3](pre-inv3-readiness.md#5-quyết-định-ba) hoãn quyết định về metadata sau thu hồi đến INV3.5.

## Phương án discovery trước khi BA chốt

| Câu hỏi | Phương án đề xuất |
| --- | --- |
| **Q1 · Đối tượng, trạng thái và phạm vi số lượng.** Cho sửa SN đang giữ chỗ không? Với lô không SN đã xuất một phần hoặc có lượng giữ chỗ, thay đổi áp dụng tới lượng nào? Có cho xóa vị trí hoặc cặp ngày bảo hành đã khai báo? | Mỗi SN sửa độc lập khi `IN_STOCK` hoặc `RESERVED`. Mỗi lô không SN còn tồn thực tế sửa một bộ thông tin cho toàn bộ lượng còn trong kho, gồm lượng giữ chỗ. Lô hết tồn và SN đã xuất chỉ đọc. Không chia lô, không áp hồi tố vào phần đã xuất. Cho phép bỏ trống vị trí và xóa cả cặp ngày. Áp dụng kiểm tra cặp ngày của GR-DET-05 cho Inventory. |
| **Q2 · Quyền cập nhật, xem và xem lịch sử.** Role nào được cập nhật mặc định? Nếu có quyền xem Inventory cùng kho nhưng thiếu quyền đọc PNK, có được xem thông tin hiện tại, giá trị khởi tạo từ PNK và lịch sử trước/sau không? | Dùng lại `INVENTORY.VIEW` và `user_warehouses` làm điều kiện nền, thêm quyền Inventory riêng cho ghi vì quyền hiện có dành cho xem, khai báo PNK hoặc quản trị danh mục. Đề xuất cấp mặc định cho ADMIN, Thủ kho và Nhân viên kho, luôn kiểm kho kể cả gọi API trực tiếp. Khi BA xác nhận, thuộc tính Inventory và lịch sử theo quyền Inventory. PNK và nút truy vết giữ quyền của chứng từ sở hữu. |
| **Q3 · Thu hồi và duyệt lại.** Sau lần cập nhật hiện tại, vẫn cho thu hồi theo điều kiện hiện hành hay cập nhật thuộc tính được tính là điều kiện chặn? Khi duyệt lại, có mang theo giá trị đã cập nhật không, và ai xem được lịch sử vòng cũ ở đâu nếu đối tượng tồn đã mất? | Giữ điều kiện thu hồi đã nghiệm thu. Lưu audit theo vòng nhập đủ để tra lại sau khi lô/SN bị xóa, có định danh nguồn, người, thời điểm và snapshot trước/sau. Khi duyệt lại, khởi tạo thông tin hiện tại theo chi tiết PNK của lần duyệt mới. Lịch sử cũ chỉ hiện khi xem vòng nhập cũ, theo kho và quyền đọc được BA chốt. Cần BA xác nhận điểm xem lịch sử vòng cũ. |
| **Q4 · SN đã xuất.** “Thông tin gần nhất có căn cứ” là giá trị hiện tại cuối cùng lúc xuất hay giá trị lúc nhập? Cần hiển thị thế nào nếu chưa cập nhật lần nào? | Hiển thị chỉ đọc giá trị cuối cùng của vòng nhập tại lần xuất có hiệu lực, gắn nhãn thông tin tại thời điểm xuất. Nếu chưa từng cập nhật, giá trị khởi tạo từ PNK là giá trị cuối cùng, theo quyết định quyền ở Q2. |
| **Q5 · Vị trí lưu đã được dùng tại Inventory.** Có mở rộng điều kiện khóa đổi kho trong STORAGE-LOC-001 sang vị trí được chọn lần đầu qua Inventory không? | Khóa đổi kho từ lần sử dụng đầu tiên qua PNK hoặc Inventory, kể cả sau khi thay vị trí khác hoặc thu hồi PNK. Chỉ chọn mới vị trí Active cùng kho. Vị trí đã ngừng vẫn đọc được khi đang gắn hoặc có trong lịch sử. |

## Quyết định BA và phạm vi triển khai

- BA duyệt Q1, Q2 và Q5. Q3 chốt xóa lịch sử cùng vòng bị thu hồi, giữ lịch sử workflow PNK. Q4 chốt bảo hành lúc xuất và lịch sử cập nhật cho SN đã xuất, vị trí hiện —, dữ liệu vị trí và kho hiện hành vẫn lưu. Xem quy tắc và quyền tại [03 §5b](../03-BUSINESS-RULES.md) và [04 §5](../04-PERMISSIONS.md#5-sn-và-gr). Kho ảo chuyển sang [discovery Outbound](../architecture/OPEN-QUESTIONS.md). B28 giữ tại [Gap Analysis](inv0-inventory-discovery.md#9-backlog-reconciliation).
- **Tra cứu SN** có Cập nhật thông tin và Lịch sử cập nhật. **Theo SN** giữ liên kết Tra cứu SN. **Theo lô** dùng Common Row Action Menu cho lô không SN. Tham chiếu trước thay đổi từ [Tra cứu SN INV3.4](../screenshots/inv3.4/01-tra-cuu-sn.png) và [Theo lô INV3.1](../screenshots/inv3.1/06-theo-lo-drill-down.png). Dùng Common FormDialog, DocumentDatePicker và ActivityHistoryTable.
- Migration `1736640000000` tạo bản ghi thông tin Inventory theo SN/lô, audit theo bản ghi và dấu sử dụng vị trí độc lập. Vòng chưa sửa lấy dữ liệu từ chi tiết PNK. PATCH có thể bỏ trường để giữ nguyên hoặc gửi `null` để xóa. Ngày API dùng `YYYY-MM-DD`. PATCH hụt điều kiện trạng thái trả 409. Cập nhật và audit commit cùng transaction. Khóa lô/SN đồng bộ với xuất/thu hồi. Khóa ngoại cascade xóa thông tin và audit khi xóa lô/SN.
- Migration ghi nhận các vị trí còn được chi tiết PNK tham chiếu lúc triển khai và các lượt chọn mới sau đó. Các tham chiếu đã bỏ trước migration thiếu dấu vết ID bền vững để khôi phục chính xác. Migration down chặn nếu đã có dữ liệu cập nhật hoặc dấu sử dụng chỉ còn trong bảng mới. Hoàn tác khi có dữ liệu cần khôi phục bản sao lưu phù hợp.

## Kiểm chứng kỹ thuật

| Phạm vi | Kết quả |
| --- | --- |
| PostgreSQL Test cô lập | **125/125 PASS** ở `inbound.int.spec.ts`, `outbound.int.spec.ts`, `authorization.int.spec.ts`. Gồm quyền đọc/ghi, ngoài kho, cặp ngày và vị trí không hợp lệ, retry no-op, hai cập nhật đồng thời, SN giữ chỗ và đã xuất, lô hết tồn, bảo toàn PNK và tồn, xóa audit khi thu hồi, vòng mới khi duyệt lại và migration up/down/up. Smoke test với audit đang có xác nhận down bị chặn và số bản ghi giữ nguyên. |
| Web | **37/37 PASS** ở Inventory, danh mục và PNK. Kiểm lại Inventory **7/7 PASS** sau thay đổi focus và ngữ cảnh dialog. Build API, build web và typecheck web PASS. Vite còn cảnh báo kích thước chunk. |
| Chromium và Quality Gate | **PASS** ở 1366×768, 2560×1440, 768×1024 và 390×844. Kiểm lưu SN giữ chỗ, lưu lô còn tồn, đối chiếu số lượng/giá trị, lỗi cặp ngày, lịch sử mới nhất trước, SN đã xuất, người chỉ xem và PNK 403. Sửa focus ô Vị trí lưu sau khi tải, kiểm lại focus và Esc với dữ liệu chưa lưu. Cột thao tác ở mép phải và menu mở đủ hai mục tại hai kích thước desktop. Dialog trên tablet/điện thoại nằm trong viewport, footer còn thao tác được. Không có lỗi JavaScript hoặc HTTP 5xx trong lượt Playwright cuối. |
| Graphify và kiểm tra diff | `graphify update .` PASS. AST hiện thiếu parser cho ba tệp SQL đứng riêng. `git diff --check` PASS. Full regression của nhánh dành cho CI sau khi BA PASS. |

Ảnh Chromium [cập nhật SN](../screenshots/inv3.5/01-cap-nhat-sn-1366.png), [lịch sử trước/sau](../screenshots/inv3.5/02-lich-su-cap-nhat-sn-1366.png), [SN đã xuất](../screenshots/inv3.5/03-sn-da-xuat-1366.png), [menu lô 2560](../screenshots/inv3.5/04-menu-lo-2560.png), [menu lô 1366](../screenshots/inv3.5/05-menu-lo-1366.png) và [dialog điện thoại](../screenshots/inv3.5/06-cap-nhat-sn-390.png).

## BA UAT trên Test

Fixture giữ lại tại PostgreSQL `127.0.0.1:55435/mini_erp_test`, API `127.0.0.1:31435` và web `127.0.0.1:5185`. Dùng tài khoản Admin và người duyệt được seed theo cấu hình Test. `warehouse-staff` thao tác ở HCM. `pm` chỉ xem Inventory ở HCM trong fixture. Dữ liệu được tạo bằng hai kịch bản thực tế trong `outbound.int.spec.ts` và có vị trí Active ở HCM/KTH cùng vị trí Inactive ở HCM.

| Ca BA | Thao tác và kỳ vọng |
| --- | --- |
| I-CUR-01 · SN giữ chỗ | Mở [SN-3](http://127.0.0.1:5185/serial-lookup?serialId=3), đổi vị trí sang `INV35-A02`, sửa hoặc xóa cặp bảo hành. Tra cứu hiện dữ liệu mới. Lịch sử ghi người, thời điểm và thay đổi mới nhất. PNK gốc vẫn hiển thị chi tiết tại lần nhập. |
| I-CUR-02 · Lô không SN | Mở [lô CB-1](http://127.0.0.1:5185/inventory?view=lots&lotId=2) đã xuất một phần, còn tồn 1. Xem lịch sử và cập nhật qua menu dòng. Số lượng và giá trị tồn giữ nguyên. Bộ chọn HCM chỉ đưa vị trí Active trong HCM. |
| I-CUR-02 · Người chỉ xem | Với `pm`, mở SN-3 để xem thông tin và lịch sử. Màn không có nút cập nhật. Link PNK gốc dẫn đến 403 và SN-4 ngoài kho không xuất hiện trong tìm kiếm. |
| I-CUR-03 · SN đã xuất | Mở [SN-1](http://127.0.0.1:5185/serial-lookup?serialId=1). Vị trí hiện —, bảo hành lúc xuất và lịch sử vẫn xem được. |
| I-CUR-03 · Thu hồi và duyệt lại | Dùng Admin với [SN-4](http://127.0.0.1:5185/serial-lookup?serialId=4) ở KTH, chọn `INV35-K01` hoặc sửa bảo hành. Mở [PNK GR-2026-000003](http://127.0.0.1:5185/goods-receipts/3), Thu hồi rồi khai báo lại chi tiết và duyệt qua hai bước bằng tài khoản Test phù hợp. Tìm lại theo mã SN sau duyệt. Thông tin theo chi tiết PNK mới, lịch sử cập nhật trống, lịch sử workflow PNK còn đủ. Nếu đã dùng `INV35-K01`, kho trực thuộc của vị trí vẫn khóa. |

## Đối ứng BA UI03–05

- **UI03.** Common History dùng tùy chọn `hideAction` riêng cho Inventory. Cột Nội dung thay đổi rộng hơn hai cột còn lại cộng lại ở 1366×768. Dữ liệu trước/sau dài xuống dòng trong bảng, nút Đóng vẫn tiếp cận được. [Trước](../screenshots/inv3.5/02-lich-su-cap-nhat-sn-1366.png) · [Sau](../screenshots/inv3.5/ui-03-lich-su-1366.png)
- **UI04.** Lô không SN có hai thao tác Thông tin hàng hóa và Lịch sử cập nhật. Dialog Thông tin hàng hóa hiển thị trường nhập hoặc text từ `canUpdate`. Lưu giữ dialog mở, Hủy bỏ phục hồi trường và nút X/Esc gọi Common Dirty Guard khi cần. [Menu](../screenshots/inv3.5/ui-04-menu-lo-1366.png) · [Được cập nhật](../screenshots/inv3.5/ui-04-thong-tin-lo-1366.png) · [Chỉ xem](../screenshots/inv3.5/ui-04-lo-chi-xem-1366.png)
- **UI05.** Tra cứu SN hiển thị input ngay trong card khi đủ điều kiện, với Lịch sử cập nhật ở đầu card. Truy vết giữ bố cục hai vùng trên desktop. Ở 390×844, các trường xếp dọc và thao tác cuối card tiếp cận bằng cuộn trang. [Desktop](../screenshots/inv3.5/ui-05-tra-cuu-sn-1366.png) · [Điện thoại](../screenshots/inv3.5/ui-05-tra-cuu-sn-390.png)

Kiểm chứng tập trung **62/62 PASS** ở Inventory, Master Data, Role, Workflow và PNK. Build/typecheck web, Chromium và Graphify AST PASS. Chromium chạy với API và PostgreSQL Test ở 1366×768, 2560×1440, 768×1024 và 390×844. Đã kiểm focus khi tải dialog, ngày không hợp lệ, khôi phục giá trị ban đầu, Hủy bỏ, lưu tại chỗ, trạng thái chỉ đọc và cảnh báo khi đóng, đổi SN hoặc rời màn. Lượt cuối không có lỗi JavaScript hoặc HTTP 5xx. Review độc lập xác nhận giữ locale của bản nháp, focus dialog và mã/tên vị trí chỉ xem. Giá trị fixture trước lượt kiểm được phục hồi. Các lượt lưu thử vẫn xuất hiện trong lịch sử Test. UAT01–04 giữ kết quả BA PASS.

## BA Acceptance và closure

- BA chấp nhận UAT01–04, UI03–05 qua ảnh desktop/mobile và bằng chứng kỹ thuật về quyền, phạm vi kho, transaction, thu hồi và duyệt lại PNK.
- BA chấp nhận migration `1736640000000-InventoryCurrentInformation` ghi nhận tham chiếu PNK hiện có và các lượt sử dụng từ lúc triển khai. Lịch sử vị trí đã gỡ trước migration giữ theo dữ liệu có căn cứ.
- INV3.5 và B24 **CLOSED · BA PASS**. Toàn bộ INV3.1–INV3.5 đã được BA nghiệm thu. B28 ở backlog, kho khách hàng ở discovery Outbound.
- Giữ kết quả kiểm chứng đã PASS. Closure chỉ cập nhật tài liệu và rà diff. Graphify AST đã cập nhật ở lượt UI03–05. Full regression thuộc CI của PR.
