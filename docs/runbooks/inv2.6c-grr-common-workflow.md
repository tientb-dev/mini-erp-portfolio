# INV2.6c: GRR theo Common Document, workflow, giữ số lượng và tiến độ PO — CLOSED, BA ACCEPTED

Trạng thái: **CLOSED — BA Acceptance: PASS** (10/12/2026), gồm follow-up R01–R08 và Final BA Follow-up (§2b). BA chấp nhận rủi ro và gap đã báo cáo (§2b, §3a); gap chuyển tiếp: INV2.6d, INV2.7 (PNK, breadcrumb B03), áp dụng COMMON-DOC-REF-001 cho GIR/PXK.
Ngoài phạm vi: M2d, INV2.6d, INV2.7, Dev/Prod DB.

## 1. Đã triển khai

| Hạng mục | Nội dung | Vị trí |
|---|---|---|
| Migration | Thêm `approval_round`, `grr_workflow_nodes`, `grr_notifications`; thêm quyền `GRR.REASSIGN` (A/C/ASSIGNED) và `GRR.DOSSIER_MANAGE` (A/C/ASSIGNED/W); M5 cấp `GRR.DOSSIER_MANAGE` CREATOR cho vai trò mặc định có `GRR.CREATE`. Preflight chặn khi còn GRR `WAITING_FOR_APPROVE`; GRR APPROVED giữ round 0. Down bị chặn khi `approval_round > 0`. | `1736035200000-GrrCommonWorkflow.ts` |
| Workflow | Round/node/task theo PO: gửi duyệt, duyệt, từ chối, thu hồi, hủy, phân công lại. Ứng viên lấy từ nhóm `GRR_APPROVE` theo chi nhánh của kho, không fallback; người tạo không được là ứng viên. Mọi hành động trừ duyệt đều bắt buộc lý do. Không thu hồi/hủy được GRR khi còn GR chưa hủy (`HAS_ACTIVE_CHILD_DOCUMENTS`). | `grr-workflow.ts` |
| Service/API | `GrrService` tách khỏi `InboundService`, gồm: nguồn PO (`source-purchase-orders` — đã bỏ ở INV2.7, thay bằng `/purchase-orders/list?eligibleFor=GRR`), `lines-available-for-grr`, `purchase-orders/:id/receipts`, ứng viên, hồ sơ, ghi chú, lịch sử, thông báo (`/grr-notifications`). Khi sửa được đổi kho (GRR-WF-03). | `grr.service.ts`, `inbound.controller.ts` |
| Giữ số lượng | GRR-LIMIT-01: mọi GRR chưa Hủy đều giữ số lượng; kiểm tra bằng `FOR UPDATE` trên dòng PO. | `grr.service.ts` |
| Tiến độ PO | Chi tiết PO trả thêm `holdingQuantity` (Đang giữ chưa nhập) và `remainingToRequest` (Còn được lập), tính khi đọc (03 §2c). | `procurement.service.ts` |
| Web | Trang chọn PO nguồn `/goods-receipt-request-sources` (phân trang server, lọc NCC, action dòng "Tạo ĐNNK"). Danh sách GRR phân trang server, lọc trạng thái/kho/chờ tôi duyệt. Màn Create/Edit/View riêng theo Common Document (`DocDetailView` + `GrrPageEditor`): kho tại header (đổi kho thì xóa người duyệt), lưới dòng mặc định Còn được lập (giảm/bỏ dòng, khôi phục dòng đã bỏ), Lưu / Lưu & Gửi duyệt, breadcrumb B03 (Kho vận / Đề nghị nhập kho / số). PO `DONE` có tab "Nhập kho" và 2 cột tiến độ. Đã xóa `CreateGrrDialog`/`SourceLines` legacy. | `GrrPages.tsx`, `DocDetailView.tsx`, `PurchaseDocPages.tsx`, `routes.ts`, `PoLineGrid.tsx` |
| Fixture B11 | Fixture tiếng Việt cho Test DB: chi nhánh/kho `HN-UAT`, sản phẩm, NCC, 2 PO `DONE`, GRR ở Nháp/Chờ duyệt/Bị từ chối/Đã duyệt; tài khoản vai trò `purchaser`/`warehouse`/`approver`. Chỉ chạy trên Test DB. | `seed-grr-uat.ts` (`npm run seed:grr-uat`) |
| Scope `poReceipts` | Bỏ lọc scope lặp; dùng lại `grSource()` (chuyển từ `inbound.service.ts`). | `grr.service.ts` |

