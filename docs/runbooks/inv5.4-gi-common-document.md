# INV5.4 — PXK Common Document

**Trạng thái:** **CLOSED · BA PASS** ngày 15/12/2026, merge PR #67 trên `feat/inv5.4-gi-common-document`. Full regression qua CI của PR.

## Baseline

- `main` và `origin/main` cùng ở `ff0cc50bdc07aff51845d385eedad1f65e338278`. INV5.3 **CLOSED · BA PASS**. [CI main PASS](https://github.com/tientb-dev/mini-erp-portfolio/actions/runs/49337650803) · [PR #66](https://github.com/tientb-dev/mini-erp-portfolio/pull/66).
- Ba lượt CI PR #66 là **FAIL API → FAIL Web → PASS**. Lượt API bổ sung route đọc thông báo của chính người nhận vào allowlist kiểm thử Public Demo. Lượt Web sửa import liên feature qua `index.ts`. INV5.4 áp dụng cả hai kiểm thử targeted. [API](https://github.com/tientb-dev/mini-erp-portfolio/actions/runs/49329267782) · [Web](https://github.com/tientb-dev/mini-erp-portfolio/actions/runs/49332702711) · [PASS](https://github.com/tientb-dev/mini-erp-portfolio/actions/runs/49335163642).

## Triển khai

- Áp dụng [OUT-GI-01…05](../03-BUSINESS-RULES.md#4-gi--đã-chốt), [quyền ĐNXK/PXK](../04-PERMISSIONS.md#quyền-đnxk-và-pxk), [ADR-0021](../architecture/decisions/ADR-0021-outbound-common-warehouse-group.md) và [OUT-UI-001](../architecture/FRONTEND.md#out-ui-001). Quy tắc tự điền một lô của OA6.3c đã được OUT-GI-03 thay thế. Số lượng xuất được nạp trước. Lô và SN do người lập chọn.
- `GET /goods-issues` lọc scope và điều kiện trước COUNT, phân trang và sắp xếp tại máy chủ. `GET /goods-issues/sources?requestId=…` trả dòng prefill theo cặp ĐNXK/kho từ phạm vi đọc ĐNXK, quyền lập/đọc PXK và kho được phân công. Hạn mức và tồn khả dụng tính theo đúng dòng ĐNXK, dòng PR, Product và kho.
- `POST /goods-issues` và `PATCH /goods-issues/:id` lưu hàng, người duyệt dự kiến và hồ sơ cùng transaction. `submitApproverId` cho phép lưu và gửi trong một transaction. Nháp được lưu khi chưa chọn đủ lô/SN. Dòng mới hoặc tăng số lượng kiểm tồn đúng nguồn. Khi tồn giảm, bản nháp giữ lượng đã lưu và thông tin lô/SN do người dùng chọn để sửa.
- Gửi, Duyệt, Từ chối, Thu hồi, Hủy, Chuyển giao kiểm `version/round/step`. GI sở hữu kiểm trạng thái và quyền, ghi vòng duyệt và thông báo, sử dụng Inventory Facade để giữ chỗ, giải phóng và thực xuất. Thông báo đi qua chuông Common. Cấu hình duyệt theo Chi nhánh kho thực xuất. Hoàn thành xuất áp dụng trên ĐNXK và xét mọi PXK của ĐNXK.
- PXK dùng Common List, Detail Page, Form Grid, Detail Tabs, Goods Grid, grid lô/SN có virtualization, Workflow Card/Stepper, Person Picker, Footer, Dossier, Notes, History, Notification, Result Popup và Dirty Guard. Tab Phiếu xuất của ĐNXK dùng tham chiếu Common và chỉ trả kho/số dòng/ngày tạo trong scope đọc PXK. Thông báo validation số lượng được xuống dòng tại `DocumentNumericInput`, nơi trước đây thừa hưởng `nowrap` từ Goods Grid.
- Migration `1736985600000-GoodsIssueCommonWorkflow` thêm `approval_round`, `draft_approver_id`, `gi_workflow_nodes` và `gi_notifications`. Up/down khóa và kiểm bảng PXK rỗng trước DDL. Nếu preflight có PXK, dừng và báo BA. Quyết định với dữ liệu hiện hữu thuộc đợt triển khai tương ứng.

## Kiểm chứng

| Phạm vi | Kết quả |
|---|---|
| J-GI-01–06 | Nguồn đúng kho và dòng PR, lượng mặc định theo min, không tự chọn lô, bản nháp thiếu lô/SN, thao tác ghi hồ sơ cùng bản nháp, kiểm dữ liệu trước khi giữ chỗ. |
| J-GI-07–12, §D | PostgreSQL kiểm nhiều kho, tranh hạn mức/tồn và SN đồng thời, ứng viên theo Chi nhánh, lưu vòng và chuyển giao, xung đột phiên bản, giữ chỗ/giải phóng/thực xuất và đối soát sổ tồn/lô/SN. |
| J-LC-01/02/02a | ĐNXK chặn hoàn thành khi có PXK mở, yêu cầu lý do xuất thiếu, kiểm quyền và nhóm ứng viên, chặn lập PXK tiếp sau hoàn thành. |
| UI07 và Common | Kiểm scope tham chiếu PXK từ ĐNXK, bố cục tab, guard, quyền và popup qua Chromium 1366×768. Review độc lập và self-review phát hiện footer sai vị trí, picker bị ép chiều cao, cửa sổ popup đổi trước khi đọc được, và khả năng mất ngữ cảnh khi tồn/kho thay đổi. Đã sửa các điểm này. |
| Migration | Test up/down trên bảng PXK trống, chặn rollback khi có PXK. Full regression để CI sau khi BA PASS. |

PostgreSQL 16 Test cô lập tại `127.0.0.1:55456` (Jest) và `127.0.0.1:55457` (Chromium), database `mini_erp_test`. Xác minh Docker port mapping, database và storage Test trước các lượt kiểm chứng cuối. Dev/Prod không áp migration hay reset.

- PostgreSQL Outbound + Public Demo **64/64 PASS**, bao gồm atomic save hồ sơ, scope đọc ghi chú, danh sách lọc/phân trang, thông báo và stale action khi chuyển giao.
- Web **65/65 PASS** cho Outbound, kiến trúc Web, Procurement, Dossier, Sales Contracts và PNK. Sau vòng sửa cuối, Outbound + kiến trúc Web **11/11 PASS**. TypeScript API/Web, build API/Web, `git diff --check` và Graphify AST PASS. Vite có cảnh báo kích thước bundle. Graphify bỏ qua ba tệp SQL vì thiếu bộ phân tích SQL.
- Chromium **PASS** với nhân viên kho HCM và thủ kho HCM. Kiểm trên màn hình thật từ danh sách PXK qua nguồn ĐNXK, mặc định số lượng, lưu nháp thiếu lựa chọn, Edit và Dirty Guard, chọn lô/SN, chọn người duyệt, gửi và tự đóng Result Popup, Duyệt, liên kết và số dòng trong tab Phiếu xuất. Quay lại HĐ, PR, PO, ĐNNK, PNK và ĐNXK từ fixture để kiểm tab Thông tin chung và chiều rộng trang. Xác nhận lỗi cắt chữ ở Goods Grid bằng đo chiều rộng helper text trước/sau khi bỏ `nowrap`.

### Evidence Chromium 1366×768

- [Danh sách PXK](../screenshots/inv5.4/12-list.png) · [Source List](../screenshots/inv5.4/01-source-list.png) · [Create prefill](../screenshots/inv5.4/02-create-prefill.png) · [Edit Nháp](../screenshots/inv5.4/04-edit-draft.png) · [Dirty Guard](../screenshots/inv5.4/05-dirty-guard.png).
- [Chọn lô và SN](../screenshots/inv5.4/10-serial-and-lot.png) · [Validation số lượng](../screenshots/inv5.4/09-quantity-validation.png) · [Kết quả gửi duyệt](../screenshots/inv5.4/11-submit-result.png) · [Người phê duyệt](../screenshots/inv5.4/06-approver-waiting.png) · [Đã duyệt](../screenshots/inv5.4/07-approved.png) · [Tab Phiếu xuất](../screenshots/inv5.4/08-gir-issues.png).

## Đối ứng BA GI-UI01–GI-UI06

| Finding | Đối ứng |
|---|---|
| GI-UI01 | Header Common dùng chung Create/Edit/View. HĐ và khách hàng theo scope HĐ. Nhóm kho và phân loại theo scope ĐNXK. Mã ĐNXK là tham chiếu chứng từ. Người tạo và ngày tạo xuất hiện sau khi lưu. |
| GI-UI02 | Goods Grid giữ thứ tự dòng ĐNXK, mã PR, PN kèm Common Trace Icon, tên hàng, ĐVT và lượng xuất. Mã PR và định danh mở truy vết được redaction theo quyền PR. Cột tên co giãn, lỗi lượng tiếp tục dùng helper text Common. |
| GI-UI03 | Master-detail chọn một dòng, tìm theo PN/tên/mã PR, phân trang, xem tiến độ và đến dòng chưa đủ hoặc có lỗi. State cấp editor giữ lượng, lô và SN qua chuyển dòng/tab. Cảnh báo vượt khả dụng lô được giữ cho các dòng đã khai báo, kể cả khi bảng lô đã đóng. API tiếp tục kiểm toàn bộ chứng từ khi gửi. |
| GI-UI04 | View Chờ duyệt/Đã duyệt đọc lô/SN đã lưu và PNK nguồn. Goods Grid giữ thông tin dòng hàng, còn bảng readonly trong tab chi tiết hiển thị phân bổ. |
| GI-UI05 | Dùng Workflow Card/Stepper, Person Picker và chuyển giao hiện hành. Vai trò tạo/duyệt lấy từ sự kiện có snapshot. Vai trò của người được phân công lấy từ grant hiện hành. Thời điểm xử lý chỉ hiển thị khi có sự kiện tương ứng. |
| GI-UI06 | Kho trong bộ lọc lấy từ toàn bộ tập PXK trong scope. Lọc Kho áp trước COUNT và phân trang. URL giữ các tham số khi quay lại danh sách. |

Review độc lập ghi nhận ba điểm đã sửa. Điều hướng dòng lỗi đồng bộ trang master. Cảnh báo lô không biến mất khi chuyển dòng. Chip Khởi tạo khớp trạng thái workflow của View Nháp. Self-review Chromium phát hiện Goods Grid có thể chiếm chiều cao của header và Approval Card với nhiều dòng. Đã áp dụng bố cục natural flow theo mẫu PNK, giới hạn vùng cuộn bảng và kiểm lại tại 1366×768.

- Web Outbound và kiểm thử kiến trúc **11/11 PASS**. PostgreSQL Test **2/2 PASS** cho luồng nháp/hồ sơ và lô. Chạy lại ca nháp sau khi thêm đối ứng lọc kho và redaction HĐ/PR **1/1 PASS**. TypeScript API/Web, build, `git diff --check`, Graphify AST PASS. Public Demo allowlist giữ nguyên từ lần kiểm trước.
- Chromium 1366×768 với fixture giao diện 32 dòng, hai dòng trùng PN khác PR và 3.000 SN. Kiểm lọc kho, phân trang master, tìm theo PR, mở đúng dòng chưa đủ, tìm/chọn SN, giữ lựa chọn khi chuyển dòng/tab, payload Lưu và tải View Chờ duyệt/Đã duyệt. Đây là fixture mock HTTP cho layout/hiệu năng. Kiểm quyền và hợp đồng đọc/ghi tại PostgreSQL Test.
- Lượt cuối đo từ thao tác đến khi kết quả hiển thị, mở tab và thấy SN đầu tiên **191 ms**, tìm SN cuối **98 ms**, chọn SN thêm **125 ms**. Các số đo gồm thao tác Playwright, fixture HTTP local và render. Chỉ bảng của dòng đang chọn được mount.

[Header và hai dòng trùng PN](../screenshots/inv5.4/refinement/02-header-sources.png) · [Bảng SN](../screenshots/inv5.4/refinement/03-serial-filter.png) · [Phân bổ lô](../screenshots/inv5.4/refinement/04-lot-allocation.png) · [Readonly Chờ duyệt](../screenshots/inv5.4/refinement/05-readonly-waiting.png) · [Approval Card](../screenshots/inv5.4/refinement/07-approval-card.png) · [Lọc kho](../screenshots/inv5.4/refinement/01-warehouse-filter.png).

## BA UAT trên PostgreSQL Test

Mở [Danh sách PXK](http://localhost:5264/goods-issues) trên máy chạy workspace. Frontend gọi API tại `http://localhost:3164`. API dùng PostgreSQL Test `mini-erp-inv54-browser-test`, database `mini_erp_test` tại `127.0.0.1:55457` và storage hồ sơ Test riêng. Fixture mock HTTP 3.000 SN ở vòng refinement chỉ dùng cho kiểm layout/hiệu năng. BA UAT dùng chứng từ PostgreSQL bên dưới.

Đã giữ chứng từ fixture trước và bổ sung chuỗi nguồn, PXK Nháp và Chờ duyệt bằng nghiệp vụ thật. Smoke Chromium dùng hai vai trò thực, mở cả ba trạng thái và tab Chi tiết hàng xuất kho. BA dùng `warehouse` (nhân viên kho HCM) để lập/sửa/gửi và `approver` (thủ kho HCM) để xem/duyệt. Tài khoản `admin` dùng để đối chiếu nguồn được cấp quyền.

| Chứng từ | Dùng để kiểm |
|---|---|
| `GIR-2026-000003` · HCM | ĐNXK đã duyệt, còn hạn mức. Prefill ban đầu là RT-1: 4 và hai dòng CB-1: 6 mỗi dòng. Hai dòng CB-1 có nguồn `PR-2026-000003` / `GR-2026-000004` và `PR-2026-000004` / `GR-2026-000005`. |
| `GI-2026-000006` | Nháp của nhân viên kho, mỗi dòng số lượng 1, chưa khai báo lô/SN. Dùng để thử Edit, lưu và mở lại. |
| `GI-2026-000005` | Chờ duyệt của thủ kho, đã chọn `SN-54001` và 2 CB-1 từ `GR-2026-000004`. Dùng để xem phân bổ chỉ đọc trước khi duyệt. |
| `GI-2026-000004` | Đã duyệt từ lượt kiểm trước. Dùng làm mẫu xem lại phân bổ đã xuất. |

1. **Nhân viên kho:** mở danh sách PXK, lọc HCM, chọn **Tạo phiếu xuất** rồi mở `GIR-2026-000003`. Kiểm prefill ba dòng, lô/SN chưa được chọn sẵn và hai dòng CB-1 có thứ tự dòng riêng.
2. **Nhân viên kho:** mở `GI-2026-000006`, chọn một SN khả dụng khác `SN-54001` và một lô cho từng dòng CB-1. Đổi dòng/tab, lưu và mở lại để kiểm lựa chọn được giữ. Thử bỏ thiếu một phân bổ để kiểm Gửi duyệt bị khóa. Điền đủ và gửi về thủ kho nếu muốn kiểm tiếp một phiếu mới.
3. **Thủ kho:** mở `GI-2026-000005` trước khi duyệt. Đổi dòng trong tab Chi tiết hàng xuất kho để xem SN và lô đã khai báo dạng chỉ đọc. Duyệt, rồi mở lại để kiểm trạng thái Đã duyệt. Dùng `GI-2026-000004` làm mẫu Đã duyệt có sẵn.
4. **Admin:** mở cùng ĐNXK/PXK để đối chiếu mã PR, Trace và HĐ nguồn. Trên tài khoản kho, các trường nguồn phụ thuộc quyền có thể hiển thị dấu —.

BA tập trung UAT thao tác và giao diện. Các ca kỹ thuật đã PASS gồm scope/redaction, hạn mức đồng thời nhiều kho, tranh tồn/SN, rollback transaction, giữ chỗ/giải phóng/thực xuất, chuyển giao và stale context, migration trên Test, Public Demo và kiến trúc Web. Xem các bảng kiểm chứng phía trên.

### Findings giữ để đối ứng sau BA UAT

- **GI-UI07:** Thứ tự tab Create/Edit/View.
- **GI-UI08:** Tên vai trò và thời gian trên Approval Card.
- **GI-UI09:** Nhận diện tiến độ dòng, ngữ cảnh PR và label tìm kiếm SN trong master-detail.
- **GI-UI10:** Căn chỉnh input và dữ liệu trong bảng phân bổ lô.

Common List Filter Toolbar được theo dõi ở checkpoint riêng sau INV5.4.

## Đối ứng cuối GI-UAT01–11

| Phạm vi | Đối ứng |
|---|---|
| GI-UAT01 | Diễn giải tùy chọn lưu bằng migration `GoodsIssueDescription1737072000000`; hiển thị cùng Common Form trong Create/Edit/View. |
| GI-UAT02/04/05 · GI-UI07 | Thứ tự tab theo PNK. Create điều hướng đến phiếu đã lưu và chuyển kết quả qua route state theo pattern PNK. Edit Lưu xong tải lại dữ liệu và tiếp tục trong editor. Sửa nhãn Chỉnh sửa dùng key Common `doc.edit`. View Nháp đi vào editor để kiểm khi Gửi duyệt và áp dụng dirty guard của hồ sơ. *Superseded bởi COM3 BA-C3-05 (15/12/2026): PXK `canEdit` mở thẳng Edit, ngược lại View; giữ lịch sử nghiệm thu.* |
| GI-UAT03/10/11 · GI-UI09/10 | Lỗi lượng dùng Common ValidationTooltip và ValidationMessage, giữ chiều cao hàng. Khi bấm action, tìm lỗi toàn phiếu và đưa focus đến ô/tab tương ứng. API trả fieldIssue theo chỉ số dòng cho lỗi thiếu lô/SN; UI diễn đạt bằng số dòng ĐNXK, PN và số lượng theo locale. Master-detail hiển thị ngữ cảnh PR theo quyền và label tìm/quét SN rõ ràng. |
| GI-UAT06 | Common Workflow Dialog tạm ẩn khi Result Popup mở. Lý do hoặc dữ liệu nhập được giữ khi đóng popup lỗi. |
| GI-UAT07/08/09 · GI-UI08 | Approval Card quản lý người duyệt, tên vai trò và thời điểm thực tế khi có dữ liệu. Xác nhận chỉ đọc người được chọn. Lưu/Gửi duyệt kiểm lỗi khi bấm và bảo vệ request đang chạy. Lưu phiếu không đổi không phát sinh mutation. Create/Edit gửi trực tiếp theo transaction lưu và gửi hiện có. |

Review độc lập phát hiện ba đường lỗi và đã xử lý, gồm Dirty Guard khi gửi từ View có hồ sơ chưa lưu, focus trong bảng phân bổ và điều hướng sai tab khi lượng lô sai định dạng.

- Web targeted **53/53 PASS**, lượt kiểm cuối Outbound và kiến trúc **11/11 PASS**. PostgreSQL targeted **2/2 PASS**. Build, TypeScript API/Web, `git diff --check` và Graphify AST PASS. Full regression dành cho CI.
- Chromium 1366×768 qua API thật và PostgreSQL Test kiểm Create/Save, Diễn giải, tab đã lưu, Lưu không đổi, validation không làm cao hàng, focus phân bổ, và gửi trực tiếp từ Edit kèm Diễn giải và lô đã sửa. Đối chiếu thứ tự tab trực tiếp với PNK và mở Approval Card của PXK Đã duyệt. Kiểm validation tiếng Anh và tiếng Việt. Để kiểm chính xác popup lỗi chồng nhau, Chromium thay thế đúng một phản hồi Từ chối bằng lỗi có cấu trúc. Kiểm popup đơn, lỗi bản địa hóa và lý do khôi phục khi đóng popup. Thao tác mô phỏng này không thay đổi phiếu.
- Chỉ áp migration thêm Diễn giải trên PostgreSQL Test `55457`. Giữ `GIR-2026-000003`, `GI-2026-000007` và `GI-2026-000008`. ĐNXK 000003 đã hết hạn mức sau BA UAT. Dùng `GIR-2026-000004` và nháp `GI-2026-000011` để re-UAT lập/sửa nếu cần. Test mở tại [Danh sách PXK](http://localhost:5264/goods-issues).

[Tab sau Lưu](../screenshots/inv5.4/final-ba/02-saved-tabs.png) · [Validation View tiếng Anh](../screenshots/inv5.4/final-ba/05-view-validation-en.png) · [Approval Card](../screenshots/inv5.4/final-ba/07-approved-card.png). Evidence validation, xác nhận và lỗi Từ chối của vòng này được thay bằng lượt kiểm bên dưới.

BA re-UAT tập trung trải nghiệm khi Lưu/Gửi từ Create/Edit/View và cách đọc phân bổ/Approval Card ở phiếu 000007, 000008. Common List Filter Toolbar, audit Common Document và đồng bộ action availability liên chứng từ được theo dõi riêng sau INV5.4.

## Kiểm lại compliance sau phản hồi BA

- **Validation và bố cục:** bỏ vùng thông báo trên Stepper. Dùng `ValidationMessage` cạnh tiêu đề Hàng hóa như PR/PO, hoặc trong tab chứa lỗi. Giữ tab lỗi, viền đỏ, tooltip và focus ô theo Common. Tooltip lượng mở phía trên ô. Chromium 1366×768 đo chiều cao dòng Goods Grid **53 px** và dòng lô **44 px** trước/sau lỗi. Tooltip Goods Grid kết thúc ở **y=533**, nút footer bắt đầu ở **y=720**. Đối chiếu header PNK 4 và PXK 7, kiểm chiều rộng trang và các giá trị header trong fixture. [Goods Grid](../screenshots/inv5.4/ba-compliance-recheck/01-grid-validation.png) · [Lô](../screenshots/inv5.4/ba-compliance-recheck/06-lot-validation.png) · [PNK](../screenshots/inv5.4/ba-compliance-recheck/04-pnk-reference.png) · [PXK](../screenshots/inv5.4/ba-compliance-recheck/05-gi-header.png).
- **Xác nhận Gửi duyệt:** Common FormDialog dùng nội dung PXK riêng theo locale. Chromium mở xác nhận từ phiếu nháp qua API thật và kiểm nội dung cả Việt/Anh. [Tiếng Việt](../screenshots/inv5.4/ba-compliance-recheck/02-submit-vi.png) · [Tiếng Anh](../screenshots/inv5.4/ba-compliance-recheck/02-submit-en.png).
- **Từ chối và Thu hồi:** ảnh cũ của `GI-2026-000009` dùng phản hồi HTTP 422 được Playwright chèn, mã lỗi phân bổ dành cho Gửi duyệt nên đã rút khỏi evidence. Source `GiService.decide` gọi `InventoryFacade.release`, còn kiểm tổng phân bổ nằm ở đường Gửi duyệt. API thật với hai PXK độc lập trên PostgreSQL Test trả **204** khi thủ kho Từ chối `GI-2026-000013` và khi người lập Thu hồi `GI-2026-000014`. Đối chiếu SQL trước/sau xác nhận số dư giữ chỗ theo Product và lô trở về mức ban đầu, SN-55002 về In Stock, phân bổ giữ chỗ của phiếu về 0, tồn thực tế giữ nguyên và không có giao dịch xuất tồn/SN. Nhân viên kho Từ chối ngoài quyền nhận **403**. Từ chối sai phiên bản nhận **409**, giữ nguyên reservation. [Từ chối thành công trên Chromium và API thật](../screenshots/inv5.4/ba-compliance-recheck/03-reject-real.png).
- **Kịch bản lỗi thay thế:** Chromium gửi phiên bản cũ có chủ đích cho Từ chối `GI-2026-000008`. PostgreSQL/API thật trả `409 STALE_WORKFLOW_CONTEXT`. Hộp xác nhận giữ lý do, chỉ có một dialog, trạng thái phiếu không đổi. Kịch bản sửa request thử nghiệm, response đến từ API thật. [Xung đột phiên bản](../screenshots/inv5.4/ba-compliance-recheck/07-reject-stale-real.png).
- Web targeted Outbound/Procurement/PNK **39/39 PASS**, TypeScript Web, `git diff --check` và Graphify AST PASS. Fixture BA có sẵn giữ nguyên. Hai PXK phụ chỉ dùng kiểm giao dịch trên Test. [Môi trường BA UAT](http://localhost:5264/goods-issues).

## Đối ứng hai điểm cuối của BA

- **Header PXK.** Khách hàng, Nhóm kho và Người tạo dùng Common `ReadOnlyField` một dòng như PNK. Trong các trường header, chỉ Diễn giải dùng multiline. Chromium 1366×768 đo các trường thông thường ở Create/Edit/View theo trường Kho nhập của PNK, cùng **36 px** khi hiển thị. [Header PXK](../screenshots/inv5.4/final-two/01-header.png).
- **Thông báo Goods Grid.** Nếu một dòng vượt hạn mức trong khi dòng khác có số lượng hợp lệ, thông báo nêu dòng, PN và hạn mức của dòng sai. Chromium kiểm trên nháp `GI-2026-000011` bằng nút Lưu. Focus về ô sai, tooltip nằm trên footer, chiều cao hàng giữ **53 px** và giá trị dòng hợp lệ giữ nguyên. Không phát sinh request cập nhật phiếu. [Validation số lượng](../screenshots/inv5.4/final-two/02-mixed-quantity.png).
- Chromium dùng frontend và API thật trên PostgreSQL Test hiện có. Web targeted **3/3 PASS**, TypeScript Web và `git diff --check` PASS. Graphify AST đã cập nhật. [Môi trường BA UAT](http://localhost:5264/goods-issues).

## Kết quả nghiệm thu và backlog

- BA nghiệm thu Common Document PXK, luồng chọn nguồn ĐNXK và kho, phân bổ lô/SN, workflow và vòng đời tồn kho. Phạm vi đã nghiệm thu gồm GI-UI01–10, GI-UAT01–11 và hai đối ứng cuối về header và thông báo số lượng.
- Backlog đã thống nhất gồm Common List Filter Toolbar ở checkpoint riêng, audit Common Document và đồng bộ action availability giữa các chứng từ. INV5.5 tiếp tục phụ trách quyền xem giá và giá trị xuất. INV5.6 phụ trách E2E toàn chuỗi và diễn tập triển khai.
- PR gồm `1736985600000-GoodsIssueCommonWorkflow` (workflow, người duyệt dự kiến, nút duyệt và thông báo; up/down yêu cầu bảng PXK rỗng) và `1737072000000-GoodsIssueDescription` (cột Diễn giải tùy chọn; rollback xóa cột).

- CI PR #67 báo 311/312 ca Web PASS, lỗi UAT-01 ở redirect sau đăng nhập. Route /login chuyển thẳng đến trang mặc định theo quyền. Test đợi điều hướng hoàn tất và kiểm đúng đường dẫn. Hai suite targeted 16/16 PASS, TypeScript Web và Chromium 1366×768 qua API Test PASS.
