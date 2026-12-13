# INV5.0b — Warehouse Group & Outbound Feasibility Discovery

**Trạng thái:** BA chấp thuận kết quả discovery (14/12/2026); quyết định ghi tại [INV5.1](inv5.1-outbound-specification.md). Chỉ tài liệu: không đổi code, schema, migration, test, dữ liệu hay rule canonical.
**Ngày:** 14/12/2026 · **Tiếp nối:** [INV5.0](inv5.0-outbound-discovery.md) · **Baseline:** `main` = `61077ec`, CI PASS
**Thuật ngữ:** ĐNXK = GIR, PXK = GI, NK = Nhóm kho. **PA1** = hiện tại (một GIR thuộc một kho vật lý). **PA2** = phương án BA đang ưu tiên (GIR theo NK, GI theo kho vật lý).

## 1. Kết luận

**PA2 khả thi với thay đổi vừa phải.** Lõi tồn kho không phải viết lại: hạn mức còn lại của GIR, chọn lô/SN, giữ chỗ, xuất và GR tham chiếu đều **đã** tính theo kho của GI hoặc theo dòng PR, không theo kho của GIR (bằng chứng ở §2). Thay đổi tập trung ở bốn điểm:
1. Danh mục NK và `warehouses.warehouse_group_id`.
2. Header GIR: đổi `warehouse_id` thành `warehouse_group_id`; GI tự mang kho vật lý của mình.
3. Ứng viên duyệt GIR theo NK (ứng viên GI theo Chi nhánh dùng nguyên INV2.2).
4. Ràng buộc kho của ĐNNK theo NK dự án.

**Khuyến nghị:** chọn PA2 và gộp vào INV5.1–5.4 (không thêm engine, không thêm tầng phân bổ theo kho trên GIR).

## 2. Bằng chứng hiện trạng

| Điểm | Bằng chứng | Ý nghĩa cho PA2 |
|---|---|---|
| GIR/GI đều có `warehouse_id NOT NULL` | `1731628800000-OutboundChain.ts:45,64` | Cần đổi schema GIR |
| GI chép kho từ GIR | `gi.service.ts:38-41`, `:60` (`gir.warehouse_id`) | Đổi nguồn: kho do người lập GI chọn |
| Chọn lô/SN lọc theo kho **của GI** + dòng PR + Product | `gi.service.ts:133,147,272,299` | Tái sử dụng nguyên |
| Giữ chỗ/xuất/giải phóng theo kho của GI | `gi.service.ts:83,95,114`; `inventory.service.ts:34,87,168` (khóa `inventories` theo kho) | Tái sử dụng nguyên; mỗi GI một kho nên khóa vẫn trong một kho |
| Σ GI Chờ duyệt + Đã duyệt ≤ dòng GIR tính trên **mọi GI**, không lọc kho | `gi.service.ts:311-324` (`checkGirRemaining`) | Hạn mức dùng chung giữa kho **đã đúng** |
| Tạo/gửi/duyệt GI khóa GIR `FOR UPDATE` | `gi.service.ts:220-235` | Chống xuất vượt khi hai kho gửi đồng thời: đã có |
| GR tham chiếu và lượng đã nhập theo (dòng PR, mã), trả kho của GR | `inbound.service.ts:4,34-40` (`FirstReceipt.warehouseId`), `gir.service.ts:273-276` | Thông tin kho/PNK nguồn động: **đã có** |
| Thu hồi PNK kiểm GIR theo dòng PR, không theo kho | `gr.service.ts:450-455` | Không đổi |
| Hạn mức HĐ/PR của GIR không dùng kho | `gir.service.ts:422-479` | Không đổi |
| Hoàn thành/Thu hồi GIR xét mọi GI của GIR | `gir.service.ts:129-176` | Không đổi điều kiện, chỉ đổi kiểm quyền |
| Ứng viên theo Chi nhánh: nhóm `branchScoped`, thành viên khóa theo `branch_id` | `candidate-group-registry.ts`, `candidate-eligibility.ts:38` | GI dùng lại; GIR cần khóa theo NK |
| Workflow Common của ĐNNK (vòng/bước/task) | `inbound/grr-workflow.ts` | Mẫu cho GIR/GI (đã đề xuất ở INV5.0) |
| Kho bị khóa Chi nhánh / chặn ngừng khi GIR dùng kho | `master-data/branches.ts:20`, `catalog-status.ts:49` | Chuyển điều kiện sang GI (và NK) |
| Truy vết đọc GIR qua dòng GI | `inventory-trace.ts:118,130,249` | Chỉ đổi cột hiển thị kho → NK |
| Tests | `outbound.int.spec.ts` 53 `it`, `inbound.int.spec.ts` 84, `branches.int.spec.ts` 9 | Ca outbound dùng kho trên GIR phải viết lại theo NK |

