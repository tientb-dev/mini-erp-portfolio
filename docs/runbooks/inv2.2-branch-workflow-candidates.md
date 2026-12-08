# INV2.2 — Ứng viên workflow theo Chi nhánh

**Trạng thái.** **BA Acceptance: PASS** (08/12/2026) — nghiệp vụ, Workflow Visualization và UI Polish. D1–D14 đã duyệt. M2d vẫn chưa đăng ký. Tiếp theo: INV2.3 (roadmap [INV1 §10](inv1-inventory-specification.md)). Baseline `main` `18f74e3`. Branch `feat/inv2.2-branch-workflow-candidates`. Nghiệp vụ canonical: [ADR-0019 §4](../architecture/decisions/ADR-0019-inventory-inbound-common.md#4-ứng-viên-workflow-theo-chi-nhánh-đx), [ORGANIZATION-AUTHORIZATION §4.5](../architecture/ORGANIZATION-AUTHORIZATION.md#45-nhóm-ứng-viên), 03 BRANCH-001, GRR-WF-02, GR-WF-02/03, 04 §Quyền ĐNNK và PNK, 05 I-CD-*, I-BR-03, [INV1 §7 M3, §8 B06](inv1-inventory-specification.md). Không thay đổi nghiệp vụ canonical.

## 1. Phạm vi

| Có | Không (milestone) |
|---|---|
| Nhóm `GRR_APPROVE`, `GR_REVIEW`, `GR_APPROVE` theo Chi nhánh; cấu hình, xem trước, ứng viên nhóm, lịch sử theo Chi nhánh | Picker ứng viên trên ĐNNK/PNK, Gửi/Duyệt, `WORKFLOW_NO_ELIGIBLE_CANDIDATE` (INV2.6/2.7) |
| Helper eligibility nhận Chi nhánh cho module sở hữu chứng từ (`loadCandidateAccess`, `eligibleGroupOptions`) | Scope `GRR.*`/`GR.*`, bộ quyền mặc định role, bỏ `user_warehouses` (INV2.5) |
| Catalog `GR.REVIEW`, `GRR.CONFIGURE`, `GR.CONFIGURE` (khóa nhóm tham chiếu) | Quyền hồ sơ mặc định (INV2.3), số lượng (INV2.4), M2d |
| UI Cấu hình quy trình: bộ chọn Chi nhánh, điều kiện ứng viên (B06) | Workflow engine/UI framework mới |

Nhóm toàn cục (`SC_*`, `PR_*`, `PO_APPROVE`) giữ nguyên API, dữ liệu và hành vi.

## 2. Quyết định triển khai

| # | Quyết định | Lý do |
|---|---|---|
| D1 | `workflow_candidate_groups.branch_scoped` cố định theo mã nhóm trong CHECK mapping; `workflow_candidate_members.branch_id` FK `branches` `ON DELETE RESTRICT` | ADR-0019 §4 |
| D2 | `branch_scoped ⇔ branch_id NOT NULL` kiểm bằng trigger `guard_workflow_candidate_member_branch` | DB tự bảo vệ, không phụ thuộc service |
| D3 | Unique `(group_id, branch_id, role_id|user_id) NULLS NOT DISTINCT` (PostgreSQL 16) | Một User/Role ở nhiều Chi nhánh; nhóm toàn cục vẫn unique như cũ |
| D4 | API giữ entry point `/admin/workflow-groups`. Nhóm theo Chi nhánh bắt buộc `branchId` (query cho GET, body cho PUT/preview); nhóm toàn cục từ chối `branchId` | Một API, không hai phiên bản |
| D5 | `version` ở cấp nhóm: lưu Chi nhánh A làm version cũ của Chi nhánh B → 409, Admin tải lại | Đơn giản, an toàn; I-CD-08 |
| D6 | Chi nhánh Inactive: xem và gỡ thành viên được, thêm mới → `BRANCH_INACTIVE`. Bộ chọn chỉ còn hiện Chi nhánh Inactive khi còn thành viên trong nhóm Admin cấu hình được | BRANCH-001, I-BR-03 |
| D7 | Helper eligibility nhận `branchId`; nhóm theo Chi nhánh với `branchId` null (kho chưa gán) không khớp thành viên nào → không có ứng viên | Không fallback toàn cục (GRR-WF-02) |
| D8 | `GR.REVIEW` thêm vào catalog `INBOUND` không scope, chỉ ADMIN (trigger cấp quyền mới cho role hệ thống). `*.CONFIGURE` admin-only | Nhóm phải tham chiếu permission tồn tại; scope và role mặc định là INV2.5 |
| D10 | (BA Final Verification 1) Chi nhánh Inactive giữ cấu hình nhưng **không** cung cấp ứng viên hợp lệ: lý do loại `BRANCH_INACTIVE`, áp cho màn cấu hình, preview và helper `loadCandidateAccess`/`eligibleGroupOptions` của chứng từ | BRANCH-001; INV2.1 đã chặn kho Active thuộc Chi nhánh Inactive, đây là lớp bảo vệ thứ hai |
| D11 | (BA Final Verification 2) Hộp "Điều kiện ứng viên" (B06) hiển thị cho mọi loại chứng từ: nhóm Global dùng văn bản không nhắc Chi nhánh; thay ghi chú cũ của PR/HĐ | B06 cho cả Global và Branch |
| D12 | Bảng Các bước xử lý: cột 185/flex≥170/165/210 px, hết cuộn ngang ở 1366 (lỗi có từ trước, cả PR/PO/HĐ: 890 > 762 px) | UI-EVIDENCE-001 |
| D13 | (BA Final Feedback) Sơ đồ quy trình cho HĐ, PR, PO, ĐNNK, PNK bằng một component `WorkflowDiagram` khai báo theo dữ liệu (`flows` trong `WorkflowConfigurationPage.tsx`); ĐNXK/PXK không có sơ đồ | Tái dùng PR, không tạo component riêng mỗi loại |
| D14 | Bộ chọn Chi nhánh dùng CSS grid; nhãn và ô chọn của `TextField` là grid item (`display: contents`), ghi chú cùng hàng ô chọn, `align-items: center` | Không margin/offset cố định |
| D9 | Lịch sử cấu hình theo nhóm, mỗi dòng ghi Chi nhánh (`metadata.branch` = id, mã, tên tại thời điểm lưu) | Common Activity; truy vết đủ |

Mã lỗi mới: `WORKFLOW_BRANCH_REQUIRED` (400), `WORKFLOW_BRANCH_NOT_APPLICABLE` (400), `UNKNOWN_BRANCH` (422), `BRANCH_INACTIVE` (422, dùng lại mã INV2.1).

API mới: `GET /admin/workflow-groups/branches` — `id, code, name, active` của Chi nhánh Active và Chi nhánh Inactive còn thành viên; cần `*.CONFIGURE` của ít nhất một nhóm theo Chi nhánh (không cần `BRANCH.VIEW`).

## 3. Migration và tương thích

| Migration | Nội dung |
|---|---|
| `BranchWorkflowCandidates1735603200000` (M3) | Thêm permission `GR.REVIEW`, `GRR.CONFIGURE`, `GR.CONFIGURE`; `branch_scoped`, mapping CHECK mới, ba nhóm rỗng; `branch_id`, unique mới, index, trigger |

- Không backfill, không suy thành viên từ quyền/kho/role hiện có. Thành viên PR/PO giữ nguyên (`branch_id` NULL). Seed ghi `branch_scoped` từ registry, `ON CONFLICT DO NOTHING` không đổi dữ liệu đã cấu hình.
- Down: dừng khi đã có thành viên theo Chi nhánh hoặc lịch sử của nhóm theo Chi nhánh (append-only) → khi đó chỉ restore backup. Còn lại trả schema, xóa ba nhóm và ba permission.
- M2d (`WarehouseBranchRequired1735516800000`) **vẫn không đăng ký**. M3 không phụ thuộc M2d. TypeORM 1.x so pending theo tên nên đăng ký M2d sau M3 vẫn chạy.
- Triển khai: backup → migrate (M3) → Admin cấu hình ứng viên từng Chi nhánh. Chưa có người dùng nào bị ảnh hưởng vì ĐNNK/PNK chưa dùng nhóm này đến INV2.6/2.7.

## 4. Authorization và eligibility

- Cấu hình: `GRR.CONFIGURE` cho `GRR_APPROVE`, `GR.CONFIGURE` cho `GR_REVIEW`/`GR_APPROVE` (admin-only), kiểm từng nhóm như nhóm toàn cục; thiếu quyền → 403; danh sách nhóm lọc theo quyền.
- Ứng viên nhóm (mức 1) theo Chi nhánh: thành viên tại đúng Chi nhánh (trực tiếp hoặc qua Role Active), tài khoản và nhân sự Active, có process permission qua `v_user_grants`. Lý do loại giữ nguyên bộ mã hiện hành (`NOT_IN_GROUP`, `ROLE_INACTIVE`, `NO_ACCOUNT`, `EMPLOYMENT_INACTIVE`, `ACCOUNT_INACTIVE`, `MISSING_PERMISSION`).
- Ứng viên trên chứng từ (mức 2: scope process permission, `X.VIEW` + scope khớp chứng từ, khác người tạo) do module ĐNNK/PNK áp tại INV2.6/2.7, sau khi INV2.5 có scope `GRR.*`/`GR.*`. Gọi `loadCandidateAccess(m, code, userId, describe, warehouse.branch_id)` / `eligibleGroupOptions(m, code, q, candidateId, warehouse.branch_id)`.
- Đổi cấu hình không chạm assignment chứng từ (chưa có chứng từ dùng nhóm này; I-CD-06 kiểm ở INV2.6).

## 5. UI/UX

Hệ thống → Cấu hình quy trình, loại chứng từ Đề nghị nhập kho / Phiếu nhập kho:

- Bộ chọn **Chi nhánh** đầu nội dung (`?type=GR&branch=<id>` giữ khi tải lại; đổi loại chứng từ giữ Chi nhánh). Mặc định Chi nhánh Active đầu tiên. Chi nhánh Inactive hiển thị "(ngừng hoạt động)".
- Ghi chú phạm vi cạnh bộ chọn; hộp **Điều kiện ứng viên** dưới bảng bước (B06): điều kiện mức 1, điều kiện mức 2 trên chứng từ, cấu hình không cấp quyền hay phân công lại.
- Bảng bước, thành viên, số ứng viên, popup ứng viên, editor và lịch sử dùng lại component hiện có, tất cả theo Chi nhánh đang chọn. Editor hiển thị trường Chi nhánh; Chi nhánh Inactive khóa nút Thêm kèm giải thích. Xác nhận lưu, kết quả và popup ứng viên ghi tên Chi nhánh. Lịch sử có dòng "Chi nhánh".
- Empty state: chưa có Chi nhánh → cảnh báo hướng dẫn tạo ở Danh mục → Chi nhánh, không hiển thị bảng. Nhóm rỗng → "Chưa cấu hình thành viên"; 0 ứng viên → biểu tượng cảnh báo (như PR/PO).
- PR/PO/HĐ không đổi giao diện (không có bộ chọn Chi nhánh). Mô tả loại chứng từ GRR/GR cập nhật theo workflow INV1.

## 6. Test evidence

| Bộ | Kết quả |
|---|---|
| `branch-workflow-candidates.int.spec.ts` (mới, 6 case; I-BR-03 thêm `BRANCH_INACTIVE` trên API và helper chứng từ) | M3 (nhóm, permission, trigger DB), validation `branchId`/403, I-CD-01/02/07 (cô lập Chi nhánh, nhiều Chi nhánh, không fallback, helper), I-CD-09/11 (Role/User theo Chi nhánh, thiếu permission), preview, I-BR-03 (Inactive), I-CD-08 (409, audit kèm Chi nhánh, no-op) |
| `workflow-candidate-groups.int.spec.ts` | Regression OA4.1–4.5, rollback rehearsal chạy qua down/up M3 |
| `branches.int.spec.ts`, `authorization.int.spec.ts` | Cập nhật kỳ vọng thứ tự migration và catalog (thêm 3 khóa) |
| Toàn bộ (Final) | API Jest 429/429, Web Vitest 263/263, typecheck + build API/Web đạt, `git diff --check` sạch |
| Web `workflow.test.tsx` | Thêm: điều kiện ứng viên Global (PR); đọc theo Chi nhánh đã chọn, nhãn Inactive, điều kiện ứng viên; empty state không có Chi nhánh |

I-CD-03/05/06/10 là hành vi trên chứng từ: kiểm ở INV2.6/2.7.

## 5a. Sơ đồ quy trình (cách tái hiện)

- Khai báo: `flows[documentType] = { columns, assign? }`. Mỗi cột 1 hoặc 2 node song song. Phần tử là mã nhóm ứng viên (bước do nhóm xử lý, node xanh dương nhạt, icon nhóm, phụ đề = thành viên đã cấu hình, theo Chi nhánh đang chọn với nhóm theo Chi nhánh) hoặc `{ creator, subtitle, done? }` (bước người lập, node viền xám nền trắng). Cột cuối của luồng duyệt hiển thị là bước hoàn tất (xanh lá, icon check); bước hoàn tất do người lập (PO Xác nhận đặt hàng) giữ kiểu người lập, chỉ icon check xanh lá.
- Luồng: HĐ `Khởi tạo → (Sales phụ trách | PM phụ trách)` với `assign`: nét đứt, không có bước hoàn tất (phân công, không phải duyệt). PR `Khởi tạo → (Duyệt Sales | Duyệt PM) → Tiếp nhận`. PO `Khởi tạo → Duyệt đơn đặt hàng → Xác nhận đặt hàng (người lập)`. ĐNNK `Khởi tạo → Duyệt đề nghị nhập kho`. PNK `Khởi tạo → Xem xét → Duyệt`.
- `Connector`: 1→1 mũi tên, 1→2 tách, 2→1 gộp; vẽ trong viewBox 48 × (64 | 144) khớp node cao 64px cách 16px, hiển thị rộng 40px. Node `flex: 1 1 0`, tối thiểu 224px (vừa tên bước dài nhất "Xem xét phiếu nhập kho" không cắt), tối đa 260px. Ở 1366 ba node + hai connector = 752px vừa khung (764px). Màn hẹp: chỉ vùng sơ đồ cuộn ngang.
- Chú giải dưới sơ đồ: Bước người lập thực hiện / Bước do nhóm ứng viên xử lý (HĐ: Phân công phụ trách, không phải bước duyệt). Bảng Các bước xử lý theo thứ tự sơ đồ.
- Chỉ minh họa; không đổi runtime workflow.

## 6a. Browser verification (Final)

App chạy cục bộ trên `mini_erp_test` (xác nhận `current_database()` trước khi khởi động), API 3199, Web 5199, nạp env bằng loader có sẵn, không sửa `.env`, không chạm DEV/PROD. Dossier theo `TEST_DOSSIER_STORAGE_DIR` (DATABASE_URL = TEST_DATABASE_URL). Dữ liệu tạo qua API/UI trên Test: Chi nhánh HN, DN (tên dài). Ảnh: [docs/screenshots/inv2.2/](../screenshots/inv2.2/).

| Rủi ro | Viewport | Quan sát | Ảnh |
|---|---|---|---|
| Cấu hình ĐNNK theo Chi nhánh, thêm người đủ/thiếu quyền | 1366 | Lưu, kết quả ghi Chi nhánh; ứng viên: 1 đủ, 1 "Thiếu quyền nghiệp vụ" | 02–05 |
| Chuyển Chi nhánh, URL | 1366 | `branch` trên URL; HN rỗng "Chưa cấu hình thành viên", 0 người (không lấy HCM); đổi sang PNK giữ Chi nhánh | 08, 09 |
| Cùng ứng viên nhiều Chi nhánh, isolation | 1366 | Thêm rồi gỡ ở HN; HCM giữ nguyên 2 thành viên | 14 |
| PNK theo Chi nhánh (Role/User) | 1366 | Xem xét: Role, 0 người (cảnh báo; `GR.REVIEW` chưa cấp đến INV2.5); Duyệt: User, 1 người | 15 |
| Chi nhánh Inactive | 1366 | Nhãn "(ngừng hoạt động)"; ứng viên 0, lý do "Chi nhánh đã ngừng hoạt động"; editor khóa Thêm, gỡ được; gỡ hết → biến khỏi bộ chọn | 16–18 |
| Activity History | 1366 | Mỗi dòng: người, thời điểm, phiên bản, Chi nhánh, thêm/gỡ | 19 |
| Regression PR/PO/HĐ | 1366 | Không bộ chọn Chi nhánh, dữ liệu như cũ, có hộp điều kiện Global; bảng hết cuộn ngang (trước: 10, sau: 11–13) | 10–13 |
| Responsive | 2560, 768, 390 | Bộ chọn và ghi chú xếp dọc khi hẹp; bảng cuộn ngang trong khung, cột thao tác ghim (pattern DataGrid sẵn có) | thay bằng 6b (35–40) |

Còn lại (không chặn): trường Chi nhánh chỉ đọc trong editor cắt chữ "(ngừng hoạt động)" khi tên dài, nhưng hộp thông báo ngay dưới nêu rõ trạng thái; sơ đồ luồng PR cuộn ngang ở 1366 (có từ trước, ngoài INV2.2). Empty state "chưa có Chi nhánh" kiểm bằng test web (Test DB đã có Chi nhánh). Chưa kiểm thiết bị thật, chỉ Chromium giả lập viewport.

## 6b. Browser verification (Final BA Feedback)

Cùng môi trường Test (`mini_erp_test`, API 3199, Web 5199). Đo bằng script: `scrollWidth`/`clientWidth` của sơ đồ và trang, tiêu đề node bị cắt, tâm ô chọn so với tâm ghi chú.

| Kiểm | Viewport | Kết quả | Ảnh |
|---|---|---|---|
| Sơ đồ HĐ, PR, PO, ĐNNK, PNK | 1366 | Không cuộn ngang sơ đồ/trang, không cắt tiêu đề; PR trước đây cuộn | 30–34, 41 |
| Sơ đồ | 2560 | Node giới hạn 260px, căn giữa | 35, 36 |
| Sơ đồ | 768, 390 | Không cắt tiêu đề; chỉ vùng sơ đồ cuộn ngang; trang không tràn | 37–40 |
| Bộ chọn Chi nhánh: tên dài, ngừng hoạt động | 1366, 768 | Tâm ghi chú = tâm ô chọn (lệch 0px); tên dài cắt bằng dấu ba chấm trong ô | 42, 43, 47-768 |
| Bộ chọn Chi nhánh | 390 | Ghi chú nằm dưới ô chọn | 47-390 |
| Ứng viên, editor, lịch sử Chi nhánh ngừng hoạt động | 1366 | Không đổi so với 6a | 44–46 |

Còn lại: sơ đồ của Chi nhánh ngừng hoạt động vẫn ghi thành viên đã cấu hình ở phụ đề (dữ liệu cấu hình, như bảng); trạng thái không đủ điều kiện thể hiện ở bộ chọn và cột ứng viên.

## 7. Hướng dẫn BA UAT (môi trường DEV sau deploy)

1. Đăng nhập ADMIN → Hệ thống → Cấu hình quy trình → Đề nghị nhập kho. Thấy bộ chọn Chi nhánh và hộp Điều kiện ứng viên.
2. Chọn Chi nhánh A → Chỉnh sửa "Duyệt đề nghị nhập kho" → thêm User X (có quyền `GRR.APPROVE`) → Lưu. Số ứng viên = 1; xem ứng viên thấy X Đủ điều kiện.
3. Chọn Chi nhánh B: nhóm "Chưa cấu hình thành viên", 0 ứng viên (không lấy cấu hình A).
4. Thêm X vào Chi nhánh B → X là ứng viên ở cả hai. Gỡ X khỏi B → A không đổi.
5. Phiếu nhập kho: cấu hình "Xem xét" và "Duyệt" khác nhau giữa hai Chi nhánh (ví dụ Role Kế toán trưởng cho A, User COO cho B). Thành viên thiếu quyền hiển thị "Thiếu quyền nghiệp vụ" (`GR.REVIEW` hiện chỉ ADMIN có cho đến INV2.5).
6. Ngừng Chi nhánh có thành viên: vẫn chọn được (ghi "ngừng hoạt động"), nút Thêm khóa, gỡ được; gỡ hết thì Chi nhánh biến khỏi bộ chọn.
7. Lịch sử: mỗi lần lưu ghi người, thời điểm, Chi nhánh, thành viên thêm/gỡ.
8. Regression: Đề nghị mua hàng, Đơn đặt hàng, Hợp đồng bán: thành viên, số ứng viên, chỉnh sửa như trước; không có bộ chọn Chi nhánh.

## 7a. Chuẩn bị DEV cho BA UAT

1. Backup DEV (`pg_dump`), lưu ngoài repo.
2. Deploy branch lên DEV, chạy `pnpm migrate`: chỉ thêm `BranchWorkflowCandidates1735603200000`. Không seed, không reset. M2d không đăng ký.
3. Kiểm: `SELECT code, branch_scoped FROM workflow_candidate_groups ORDER BY id` có 3 nhóm `true`; thành viên PR/PO không đổi (`SELECT count(*) FROM workflow_candidate_members WHERE branch_id IS NULL` bằng trước deploy).
4. Đảm bảo có ít nhất hai Chi nhánh Active (đã có từ INV2.1) để thử chuyển Chi nhánh; một Chi nhánh không có kho Active để thử ngừng hoạt động.
5. Người dùng thử: một User có `GRR.APPROVE`/`GR.APPROVE` (ví dụ Thủ kho) và một User không có, để thấy lý do loại.
6. Làm theo §7.

## 8. Phụ thuộc và hoãn

- INV2.5: scope và role mặc định cho `GRR.APPROVE`, `GR.REVIEW`, `GR.APPROVE`, `*.VIEW`; cảnh báo "thiếu scope" trên cấu hình chỉ có nghĩa khi đã có scope.
- INV2.6/2.7: API/picker ứng viên theo kho trên chứng từ, mức 2 eligibility, I-CD-03/05/06/10, `WORKFLOW_NO_ELIGIBLE_CANDIDATE`.
- `version` cấp nhóm (D5): hai Admin sửa hai Chi nhánh khác nhau cùng lúc → một người nhận 409 và tải lại (chấp nhận, không mất dữ liệu).
