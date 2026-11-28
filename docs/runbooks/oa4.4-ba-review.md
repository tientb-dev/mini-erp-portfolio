# OA4.4 · Cấu hình quy trình và picker chứng từ · BA Accepted

Ngày kiểm chứng 29/11/2026. Nhánh `feat/workflow-eligibility`, baseline Web `64187a0` sau OA4.3 BA Accepted.

## Thiết kế và phạm vi

- **Hệ thống → Cấu hình quy trình** dùng `ListPageLayout`. Loại chứng từ chọn ở panel trái và được lưu trên URL. Panel phải của HĐ trình bày phân công Sales/PM. Panel PR trình bày hai luồng duyệt song song, hội tụ vào nhóm tiếp nhận. PO và chứng từ kho hiển thị tóm tắt nghiệp vụ hiện hành.
- **Cấu hình nhóm** dùng `FormDialog`, DataTable, Search Input, FilterToolbar, xác nhận diff và Action Result. Xem lịch sử trong dialog riêng dùng `ActivityHistoryTable`, tải thêm theo cursor. Hai trường tên và quyền nghiệp vụ hiển thị nhãn tiếng Việt ở chế độ chỉ đọc. Nhóm rỗng có cảnh báo. Số trên thẻ là eligibility cấp nhóm. Eligibility theo phạm vi và trạng thái chứng từ được module sở hữu xử lý khi chọn người.
- **Common Role/User Picker** dùng cùng DataTable và lựa chọn theo ID. Picker quản trị hỗ trợ nhiều mục, cho thấy thành viên đã chọn và trạng thái ngừng hoạt động. Picker đơn trên chứng từ yêu cầu người dùng chọn tường minh, kể cả khi chỉ có một ứng viên. Footer hiển thị số đã chọn. FormDialog lồng nhau xử lý submit ở đúng dialog. Workflow card giữ chiều cao tối thiểu để thông báo và nút không chồng nội dung.
- **HĐ** giữ entry point tạo/sửa và lọc Sales lịch sử. Dialog PM lưu độc lập qua endpoint của Sales Contract. Confirm đổi/gỡ PM giải thích ảnh hưởng quyền xem PR nguồn. HĐ ACTIVE vẫn hiển thị Sales dưới dạng thông tin chỉ đọc.
- **PR** giữ Document Page Layout và tab Người phê duyệt. Creator có cả hai trách nhiệm trên HĐ nguồn mới chọn luồng. Approver/Receiver tra cứu độc lập. Người đọc workflow thấy tên đã snapshot, cảnh báo người xử lý mất điều kiện và thao tác khi capability phù hợp.

