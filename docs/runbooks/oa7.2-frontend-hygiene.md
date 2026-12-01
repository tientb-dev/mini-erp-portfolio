# OA7.2 – Frontend Hygiene

**Trạng thái:** Chờ BA review. Branch `feat/technical-debt-hardening`, baseline `04b5b73` (OA7.1 BA ACCEPTED).
**Phạm vi:** TD-C1, TD-C2, TD-B3, TD-C3 (Emotion) theo [OA7.0 §6](oa7.0-technical-debt-review.md#6-quyết-định-ba-chốt-scope). Chỉ đổi Web. Không đổi nghiệp vụ, permission, API hay thiết kế UI.

## 1. Kết quả theo TD

| TD | Kết quả | Vị trí |
|---|---|---|
| C1 i18n | `WorkflowConfigurationPage`: mọi chuỗi chuyển sang namespace `workflowConfig` (tên/mô tả 7 loại chứng từ, tên quyền, lý do chưa đủ điều kiện, nhãn, thông báo, hộp thoại, lịch sử), giữ **nguyên văn**. Dùng lại key có sẵn: `nav.workflowConfiguration`, `common.status/actions/all/close`, `assignmentUi.enabled/disabled`. Chuỗi rải rác: `DocDetailView` (3 cảnh báo bước PR), `DocActionDialog` (2 thông báo), `PeoplePicker` (nút, tìm kiếm, empty hint, tiêu đề cột), `ScEditor` (bỏ `defaultValue` tiếng Việt). Key dùng chung mới: `common.confirm/invalidDate/selectedCount/searchCodeOrName/noResults/noOptions`, `assignmentUi.employeeCode/fullName`, `doc.assigneeIneligible/orReassign/orRecall/receiverIneligible/noStepPermission/stepChanged/reloaded`. Mã quyền tra theo `PR_CREATE` (thay `.` bằng `_`, vì `.` là dấu phân cấp key của i18next). Rà lại: không còn chuỗi tiếng Việt hiển thị ngoài `i18n.ts`, trừ nhãn phân trang có nhánh vi/en trong `theme.ts`. | [i18n.ts](../../apps/web/src/config/i18n.ts), [WorkflowConfigurationPage.tsx](../../apps/web/src/features/workflow/WorkflowConfigurationPage.tsx) |
| C2 ReadOnlyField | `value` nhận `string \| null \| undefined`. `null`/`undefined`/`''` → "—" muted. Giá trị khác (kể cả `'0'`) hiển thị nguyên. `muted` của caller vẫn ghi đè (placeholder riêng như "Chưa có đơn vị"). Không sửa từng màn. | [ReadOnlyField.tsx](../../apps/web/src/shared/components/ReadOnlyField.tsx) |
| B3 Dirty Guard | Hai test dùng `createMemoryRouter` + `RouterProvider` (data router, `useBlocker` chạy thật): (1) đã sửa → đổi tab không hỏi, dữ liệu giữ; rời trang → hỏi "Bỏ thay đổi chưa lưu?", URL giữ nguyên, "Tiếp tục sửa" giữ dữ liệu; (2) chưa sửa → rời trang không hỏi. Không đổi production code. | [sales-contracts.test.tsx](../../apps/web/src/features/sales-contracts/sales-contracts.test.tsx) |
| C3 Emotion | `'& > :nth-child(2)'` → `'& > * + *'` (anh em sau phần tử đầu). Với hai con (nội dung + `trailing`), selector chọn đúng phần tử như trước. Selector không phụ thuộc loại thẻ như `:nth-of-type`, và Emotion không cảnh báo selector này. | [GridText.tsx](../../apps/web/src/shared/components/GridText.tsx) |

## 2. Kiểm chứng

- Targeted: `workflow`/`procurement`/`sales-contracts`/`shared` 77/77; `sales-contracts` 16/16 (gồm 2 test mới).
- Full Web: 27 file, **216/216** (214 + 2). Không có cảnh báo `:nth-child` trong log test.
- Web build (`tsc --noEmit && vite build`) đạt; chỉ còn cảnh báo chunk > 500 kB (P3, backlog). `git diff --check` đạt.
- API không đổi nên không chạy regression API.

## 3. Deviation

1. Locale `en` được bổ sung bản dịch cho key mới vì kiểu `en: typeof vi` bắt buộc khi typecheck. Không mở rộng phạm vi đa ngôn ngữ.
2. Ký tự "—" và dấu phân cách " · " trong code không chuyển sang i18n (ký hiệu, không phải văn bản).
3. Chưa kiểm trên trình duyệt; gom vào UAT của OA7.3.
