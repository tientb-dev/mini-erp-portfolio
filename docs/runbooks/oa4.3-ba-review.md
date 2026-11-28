# OA4.3 — PR Workflow Integration

**BA Accepted.** Nhánh `feat/workflow-eligibility` từ OA4.2 BA Accepted (`a503b63`). OA4.3 chuyển các đường chạy PR sang Candidate Group, giữ vòng đời và các ràng buộc của PR, HĐ nguồn, PO và kho. [Quyết định D01–D07](oa4.0-current-state-review.md#5-quyết-định-ba-đã-duyệt) · [Bàn giao OA4.2](oa4.2-ba-review.md)

## API

| Endpoint | Ngữ cảnh và phản hồi |
|---|---|
| `GET /pr-workflow/creator-candidates` | `salesContractId` bắt buộc, `route=SALES\|PM`, `ownerOrgUnitId` theo OA3. Bỏ owner lấy đơn vị chính; `null` chỉ khi actor không có membership. Server kiểm HĐ.VIEW, HĐ ACTIVE và trách nhiệm theo route. Hai route hợp lệ cần chọn tường minh. Kiểm PR.VIEW/CREATE trên PR dự kiến của actor. |
| `GET /purchase-requisitions/:id/candidates` | `version` bắt buộc. Chỉ creator hợp quyền và scope OA3, ở DRAFT/REJECTED, còn đủ trách nhiệm theo route đã lưu. Server lấy owner, source và assignments thật. |
| `GET /purchase-requisitions/:id/reassignment-candidates` | `version,round,step` bắt buộc. Kiểm PR.VIEW, nhánh reassign và node hiện tại. Trả `{current,candidates,total}`. |
| `GET /purchase-requisitions/:id` | Bổ sung `canDecide` tính từ VIEW, action scope, node chưa xử lý ở bước hiện tại và live group eligibility. Giữ `canReassign,canEdit,canCancel` theo quy tắc hiện có. |
| API ghi PR | Giữ URL và payload nghiệp vụ. Xác thực lại ứng viên trong transaction. Lỗi chung `PR_CANDIDATE_NOT_ELIGIBLE` không trả lý do nội bộ. Context cũ trả 409 theo cơ chế version/workflow hiện có. |

Hai picker tạo/sửa trả `{approvers,receivers,approverTotal,receiverTotal}`. Picker nhận `q,page,pageSize`, trang bắt đầu từ 1, mặc định 25 dòng khi phân trang, tối đa 100. Bỏ `page` phục vụ dropdown hiện có. Options chỉ trả ID, mã nhân sự, họ tên và nhãn Role cấp quyền xử lý. Trả 403 nếu thiếu quyền, 404 nếu có VIEW nhưng ngoài scope hoặc tài liệu không tồn tại, 400 cho ngữ cảnh/query sai dạng.

## Eligibility và phân quyền actor

| Bước | Group | Điều kiện ứng viên |
|---|---|---|
| APPROVAL luồng SALES | `PR_APPROVE_SALES` | Group eligibility, scope `PR.APPROVE` và `PR.VIEW` độc lập. |
| APPROVAL luồng PM | `PR_APPROVE_PM` | Cùng phép kiểm trên route PM đã lưu hoặc chọn cho PR mới. |
| RECEIPT | `PR_RECEIVE` | Group eligibility, scope `PR.RECEIVE` và `PR.VIEW` độc lập. |

Foundation kiểm hợp Role/User, nhân sự/tài khoản và grant hiệu lực theo D03. Loại creator ở cả hai bước; reassign loại thêm assignee hiện tại. Cùng một người có thể giữ hai bước nếu đạt cả hai phép kiểm. Prospective ASSIGNED thêm đúng ứng viên đang xét vào tập assignment thật. Tập thật dùng chung biểu thức với `PR_SOURCE`, gồm assignee ở node các vòng cũ và `metadata.from.id` khi reassign. Nháp chưa tạo node nên không cấp quyền ASSIGNED. Picker tải scope theo lô và lọc trước khi đếm/phân trang. Role snapshot chọn trong các Role thật sự cấp action scope khớp, theo ID ổn định, độc lập nguồn membership của group.

| Actor | Quyền và điều kiện |
|---|---|
| Tạo PR | HĐ ACTIVE, HĐ.VIEW, trách nhiệm Sales hoặc PM trên nguồn và prospective PR.VIEW/CREATE. Hai Creator Route giữ nguyên. |
| Creator sửa/gửi/gửi lại | VIEW + CREATE scope, đúng creator, route đã lưu và trạng thái. D06 giữ quy tắc nguồn và quyền OA3; membership nhóm phụ trách HĐ không tham gia phép kiểm. Purchasing giữ grant mặc định hiện có. |
| Approve/reject/receive | VIEW + action scope thực, đúng node hiện tại và version/vòng/bước, live group eligibility. |
| Reassign | VIEW và một nhánh OA3 gồm creator + CREATE scope, quản lý + REASSIGN scope, hoặc receiver hiện tại + RECEIVE scope và live eligibility. Hai nhánh đầu có thể thay người đang mất eligibility. |
| Recall/cancel | VIEW + CREATE scope, creator và các điều kiện hiện hành về trạng thái, lý do và PO phụ thuộc. |

## Chuyển trạng thái và xử lý mất eligibility

| Trạng thái/thao tác | Kết quả |
|---|---|
| DRAFT/REJECTED, lưu nháp | Lựa chọn tùy chọn. Bỏ trường giữ nguyên, gửi null xóa. Chỉ đánh giá lựa chọn thêm/đổi. Web giữ lựa chọn cũ qua refetch và cảnh báo khi hết eligibility. |
| Submit/resubmit | Kiểm cả hai slot rồi tạo vòng mới WAITING_FOR_APPROVE, snapshot node và task duyệt. Save-and-submit dùng hai slot đã lưu trong transaction. |
| Approve | WAITING_FOR_RECEIPT. Receiver mất eligibility vẫn nhận assignment/task từ snapshot. |
| Receive | DONE nếu receiver hiện tại còn eligibility. Khi mất eligibility, có thể phục hồi qua khôi phục eligibility, reassign hoặc recall theo quy tắc hiện hành. |
| Reject | REJECTED từ bước hiện tại, bắt buộc lý do, giữ kết quả và lịch sử vòng. |
| Recall | Từ hai bước chờ về DRAFT, invalidates node vòng hiện tại, đóng task. Gửi lại mở vòng mới. |
| Reassign | Cùng trạng thái và vòng, đổi đúng node hiện tại, lưu người trước/sau, kết thúc task cũ và tạo task mới. |
| Cancel | Giữ điều kiện hủy của DRAFT/REJECTED/DONE và ràng buộc PO. |

Cấu hình group/grant không tự đổi PR, assignee hay task. Badge, notification và quyền đọc theo VIEW giữ semantics OA3. PO/GIR/GR, masking nguồn và provenance tiếp tục dùng đường hiện hành.

## Locking, audit và idempotency

Preview dùng REPEATABLE READ. Mutation lấy grants shared trước khóa dòng, HĐ nguồn FOR SHARE trước PR FOR UPDATE; nếu sửa dòng nguồn thì giữ thứ tự khóa dòng HĐ hiện hành. Kiểm quyền actor và ứng viên trên cùng manager. Writer nhóm, Role, grant, account, membership và org tree giữ grants exclusive. Snapshot role, node, version, history, task và notification ghi atomic. Reassign giữ `metadata.from.id` và không sửa node vòng cũ.

Save-new giữ UUID chuẩn hóa, advisory theo actor/key và fingerprint. Replay cùng payload chỉ trả bản đã lưu nếu còn quyền; payload khác trả 409. Save-and-submit giữ cập nhật dòng, dữ liệu hồ sơ và workflow trong cùng transaction. Test fault injection dùng PostgreSQL để xác minh rollback sau lỗi ghi dữ liệu.

## Consumer đã chuyển và carryover

- Consumer runtime đã chuyển gồm preview tạo/sửa/submit, kiểm lựa chọn nháp, submit/resubmit, approve/reject/receive, reassign và capability Detail. Fixture regression dùng Candidate Group và demo dùng picker document mới. Web truyền owner/version/vòng/bước, dùng server capability và giữ lựa chọn cũ qua refetch.
- Schema pool và API quản trị legacy phục vụ phạm vi tạm thời đến OA4.5. Chúng độc lập với Candidate Group; runtime chỉ đọc Candidate Group. OA4.4 chuyển creator-candidates về namespace `purchase-requisitions`, dùng Common User Picker phân trang server với tìm kiếm độc lập từng slot, bỏ chế độ trả toàn bộ ứng viên và phân biệt người không có quyền xử lý với current assignee đã mất eligibility. Browser evidence thuộc OA4.4. OA4.5 loại bỏ hoàn toàn pool legacy, gồm schema, API, helper và tài liệu thao tác.

## Kiểm thử PostgreSQL và hồi quy

Đích xác minh là PostgreSQL 16.16 trong container biệt lập `mini-erp-oa43-test`, loopback `5542`, database `mini_erp_test`, owner `oa43_test`, tmpfs riêng và không dùng volume dự án. Regression dùng bootstrap fixture trên instance này.

| Kiểm tra | Kết quả |
|---|---|
| PR scope và workflow | Đạt. 10 ca mới trong `pr-scope.int.spec.ts` gồm D04/D07, dual route và cross-role snapshot, sáu ca đổi PM và hai ca writer nhóm/tài khoản chạy hai chiều. Hồi quy đã cập nhật các fixture OA3 từng cho phép lưu phân công ngoài action/read scope. |
| Concurrency | Đạt. Kiểm backend PID, blocker PID, advisory key/mode và transaction/relation lock bằng helper OA3.5. Các ca đổi PM kiểm cả hai thứ tự với PR create, submit và reassign theo RESPONSIBLE. |
| Full API | 340/340 test, 24 suite đạt. Lượt cuối chạy `--testTimeout=30000`; giữ carryover bootstrap timeout tại OA7. |
| Full Web | 164/164 test, 21 file đạt. Fixture Web chuyển sang `canDecide` và mã nhân sự trong picker. |
| Build và diff | API/Web build và `git diff --check` đạt. Vite vẫn báo kích thước chunk trên 500 kB. |

Ca writer-first xác định request PR xếp hàng sau đúng backend giữ hoặc chờ grants exclusive. Ca workflow-first giữ dòng PR để xác định backend action đang giữ grants shared trước khi cho writer chạy. Với đổi PM, test giữ audit của HĐ hoặc dòng nguồn/PR để xác minh request còn lại chờ đúng khóa HĐ nguồn, rồi đối chiếu trạng thái sau commit. Các ca double decision, recall/approve, reassign/decision và replay tiếp tục chạy trong regression Procurement. [PR scope](../../apps/api/src/pr-scope.int.spec.ts) · [Procurement regression](../../apps/api/src/procurement.int.spec.ts) · [Helper OA3.5](../../apps/api/src/oa3-test-locks.ts)

Không có blocker. Không phát sinh migration hoặc Clean Reset. Dev DB giữ nguyên. Browser evidence thuộc OA4.4. BA đã nghiệm thu OA4.3 và đóng carryover concurrency từ OA4.2 sau sáu ca hai chiều giữa đổi PM và tạo PR, submit hoặc reassign dùng RESPONSIBLE scope.
