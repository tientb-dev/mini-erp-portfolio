# Mini ERP MVP — Phạm vi và thuật ngữ
**Trạng thái:** MVP baseline (2026-11-13). Thay đổi tiếp theo phải ghi nhận qua ADR/OPEN-QUESTIONS. Cập nhật INV1 (08/12/2026): Chi nhánh, số lượng, tồn giữ chỗ, gỡ mô tả B/D còn sót ([ADR-0019](architecture/decisions/ADR-0019-inventory-inbound-common.md)).

## 1. Mục tiêu
Quản lý hợp đồng bán hàng (HĐ) ở mức danh mục đơn giản; yêu cầu mua (PR); đơn đặt mua nhà cung cấp (PO); đề nghị nhập (GRR); phiếu nhập (GR); đề nghị xuất (GIR); phiếu xuất (GI); tồn kho và lịch sử serial.

## 2. Thuật ngữ
- **PN (Part Number):** mã hàng trong danh mục hàng hóa. Trong trao đổi trước có dùng từ SKU; từ đây thống nhất PN.
- **SN (Serial Number):** định danh một đơn vị hàng có quản lý serial.
- **HĐ:** hợp đồng **bán hàng cho khách**, không phải PO mua từ nhà cung cấp.
- **PR:** yêu cầu mua hàng để phục vụ một HĐ (gắn HĐ ở cấp chứng từ).
- **Dòng hàng bán / dòng vật tư (PR, GIR):** phân loại tường minh trên từng dòng. Dòng hàng bán tham chiếu `sales_contract_line_id`; dòng vật tư (vật tư/phụ kiện triển khai, dự phòng) không bắt buộc. MVP không trộn hai loại trong một PR/GIR (ADR-0012).
- **Người phụ trách nguồn hàng:** người được ghi nhận khi duyệt GR là người phụ trách lượng hàng nhập đó (Sales phụ trách HĐ mà hàng được mua để phục vụ); lưu trên lô để truy vết. Vai trò đồng ý GIR `AVAILABLE_STOCK` đã gỡ (OA6.3b).
- **Chi nhánh:** danh mục nhóm các kho; mỗi kho thuộc một Chi nhánh. Chỉ dùng để xác định ứng viên workflow kho (03 BRANCH-001).
- **SL đã đặt PO `DONE` (của dòng PR):** tổng số lượng dòng PO tham chiếu dòng PR trên các PO ở trạng thái `DONE`. Là trần hạn mức lập GIR A/C của dòng PR (CT1 sửa đổi PROD5.2a, 03 §3); **không** có nghĩa đã nhập kho. Khác với **tiến độ đặt mua của PR** (SL đã phân bổ/còn được đặt, 03 §1), vốn tính trên mọi PO chưa `CANCELED` và không đổi nghĩa.
- **`PO done`** *(superseded PROD5.2a)*: "PR có mọi dòng được đặt mua đủ trên các PO `DONE`" không còn là điều kiện lập/Gửi duyệt GIR A/C.
- **PO:** đơn đặt mua từ **một** nhà cung cấp.
- **GRR / GR:** yêu cầu nhập / nhập kho thực tế.
- **GIR / GI:** yêu cầu xuất / xuất kho thực tế.
- **Tồn thực tế:** nhập đã duyệt trừ xuất đã duyệt.
- **Đang giữ chỗ:** lượng do GI Chờ duyệt giữ, theo Kho + PN và theo lô.
- **Tồn khả dụng:** tồn thực tế trừ lượng giữ chỗ bởi GI Chờ duyệt.
- **Đang giữ hạn mức (ĐNNK):** lượng dòng PO đã được ĐNNK Chờ duyệt/Đã duyệt chiếm nhưng chưa nhập kho; khác tồn giữ chỗ (03 §2c).

## 3. Trong MVP
1. HĐ bán: trạng thái `DRAFT`/`ACTIVE`/`CANCELED`, do Sales tạo và chốt; không có duyệt HĐ riêng. Dòng HĐ lưu nguyên hàng hóa khách ký; mã nội bộ xác định tại dòng PR (đề xuất/xác nhận Product được phép giao đã gỡ ở OA6.3a).
2. Danh mục hàng hóa (mã tạm, mã chính, cờ SN), khách hàng, nhà cung cấp, Chi nhánh, kho; phân quyền User → Role → Permission + Data Scope (gồm kho được phép).
3. Sáu chứng từ PR, PO, GRR, GR, GIR, GI.
4. GIR theo dòng PR (PR `DONE`) trong phạm vi SL đã đặt PO `DONE`, hai luồng A (hàng bán) và C (vật tư); mọi GIR gắn HĐ ở cấp chứng từ (ADR-0012, 03 §3). Luồng B/D `AVAILABLE_STOCK` đã gỡ (OA6.3b).
5. Một cấp phê duyệt mặc định (ngoại lệ: PR, PO, PNK hai bước — 03 §6), người xử lý chọn từ nhóm ứng viên (ĐNNK/PNK theo Chi nhánh của kho), thu hồi/từ chối/hủy theo điều kiện, thông báo trong ứng dụng.
5a. Số chứng từ tự sinh, bất biến; không xóa chứng từ, chỉ Hủy. File đính kèm và ghi chú cơ bản trên chứng từ.
6. Tồn kho báo cáo theo **Kho + PN** và theo lô; tồn thực tế, giữ chỗ, khả dụng; lịch sử giao dịch còn hiệu lực.
7. Tra cứu SN (trạng thái và lịch sử nhập/xuất) và truy vết luồng hàng hóa từ dòng PR (03 §5a).
8. Tiến độ nhập trên PO (không hiển thị tiến độ xuất trên PO).
9. Chống vượt số lượng, xuất âm kho, nhập trùng SN và tranh chấp đồng thời.

