# COM3.3 — Triển khai Common Action Availability

Trạng thái: **BA APPROVED — COM3 đóng** · Nhánh `feat/com3-common-action-availability` (từ `f5cf45c`, chưa commit) · Căn cứ [COM3.2](com3-2-ba-decisions-implementation-plan.md), FRONTEND COMMON-DOC-FOOTER-001 / COMMON-ACTION-STYLE-001 / COMMON-ACTION-AVAIL-001 / ROW-ACTION-001.

## Kết quả theo finding

| Finding | Kết quả |
|---|---|
| C3-01 footer View thiếu điều hướng | `DocumentFooter` 4 slot; View có Quay lại ở 7 chứng từ |
| C3-02 PR/HĐ thiếu Hủy bỏ | Create/Edit có Hủy bỏ (qua dirty guard) |
| C3-03/04 thứ tự, nút chính | navigation → leave → compose → workflow; Hủy bỏ neutral (BA-C3-10), Thu hồi warning |
| C3-05 ẩn/disabled | ĐNXK Thu hồi/Hoàn thành disabled + tooltip từ `recallBlockedReason` / `completeBlockedReason` |
| C3-06/07 availability ở client | PR/PO/ĐNNK/ĐNXK/PXK/HĐ dùng `canCancel`/`canRecall` từ backend; List và Detail dùng chung hàm (`leaveFlags`, `girLeaveFlags`, `giLeaveFlags`, `cancelBlockReason`) |
| C3-08 PXK Edit | mở thẳng Edit khi `canEdit`, ngược lại View (BA-C3-05) |
| C3-09 list PR/HĐ | List PR: cột Thao tác (Xem · Thu hồi · Hủy), Trạng thái sau Mã; List HĐ: Xem · Tạo ĐNXK (`canCreateGir` qua `GET /gir-source-contracts?ids=`, set-based, BA-C3-09) · Hủy, Trạng thái không sticky |
| C3-10 List PXK | Thu hồi/Hủy qua `useListLeaveAction` |
| C3-11 / B22 | Hủy PR luôn cần lý do (DTO 400, workflow 422 `REASON_REQUIRED`) |

## Thay đổi Common/API
- Web: `DocumentFooter` (mới), `ActionButton` (`back`, `recall`; `cancel` neutral), `RowActionMenu` (`warning`), `DocActionDialog` (bỏ prop `approved`, mọi Hủy cần lý do), `useListLeaveAction` (`pr`, `gi`).
- API: cờ availability trên list/detail PR, ĐNXK, PXK, HĐ; route `GET /gir-source-contracts` (GIR.CREATE, ≤100 id); `PrCancelDto.reason` bắt buộc. Không migration, không permission mới.

## Verification

### Automated (VERIFY-001, targeted)
- API integration (DB test cô lập): procurement + pr-scope 54/54; outbound + sales-contract + public-demo 140/140. API/Web tsc PASS.
- Web targeted (procurement, outbound, sales-contracts, workflow, shared, architecture): 179/179 PASS. Test mới: List PR Thu hồi/Hủy + lý do bắt buộc; `DocumentFooter` thứ tự nhóm và semantic style; List HĐ Tạo ĐNXK theo backend và đọc lại khi Làm mới. `git diff --check` PASS.
- Sau khi bỏ `submitOnOpen`: outbound web 25/25 PASS.

### Browser 1366×768 (`docs/screenshots/com3-3/`)
Môi trường Test riêng: API :3175, Web :5275, PostgreSQL Test `mini-erp-com3-api-test` (127.0.0.1:55465), storage hồ sơ trong thư mục tạm. Dữ liệu: `seed:test-fixture`, `seed:demo`, cộng ĐNXK/PXK/PR tạo qua API bằng fixture user Test (`pm`, `warehouse`, `warehouse-staff`; `warehouse` được thêm vào nhóm ứng viên GIR_APPROVE/GI_APPROVE của Test). Dev không bị đụng tới.

