# INV2.7 — PNK Common Document và workflow hai bước — CLOSED, BA ACCEPTED

**Trạng thái.** **CLOSED — BA Acceptance: PASS** (11/12/2026), gồm Final UAT Feedback GR13, GR14 và UAT-SN (§14); đóng checkpoint ở §15. Baseline `main` `8674089`. Nghiệp vụ canonical: 03 §2/§2b (GR-WF-01…03, GR-DET-01…03, GR-REVIEW-01/02, GR-APPROVE-01, GR-DOC-01, GR-FIN-01), 04 (quyền PNK), ADR-0019, FRONTEND (PNK). Chỉ chạy trên Test DB; không deploy, không M2d, không INV3.

## 1. Phạm vi

- Workflow Nháp → **Chờ xem xét** → Chờ duyệt → Đã duyệt theo mô hình round/node/task của ĐNNK (`gr_workflow_nodes`, `gr_notifications`). Người lập chọn người xem xét (`GR_REVIEW`) và người duyệt (`GR_APPROVE`) theo Chi nhánh của kho; cùng một người được nhận cả hai bước (GR-WF-03), eligibility kiểm từng bước.
- Chi tiết hàng nhập (SN, vị trí, bảo hành) sửa theo GR-DET-01: Nháp/Bị từ chối — người lập hoặc nhân viên kho có `GR.DECLARE_DETAILS` + `GR.VIEW` scope + kho thuộc `user_warehouses`; Chờ xem xét — chỉ người được giao, qua nút **Xem xét** (lưu chi tiết + chuyển trạng thái trong một transaction). Gửi xem xét khi còn thiếu SN được phép (cảnh báo); Xem xét/Duyệt bắt buộc đủ SN, không trùng, chưa nhập kho.
- Duyệt ghi tồn kho, lô, SN, tiến độ PO trong một transaction; Thu hồi PNK Đã duyệt hoàn lại (giữ các chặn GIR/GI cũ).
- Common Document: Hồ sơ (`GR.DOSSIER_MANAGE`), Ghi chú, Lịch sử (kể cả `DECLARE_DETAILS` với giá trị trước/sau), Thông báo (chuông chung), Phân công lại (`GR.REASSIGN`).
- Tài chính kế thừa ĐNNK, chỉ đọc, chỉ khi có `GR.VIEW_PRICE` (GR-FIN-01). Nguồn ĐNNK luôn hiện mã và trạng thái; link chỉ khi đọc được ĐNNK (I-AU-14).

## 2. Migration `1736208000000-GrCommonWorkflow`

- Preflight M6: dừng nếu còn PNK `WAITING_FOR_APPROVE` theo workflow cũ (Dev/Test reset thay vì chuyển đổi).
- Thêm trạng thái `WAITING_FOR_REVIEW`, `approval_round`, bảng `gr_workflow_nodes`, `gr_notifications`; quyền `GR.REASSIGN` (ALL/CREATOR/ASSIGNED), `GR.DOSSIER_MANAGE` (ALL/CREATOR/ASSIGNED/WAREHOUSE); M5 cấp `GR.DOSSIER_MANAGE` CREATOR cho role mặc định đang có `GR.CREATE`.
- Down dừng khi đã có dữ liệu workflow mới (vòng > 0 hoặc Chờ xem xét).

## 3. API

`/goods-receipts`: list (lọc trạng thái, kho, chờ tôi), create, get, `PATCH :id/details`, `candidates`, `reassignment-candidates`, `submit` (reviewerId + approverId), `review` (details), `approve`, `reject`, `recall`, `cancel` (cần lý do), `reassign`, notes, history, dossier; `/gr-notifications`. Endpoint cũ `available-for-gr`, `approvers` đã bỏ (không giữ hai phiên bản).

## 4. UI

- Danh sách `ListPageLayout fill` + `FilterToolbar` + phân trang server; **Tạo PNK** mở picker chọn một ĐNNK (COMMON-PICKER-001), tạo xong vào trang chi tiết.
- Trang chi tiết COMMON-DETAIL-PAGE-001: stepper Khởi tạo → Xem xét → Phê duyệt; tab Thông tin chung (tái dùng khung ĐNNK, nguồn ĐNNK + PO + tài chính chỉ đọc), Chi tiết hàng nhập kho (banner số dòng thiếu, đánh dấu dòng thiếu, lọc "Chỉ hiện dòng còn thiếu", số dòng thiếu trên nhãn tab), Hồ sơ, Người phê duyệt, Ghi chú, Lịch sử.
- Footer theo cờ API: người lập Nháp — Hủy, Lưu chi tiết, Gửi xem xét; nhân viên kho — chỉ Lưu chi tiết; người xem xét — Từ chối, Xem xét; người duyệt — Từ chối, Duyệt; người lập khi chờ/đã duyệt — Thu hồi. Rời trang hoặc làm thao tác workflow khi còn chi tiết chưa lưu → xác nhận.
- Dialog Gửi xem xét chọn Người xem xét và Người duyệt (picker `reviewers`/`approvers`), cảnh báo số dòng thiếu SN.

## 5. Kiểm thử

- API: `npx jest` 474/474 (inbound 51 gồm I-GR-*, I-AU, GRR-FIN-03 G1; outbound/editing/procurement chuyển sang workflow mới; kỳ vọng migration/permission cập nhật ở authorization, data-scope, default-dossier, price-authorization, branches, public-demo).
- Web: `vitest` 272/272, `tsc` sạch.
- `seed:demo` sửa để ĐNNK có hóa đơn (GRR-DOCINFO-01, lỗi tồn từ INV2.6d).