## 4. Ngoài phạm vi MVP
Quy trình duyệt HĐ; phụ lục/điều chỉnh/versioning HĐ; điều chỉnh PO; quy đổi UoM; đánh số lại chứng từ; hệ thống quản lý tài liệu; phân quyền theo chi nhánh như một chiều riêng (phạm vi theo đơn vị tổ chức là Data Scope cấu hình được, xem [ADR-0018](architecture/decisions/ADR-0018-organization-authorization.md)); kế toán, công nợ, thanh toán; chuyển kho; tồn theo vị trí; quy trình bảo hành/đổi trả; báo cáo phân tích/dashboard riêng; tích hợp hệ thống ngoài.

## 5. Quan hệ nền tảng
- **Một HĐ có nhiều PR; một PR thuộc đúng một HĐ.**
- Một PO có thể gom dòng từ nhiều PR (kể cả HĐ khác nhau), nhưng chỉ có một nhà cung cấp.
- Một PO có nhiều GRR; một GRR có tối đa một GR chưa Hủy.
- Một GIR có nhiều GI.
- Một dòng HĐ có nhiều dòng PR hàng bán (ở các PR khác nhau; tối đa một dòng trong mỗi PR), nhiều dòng GIR hàng bán (luồng A, chung hạn mức giao của dòng HĐ).
- Dòng vật tư PR có thể gắn dòng HĐ; dòng vật tư GIR không bắt buộc dòng HĐ. Liên kết nhu cầu PR theo DEC-19-02, hạn mức GIR theo ADR-0012.
- Cả hai loại GIR đều thuộc một HĐ `ACTIVE` (cấp chứng từ).
- Một Chi nhánh có nhiều kho; một kho thuộc đúng một Chi nhánh.
- Tồn kho truy vết theo Kho, Product, dòng PR, Sales phụ trách, HĐ nguồn, GR (ADR-0013, OA6.3c). GIR theo PR (A/C) chỉ xuất lô của đúng dòng PR; không xuất tồn cho HĐ khác.

## 6. Nguyên tắc đặc tả
Các quyết định về GIR **chọn dòng PO và giữ hạn mức PO/PR** thuộc mô hình cũ, **không còn được áp dụng nguyên xi**. GIR luồng A/C tham chiếu **dòng PR** (không phải dòng PO) và kiểm soát hạn mức dòng PR theo ADR-0012. Những điểm chưa xác nhận được ghi trong mục 'Cần làm rõ', không được âm thầm coi là đã chốt.


## Quy ước tên chứng từ và CSDL (đã xác nhận)
| Tên Việt | Tên tiếng Anh | Mã | Bảng chính | Bảng dòng |
|---|---|---|---|---|
| Yêu cầu mua hàng | Purchase Requisition | PR | `purchase_requisitions` | `purchase_requisition_lines` |
| Đơn đặt mua hàng | Purchase Order | PO | `purchase_orders` | `purchase_order_lines` |
| Đề nghị nhập kho | Goods Receipt Request | GRR | `goods_receipt_requests` | `goods_receipt_request_lines` |
| Phiếu nhập kho | Goods Receipt | GR | `goods_receipts` | `goods_receipt_lines` |
| Đề nghị xuất kho | Goods Issue Request | GIR | `goods_issue_requests` | `goods_issue_request_lines` |
| Phiếu xuất kho | Goods Issue | GI | `goods_issues` | `goods_issue_lines` |

Danh mục: `sales_contracts`, `sales_contract_lines`, `products` (PN: `part_number`, cờ SN: `is_serial_tracked`), `customers`, `suppliers`, `warehouses`, `users`. Chi tiết GR: `goods_receipt_details`; SN xuất GI: `goods_issue_serials`.

**Danh mục hàng hóa** (tên trên giao diện) gồm hai bảng tách biệt (đã chốt 2026-11-13):
- `temporary_products` — **mã tạm**: mã, tên, mô tả; không có đơn vị tính (UoM).
- `products` — **mã chính (PN)**: mã chính, UoM, cờ SN `is_serial_tracked`, thông tin kế toán dự trù (chỉ lưu, không có nghiệp vụ kế toán trong MVP).
Dòng PR lưu snapshot mã, tên, mô tả và ĐVT ban đầu. Theo DEC-19-03, PR chọn mã chính hoặc mã tạm; mã chính thực nhận được xác định tại GRR và giữ nguyên chứng từ nguồn (03 §1a).

Quy ước: bảng/cột tiếng Anh `snake_case`, bảng số nhiều; khóa chính `id`, khóa ngoại `<entity>_id`; mã chứng từ hiển thị `document_number` tách khỏi khóa chính; trạng thái duyệt `approval_status`; số lượng `quantity` theo QTY-001 (03 §1e: hàng SN nguyên dương, hàng không SN tối đa 2 chữ số thập phân). GIR phân loại bằng `category`; cột `issue_type` đã gỡ (OA6.3b).

*Lưu ý:* Đây là quy ước đặt tên và mô hình dữ liệu mức nghiệp vụ, **không phải thiết kế schema hoàn chỉnh**. Các trường, ràng buộc và chỉ mục còn được đặc tả khi triển khai.