| Rủi ro | Kết quả | Ảnh |
|---|---|---|
| Footer Create/Edit: Hủy bỏ → Hủy chứng từ → Lưu → Gửi duyệt, một nút contained | PASS (ĐNXK, PR, PXK, HĐ Create) | pm-04, pm-10, pm-18, ws-03, sa-02 |
| View luôn có Quay lại, kể cả read-only | PASS (ĐNXK, PR, PNK, ĐNNK, HĐ, PXK) | pm-05…09, wh-04…06, sa-01, ws-08 |
| Disabled + lý do backend | PASS: Thu hồi ĐNXK (tooltip), Xác nhận hoàn thành, Hủy hợp đồng | pm-06, pm-12, wh-07, sa-01 |
| Workflow người duyệt PXK: Quay lại · Từ chối · Duyệt | PASS | wh-01 |
| PXK Nháp mở thẳng Edit; dirty guard khi Hủy bỏ | PASS | ws-03, ws-05 |
| List HĐ/PR/ĐNXK/PXK: Trạng thái sau Mã, cột Thao tác dính phải, menu theo cờ | PASS | pm-01, pm-02, pm-03, ws-01, ws-02, ws-09, pm-13, pm-16, pm-19 |
| Tạo ĐNXK: ẩn khi HĐ hết quota, hiện khi còn; mở picker dòng PR | PASS | pm-11, pm-15, pm-17 |
| Tạo ĐNXK khi filter/phân trang/Làm mới | Filter/phân trang: query theo ids trang mới. **Lỗi đã sửa**: Làm mới không đọc lại availability khi ids không đổi → nay refetch | pm-15 |
| Thu hồi/Hủy từ List (dialog, kết quả) | PASS | pm-14, pm-16 |
| B22: Hủy PR khi lý do trống/khoảng trắng → nút xác nhận disabled | PASS | pm-20 |
| BA-C3-10 dialog Danh mục: Hủy bỏ neutral, Lưu giữ mặc định | PASS (Khách hàng, Nhà cung cấp) | cat-01, cat-03 |

### PXK 3.000 SN
Phương pháp INV5.4: mock HTTP `available-serials` 3.000 SN trên PXK Nháp thật (GI-2026-000001), cùng API/DB Test, Chromium 1366×768, Vite dev, 5 lượt, trung vị. Baseline đo cùng điều kiện trên worktree tạm `main` f5cf45c (đã gỡ).

| Chỉ số | Baseline f5cf45c | COM3.3 |
|---|---|---|
| Mở PXK Nháp từ List → editor sẵn sàng | 598 ms (gồm bấm Sửa) | 538 ms |
| Request khi mở | 15 | 15 |
| Mở tab → SN đầu tiên | 485 ms | 442 ms |
| Tìm SN cuối | 174 ms | 182 ms |
| Chọn thêm SN | 102 ms | 107 ms |

Không hồi quy. Toàn vẹn phân bổ: chọn SN thật → Lưu (204) → tải lại vẫn giữ đúng SN. Số tuyệt đối khác INV5.4 (191/98/125 ms) vì khác máy/thời điểm; so sánh dựa trên baseline cùng điều kiện.

### Independent review (subagent, Visual/UX/Implementation)
- Dialog bắt buộc lý do mọi Hủy: **không phải lỗi** — trên `main` Hủy PO/ĐNNK/PNK/ĐNXK/PXK và Hủy từ List đều đã bắt buộc lý do; COM3 chỉ thêm PR (BA-C3-07).
- "Còn được đề nghị = 0" ở ĐNXK Nháp: đúng dữ liệu (quota HĐ đã hết bởi phiếu khác), `excludeGirId` đã trừ chính phiếu.
- Đã sửa: xóa i18n `doc.cancelHint`, bỏ wrapper `GirService.prLineUsage`, bổ sung test web.
- Giữ nguyên (ngoài phạm vi COM3): Gửi duyệt disabled/enabled khác nhau giữa PXK và ĐNXK theo FE-VALIDATION hiện có.

### Hạn chế
- PO/ĐNNK/PNK Create/Edit chưa chụp trên trình duyệt: chứng từ seed thuộc `admin` (mật khẩu là secret Test), chỉ kiểm View; footer Edit các màn này được phủ bởi test web hiện có. BA UAT trên Dev bằng admin.
- Integration API không chạy lại sau khi bỏ wrapper `prLineUsage` (chỉ tsc) để giữ dữ liệu Test cho UAT.
## Môi trường cho BA UAT
- Dev: DB đã migrate (không reset), API :3100, Web :5180.
- Test COM3 (API :3175, Web :5275, container `mini-erp-com3-api-test`): đã dừng sau khi BA đóng COM3.

## Final review (BA, 4 điểm)