## 2. Đối ứng BA review (final follow-up)

| Mã | Kết quả | Root cause / xử lý |
|---|---|---|
| R01 | Đã sửa | Phân bổ lại cột ở 1366/2560: mã chứng từ luôn đủ; Nhà cung cấp, Kho, Người tạo/duyệt/đặt hàng nhận phần dư (flex); lưới dòng ĐNNK thu cột số để nhường Tên hàng; header không bị cắt. |
| R02 | Giữ nguyên, đúng chuẩn | Lưới hàng hóa nằm dưới mọi tab giống PR/PO đã nghiệm thu (FRONTEND: "Document Grid hàng hóa tiếp tục nằm dưới tab"). Đã đối chiếu trực tiếp PO-2026-000001. |
| R03 | Đã sửa | (1) Vai trò người tạo trống: API chi tiết ĐNNK thiếu `creatorRole` → thêm theo `GRR.CREATE` như PO. (2) Mã PR mất liên kết: dòng thiếu `prId` → thêm ở chi tiết và nguồn PO. Mã PR hiện "—" khi người xem không đọc được PR là **đúng scope** (không mở rộng quyền). (3) Số HĐ NCC trống khi Sửa: editor chỉ lấy từ nguồn PO → fallback về chi tiết. (4) Kho: thống nhất `mã · tên` trên danh sách, bộ lọc, form, View, tab PO. |
| R04 | Đã sửa | PO có breadcrumb Mua hàng / Đơn đặt hàng (PO) / số; ĐNNK Kho vận / Đề nghị nhập kho / số. Mục giữa giữ tham số danh sách; khi Tạo mới thì về danh sách. Danh sách ĐNNK bỏ breadcrumb cho giống danh sách PR/PO. |
| R05 | Đã sửa | Tooltip công thức ở header 4 cột nhập kho của PO (theo 03 §2c), `describeChild` để giữ tên cột cho trình đọc màn hình. Không thêm cột. |
| R06 | Đã sửa | Tab Phiếu nhập kho trên ĐNNK: API trước đây trả mọi PNK con, không lọc `GR.VIEW` → lọc theo scope (dùng lại `grSource`); mã PNK là liên kết; tab ẩn khi không có `GR.VIEW` và khi ĐNNK chưa duyệt, chưa có PNK. Tab Nhập kho trên PO: nhóm không có quyền đọc thì ẩn thay vì "Chưa có"; empty state cụ thể; chip trạng thái cùng độ rộng để cột kho thẳng hàng. |
| R07 | Đã sửa | Footer theo COMMON-DOC-FOOTER-001: Hủy bỏ → Hủy chứng từ → Lưu → **Gửi duyệt** (bỏ "Lưu & Gửi duyệt"). Làm mới trên Source PO xóa bộ lọc và tải lại như PO/danh sách ĐNNK; nút chỉ khóa trong lúc đang tải. |
| R08 | Đã dọn | Xóa ảnh dialog legacy và ảnh chụp trước khi sửa (nhãn nút cũ, thiếu vai trò/liên kết). |

## 2b. Final BA Follow-up (tình trạng nhập kho, Common Document Reference, 403)

| Hạng mục | Kết quả |
|---|---|
| Tình trạng nhập kho PO | 03 CT12: Chưa nhập / Nhập một phần / Đã nhập đủ theo **dòng và PO**, chỉ từ số lượng thực nhập (`received_quantity`), độc lập ĐNNK đang giữ/đã duyệt, Thu hồi PNK lùi lại. PO View hiện ở Thông tin chung (khi Hoàn tất) và cột cuối lưới dòng; PO List giữ cột + lọc server. Test I-PG-04/05. |
| Tab Nhập kho PO | Bảng `DataTable` theo mẫu `ScPrsTab`: Số GRR (link), Kho, Người tạo, Ngày tạo, Trạng thái, PNK hiện hành (link), Trạng thái PNK; chỉ ĐNNK người xem đọc được. |
| ĐNNK | Bỏ tab "Phiếu nhập kho"; PNK hiện hành (không Hủy) là trường tham chiếu trong Thông tin chung. Giữ ràng buộc một PNK không Hủy/ĐNNK, lịch sử và chặn Thu hồi/Hủy. |
| COMMON-DOC-REF-001 | Mã HĐ (PR View/Edit, cột danh sách PR), PR (dòng PO/ĐNNK, nguồn PO), PO và PNK (ĐNNK) **luôn** là link; "—" chỉ khi không có nguồn. Màn đích kiểm VIEW + scope, hiện trang 403 dùng chung. Chi tiết dòng HĐ/PR vẫn ẩn theo quyền nguồn. |
| 403 ngoài scope | `assertCanRead`: thiếu VIEW hoặc ngoài scope → 403; id không tồn tại → 404; API nguồn khi tạo giữ 404 (04). Các test cũ "ngoài scope 404" chuyển 403. |
| UI/UX | Tooltip header tiến độ: một tooltip (nhãn + giải thích), không chồng tooltip cắt chữ. Vai trò người tạo hiện ở Create ĐNNK. Cột "Vòng" lịch sử: bản ghi Sửa (EDIT) của PO/ĐNNK ghi vòng hiện hành như PR. |