## 6. BA Follow-up (BA01–BA12, R01–R05)

| Mục | Quyết định BA | Thực hiện |
|---|---|---|
| BA01 | Hủy theo Common | Giữ: PNK luôn yêu cầu lý do (COMMON-DOC-FOOTER-001). Không đổi Common. |
| BA02 | Chặn SN sai/đã tồn tại khi lưu; cho lưu khi thiếu SN | `PATCH /details` kiểm trùng trong PNK + đã nhập kho (GR-DET-06); thiếu SN chỉ chặn ở Xem xét/Duyệt. Cùng hàm `checkSerials` dùng lại ở Gửi/Xem xét/Duyệt. |
| BA03 | Người duyệt cuối chỉ nhận việc khi tới bước Duyệt | Đã đúng; thêm test API + kiểm chứng bell trên browser. |
| BA04 | Người xem xét sửa chi tiết, lịch sử trước/sau | Đã có; xác nhận trên browser (ảnh 17). |
| BA05 | Lỗi: đóng dialog, sang tab lỗi, đánh dấu + focus ô đầu | API trả `fieldIssue {index: detailId, field}`; UI đóng dialog, mở tab Chi tiết, đánh dấu ô + helper, focus (ảnh 06). |
| BA06 | Trang nguồn ĐNNK thay popup | **Thay thế ở §9 (Final BA Decisions)**: bỏ `/goods-receipt-sources`; chọn nguồn trên List ĐNNK `eligibleFor=GR`. |
| BA07–09 | Master Data Vị trí lưu | Bảng `storage_locations` (migration `1736294400000-StorageLocations`), mã duy nhất trong kho (không phân biệt hoa thường), khóa đổi kho khi đã dùng, ngừng hoạt động giữ lịch sử; PNK lưu ID, chỉ vị trí hoạt động của kho nhập, backend kiểm (`STORAGE_LOCATION_INVALID`). Mỗi SN / mỗi dòng không SN một vị trí; không có tồn theo vị trí. Quyền dùng lại WAREHOUSE.VIEW/UPDATE (ảnh 20). |
| BA10 | Bảo hành theo ngày | `warranty_start_date`/`warranty_end_date`, cả hai trống hoặc đủ, kết thúc ≥ bắt đầu (CHECK DB + `GR_WARRANTY_INCOMPLETE`/`GR_WARRANTY_RANGE`). |
| BA11 | Chọn người ở tab Người phê duyệt | Hai ô chọn Người xem xét/Người duyệt trong tab; "Gửi xem xét" thiếu người → chuyển tab, báo lỗi, focus; dialog chỉ xác nhận + cảnh báo thiếu SN (ảnh 07, 08). Bỏ prop `reviewer` khỏi DocActionDialog (Common giữ nguyên). |
| BA12 | Tab Common | Kiểm chứng: Hồ sơ, Ghi chú (thêm ghi chú), Người phê duyệt, Lịch sử, Thông báo (bell từng vai trò). Phân công lại: có test API, chưa thao tác lại trên browser lượt này. |
| R01 | Độ rộng cột | Bảng chi tiết vừa 1366 không cuộn ngang; ô ngày không cắt chữ. |
| R02 | Thuật ngữ ĐNNK | Trang nguồn dùng "Số ĐNNK". |
| R03 | Ẩn bộ lọc "chỉ dòng thiếu" | Ẩn khi chỉ đọc và không còn dòng thiếu (ảnh 18). |
| R04 | Nhãn hành động, cột Vòng | Lịch sử PNK: "Gửi xem xét", "Xem xét", "Duyệt"; cột Vòng giữ chuẩn Common. Bổ sung có tính cộng thêm: `DocumentHistoryTable` nhận `actionLabels` (mặc định không đổi). |
| R05 | Ảnh không bị dialog che | Chụp lại toàn bộ; ảnh dialog (08, 11, 15, 17) là chủ đích. |

## 7. Kiểm chứng browser (Test DB, `docs/screenshots/inv2.7/`)

Dữ liệu lượt này: Test DB clone template + `seed:demo` + `seed:grr-uat`; tạo vị trí A-01, A-02, Z-OLD (ngừng hoạt động) ở kho HCM qua UI. GR-2026-000002 (từ GRR-2026-000006): admin lập + khai báo → Gửi xem xét (người xem xét "Quản lý kho HCM", người duyệt "Quản lý kho") → người xem xét đổi vị trí dòng 3 rồi Xem xét → người duyệt ghi chú + Duyệt. GR-2026-000003 (từ GRR-2026-000001) để Nháp. Chạy jest sẽ tạo lại Test DB (mất dữ liệu này).