BA chấp nhận browser evidence của agent thay BA UAT thủ công.

| # | Điểm | Kết quả | Căn cứ |
|---|---|---|---|
| 1 | PXK Gửi duyệt giữa các tab, khi chưa đủ SN | **NOT A DEFECT** | Gửi duyệt bật ở mọi tab; bấm khi thiếu SN → chuyển tab Chi tiết hàng xuất kho, báo lỗi dòng + "Đến dòng chưa đủ" (FE-VALIDATION-001, COM1). Disabled chỉ khi đang xử lý/tải người duyệt — logic giống `main`; ws-03 chụp lúc đang tải. Ảnh final-01 |
| 2 | ĐNXK Xác nhận hoàn thành xuất disabled | **PASS** | API `canComplete=true`, `completeBlockedReason=GIR_HAS_OPEN_GOODS_ISSUES`; nút disabled, tooltip hiện cả khi hover và focus bàn phím (BA-C3-04, COMMON-ACTION-AVAIL-001). Ảnh final-02 |
| 3 | PXK 3.000 SN: phân trang và footer | **NOT A COM3 DEFECT — tồn tại từ INV5.4, cần BA quyết định** | Ban đầu vùng main cao hơn khung 47 px, footer sticky che một phần thanh phân trang bảng SN; cuộn trang thì phân trang hiện đủ và thao tác được (26–50 trên 3001). Nguyên nhân: `maxHeight` cố định ở `GiStockPickers`/`GiAllocationWorkspace` (INV5.4), không đổi trong COM3; lệch FRONTEND "Layout và cuộn" (fill page, không đặt cứng chiều cao bảng). Sửa đúng cần đưa bảng vào chuỗi `data-fill-grow` — refactor ngoài phạm vi COM3. Ảnh final-03 |
| 4 | Label Lưu / Lưu nháp | **NOT A DEFECT với chuẩn hiện hành — đề xuất BA quyết định** | Footer: PO, ĐNNK, PNK, ĐNXK, PXK "Lưu"; PR, HĐ "Lưu nháp" (đã nghiệm thu ở phase trước). Canonical (COMMON-DOC-FOOTER-001, COMMON-DOC-SAVE-001) dùng thuật ngữ "Lưu" nhưng không quy định text nút. Đề xuất thống nhất "Lưu" nếu BA chốt |

Không có thay đổi code trong final review; không cần chạy lại test.

## Acceptance COM3

| AC | Kết quả | Bằng chứng |
|---|---|---|
| C3-AC01 Hủy bỏ/Quay lại | PASS | pm-04/05/08/09/10/18, ws-03/08, wh-04…06, sa-01/02 |
| C3-AC02 Dirty guard | PASS | ws-05; test PR list dialog |
| C3-AC03 Thứ tự, tối đa một contained | PASS | ảnh footer; test `DocumentFooter` |
| C3-AC04 Màu/variant | PASS | ảnh footer, menu dòng, cat-01/03; test style |
| C3-AC05 Ẩn khi không áp dụng | PASS | menu dòng theo cờ (pm-11, pm-19, ws-02) |
| C3-AC06 Disabled + lý do | PASS | pm-12, final-02, sa-01 |
| C3-AC07 Cờ List = Detail, context cũ 409 | PASS | API int (A06 parity, PR18, outbound) |
| C3-AC08 B22 lý do Hủy PR | PASS | API int 400/422; pm-20; test web |
| C3-AC09 List HĐ | PASS | pm-01, pm-11, pm-15, pm-17 |
| C3-AC10 List PR/PXK | PASS | pm-02, pm-19, ws-01/02/09; test web |
| C3-AC11 PXK mở Edit | PASS | ws-03 |
| C3-AC12 Tạo ĐNXK theo BA-C3-09 | PASS | pm-11 (hết quota), pm-15 (còn); API int; test Làm mới |
| C3-AC13 Dialog Admin/Danh mục | PASS | cat-01, cat-03 |

BA-C3-01…11: đáp ứng. **BA APPROVED đóng COM3**: chấp nhận C3-AC01…13, BA-C3-01…11 và browser evidence thay BA UAT thủ công; không còn blocker. Hai follow-up (layout bảng SN PXK, label Lưu) BA duyệt cho checkpoint Pre-PROD UI Follow-up riêng — xem Gap Analysis.