D02 là ngoại lệ đã duyệt cho PM trên HĐ ACTIVE. Quy tắc khóa HĐ ở tài liệu nghiệp vụ tiếp tục áp dụng cho các trường thông tin chung còn lại. D01–D07 giữ theo quyết định BA, gồm việc cho Approve hoàn tất bước duyệt khi receiver mất eligibility và giữ lựa chọn cũ trên PR nháp. [Quyết định D01–D07](oa4.0-current-state-review.md#5-quyết-định-ba-đã-duyệt) · [ADR-0018](../architecture/decisions/ADR-0018-organization-authorization.md)

## API contract

| API | Contract OA4.4 |
| --- | --- |
| `GET /admin/workflow-groups`, detail, member-options, candidates, history | Quyền cấu hình của loại chứng từ lọc danh sách và bảo vệ từng nhóm. Preview đã lưu dùng `candidates`. |
| `POST /admin/workflow-groups/:id/preview` | Đọc mô phỏng trong transaction read-only, nhận `{ version, roleIds, userIds }` và bộ lọc `q,status,page,pageSize`. Dùng cùng evaluator với preview đã lưu, loại trùng theo User ID, giữ nguồn Vai trò/Người dùng, trả nguyên nhân cấp nhóm. Version cũ trả 409. |
| `PUT /admin/workflow-groups/:id` | Giữ kiểm version, audit append-only và ghi trong transaction. No-op giữ version và lịch sử. Cấu hình thành viên cho phép inactive hoặc chưa có quyền nghiệp vụ. Quyền hiệu lực tiếp tục đến từ Authorization. |
| `GET /purchase-requisitions/assignment-candidates` | Thay endpoint `GET /pr-workflow/creator-candidates`. Nhận HĐ nguồn, route, owner dự kiến. Service demo tiếp tục gọi entry point nội bộ của Procurement. |
| `GET /purchase-requisitions/:id/candidates` và candidate API tạo PR | Tra theo `q,page,pageSize`, thêm `slot=APPROVAL\|RECEIPT` cho từng picker, và `candidateId` để kiểm người đang chọn ngoài trang hiện tại. Giữ các trường `approvers,receivers,approverTotal,receiverTotal`. |
| Candidate API HĐ và PR reassign | HĐ nhận owner lúc tạo hoặc slot và version khi sửa. Reassign nhận version, round và step. Cả hai nhận `q,page,pageSize,candidateId`. Business candidate API mặc định 25 và tối đa 100. |
| `GET /sales-contracts/:id`, `GET /purchase-requisitions/:id` | HĐ có tên PM, tín hiệu eligibility của Sales/PM đang lưu và action permission PM. PR có tên lựa chọn nháp và boolean hoặc null cho eligibility của current assignee và receiver đã snapshot. |
| Mutation PR chọn người | Giữ mã lỗi `PR_CANDIDATE_NOT_ELIGIBLE`, thêm `candidateSlots` khi evaluator từ chối người duyệt hoặc tiếp nhận. UI đánh dấu từng ô và giữ dữ liệu. |

## Ma trận authorization và capability

| Tình huống | Điều kiện |
| --- | --- |
| Xem menu và mở trang | Có ít nhất một trong `SALES_CONTRACT.CONFIGURE` hoặc `PR.CONFIGURE`. |
| Đọc, preview, sửa, xem lịch sử nhóm | Configure permission đúng loại chứng từ, phiên đăng nhập đủ điều kiện. |
| Chọn Sales của HĐ | VIEW và CREATE khớp scope của HĐ dự kiến. Sửa nháp dùng H-01 và version. Chốt kiểm lại người đã lưu tại server. |
| Phân công PM | HĐ.VIEW và ASSIGN_PM theo D02. Nháp theo H-01, ACTIVE được thao tác, CANCELED chỉ đọc. Thay đổi/gỡ bắt buộc lý do nếu đã lưu PM và kiểm scope trước/sau. |
| Chọn luồng và người xử lý PR | Module Procurement kiểm creator, HĐ nguồn, route, quyền/scope, owner và version; preview theo role của bước. |
| Duyệt, từ chối, tiếp nhận | Server `canDecide` theo người được giao, node hiện hành, action scope và live eligibility. Thiếu quyền của actor và người được giao mất eligibility có thông báo riêng. |
| Phân công lại | Server `canReassign` giữ ba nhánh BA đã duyệt. Mutation kiểm version, vòng, bước và lý do, kiểm lại người thay thế. |

Query key chứa ngữ cảnh đầy đủ và dùng tín hiệu hủy. Đổi owner, route, nguồn, version hoặc bước không áp dụng kết quả picker cũ. Kiểm người đang chọn chạy theo ID nên người đủ điều kiện ngoài trang đầu không bị đánh dấu sai. Nháp giữ người đã lưu mất eligibility theo D07. Conflict cấu hình giữ danh sách đang sửa và yêu cầu tải phiên bản mới để đối chiếu diff. Conflict phân công lại giữ người đã chọn và lý do trong dialog, khóa thao tác cũ và yêu cầu tải lại chứng từ. Việc thu hồi hoặc phân công lại vẫn đi qua hành động nghiệp vụ hiện hành.

## Kiểm thử và môi trường

- Regression API chạy trên container `mini-erp-oa44-test` cổng loopback 5544, PostgreSQL 16, database `mini_erp_test`, owner `oa44_test`, storage tmpfs và không gắn volume dự án. Browser UAT dùng container riêng `mini-erp-oa44-uat` cổng 5545, API thật 3144 và Vite 5184. Tên database, owner, mounts và cổng được xác minh trước khi chạy fixture.
- Full API đạt 341/341 test trong 24 suite với `--testTimeout=30000`. Test API bao phủ preview đề xuất, dedup và quyền, không ghi lịch sử, nhóm rỗng, stale version, endpoint mới, tìm theo slot/ID, lỗi từng bước và D04/D07. Suite hiện hành kiểm PM, reassign, concurrency, quyền, audit và hồi quy chứng từ.
- Test Web bao phủ menu/route, picker đổi owner, giữ lựa chọn khi phân trang/tìm kiếm/tải lại, phản hồi đến muộn và các thao tác PR. Full Web đạt 169/169 test trong 22 file.
- API build, Web build và `git diff --check` đạt. Log còn cảnh báo pg driver từ baseline và kích thước bundle Vite vượt ngưỡng cảnh báo.
- Đã dùng Chromium thật để kiểm dialog nằm trong viewport, tài liệu không tràn ngang, font, bảng và footer. Ảnh thu trực tiếp từ API Test. Baseline dùng Web `64187a0` trên cùng dữ liệu fixture và API Test để so sánh giao diện.

## Visual evidence

Có 44 ảnh trước/sau. Tất cả tên dưới đây có ảnh `-1366.png` ở 1366×768 và `-1920.png` ở 1920×1080 trong `docs/screenshots/oa4.4/`. [Thư mục ảnh](../screenshots/oa4.4/)

| Tiền tố tệp | Actor và dữ liệu | Kiểm chứng |
| --- | --- | --- |
| `00a`, `00b`, `00c` | ADMIN trên baseline, trang hệ thống, HĐ nháp và PR chờ tiếp nhận | Menu cấu hình chưa có, Sales dùng dropdown, workflow chưa báo eligibility snapshot. |
| `01`, `02` | ADMIN, nhóm Sales/PM HĐ và hai luồng PR | Năm nhóm gắn đúng bước, có số thành viên, số ứng viên và hành động. Hai nhánh duyệt hội tụ về tiếp nhận. |
| `03`–`07` | ADMIN, nhóm Sales có cùng nhân sự qua Vai trò và Người dùng, thêm Quản lý kho | Preview đã lưu loại trùng. Picker Vai trò/Người dùng, tìm theo mã, preview chưa lưu hiển thị đủ/thiếu quyền và xác nhận diff. |
| `08`, `09` | ADMIN xem lịch sử sau lưu, Sales truy cập URL cấu hình trực tiếp | Lịch sử ghi thay đổi. Sales bị chặn route và menu ẩn. |
| `10`–`12` | ADMIN tạo HĐ, đổi/gỡ PM của HĐ ACTIVE, sửa HĐ nháp có Sales mất eligibility | Picker Sales hoạt động. Confirm PM nêu tác động. Gán, đổi và gỡ đi qua UI, đổi/gỡ có lý do và đọc lại thành công. Sales cũ vẫn hiện cùng cảnh báo. |
| `13`, `14`, `15` | Sales có cả hai trách nhiệm trên HĐ nguồn. PR nháp và PR được duyệt sau khi receiver mất eligibility | Chọn luồng Sales và mở picker người duyệt. PR nháp giữ receiver. Approve chuyển bước, người snapshot vẫn hiển thị và có hướng phục hồi. |
| `16`, `17` | Sales creator, PR chờ duyệt có người thay thế, phiên thứ hai cập nhật phân công | Picker theo bước hiện tại. Xung đột trả 409, giữ lý do, yêu cầu tải lại. |
| `18`, `19` | ADMIN với PM đã bị gỡ khỏi nhóm và hai phiên sửa cùng nhóm | PM cũ còn hiển thị kèm cảnh báo. Xung đột nhóm giữ form, yêu cầu tải lại rồi đối chiếu. |

Trace Chromium cục bộ cho cấu hình và PR nằm tại `artifacts/evidence/oa4.4/`. Console ghi 409 dự kiến ở các kịch bản xung đột. Baseline visual so sánh Web `64187a0` với Web OA4.4 trên API Test, phạm vi nghiệp vụ được kiểm bằng API regression riêng.

## Carryover

OA4.5 thực hiện Clean Reset theo phê duyệt BA và gỡ schema/API pool legacy. OA6 giữ phần mở rộng lifecycle/lịch sử HĐ. OA7 giữ nguyên carryover bootstrap timeout. OA4.4 chỉ dùng PostgreSQL Test biệt lập. BA chấp nhận toàn bộ OA4.4 ngày 29/11/2026, gồm UI01–UI08 và FIX01–FIX06. [Xác nhận và giới hạn kiểm chứng](oa4.4-ui-revision-ba-review.md).
