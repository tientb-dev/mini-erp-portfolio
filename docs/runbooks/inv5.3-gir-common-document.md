# INV5.3 — ĐNXK Common Document và Nhóm kho

**Trạng thái:** **CLOSED · BA PASS** (14/12/2026). Đã merge qua [PR #66](https://github.com/tientb-dev/mini-erp-portfolio/pull/66).

## Baseline

- `main` và `origin/main` cùng ở `a0e4421579dfc45eb8c4a3ee1fb590cc0c554fea` (INV5.2, PR #65).
- [CI trên `main`](https://github.com/tientb-dev/mini-erp-portfolio/actions/runs/49234432930) PASS. Nhánh `feat/inv5.3-gir-common-document` được tạo sau khi kiểm tra CI và SHA.
- Phạm vi và quyết định đã duyệt nằm tại [roadmap INV5](inv5.1-outbound-specification.md#6-roadmap) và [quyết định phân kỳ W3](inv5.2-outbound-permissions.md#quyết-định-ba-về-w3).

## Quyết định BA về J-AU-02

BA chốt Document Page ĐNXK áp dụng COMMON-DOC-REF-001 cho PNK/PXK, truy vết SN/dòng PR áp dụng TRACE-04. B5 giữ nguyên quyền xem tiến độ của chính ĐNXK và quyền truy cập độc lập của từng module. Đã cập nhật [Permissions B5](../04-PERMISSIONS.md#quyền-đnxk-và-pxk), [J-AU-02](../05-ACCEPTANCE-TESTS.md#j6-authorization--scope) và [OUT-UI-001](../architecture/FRONTEND.md#out-ui-001).

## Triển khai

- W3 `1736899200000-IssueRequestWarehouseGroup` thay `goods_issue_requests.warehouse_id` bằng FK `warehouse_group_id` bắt buộc và lưu vòng duyệt, người duyệt dự kiến, bước duyệt và thông báo trên các bảng của ĐNXK. Up/down giữ khóa bảng và dừng khi còn ĐNXK hoặc PXK. Mọi diễn tập chạy trên Test cô lập. Khi triển khai môi trường thật, dùng W0/W1 tại [roadmap](inv5.1-outbound-specification.md#5-migration-kế-hoạch-không-thực-thi).
- ĐNXK lấy Nhóm kho dự án trong lúc lưu và khóa `FOR SHARE` cùng transaction. Kiểm dùng Nhóm kho tính cả ĐNXK Đã hủy. Kiểm dùng kho vật lý và khóa Kho/Chi nhánh dựa trên ĐNNK, PNK và PXK.
- Scope W, workflow và ứng viên `GIR_APPROVE` dùng Nhóm kho. ĐNXK lưu người duyệt dự kiến, hồ sơ và nội dung trong cùng giao dịch. Gửi duyệt từ Create/Edit dùng cùng giao dịch lưu. Quyết định workflow có version, vòng và bước. Thông báo đi từ chuông Common tới chi tiết ĐNXK.
- Luồng HĐ List, popup dòng PR, Common Create/Edit/View và List tra dữ liệu thực. ĐNXK tính nguồn nhập và tiến độ theo kho tại thời điểm đọc. Danh sách dùng trạng thái thực hiện và số dòng đã xuất đủ.
- PXK hiện hữu nhận `warehouseId` khi lập. Hai endpoint tra lô/SN nhận `warehouseId` và xác thực kho thuộc Nhóm kho của ĐNXK cùng quyền thao tác. Kiểm hạn mức chung và giữ chỗ theo kho tiếp tục dùng giao dịch PXK hiện hữu. Common Document PXK và định giá xuất thuộc checkpoint sau.

### API ĐNXK

| Thao tác | Hợp đồng |
|---|---|
| Chọn nguồn | `GET /sales-contracts/:id/gir-pr-lines` trả dòng PR đọc được, sản phẩm thực tế, số lượng và hạn mức còn lại. `GET /goods-issue-requests/project-group` trả Nhóm kho dự án theo quyền tạo. |
| Tạo và sửa | `POST /goods-issue-requests`, `PATCH /goods-issue-requests/:id`; create nhận `salesContractId`, edit nhận `version`. Hai endpoint nhận `lines`, `purpose`, `draftApproverId`, `dossier` và `submitApproverId` khi gửi cùng lần lưu. ĐNXK mới không có tham số kho. |
| Chọn người và chuyển giao | `GET .../project-group/approvers`, `GET .../:id/approvers`, `GET .../:id/reassignment-candidates`, `POST .../:id/reassign`. Ứng viên đối chiếu nhóm, trạng thái nhân sự/tài khoản, quyền và scope cụ thể. |
| Quyết định | `POST .../:id/{submit,approve,reject,recall,cancel,complete}` kiểm `version`, `round`, `step`, quyền và trạng thái trong giao dịch. |
| Hồ sơ, ghi chú, lịch sử | Dùng cùng route và payload Common như ĐNNK trên base `/goods-issue-requests`; đọc và tải file theo quyền trên ĐNXK. |

## Evidence

Kiểm chứng trên PostgreSQL 16 Test cô lập. Hai instance dùng cổng `55453` cho Chromium và `55454` cho Jest. Cả hai dùng database `mini_erp_test` và thư mục hồ sơ Test riêng. Chỉ ghi dữ liệu fixture trong hai instance này.

| Acceptance | Kết quả và bằng chứng |
|---|---|
| W3 | PASS PostgreSQL. Up/down trên chuỗi rỗng, up chặn khi còn ĐNXK cũ, giữ nguyên cột và giá trị kho cũ khi chặn. Ca `W3 migrates an empty chain` trong `outbound.int.spec.ts`. |
| J-GIR-01/02/03 | PASS kỹ thuật. Dòng đủ điều kiện, phân loại riêng, số mặc định, mở picker/Create chưa ghi chứng từ, Nhóm kho chỉ đọc. [Picker](../screenshots/inv5.3/04-source-picker.png), [Create](../screenshots/inv5.3/05-gir-create.png). |
| J-GIR-04/05/06 | PASS PostgreSQL với PM không được gán kho, gửi và duyệt trước nhập, refetch hai kho sau nhập giữ nguyên trạng thái/vòng/version. [Chi tiết](../screenshots/inv5.3/02-gir-view.png), [Tiến độ](../screenshots/inv5.3/03-gir-progress.png). |
| J-GIR-07 | PASS kỹ thuật, [danh sách](../screenshots/inv5.3/01-gir-list.png). Chi tiết theo kho ở tab riêng trong View. |
| J-GIR-08/09 | PASS kỹ thuật. Người duyệt dự kiến lưu ở Nháp, thiếu ứng viên chặn Gửi, chuyển người duyệt đổi task cùng vòng, người cũ bị chặn, Thu hồi/Từ chối/Gửi lại theo các ca outbound. [Người duyệt](../screenshots/inv5.3/06-gir-draft-approver.png), [Dirty guard](../screenshots/inv5.3/07-gir-dirty-guard.png), [Sửa](../screenshots/inv5.3/10-gir-edit.png), [Chờ duyệt](../screenshots/inv5.3/11-gir-submitted.png). |
| J-GIR-10 | PASS PostgreSQL. File hồ sơ bổ sung lưu cùng ĐNXK và tải theo quyền, ghi chú append-only, lịch sử hồ sơ và vòng duyệt. API ĐNXK trả số lượng và tham chiếu, không có trường giá. |
| J-AU-01/02/03/04 phần ĐNXK | PASS kỹ thuật. Người chỉ được gán kho cùng nhóm đọc tiến độ, người ngoài nhóm bị chặn, người tạo/người nhận việc thiếu VIEW bị từ chối. Mã PXK có link và đích ngoài scope trả 403. [Tham chiếu PXK](../screenshots/inv5.3/08-gir-pxk-reference.png), [403](../screenshots/inv5.3/09-pxk-out-of-scope.png). TRACE-04 giữ cơ chế rút gọn theo quyền trong truy vết; kiểm E2E truy vết ở INV5.6. |
| J-LC-03/04, §C | PASS PostgreSQL. PXK chưa hủy chặn Thu hồi ĐNXK, PNK nguồn chặn Thu hồi, hạn mức PR/HĐ và `PO done` giữ hiệu lực. Hai PXK khác kho cùng Gửi trên một hạn mức chỉ một thành công. Kiểm tra đối soát tồn/lô sau xuất. |
| J-WG-08 và khóa mã Nhóm kho | PASS PostgreSQL. Kho rỗng được ngừng khi Nhóm kho có ĐNXK, mã Nhóm kho bị khóa sau sử dụng. Ca cạnh tranh W3 trong đợt review bên dưới. |
| Hủy từ List | PASS Chromium 1366×768. [Menu dòng](../screenshots/inv5.3/12-gir-row-actions.png), [Lý do bắt buộc](../screenshots/inv5.3/13-gir-cancel-confirm.png). |
| INV5.4–INV5.6 | DEFERRED theo roadmap. Common PXK, giá xuất, toàn chuỗi E2E và diễn tập triển khai môi trường thật. |

Self-review Chromium 1366×768 đã đối chiếu với layout ĐNNK/PNK. Đã chỉnh cột bị cắt, hiển thị lý do Thu hồi bị khóa và dùng Common Person Picker cho người duyệt. Đã chạy lại Create, lưu Nháp, Edit/Gửi, tham chiếu PXK và thao tác Hủy từ List trên Test. Viewport khác chưa chạy.

Kiểm thử API outbound 48/48 PASS. Hai suite Nhóm kho/Chi nhánh PASS. Các lần kiểm lại sau chỉnh quyền, hồ sơ, danh sách và luồng PXK PASS. Web outbound/HĐ/route-permissions 28/28 PASS và kiểm lại outbound + Common List actions 13/13 PASS. Build API/web, TypeScript và `git diff --check` PASS. Web build báo dung lượng bundle lớn hơn ngưỡng báo của Vite. `graphify update .` PASS cho AST TypeScript. Một số file SQL bị bỏ qua do thiếu parser SQL.

BA nghiệm thu thao tác chọn từ HĐ và diễn giải số lượng trên Create/View, cách đọc tiến độ nhiều kho và trải nghiệm bàn giao việc giữa người lập với người duyệt. Dùng evidence cho các ca kỹ thuật đã chạy. Full regression do CI thực hiện sau khi BA cho phép mở PR.

## Common UI/UX compliance review

BA chưa nghiệm thu. Audit đối chiếu implementation và mở PR, PO, ĐNNK, PNK trên Chromium cùng dữ liệu Test. Đối chiếu thêm các ảnh INV4 của Approval Card và INV5.1a của ĐNNK Create.

| Phạm vi | Root cause và đối ứng |
|---|---|
| UI01 List | Đã dùng `ListPageLayout`, `DataTable`, `GridText` và menu dòng, nhưng toolbar chỉ có cờ chờ duyệt và trạng thái nằm trong component. Dùng `SearchInput`, `FilterToolbar`, `useListParams` với mã ĐNXK/HĐ, trạng thái, loại và tiến độ. Lọc trên tập danh sách API đã giới hạn scope. Giữ URL khi mở/quay lại và reset theo Common. Gộp số dòng xuất đủ với tiến độ để ưu tiên mã, nguồn và người duyệt. |
| UI02 Goods Grid | View thiếu tên hàng, mã PR là text, Edit không nạp số còn lại. Tái sử dụng `ScrollTable`, `DataTable`, `GridText`, `QuantityInput` và vùng `DetailTabs.below` theo PR/PO/ĐNNK. Grid nghiệp vụ PR/PO/ĐNNK chứa cột và model riêng về giá, đặt hàng hoặc nhận hàng nên dùng phần Common của grid. Cả ba mode cùng thứ tự Dòng, Mã PR, Mã hàng, Tên hàng, ĐVT. Edit đọc lại hạn mức qua API nguồn với `excludeGirId`. API chỉ trả định danh PR khi PR trong scope hiện hữu. View mở `LineTraceButton` tại dòng PR được đọc và giữ payload TRACE-04. |
| UI03 Phiếu xuất | Danh sách Stack tự dựng đã chuyển sang Common `DataTable` theo tab PR của HĐ, với link mã, chip trạng thái và empty state. Giữ đúng payload tham chiếu J-AU-02. |
| UI04 Tiến độ | Cột PN có `flex` quá rộng và dễ lẫn nguồn. Dùng thứ tự Kho, Dòng ĐNXK, Mã PR, PN, tên hàng, các số lượng căn phải và ĐVT. Thứ tự dòng khớp bảng hàng hóa. Test web có hai dòng cùng PN trong cùng kho, khác PR. |
| UI05 Workflow và footer | Dùng lại `DocumentWorkflowStepper` phía trên tabs, `DocumentWorkflowNodes` và `WorkflowCardField` với badge, vai trò và thời điểm xử lý. Giữ Common Person Picker. Bổ sung Hủy chứng từ ở Edit theo thứ tự Common và qua cùng Confirm Dialog bắt buộc lý do. |
| Picker, hồ sơ, ghi chú, lịch sử và dialog | Picker giữ lựa chọn qua tìm kiếm, dùng `FormDialog`, `FilterToolbar`, `SearchInput` và checkbox Common. Đổi phân loại xóa lựa chọn cũ để giữ quy tắc A/C. Hồ sơ và ghi chú tiếp tục dùng `DocumentDossierPanel` và `PrNotes`. Lịch sử dùng `DocumentHistoryTable`. Confirm và dirty guard dùng Common hiện có. |

Thay đổi Common duy nhất lúc chạy là prop `autoFocus` tùy chọn của `SearchInput` để picker đưa focus vào ô tìm kiếm. Các caller chỉ nhận hành vi focus nếu truyền prop. Không thay đổi CSS, bố cục hay hành vi mặc định của component Common.

**W3 race PASS.** Test khóa bằng advisory lock chỉ trong fixture, dừng INSERT sau khi giao dịch tạo ĐNXK đã lấy khóa share của Nhóm kho. Quan sát giao dịch `PUT /warehouse-groups/project` chờ PostgreSQL lock. Sau khi nhả khóa, ĐNXK đầu tiên lưu đúng nhóm và PUT trả `PROJECT_WAREHOUSE_GROUP_LOCKED`. Kiểm lại nhóm cấu hình và nhóm trên chứng từ. Fixture chạy tại Test `55454`.

Chromium 1366×768 PASS đối chiếu màn PR/PO/ĐNNK/PNK, tìm mã và quay lại List giữ URL, picker, Create/Edit, liên kết PR, các tab View và guard Hủy trong Edit. Ở 2560×1440 đã kiểm trình bày tab Người phê duyệt. Self-review vòng đầu thấy cột danh sách và nguồn nhập bị cắt, sau đó đã điều chỉnh chiều rộng, gộp tiến độ và dùng `GridText` cho tham chiếu PNK. Kiểm chứng cùng PN khác dòng PR bằng fixture web, còn fixture Chromium của vòng này dùng một dòng PR.

Targeted web outbound và Common List actions PASS 13/13, kiểm lại outbound sau polish PASS 6/6. PostgreSQL targeted PASS 4/4, bao gồm W3 race, lọc dữ liệu nguồn theo scope, tranh chấp hạn mức và hồ sơ/workflow PM. Build API/web, `git diff --check` và Graphify AST PASS. CI giữ full regression.

Evidence sau review ở [common-review](../screenshots/inv5.3/common-review/). Các ảnh đợt trước giữ làm đối chiếu. BA tập trung kiểm thứ tự và mật độ cột, cách đọc hạn mức khi sửa, phân biệt hai dòng cùng PN và trải nghiệm chọn/chuyển giao người duyệt. Dùng lại evidence kỹ thuật cho các ca đã PASS.

## Đối ứng BA UAT UI06–UI16

Review trước kiểm tra việc có dùng Common và các hành vi chính. Fixture trình duyệt có một dòng và mã kho ngắn nên chưa làm lộ clipping. Kiểm tra action chưa đối chiếu từng vị trí với PO/PNK, chưa đi từ trạng thái và quyền tới kết quả thành công/lỗi. Lần này đối chiếu `DocDetailView` của PO và `GrPages` của PNK. Hai màn này tự chọn Edit theo quyền, đặt Chuyển giao ở Workflow Card và đặt Từ chối/Duyệt ở footer.

| Finding | Nguyên nhân và đối ứng |
|---|---|
| UI06, UI13 | Cột mã và nguồn nhập vượt khung 1366×768 sau khi thêm mapping. Căn lại Grid, dùng `GridText.trailing` cho nút truy vết và dành đủ chỗ cho mã PNK/kho trong fixture. Divider phân cách nội dung tab và Goods Grid. Dùng `DataTable` ở View và `ScrollTable` + `QuantityInput` cho số lượng chỉnh sửa ở Create/Edit. |
| UI08 | Đề nghị và đã xuất giữ ở Goods Grid. Hạn mức còn được đề nghị nằm ở picker và Create/Edit. Tiến độ theo kho hiển thị lượng đã nhập từ PNK duyệt, lượng đã lập phiếu và lượng đã xuất. Dòng ĐNXK và mã PR phân biệt các dòng trùng PN. |
| UI09 | Dùng `DocumentFormGrid` và `ReadOnlyField` cho HĐ, khách hàng, Sales, PM. API giới hạn dữ liệu theo quyền đọc HĐ. Diễn giải A/C dùng `purpose` hiện có và giữ kế thừa PR vật tư theo CT9. Người lập ở Approval Card. Ghi chú dùng tab riêng. |
| UI10 | Picker dùng `FormDialog`, `DataTable`, `SearchInput` và Common Picker Selection. Kết hợp dòng HĐ, dòng PR và mã chính trên chuỗi mua hiện có. Kho và lượng nhận tính từ PNK `APPROVED` theo cặp dòng PR–mã chính. Create/Edit/View giữ mapping HĐ–PR. |
| UI11 | Bỏ state chuyển chế độ bằng nút Chỉnh sửa. Quyền `canEdit` quyết định mở trực tiếp editor. Giữ Common dirty guard, planned approver và dossier. |
| UI12 | `ActionResultDialog` nhận kết quả Lưu/Gửi, lệnh workflow, Ghi chú và Hồ sơ. `DocActionDialog` có tùy chọn báo lỗi validation qua popup cho ĐNXK, giữ inline để sửa hoặc tải lại. `PrNotes` nhận callback tùy chọn, giữ lỗi inline ở caller hiện hành. List ĐNXK dùng cùng tùy chọn khi Hủy/Thu hồi. |
| UI14–UI15 | Giữ `DocumentWorkflowStepper`, `DocumentWorkflowNodes`, `WorkflowCardField`, Person Picker và `ActionButton`. Chuyển giao ở card, Từ chối/Duyệt ở footer. Xác nhận hoàn thành là action footer độc lập. Ẩn Thu hồi khi hoàn thành. Quy tắc hoàn thành đủ/thiếu và hạn mức giữ theo UAT đã PASS. |
| UI16, UI07 | Bỏ nút Tạo PXK khỏi footer ĐNXK. Tab Phiếu xuất giữ bảng tham chiếu Common hiện hành. Source List tạo PXK và bổ sung thông tin tab thuộc INV5.4. |

PostgreSQL Test cô lập `55454`: targeted 7/7 PASS cho scope, W3 race, kế thừa mục đích, tạo trước nhập và workflow theo Nhóm kho. Đợt mở rộng 3/3 PASS cho hai dòng PR về một dòng HĐ, mã tạm chuyển sang hai mã chính, nhập một/hai kho và cập nhật lại sau thu hồi PNK. Web outbound và Common List actions 13/13 PASS. Full regression để CI.

Chromium 1366×768 đối chiếu trực tiếp PO/PNK, kiểm List, Create, Edit tự động, View, các tab, picker, lưu mới/lưu sửa, người lập có Chuyển giao, footer và kết quả Duyệt của người được giao. Kiểm tra dialog Hoàn thành thiếu bắt buộc lý do trước khi gửi. Hai phiên sửa cùng chứng từ hiển thị popup lỗi xung đột và giữ giá trị chưa lưu. Ảnh lưu tại [ba-followup](../screenshots/inv5.3/ba-followup/). Đối chiếu [View](../screenshots/inv5.3/ba-followup/02-view.png), [tiến độ hai kho](../screenshots/inv5.3/ba-followup/05-warehouse-progress.png), [picker](../screenshots/inv5.3/ba-followup/10-source-picker.png), [kết quả lưu](../screenshots/inv5.3/ba-followup/12-save-result.png), [footer người duyệt](../screenshots/inv5.3/ba-followup/14-approver-footer.png), [kết quả duyệt](../screenshots/inv5.3/ba-followup/16-approve-result.png), [dialog hoàn thành](../screenshots/inv5.3/ba-followup/17-complete-short-dialog.png) và [lỗi xung đột](../screenshots/inv5.3/ba-followup/18-save-conflict.png).

Picker chưa nhập hiển thị trống Kho và Đã nhập. Kiểm tra cột ĐVT nằm trong khung 1366×768 với độ rộng cuối cùng. [Ảnh picker chưa nhập](../screenshots/inv5.3/ba-followup/19-picker-no-receipt.png).

Build API/web và TypeScript PASS. `git diff --check` PASS. Graphify AST đã cập nhật, ba tệp SQL thiếu parser như các đợt trước.

BA tập trung đọc mapping và các số liệu khi chọn hàng, kiểm cách bố trí Approval Card/Footer trong vai trò thực tế, và đánh giá trải nghiệm hoàn thành. Dùng evidence cho ca kỹ thuật đã PASS. Lần chạy thử đầu do thiếu biến Docker `POSTGRES_USER` đã khởi tạo `mini_erp_test` trên instance local `5442` theo cấu hình mặc định, rồi được dừng. Lần chạy có evidence xác minh trước đích `55454` và dùng storage Test riêng. Không reset database Dev, dataset BA UAT hoặc PROD. Checkpoint chờ BA nghiệm thu.

## Final BA feedback

BA đã kết thúc hai vòng UAT. Agent thực hiện re-UAT cho các thay đổi cuối.

| Finding | Đối ứng |
|---|---|
| UI17 | Common `TextField` và `ReadOnlyField` có tối thiểu hai dòng khi Tạo/Sửa/Xem. Dùng lại `purpose`. |
| UI18 | Wrapper `trailing` của Common `GridText` dùng chung cho PR/PO/PNK thiếu gap. Thêm token spacing tại Common, giữ tooltip khi PN bị cắt và giữ icon ở cuối. Kiểm thêm cột PN ĐNXK. |
| UI19 | ĐNXK trước đây có popup đúng component nhưng nội dung chung chung. Dùng lại kích thước, animation và bộ đếm 3 giây của `ActionResultDialog`. Bổ sung tên thao tác, mã và trạng thái khi có. Popup lỗi hiển thị nguyên nhân và Đã hiểu. Action workflow đóng dialog trước khi mở kết quả. Xung đột workflow vẫn dùng hướng dẫn tải lại của Common dựa trên mã lỗi, lỗi hạn mức có nội dung nghiệp vụ riêng. |
| UI20 | Dùng đệm dọc chuẩn của panel compact sau divider cho vùng Goods Grid ở mọi tab. |
| Rà soát cuối | Tiêu đề hoàn thành dùng nhãn xác nhận sẵn có. Cột nguồn đổi thành PNK đầu tiên · kho. Người duyệt List lấy người đang được phân công và để trống nếu chưa có, theo PO. Thu hồi bị khóa có tooltip nhận focus bàn phím. Đối chiếu lại dữ liệu chung và mapping bằng dữ liệu HĐ/PR theo scope hiện hành. |

Common đã đối chiếu: `GridText.trailing`, form nhiều dòng, `ActionResultDialog`, `DocActionDialog` và Common List. Skill §6 bổ sung yêu cầu so sánh code, giao diện và thao tác bằng fixture đại diện, bao gồm các vai trò và trạng thái làm thay đổi UI.

Kiểm tra chỉ đọc trên `5442` xác nhận `mini_erp_test` và template đều có 63 bản ghi migration và đã nhận W3. `mini_erp` có 61 bản ghi, migration cuối là WarehouseGroups. Log lần chạy cũ ghi giai đoạn migration của Test. Kết hợp cấu hình và đường dẫn Jest, tác động xác nhận được là lần khởi tạo Test và template trên instance local. PostgreSQL không có log câu lệnh hoặc snapshot trước/sau để đối chiếu từng dòng Dev. Đợt này chỉ đọc instance đó; preflight đã từ chối chạy Jest với cổng `5442` trước khi kết nối. Lần kiểm chứng dương chạy trên PostgreSQL mới cô lập `55455` với storage Test riêng. CI có xác nhận cổng instance tạm trong workflow.

Full regression để CI. UI07 và Source List tạo PXK tiếp tục thuộc INV5.4.

**Agent re-UAT PASS.** Chromium 1366×768 đối chiếu PR/PO/PNK, kiểm Create/Edit/View và khoảng cách Goods Grid trên tất cả tab. Kiểm thêm View tại 1920×1080. Kiểm người lập, người duyệt, Thu hồi khóa có tooltip khi dùng bàn phím, tên người duyệt ở List, tiêu đề Hoàn thành xuất, kết quả Lưu tự đóng, và lỗi giữ dữ liệu chưa lưu. Fixture UI thay PN dài để đo gap 6 px và kiểm tooltip. Hai lỗi 409 được mô phỏng riêng ở browser để kiểm trạng thái hiển thị của editor và workflow. Backend mapping tiếp tục được kiểm bằng PostgreSQL. Các action khác được audit theo đường gọi Common; browser không lặp lại mọi mutation đã PASS.

[View](../screenshots/inv5.3/closure/01-view.png) · [View 1920](../screenshots/inv5.3/closure/03-view-1920.png) · [Result Popup](../screenshots/inv5.3/closure/05-save-result.png) · [PN dài](../screenshots/inv5.3/closure/06-long-pn.png) · [Hạn mức](../screenshots/inv5.3/closure/07-quota-conflict.png) · [Xung đột phiên bản](../screenshots/inv5.3/closure/08-version-conflict.png) · [Create mapping](../screenshots/inv5.3/closure/09-create-mapping.png) · [Hoàn thành xuất](../screenshots/inv5.3/closure/10-completion.png) · [Thu hồi khóa](../screenshots/inv5.3/closure/11-recall-blocked.png).

Targeted Web 13/13, PostgreSQL 1/1, build web, TypeScript API, `git diff --check` và Graphify AST PASS. Phát hiện sẵn có ngoài đối ứng là Common `DialogHeading` có thể trùng ID nhãn trong DOM, dù tiêu đề hiển thị đúng. Kiến nghị sẵn sàng để BA xác nhận PASS từ báo cáo và evidence. Hai vòng UAT nghiệp vụ trước giữ nguyên kết quả.

## Final Common UI Closure

**BA PASS, pending CI/merge.** BA chấp thuận kết quả nghiệp vụ và hai vòng UAT trước đó. Ba điều kiện Common UI cuối đã được đối ứng và kiểm chứng.

| Finding | Root cause và đối ứng |
|---|---|
| Trace icon | Chromium đo từ biên phần chữ đến viền nút là 6 px trước khi sửa. Common `GridText` dành 8 px để tách mã ngắn khỏi nút. Nút giữ 34 px. PN dài vẫn co, hiện ellipsis và tooltip đầy đủ. |
| Goods Grid | Colgroup Create/Edit khai báo width cho mọi cột, khiến bảng chia phần dư cả cho cột số và thao tác. Áp dụng pattern `ScrollTable` của PO/PNK với cột Tên hàng co giãn và tổng độ rộng tối thiểu. View dùng flex sẵn có cho Tên hàng. Tại 1920 px, ô cuối của View và Edit chạm mép phải container theo đo DOM. Tại 1024 px, Create cuộn ngang đến được cột thao tác. |
| DialogHeading | MUI `DialogTitle` mặc định nhận ID từ ngữ cảnh dialog; span tiêu đề đồng thời dùng ID đó. Container có ID riêng, giữ `aria-labelledby` trỏ tới đúng một span chứa tiêu đề. Nút Đóng giữ tên truy cập riêng. |

Chromium 1366×768 và 1920×1080 PASS với GIR Create/Edit/View và các consumer PR/PO/PNK có dữ liệu. Kiểm PN dài bằng fixture UI. Đo 8 px từ phần chữ tới viền nút ở cả hai viewport. Picker và Trace Dialog có tên truy cập chính xác và một ID nhãn. Independent review kiểm lại GIR View/Edit, PNK và Trace Dialog. [Evidence](../screenshots/inv5.3/common-closure/)

Targeted Web **36/36 PASS**, bao gồm regression tên truy cập và ID nhãn cho Common Confirm Dialog. TypeScript và build Web, `git diff --check`, Graphify AST PASS. Các ca nghiệp vụ, migration, concurrency và phân quyền giữ kết quả đã duyệt. Full regression để CI. Ghi nhận giới hạn chứng cứ sự cố `5442` và preflight ở mục trước vẫn áp dụng. UI07 và Source List tạo PXK thuộc INV5.4.