| Ảnh | Tình huống | Viewport |
|---|---|---|
| 01-list | Danh sách PNK | 1366, 2560 |
| 04-draft-general | PNK Nháp, thông tin chung | 1366, 2560 |
| 05-draft-details | Chi tiết: SN, vị trí, ngày bảo hành | 1366, 2560 |
| 06-validation-focus | BA05: ô ngày lỗi được đánh dấu và focus, không dialog | 1366 |
| 07-approvers-required | BA11: thiếu người → tab Người phê duyệt báo lỗi | 1366 |
| 08-submit-confirm | Dialog chỉ xác nhận | 1366 |
| 09-dossier | Tab Hồ sơ | 1366, 2560 |
| 10-reviewer-details | Người xem xét sửa vị trí | 1366 |
| 11-review-dialog | Dialog Xem xét | 1366 |
| 14-waiting-approve / 14-approvers-approved | Chờ duyệt; tab người phê duyệt sau duyệt | 1366 / 2560 |
| 15-approve-dialog | Dialog Duyệt | 1366 |
| 16-approved-history | Lịch sử "Gửi xem xét → Khai báo chi tiết → Xem xét → Duyệt" | 1366, 2560 |
| 17-declare-details-activity | Vị trí lưu: — → A-02 | 1366 |
| 18-approved-details-readonly | Chỉ đọc, ẩn bộ lọc (R03) | 1366, 2560 |
| 20-storage-locations | Danh mục Vị trí lưu | 1366, 2560 |

## 8. Câu hỏi BA còn mở

1. **Hủy PR**: Common yêu cầu lý do khi hủy, PR chỉ yêu cầu khi DONE (lệch có từ trước, không đổi trong lượt này). Có chuẩn hóa?
2. **Quyền Vị trí lưu** dùng lại WAREHOUSE.VIEW (xem) và WAREHOUSE.UPDATE (tạo/sửa/trạng thái), không thêm quyền mới. Đồng ý?
3. **Ngừng hoạt động kho** khi kho còn vị trí lưu đang hoạt động: hiện không chặn. Có cần chặn như Chi nhánh–Kho?
4. Mã lỗi `WAREHOUSE_INACTIVE` khi tạo vị trí cho kho ngừng hoạt động dùng chung thông điệp "Không cấp mới được kho đang ngừng dùng" (vốn cho cấp kho người dùng). Có cần câu riêng?
5. Module ĐNNK vẫn dùng "Số GRR" ở danh sách/chi tiết ĐNNK; lượt này chỉ đổi trang nguồn PNK. Có đổi toàn bộ sang "ĐNNK"?


## 9. Final BA Decisions — List Source Selection & Row Action Menu (11/12/2026)

Canonical: FRONTEND COMMON-ROW-ACTION-001, COMMON-LIST-SOURCE-001; Rules GRR-SRC-01, DOC-LIST-ACT-01; Acceptance I-LST-01..04, I-GR-02a.

| Hạng mục | Triển khai |
|---|---|
| URL history | `shared/utils/list-params.ts` (`useListParams`): push khi lọc/phân trang/tìm kiếm đã áp dụng (debounce 300 ms, một entry), replace khi chuẩn hóa. Dùng cho List PO, ĐNNK, PNK. |
| Menu dòng Common | `RowActionMenu` + `rowActionColumn`: cột 72px sticky phải, nhóm Xem → Tạo → Thu hồi/Hủy, divider giữa nhóm không rỗng, Hủy màu lỗi, chỉ hiện hành động khả dụng. |
| List ĐNNK → Tạo PNK | Ô "Đủ điều kiện tạo PNK" (`eligibleFor=GR`, bỏ được), lọc Loại mua hàng, cờ `canCreateGr`; ~~Tạo PNK ghi ngay~~ → thay bởi GR03 (§12): Tạo PNK chỉ mở form Create. Bỏ `GrSourcePage`, route, endpoint `source-requests` (400). |
| List PO → Tạo ĐNNK | Ô "Đủ điều kiện tạo ĐNNK" (`eligibleFor=GRR`), cờ `canCreateGrr` dùng chung điều kiện `OPEN_PO` (`po-open.ts`). Bỏ `GrrSourcePoPage`, route, endpoint `source-purchase-orders` (400). Nút Tạo chỉ hiện khi có quyền tạo + quyền xem nguồn. |
| Thu hồi/Hủy trên List PO, ĐNNK | Cờ từ `leaveFlags` dùng chung Detail (test so khớp List = Detail), tính trong một truy vấn (không N+1). `DocActionDialog` với ActionContext của dòng; 409 → báo lỗi + làm mới, không tự thử lại. |
| HĐ | Giữ Tạo PR ở tab chi tiết HĐ; không thêm vào List HĐ. |

Tự review UI/UX (ảnh 21–26, 1366 + 2560):
- Tooltip "Thao tác" che nút ⋯ dòng dưới → `placement="left" disableInteractive`.
- Tiêu đề "Thao tác" bị cắt ở 72px; `DataTable` ghi đè `headerClassName` của cột actions → giữ class truyền vào, padding 4px.
- Ghi nhận, không sửa: toolbar ĐNNK xuống 2 dòng ở 1366; cột Trạng thái nằm dưới cột sticky trước khi cuộn ngang (giống List PO hiện có).
- Dữ liệu demo không có PO còn hàng chưa đặt ĐNNK, nên ảnh 25 là trạng thái rỗng có hướng dẫn; ảnh 26 chỉ có "Xem chi tiết". Thu hồi/Hủy PO được kiểm chứng bằng test API + UI.

Kiểm chứng: API `inbound` 59/59, `procurement` + `price-authorization` 42/42; web vitest 127/127; typecheck + build web; `git diff --check`.

Backlog: Gap B20–B22 (inv0-inventory-discovery; B21/B22 trước đây trùng ID B18/B19, đổi ở BA03).

## 10. BA Review Follow-up (11/12/2026)

BA chấp nhận RowActionMenu và hướng List Source Selection; xử lý UI01–UI03, bổ sung UAT evidence.

