# INV5.6 — Outbound Integration, UAT & Production Readiness

**Trạng thái:** **BA ĐÃ NGHIỆM THU** (15/12/2026): Re-UAT-01/02 PASS, UAT-F03 PASS, UAT-03 E2E PASS 9/9, OUT-GI-02a APPROVED. Nghiệm thu nghiệp vụ **không** đồng nghĩa với PR/CI/merge: PR INV5.6 chờ CI và BA merge; chưa deploy. Triển khai Prod vẫn phải qua gate D4 (xác nhận image, lịch sử migration, dữ liệu và cấu hình Prod thực tế — PROD2 §5). Roadmap: [INV5.1 §6](inv5.1-outbound-specification.md#6-roadmap).

## 1. Baseline

- `main` = `origin/main` = `adceafc` (PR #69). CI main PASS (run 49474387994). INV5.5 CLOSED · BA PASS.
- Không đổi schema, migration, permission catalog hay grant mặc định. `docs/runbooks/prod3-execution.md` (file riêng, untracked) giữ nguyên.

## 2. F06/F07 (chuyển từ INV5.5)

| Mục | Triển khai |
|---|---|
| F06 — bộ đếm SN | Một giá trị `validAllocated` dùng chung cho tiến độ (Hoàn tất n/m), cột Đã chọn/cần, giá trị dự kiến, kiểm Gửi duyệt. Placeholder picker `SN (x/y)` và giới hạn chọn chỉ đếm SN còn khả dụng, nên chọn được SN thay thế trước khi bỏ SN lỗi. SN lỗi vẫn giữ tick + icon đỏ (COMMON-STABLE-SELECTION-001 giữ nguyên). View Nháp/Bị từ chối đếm cùng quy tắc. |
| F07 — lô không khả dụng | API chi tiết PXK Nháp/Bị từ chối trả `availableQuantity` và `unavailable` cho từng lô đã chọn (`còn trống < số đã chọn`). Định giá dự kiến bỏ dòng có lô như vậy (giống SN F03). Editor khởi tạo khả dụng lô từ chi tiết nên tiến độ/giá trị đúng ngay cả khi chưa mở picker; lô thiếu không tính vào phân bổ hợp lệ, không bị xóa, có icon đỏ + ô số lượng báo lỗi. Gửi duyệt: "Dòng n · PN: lô GR-… không còn đủ số lượng khả dụng ở kho này. Điều chỉnh số lượng hoặc chọn lô khác.", focus đúng dòng. |
| Backend là nguồn xác thực cuối | `InventoryFacade.reserve` gắn `fieldIssue { index, field: allocation }` cho `INSUFFICIENT_AVAILABLE_STOCK` (theo sản phẩm và theo lô) và `SN_NOT_AVAILABLE`. Editor nhận lỗi → refetch lô/SN của dòng, đánh dấu, báo đúng dòng. Không đổi nghiệp vụ phân bổ, giữ chỗ, không FIFO. |

**D1 (đã triển khai).** Lô chọn vượt khả dụng chặn cả Lưu lẫn Gửi duyệt, như SN (03 OUT-GI-04a). Backend `writeLots` khóa `FOR SHARE` các lô, so `tồn − giữ chỗ` với số chọn và trả `INSUFFICIENT_AVAILABLE_STOCK` + `fieldIssue` cho Create, Edit và Lưu kèm Gửi. Frontend đưa lô thiếu vào điều kiện Lưu, dùng chung thông báo/điều hướng F07; lựa chọn và thứ tự giữ nguyên. Không giữ chỗ khi Lưu, không FIFO, không tự giảm số lượng.

## 3. Integration E2E và đối soát

| Ca (05 §J) | Kiểm chứng | Kết quả |
|---|---|---|
| J-E2E-01, J-GI-07 | `outbound.int.spec` *INV5.6 J-E2E-01*: ĐNXK duyệt khi chưa nhập → PNK WEST 6, EAST 4 → nguồn động (trạng thái/version ĐNXK không đổi) → PXK WEST 6 + PXK EAST 4 duyệt → Hoàn thành (đủ, không lý do). Lô về 0/0, phân bổ đúng lô từng kho, giao dịch IN/OUT mỗi kho khớp, `RECONCILE_SQL` rỗng | PASS |
| J-LC-05, TRACE-04 | Cùng ca: truy vết PR → 2 PNK → ĐNXK → 2 PXK kèm phân bổ lô/kho. NV kho chỉ thuộc WEST: PXK WEST đọc được, PXK EAST chỉ mã + trạng thái; mở trực tiếp → 403 | PASS |
| J-LC-06 | *INV5.6 J-LC-06*: SN xuất từ kho thứ hai tra cứu được, gắn PXK, ĐNXK, HĐ | PASS |
| F07 API | *INV5.6 F07*: cờ lô, giá trị dự kiến null, Gửi duyệt 409 + `fieldIssue`, giữ chỗ không rò | PASS |
| Public Demo E2E | `public-demo-flow.int.spec`: chuỗi HĐ → … → PNK như INV4, thêm PM lập ĐNXK, Thủ kho duyệt, NV kho lập PXK 3/4 SN, Thủ kho duyệt PXK và Hoàn thành thiếu có lý do; tồn, giao dịch, tra cứu SN, reconcile. Chỉ tài khoản demo, không Admin | PASS |
| Còn lại J-WG/J-IN/J-GIR/J-GI/J-LC/J-AU | Đã PASS ở INV5.1a–5.5 (runbook tương ứng), không bị ảnh hưởng; full API regression PASS | PASS (tái sử dụng) |

**Public Demo — gap đã sửa.** Thủ kho demo chưa thuộc `GIR_APPROVE`/`GI_APPROVE` nên không ai duyệt được ĐNXK/PXK trên demo. `provision-demo` thêm hai nhóm cho `demo.warehouse-manager` (`GIR_APPROVE` @ Nhóm kho dự án, không suy đoán; dừng nếu chưa cấu hình; `GI_APPROVE` @ Chi nhánh mapping), cập nhật mô tả PM/Thủ kho/NV kho. Chạy lại provisioning trên môi trường đã có tài khoản chỉ thêm nhóm (tài khoản không đổi). Mô tả đổi → cập nhật `PUBLIC_DEMO_ACCOUNTS` bằng `publicDemoAccountsValue()` khi deploy.

## 4. Migration & deployment readiness

Audit: 22 migration giữa image Prod `8905623` và HEAD (21 đăng ký; `WarehouseBranchRequired` M2d chủ động không đăng ký). Không có migration mới ở INV5.6.

Diễn tập trên container cô lập `mini-erp-inv56-rehearsal` (55461), không đụng Dev/Prod:

| Bước | Kết quả |
|---|---|
| Baseline | Worktree `8905623`: 45 migration, seed, fixture, demo (HĐ, 2 PR, 2 PO, 2 ĐNNK, PNK duyệt, 3 SN, tồn HCM) |
| M0 | `pg_dump -Fc` (289 KB); restore vào DB mới → snapshot 16 chỉ số **trùng** baseline |
| W1 preflight | GIR/GI = 0; kho HCM chưa có Chi nhánh/Nhóm kho; không có chứng từ chặn |
| Upgrade HEAD | 21 migration thành công → 66/66. Số liệu nghiệp vụ không đổi; `role_permissions` 107 → 194; reconcile rỗng |
| Seed `--production` | Tạo Nhóm kho dự án `PROJECT`; user có sẵn không đổi |
| M2b/W2b + W4 | Admin qua API: tạo Chi nhánh, gán kho → PROJECT; cấu hình `GIR_APPROVE`/`GI_APPROVE` |
| Smoke trên dữ liệu legacy | ĐNXK từ HĐ legacy → duyệt → PXK (SN + lô) → duyệt → Hoàn thành; truy vết đủ SALES_CONTRACT→PR→PO→GRR→GR→GIR→GI |
| Rollback | revert `GoodsIssueViewPrice`, `GoodsIssueDescription` OK; `GoodsIssueCommonWorkflow` dừng khi đã có PXK → rollback = restore M0 (PROD2 §6) |
| Negative W3 (có GIR legacy) | Đã có trong suite (*W3 … refuses to infer a group*) — dừng, báo BA |
| Fresh install | Full API suite dựng DB sạch từ migration + seed mỗi lần chạy; `production-bootstrap` PASS |

**Thứ tự triển khai Outbound trên Prod** (bổ sung PROD2 §5): backup → `migrate.js` → `seed.js --production` → Admin: Chi nhánh cho kho (M2b), Nhóm kho cho kho (W2b), nhóm ứng viên `GIR_APPROVE`/`GI_APPROVE` → `provision-demo --apply` (dry run trước) → cập nhật `PUBLIC_DEMO_ACCOUNTS` → smoke.

**Phát hiện cần BA (D2).** Lô nhập qua ĐNNK tạo trước INV2.6d có `exchange_rate` NULL → không có đơn giá → Giá trị xuất và giá trị tồn hiển thị Chưa đầy đủ. Không tự backfill.

## 5. Verification Matrix

| Phạm vi | Kiểm chứng | Kết quả |
|---|---|---|
| Typecheck api, web; `git diff --check` | tsc --noEmit | PASS |
| API service (gi, inventory reserve) | `outbound.int.spec` 57 ca | PASS |
| Provisioning (seed-adjacent) + quyền | Full API `jest` trên PostgreSQL Test cô lập 55458 | **524/524, 39 suite PASS** |
| Public Demo | `public-demo` + `public-demo-flow` 17 ca | PASS |
| Frontend outbound | Web outbound/inventory + architecture 34 ca (thêm ca F07, mở rộng F03 cho F06) | PASS |
| UI | Chromium 1366×768, tài khoản `demo.warehouse-staff`, ảnh `docs/screenshots/inv5.6/01`–`05` | PASS |
| Migration | Diễn tập §4 | PASS |
| Full regression/build | CI của PR | Chờ PR |

Ảnh: `02` SN lỗi giữ tick + icon, `SN (1/2)` = `1/2 PCS`; `03` lô 5 > khả dụng 4, icon + ô lỗi, `0/5 PCS`; `04` Gửi duyệt báo dòng 1 SN; `05` sau khi sửa SN báo dòng 2 lô, Hoàn tất 1/2. Không sửa Common → không cần review độc lập.

## 5a. Kiểm chứng D1

| Phạm vi | Kiểm chứng | Kết quả |
|---|---|---|
| API | `outbound.int.spec` ca F07 mở rộng: Edit lô 3 > khả dụng 1 → 409 + `fieldIssue`, version không đổi; Create lô 2 > 1 → 409; Lưu thiếu nhưng hợp lệ (1/3) → 204; không giữ chỗ (reserved giữ 5); Gửi duyệt phiếu thiếu → `GI_LOT_SELECTION_MISMATCH`. Toàn suite 57/57 | PASS |
| Web | `outbound.test` F07: Lưu bị chặn, báo đúng lô, không gọi API; regression F03/F05/F06 16/16; typecheck api/web | PASS |
| Trình duyệt | UAT 1366×768, `demo.warehouse-staff`: đổi F-01 → F-03 rồi Lưu → báo dòng 2 lô GR-2026-000003, F-03 vẫn được chọn; DB không đổi (ảnh `07-d1-save-blocked-lot`) | PASS |
| D2 | Rehearsal §4: PXK lô legacy Đã duyệt, giá trị null (Chưa đầy đủ), xuất kho không bị chặn — đáp ứng quyết định, không sửa code | PASS |

Không lặp E2E, migration rehearsal, full API (chỉ đổi `GiService.writeLots`, không đổi route/quyền/migration).

## 5b. UAT-02 findings (15/12/2026)

**UAT-F01 — banner cũ.** Root cause: lỗi implementation ở `GiCreatePage`. Banner là state đặt một lần khi bấm Lưu/Gửi duyệt và chỉ xóa ở lần bấm sau, không gắn với dòng gây lỗi. SN cùng lỗi (banner F03 còn sau khi bỏ chọn SN). Không phải Common: `ValidationMessage` chỉ hiển thị. Đối ứng: mỗi thông báo theo dòng ghi nhận dòng, loại (số lượng/phân bổ), phạm vi (Lưu/Gửi duyệt) và dữ liệu dòng lúc báo; thông báo tự ẩn khi dữ liệu dòng đó đã đổi **và** hết lỗi. Lưu: hết lô/SN không khả dụng, không vượt số lượng. Gửi duyệt: thêm phân bổ đủ. Lỗi do backend báo (dữ liệu chưa đổi) và lỗi của dòng/tab khác giữ nguyên.

**UAT-F02 — "Vượt số lượng còn lại của đề nghị xuất".** Dữ liệu UAT lúc BA kiểm: dòng ĐNXK GIR-2026-000002 UAT56-CB quota 8; GI-2026-000002 Đã duyệt chiếm 4 → còn 4 (Nháp không chiếm quota, 03 §4); GI-2026-000001 dòng 5, lô 5, lô GR-2026-000003 khả dụng 4. Backend (`checkGirRemaining` khi Lưu: Σ Chờ duyệt + Đã duyệt + phiếu này) 4 + 5 = 9 > 8 → từ chối **đúng nghiệp vụ**. Phân loại:
- **Lỗi fixture**: Nháp được tạo trước khi GI-000002 dùng hết phần còn lại nên số lượng 5 không còn hợp lệ — không thể kiểm tình huống "quota đủ 5". Đã sửa fixture: HĐ/ĐNXK UAT56-CB = 9 (nhập 8), còn lại 5 cho GI-000001.
- **Lỗi implementation (frontend)**: giới hạn số lượng khi sửa là max(mặc định, số lượng đã lưu), nên số lượng đã lưu vượt quota vẫn qua kiểm tra client và chỉ bị backend chặn bằng thông báo chung. Sửa: số lượng đã lưu được giữ khi tồn giảm nhưng không vượt quota còn lại → báo ngay ở trường số lượng ("Còn được xuất …"). Backend và nghiệp vụ không đổi.

| Phạm vi | Kiểm chứng | Kết quả |
|---|---|---|
| Web | `outbound.test` ca UAT-F01/F02: lô 5>4 → Lưu báo lô; sửa lô 4 → banner ẩn; Gửi duyệt 4/5 → báo phân bổ đủ; Lưu 5/4 gửi PATCH; số lượng đã lưu 5 > quota 4 → chặn ở client. Outbound 17/17, architecture 5/5, typecheck web | PASS |
| Trình duyệt (UAT, 1366×768) | SN: chọn F-03 banner còn (F-01 vẫn chọn), bỏ F-01 → ẩn (`08-f01-sn-message-cleared`). Lô: Lưu → báo lô (`09`), sửa 4 → ẩn, 4/5 (`10`). TH1 dòng 5, lô 4/5, quota 5: Lưu thành công (`11`), Gửi duyệt bị chặn (`12`), DB version 2, chưa giữ chỗ. TH2 dòng 4, 4/4: Lưu + Gửi duyệt → Chờ duyệt, lô giữ chỗ 4 (`13`). Sau đó dựng lại fixture | PASS |

## 5c. UAT-F03 — chọn kho trước khi Lập PXK (15/12/2026)

**Root cause.** Màn Lập PXK mở khi chưa có kho: danh sách hàng phụ thuộc kho nên trống, chọn kho là một ô trong tab Thông tin chung, không có thông tin hàng theo kho để quyết định. BA chốt (phương án 1): giữ OUT-GI-01/02/03; kho chưa có tồn hiển thị nhưng khóa; tự chọn khi chỉ một kho đủ điều kiện. Ghi nhận ở OUT-GI-02a.

**Triển khai.**
- API (read-only, không migration): `GET /goods-issues/sources` thêm `includeUnstocked=true` (chỉ khi có `requestId`) — cùng truy vấn, phạm vi GIR/kho và `canAccessDraft(GI.CREATE)`, quota và tồn đúng dòng PR + Product + kho như Lập, chỉ bỏ điều kiện `available > 0`; thêm `branchName`. Một request cho mọi kho và dòng, nhóm theo kho ở client, không N+1, không cần `INVENTORY.VIEW`.
- Web: `GiWarehouseDialog` (FormDialog, RadioGroup, ScrollTable); action Tạo phiếu xuất trên danh sách ĐNXK mở dialog; Lập nhận `warehouseId` từ URL, trường Kho chỉ đọc, bỏ ô chọn kho và dirty guard đổi kho; URL thiếu kho mở dialog, URL sai kho cảnh báo trong trang và chỉ còn Hủy bỏ.
- Đổi kho khi Sửa (audit): API Sửa (`PATCH /goods-issues/:id`) không nhận kho; UI Sửa đã hiển thị Kho chỉ đọc từ trước. OUT-INV-03 chỉ kiểm kho còn thuộc Nhóm kho khi sửa/Gửi/Duyệt. Không mâu thuẫn; quy tắc "không đổi kho PXK đã lưu" trước đây chỉ có trong code, nay ghi ở OUT-GI-02a — BA xác nhận.

| Phạm vi | Kiểm chứng | Kết quả |
|---|---|---|
| API | `outbound.int.spec` J-E2E-01 mở rộng: khi chỉ kho WEST có hàng, picker trả WEST (6) và EAST (0, quota 10), sources của Lập chỉ WEST; người dùng chỉ phân công WEST không thấy EAST. Toàn suite 57/57 | PASS |
| Web | `outbound.test` UAT-F03: nhiều kho (không chọn sẵn, kho tồn 0 khóa, mở rộng nhiều kho không đổi lựa chọn, PN trùng khác dòng PR thành hai hàng, Tiếp tục → URL đúng, không gọi ghi); một kho đủ điều kiện → vào thẳng; không kho đủ điều kiện → báo, Tiếp tục khóa, Hủy bỏ không điều hướng; Lập: Kho chỉ đọc, URL thiếu kho mở dialog, URL sai kho cảnh báo. Outbound 21/21, architecture 5/5, typecheck api/web, `git diff --check`. Toàn bộ web 328/331 khi chạy song song — 3 ca ngoài phạm vi (inventory, procurement list-actions, sales-contracts) timeout, chạy riêng 33/33 PASS | PASS |
| Trình duyệt (UAT 1366×768, NV kho) | GIR-2026-000001 → popup HCM/HN, Chi nhánh, 2/2 dòng có hàng (`14`); mở rộng hai kho, chọn HN giữ nguyên, số liệu khớp DB: HCM SW 2/CB 6, HN SW 2/CB 4 (`15`); Tiếp tục → Lập kho HN chỉ đọc, mặc định SW 2, CB 4 (`18`); 7 kho × 9 dòng (dữ liệu giả lập qua route trình duyệt, không ghi DB): cuộn trong dialog, footer cố định, kho tồn 0 khóa (`16`, `17`); URL sai kho (`19`); URL thiếu kho mở popup, Hủy bỏ về danh sách ĐNXK. DB: vẫn 2 PXK, giữ chỗ không đổi | PASS |

## 5d. Refinement cuối popup Chọn kho xuất (sau nghiệm thu)

Chỉ trình bày, không đổi nghiệp vụ/API/quyền/tương tác: UI-01 cột "Khả dụng tại kho" → **Khả dụng** (không bị cắt ở 1366×768); UI-02 bỏ chiều cao cố định — popup cao theo nội dung (3 kho: 531 px), giữ giới hạn viewport, vùng cuộn và footer cố định khi nhiều dữ liệu (8 kho × 9 dòng: 704 px); UI-03 tách "ĐNXK · Nhóm kho" (đậm) và câu hướng dẫn thành hai dòng. Không sửa Common. Kiểm: outbound + architecture 26/26, typecheck web, `git diff --check`, trình duyệt 1366×768 (`20-final-few-warehouses`, `21-final-many-warehouses`, dữ liệu giả lập qua route trình duyệt, không ghi DB).

**Full web suite (trung thực):** lần chạy toàn bộ gần nhất 328/331 — 3 ca ngoài phạm vi (inventory I-IVF-03, procurement COMMON-ROW-ACTION-001, sales-contracts AO3.1 F04) timeout khi chạy song song; chạy riêng 3 file 33/33 PASS. Chưa đủ evidence để kết luận flaky; CI là nguồn xác nhận.

## 5e. BA UAT-03

UAT-03 End-to-End (J-E2E-01 + UAT-F03): **PASS 9/9** (BA, 15/12/2026).

## 6. Hướng dẫn BA UAT

Môi trường cô lập: web **http://localhost:5272**, API 3172, DB `127.0.0.1:55462` (container `mini-erp-inv56-uat`). Đăng nhập bằng **Public Demo** (chọn vai trò, không mật khẩu). Dựng lại sạch: `scratchpad/uat-build.sh` (ngoài repo).

| Ca | Vai trò | Dữ liệu | Thao tác | Kỳ vọng |
|---|---|---|---|---|
| UAT-01 F06 | Nhân viên kho | GI-2026-000001 (Nháp), GIR-2026-000002, HĐ SC-2026-000002 | Mở phiếu → Chi tiết hàng xuất kho → UAT56-SW | UAT56-F-01 đỏ, vẫn tick; `SN (1/2)`, cột 1/2, Hoàn tất 0/2; chọn F-03 rồi bỏ F-01 → 2/2 |
| UAT-02 F07 + D1 + UAT-F01/F02 | Nhân viên kho | Cùng phiếu, dòng UAT56-CB (dòng 5, lô GR-2026-000003 chọn 5 nhưng còn 4; quota ĐNXK còn 5) | (1) Sau UAT-01, bấm **Lưu** khi lô vẫn 5. (2) Sửa lô về 4. (3) Lưu. (4) Gửi duyệt. (5) Đổi số lượng dòng (Thông tin chung) về 4 → Lưu → Gửi duyệt, chọn Thủ kho | (1) Bị chặn, nêu dòng 2 và lô GR-2026-000003, SN vừa chọn giữ nguyên. (2) Thông báo tự ẩn, cột 4/5. (3) Lưu thành công (thiếu nhưng hợp lệ). (4) Bị chặn: cần phân bổ đủ 5 PCS. (5) Lưu thành công, Hoàn tất 2/2, phiếu Chờ duyệt |
| UAT-03 J-E2E-01 + UAT-F03 (BA PASS 9/9) | NV kho → Thủ kho → PM | GIR-2026-000001 (duyệt trước khi nhập), PNK GR-000001 (HCM: SW 2 SN E-01/02, CB 6), GR-000002 (HN: SW 2 SN E-03/04, CB 4) | Danh sách ĐNXK → GIR-2026-000001 → Tạo phiếu xuất → popup Chọn kho xuất (HCM, HN đều 2/2 dòng có hàng; mở rộng để đối chiếu) → chọn HCM → Tiếp tục; lặp lại chọn HN. NV kho lập PXK HCM và PXK HN, Gửi duyệt Thủ kho; Thủ kho duyệt cả hai và Hoàn thành xuất GIR-000001; PM mở ĐNXK | Hai PXK đúng kho; Hoàn thành không cần lý do; tiến độ theo kho; Tồn hiện tại/Lịch sử giao dịch/Tra cứu SN UAT56-E-03 hiện PXK HN; truy vết dòng PR đủ nhánh |

Tài khoản: Public Demo, chọn vai trò (Nhân viên kho, Thủ kho, PM…). Admin seed (`SEED_ADMIN_USERNAME`/`.env`) chỉ để quan sát. Không cần lặp các ca INV5.3–5.5 đã PASS. Fixture tách hai HĐ nên các ca không xung đột.

### Tái lập fixture (khi scratchpad bị xóa)

Môi trường: container PostgreSQL 16 riêng (`mini-erp-inv56-uat`, 127.0.0.1:55462, DB `mini_erp_test`), API build từ nhánh làm việc (`API_PORT=3172`, `CORS_ORIGIN=http://localhost:5272`, `PUBLIC_DEMO_ENABLED=true`, `PUBLIC_DEMO_ACCOUNTS=publicDemoAccountsValue()`, `PUBLIC_DEMO_LOGIN_LIMIT_PER_IP` ≥ 100), web `vite --port 5272` với `VITE_API_BASE_URL=http://localhost:3172`. Thứ tự:

1. `migration:run` (66) → `seed --fixture-users` → `test-fixture`.
2. SQL dữ liệu nền (chỉ DB UAT): org unit KD, MH, BGD, KHO, KT; chức danh NV, TP, GD; NCC/thuế suất/điều khoản thanh toán/địa điểm giao id 900001.
3. Admin qua API: vai trò DIRECTOR (như `public-demo-flow.int.spec`); Chi nhánh HN; kho HN (Chi nhánh HN, Nhóm kho PROJECT); hãng UAT56.
4. `provision-demo --apply` theo mapping của `public-demo-flow.int.spec`, trừ Thủ kho và NV kho có kho [HCM, HN]. Admin thêm Thủ kho vào GRR_APPROVE, GR_REVIEW, GI_APPROVE @ HN; Kế toán trưởng vào GR_APPROVE @ HN.
5. Bằng tài khoản demo (Mua hàng tạo sản phẩm UAT56-SW có SN, UAT56-CB không SN; Sales HĐ + PR; Trưởng Sales duyệt; Mua hàng nhận PR, lập PO; Giám đốc duyệt; Mua hàng xác nhận):
   - **SC-2026-000001** (SW 4 × 2.450.000; CB 10 × 120.000,5) → PM lập **GIR-2026-000001** (SW 4, CB 10), Thủ kho duyệt **trước khi nhập** → ĐNNK/PNK HCM **GR-2026-000001** (SW 2: UAT56-E-01/02; CB 6), HN **GR-2026-000002** (SW 2: E-03/04; CB 4); PNK do NV kho lập, Thủ kho xem xét, Kế toán trưởng duyệt.
   - **SC-2026-000002** (SW 3 × 2.615.500,75; CB 9 × 135.250) → PNK HCM **GR-2026-000003** (UAT56-F-01/02/03; CB 8, một lô) → **GIR-2026-000002** (SW 3, CB 9) duyệt. CB 9 > 8 nhập để sau GI-000002 quota còn 5 (UAT-F02).
   - NV kho lập **GI-2026-000001** Nháp (SW 2: F-01, F-02; CB 5 từ lô GR-000003), rồi **GI-2026-000002** (SW 1: F-01; CB 4) Gửi duyệt, Thủ kho duyệt.

Điều kiện kiểm khi bàn giao: GI-000001 Nháp version 1 (F-01 không khả dụng, lô 5/4 không khả dụng); lô UAT56-CB: HCM 6/0, HN 4/0, GR-000003 4/0 (tồn/giữ chỗ).

## 7. Quyết định BA (15/12/2026)

- **D1 — chặn Lưu lô vượt khả dụng.** Đã triển khai (§2, 03 OUT-GI-04a, 05 J-GI-06a).
- **D2 — giá trị legacy Chưa đầy đủ.** Không backfill, không suy đoán, không 0, không chặn xuất (03 INV-FIN-04, 05 J-AU-05a). Hành vi hiện tại đã đáp ứng; không sửa code.
- **D3 — Public Demo.** Đồng ý Thủ kho demo vào `GIR_APPROVE`/`GI_APPROVE` và mô tả mới. Khi triển khai: chạy `provision-demo` (dry run rồi `--apply`) và cập nhật `PUBLIC_DEMO_ACCOUNTS` = `publicDemoAccountsValue()`.
- **D4 — baseline Prod.** Rehearsal từ image `8905623` chỉ là baseline mô phỏng. **Deployment gate** (checkpoint chuẩn bị triển khai): xác nhận image đang chạy, lịch sử `migrations`, dữ liệu (GIR/GI, kho chưa có Chi nhánh/Nhóm kho, ĐNNK/PNK mở) và cấu hình (`PUBLIC_DEMO_*`, nhóm ứng viên) thực tế trước khi chạy W0–W4. INV5.6 không truy cập hay thay đổi Prod.

## 8. Giới hạn

- Full regression/build web chạy trên CI của PR.
- Chưa diễn tập trên bản sao dữ liệu Prod thật; thuộc deployment gate D4.
- Container diễn tập/UAT và script fixture nằm ngoài repo, xóa sau BA PASS.
