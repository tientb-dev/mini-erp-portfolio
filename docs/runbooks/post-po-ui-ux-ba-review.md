# Post-PO Common UI/UX Refinement (Phase B) · Chờ Independent Review (Phase C) và BA

Ngày kiểm chứng 07/12/2026. Nhánh `feat/post-po-ui-ux-refinement`, baseline `732eaf6` (main sau Phase A, cây trùng `a0d3ba6`). Không đổi Business Rule, Authorization, Workflow, API hay schema.

## Hạng mục

| Mục | Nguyên nhân gốc | Thay đổi |
| --- | --- | --- |
| B1 Header DataGrid | Theme đặt `--DataGrid-containerBackground` (MUI X v7); MUI X 9.17 tô header filler bằng `--DataGrid-t-header-background-base` lấy từ `palette.DataGrid.headerBg`. Mọi cột list dùng `width` cố định. | `palette.DataGrid.headerBg` + viền dưới cho filler (theme). DataTable: cột có `flex` lấy `width` khai báo làm `minWidth`. PO/PR/HĐ list thêm `flex` cho cột văn bản dài; ngày PO 128→150 (header "Ngày giao dự kiến" bị cắt). |
| B2 Trạng thái grid | Dải sáng giữa header `#E8EEF5` và dòng chẵn `#F5F7FA` quá hẹp; hover `#EDF2F7` trùng header; selected `#EFF5FF` gần trùng dòng chẵn. | Hover `#E6EFFC` (sắc xanh), selected `#D6E4FA`, selected+hover `#CADCF7` (token mới) cho DataTable và ScrollTable. Header giữ nguyên. |
| B3 Inline validation SL | `issues` chỉ tính sau khi bấm Lưu/Gửi duyệt. | Trước hành động: vượt hạn mức/thừa thập phân báo ngay khi gõ; rỗng/0 báo khi rời ô; gõ lại ẩn lỗi "đang nhập dở" tới lần rời ô sau. Hành động vẫn kiểm toàn bộ và focus lỗi đầu. |
| B3.1 Hạn mức sửa | Grid chỉ có "SL còn được đặt" (`remainingToOrder`), validation dùng `availableQuantity`. | Tooltip trung tính ở ô SL đặt (`ValidationTooltip hint`) và lỗi `quantityLimitHeld` nêu "còn được đặt N + số lượng PO này đang giữ" khi hai giá trị khác nhau. Không thêm nguồn tính hạn mức. |
| B4 Bắt buộc theo hành động | Helper "Bắt buộc khi gửi duyệt." chỉ hiện khi đã lỗi. | Helper trung tính luôn hiện ở Người duyệt, Ngày giao dự kiến, Điều khoản thanh toán, Địa điểm giao hàng; chuyển đỏ khi Gửi duyệt thiếu. `*` vẫn chỉ cho bắt buộc khi Lưu. |
| B5 Lịch sử trống | `DocumentHistoryTable` trả `Typography` trần. | Dùng `DocumentEmptyState` (icon History). |
| B6 Xóa dòng PO | Riêng PO thiếu `color="error"` (HĐ, PR, Hồ sơ, Workflow, File đã có). | Thêm `color="error"`. |
| B6.1 Đổi mã PO | Quyết định BA. | `SwapHorizontalCircleOutlined` (chỉ bản compact của PO). |
| B7 Ngữ cảnh Thêm hàng | Popup lọc theo NCC + tiền tệ nhưng không hiển thị. | Description readonly "NCC **…** · tiền tệ **…** (theo PO)"; empty phân biệt "không còn dòng cần đặt" và "không khớp từ khóa". |

Common bị ảnh hưởng: `theme.ts`, `DataTable`, `ScrollTable`, `DocumentNumericInput` (`onBlur`), `ValidationTooltip` (`hint`), `PersonPickerField` (gợi ý danh sách ưu tiên hơn helperText khi mở), `DocumentHistoryTable`. FRONTEND.md đồng bộ: COMMON-DOC-GRID-001, COMMON-EDITABLE-GRID-002, FE-VALIDATION-001, *Header grid, trường View và dialog*.

## Kiểm chứng

- Web `vitest run`: 31 file, 240 test pass (thêm test B3/B3.1/B4 và B7). Build (`tsc --noEmit` + vite) pass. Web không có script lint. API không đổi nên không chạy API regression.
- Chromium, API + PostgreSQL `mini_erp_test` (dữ liệu tạo qua service thật: PR 8 dòng tên dài, hai NCC, PO nháp giữ 2/3, PO chờ xác nhận có lịch sử). 1366×768 và 2560×1440. Ảnh: [`docs/screenshots/post-po-ui-ux/`](../screenshots/post-po-ui-ux/).
- Resize cột flex vẫn kéo hẹp được (165→100→50px). Cuộn ngang ở 1366 giữ nguyên.
- Review độc lập (subagent): sửa lỗi cờ "đã rời ô" không được reset khi gõ lại và fallback tên NCC; xác minh lại ảnh 07/08.

## Ngoài phạm vi, cần BA quyết định

1. Grid dòng PO (`ScrollTable`, cột cố định) vẫn tràn ngang nhẹ ở 2560; cột cuối nằm dưới cột Thao tác sticky. Đề xuất cho cột văn bản dài của ScrollTable co giãn tương tự B1.
2. PR cũng có Người duyệt/Người tiếp nhận chỉ bắt buộc khi Gửi duyệt; có thể áp cùng helper B4.
3. Lịch sử có dữ liệu sát tiêu đề "Hàng hóa" bên dưới (khoảng cách nhỏ hơn trạng thái trống).
4. Danh sách PR: nút Làm mới bị đẩy về cuối hàng thứ hai ở 1366 (đã tồn tại trước Phase B).
