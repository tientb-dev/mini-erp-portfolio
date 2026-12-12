# INV3.3 — Tra cứu và lịch sử Serial Number

**Trạng thái** CLOSED · BA PASS ngày 12/12/2026. BA nghiệm thu 6/6 ca UAT và toàn bộ đối ứng UI/UX, đồng thời chấp nhận kết quả kiểm chứng và cập nhật tài liệu. E03b và E03 tổng thể vẫn mở. Baseline `main` = `origin/main` tại `2cbe742`. [CI baseline 48961071378](https://github.com/tientb-dev/mini-erp-portfolio/actions/runs/48961071378) PASS.

## Audit và quyết định BA

- Trước INV3.3, lô đã có số đếm SN theo trạng thái và hệ thống đã ghi `inventory_serials` cùng `inventory_serial_transactions` trong transaction duyệt PNK/PXK. Chưa có danh sách từng SN hoặc truy vấn lịch sử SN. Giữ nguyên ghi nhận nghiệp vụ, schema, migration và quyền Inventory.
- INV3.3 thêm hai chế độ đọc trong hai màn Inventory hiện hữu. Dùng lại Common List và pattern drill-down theo khóa của INV3.1/3.2. Tổng hợp → lô theo Kho + PN, lô quản lý SN → SN theo Kho + PN + Lô, SN → lịch sử theo Kho + PN + Lô + SN. Từ hai danh sách SN, link PN đưa về lô.
- BA ngày 12/12/2026 tách E03a (INV3.3, giao dịch có hiệu lực và link PNK/PXK) và E03b (INV3.4, chuỗi PR/PO/ĐNNK/ĐNXK/HĐ đầy đủ). E03a có thể nghiệm thu độc lập. E03 tổng thể mở đến khi E03b đạt. Vị trí và bảo hành hiện tại thuộc INV3.5.

## Hợp đồng API

- `GET /inventories/serials` trả `{items, total}`. Mỗi dòng chứa ID SN, mã SN, trạng thái `IN_STOCK` hoặc `RESERVED`, khóa và nhãn Kho/PN/tên hàng, khóa lô và mã/ID PNK gốc. Mặc định sắp xếp theo SN, PN ID, ID. Sort cho phép SN, trạng thái, mã kho, PN, tên hàng và mã PNK gốc.
- `GET /inventories/transactions?view=serials` giữ hợp đồng lịch sử của INV3.2 và bổ sung `serialId`, `serialNumber`, `serialStatus`, `lotId`. Một dòng cho mỗi giao dịch của một SN, số lượng luôn `1`, giao dịch mới nhất trước. Hỗ trợ cả `ISSUED`. Sort cho phép thêm SN và trạng thái. `serialId` lọc đúng record và tự bật chế độ SN. URL cũ tiếp tục đọc giao dịch theo dòng chứng từ, kể cả khi lọc lô.
- Hai truy vấn áp dụng `INVENTORY.VIEW` và scope kho trước khi đếm hoặc trả dòng. Tìm chuỗi con theo SN, PN hoặc tên hàng, bỏ khoảng trắng đầu/cuối và không phân biệt hoa thường. Cột PN và khóa PN phân biệt SN trùng mã giữa các PN. Lọc `warehouseId`, `productId`, `lotId` và phân trang server 25/50/100. Lịch sử dùng thêm loại giao dịch và khoảng ngày Việt Nam. Phản hồi `private, no-store`, chỉ có trường vận hành. Link PNK/PXK áp dụng COMMON-DOC-REF-001 và đích kiểm quyền riêng.
- Dòng lịch sử đọc từ giao dịch SN và chứng từ Đã duyệt, nối lô qua dòng chi tiết PNK theo ADR-0004 và ADR-0013. Giữ chỗ đổi trạng thái SN nhưng không sinh OUT. Thu hồi xóa giao dịch và record SN của lần duyệt trước. Duyệt lại tạo record SN và IN mới. Đường dẫn gắn ID SN cũ trở về rỗng, còn tìm bằng mã SN thấy lần ghi nhận mới. Lịch sử thu hồi nằm tại PNK.
- Đối ứng BA thêm `serialStatus=IN_STOCK|RESERVED` vào `GET /inventories/serials`, áp dụng trước đếm và phân trang. Giá trị khác trả 400. `GET /inventories/lots/context?lotId=` trả `{label: { goodsReceiptNumber, warehouseId, productId } | null}` cho chip PNK gốc. Tra cứu độc lập với kết quả danh sách để giữ chip khi lọc rỗng. Scope kho và hiệu lực PNK được kiểm tại backend. Chip gửi `lotId` để lọc và dùng nhãn lô chung khi mã PNK không có hoặc ngữ cảnh không khớp.

## BA UAT trên Test

Mở [Tồn hiện tại](http://localhost:5183/inventory) và [Lịch sử giao dịch](http://localhost:5183/inventory-transactions). API ở cổng 31433 đọc PostgreSQL Test `127.0.0.1:55432/mini_erp_test`, 59 migrations. Đăng nhập `admin` bằng mật khẩu Test từ `SEED_ADMIN_PASSWORD`. Fixture đã sẵn sàng.

| Thao tác BA | Kỳ vọng |
|---|---|
| Tìm `RT-AX3000` trong Tổng hợp, bấm PN vào Theo lô rồi bấm PN trên lô PNK `GR-2026-000001` | Theo SN giữ kho HCM + PN + lô, thấy `AX-000001-2` Đang giữ chỗ và `AX-000001-3` Trong kho. |
| Bấm `AX-000001-2`, rồi Back | Lịch sử giữ đúng SN, thấy một dòng nhập từ PNK. Back phục hồi danh sách Theo SN đang xem. |
| Vào Lịch sử giao dịch → Theo SN, nhập `ax-000001-1` | Thấy Đã xuất, hai dòng `−1` từ `GI-2026-000002` và `+1` từ `GR-2026-000001`. Thử lọc Xuất kho, reload, mở mã PXK và quay lại. |

**Tái tạo fixture cho agent.** Dùng nền INV3.1/INV3.2 trên PostgreSQL Test đã xác minh. Với HĐ ID 1, kho HCM ID 1, tạo và duyệt ĐNXK 2 đơn vị cho dòng PR ID 3. Lập hai PXK riêng theo dòng ĐNXK đó. Gửi và duyệt PXK cho chi tiết nhập SN ID 1. Gửi PXK cho chi tiết SN ID 2 và dừng ở Chờ duyệt. SN ID 3 giữ nguyên. Dữ liệu đã chuẩn bị qua API nghiệp vụ, không đổi trực tiếp số dư hay trạng thái SN. Tài khoản kiểm scope và phân quyền kế thừa fixture INV3.2.

## Kiểm chứng kỹ thuật

| Ca | Kỳ vọng | Thực tế |
|---|---|---|
| I-INV-03, E03a | SN trong kho/giữ chỗ có trong Tồn hiện tại. SN đã xuất có giao dịch IN/OUT còn hiệu lực trong Lịch sử giao dịch. | **PASS PostgreSQL.** Hai SN còn tồn trả đúng trạng thái. SN xuất trả IN/OUT lượng 1 mỗi giao dịch kể cả khi dòng PXK xuất hai SN. Giữ chỗ chỉ có IN. Có liên kết PNK/PXK trực tiếp. |
| Thu hồi và duyệt lại PNK | Thu hồi bỏ lịch sử Inventory và giữ lịch sử chứng từ. Duyệt lại đúng một lần nhập. | **PASS PostgreSQL.** `total` từ 1 → 0 → 1, ID giao dịch mới. Đối soát không trả lỗi. |
| E04, I-INV-04 và bảo vệ tài chính | Không tiết lộ SN ngoài kho, thiếu `INVENTORY.VIEW` trả 403, nguồn kiểm quyền riêng. | **PASS REST/Test.** Tài khoản chỉ có kho 3 nhận `items: [], total: 0` cho SN HCM, cả khi bỏ khóa kho. Kế toán trưởng nhận 403 trên hai endpoint. Nhân viên kho đọc lịch sử SN, payload không có trường tài chính và API chi tiết PXK trả 403. |
| E03b | Truy vết chuỗi đầy đủ. | Thuộc INV3.4. |

## UI/UX self-review

- **1366×768.** Đối chiếu mẫu Theo lô đã nghiệm thu của INV3.1. Chuyển link vào danh sách SN sang PN trong vùng nhìn đầu tiên của lô. Thu gọn các cột lịch sử Theo SN để mã PNK/PXK và dấu lượng đều hiện ngay. Tên hàng dài có tooltip của Common GridText.
- **768×1024 và 390×844.** Toolbar xuống hàng. Trên tablet, cuộn ngang trong bảng để đến chứng từ nguồn. Trang vừa chiều rộng ở 390 px. Đã kiểm chuỗi drill-down, Enter trên liên kết SN, Back, tìm SN đã xuất, reload và mở PXK thật. Chromium không ghi nhận lỗi JavaScript.
- Bằng chứng sau chỉnh. [Tồn hiện tại Theo SN](../screenshots/inv3.3/01-ton-hien-tai-theo-sn.png) · [Lịch sử SN đã xuất](../screenshots/inv3.3/02-lich-su-sn-da-xuat.png) · [Lịch sử trên tablet, cuộn đến chứng từ](../screenshots/inv3.3/03-lich-su-sn-tablet.png).

## Kiểm chứng repository

- **4 ca PostgreSQL PASS**, gồm hai ca vòng đời SN và hai ca hồi quy định giá lô/lịch sử giao dịch theo PN và lô. **17 ca web PASS** trong Inventory, SideNav và architecture. Build API/web, typecheck web sau self-review và `git diff --check` PASS. Full regression thuộc CI khi có PR.
- `graphify update .` hoàn tất bằng AST cục bộ. Graphify báo thiếu parser cho 3 tệp SQL, không trích xuất symbol từ `inventory.test.tsx` và giữ 42 nút từ 4 tệp ngoài tập quét hiện hành. `graphify-out/` nằm ngoài thay đổi Git.
- Fixture UAT và PostgreSQL regression dùng hai instance Test riêng. Dev DB và PROD không bị tác động.

## Đối ứng sau BA UAT

BA xác nhận đối ứng E03a.1 PASS. Kiến trúc BA chốt gồm Tồn hiện tại, Lịch sử giao dịch và Tra cứu SN tại INV3.4. Màn Tra cứu SN giữ truy vết dòng PR, bổ sung truy vết hai cấp theo SN và là một điểm cập nhật thông tin hàng hóa từ INV3.5. Xem [INV-UI-001](../architecture/FRONTEND.md#inv-ui-001) và [Acceptance Tests](../05-ACCEPTANCE-TESTS.md).

| Kỳ vọng đối ứng | Kết quả trên Test |
|---|---|
| Bộ lọc trạng thái áp dụng trên đúng lô, giữ qua reload | **PASS.** Trong kho trả `AX-000001-3`, Đang giữ chỗ trả `AX-000001-2`, mỗi bên tổng 1. Reload giữ trạng thái; Làm mới bỏ trạng thái, giữ lô của drill-down. Giá trị `ISSUED` trả 400 cho API tồn hiện tại. |
| Chip PNK gốc nhận diện lô kể cả khi danh sách rỗng | **PASS.** Chip hiển thị `GR-2026-000001` khi tìm SN không khớp, giữ `lotId=1`. Lô ngoài scope và lô không có đều trả nhãn rỗng; thiếu `INVENTORY.VIEW` trả 403. |
| Nhãn lịch sử phân biệt trạng thái hiện tại với giao dịch | **PASS.** “Trạng thái hiện tại” hiển thị đầy đủ và đứng riêng với “Giao dịch”. Đã nới cột sau self-review, kiểm tiêu đề không bị cắt, chứng từ vẫn nằm trong vùng nhìn ở 1366×768. Tablet 768×1024 xuống hàng ở toolbar, trang vừa chiều rộng tại 390×844. |

Inventory web **7/7 PASS**. Build API, typecheck web và `git diff --check` PASS. Chromium và REST chỉ kiểm E03a.1 trên fixture Test hiện có. Graphify AST đã cập nhật, giới hạn parser giữ như lượt trước.

Ảnh đối ứng. [Lọc trạng thái](../screenshots/inv3.3/04-doi-ung-loc-trang-thai.png) · [Lịch sử và PNK gốc](../screenshots/inv3.3/05-doi-ung-lich-su-pnk-goc.png) · [Lịch sử trên tablet](../screenshots/inv3.3/06-doi-ung-lich-su-tablet.png).
