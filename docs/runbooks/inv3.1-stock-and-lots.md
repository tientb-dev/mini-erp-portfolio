# INV3.1 — Tồn kho và lô

**Trạng thái** CLOSED · BA PASS ngày 12/12/2026. BA nghiệm thu nghiệp vụ, dữ liệu, phân quyền và UI/UX, gồm **8/8 ca UAT bổ sung** sau lượt chỉnh giao diện. Baseline `main` `248ac09`, CI baseline [48856829215](https://github.com/tientb-dev/mini-erp-portfolio/actions/runs/48856829215) PASS.

[Nghiệp vụ INV-LOOKUP, INV-FIN](../03-BUSINESS-RULES.md#5a-tra-cứu-tồn-kho-và-truy-vết-hàng-hóa--đã-chốt-inv1-ba-06) · [Quyền](../04-PERMISSIONS.md#quyền-xem-giá-view_price) · [ADR-0020](../architecture/decisions/ADR-0020-price-authorization-and-purchase-type.md) · [Quyết định PRE-INV3](pre-inv3-readiness.md#5-quyết-định-ba) · [Acceptance](../05-ACCEPTANCE-TESTS.md#i11-giá-trị-tồn-kho-tham-khảo-ba-chốt-inv26a-triển-khai-inv3)

## Hợp đồng API

- `GET /inventories` trả tồn theo Kho + PN. `q` tìm chuỗi con không phân biệt hoa thường theo PN/tên hàng. `warehouseId` lọc kho.
- `GET /inventories/lots` trả từng lô hiện hành, gồm thông tin PNK, nguồn HĐ/Sales theo quyền xem HĐ, ba số lượng, số đã nhập và số SN theo trạng thái. `q` tìm thêm mã PNK. Lọc theo `warehouseId`, `productId`, `sourceSalesContractId`, `ownerUserId`, `goodsReceiptId`. Áp quyền kho và che nguồn HĐ/Sales trước lọc, sort và đếm.
- Hai endpoint trả `{ items, total, canViewPrice }`. `page` bắt đầu từ 1, `size` nhận 25/50/100 và mặc định 25. `sort` dùng tên cột nghiệp vụ trong allowlist, `dir` nhận `asc`/`desc`. Sắp mặc định theo kho, mã hàng nội bộ và ID, dùng cùng bộ khóa đó để phá hòa khi sort theo cột. Số lượng và tiền trả dạng chuỗi thập phân.
- `GET /inventories/filter-options` chỉ trả danh sách kho được phân công. `GET /inventories/lots/filter-options` tra đúng một loại `field` (`sourceSalesContractId`, `ownerUserId`, `goodsReceiptId`). Nhận `q`, `warehouseId`, `productId` và `candidateId` để khôi phục nhãn của giá trị đã chọn. Trả `items` gồm tối đa 25 kết quả và `total` tối đa 26 để báo còn kết quả. Điều kiện kho và quyền đọc HĐ/Sales áp dụng trước khi giới hạn dữ liệu. Mọi endpoint yêu cầu `INVENTORY.VIEW` và dùng `Cache-Control: private, no-store`.
- `stockValue` là VND đã làm tròn để hiển thị. Lô có thêm `currencyCode`, `unitPrice`, `exchangeRate` và `receiptUnitPriceVnd`. Backend bỏ toàn bộ trường tài chính khi thiếu `INVENTORY.VIEW_PRICE`. Chỉ tính giá trên lô hiện hành, đọc nguồn qua Inbound facade. Giá trị cấp Kho + PN tổng hợp từ số chưa làm tròn theo INV-FIN.

## Migration

`InventoryViewPrice1736553600000` bổ sung permission và bốn grant nghiệp vụ theo 04. ADMIN nhận qua trigger. Migration tăng version của các role vừa được cấp. Seed mới khai báo cùng bộ grant. Khi rollback migration này, nếu có grant đã cấp thủ công ngoài bộ mặc định, migration dừng để Admin xử lý quyền trước. Tại thời điểm triển khai, nếu role tùy chỉnh DIRECTOR cần xem giá, Admin cấp thủ công và kiểm tra riêng quyền xem tồn và phạm vi kho.

## Kiểm chứng acceptance

| Ca | Kiểm chứng tự động |
|---|---|
| I-INV-01 | Tạo và gửi duyệt GI trong suite Outbound hiện có. API tồn và lô tách chính xác thực tế, giữ chỗ và khả dụng. |
| I-IVF-01–03 | Hai GRR nhập khẩu cùng PN, tỷ giá khác nhau, có thuế NK và thuế GTGT NK. Kiểm đơn giá nguyên tệ, tỷ giá, đơn giá VND, giá trị từng lô và tổng trước làm tròn. |
| I-IVF-04 | Kiểm tài khoản thiếu quyền giá, kho ngoài phạm vi và tài khoản có giá nhưng thiếu quyền xem tồn. UI kiểm cả hai chế độ. |
| I-IVF-05 | Thu hồi qua API PNK thật. Kiểm lô biến mất, giá trị tổng giảm, lịch sử PNK có RECALL, giao dịch còn lại chỉ là lần nhập còn hiệu lực. |
| I-IVF-06 | Kiểm catalog, scope rỗng, ADMIN và đúng bốn role mặc định nghiệp vụ. Kiểm regression I-PRC trong suite Price Authorization. |

## BA UAT trên Test

Máy hiện tại dùng PostgreSQL Test riêng tại `127.0.0.1:55431/mini_erp_test`, 59 migrations, API `localhost:31431`, Web `http://localhost:5181`. Storage hồ sơ nằm riêng trong thư mục tạm của instance. Để tái tạo trên một Test DB đã xác minh và seed tài khoản/nhóm ứng viên theo [README](../../README.md), đặt `DATABASE_URL` trùng `TEST_DATABASE_URL`, đặt `TEST_DOSSIER_STORAGE_DIR` riêng, chạy migration rồi `pnpm --filter api seed:demo --inventory-uat` một lần. Lệnh in mã và ID của hai PNK. Chạy regression trước khi nạp fixture trên instance Test dành riêng cho phase vì Jest tái tạo database.

| Tài khoản fixture | Mật khẩu Test | Mục đích |
|---|---|---|
| `inv31-admin` | `SEED_ADMIN_PASSWORD` của Test | Xem giá, Role Management, người lập PNK được thu hồi |
| `warehouse` | `role-users-test` | Quản lý kho xem giá tại HCM |
| `warehouse-staff` | `role-users-test` | Xem tồn và lô tại HCM |
| `chief-accountant` | `role-users-test` | Có permission giá Inventory, kiểm quyền mở tồn là độc lập |
| `inv31-approver` | `SEED_APPROVER_PASSWORD` của Test | Xem xét và duyệt lại PNK khi cần tái lập dữ liệu |

1. Với Admin hoặc Quản lý kho, mở **Tồn kho → Tồn hiện tại** và tìm `CB-INV31-CAT6` tại **HCM**. Với hai PNK đang Đã duyệt, kỳ vọng thực tế 6, giữ chỗ 0, khả dụng 6, giá trị 1.500.799 VND. Bấm PN để mở **Theo lô** đúng kho và PN. Back khôi phục tìm kiếm, sort và phân trang Tổng hợp. Trong **Theo lô**, mở **Bộ lọc nguồn**, nhập một phần mã PNK, chọn kết quả rồi thu gọn để kiểm nhãn bộ lọc. Reload khôi phục lựa chọn.
2. Trên danh sách lô, mở giá trị từng dòng. Đơn giá nguyên tệ là 10,0049 USD cho cả hai, số lượng 3 mỗi lô, thuế NK 1 VND mỗi dòng. PNK `GR-2026-000001` dùng tỷ giá 25.000,54, giá nhập tham khảo 250.128 VND và giá trị 750.385 VND. PNK `GR-2026-000002` dùng tỷ giá 25.001,54, giá nhập tham khảo 250.138 VND và giá trị 750.415 VND. Tổng Kho + PN 1.500.799 VND do tổng hợp trước làm tròn.
3. Đăng nhập Nhân viên kho. Cả hai màn và JSON không có trường tài chính. Để kiểm ngoài kho, tạo một kho trống ở Test, đổi phân công kho của Nhân viên kho từ HCM sang kho mới và mở lại cùng URL. Cả hai danh sách không trả PN ở HCM. Gán lại HCM sau khi kiểm. Kế toán trưởng kiểm riêng việc giữ quyền giá không mở được Inventory.
4. Kiểm I-INV-01 với một PXK Chờ duyệt theo luồng xuất hiện hữu trên fixture khác hoặc dùng kết quả suite Outbound. Giữ PNK `GR-2026-000002` chưa được dùng ở xuất để chạy bước thu hồi.
5. Với Admin, mở PNK `GR-2026-000002`, **Thu hồi** kèm lý do. Sau khi tải lại hai danh sách, lô này biến mất, tồn và khả dụng còn 3, giá trị còn 750.385 VND. Kiểm sự kiện Thu hồi ở Lịch sử PNK. Có thể gửi xem xét và dùng tài khoản duyệt để đưa PNK về Đã duyệt sau UAT.

## Xác minh và bàn giao

- **PASS** 140 ca PostgreSQL thuộc các suite Inbound, Outbound, App, Price Authorization và Authorization. Bao phủ I-INV-01 và I-IVF-01…06. Inventory web 5 ca PASS. Build API/web, typecheck web sau lượt polish và `git diff --check` PASS. Full regression để CI khi có PR.
- **PASS** Chromium 1366×768 trên backend và PostgreSQL Test. Đối chiếu với List PO đã nghiệm thu và hai màn Inventory baseline. Sau review đã đưa số lượng và giá trị vào vùng nhìn đầu, nới PN/PNK, căn phải giá, hiện rõ lựa chọn Tất cả và sửa thông báo rỗng theo ngữ cảnh tồn kho. Đã kiểm search, lọc kho, sort, đổi cỡ trang, reload/Back, Làm mới, rỗng sau lọc, Enter/Esc trong hộp thoại, giá và JSON theo quyền. Không có lỗi console hoặc page error trong lượt kiểm cuối. Tên hàng dài hiển thị đầy đủ bằng tooltip của Common.
- Bằng chứng sau chỉnh sửa tại [Tồn kho](../screenshots/inv3.1/01-ton-kho.png), [Lô có giá](../screenshots/inv3.1/02-ton-theo-lo-co-gia.png), [Chi tiết tài chính](../screenshots/inv3.1/03-tai-chinh-lo.png), [Lô không giá](../screenshots/inv3.1/04-ton-theo-lo-khong-gia.png). Ảnh baseline tại `artifacts/evidence/inv3.1/`.
- Graphify AST đã cập nhật. Trình trích xuất báo thiếu tree-sitter SQL cho ba file SQL. Kiểm logic SQL bằng PostgreSQL Test.
- BA đã nghiệm thu toàn bộ phạm vi INV3.1. Kiến trúc điều hướng BA chốt tại [INV-UI-001](../architecture/FRONTEND.md#inv-ui-001).

### Lượt chỉnh UI/UX theo BA

- Chuyển Tồn kho thành nhóm riêng. `/inventory` có hai chế độ Tổng hợp và Theo lô, mặc định Tổng hợp. URL `/inventory-lots` cũ chuyển về cùng màn hình và giữ truy vấn. Drill-down gắn đúng hai ID, giữ cỡ trang và để Back khôi phục bộ lọc Tổng hợp.
- Audit options cho thấy API cũ đưa toàn bộ nguồn xuống trình duyệt. Mỗi bộ lọc nguồn hiện dùng Common Picker, tìm trên server khi mở, và tra riêng mã đã chọn để hiển thị sau reload. Kho dùng danh sách kho trong phạm vi gán. Mã hàng chỉ còn tìm trong ô search hoặc được khóa theo ngữ cảnh drill-down.
- Kiểm hồi quy phạm vi thay đổi trên 3 ca PostgreSQL và 11 ca web. Chromium dùng fixture Test hiện có, kiểm 1366×768 và 768×1024. Ảnh [Tổng hợp](../screenshots/inv3.1/05-ton-hien-tai-tong-hop.png), [drill-down Theo lô](../screenshots/inv3.1/06-theo-lo-drill-down.png), [bộ lọc nguồn](../screenshots/inv3.1/07-bo-loc-nguon.png) và [tablet](../screenshots/inv3.1/08-bo-loc-tablet.png).
- BA xác nhận **8/8 PASS** cho lượt UAT bổ sung. Checkpoint đóng cập nhật hồ sơ nghiệm thu và Graphify, dùng kết quả tests và Playwright đã PASS.

### Khắc phục CI trên PR #55

- CI phát hiện ba ca regression migration còn giả định thứ tự migration và version role trước INV3.1. Suite Chi nhánh nay rollback theo đích M2a và xác nhận M2d chưa đăng ký. Suite quyền hồ sơ tính thêm lần tăng version của PURCHASING khi nhận quyền xem giá tồn.
- Chạy lại hai suite trên PostgreSQL Test cô lập, **11/11 PASS**. Thay đổi giới hạn ở test và hồ sơ kiểm chứng.