| Mã | Root cause | Xử lý |
|---|---|---|
| UI01 | Common `DataTable` không tự hiện scrollbar: List PO/ĐNNK/PNK tự gắn `documentScrollbar` cục bộ, các list khác dùng scrollbar overlay của hệ điều hành (mảnh, chỉ hiện khi hover). Ảnh trước đây chụp bằng Chromium headless (`--hide-scrollbars`) nên không thấy thanh cuộn. Thêm: `DataTable` ghi đè `headerClassName` của cột actions. | Chuyển scrollbar 12px vào `DataTable` (mọi consumer), bỏ 3 bản cục bộ; header actions luôn có `common-grid-actions` + class của caller. Sticky-right giữ nguyên. Kiểm: trước/sau cuộn (ảnh 28, 30), 2560 không có thanh cuộn thừa, bảng rỗng (ảnh 33 nền), List HĐ/PR (consumer trực tiếp) hiện thanh cuộn đúng. |
| UI02 | Cột flex duy nhất (NCC) hấp thụ phần dư; cột mã nguồn/Loại mua hàng thiếu chiều rộng. | ĐNNK: PO nguồn 168, Loại mua hàng 136, NCC 220–420, Kho/Người tạo/Người duyệt chia phần dư. PO: NCC flex 2, Người đặt hàng/Người đang xử lý flex 1. 2560: không cột nào bị cắt. |
| UI03 | Checkbox không bọc `FilterToolbarItem` (COMMON-LIST-TOOLBAR-001), hai toggle ĐNNK tách hai hàng ở 1366. | Bọc theo Common; hai toggle ĐNNK là một nhóm, xuống hàng cùng nhau cạnh Làm mới. |

Review độc lập (subagent, Visual + Implementation): phát hiện class header bị thay thế, cân đối cột ĐNNK ở 1366/2560 → đã sửa, chụp lại ảnh 43. Còn lại cho BA: cột Trạng thái nằm ngoài vùng nhìn đầu ở 1366 trên List ĐNNK/PO (phải cuộn ngang).

UAT evidence (Test DB: `seed:test-fixture` + `seed:grr-uat` + 2 PO Nháp/Chờ duyệt tạo qua service; user `purchaser`, `warehouse`, `admin`):

| Ảnh | Tình huống | Kết quả |
|---|---|---|
| 27, 41 | PO đủ điều kiện tạo ĐNNK | PO-000003/4/5 |
| 42 | PO Chưa nhập nhưng đã giữ hết bởi ĐNNK (PO-000001) | Không trong lọc; menu chỉ Xem chi tiết |
| 28, 29 | Menu PO Chờ duyệt / Hoàn tất chưa có ĐNNK | [Xem, Thu hồi] / [Xem, Tạo ĐNNK, Hủy]; PO có ĐNNK: [Xem, Tạo ĐNNK]; Nháp: [Xem, Hủy] |
| 32, 33 | Thu hồi PO-000009 | Thành công, list làm mới, URL lọc giữ nguyên; sau đó menu [Xem, Hủy] |
| 34, 35 | Hủy PO-000008 | Nút Hủy chứng từ khóa tới khi nhập lý do; sau hủy menu chỉ [Xem] |
| 36 | Tạo ĐNNK từ List PO | Mở `/goods-receipt-requests/new?poId=4`; Back về `?eligibleFor=GRR` |
| 37 | Thu hồi ĐNNK Chờ duyệt | Thành công, về Nháp, list làm mới giữ lọc |
| 38–40 | Tạo PNK từ GRR-000006 (hành vi cũ, thay bởi §12 GR03) | Mở PNK Nháp; tab chi tiết SN/vị trí/bảo hành (regression); Back giữ `?eligibleFor=GR`, ĐNNK rời danh sách, menu chỉ [Xem] |
| 31 | Menu ĐNNK theo trạng thái (purchaser) | Nháp/Từ chối: [Xem, Hủy]; Chờ duyệt: [Xem, Thu hồi]; Đã duyệt chưa PNK: [Xem, Tạo PNK, Thu hồi, Hủy] |

Ghi nhận: user `warehouse` (không có GR.CREATE) thấy ĐNNK trong lọc "Đủ điều kiện tạo PNK" nhưng không có Tạo PNK — đúng BA Decision (lọc theo điều kiện chứng từ, nút theo quyền).

Kiểm chứng: web typecheck, vitest 144/144 (procurement, shared, config, master-data, sales-contracts), build, `git diff --check`.

## 11. Final BA Follow-up (11/12/2026)

- **BD01:** List PO: Mã PO → Trạng thái → Tình trạng nhập kho → Nhà cung cấp → …; List ĐNNK: Số GRR → Trạng thái → PO nguồn → Nhà cung cấp → … Sticky Thao tác và scrollbar Common giữ nguyên. Nguyên tắc ghi ở FRONTEND COMMON-ROW-ACTION-001 (thứ tự cột Document List). Ảnh 41–43 (1366, 2560).
- **BD02:** giữ nguyên implementation Eligibility Filter.
- **Empty state:** list PO/ĐNNK rỗng do tìm kiếm/bộ lọc trước đây hiện câu "Chưa có… Bấm Tạo… từ các PR" (sai ngữ cảnh). Thêm `common.emptyFiltered`; câu "chưa có chứng từ" chỉ khi không lọc. Ảnh 46.
- **Smoke Common DataTable:** Picker "Thêm người dùng" (vai trò) và dialog "Thêm hàng" (PO): không thanh cuộn ngang thừa, cuộn đúng (ảnh 44, 45).

