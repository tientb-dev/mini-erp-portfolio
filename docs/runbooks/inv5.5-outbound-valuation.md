# INV5.5 — Outbound Inventory Valuation

**Trạng thái:** **CLOSED · BA PASS** (15/12/2026), gồm F01–F05; F05 do BA UAT trực tiếp. Nhánh `feat/inv5.5-outbound-valuation`. Full regression chạy trên CI của PR.

## Baseline

`main` tại `3fba19f` (INV5.4, PR #67). CI của `main` PASS trước khi mở nhánh. INV5.4 đã được ghi **CLOSED · BA PASS** trong roadmap và các runbook liên quan.

## Quyết định BA

Ghi canonical tại [03 INV-FIN-04](../03-BUSINESS-RULES.md), [04 §Quyền xem giá](../04-PERMISSIONS.md#quyền-xem-giá-view_price), [05 J-AU-05](../05-ACCEPTANCE-TESTS.md) và [FRONTEND COMMON-PRICE-001](../architecture/FRONTEND.md#common-price-001).

- **A. PXK.** Nháp và Bị từ chối hiển thị giá trị dự kiến theo lô/SN đã chọn. Chờ duyệt hiển thị giá trị dự kiến theo phân bổ đã giữ chỗ. Đã duyệt hiển thị giá trị xuất kho theo phân bổ thực tế. Đã hủy không có giá trị. Phân bổ chưa đủ thì không có giá trị dòng và không có tổng chứng từ.
- **B. Inventory.** Lịch sử giao dịch hiển thị giá trị giao dịch nhập và xuất thực tế theo `INVENTORY.VIEW_PRICE`. Tồn kho giữ giá trị tồn của INV3.1. Truy vết thuộc INV5.6.
- **F01–F03 (feedback cuối).** Lập/Sửa PXK hiển thị panel và cột Giá trị dự kiến (VND), cập nhật trực tiếp, không gọi API mỗi lần nhập; tổng chỉ có khi mọi dòng phân bổ đủ. Tab Chi tiết hàng xuất kho hiển thị đơn giá lô và giá trị phân bổ (lô), đơn giá lô của SN (SN). Nhãn: Giá trị dự kiến (VND) cho Nháp/Bị từ chối/Chờ duyệt, Giá trị xuất (VND) cho Đã duyệt.
- **C. Quyền.** `GI.VIEW_PRICE` được thêm bằng migration chỉ thêm grant, cấp mặc định theo O3. Không cấp cho role tùy chỉnh hoặc DIRECTOR. Không mở rộng scope đọc. ĐNXK không có giá.

## Triển khai

| Phần | Nội dung |
|---|---|
| Migration `GoodsIssueViewPrice1737158400000` | Thêm `GI.VIEW_PRICE` (không scope, đứng sau `GI.VIEW`), cấp cho CHIEF_ACCOUNTANT, COO, PURCHASING, WAREHOUSE_MANAGER và ADMIN qua trigger catalog. Có thể chạy lại. `down` dừng khi có grant do Admin cấp. Mẫu giống `InventoryViewPrice`. |
| `GiService.valuation` | Dùng lại `InboundFacade.inventoryLotCostSql` (INV-FIN-01). Nguồn số lượng theo lô: `goods_issue_line_lots` và lô của SN trong `goods_issue_serials` khi Nháp/Bị từ chối, `goods_issue_line_allocations` khi Chờ duyệt/Đã duyệt. Chỉ làm tròn ở kết quả dòng và tổng. Chỉ trả `issueValue`, `issueValueKind`, `issueValueComplete` khi người đọc có `GI.VIEW_PRICE` và phiếu không ở trạng thái Đã hủy. |
| `GET /inventories/transactions` | Trả `transactionValue` và `canViewPrice` khi người đọc có `INVENTORY.VIEW_PRICE`. Nhập kho tính theo dòng PNK. Xuất kho tính theo các phân bổ đã xuất. Khi lọc theo lô hoặc SN, chỉ tính giá trị của lô đó. Không lọc và không sắp xếp theo giá trị. |
| Web PXK | Tab Thông tin chung dùng `DocumentFinanceLayout rows` + `DocumentFinanceRow` + `FinanceStatus`, cùng mẫu với PNK. Header chuyển sang 4/12 cột khi có panel, như `GrrGeneral`. Lưới Hàng hóa có cột Giá trị xuất (VND). |
| API lô/SN | `available-lots`, `available-serials` và lô/SN trong chi tiết PXK trả `unitCost` (chuỗi chính xác, không làm tròn) chỉ khi có `GI.VIEW_PRICE`; PXK Đã hủy không trả. |
| Web Lập/Sửa PXK | `issueValueExact`/`issueValueVnd` (`document-money.ts`, BigInt 64 chữ số thập phân, làm tròn half-up một lần). Panel + cột Giá trị dự kiến (VND); picker lô thêm Đơn giá (VND), Giá trị (VND) (header ngắn kèm tooltip); picker SN thêm Đơn giá (VND). |
| Web Lịch sử giao dịch | Dùng `priceColumn` sẵn có của `InventoryList`. Cột Giá trị (VND) có tooltip "giá trị tham khảo". |

**Đường ghi phân bổ của hàng SN (đã xác minh trước khi triển khai).** `InventoryFacade.reserve` nhóm SN đã chọn theo lô và ghi một dòng phân bổ cho mỗi lô rồi `continue`, nên dòng SN không cộng lô chọn tay. `GiService.writeLines` từ chối dòng SN có `lots`. `issue` giữ nguyên phân bổ làm vết xuất. Vì vậy mỗi SN được tính đúng một lần.

## Kiểm chứng

PostgreSQL 16 Test cô lập: `127.0.0.1:55458` (Jest) và `127.0.0.1:55459` (Chromium, bản sao Test INV5.4 tại 55457). Không migrate hay reset Dev, Prod hoặc container 55457.

| Kiểm chứng | Kết quả |
|---|---|
| `outbound.int.spec` + `price-authorization` (63 ca, gồm `unitCost` theo quyền và migration down dừng khi có grant Admin) | PASS |
| `inbound.int.spec` (79 ca), `price-authorization` + `authorization` | PASS. Đã cập nhật kỳ vọng catalog, grant mặc định và version role. |
| Web `features/outbound`, `features/inventory`, `document-money` (29 ca, gồm cập nhật trực tiếp, nhiều lô, SN, phân bổ thiếu/thừa, không có quyền) | PASS |
| Typecheck API và web, `git diff --check` | PASS |
| Migration trên bản sao dữ liệu Test INV5.4 (55459) | PASS. Cấp cho 4 role mặc định. |

Ca INV5.5 trong `outbound.int.spec`:

- Lô 1 trong nước có đơn giá 100 000,5. Lô 2 nhập khẩu 7,5 USD, tỷ giá 25 000,1, thuế NK 1 000 cho 3 đơn vị.
- Nháp chọn lô chưa đủ số lượng: `issueValue` null, Chưa đầy đủ.
- Nháp đủ lô: 475 668,666… được làm tròn thành **475 669**, dự kiến.
- Chờ duyệt: dự kiến theo phân bổ giữ chỗ. Đã duyệt: **thực tế**.
- Đối soát trên số chưa làm tròn: `giá trị tồn trước − giá trị xuất = giá trị tồn sau`.
- Lịch sử giao dịch:
  - xuất 475 669, riêng lô 2 là 375 668;
  - nhập 200 001 và 563 502;
  - người chỉ có `GI.VIEW_PRICE` không nhận `transactionValue`.
- Người chỉ có `INVENTORY.VIEW_PRICE` và người không có quyền giá: PXK không có khóa giá nào.
- Phiếu Đã hủy không có giá trị.
- ĐNXK không có trường giá với mọi người đọc.
- Hàng SN: chọn 1/2 SN thì Chưa đầy đủ, chọn 2/2 SN thì giá trị bằng 2 × đơn giá lô. Sau khi xuất, giá trị không đổi. Lịch sử theo SN có giá trị IN/OUT bằng đơn giá lô.

### Trình duyệt

Script `artifacts/evidence/inv55-browser.mjs` (thư mục evidence cục bộ, không commit). Viewport 1366×768, thêm 2560×1440 và 768×1024. Không có lỗi trang, không có phản hồi 5xx. Ảnh tại `docs/screenshots/inv5.5/`:

| Ảnh | Quan sát |
|---|---|
| `01-pnk-reference-priced` | Mẫu PNK dùng để đối chiếu |
| `02-gi-approved-actual` | Giá trị xuất kho 1.400, Theo lô thực xuất, Đầy đủ. Khớp 3 giao dịch xuất 400 + 400 + 600 trong `09`. |
| `03-gi-waiting-estimated`, `05-gi-rejected-estimated` | Dự kiến, kèm gợi ý nguồn theo trạng thái |
| `04-gi-draft-estimated` | Nháp chưa chọn lô: Chưa phân bổ đủ, chip Chưa đầy đủ, không hiển thị 0 |
| `06-gi-no-price` | Nhân viên kho: không có panel và cột. API không trả `issueValue`. |
| `07`/`08` | 2560 giữ panel tối đa như PNK. 768 xếp panel dưới vùng nghiệp vụ. |
| `09-history-priced`, `10-history-no-price` | Cột Giá trị (VND) chỉ hiện với `INVENTORY.VIEW_PRICE` |

Lỗi đã sửa trong self-review:

- Header PXK bị cắt mã ĐNXK/HĐ, Người tạo và Ngày tạo khi có panel. Đã sửa bằng span 4/12 như PNK.
- Ô giá trị trong lưới lệch dọc. Đã sửa bằng `valueFormatter`.
- Nhãn cột lịch sử quá dài đẩy cột Chứng từ nguồn ra khỏi khung ở 1366. Đã rút gọn nhãn thành Giá trị (VND) kèm tooltip.

Riêng bản sao 55459, mật khẩu `admin` được đặt bằng mật khẩu fixture để đăng nhập.

### Trình duyệt F01/F02 (UAT DB 55460, 1366 và 2560)

Ảnh `11`–`21` tại `docs/screenshots/inv5.5/`. Ảnh `02`–`05` thuộc vòng 1, nhãn cũ. Lập PXK với 5 CB (2 lô) và 2 SN: dự kiến **5.711.252** trên Lập = API sau Lưu (dòng 645.751 / 5.065.501). Sau duyệt GI-2026-000002: Giá trị xuất (VND) 5.711.252. Lịch sử: OUT 645.751 / 5.065.501 (dương). Nhân viên kho: API PXK, lô, SN không có `unitCost`/`issueValue`. Không lỗi trang.

## BA UAT F03/F04 (15/12/2026)

**F03 — nguyên nhân.** Lỗi do fixture, không phải lỗi nghiệp vụ. Fixture UAT cũ lập GI-2026-000001 (Nháp, chọn UAT55-SN-1/SN-3) rồi lập và duyệt GI-2026-000002 với chính hai SN này. Nháp không giữ chỗ (OUT-GI-04) nên DB có SN-1/SN-3 ở trạng thái ISSUED trong khi GI-1 vẫn tham chiếu. Backend chặn đúng (`SN_NOT_AVAILABLE`, không nới). Lỗi đồng bộ UI: màn Sửa tính 2/2 SN là hoàn tất vì không biết SN đã bị xuất, và popup không chỉ ra dòng.

Sửa:

- API chi tiết PXK Nháp/Bị từ chối trả `unavailable` cho SN không còn IN_STOCK ở kho của phiếu. Định giá dự kiến bỏ các SN này nên dòng không có giá trị.
- `SN_NOT_AVAILABLE` khi Lưu/Gửi kèm `fieldIssue { index, field: allocation }` như các lỗi phân bổ khác.
- UI: SN được đánh dấu icon và màu lỗi, không tính vào Đã chọn/cần, dòng không hoàn tất. Lưu dừng ở tab Chi tiết, focus dòng và báo "Dòng n · PN: SN … không còn khả dụng ở kho này. Bỏ chọn và chọn SN khác.".

**F04.** `ActionResultDialog` nhận `action` và `reference`, dựng tiêu đề "<thao tác> thành công/không thành công". Đã chuyển các consumer trực tiếp: PXK (Lưu/Gửi duyệt, hồ sơ, workflow, ghi chú), ĐNXK (`girActionResult`, thu hồi/hủy từ danh sách), PR/PO/ĐNNK (Lưu/Gửi duyệt và workflow trên chi tiết), PNK (Lưu chi tiết, Gửi xem xét, workflow). Bỏ khóa i18n `gir.successTitle/failureTitle` trùng lặp. Consumer danh mục, quản trị và hồ sơ đã có tiêu đề riêng theo thao tác, giữ nguyên.

Kiểm chứng: `outbound.int.spec` 54 ca (thêm ca F03) PASS; web `shared`, `procurement`, `outbound`, `inventory`, `master-data`, `administration` 250 ca PASS (thêm ca F03 và F04); typecheck API/web PASS. Trình duyệt (`artifacts/evidence/inv55-f03-browser.mjs`, 1366): ảnh `22`–`25`. Đổi CB-1 2+3 → 1+2 và Lưu: "Lưu thành công GI-2026-000001". Số lượng 3, SN-3 → SN-4: dự kiến trực tiếp 5.456.001; Lưu, tải lại: View 5.456.001 = API (dòng 390.501 / 5.065.501). SN-4 tạm đặt ISSUED trên DB UAT rồi khôi phục: SN được đánh dấu, panel Chưa phân bổ đủ, Lưu báo đúng dòng/SN. Không lỗi trang.

## BA UAT F05 — Stable Row Selection (15/12/2026)

**Nguyên nhân.** Lỗi ở feature, không ở Common: `SerialPicker` dựng danh sách `[...SN đã chọn, ...SN khả dụng]`, nên SN vừa check bị đưa lên đầu. `DataTable` không sắp xếp.

**Sửa.** Thứ tự = SN đã lưu của chứng từ (`saved`), rồi SN khả dụng theo thứ tự API; SN đang chọn chỉ cập nhật trạng thái, không đổi vị trí. `saved` lấy từ chi tiết lúc editor mở; editor chỉ mở lại sau Lưu thành công (`editorRevision`), nên Lưu thất bại, chuyển tab và refetch nền không đổi thứ tự. Không đổi nghiệp vụ, validation hay giữ chỗ. Nguyên tắc ghi tại FRONTEND COMMON-STABLE-SELECTION-001.

**Kiểm chứng.** Web `features/outbound` 15 ca PASS (thêm ca F05: mở với SN đã lưu đứng đầu, check/uncheck giữ thứ tự, số đếm cập nhật); typecheck PASS. Trình duyệt `artifacts/evidence/inv55-f05-browser.mjs` (1366) chạy trên **bản sao** DB UAT (`mini_erp_f05`, API 3166/web 5266, đã xóa sau khi chạy) vì BA đang UAT trên GI-2026-000001. Ảnh `26a`–`28`:

- Mở: SN-4, SN-2 (đã lưu), SN-1, SN-3.
- Bỏ SN-2, chọn SN-3 ở cuối bảng, chuyển tab và quay lại: thứ tự giữ nguyên.
- Lưu thất bại (SN-3 tạm đặt ISSUED trên bản sao): giữ lựa chọn và thứ tự, báo đúng dòng.
- Lưu thành công, mở lại: SN-4, SN-3 (đã lưu), SN-1, SN-2.

## Hướng dẫn UAT

Môi trường Test riêng: API `http://localhost:3165`, web `http://localhost:5265`, DB `127.0.0.1:55460`. Đăng nhập `admin` (mật khẩu `SEED_ADMIN_PASSWORD` trong `.env`) để xem giá; `warehouse-staff` để kiểm không có giá.

**Dữ liệu fixture ban đầu** (trạng thái khi bàn giao UAT, không phải dữ liệu sau UAT). Fixture dựng lại sạch (15/12/2026, sau F03) qua luồng thật PR → PO → ĐNNK → PNK, kho dự án, GIR-2026-000001 đã duyệt (CB-1 10, RT-1 4):

- CB-1 (lô): GR-2026-000001 4 đơn vị giá 120.000,5; GR-2026-000002 6 đơn vị giá 135.250.
- RT-1 (SN): UAT55-SN-1/2 giá 2.450.000; UAT55-SN-3/4 giá 2.615.500,75. Cả 4 SN còn trong kho.
- GI-2026-000001 Nháp do admin lập: CB-1 3 (1+2), RT-1 2 (SN-1, SN-4), dự kiến 5.456.001. Không có PXK nào khác giữ chỗ hoặc đã xuất.

BA có thể đổi số lượng, lô, SN trong phạm vi GIR (CB-1 tối đa 10, RT-1 tối đa 4), xem giá trị cập nhật trực tiếp, Lưu, tải lại và đối chiếu; rồi Gửi duyệt/Duyệt để xem Giá trị xuất (VND) và Lịch sử giao dịch.

**Dữ liệu sau BA UAT.** Trong UAT, BA đã sửa GI-2026-000001 (ví dụ RT-1 chuyển sang SN-4, SN-2; CB-1 thay đổi phân bổ). DB UAT 55460 không còn đúng trạng thái fixture ban đầu; dựng lại fixture trước khi dùng làm evidence mới.

## Giới hạn

- Giá trị dòng và tổng làm tròn riêng từ số chính xác, nên tổng các dòng có thể lệch 1 VND với tổng chứng từ.
- Full regression để CI chạy.

## Chuyển sang INV5.6

BA ghi nhận khi nghiệm thu: (1) đồng nhất bộ đếm SN hợp lệ trên giao diện; (2) phân bổ lô không còn khả dụng xử lý tương đương SN (validation feedback, tiến độ phân bổ, giá trị dự kiến).
