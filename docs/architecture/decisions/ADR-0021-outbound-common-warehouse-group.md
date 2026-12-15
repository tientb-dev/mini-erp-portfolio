# ADR-0021: Outbound theo Common — ĐNXK theo Nhóm kho, PXK theo kho vật lý

- **Trạng thái:** Đã chấp nhận — INV5.1 BA PASS (14/12/2026), gồm O1–O5
- **Nguồn quyết định:** [INV5.0](../../runbooks/inv5.0-outbound-discovery.md) Q1–Q9, [INV5.0b](../../runbooks/inv5.0b-warehouse-group-discovery.md) B1–B11, [runbook INV5.1](../../runbooks/inv5.1-outbound-specification.md)
- **Thay thế một phần:** [ADR-0010](ADR-0010-gir-limits-approval-completion.md) (người hoàn thành xuất, quyền theo kho), mô hình "GIR một kho" của ADR-0012/0013 và OA6.3b. Quy tắc: [03](../../03-BUSINESS-RULES.md) WH-GROUP-001…003, §3, §3b, §4, §10; [04 §Quyền ĐNXK và PXK](../../04-PERMISSIONS.md#quyền-đnxk-và-pxk)

## Bối cảnh

Một dòng PR có thể nhập nhiều kho. Với GIR một kho, PM phải biết kho vật lý và chia hạn mức qua nhiều GIR. ĐNXK/PXK còn dùng engine `wf` cũ, đọc ngầm theo kho và người duyệt theo `user_warehouses` (INV5.0 §4). INV5.0b xác nhận lõi tồn kho đã tính theo kho của GI và theo dòng PR, không theo kho của GIR.

## Quyết định

1. **Nhóm kho** là Master Data mới (Common Master Data). Mỗi kho thuộc đúng một Nhóm kho (`warehouses.warehouse_group_id`, khóa sau khi kho đã dùng). Nhóm kho độc lập với Chi nhánh.
2. **Nhóm kho dự án** là một cấu hình hệ thống duy nhất (không hardcode mã/tên). ĐNNK chỉ chọn kho thuộc nhóm; ĐNXK tự xác định nhóm.
3. **GIR** tham chiếu `warehouse_group_id`, không tham chiếu kho vật lý. **GI** giữ `warehouse_id` do người lập chọn; kho phải thuộc Nhóm kho của GIR và thuộc `user_warehouses` của người lập.
4. **Không đổi lõi tồn kho:** chọn lô/SN theo dòng PR + mã + kho của GI, giữ chỗ/xuất/giải phóng theo kho của GI, Σ GI theo dòng GIR trên mọi kho dưới khóa dòng GIR. Thứ tự khóa giữ ARCHITECTURE §2.2.
5. **Common Workflow** (mẫu `grr-workflow.ts`: vòng, bước, task, Chuyển giao, thông báo) cho GIR và GI; bỏ engine `wf` cho hai loại này, không duy trì song song.
6. **Ứng viên:** `GIR_APPROVE` khóa theo Nhóm kho, dùng chung cho Hoàn thành xuất cùng `GIR.COMPLETE` (O2) (mở rộng khóa thành viên nhóm ứng viên bên cạnh `branch_id`); `GI_APPROVE` khóa theo Chi nhánh của kho thực xuất (INV2.2 nguyên trạng). Không fallback.
7. **Scope W:** ĐNXK — Nhóm kho chứa ít nhất một kho của người dùng; PXK — kho của PXK. Không đọc ngầm.
8. **Thông tin động:** kho thực tế, PNK nguồn, tiến độ nhập/xuất theo dòng/kho trên GIR tính khi đọc (read model), không lưu, không đổi workflow GIR.
9. **Giá:** `GI.VIEW_PRICE` cho giá trị xuất theo lô thực xuất (INV-FIN-04), mặc định theo 04 (O3); GIR không có giá.
10. **Nhóm kho dự án** đổi được chỉ khi chưa phát sinh chứng từ nhập/xuất liên quan, kể cả Đã hủy (O1). Hoàn thành xuất gửi Common Notification phân biệt đủ/thiếu (O5). PM mặc định `GIR.CREATE`/`GIR.VIEW` C, SALES không mặc định; grant legacy xử lý ở INV5.2 (O4).
11. **Migration:** `warehouse_group_id` theo mẫu Chi nhánh M2a–M2d (nullable → Admin gán qua UI → NOT NULL ở bản sau). PROD preflight chỉ đọc, dừng khi có dữ liệu không tương thích. Không backfill/adapter cho GIR cũ; Dev chỉ reset khi BA duyệt, Test reset theo AGENTS.

**Phân kỳ BA chốt tại INV5.2.** Catalog, grant và nhóm ứng viên ĐNXK được cấu hình ở W4. API ĐNXK tiếp tục áp quyền và workflow hiện hành đến INV5.3. W3 lưu Nhóm kho trên ĐNXK trước khi áp scope và eligibility mới lên chứng từ. API PXK áp Common Authorization và kiểm ứng viên theo Chi nhánh ở INV5.2. [Roadmap INV5](../../runbooks/inv5.1-outbound-specification.md#6-roadmap).

## Phương án loại

- **GIR một kho (PA1):** UX kém khi hàng phân tán; buộc chia hạn mức thủ công.
- **Phân bổ số lượng theo kho trên GIR:** thêm tầng cam kết, phải duyệt lại khi hàng về kho khác — trái B7.
- **Nhóm kho làm Data Scope riêng / kho thuộc nhiều nhóm:** phức tạp, không có nhu cầu (B1).
- **Lập PXK trước khi có hàng:** thay bởi B10.

## Hệ quả

- Inbound thêm validation kho ∈ Nhóm kho dự án (không đổi workflow đã nghiệm thu).
- Guard "kho đã dùng" và ngừng kho xét ĐNNK/PNK/PXK, không xét ĐNXK.
- Tests outbound dùng kho trên GIR phải viết lại ở INV5.3/5.4.

**Triển khai PXK tại INV5.4.** Migration `1736985600000-GoodsIssueCommonWorkflow` tạo vòng và người duyệt dự kiến trên PXK, bảng nút duyệt và thông báo. Up/down yêu cầu bảng PXK rỗng. Dừng và báo BA khi có PXK trước khi áp dụng migration, theo kiểm soát preflight và kế hoạch triển khai. [Runbook INV5.4](../../runbooks/inv5.4-gi-common-document.md).