## 12. BA UAT Rework & Feedback Reconciliation (11/12/2026)

Canonical cập nhật trước khi code: Flows §6, Rules **GR-CREATE-01**, Acceptance I-GR-02a, FRONTEND (Tạo chứng từ tiếp theo chỉ mở Create; nguồn PNK `/goods-receipts/new?grrId=`).

| Mã | Xử lý |
|---|---|
| GR01 | List PNK bỏ breadcrumb. |
| GR02 | List PNK: Trạng thái ngay sau Số PNK; `rowActionColumn` Common, menu chỉ **Xem chi tiết** (Thu hồi/Hủy PNK trên List là hành động mới → câu hỏi BA, xem Gap B20); checkbox bọc `FilterToolbarItem`; empty state lọc dùng `common.emptyFiltered`. |
| GR03 | Tạo PNK (List ĐNNK) → `/goods-receipts/new?grrId=`. API `GET goods-receipts/new` ~~dựng PNK trong transaction rồi ROLLBACK~~ → thay bởi §13 BA02 (đọc nguồn chỉ đọc). Footer Common: Hủy bỏ (dirty guard Common) → Lưu (Nháp) → Gửi xem xét (tạo + gửi trong một transaction; lỗi → không có PNK). Chi tiết gửi theo `{sourceLineId, unit}`; lỗi dòng trả về đúng vị trí. Backend kiểm lại quyền GR-AUTH-01, ĐNNK Đã duyệt, trùng. Hồ sơ trên form Create dùng staging `goods-receipts/dossier-staging`, lưu cùng PNK. |
| GR04 | Tab "Chi tiết hàng nhập kho" không còn số đếm; giữ banner thiếu SN và "Chỉ hiện dòng còn thiếu". |
| GR05 | Người xem xét / Người duyệt: `PersonPickerField` trong `WorkflowCardField control` (Common) của card Xem xét / Phê duyệt; tab Người phê duyệt chỉ còn `DocumentWorkflowNodes`. |
| GR06 | `GrrLineGrid` (Common) qua `DetailTabs below` ở mọi tab trừ Chi tiết hàng nhập kho; Create/Edit/View như nhau. |
| GR07 | Cột chi tiết: `[40, 112, 18%, 96, auto(SN), auto(Vị trí), 168, 168]`, minWidth 1120 → 2560 không cắt tiêu đề/ngày; 1366 cuộn ngang bằng scrollbar Common. |

UAT browser (Test DB, `purchaser`; ảnh 47–62; 47–51 ở cả 1366 và 2560):

| Ảnh | Tình huống | Kết quả |
|---|---|---|
| 47 | List PNK | Không breadcrumb |
| 48–51 | Mở Create từ GRR-000004 | PNK trong DB = 0, `document_sequences` GR không đổi |
| 52 | Nhập SN rồi Hủy bỏ | DiscardDialog Common; bỏ thay đổi → về List ĐNNK, PNK = 0 |
| 53 | Gửi xem xét khi chưa chọn người | Chuyển tab Người phê duyệt, báo bắt buộc; PNK = 0 |
| 54–57 | Lưu | GR-2026-000001 Nháp; Edit hiện grid hàng hóa ở Thông tin chung/Người phê duyệt, không ở Chi tiết |
| 58 | Mở lại Create cùng ĐNNK | "ĐNNK này đã có phiếu nhập kho chưa hủy."; PNK vẫn = 1; ĐNNK rời lọc Đủ điều kiện |
| 59–61 | Chọn người trong card, Gửi xem xét | Chờ xem xét |
| 62 | Menu List PNK | [Xem chi tiết] |

Gửi xem xét ngay từ form Create (lỗi người nhận, lỗi chi tiết, thành công) kiểm bằng API test (`inbound.int.spec` "INV2.7 GR03", 3 test).

### Đối soát phản hồi BA INV2.7

| Quyết định / phản hồi | Trạng thái |
|---|---|
| List Source Selection (ĐNNK/PNK), bỏ trang nguồn | Done (§9) |
| RowActionMenu Common; Thu hồi/Hủy trên List PO/ĐNNK | Done (§9) |
| RowActionMenu List PNK | Done: Xem chi tiết (GR02), Thu hồi/Hủy (§13 BA01) |
| URL history | Done (§9) |
| Tạo ĐNNK/PNK từ List chỉ mở Create | Done (ĐNNK §9; PNK GR03) |
| UI01 scrollbar Common, UI02 độ rộng cột, UI03 FilterToolbarItem | Done (§10) |
| BD01 Trạng thái cạnh mã chứng từ | Done PO/ĐNNK (§11), PNK (GR02) |
| BD02 giữ Eligibility Filter | Done |
| Empty state khi lọc | Done PO/ĐNNK (§11), PNK (GR02) |
| GR01–GR07 | Done (bảng trên) |
| List action HĐ bán / PR | Ngoài phạm vi (Gap B21) |

Mâu thuẫn tài liệu: §9/§10 ghi "Tạo PNK ghi ngay" (đã đánh dấu thay bởi GR03); bảng Gap inv0 có hai dòng B18 và hai dòng B19 khác nội dung (đã sửa ở §13 BA03).

Kiểm chứng: API typecheck, `inbound.int.spec` 62/62; web typecheck, vitest 104/104 (procurement, shared, config), build, `git diff --check`.

## 13. BA Follow-up: Final Corrections (11/12/2026)