## 3. Kiểm thử (chỉ trên Test DB `mini_erp_test`)

- **Final follow-up:** API **38/38 suite, 465/465 test**; web **34 file, 270/270**; build, typecheck API/web OK; `git diff --check` sạch. Ảnh mới: PO View tình trạng nhập kho (25, 1366), tab Nhập kho PO (26, 1366), ĐNNK View có PNK trong Thông tin chung (27, 1366), lưới dòng PO + tooltip đơn (28, 2560).

- API `npx jest --runInBand`: **38/38 suite, 464/464 test xanh**. Test mới: R03/R06 (vai trò người tạo, `prId`, PNK theo scope, PNK không đọc được vẫn chặn Thu hồi), I-CD-06; I-GRR-03 ghi rõ I-CD-03/10.
- Web: `vitest` 34 file, 268/268 xanh; `npm run build` OK; API `tsc --noEmit` OK; `git diff --check` sạch.
- I-CD đối chiếu: I-CD-03/10 → test I-GRR-03 (kho chi nhánh không có ứng viên: danh sách rỗng, gửi bị chặn 422, lưu nháp được); I-CD-06 → test mới; I-CD-05 → tái sử dụng `loadCandidateAccess` chung (kiểm `GRR.VIEW` scope) đã test ở `branch-workflow-candidates.int.spec.ts` và ứng viên PO; không viết trùng.
- Trình duyệt (fixture B11; `purchaser` lập/thu hồi, `warehouse` duyệt/từ chối), ảnh `docs/screenshots/inv2.6c/`:
  - 1366×768: danh sách (01), chọn PO nguồn (02), tạo + validation kho (03), bắt buộc người duyệt (04), người duyệt xem (08), dialog duyệt (09), (11, 12 thay bằng 28, 26 ở follow-up cuối), sửa đổi kho → xóa người duyệt (16), lịch sử (17), dialog từ chối (18), đã từ chối (19), ghi chú (20), hồ sơ (21), dialog thu hồi (22).
  - 2560×1440: tiến độ PO (13), xem ĐNNK (14), danh sách (15), tạo (23), chọn PO nguồn (24).
  - Phân công lại đã kiểm bằng test API I-GRR-06/09; trên trình duyệt chưa có ĐNNK Chờ duyệt có ứng viên thứ hai trong fixture.

## 3a. Gap còn lại

1. Fixture B11 chưa có ứng viên `GRR_APPROVE` thứ hai tại HCM nên chưa demo Phân công lại trên trình duyệt (đã có test API).
2. PNK (INV2.7) chưa có breadcrumb B03.
4. GIR/PXK (outbound) chưa áp dụng COMMON-DOC-REF-001 (ngoài phạm vi HĐ/PR/PO/ĐNNK của follow-up này).
3. `graphify-out/` không commit.

## 4. Quyết định BA (follow-up INV2.6c)

- **BA01**: Chấp nhận bắt buộc lý do khi hủy GRR, kể cả Nháp, theo Common Document.
- **BA02**: Chấp nhận M5 bổ sung `GRR.DOSSIER_MANAGE` CREATOR cho vai trò mặc định đang có `GRR.CREATE`, bao gồm `WAREHOUSE_MANAGER` legacy.
- **BA03**: Chấp nhận migration guard và GRR APPROVED legacy round 0. Giữ nguyên preflight INV1: nếu PROD có GRR/GR ngoài dự kiến thì dừng và báo BA, không tự xử lý chứng từ.