## 3. So sánh phương án

| Tiêu chí | PA1 — GIR một kho | PA2 — GIR theo NK, GI theo kho |
|---|---|---|
| PM phải biết kho vật lý | Có; hàng ở 2 kho → 2 GIR, chia hạn mức thủ công | Không |
| Hàng của một dòng PR nhập nhiều kho | Phải lập nhiều GIR | Một GIR, nhiều GI |
| Người duyệt GIR | Theo kho/Chi nhánh | Theo NK |
| Người duyệt GI | Theo Chi nhánh của kho | Theo Chi nhánh của kho GI (giống PA1) |
| Schema | Không đổi | NK mới, GIR đổi cột kho, GI tự chọn kho |
| Lõi tồn kho, hạn mức, concurrency | Không đổi | Không đổi (§2) |
| Inbound | Không đổi | Thêm ràng buộc kho ĐNNK ∈ NK dự án |
| Phạm vi đọc GIR của nhân viên kho | Theo kho | Theo mọi kho thuộc NK (rộng hơn) |
| Rủi ro | Thấp, nhưng UX kém khi hàng phân tán | Vừa: migration GIR, đổi tests outbound |

## 4. Impact analysis

| Lĩnh vực | Tái sử dụng | Điều chỉnh | Xây mới |
|---|---|---|---|
| Data model | `warehouses`, `branches`, tồn/lô/SN | `goods_issue_requests.warehouse_id` → `warehouse_group_id`; GI giữ `warehouse_id`, kiểm kho ∈ NK của GIR | Bảng `warehouse_groups` (Common Master Data: mã, tên, Active, lịch sử); `warehouses.warehouse_group_id` (một kho ≤ một NK) |
| Inbound | Workflow ĐNNK, ứng viên Chi nhánh | Picker/validation kho khi lập, sửa, Gửi ĐNNK: kho ∈ NK dự án | — |
| Workflow | Common Workflow ĐNNK; nhóm Chi nhánh cho GI | `candidate_members` thêm khóa NK (cạnh `branch_id`), hoặc nhóm toàn cục nếu Q2 = một NK | — |
| Authorization | Scope A/C/G (INV5.0 Q1) | Scope W của GIR = NK có ít nhất một kho thuộc `user_warehouses`; GI giữ W theo kho | — |
| Inventory | Giữ chỗ/xuất/giải phóng, hạn mức GIR chung, khóa GIR | — | — |
| Lifecycle | Hoàn thành, Thu hồi GIR, Thu hồi PNK | Hoàn thành xuất: kiểm quyền theo NK, không theo kho (Q4) | — |
| Traceability | Chuỗi dòng PR → lô → dòng GIR → GI; GR tham chiếu động | Hiển thị NK trên GIR, kho trên GI | — |
| UI | Common Document Page, list source selection, grid lô/SN | GIR: chọn NK (mặc định NK dự án); GI: chọn kho trong NK ∩ kho của người dùng, chỉ hiện dòng có tồn tại kho đó | Danh mục NK; tiến độ dòng GIR theo kho (đã xuất/đang giữ theo kho, tính khi đọc) |
| Master data | Khóa Chi nhánh khi kho đã dùng | Điều kiện "kho đã dùng" xét GI thay GIR; khóa NK của kho khi đã dùng | — |

## 5. Invariant cần bảo vệ

1. Mua cho HĐ nào xuất cho HĐ đó: GI chỉ xuất lô của đúng dòng PR + mã + kho của GI (giữ nguyên).
2. Σ GI Chờ duyệt + Đã duyệt mỗi dòng GIR ≤ số lượng dòng GIR, **tính trên mọi kho**, dưới khóa GIR.
3. Mỗi GI đúng một kho vật lý, kho ∈ NK của GIR tại thời điểm lập/Gửi/Duyệt.
4. Giữ chỗ không vượt tồn từng kho (khóa `inventories` theo kho).
5. GIR không giữ chỗ, không kiểm tồn, duyệt được khi chưa có ĐNNK/PNK.
6. Thông tin kho, PNK nguồn, tiến độ trên GIR tính khi đọc; không sửa nội dung, không duyệt lại GIR.
7. Hoàn thành xuất chặn khi còn GI mở ở **bất kỳ** kho nào.
8. ĐNNK hàng mua cho HĐ chỉ nhập kho thuộc NK dự án.

## 6. Rủi ro