Canonical cập nhật trước khi code: Rules GR-CREATE-01 (form Create chỉ đọc, BA02), DOC-LIST-ACT-01 (+ PNK, BA01), FRONTEND COMMON-ROW-ACTION-001 (List PNK) và Nguồn PNK (GR09), Acceptance I-GR-02a.

| Mã | Root cause | Xử lý |
|---|---|---|
| BA01 | List PNK chỉ có Xem chi tiết (GR02 chờ BA). | API list PNK trả `canRecall/canCancel` + `approvalRound/step` từ `flow.leaveFlags` dùng chung với Detail (`creatorInScope` theo `GR.CREATE` scope trên dòng, một truy vấn). Web dùng `useListLeaveAction` (thêm `kind: 'gr'`): `DocActionDialog` + ActionContext của dòng, 409 → làm mới. Xem xét/Phê duyệt chỉ ở Detail. |
| BA02 | `preview`/`newCandidates` gọi lại `insert()` trong transaction rồi rollback để tái dùng read model của PNK đã lưu (`read(id)` đọc từ bảng `goods_receipts`), nên phải ghi DB để có dữ liệu. ĐNNK (`poLinesAvailable`) đọc thẳng nguồn trong `readSnapshot`. | Theo mẫu ĐNNK: `checkCreate()` (quyền GR-AUTH-01, ĐNNK Đã duyệt, chống trùng, mapping sản phẩm/ĐVT, SL SN nguyên) dùng chung cho preview (không khóa) và Lưu/Gửi (`FOR UPDATE`). `preview` ánh xạ dòng ĐNNK và chi tiết (`generate_series` theo 03 §2) trong `readSnapshot`; `newCandidates` dùng `flow.draftCandidates` với draft (người tạo, kho). Không insert/rollback, không cấp ID hay số chứng từ (test kiểm `goods_receipts_id_seq`, `goods_receipt_details_id_seq`, `document_sequences`). Gửi xem xét từ Create vẫn một transaction. |
| BA03 | INV2.7 thêm B18/B19 trong khi B18/B19 gốc (Scope/Reassign, Bảo mật) đã được inv1 tham chiếu. | Giữ B18/B19 gốc; dòng INV2.7 thành **B21** (menu List HĐ/PR) và **B22** (Hủy PR); cập nhật tham chiếu runbook INV2.7. B20 ghi thêm quyết định BA01. |
| GR08 | Không phải lỗi code: `mayReassign` của PNK = `GR.REASSIGN` **hoặc người tạo có `GR.CREATE` đúng scope**, cùng mẫu PO/ĐNNK/PR; Rules 03 (ĐNNK, PNK kế thừa Common Workflow theo mẫu PO, gồm Chuyển giao). UI và API nhất quán. Bảng 04 dòng `GR.REASSIGN` thiếu vế "người tạo…" mà dòng PO/GRR có. | Không đổi code, không đổi permission matrix → **câu hỏi BA**. |
| GR09 | Lỗi preview hiện trong nhánh loading của `DetailPageLayout` (chỉ có ErrorAlert, không tiêu đề/back). | Create lỗi nghiệp vụ (đã có PNK, ĐNNK không còn Đã duyệt…): `DetailPageLayout` thường với tiêu đề Tạo PNK, breadcrumb, back "Đề nghị nhập kho (GRR)" + ErrorAlert. 403/404 giữ ErrorPage chung. Không tự chuyển sang PNK đã có. |
| GR10 | Edit PNK lệch COMMON-DOC-FOOTER-001 và mẫu ĐNNK Edit: không có Hủy bỏ; "Lưu chi tiết" chỉ lưu SN/vị trí/bảo hành; hồ sơ lưu riêng trong tab; Gửi xem xét bị chặn khi còn thay đổi. | Footer Edit: **Hủy bỏ → Hủy chứng từ → Lưu → Gửi xem xét**. Lưu = chi tiết + hồ sơ một request (`PATCH :id/details` nhận `dossier`, cùng transaction, kiểm `GR.DOSSIER_MANAGE` scope). Gửi xem xét gửi kèm thay đổi chưa lưu, lưu + gửi một transaction (`submit` nhận `details`, `dossier`). Hồ sơ ở View vẫn lưu độc lập. Người phân công không lưu ở Nháp (giống ĐNNK/PO: chọn khi Gửi). |
| GR11 | Dữ liệu seed: user fixture `approver` (role ADMIN) có họ tên "Quản lý kho" (`seed.ts`). Nhãn vai trò "Administrator" là đúng (vai trò của quyền bước). Thêm: card PNK không hiện vai trò sau khi chọn người. | Seed đổi họ tên thành "Người phê duyệt" (Test DB UAT cập nhật). Card hiện vai trò của người vừa chọn (`useSelectedPerson`, mẫu PR). PO/ĐNNK hiện chưa hiện vai trò khi chọn (không đổi trong checkpoint này). |
| GR12 | SN/Vị trí lưu chia phần dư nên chiếm rộng, Mã hàng 112px bị cắt. | `[40, 160, auto(Tên hàng), 96, 220(SN), 240(Vị trí), 168, 168]`, minWidth 1300: Mã hàng đủ, Tên hàng nhận phần dư; 1366 cuộn ngang Common. |

UAT browser (Test DB; ảnh 63–76):

