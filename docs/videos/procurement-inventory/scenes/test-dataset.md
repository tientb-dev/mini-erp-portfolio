# Video 02 — Bộ dữ liệu Test (BA duyệt có điều chỉnh, 18/12/2026)

Môi trường: chỉ Test (`mini_erp_test`, API 3101 / web 5191). Không reset DB, không thao tác PROD, không sửa code, quyền hay workflow.
Căn cứ: [02 §0, §A, §B.1, §B.4, §B.5, §E, §G](../../../02-BUSINESS-FLOWS.md), [03](../../../03-BUSINESS-RULES.md), [04](../../../04-PERMISSIONS.md).
Kết quả thực tế (mã chứng từ, SN, mốc trạng thái): [test-dataset.run.md](test-dataset.run.md).

## Quyết định BA

1. Hàng hóa: Dell PowerEdge R760 ×4 (SN), Cisco Catalyst C9300 ×6 (SN), Cat6A Network Cable ×20 thùng (không SN).
2. Một dòng PR chia nhiều PO: dòng R760 (4) → PO 01: 2, PO 02: 2.
3. PO 01: R760 ×2 + C9300 ×6. PO 02: R760 ×2 + Cat6A ×20.
4. Nhập kho thể hiện **Partially Received ở cấp PO**.
5. Giữ: xuất kho từng phần, giữ hàng (reservation), truy xuất SN.
6. Không tạo HĐ thứ hai: kiểm soát nguồn hàng theo HĐ diễn giải bằng motion graphics + evidence truy xuất thực tế.

## Master data (admin, chỉ tạo mới)

| Loại | Mã | Ghi chú |
|---|---|---|
| Khách hàng | `CUS-MLC` · Minh Long Construction JSC | hư cấu |
| NCC | `SUP-VTD` · Viet Tin Distribution Co., Ltd | hư cấu; ánh xạ DELL, CISCO, AMP (dòng PR yêu cầu NCC của thương hiệu) |
| Thương hiệu | `DELL`, `CISCO`, `AMP` | |
| ĐVT | `BOX` · Box | cho cáp |
| Sản phẩm | `DELL-R760` (SN), `CISCO-C9300-48P` (SN), `AMP-CAT6A-305` (không SN, BOX) | |

Một NCC cho cả hai PO: hai PO là hai đợt đặt hàng; tách dòng PR theo số lượng không cần đổi NCC.

## Kịch bản

| # | Chứng từ | Nội dung | Tài khoản | Trạng thái đích |
|---|---|---|---|---|
| 1 | SC | CUS-MLC; R760 ×4, C9300 ×6, Cat6A ×20 | sales | Active |
| 2 | PR (Sales goods) | 3 dòng liên kết dòng HĐ | sales → sales-head duyệt → purchaser tiếp nhận | Done |
| 3 | PO 01 | R760 ×2, C9300 ×6 | purchaser → approver duyệt → purchaser xác nhận | Done |
| 3 | PO 02 | R760 ×2, Cat6A ×20 | như trên | Done |
| — | Kiểm soát SL mua | Dòng R760 hết "còn được đặt" sau PO 02 | quay danh sách hàng cần mua | — |
| 4 | GRR 01 | PO 01 toàn bộ: R760 ×2, C9300 ×6 | purchaser → warehouse duyệt | Approved |
| 4 | GRR 02 | PO 02: R760 **×1**, Cat6A ×20 | như trên | Approved |
| 5 | GR 01 / GR 02 | khai báo 2 + 6 SN / 1 SN + lô cáp | warehouse-staff lập → warehouse xem xét → chief-accountant duyệt | Approved |
| — | Kết quả nhập | PO 01 **Received**; PO 02 **Partially Received** (R760 còn 1) | | |
| 6 | GIR | R760 ×4, C9300 ×6, Cat6A ×20 theo dòng PR | pm → ứng viên `GIR_APPROVE` | Approved |
| 7 | GI 01 | R760 ×2 (SN), Cat6A ×10 (lô) | warehouse-staff → ứng viên `GI_APPROVE` | Approved — xuất từng phần |
| 7 | GI 02 | C9300 ×3 (SN) | warehouse-staff, Gửi | Waiting for approval — giữ hàng: thực tế 6 / giữ 3 / khả dụng 3 |
| — | Tra cứu SN | 1 SN R760 đã xuất | Inventory → Serial lookup | chuỗi PR → PO → GRR → GR → SN → GIR → GI → HĐ |

Tồn kỳ vọng: R760 thực tế 1, C9300 6 (giữ 3, khả dụng 3), Cat6A 10.

**Cấu hình ứng viên (BA cho phép 18/12/2026):** `warehouse` (HCM Warehouse Manager, role WAREHOUSE_MANAGER) được thêm vào `GIR_APPROVE` @ Nhóm kho PROJECT và `GI_APPROVE` @ Chi nhánh HCM qua API cấu hình workflow (`tools/config-v02-candidates.mjs`, preview: eligible, không lý do loại trừ). Căn cứ 04-PERMISSIONS (Thủ kho: GIR.APPROVE / GI.APPROVE = G).

**Dữ liệu hiển thị EN (BA cho phép):** tên nhân viên fixture và ĐVT PCS ("Cái" → "Pcs") đổi qua API quản trị (`tools/rename-v02-display.mjs`); username, mã, role, kho, membership không đổi. Kho HCM đã đổi tên hiển thị "Kho HCM" → "HCM Warehouse" (giữ mã HCM, branch, nhóm, phân công, liên kết; đối chiếu trước/sau không đổi). Still cũ 01–36 còn tên tiếng Việt — chỉ chụp lại khi cần.
