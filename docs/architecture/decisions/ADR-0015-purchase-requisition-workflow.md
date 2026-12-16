# ADR-0015 — Phê duyệt và tiếp nhận Đề nghị mua hàng

> **OA6.4 (D04, D10-N):** cột nút workflow PR `pr_workflow_nodes.department` đổi tên thành `assignee_role_label` (API `assigneeRoleLabel`, UI "Vai trò"): snapshot tên Role cấp quyền bước cho người được giao, ghi khi Gửi duyệt và khi Phân công lại; không suy ra lại từ Candidate Group hay Role hiện tại. Dòng "Người tạo" vẫn hiển thị Role hiện tại (D10-N). Migration `1734652800000-PrWorkflowAssigneeRoleLabel`.

> **Sửa đổi bởi [ADR-0018](ADR-0018-organization-authorization.md)** (đã chấp nhận): pool chuyển sang nhóm ứng viên Role + User (OA4); bỏ đọc PR ngầm theo `PR.CREATE/APPROVE/RECEIVE` (OA3). Quy tắc workflow và Reassign giữ nguyên.

> **OA4.0 BA Accepted.** Giữ hai Creator Route SALES/PM. Purchasing tiếp nhận PR theo phân công và không tạo/sửa PR thay người tạo. Kiểm nhóm duyệt/tiếp nhận live khi xử lý, giữ lựa chọn nháp hết eligibility kèm cảnh báo, kiểm lựa chọn mới lúc lưu và cả hai lúc submit/resubmit. Nếu receiver mất eligibility trước Approve, chuyển bước như hiện hành, giữ assignment/task và quy tắc badge, phục hồi bằng Recall/Reassign hiện có. OA4.5 gỡ API quản trị pool và bảng legacy theo D05. OA4.2 đã chuyển phân công PM sang `PUT /sales-contracts/:id/responsible-pm`. [Quyết định OA4.0](../../runbooks/oa4.0-current-state-review.md#5-quyết-định-ba-đã-duyệt) · [OA4.2](../../runbooks/oa4.2-ba-review.md)

- **Trạng thái:** Đã chốt trong PR #18.
- **Phạm vi:** PR hàng bán và PR vật tư. Thay thế workflow một cấp của PR trong ADR-0007 và bổ sung phạm vi xem của ADR-0014.

## Trạng thái và phân công

- `DRAFT → WAITING_FOR_APPROVE → WAITING_FOR_RECEIPT → DONE`. `APPROVED` là kết quả của bước. `REJECTED` cho phép sửa và gửi lại.
- Sales hoặc PM có `PR.CREATE` chỉ tạo PR cho HĐ mà mình phụ trách. HĐ dùng trường Sales hiện có và thêm một PM tùy chọn. Nếu cùng phụ trách theo cả hai vai trò, người tạo chọn luồng.
- Admin cấu hình tập người phê duyệt cho Sales và PM, cùng một tập người tiếp nhận. Tư cách ứng viên dựa trên thành viên tập và permission hiện hành trong RBAC. Tài khoản được gán theo hợp đồng với `PR.CREATE` có phạm vi tạo PR; tên role do cấu hình quyết định.
- Người tạo có thể lưu lựa chọn ở Nháp hoặc chọn lại khi Gửi duyệt. Submit lưu snapshot người xử lý và tên vai trò cấp quyền theo vòng. Action xử lý kiểm tra lại assignment, tư cách ứng viên, tài khoản hoạt động và permission trong transaction. Thu hồi eligibility tác động ngay sau commit, giữ nguyên phân công và trạng thái PR.
- Người tạo thu hồi ở hai trạng thái chờ, nhập lý do, quay về Nháp và vô hiệu hóa các bước của vòng đã thu hồi. Gửi lại mở vòng mới. Hai bước đều cho từ chối và bắt buộc lý do.
- Người tạo được hủy Nháp hoặc Bị từ chối. Với PR Hoàn tất, hủy yêu cầu không còn PO chưa hủy. *Cập nhật BA-C3-07 (COM3.2, 15/12/2026):* mọi lần Hủy PR bắt buộc lý do (trước đây chỉ khi Hoàn tất); `POST /purchase-requisitions/:id/cancel` nhận `reason` bắt buộc, thiếu → 400 validation hoặc `REASON_REQUIRED`. PR Hoàn tất không thể thu hồi. Quyết định Final Fix Phase 4.1 giữ kiểm tra PO trực tiếp. Các chứng từ từ PO trở đi kiểm tra phụ thuộc theo nghiệp vụ tương ứng. GIR/GI không chặn trực tiếp Hủy PR.
- PO chỉ lấy dòng PR Hoàn tất. GIR A/C lập theo hạn mức SL đã đặt PO `DONE` của từng dòng PR (CT1 sửa đổi PROD5.2a, 03 §3; thay quy tắc `PO done`). GRR/GR tiếp tục kiểm tra trạng thái của chứng từ nguồn trực tiếp.

## Xem chứng từ, ghi chú và thông báo

- `PR.VIEW` giữ phạm vi xem đầy đủ. Người có quyền tạo, duyệt hoặc tiếp nhận được mở danh sách giới hạn theo vai trò trong chứng từ hoặc HĐ. Quyền chỉ xem của Sales phụ trách HĐ theo ADR-0014 vẫn áp dụng. API con `/:id/lines` vẫn yêu cầu `PR.VIEW`.
- Ghi chú lưu nội dung, người gửi và thời điểm. Xem lịch sử theo quyền xem PR. Lịch sử ghi vòng, hành động, trạng thái trước và sau, người thao tác và lý do. Kết quả bước đã hết hiệu lực vẫn lưu trong vòng cũ.
- Thông báo trong ứng dụng được ghi cùng transaction workflow. Submit/Resubmit giao việc phê duyệt. Approve báo kết quả cho creator và giao việc tiếp nhận. Receive và Reject báo kết quả cho creator, Reject kèm lý do. Recall đóng công việc và thông báo cho người đang được phân công bước hiện tại.
- Task thông báo có bước xử lý và thời điểm kết thúc, độc lập với đã đọc/chưa đọc. Mỗi PR có tối đa một task đang mở. Quyết định/Recall/Reassign đóng task cũ trong transaction; chuyển bước hoặc Reassign giao task mới. Chuông giữ sự kiện và task đã đóng để tra cứu, badge chỉ tính thông báo chưa đọc còn hiệu lực.

## Cấu hình và triển khai

Cấu hình qua OpenAPI bằng người dùng có `PR.CONFIGURE` (seed cấp cho ADMIN):

- Quản trị cấu hình ba nhóm PR qua Hệ thống → Cấu hình quy trình hoặc `/admin/workflow-groups`, với quyền `PR.CONFIGURE`.
- `PUT /sales-contracts/:id/responsible-pm` nhận `version, userId, reason` theo D02 và quyền `SALES_CONTRACT.ASSIGN_PM`.
- Creator có `PR.CREATE` dùng `GET /purchase-requisitions/assignment-candidates?salesContractId=…&route=…` khi tạo hoặc `GET /purchase-requisitions/:id/candidates` khi sửa/gửi PR. Backend giới hạn theo hợp đồng/creator, trả người còn hoạt động và bỏ chính creator.
- Gửi duyệt cần `approverId`, `receiverId` và ngữ cảnh `version`, `round`, `step`. `approve` xử lý bước `APPROVAL`, `receive` xử lý bước `RECEIPT`. Reject/Recall/Cancel cũng yêu cầu ngữ cảnh. Trạng thái Nháp/Bị từ chối dùng `CREATE`, Hoàn tất/Hủy dùng `CLOSED`. Khi ngữ cảnh cũ, API trả `409 STALE_WORKFLOW_CONTEXT`.
- Migration Phase 2 chuyển approver cũ vào tập Sales/PM tương ứng và hợp nhất receiver cũ vào tập tiếp nhận chung. Snapshot cũ giữ nguyên. Không hỗ trợ downgrade làm mất dữ liệu từ tập nhiều người về một cặp. Demo seed trên Test dùng nhóm Sales phụ trách HĐ, duyệt PR luồng Sales và tiếp nhận PR đã cấu hình.
- Phase 3 thêm `GET /purchase-requisitions/:id/reassignment-candidates` và `POST /purchase-requisitions/:id/reassign`. Body Reassign gồm `version`, `round`, `step`, `assigneeId`, `reason`. Danh sách người thay thế loại creator và người hiện tại. `PR.REASSIGN` dùng cùng phạm vi đọc PR hiện có, không tự mở rộng phạm vi chứng từ.
- Migration thông báo chuyển các bản ghi giao việc cũ thành task đúng bước và giữ tối đa task mới nhất khớp người xử lý/bước/vòng hiện tại. Bản ghi cũ được giữ lại.

Migration schema workflow đầu tiên yêu cầu bảng PR rỗng. Migration bổ sung của Phase 1 bảo toàn PR và lịch sử hiện có, theo [ADR-0016](ADR-0016-common-document-records.md). Script reset riêng chỉ dành cho PR test và từ chối xóa khi PO/GIR còn tham chiếu.

Phase 4.1 dùng POST /purchase-requisitions/save-new cho tạo nháp hoặc tạo và gửi duyệt. UUID idempotency theo người tạo cùng fingerprint request cho phép phát lại đúng payload và từ chối tái sử dụng khóa với payload khác. PATCH /purchase-requisitions/:id/submit-edited kiểm tra version, vòng và bước ban đầu trước khi lưu thay đổi và gửi duyệt. Hai API dùng chung luồng domain hiện có và ghi header, dòng hàng, assignment, lịch sử và thông báo trong một transaction. Migration chỉ bổ sung cột nullable và unique index, giữ dữ liệu PR hiện tại. Trang PR dựa trên canCancel để hiển thị thao tác hủy. Backend kiểm tra lại phạm vi và PO trực tiếp trong transaction.

## Quyết định UAT cho các phase tiếp theo

- Admin cấu hình tập đủ điều kiện, creator chọn người khi Gửi duyệt. Kiểm tra eligibility hiện hành khi hành động. Thu hồi eligibility có hiệu lực ngay với cả người đã được phân công.
- Một người có thể vừa phê duyệt vừa tiếp nhận nếu đủ điều kiện ở từng bước. Creator không được xử lý PR của mình.
- `PR.CONFIGURE` quản lý cấu hình. `PR.REASSIGN` độc lập cho quyền phân công lại của Admin. Giữ các quyền của creator và người tiếp nhận hiện tại theo ma trận UAT.
- Reassign chỉ tác động node đang chờ, có lý do, giữ nguyên trạng thái và vòng. Cập nhật assignment, hàng đợi, activity và thông báo cho người cũ/mới cùng transaction.
- Action phải mang ý định tường minh, version, round và step. Backend kiểm tra lại dưới khóa trong transaction. Tổ chức, quyền và phân công đổi qua cấu hình. Role trong card dùng nhãn **Vai trò**.
- Phase 1 bổ sung permission và lưu trữ chung. Phase 2 triển khai Eligibility và kiểm soát ngữ cảnh action. Phase 3 triển khai Reassign và thông báo theo loại công việc/sự kiện.