| Ảnh | Tình huống | Kết quả |
|---|---|---|
| 63 (1366, 2560) | Create, tab Chi tiết | Preview: PNK, `goods_receipts_id_seq`, `goods_receipt_details_id_seq`, số chứng từ không đổi |
| — | Create → nhập SN → Hủy bỏ | Dialog bỏ thay đổi; không đổi DB |
| 64, 73, 74 | Create → Lưu → mở lại | GR-000001 Nháp; SN, vị trí, bảo hành giữ đúng; footer Edit [Hủy bỏ, Hủy chứng từ, Lưu, Gửi xem xét] |
| 65 | Edit sửa SN → Hủy bỏ | Dialog bỏ thay đổi; Tiếp tục sửa → Lưu "Đã lưu phiếu nhập kho" |
| 66 | Mở Create cho ĐNNK đã có PNK | Error state + back → List ĐNNK lọc Đủ điều kiện |
| 70, 75 | List PNK: Thu hồi rồi Hủy GR-000002 | Thành công, list giữ URL; menu theo trạng thái |
| 67 | Chọn người xem xét/duyệt | Card hiện vai trò người được chọn |
| 68 | Gửi xem xét từ Create, bảo hành đến < từ | Đánh dấu ô lỗi; không có PNK, không cấp số chứng từ |
| 76, 71 | Gửi thành công → Xem xét → Duyệt (`approver`) | GR-000003 Đã duyệt; phát sinh `inventory_lots`, `inventory_transactions` |
| 69 | Menu List PNK sau cùng | Đã duyệt: [Xem, Thu hồi]; Đã hủy: [Xem]; Nháp: [Xem, Hủy chứng từ] |

Ghi nhận: Gửi xem xét từ Create bị lỗi rollback toàn bộ (không PNK, không số chứng từ) nhưng sequence ID của PostgreSQL vẫn tăng (đặc tính sequence, không phải preview). Test DB không có vị trí lưu: đã tạo `A-01`, `A-02` cho kho HCM (dữ liệu UAT).

Kiểm chứng: API typecheck, `inbound.int.spec` 64/64 (mới: preview không tiêu thụ ID; GR rows List = Detail, Thu hồi từ dòng, context cũ → 409; Gửi kèm chi tiết một transaction); web typecheck, vitest 105/105 (procurement, shared, config; mới: GR10), build, `git diff --check`.

### Quyết định BA sau §13 (11/12/2026)

- Q1: người tạo có `GR.CREATE` đúng scope được Phân công lại PNK theo mẫu PO; 04 dòng `GR.REASSIGN` đã bổ sung. Không đổi code.
- Q2: giữ Thu hồi PNK Đã duyệt trên List, cùng điều kiện Detail; Gap B20 vẫn Open (giữ ghi chú BA01).
- Q3: chấp nhận sequence ID tăng khi transaction tạo chứng từ thất bại; số chứng từ nghiệp vụ không bị tiêu thụ.

## 14. Final UAT Feedback & Common Document Save (11/12/2026)

**GR13.** Trên Thông tin chung PNK, ô Kho nhập khép hàng 1 (ĐNNK nguồn · PO · Kho nhập), nên Nhà cung cấp và Số HĐ NCC nằm cùng hàng 2. Thay đổi này dùng chung cho Create, Edit và View (`GrrGeneral` khi có `source`). Layout ĐNNK không đổi. Screenshots: 77 (Edit), 78 (View), 83 (Create), mỗi màn chụp ở 1366 và 2560.

**GR14 — Common Document Save & Dirty State** (`COMMON-DOC-SAVE-001` trong FRONTEND, GR-WF-02a trong 03).

- **Nguyên nhân gốc.** PNK không có chỗ lưu người xử lý dự kiến; người xử lý chỉ được gửi lên khi Gửi. Dirty state chỉ tính chi tiết hàng và hồ sơ, không tính người xử lý. Ghi chú INV2.7 trước đó đã giả định sai rằng người xử lý được "chọn khi Gửi" như PO/ĐNNK.
- **Sửa.**
  - Migration `GrDraftAssignees` thêm `draft_reviewer_id` / `draft_approver_id`.
  - Khi Lưu (Create/PATCH details), người xử lý được lưu theo quy ước: không gửi = giữ nguyên; `null` = xoá. Chỉ giá trị thay đổi mới bị kiểm tra ứng viên.
  - Gửi ghi lại cặp đã gửi vào hai cột `draft_*`.
  - Web: `formDirty` = chi tiết + hồ sơ + người xử lý, áp dụng cho nút Lưu, guard rời trang/Hủy bỏ và `beforeunload`. Sau khi lưu, form đồng bộ lại từ version mới.
- **Khảo sát.**
  - PR (mẫu chuẩn) và HĐ: đã đúng.
  - PO và ĐNNK: dirty state có tính người duyệt nhưng Lưu Nháp không lưu người duyệt. Ghi Gap B23, chưa sửa trong checkpoint này.
- **Kiểm chứng.**
  - API `inbound.int.spec`: 65/65 pass, gồm test GR-WF-02a mới (lưu không/một phần/đủ người xử lý, xoá, người không hợp lệ bị từ chối và không thay đổi dữ liệu, không sinh node/notification, Gửi lưu cặp người xử lý).
  - Web `gr.test`: 7/7 pass, gồm 2 test GR14.
  - Typecheck API/Web, web build và `git diff --check` đều pass.
