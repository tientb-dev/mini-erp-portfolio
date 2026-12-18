# Video 02 — Dataset thực tế trên Test (18/12/2026)

Môi trường: Test (`mini_erp_test`, API 3101 / web 5191, `main` 0e8f823). Không reset DB, không sửa code, quyền hay workflow.
Master data: `tools/prepare-v02-data.mjs` (admin, chỉ tạo mới). Giao dịch: `tools/run-v02.mjs <stage>`. Mỗi bước do đúng tài khoản thực hiện
qua API thật (cùng quyền, scope và ứng viên workflow như UI). Ảnh UI tiếng Anh được chụp trước và sau mỗi lần chuyển trạng thái.
Evidence nằm tại `source/footage/dataset/`, gồm ảnh 3840×2160, `*.aria.txt` và nhật ký `run-state.json`. Thư mục này nằm ngoài Git.
Mật khẩu: admin lấy từ `.env`; role users dùng giá trị fixture Test (`ROLE_USERS_PASSWORD`, xem `apps/api/src/test-db.ts`), không ghi ra log hay ảnh.

## Master data

| Loại | Mã |
|---|---|
| Khách hàng | CUS-MLC · Minh Long Construction JSC |
| NCC | SUP-VTD · Viet Tin Distribution Co., Ltd |
| Thương hiệu | DELL, CISCO, AMP (AMP NetConnect) |
| ĐVT | BOX · Box (mới); PCS có sẵn |
| Sản phẩm | DELL-R760 (SN) · CISCO-C9300-48P (SN) · AMP-CAT6A-305 (không SN, BOX) |
| PO | NET30 · Net 30 days · HCM-WH · HCM Warehouse · VAT10 · VAT 10% |

Giá PR/PO (VND, trước VAT): R760 320.000.000 · C9300 150.000.000 · Cat6A 4.500.000.

## Chứng từ và trạng thái

| Chứng từ | Nội dung | Luồng (tài khoản) | Trạng thái |
|---|---|---|---|
| SC-2026-000001 | HD-MLC-2026-042 · CUS-MLC · R760 ×4, C9300 ×6, Cat6A ×20 · file `HD-MLC-2026-042-signed.pdf` (mẫu hư cấu) | sales lưu nháp → Chốt | Active |
| PR-2026-000001 | Sales goods, 3 dòng liên kết dòng HĐ · 2.497.000.000 | sales gửi → sales-head duyệt → purchaser tiếp nhận | Done |
| PO-2026-000001 | R760 ×2 + C9300 ×6 · 1.694.000.000 | purchaser → approver duyệt → purchaser xác nhận | Done · **Received** |
| PO-2026-000002 | R760 ×2 + Cat6A ×20 · 803.000.000 | như trên | Done · **Partially received** |
| — | Thử đặt thêm 1 R760 | purchaser | bị chặn `422 QUANTITY_LIMIT_EXCEEDED` "PO quantity exceeds the source PR line limit", không lưu |
| GRR-2026-000001 | PO 01 toàn bộ: R760 ×2, C9300 ×6 · HCM Warehouse · HĐ 0001208 | purchaser → warehouse duyệt | Approved |
| GRR-2026-000002 | PO 02: R760 ×1, Cat6A ×20 · HCM Warehouse · HĐ 0001231 | như trên | Approved |
| GR-2026-000001 | 8 SN | warehouse-staff lập + khai SN → warehouse xem xét → chief-accountant duyệt | Approved |
| GR-2026-000002 | 1 SN + lô cáp 20 | như trên | Approved |

Dòng PR R760 (4) được chia thành PO 01: 2 và PO 02: 2. Cả hai PO đều còn 0 để đặt.

**Serial numbers**
- R760: R760-7XK2Q01, R760-7XK2Q02 (GR 01) · R760-7XK2Q03 (GR 02)
- C9300: FOC2650X0A1 … FOC2650X0A6 (GR 01)

**Tồn hiện tại (HCM Warehouse):** R760 3/0/3 · C9300 6/0/6 · Cat6A 20/0/20 (thực tế / giữ / khả dụng). PO 02 còn 1 R760 chưa nhập.

## Evidence (`source/footage/dataset/`)