| Rủi ro | Mức | Đối ứng |
|---|---|---|
| Đổi NK của kho sau khi đã có chứng từ làm GIR mở "mất" kho | Trung bình | Khóa NK của kho khi đã dùng (như BRANCH-002) |
| Nhân viên kho đọc được GIR của kho khác trong NK | Thấp (theo ý BA) | Ghi rõ trong 04; GI vẫn giới hạn kho |
| Hàng nhập vào kho ngoài NK trước khi có ràng buộc | Trung bình | Preflight liệt kê ĐNNK/PNK/lô ở kho không thuộc NK dự án |
| Tồn của một dòng PR ở kho người lập GI không có quyền | Thấp | UI chỉ hiện kho người dùng thuộc; người khác lập GI tại kho đó |
| Tests outbound viết lại nhiều | Vừa | Làm cùng INV5.3/5.4 (đằng nào cũng đổi engine) |

## 7. Migration

- Dev/Test: theo AGENTS, reset khi BA duyệt; không adapter/backfill để giữ GIR cũ.
- PROD (preflight chỉ đọc, dừng nếu sai): đếm GIR/GI hiện có (giả định = 0 như Q10); liệt kê kho chưa có NK; liệt kê ĐNNK/PNK chưa Hủy và lô còn tồn ở kho không thuộc NK dự án.
- `warehouse_group_id` theo mẫu M2a–M2d: nullable → Admin gán qua UI → NOT NULL ở bản sau (không đoán theo tên). M2d của Chi nhánh không thuộc phạm vi.
- Nếu PROD có GIR: không tự đổi kho → NK; dừng và báo BA.

## 8. Câu hỏi BA

Chỉ những điểm tài liệu và mô tả PA2 chưa trả lời.

| # | Câu hỏi | Đề xuất | Tác động |
|---|---|---|---|
| B1 | Một kho thuộc tối đa **một** NK? | Có (FK đơn) | Nhiều NK cần bảng nối và luật chọn NK — phức tạp hơn |
| B2 | Có bao nhiêu NK trong MVP; NK khác "dự án" có dùng cho GIR không? | Cho nhiều NK, GIR chọn NK (mặc định dự án); ứng viên GIR khóa theo NK | Nếu chỉ một NK: nhóm ứng viên GIR toàn cục, đơn giản hơn |
| B3 | "NK dự án" xác định thế nào? | Cờ duy nhất trên NK (một NK dự án) | Cần để ràng buộc ĐNNK và mặc định GIR |
| B4 | Hoàn thành xuất: ai được làm? | Ứng viên/quyền `GIR.COMPLETE` theo NK (người duyệt GIR) | Theo kho thì một kho không thể quyết thay kho khác |
| B5 | Nhân viên kho đọc GIR: mọi GIR của NK có kho mình, hay chỉ GIR có hàng/GI ở kho mình? | Mọi GIR của NK | Phương án sau cần điều kiện động theo tồn — phức tạp, dễ lộ/thiếu |
| B6 | ĐNNK vật tư (C) cũng bắt buộc NK dự án? | Có — mọi PR đều thuộc HĐ (03 §1) | Nếu không, cần tiêu chí phân biệt |
| B7 | Tiến độ trên dòng GIR theo kho có cần hiện ở list không, hay chỉ ở chi tiết? | Chỉ chi tiết | List thêm cột tổng hợp theo kho tốn truy vấn |

Không hỏi lại: Common Workflow, scope A/C/G/W, không fallback ứng viên, QTY-001, chọn lô theo dòng PR, không FIFO/B/D/điều chuyển.

## 9. Cập nhật roadmap

| Checkpoint | Thay đổi so với INV5.0 |
|---|---|
| INV5.1 Đặc tả | Thêm NK, invariant §5, trả lời B1–B7 và Q1–Q9 của INV5.0 |
| **INV5.1a NK (mới)** | Danh mục NK, `warehouses.warehouse_group_id` (nullable, Admin gán), khóa NK khi kho đã dùng, ràng buộc kho ĐNNK. Nhỏ, độc lập, nên làm trước |
| INV5.2 Authorization & ứng viên | Thêm W theo NK cho GIR, khóa ứng viên theo NK (B2) |
| INV5.3 ĐNXK Common | GIR theo NK; tiến độ theo kho tính khi đọc |
| INV5.4 PXK Common | GI chọn kho trong NK; kiểm kho ∈ NK; tests đồng thời hai kho cùng dòng GIR |
| INV5.5, INV5.6 | Không đổi; 5.6 thêm UAT E2E nhập hai kho → một GIR → hai GI |

## 10. Kiểm chứng

Đọc source và migration như §2; không chạy test, build, trình duyệt hay DB. Số `it` đếm bằng grep.