- **Browser self-review trên Test DB (GR-2026-000001).**
  - Chỉ chọn người xem xét → Lưu enable. Chuyển tab vẫn giữ giá trị (79). Lưu → DB lưu (2, NULL), 0 node, 0 notification.
  - Mở lại → đã khôi phục. Lưu đủ người xử lý → mở lại đúng (80).
  - Xoá người xem xét → Lưu enable; Hủy bỏ → hộp thoại "Bỏ thay đổi chưa lưu?" (81). Lưu → (NULL, 2), không sinh workflow.
  - Chọn lại người xem xét nhưng chưa Lưu, rồi Gửi → Chờ xem xét, `draft_*` = (2, 2), 2 node, 1 notification (82).

**UAT-SN** (chỉ đọc, kiểm tra trước khi chạy jest làm reset Test DB). PNK GR-2026-000004 từ GRR-2026-000007, kho HCM, Đã duyệt.

| Chi tiết | Hàng | SN | Vị trí | Bảo hành |
|---|---|---|---|---|
| 9 | VT-AX5400 | SNAX54001 | A-01 | 11/12/2026–03/01/2027 |
| 10 | VT-AX5400 | SNAX54002 | A-02 | 11/12/2026–03/01/2027 |
| 11 | VT-AX5400 | SNAX54003 | A-02 | NULL |
| 12 | VT-CAT6-305 ×5 | — | A-02 | NULL |

- `inventory_serials` 1–3: IN_STOCK tại HCM, liên kết chi tiết 9/10/11. Không trùng SN trên toàn hệ thống.
- `inventory_lots`: 2 (AX5400, nhận 3 / tồn 3) và 3 (CAT6, nhận 5 / tồn 5).
- `inventory_transactions`: IN 3 và IN 5, nguồn GR. `inventory_serial_transactions`: 3 dòng IN.
- Lot và serial không có cột vị trí/bảo hành. Thông tin này nằm ở `goods_receipt_details`, truy qua id chi tiết, đúng với §5b của 03.
- Tra cứu và truy vết SN đã có trong lộ trình (INV3.3/INV3.4, Gap B16), không tạo backlog trùng. Không xây màn hình tra cứu SN.

**§5 Business Rules.** GR-DET-01..06 đã đúng: SN bắt buộc ở Xem xét/Duyệt; vị trí và bảo hành tuỳ chọn; NULL giữ nguyên NULL. Code và dữ liệu khớp, không sửa.

**§6 Định hướng quản lý tồn kho sau nhập.** Đã ghi vào 03 §5b INV-CUR-01..03 và Gap B24. Chưa implement.

**Dữ liệu Test DB sau kiểm chứng.** Jest đã reset Test DB, nên dữ liệu UAT được dựng lại bằng `seed:test-fixture` + `seed:grr-uat`, mật khẩu vai trò, vị trí A-01/A-02 tại HCM, và duyệt GRR-2/GRR-4. GRR-2026-000007 cùng PNK GR-2026-000004 của BA không còn. Bằng chứng UAT-SN ở trên đã ghi lại trước khi reset.

## 15. BA Acceptance & đóng checkpoint (11/12/2026)

BA xác nhận **PASS** toàn bộ INV2.7, gồm GR13, GR14 và UAT-SN. Không có rework và không mở rộng phạm vi. UAT không chạy lại.

- **UAT-SN.** Bằng chứng ở §14 (bảng chi tiết GR-2026-000004, serial, lot, giao dịch) được ghi trước khi jest reset Test DB. Đây là bản lưu chính thức.
- **Backlog giữ nguyên phạm vi và trạng thái** ([Gap Analysis](inv0-inventory-discovery.md)):
  - B16: lịch sử và truy vết SN, FIX WITH INVENTORY (INV3).
  - B20: Thu hồi PNK đã duyệt và tác động tồn kho, Open.
  - B23: PO/ĐNNK chưa lưu người duyệt dự kiến, Open, chưa bắt đầu.
  - B24: quản lý thông tin hiện tại sau nhập, Open.
- **Migration mới trong INV2.7** (theo thứ tự trong `data-source.ts`):

  | Migration | Nội dung | Dữ liệu hiện có |
  |---|---|---|
  | `GrCommonWorkflow1736208000000` | Workflow PNK hai bước (node, notification, trạng thái/round) | Preflight M6: dừng nếu còn PNK đang chờ duyệt theo mô hình cũ |
  | `StorageLocations1736294400000` | Danh mục vị trí lưu; vị trí và bảo hành trên chi tiết PNK | Cột mới nullable; dữ liệu cũ giữ NULL |
  | `GrDraftAssignees1736380800000` | `goods_receipts.draft_reviewer_id/draft_approver_id` (GR-WF-02a) | Cột nullable, FK `users`, không backfill: PNK hiện có nhận NULL (chưa chọn người xử lý). `down` xoá hai cột |

- **Hướng dẫn khi triển khai.** Sao lưu DB, deploy bản build, rồi chạy `migration:run:prod` (`node dist/database/migrate.js`). Script áp dụng lần lượt cả 3 migration trong một lần chạy và in tên migration đã áp dụng. Không cần seed hay backfill. Nếu cần rollback, chạy `migration:revert` lần lượt từ `GrDraftAssignees` ngược về.
- **Trạng thái môi trường lúc đóng** (chỉ đọc bảng `migrations`):
  - Test DB: đã áp dụng cả 3.
  - Dev DB: chưa áp dụng migration nào trong 3 migration trên.
  - Prod: chưa triển khai, chưa áp dụng.
  - Agent không tác động Dev DB hay Prod.
- **Không thuộc phạm vi commit.** `docs/runbooks/prod3-execution.md` (runbook vận hành PROD3, có trước INV2.7) được để nguyên, không commit.
