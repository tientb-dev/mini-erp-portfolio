# OA7.0 – Technical Debt Review & Scope

**Trạng thái:** BA ACCEPTED tại `1027d61`. Scope chốt ở §6.
**Baseline:** `main` = `c69d90d` (PR #24, OA6 CLOSED). Branch `feat/technical-debt-hardening`. API 357/357, Web 214/214, 39 migration.
**Nguồn:** [ORGANIZATION-AUTHORIZATION §11](../architecture/ORGANIZATION-AUTHORIZATION.md), [OPEN-QUESTIONS](../architecture/OPEN-QUESTIONS.md), [OA4.2](oa4.2-ba-review.md), [OA4.5](oa4.5-cutover.md), [OA5.0](oa5.0-current-state-review.md), [OA5.5](oa5.5-final-uat.md), [OA6.5b](oa6.5b-sales-contract-ui.md), [OA6.6 §6](oa6.6-regression-uat-closure.md#6-technical-debt-cho-oa7). Chỉ đọc source để xác minh từng mục; chưa chạy test.

## 1. Inventory

Độ phức tạp: S (< ½ ngày), M (1–2 ngày), L (> 2 ngày).

### Nhóm A – Backend & kiến trúc

| ID | Hiện trạng / vị trí | Nguyên nhân | Ảnh hưởng thực tế | Phương án | Phạm vi · ĐPT | Ưu tiên |
|---|---|---|---|---|---|---|
| TD-A1 | Bootstrap test: `bootTestApp` ([test-utils.ts:20-37](../../apps/api/src/test-utils.ts)) `DROP SCHEMA` → chạy toàn bộ 39 migration → seed → fixture cho **mỗi suite** (27 suite, `jest --runInBand`). Full run cần `--testTimeout=30000` (OA4.5). Carryover từ OA4.2. | Chi phí dựng schema tăng tuyến tính theo số migration; mỗi suite lặp lại. | Full API chậm, hook `beforeAll` sát timeout mặc định, dễ flaky trên máy chậm/CI. Không ảnh hưởng runtime. | Đo thời gian từng bước trước. Hướng đề xuất: dựng schema + seed **một lần** ở Jest `globalSetup`, suite chỉ reset dữ liệu nghiệp vụ (TRUNCATE có kiểm soát); suite migration down/up vẫn tự dựng riêng. Đặt `testTimeout` trong cấu hình Jest thay vì cờ CLI. | Chỉ test infra · M | **P1** |
| TD-A2 | Cảnh báo pg driver "client đang chạy query" (OA4.5, OA4.4). Nghi vấn: `Promise.all` nhiều query trên **cùng một** `EntityManager`/client, ví dụ [role-admin.ts:85,99,124](../../apps/api/src/modules/identity/role-admin.ts#L85), [user-admin.ts:163](../../apps/api/src/modules/identity/user-admin.ts#L163), [job-title-admin.ts:59](../../apps/api/src/modules/organization/job-title-admin.ts#L59), [procurement.service.ts:716,877](../../apps/api/src/modules/procurement/procurement.service.ts#L716). | pg 8.x deprecate query song song trên một client; pg 9 sẽ báo lỗi. | Hiện chỉ là warning, query vẫn tuần tự hóa → không sai dữ liệu. Rủi ro khi nâng pg. | Xác định đúng nơi phát sinh (bật trace warning trong test), đổi thành `await` tuần tự **chỉ** ở các điểm dùng chung client/transaction. Không đổi SQL. | 3–5 file service · S | **P1** |
| TD-A3 | Truy cập bảng xuyên module (`shortcut:`): Hủy HĐ đọc bảng Procurement/Outbound ([sales-contracts.service.ts:665](../../apps/api/src/modules/sales-contracts/sales-contracts.service.ts#L665)); Inbound đọc bảng GIR/GI của Outbound ([inbound.service.ts:365](../../apps/api/src/modules/inbound/inbound.service.ts#L365)). | Thêm facade theo chiều ngược graph module sẽ tạo phụ thuộc vòng. | Không sai nghiệp vụ; vi phạm ranh giới module (ARCHITECTURE), đổi schema Procurement/Outbound dễ quên chỗ đọc này. | Sales Contract: thêm `usageCount(contractId)` vào facade Procurement/Outbound (cùng transaction, cùng lock hiện tại). Inbound↔Outbound: giữ nguyên, ghi lý do vào ARCHITECTURE (đảo chiều phụ thuộc là refactor lớn). | 2 module + test Hủy HĐ · S–M | **P2** |
| TD-A4 | "Hardcode cấu hình workflow": đã xác minh **không còn** hardcode route/người duyệt. Nhóm ứng viên là registry seed trong migration `1734134400000-WorkflowCandidateGroups` (thiết kế OA4.1, `PUT /pr-workflow/routes` đã gỡ ở OA4.5). Phần còn lại là UI: xem TD-C1. | — | — | Đóng mục backend. | — | Đóng |
| TD-A5 | Seed/fixture: Test cần SQL fixture tắt `must_change_password` và cấu hình nhóm ứng viên thủ công qua API sau reset (OA6.6 §7 bước 5). `seed-demo` sinh số HĐ ngẫu nhiên. | BA-N-15 không cho ngoại lệ runtime; seed chỉ tạo dữ liệu tối thiểu. | Mỗi lần reset Test mất thao tác tay, dễ sai thứ tự. | Gộp bước cấu hình nhóm ứng viên vào `seed --fixture-users` (chỉ Test). Không đụng seed Dev. | seed Test · S | **P2** |
| TD-A6 | `AttemptLimiter` lưu bộ nhớ tiến trình ([attempt-limiter.ts:6](../../apps/api/src/modules/identity/attempt-limiter.ts#L6)). | Shortcut có chủ đích. | Chỉ đúng khi chạy 1 instance; khóa tài khoản 5 lần đã lưu DB (OA1.2) nên rủi ro thấp. | Giữ đến khi triển khai nhiều instance. | · M | P3 |
| TD-A7 | Web API client viết tay ([api-client.ts:1](../../apps/web/src/services/api-client.ts#L1)) thay vì Orval (ADR-0001). | Shortcut từ slice đầu. | Không có kiểm type contract API↔Web tự động. | Backlog; refactor diện rộng, lợi ích chưa rõ trong phạm vi portfolio. | toàn Web · L | P3 |

### Nhóm B – Testing

| ID | Hiện trạng / vị trí | Nguyên nhân | Ảnh hưởng thực tế | Phương án | Phạm vi · ĐPT | Ưu tiên |
|---|---|---|---|---|---|---|
| TD-B1 | Ba spec down/up liệt kê migration thủ công bằng chuỗi `undoLastMigration()` + comment ([authorization.int.spec.ts:369-380](../../apps/api/src/authorization.int.spec.ts#L369), `data-scope`, `workflow-candidate-groups`). OA6.6 đã sót `SalesContractDocument`. | Spec viết khi ít migration. | Mỗi migration mới phải sửa 3 spec; sót thì test kiểm sai phạm vi hoặc fail khó hiểu. | Helper `revertTo(ds, 'MigrationName')`: undo tới khi migration chỉ định là bản cuối. Spec chỉ khai báo mốc. | 3 spec + 1 helper · S | **P1** |
| TD-B2 | Bootstrap timeout & độ ổn định integration test | = TD-A1 | | Xử lý chung trong TD-A1 | | **P1** |
| TD-B3 | Dirty Guard khi đổi tab không có unit test: tab ghi URL bằng `history.replaceState` ngoài router (OA6.5b §2); test dùng `MemoryRouter`, không phải data router nên `useBlocker` không chạy. | Hạn chế môi trường test. | Đã kiểm trên trình duyệt (OA6.5b, OA6.6). Hồi quy chỉ phát hiện bằng UAT. | Thêm 1–2 test dùng `createMemoryRouter` + `RouterProvider` cho ScEditor (rời trang khi dirty bị chặn; đổi tab không bị chặn). Không đổi code sản phẩm. | 1 file test · S | **P2** |

### Nhóm C – Frontend

| ID | Hiện trạng / vị trí | Nguyên nhân | Ảnh hưởng thực tế | Phương án | Phạm vi · ĐPT | Ưu tiên |
|---|---|---|---|---|---|---|
| TD-C1 | Text hardcode tiếng Việt ngoài `i18n.ts`: [WorkflowConfigurationPage.tsx](../../apps/web/src/features/workflow/WorkflowConfigurationPage.tsx) ~33 chuỗi (carryover OA5.0 F25); rải rác 1–5 chuỗi ở 16 file khác (`PeoplePicker`, `OrgUnitsPage`, `ScEditor`, `PrPageEditor`…). | OA4.4 làm nhanh; các patch UI sau thêm chuỗi trực tiếp. | UI chỉ có tiếng Việt nên người dùng không thấy khác. Vi phạm quy ước FRONTEND, khó rà văn bản. | Chuyển chuỗi vào `i18n.ts` giữ **nguyên văn** (không sửa câu chữ đã nghiệm thu). Ưu tiên WorkflowConfigurationPage; các file khác làm cùng đợt. | ~17 file Web · M | **P1** (WorkflowConfig) / P2 (còn lại) |
| TD-C2 | Giá trị trống chưa thống nhất: `ReadOnlyField` chỉ muted khi truyền `muted`; HĐ/PR dùng "—" muted, nơi khác để trống hoặc chuỗi riêng. | Polish theo từng màn. | Thẩm mỹ, không sai dữ liệu. | Chỉ chuẩn hóa ở component Common (`ReadOnlyField` tự hiện "—" muted khi giá trị rỗng) nếu BA chấp nhận thay đổi hiển thị trên màn đã nghiệm thu; không rà từng màn. | Common · S | P2 |
| TD-C3 | Vite cảnh báo chunk > 500 kB; Emotion cảnh báo `:nth-child` ([GridText.tsx](../../apps/web/src/shared/components/GridText.tsx)). | Một bundle chính, chưa `manualChunks`/lazy route; selector `:nth-child` không an toàn SSR. | Chỉ cảnh báo build/console. App nội bộ, tải 1 lần. | Emotion: đổi selector sang `:nth-of-type` (S, xóa nhiễu console). Chunk: `React.lazy` theo route lớn **nếu** BA muốn; không bắt buộc. | S / M | Emotion **P2**, chunk P3 |
| TD-C4 | Mã HĐ không cố định trái: MUI X DataGrid community không hỗ trợ pin cột trái. | Giới hạn bản community. | Danh sách cuộn ngang ở 1366 mất cột Mã HĐ. Đã nghiệm thu như deviation. | Không đổi thư viện/không mua Pro (nguyên tắc OA7). Giữ nguyên. | — | P3 |
| TD-C5 | Không tải lại được file staging của HĐ (file chưa lưu chỉ tải từ bản cục bộ trên trình duyệt). | OA6.5a chỉ có API tải file đã chốt. | Người khác/phiên khác không mở được file staging; người tạo vẫn xem được bản cục bộ. | Cần API mới + quyền đọc staging → là thay đổi nghiệp vụ/API. Chưa có nhu cầu thực tế. | API + Web · M | P3 |
| TD-C6 | F16: lưới Người dùng 1.440px trong vùng 1.077px (OA5.0, BA chưa duyệt). | — | Cuộn ngang. | Giữ backlog; là thay đổi UI. | · S | P3 |

### Nhóm D – Tồn đọng khác (OA0–OA6)

| ID | Mục | Kết luận |
|---|---|---|
| TD-D1 | P2 OA (§11): rate-limit theo IP, báo cáo "ai có quyền X", sửa H-11 | Tính năng/backlog, không phải debt kỹ thuật OA7 → **P3** |
| TD-D2 | Scope/đơn vị và Reassign cho PO, kho; bỏ đọc ngầm kho | Thuộc phase nghiệp vụ, ngoài OA7 → **loại khỏi OA7** |
| TD-D3 | Lịch sử cấu hình hồ sơ (cần API, OA5.5) | Tính năng → **P3** |
| TD-D4 | Thu hồi GR Đã duyệt chỉ kiểm ở mức facade (OPEN-QUESTIONS IM25) | Thêm 1 integration test end-to-end nếu rẻ → **P2**, gộp CP1 |
| TD-D5 | `scrypt` thay argon2 (ADR-0001) | Đúng ADR, không có yêu cầu chính sách → **P3** |
| TD-D6 | Security review + Clean Reset + UAT trình duyệt (roadmap OA7 gốc §11) | Giữ làm checkpoint đóng OA7 |
| Đã đóng/không còn phù hợp | D09 tên quyền legacy (OA6.3a gỡ), `PUT /pr-workflow/routes` (OA4.5), N+1 picker (OA4.2), concurrency đổi PM (OA4.3), pool legacy (OA4.5), F12 empty state HĐ (OA6.5), CT4 lô theo GR (OA6.3c) | Loại khỏi inventory |

## 2. Tổng hợp ưu tiên

- **P1:** TD-A1/B2 bootstrap test, TD-A2 cảnh báo pg, TD-B1 helper down/up, TD-C1 i18n WorkflowConfigurationPage, TD-D6 security review + đóng.
- **P2:** TD-A3 facade Hủy HĐ, TD-A5 fixture Test, TD-B3 test Dirty Guard, TD-C1 chuỗi rải rác, TD-C2 giá trị trống, TD-C3 Emotion, TD-D4 test thu hồi GR.
- **P3 (backlog):** TD-A6, TD-A7, TD-C3 chunk, TD-C4, TD-C5, TD-C6, TD-D1, TD-D3, TD-D5.

## 3. Đề xuất phạm vi và checkpoint

| CP | Nội dung | Phụ thuộc | Kiểm chứng |
|---|---|---|---|
| **OA7.1 Backend & Test Hardening** | TD-A1, TD-B1, TD-A2, TD-A5 (+ TD-A3, TD-D4 nếu duyệt P2). Làm TD-A1/B1 trước vì mọi thay đổi sau dựa vào test infra. | — | Full API pass **không** cần `--testTimeout` CLI; đo thời gian trước/sau; không còn cảnh báo pg trong log test; down/up 3 spec dùng helper; schema/API/nghiệp vụ không đổi |
| **OA7.2 Frontend Hygiene** | TD-C1 (+ TD-B3, TD-C2, TD-C3 Emotion nếu duyệt) | Độc lập OA7.1 | Không còn chuỗi tiếng Việt trong file đã xử lý ngoài `i18n.ts`; văn bản hiển thị giống hệt (so screenshot màn Cấu hình quy trình); Web test + build pass |
| **OA7.3 Security Review, Regression & Closure** | TD-D6: security review, full regression API/Web, Clean Reset Dev/Test **khi BA duyệt**, UAT trình duyệt, cập nhật tài liệu | OA7.1, OA7.2 | Biên bản như OA6.6 |

## 4. Quyết định cần BA xác nhận

1. **Phạm vi P2:** nhận những mục P2 nào vào OA7 (đề xuất nhận TD-A3 phần HĐ, TD-A5, TD-B3, TD-C3 Emotion; để TD-C2 và TD-D4 tùy chi phí).
2. **TD-A1:** chấp nhận đổi chiến lược bootstrap sang dựng schema một lần (`globalSetup`) + reset dữ liệu mỗi suite? Đây là thay đổi lớn nhất của OA7.
3. **TD-C2:** cho phép `ReadOnlyField` mặc định hiện "—" muted khi trống — thay đổi hiển thị nhỏ trên màn đã nghiệm thu.
4. **TD-C1:** i18n chuỗi rải rác làm cùng OA7.2 hay chỉ WorkflowConfigurationPage.
5. **TD-A3:** chấp nhận giữ Inbound→Outbound đọc trực tiếp (ghi ADR/ARCHITECTURE), chỉ sửa phía HĐ.
6. **OA7.3:** có thực hiện Clean Reset Dev/Test ở cuối OA7 không (OA7 không đổi schema nên có thể bỏ).
7. Xác nhận đưa TD-C4, TD-C5, TD-C6, chunk Vite vào backlog.

## 5. Tiêu chí nghiệm thu OA7

- Không thay đổi nghiệp vụ, permission, API contract hay schema đã nghiệm thu OA0–OA6 (trừ mục BA duyệt riêng). Không thêm migration.
- Full API và Web pass, số test ≥ baseline (357 / 214); API chạy bằng `pnpm test` không cần cờ timeout.
- Không còn cảnh báo pg concurrent query trong log test; Emotion warning (nếu nhận) biến mất khỏi console.
- Thêm migration mới chỉ cần cập nhật mốc trong helper, không sửa chuỗi undo.
- Văn bản UI không đổi so với trước khi chuyển i18n.
- Security review có biên bản; mục P3 ghi rõ vào backlog (OPEN-QUESTIONS hoặc §11).

## 6. Quyết định BA (chốt scope)

- Roadmap: OA7.1 Backend & Test Hardening → OA7.2 Frontend Hygiene → OA7.3 Security Review & Closure. Dừng chờ BA review sau mỗi checkpoint.
- Nhận **toàn bộ P1 và P2**, mọi P3 chuyển backlog. **Không** Clean Reset ở cuối OA7.
- TD-A1/B2: dựng schema một lần, reset dữ liệu giữa các suite (`globalSetup` hoặc cách đơn giản hơn); suite độc lập, không rò dữ liệu; cô lập test migration down/up; timeout trong cấu hình Jest; đo trước/sau. Thao tác reset chỉ trên Test.
- TD-B1: helper `revertTo` theo tên migration đích, giữ nguyên assertion.
- TD-A2: trace để tìm đúng nguồn, chỉ sửa query đồng thời trên cùng client/transaction gây cảnh báo; không thay hàng loạt `Promise.all`; giữ SQL/transaction/lock.
- TD-A5: tự động hóa fixture Test (5 nhóm ứng viên, trạng thái mật khẩu), có guard; giữ seed Dev và BA-N-15.
- TD-A3: bỏ đọc bảng trực tiếp khi Hủy HĐ nếu có giải pháp kiến trúc phù hợp, không tạo vòng phụ thuộc/`forwardRef`; nếu cần refactor lớn thì giữ shortcut và ghi lý do. Inbound đọc Outbound: giữ, ghi ngoại lệ vào ARCHITECTURE.
- TD-D4: một integration test end-to-end cho thu hồi GR Đã duyệt nếu còn thiếu coverage.
- TD-C1: i18n cả WorkflowConfigurationPage và chuỗi rải rác (OA7.2). TD-C2: cho phép `ReadOnlyField` mặc định hiện "—" muted (OA7.2).
