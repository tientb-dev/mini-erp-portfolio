# OA6.4 – Chuẩn hóa nhãn workflow PR

**Trạng thái:** BA ACCEPTED OA6.4 (2026-11-30). Thiết kế: [OA6.0 §4](oa6.0-current-state-review.md) (D04, D10-N). Branch `feat/document-business-refinement`.

## Thay đổi

| Lớp | Nội dung |
|---|---|
| Schema | Migration `1734652800000-PrWorkflowAssigneeRoleLabel`: `pr_workflow_nodes.department` → `assignee_role_label` (đổi tên cột, giữ dữ liệu; `down()` đổi ngược). |
| Backend | `pr-workflow.ts` ghi snapshot vào `assignee_role_label` khi Gửi duyệt (`approver.role`, `receiver.role`) và khi Phân công lại (`next.role`) — cùng nguồn `eligibleRole` như trước. Detail PR trả `nodes[].assigneeRoleLabel` thay `department`. |
| Web | Type `assigneeRoleLabel`; thẻ workflow hiển thị dưới nhãn "Vai trò" (`pr.workflowRole`, đã có). Xóa key i18n `pr.department` ("Bộ phận"/"Department") không còn dùng. |
| Không đổi | Cơ chế snapshot, workflow, eligibility, quyền, Data Scope, phân công. Dòng "Người tạo" vẫn hiển thị Role hiện tại qua `grantRole` (D10-N). |

## Kiểm thử

| Nhóm | Kết quả |
|---|---|
| `pr-scope`: snapshot khi Gửi duyệt (`assignee_role_label` = tên Role cấp quyền); test mới — Phân công lại ghi Role của người mới, đổi tên Role sau đó không đổi snapshot, API không còn `department` | Pass |
| Migration down/up: `workflow-candidate-groups` (cột về `department` rồi lại `assignee_role_label`), `data-scope`, `authorization` | Pass |
| API targeted (pr-scope, procurement, data-scope, workflow-candidate-groups, authorization) | 95/95 |
| Web toàn bộ (+1: thẻ workflow hiển thị snapshot vai trò từng bước, không còn "Bộ phận") | 222/222 |
| API build, Web build, `git diff --check` | Pass |

## Deviation

Không có. Nhãn UI đã là "Vai trò" từ trước; checkpoint này chỉ đổi tên trường và dọn key i18n cũ. Tài liệu: ADR-0015 (ghi chú OA6.4).