| Nghiệp vụ | Ảnh |
|---|---|
| HĐ bán | 01-sc-draft(-items), 02-sc-active(-items) |
| PR | 03-pr-draft, 04-pr-submitted, 05-pr-to-approve (sales-head), 06-pr-to-receive (purchaser), 07-pr-done(-history) |
| Nhiều PO từ một dòng PR | 9…11 PO 01 (draft → to-approve → to-confirm → done), 12…14 PO 02; 08 / 11 / 14 *-po-list-* danh sách PO |
| Nhập kho từng phần | 15…17 GRR 01, 18…20 GRR 02; 25-gr01-po-after (Received), 30-gr02-po-after (Partially received); 31-po-list-receipt-status; 32/33 tab Receiving |
| Quản lý SN | 21/26 *-draft-details (tab Received items, SN đã khai), 22/27 to-review, 23/28 to-approve, 24/29 approved |
| Tồn kho | 34-inventory-summary, 36-inventory-transactions |
| Truy xuất | 35-serial-lookup-before-issue: R760-7XK2Q01, chuỗi GR → GRR → PO → PR → SC |

## Xuất kho (18/12/2026, sau cấu hình ứng viên)

| Chứng từ | Nội dung | Luồng | Trạng thái |
|---|---|---|---|
| GIR-2026-000001 | SC-2026-000001 theo 3 dòng PR: R760 ×4, C9300 ×6, Cat6A ×20 · Nhóm kho PROJECT | pm lập → warehouse duyệt | Approved |
| GI-2026-000001 | HCM Warehouse: R760 ×2 (R760-7XK2Q01, R760-7XK2Q02) + Cat6A ×10 (lô GR-2026-000002) | warehouse-staff → warehouse duyệt | Approved — xuất từng phần |
| GI-2026-000002 | HCM Warehouse: C9300 ×3 (FOC2650X0A1…A3) | warehouse-staff gửi → warehouse | **Waiting for approval** — giữ chỗ |

**Tồn sau xuất (HCM Warehouse, thực tế / giữ / khả dụng):** R760 1/0/1 · **C9300 6/3/3** · Cat6A 10/0/10.
**Trạng thái SN:** R760-7XK2Q01, Q02 Issued · Q03 In stock · FOC2650X0A1…A3 Reserved · A4…A6 In stock.

| Nghiệp vụ | Ảnh |
|---|---|
| GIR | 37-gir-draft, 38-gir-to-approve, 39-gir-approved, 47-gir-progress |
| Xuất kho từng phần | 40-gi01-draft, 41-gi01-to-approve, 42-gi01-approved |
| Giữ hàng | 44-gi02-draft, 45-gi02-to-approve, 46-inventory-after-issue (C9300 6/3/3) |
| Giao dịch | 48-inventory-transactions-after-issue |
| Truy xuất | 49 (pm, SN đã xuất: HĐ nguồn + HĐ đích + chuỗi đầy đủ), 50 (warehouse, cùng SN: HĐ bị ẩn theo quyền), 51 (pm, SN đang giữ), 52 (pm, SN còn tồn) |

Ảnh 01–36 chụp trước khi đổi tên hiển thị nên còn tên tiếng Việt. Ảnh 37–52 đã dùng tên tiếng Anh.

## Source contract trong Serial lookup: permission masking, không phải defect

- Dữ liệu đúng: mọi lô có `source_sales_contract_id` = SC-2026-000001.
- API (`inventory-trace.ts`, `visibleContract`) chỉ trả Source/Destination contract khi người xem đọc được HĐ (node `SALES_CONTRACT` readable).
- `warehouse` không có quyền xem HĐ (GET SC → 403): ô trống; nút HĐ trong chuỗi chỉ hiện mã + trạng thái (TRACE-04 / INV-Q07). `pm` và `admin` thấy SC-2026-000001.
- Quan sát cho BA: với người không có quyền HĐ, chuỗi truy xuất vẫn hiện mã HĐ nhưng ô Source contract để trống. Hai cách che này không đồng nhất; cần BA xác nhận đây là chủ đích, không mở backlog.
- Video dùng ảnh tra cứu bằng `pm` (49).
