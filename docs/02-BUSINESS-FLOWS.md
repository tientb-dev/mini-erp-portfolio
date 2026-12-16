# Mini ERP MVP — Luồng nghiệp vụ
**Trạng thái:** MVP baseline (2026-11-13). Thay đổi tiếp theo phải ghi nhận qua ADR/OPEN-QUESTIONS. **INV1 (08/12/2026):** §A.5–A.9, §E, §F, §G theo BA-01…BA-07 ([ADR-0019](architecture/decisions/ADR-0019-inventory-inbound-common.md)); luồng B/D, FIFO và §D là lịch sử.

## 0. HĐ bán
1. Theo thiết kế Phase 5.2.3 đã chốt, Sales nhập thông tin chung và hàng hóa trên trang Tạo HĐ. Lưu nháp cấp mã khi lưu lần đầu và cho phép chưa có dòng. Có thể Chốt HĐ trực tiếp nếu đủ thông tin và có ít nhất một dòng. Mỗi dòng có ID riêng và lưu thông tin hàng hóa khách hàng ký theo SC-LINE-INPUT-001, gồm cả khi dùng danh mục để nhập nhanh. Xem [quy tắc HĐ](03-BUSINESS-RULES.md#9-hđ-bán).
2. Sales chốt HĐ: `DRAFT` → `ACTIVE`. Không có workflow phê duyệt HĐ. HĐ `ACTIVE` khóa nội dung nghiệp vụ. OA4.2 áp ngoại lệ phân công PM theo D02.
3. Chỉ HĐ `ACTIVE` được tham chiếu khi tạo PR/GIR.
4. HĐ ghi nhận nhu cầu theo hợp đồng thực tế. PR chọn mã nội bộ và liên kết dòng HĐ bằng ID. Chứng từ sau kế thừa liên kết nguồn. Định hướng ĐNXK là PM đối chiếu mã thực tế trong kho với mã theo HĐ, chi tiết thuộc phase downstream.
5. Hủy HĐ từ `DRAFT` hoặc `ACTIVE` sang `CANCELED` khi có VIEW và CREATE khớp scope và không có PR/GIR chưa hủy tham chiếu. Với `DRAFT`, người thao tác phải là người tạo hoặc Sales phụ trách. Xem 03 §9.1 và OA3.3a F01.

## A. HĐ → PR → PO → GRR → GR

**OA4.0 BA Accepted.** Creator Route PR giữ SALES và PM của HĐ nguồn theo quyền và scope OA3. Purchasing tiếp nhận PR theo phân công, không tạo hoặc sửa PR thay creator. Nhóm Sales/PM phụ trách kiểm ở thao tác phân công HĐ và kiểm lại Sales khi chốt. Khi Approve, PR chuyển bước tiếp nhận kể cả receiver vừa mất eligibility; giữ assignment và task, cảnh báo và xử lý qua Recall/Reassign hiện hành. Từ OA4.5, nhóm ứng viên tại Hệ thống → Cấu hình quy trình là nguồn membership cho phân công HĐ và workflow PR. Scope của chứng từ tiếp tục do module sở hữu kiểm tra. [D01–D07](runbooks/oa4.0-current-state-review.md#5-quyết-định-ba-đã-duyệt)

1. HĐ `ACTIVE` là nguồn của PR (xem §0). Sales hoặc PM phụ trách HĐ tạo PR; người được giao từ nhóm duyệt tương ứng và từ nhóm tiếp nhận xử lý hai bước để PR hoàn tất (ADR-0015).
2. Khi lập PR, chọn một HĐ `ACTIVE` và một phân loại Hàng bán hoặc Vật tư. Cả hai chọn hàng từ toàn bộ danh mục. Trước Gửi duyệt, từng dòng Hàng bán phải liên kết một dòng HĐ; Vật tư có thể để trống. Một dòng HĐ có thể phục vụ nhiều dòng PR. Xem DEC-19-02.
2a. Dòng PR chọn **mã tạm** (`temporary_products`, kèm chọn UoM từ dropdown) hoặc **mã chính** (`products`, UoM lấy từ danh mục). Dòng PR lưu snapshot mã, tên, mô tả, UoM ban đầu.
3. Danh sách hàng cần mua lấy dòng PR `DONE` còn số lượng được đặt. NCC trên PR là đề xuất và có thể bỏ trống. Nhóm theo NCC chỉ định hoặc NCC đề xuất nếu chưa chỉ định. Purchasing dùng `PO.CREATE` để chỉ định lại NCC, giữ nguyên PR và PO đã lưu. Một PO lấy dòng từ nhiều PR cùng nhóm NCC và tiền tệ. Mỗi ID dòng PR xuất hiện tối đa một lần trong một PO.
4. Lưu PO giữ số lượng ngay, kể cả Nháp. PO có loại mua hàng `DOMESTIC`/`IMPORT` tại header (03 §1f); giá PR/PO chỉ hiển thị cho người có `PR.VIEW_PRICE`/`PO.VIEW_PRICE` (03 §1g). PO có thể gửi duyệt và hoàn tất với mã tạm. Luồng chính: Nháp → Chờ duyệt → Chờ xác nhận → Hoàn tất. Người tạo xác nhận với `PO.CREATE` đúng scope. Xem [quy tắc workflow PO](03-BUSINESS-RULES.md#6-vòng-đời-chứng-từ--đã-chốt-chung).
5. Từ PO Hoàn tất (`DONE`) mà người lập đọc được (`PO.VIEW` + scope), người có `GRR.CREATE` lập nhiều GRR cho các đợt nhập, mỗi GRR một PO và một kho bắt buộc chọn; người lập không cần thuộc kho/Chi nhánh và không cần được phân công. Người lập chọn người duyệt từ ứng viên `GRR_APPROVE` tại Chi nhánh của kho rồi Gửi duyệt (Nháp → Chờ duyệt → Đã duyệt; 03 §2a). Dòng GRR kế thừa UoM dòng PO. Mỗi dòng PO được chọn tối đa một lần trong cùng GRR. Lưu GRR (kể cả Nháp) giữ số lượng dòng PO ngay; mọi GRR chưa Hủy chiếm số lượng; chỉ giảm số lượng/Hủy giải phóng (03 GRR-LIMIT-01, INV-Q12). GRR kế thừa mã thực tế của dòng PO. GRR Nháp được giữ mã tạm; Gửi duyệt yêu cầu mọi dòng có mã chính và UoM dòng GRR trùng UoM mã chính. Điều chỉnh PO là nghiệp vụ ngoài MVP.
5a. **Luồng màn hình tạo ĐNNK (BA 09/12/2026; nguồn chọn trên List PO từ INV2.7):** Danh sách ĐNNK → **Tạo ĐNNK** → **List PO** lọc "Đủ điều kiện tạo ĐNNK" (`DONE`, đọc được, còn số lượng Còn được lập; bỏ lọc được) → action **Tạo ĐNNK** tại dòng PO (hiện ở mọi trạng thái lọc khi PO đủ điều kiện và người dùng có `GRR.CREATE`) → màn **Create ĐNNK** riêng (Common Document Page), grid hàng hóa kế thừa các dòng PO còn được lập; người lập chọn kho nhập tại header màn Create; số lượng mỗi dòng mặc định bằng Còn được lập, được giảm hoặc bỏ dòng không cần nhập (BA 09/12/2026). Không dùng popup gộp chọn PO, chọn kho và nhập số lượng (FRONTEND INV-UI-001).
5b. **Loại mua hàng, tài chính và hồ sơ nhập khẩu (BA-IMP-01…13, BA chốt INV2.6a):** PO chọn loại mua hàng `DOMESTIC`/`IMPORT` tại header (mặc định `DOMESTIC`); ĐNNK/PNK kế thừa, không đổi. ĐNNK trong nước kế thừa đơn giá, tiền tệ, tỷ giá PO; thuế suất mặc định theo PO và sửa được tại ĐNNK (không ghi ngược PO). ĐNNK nhập khẩu mặc định tỷ giá PO; người có `GRR.VIEW_PRICE` khai báo tỷ giá nhập kho, thuế NK từng dòng và tổng thuế GTGT NK tại header; đổi số lượng/dòng/tỷ giá reset thuế tương ứng về "chưa khai báo". Hóa đơn/tờ khai bắt buộc khi Gửi duyệt; tài chính bắt buộc đầy đủ khi Duyệt. Người lập không có `GRR.VIEW_PRICE` vẫn lập và Gửi duyệt; người duyệt được giao có `GRR.VIEW_PRICE` hoàn thiện tài chính ngay trong thao tác Duyệt (một transaction); người duyệt không có quyền này chỉ Duyệt được khi tài chính đã đầy đủ. PNK kế thừa toàn bộ, chỉ đọc. Lô tồn kho có giá trị tham khảo đọc từ chuỗi nguồn (INV3). Quy tắc: 03 §1f, §1g, §2d, §5a INV-FIN.
6. Từ GRR Đã duyệt mà người lập đọc được (`GRR.VIEW` + scope), người có `GR.CREATE` tạo GR kế thừa nguyên dòng, PN, số lượng, kho; không thêm/xóa dòng, không sửa số lượng hay kho (03 §2b). Luồng màn hình (INV2.7): Danh sách PNK → **Tạo PNK** → **List ĐNNK** lọc "Đủ điều kiện tạo PNK" (Đã duyệt, chưa có PNK chưa Hủy, đọc được; bỏ lọc được) → action **Tạo PNK** tại dòng ĐNNK mở **form Tạo PNK** kế thừa dữ liệu ĐNNK, **chưa ghi DB**; người lập khai báo chi tiết (SN, vị trí lưu, bảo hành), hồ sơ, chọn người xem xét/duyệt rồi **Lưu** (PNK Nháp) hoặc **Gửi xem xét** (tạo và gửi trong một giao dịch); **Hủy bỏ** không phát sinh PNK (GR-CREATE-01, FRONTEND COMMON-LIST-SOURCE-001).
7. Hàng quản lý SN: mỗi đơn vị một dòng chi tiết (`goods_receipt_details`, số lượng 1) và SN duy nhất; hàng không quản lý SN: một dòng chi tiết mang toàn bộ số lượng.
8. Người lập (hoặc nhân viên kho có `GR.DECLARE_DETAILS` tại kho, 03 GR-DET-01) khai báo chi tiết (có thể chưa đầy đủ, UI cảnh báo phần thiếu); người lập chọn **người xem xét** (`GR_REVIEW`) và **người duyệt** (`GR_APPROVE`) tại Chi nhánh của kho, rồi Gửi: Nháp → **Chờ xem xét**.
8c. Người được giao xem xét bổ sung chi tiết hàng nhập và bấm **Xem xét** (không hoàn thiện được → Từ chối): lưu chi tiết + chuyển **Chờ duyệt** trong một transaction; thiếu/sai (SN đủ, không trùng, chưa từng nhập) → không lưu, không chuyển, giữ dữ liệu đang nhập. Không có nút Lưu riêng ở bước này.
8d. Ở Chờ duyệt chi tiết bị khóa. Người duyệt cuối (có thể trùng người xem xét, INV-Q04, nhưng vẫn phải Duyệt riêng) Duyệt: kiểm lại toàn bộ rồi mới tăng tồn thực tế, tạo lô, SN tồn kho và tiến độ PO trong một transaction. GR chưa Đã duyệt không giữ chỗ SN.
8e. Từ chối ở bước nào cũng về Bị từ chối; người tạo Thu hồi được từ Chờ xem xét/Chờ duyệt về Nháp; Gửi lại chạy đủ hai bước.
8a. GR Nháp/Bị từ chối có thể Hủy; GRR khi đó được tạo GR mới.
8b. GR Đã duyệt có thể được người tạo Thu hồi về Nháp nếu không SN nào còn được GI chưa Hủy tham chiếu và lô không-SN chưa được GI chọn (chi tiết 03 §2.2); tồn kho được hoàn tác, sau đó sửa và đi lại đủ workflow.
8f. Hàng thực nhận khác ĐNNK: Hủy PNK chưa duyệt (hoặc Thu hồi PNK Đã duyệt nếu đủ điều kiện), Thu hồi/sửa hoặc Hủy ĐNNK theo quy tắc hiện hành, lập lại (BA-03).
9a. PO hiển thị theo từng dòng: Đặt mua, Đã nhập kho, Đang giữ chưa nhập bởi ĐNNK chưa Hủy, Còn được lập ĐNNK (03 §2c) và danh sách ĐNNK/PNK liên quan theo quyền. ĐNNK không tự hết hạn, không tự giải phóng hạn mức.
9. PO `DONE` có tình trạng nhập kho (03 §1, CT12): **Chưa nhập kho** (chưa dòng nào được nhập) / **Nhập kho một phần** (đã nhập nhưng chưa đủ toàn bộ) / **Đã nhập kho** (mọi dòng PO nhập đủ). Chỉ tính GR `APPROVED` còn hiệu lực; được nhập kho từng phần qua nhiều GRR/GR. Trạng thái này độc lập trạng thái duyệt PO.

## B. GIR → GI theo PR (ADR-0012, ADR-0013, OA6.3b/c)

Chỉ luồng A (hàng bán) và C (vật tư) theo PR còn hiệu lực. Bảng và mô tả luồng B/D dưới đây là lịch sử, không áp dụng.

**INV5.1 (14/12/2026):** ĐNXK thuộc **Nhóm kho dự án** (tự xác định, chỉ đọc), không chọn kho vật lý; một ĐNXK có nhiều PXK tại các kho vật lý thuộc nhóm, mỗi PXK một kho (03 §3, §3b, §4). Câu "chọn HĐ `ACTIVE` và một kho" ở đoạn Chung dưới đây bị thay thế. Luồng tạo: §B.5.

Hai luồng chính trước OA6.3b (lịch sử, cập nhật 2026-11-13, ADR-0013):
- **Mua HĐ nào xuất HĐ đó** (luồng A/C): chọn hàng từ các dòng PR của chính HĐ trong phạm vi SL đã đặt PO `DONE` (CT1 sửa đổi PROD5.2a; trước đây: PR đã `PO done`); khi thực xuất (GI) chỉ dùng tồn có HĐ nguồn là chính HĐ đó.
- **Hàng có sẵn trong kho** (luồng B/D, `AVAILABLE_STOCK`): được dùng tồn thuộc HĐ/Sales khác; cần Sales quản lý nguồn đồng ý và Quản lý kho (Trưởng kho) duyệt. Hoàn bù (nếu có) là quyết định thủ công, không tự động.

PM lập GIR theo nhu cầu HĐ, không phụ thuộc tồn thực tế; GIR luồng A/C được lập/duyệt khi chưa có GR; GI mới kiểm tra tồn khả dụng.

| Luồng | Phân loại | Nguồn | Hạn mức |
|---|---|---|---|
| A. Hàng bán theo PR | Hàng bán | Dòng PR của PR `DONE`, có SL đã đặt PO `DONE` | SL đã đặt PO `DONE` của dòng PR **và** hạn mức giao dòng HĐ |
| B. Hàng bán trực tiếp | Hàng bán | `AVAILABLE_STOCK` | hạn mức giao dòng HĐ; tồn khả dụng của người phụ trách |
| C. Vật tư theo PR | Vật tư | Dòng PR của PR `DONE`, có SL đã đặt PO `DONE` | SL đã đặt PO `DONE` của dòng PR |
| D. Vật tư trực tiếp | Vật tư | `AVAILABLE_STOCK` | tồn khả dụng của người phụ trách; không áp hạn mức PR/HĐ |

Chung: PM tạo GIR, chọn HĐ `ACTIVE` và một kho; một GIR chỉ một phân loại (không trộn hàng bán và vật tư). Luồng A và B dùng chung hạn mức giao của dòng HĐ (03 §10.1), kể cả khi nhiều PR tham chiếu cùng dòng HĐ.

### B.1 Luồng A/C — theo PR
1. **CT1 sửa đổi (PROD5.2a):** nguồn chọn là **từng dòng PR** của PR `DONE` thuộc HĐ, có SL đã đặt PO `DONE` > 0 và còn hạn mức (bước 3). Không yêu cầu toàn bộ PR hay từng dòng PR được đặt mua đủ. SL đã đặt PO `DONE` cộng theo dòng PR qua nhiều PO; PO chưa `DONE` không tính. Không có nghĩa là đã nhập kho; có thể lập và duyệt GIR khi hàng chưa về. *Superseded:* "chỉ PR đã `PO done` (mọi dòng đặt đủ) xuất hiện để chọn".
1b. Hạn mức theo SL đã đặt PO `DONE` được kiểm tra lại khi Gửi duyệt (kể cả GIR `REJECTED` Gửi duyệt lại) và khi Duyệt; vượt → chặn. GIR đã Gửi duyệt hợp lệ không bị hồi tố (03 §3). *Superseded:* "mất `PO done` → chặn Gửi duyệt".
1a. Luồng C: mục đích sử dụng chỉ là thông tin tham khảo, có thể kế thừa từ PR nếu PR có; không bắt buộc nhập lại tại GIR; không ảnh hưởng hạn mức hay phê duyệt. *Superseded (OA6.3b):* "Luồng A/C lưu `issue_type = PURCHASE_REQUISITION` (CT10)" — cột đã bỏ, phân loại ở `category`.
2. Mỗi dòng GIR tham chiếu đúng một cặp (dòng PR, mã chính thực tế). Một dòng PR có thể xuất hiện nhiều lần với các mã khác nhau. Dòng hàng bán giữ `sales_contract_line_id` từ dòng PR.
3. Số lượng đề nghị không vượt hạn mức còn lại của dòng PR = min(SL dòng PR, SL đã đặt PO `DONE`) − SL GIR khác đang chiếm; luồng A còn không vượt hạn mức giao còn lại của dòng HĐ. Hạn mức được kiểm tra khi Gửi duyệt và Duyệt; GIR `DRAFT` không chiếm hạn mức (03 §10.1).
4. UI hiển thị lượng đã nhập thực tế theo cặp dòng PR và mã thực tế (dòng PR → PO → GRR → GR `APPROVED`, cộng nhiều đợt nhập; chưa nhập = 0). Chỉ để tham khảo, không phải hạn mức.
5. Luồng A/C kế thừa mã thực tế từ PO theo dòng PR. ĐNXK dùng mã chính và không đổi mã. Phê duyệt một cấp.
6. **GR tham chiếu (luồng A/C):** mỗi dòng GIR hiển thị tối đa **một GR và kho tương ứng** — GR `APPROVED` đầu tiên của đúng cặp (dòng PR, mã thực tế) trong chuỗi PR → PO → GRR → GR. Chưa có GR được duyệt → để trống. Khi GR đầu tiên được duyệt, hệ thống tự cập nhật trên mọi dòng GIR liên quan, kể cả GIR `WAITING_FOR_APPROVE`/`APPROVED`; GR tiếp theo không ghi đè. Không đổi số lượng đề nghị hay trạng thái GIR; không giữ chỗ hay phân bổ tồn (03 §3a).
7. Tình trạng nhập kho (Chưa nhập kho / Nhập kho một phần / Đã nhập kho) thuộc **PO** (§A.9), không thuộc GIR.
8. GR được dòng GIR chưa `CANCELED` hiển thị làm GR tham chiếu thì không được Thu hồi (03 §2.2).

### B.2 Luồng B/D — trực tiếp từ tồn kho (`AVAILABLE_STOCK`)

**OA6.3b (D01, D09-N, D12-N):** GIR chỉ lập theo PR nguồn (A hàng bán, C vật tư). Luồng B/D (`AVAILABLE_STOCK`, xuất tồn cho HĐ khác) đã gỡ cùng nguồn HĐ/Sales, duyệt hai bước, quyền `GIR.SALES_CONFIRM`, cờ kho `allow_available_stock_issue` và cột `issue_type` (phân loại hàng bán/vật tư giữ ở `category`, lấy từ PR). GI chỉ dùng lô có HĐ nguồn = HĐ của GIR. Các mô tả B/D còn lại trong mục này là lịch sử. Migration `1734480000000-RetireAvailableStockIssue`.
1. Không cần PR. Chọn tồn theo **Kho → Sales nguồn → HĐ nguồn → Product** (CT16): một GIR chỉ **một HĐ nguồn → một HĐ đích**, một Sales nguồn và một kho; được chọn nhiều Product. Mượn từ HĐ nguồn, Sales hoặc kho khác → lập GIR riêng.
2. Chỉ chọn kho có `allow_available_stock_issue`. Ví dụ hợp lệ: kho hàng thừa chờ bán; không hợp lệ: kho dự án, kho bảo hành/hàng hỏng.
3. UI hiển thị tồn khả dụng theo kho, người phụ trách và Product. Luồng B: số lượng ≤ min(hạn mức giao dòng HĐ còn lại, tồn khả dụng); luồng D: ≤ tồn khả dụng. Được lưu `DRAFT` khi chưa đủ tồn; **bắt buộc đủ tồn khả dụng khi Gửi duyệt**, kiểm tra lại khi Sales nguồn đồng ý và khi Quản lý kho duyệt; GIR không giữ chỗ tồn; GI kiểm tra lại khi thực xuất.
4. Luồng B: ngừng từ OA6.3a (D01), gỡ ở OA6.3b. Luồng D: không cần PR hay dòng HĐ, **bắt buộc ghi mục đích sử dụng**.
5. **Hai bước duyệt tuần tự** (ngoại lệ): người phụ trách nguồn hàng đồng ý → Quản lý kho duyệt. Người phụ trách nguồn hàng có thể khác Sales của HĐ nhận hàng. GIR chỉ `APPROVED` sau bước Quản lý kho; tồn được kiểm tra lại khi duyệt.
6. GIR đã Gửi duyệt không sửa trực tiếp; muốn sửa (kể cả giảm số lượng) phải Thu hồi về `DRAFT`, sửa, Gửi duyệt lại và duyệt lại từ bước người phụ trách nguồn hàng.

### B.3 Product được Sales xác nhận (đã gỡ tại OA6.3a)

**OA6.3a (D01, D09):** luồng đề xuất/xác nhận mã giao đã gỡ (bảng `sales_contract_line_products`, quyền `SALES_CONTRACT.PROPOSE_PRODUCT`/`CONFIRM_PRODUCT`, API, UI). Mã nội bộ xác định tại dòng PR; GIR kế thừa qua dòng PR nguồn, không mapping lại. Mô tả cũ dưới đây chỉ để tra cứu.
Dòng hàng bán (A, B) tham chiếu `sales_contract_line_id` và một Product. PM có thể lưu `DRAFT` với Product chưa được Sales xác nhận cho dòng HĐ; **Gửi duyệt bị chặn** cho đến khi Sales xác nhận; sau đó PM chủ động Gửi duyệt (không tự động). UI hiển thị số lượng HĐ, đã đề nghị ở GIR khác, còn được đề nghị. Dòng vật tư (C, D) không áp dụng.

### B.4 GI và hoàn thành xuất (mọi luồng)

**OA6.3c (D01, D11-N):** nguồn xuất và cách chọn lô/SN theo [03 §4](03-BUSINESS-RULES.md#4-gi--đã-chốt). INV5.1 áp dụng OUT-GI-03 cho cả trường hợp chỉ có một lô hợp lệ.
1. Quản lý kho lập GI: chọn dòng GIR cần xuất và số lượng; kiểm tra tồn khả dụng tại GI (03 §4). Chỉ xuất lô của đúng dòng PR của dòng GIR, cùng kho và Product; hàng không SN người dùng chọn lô và số lượng (OA6.3c, không FIFO).
2. Với PN quản lý SN, chọn đúng số SN khả dụng; Gửi duyệt GI giữ chỗ; Duyệt GI trừ tồn thực tế.
3. Nhiều GI có thể xuất từng phần của một GIR, tại nhiều kho thuộc Nhóm kho của GIR. Người có `GIR.COMPLETE` thuộc nhóm ứng viên phụ trách Nhóm kho "Xác nhận hoàn thành xuất" (hiệu lực cho cả GIR, xét mọi GI ở mọi kho) → GIR `COMPLETED`, giải phóng phần chưa xuất khỏi hạn mức (03 §10.3). *Superseded (INV5.1):* "Quản lý kho … từ màn hình GI"; mục 1 "Quản lý kho lập GI" thay bởi nhân viên kho tại kho được phân công.

### B.5 Luồng tạo ĐNXK và PXK theo Common (INV5.1)

1. **ĐNXK:** HĐ List → Row Action Menu **Tạo ĐNXK** (BA-C3-06; nhãn cũ "Xuất hàng cho HĐ") → popup chọn dòng PR đủ điều kiện (PR `DONE`, dòng còn hạn mức theo SL đã đặt PO `DONE`, luồng A còn hạn mức dòng HĐ; một phân loại A hoặc C). Action chỉ hiện khi HĐ có ít nhất một dòng như vậy — cùng quy tắc với popup và Gửi duyệt → **Create ĐNXK**. Popup chỉ chọn dòng; tại Create số lượng mặc định = số lượng còn được đề nghị xuất, sửa được. Nhóm kho dự án hiển thị chỉ đọc. Không tạo bản ghi trước khi Lưu/Gửi.
2. Duyệt ĐNXK theo ứng viên Nhóm kho, được thực hiện khi chưa có ĐNNK/PNK. Trang chi tiết ĐNXK hiển thị kho thực tế, PNK nguồn và tiến độ nhập/xuất theo dòng và theo kho, cập nhật khi đọc; chưa nhập thì để trống.
3. **PXK:** danh sách ĐNXK Đã duyệt đủ điều kiện (Common List Source Selection) → chọn ĐNXK và kho (thuộc Nhóm kho của ĐNXK, thuộc kho được phân công, có dòng đủ điều kiện) → **Create PXK** chỉ nạp dòng có tồn khả dụng đúng nguồn tại kho và còn hạn mức, số lượng mặc định = min(tồn khả dụng, hạn mức còn lại) → chọn lô/SN (Nháp được lưu khi chưa chọn xong) → Gửi giữ chỗ → Duyệt theo ứng viên Chi nhánh của kho → trừ tồn.
4. Ví dụ: dòng PR 10 nhập 6 ở HCM và 4 ở HN → một ĐNXK 10 → PXK HCM 6 và PXK HN 4 → Hoàn thành xuất.

## D. Dùng chung hàng tồn giữa các khách hàng (lịch sử)
**OA6.3b:** xuất tồn cho HĐ khác ngoài MVP; hàng nhập theo dòng PR của HĐ A chỉ xuất cho GIR theo đúng dòng PR đó. Đoạn sau là lịch sử: Hàng nhập từ PR của HĐ khách A thuộc trách nhiệm Sales phụ trách HĐ A. GIR theo PR (A/C) của HĐ khách B **không** được xuất hàng đó; chỉ GIR `AVAILABLE_STOCK` (B/D) được dùng, khi Sales quản lý nguồn đồng ý và Quản lý kho duyệt (§B.2). Hoàn bù giữa HĐ/Sales là quyết định thủ công, không tự động. Lịch sử SN phải thể hiện nguồn nhập thực tế và nguồn xuất riêng biệt.

## E. Lịch sử SN
- Từ module **Tồn kho**, mở **Tồn hiện tại** để chuyển Tổng hợp, Theo lô hoặc Theo SN. Mở **Lịch sử giao dịch** để tra PN/SN, xem luân chuyển và truy vết chứng từ. Theo lô dùng menu dòng lô không SN để mở Thông tin hàng hóa hoặc Lịch sử cập nhật. Theo SN dùng liên kết Tra cứu SN. Tại Tra cứu SN, thao tác trực tiếp trên card Thông tin hàng hóa theo quyền và trạng thái INV-CUR-01…03. Xem [INV-UI-001](architecture/FRONTEND.md#inv-ui-001).
- Tìm theo SN (không phân biệt hoa thường, bỏ khoảng trắng đầu/cuối); khi SN trùng giữa PN khác nhau phải phân biệt theo PN.
- Trạng thái hiện tại: trong kho, đang giữ chỗ (GI Chờ duyệt) hoặc đã xuất (03 §5a).
- Nguồn nhập: PR → PO → GRR → GR → SN; kèm kho, vị trí lịch sử, bảo hành nếu có.
- Nguồn xuất: GIR → GI → HĐ (GIR gắn HĐ ở cấp chứng từ; dòng hàng bán thêm dòng HĐ).
- **Phạm vi nghiệm thu INV3.3/3.4 (BA 12/12/2026).** INV3.3 tra SN còn tồn và SN đã xuất, hiển thị giao dịch nhập/xuất còn hiệu lực với liên kết PNK/PXK. Chuỗi chứng từ nguồn đầy đủ thuộc INV3.4, tích hợp vào Inventory hiện có. BA đã nghiệm thu INV3.4 cùng UI-01–06 và đóng E03b, E03 tổng thể. Xem E03a/E03b trong [Acceptance Tests](05-ACCEPTANCE-TESTS.md).
- Không còn mặc định 'PO yêu cầu xuất' ở hai loại GIR; PO nhập vẫn được truy xuất.
- Chỉ hiển thị SN thuộc phạm vi kho được phép xem tồn kho.
- MVP chỉ hiển thị lịch sử Inventory còn hiệu lực; lần nhập đã bị Thu hồi GR không xuất hiện ở lịch sử SN (lịch sử Duyệt/Thu hồi xem ở GR).

## F. Giao diện chứng từ
Mọi chứng từ dùng cùng cấu trúc tab: **Thông tin chung**, **Người phê duyệt**, **Hồ sơ đính kèm**, **Ghi chú**. GR có thêm tab **Chi tiết hàng nhập kho** (SN và thông tin nhập thực tế). MVP chỉ cần file đính kèm và ghi chú cơ bản.

PR, PO, ĐNNK và PNK (INV1) dùng thứ tự tab **Thông tin chung**, **Hồ sơ**, **Người phê duyệt**, **Ghi chú**, **Lịch sử** theo Common Document Page; PNK thêm **Chi tiết hàng nhập kho**. ĐNXK/PXK chuyển ở milestone xuất kho; INV5.1 chốt áp dụng cùng thứ tự tab (03 §12). PR mới chụp danh sách loại hồ sơ khi lưu lần đầu. Người có quyền quản lý chuẩn bị hồ sơ trong Create/Edit và lưu cùng PR, hoặc dùng **Lưu hồ sơ** trong View. Có bản giấy và file đính kèm độc lập. Người có quyền quản lý có thể nhập metadata chung của hồ sơ với cả hai giá trị của Có bản giấy. PR cũ giữ hồ sơ trống. Xem [DOSSIER-001 đến DOSSIER-009](03-BUSINESS-RULES.md#hồ-sơ-chứng-từ).

## G. Truy vết luồng hàng hóa (INV1 BA-06)
1. Gốc là dòng PR. Luồng: HĐ → dòng PR → dòng PO → dòng ĐNNK → dòng PNK → lô/SN → dòng ĐNXK → PXK; phân nhánh khi một dòng PR có nhiều PO hoặc nhiều đợt nhập/xuất (03 §5a TRACE-01…06).
2. Mở từ dòng PR, dòng PO, PNK, lô tồn kho hoặc SN. Mỗi nút hiển thị mã, trạng thái, số lượng dự kiến/đang xử lý/thực tế, người tạo/xem xét/duyệt và thời điểm theo lịch sử thực tế; xem nhanh và mở chứng từ theo quyền; chứng từ không có quyền chỉ hiện mã + trạng thái (INV-Q07).
3. INV3.4 giữ luồng truy vết gốc dòng PR và bổ sung **Tra cứu SN** trong Tồn kho. Từ các màn Inventory, mở Tra cứu SN theo SN đã chọn và quay lại ngữ cảnh nguồn. Xem nguồn nhập và đích xuất thực tế, cùng workflow của từng chứng từ trong vòng còn hiệu lực. Bố cục và phân quyền nút theo [INV-UI-001](architecture/FRONTEND.md#inv-ui-001) và TRACE-04.

## Quy ước thuật ngữ và tên bảng
HĐ = Sales Contract (`sales_contracts`); PR = Purchase Requisition (`purchase_requisitions`); PO = Purchase Order (`purchase_orders`); GRR = Goods Receipt Request (`goods_receipt_requests`); GR = Goods Receipt (`goods_receipts`); GIR = Goods Issue Request (`goods_issue_requests`); GI = Goods Issue (`goods_issues`). Các bảng dòng dùng hậu tố `_lines`. Tham chiếu chi tiết xem `01-MVP-SCOPE.md`.
