# INV2.4 — Quantity Validation (QTY-001)

Trạng thái: **BA Acceptance: PASS** (INV2.4, gồm follow-up BA01, BA02). Baseline `main` `c04dc51`; branch `feat/inv2.4-quantity-validation`.
Nguồn nghiệp vụ: [03 §1e QTY-001](../03-BUSINESS-RULES.md), [05 §I.6 I-QT-01…09](../05-ACCEPTANCE-TESTS.md), [ADR-0019 §5](../architecture/decisions/ADR-0019-inventory-inbound-common.md), [INV1 spec](inv1-inventory-specification.md) (INV-Q08, M7, B07).

## 1. Quy tắc và quyết định BA

| Loại hàng | Tối thiểu | Tối đa | Thập phân |
|---|---:|---:|---|
| Có SN | 1 | 999.999.999 | Không |
| Không SN | 0,01 | 999.999.999,99 | Tối đa 2 |
| Mã tạm, dòng HĐ | 0,01 | 999.999.999,99 | Tối đa 2 |

- **BA01 (toàn vẹn DB):** DB từ chối số lượng sai precision, kể cả SQL trực tiếp; không làm tròn/cắt (1,255 ≠ 1,26; 0,001 ≠ 0; 2,999 ≠ 3). Không dùng trigger.
- **BA02 (biên trên):** phần nguyên tối đa 9 chữ số, áp cho số lượng **từng dòng chứng từ** HĐ → PR → PO → ĐNNK → PNK → ĐNXK → PXK (gồm chi tiết PNK, lô, phân bổ của dòng PXK). Thay đề xuất 13 chữ số trước đó.
- Số dư/tổng hợp (`inventories`, `inventory_lots`, `received_quantity`, `inventory_transactions`): chỉ ràng buộc ≤ 2 chữ số thập phân, không có biên trên, giữ quy tắc dấu hiện có (≥ 0).
- Không làm tròn/cắt ở frontend, backend, database. Cờ SN luôn đọc từ `products.is_serial_tracked` phía server.

## 2. Audit matrix (trước → sau)

| Chứng từ / bảng | Trước | Vấn đề | Sau INV2.4 |
|---|---|---|---|
| HĐ `sales_contract_lines` | 18,3; service ≤ 3 chữ số | Sai QTY-001 | `isQuantity`; DB CHECK dòng |
| PR `purchase_requisition_lines` | 18,3; ≤ 3 chữ số, int ≤ 15 | 3 chữ số; không kiểm SN | `isQuantity`; SN-nguyên ở Lưu/Gửi/Duyệt; DB CHECK dòng |
| PO `purchase_order_lines.quantity` | 18,3; `@IsPositive` | Không giới hạn; không kiểm SN khi mapping/đổi mã | `@IsQuantity`; SN-nguyên trên mã hiệu lực (thay thế → mã PR → mapping mã tạm) ở Lưu/Gửi/Duyệt; DB CHECK dòng |
| PO `received_quantity` | 18,3 | — | Tổng hợp: CHECK ≤ 2 chữ số |
| ĐNNK `goods_receipt_request_lines` | 18,3; `@IsPositive` | Như PO | `@IsQuantity`; SN-nguyên Tạo/Lưu/Gửi/Duyệt; DB CHECK dòng |
| PNK `goods_receipt_lines`, `goods_receipt_details` | 18,3 | Kế thừa ĐNNK | DB CHECK dòng |
| ĐNXK `goods_issue_request_lines` | 18,3; `@IsPositive` | Không giới hạn; remaining tính float | `@IsQuantity`; SN-nguyên; remaining phần trăm nguyên; DB CHECK dòng |
| PXK `goods_issue_lines`, `goods_issue_line_lots` | CHECK `quantity = trunc(quantity)` | Chặn hàng không SN có số lẻ | Bỏ CHECK nguyên; service `isQuantity` + SN-nguyên; DB CHECK dòng |
| `goods_issue_line_allocations` | 18,3 | Phân bổ tính float | Phần trăm nguyên; DB CHECK dòng |
| `inventories`, `inventory_lots`, `inventory_transactions` | 18,3 | So sánh/cộng trừ float | Phần trăm nguyên; CHECK ≤ 2 chữ số |
| UI ô số lượng | precision 3; ĐNNK/ĐNXK/PXK `type="number"` | Lệch backend, không theo locale | `quantityIssue`/`QuantityInput` chung; hint qua `formatQuantity` |

## 3. Backend

- `apps/api/src/common/quantity.ts`: `isQuantity` (`/^(?!0+(?:\.0+)?$)\d{1,9}(?:\.\d{1,2})?$/`), `@IsQuantity()`, `quantityHundredths` và `sumHundredths` (throw nếu giá trị hoặc tổng ngoài số nguyên an toàn, trước mọi so sánh/ghi), `assertSerialQuantities(m, from, params)` (lỗi `SERIAL_QUANTITY_NOT_INTEGER` 422).
- Kiểm SN trong transaction của PR/PO/ĐNNK/ĐNXK (tạo, sửa, Gửi, Duyệt) và PXK (tạo, sửa, Gửi). Thất bại → rollback toàn bộ: mã, mapping (`purchase_requisition_line_products`), số lượng không đổi.
- Phép tính JS trên số lượng (tồn, giữ chỗ, phân bổ, còn lại) dùng phần trăm nguyên: một dòng ≤ 1e11, tổng ~90.000 dòng tối đa vẫn < 2^53. SQL dùng `numeric` chính xác.
- Cột không ép scale trả văn bản đúng như lúc ghi (`2`, `2.5`, dữ liệu cũ `2.00`). Client dùng giá trị số. Lịch sử dòng HĐ so chuỗi nên đọc `round(quantity, 2)` (chính xác vì CHECK).
- Không đổi quyền, workflow, hạn mức, phân bổ, reservation, dossier, Public Demo.
- Thông báo lỗi nêu khoảng 0,01–999.999.999,99; DTO lỗi định dạng trả 400; PR/HĐ giữ `PR_INVALID_LINE`/`SC_LINE_QUANTITY_INVALID` 422.

## 4. Migration M7 `QuantityPrecision1735776000000`

- `LINE_QUANTITY_COLUMNS` (10 cột dòng chứng từ), `AGGREGATE_QUANTITY_COLUMNS` (7 cột số dư/tổng hợp).
- Up:
  1. `LOCK TABLE … IN SHARE MODE` mọi bảng số lượng, `products`, `purchase_requisition_line_products`.
  2. Preflight: giá trị khác `round(x, 2)`; dòng chứng từ > 999999999.99; dòng PR/PO/ĐNNK/PNK/ĐNXK/PXK của hàng SN có số lẻ. Có vi phạm → `throw` liệt kê `bảng.cột id=… value=… (lý do) [product=…]` (tối đa 200 dòng), transaction rollback, **không sửa dữ liệu**.
  3. `ALTER COLUMN … TYPE numeric USING round(q, 2)` (chính xác nhờ preflight) + `ADD CONSTRAINT chk_<bảng>_<cột>_qty001 CHECK (q = round(q, 2) [AND q <= 999999999.99])`.
  4. Thay CHECK nguyên của `goods_issue_lines`, `goods_issue_line_lots` bằng `quantity > 0`.
- Down: dừng nếu một giá trị không vừa `numeric(18,3)` (|q| ≥ 1e15, chỉ có thể ở số tổng hợp) — nêu bảng, cột, id, không đổi gì; từ chối nếu PXK/lô PXK có số lẻ (không khôi phục được CHECK nguyên); ngược lại bỏ CHECK QTY-001, trả `numeric(18,3)` (không mất dữ liệu) và khôi phục CHECK nguyên.
- Rollback ứng dụng: down M7 trước; nếu đã có PXK lẻ thì down dừng → BA quyết xử lý dữ liệu, không tự sửa.
- Chỉ chạy trên DB Test cô lập (clone template). Chưa chạy DEV/PROD. M2d (`WarehouseBranchRequired`) vẫn không đăng ký.

## 5. Frontend

- `shared/utils/quantity.ts`: `quantityIssue`, `QUANTITY_PRECISION`, `quantityHundredths`, `formatQuantity` (hiển thị theo locale, I-QT-04). `shared/components/QuantityInput.tsx` cho ô ngoài lưới.
- Lưới PR/PO/HĐ: precision 2; PO báo `po.quantityIntegerLimit` khi > 9 chữ số; báo `qty.serialWhole` khi mã đích có SN mà số lẻ.
- ĐNNK, ĐNXK, PXK: `QuantityInput`; nút tạo khóa khi có ô sai; tổng lô PXK và "còn được xuất" tính phần trăm nguyên; các hint số lượng (còn lại, khả dụng lô, PR/đã nhập) hiển thị theo locale.
- `ChangeProduct`: mã đích có SN + số lượng lẻ → Alert lỗi nêu mã, số lượng và cách sửa; nút Xác nhận khóa.
- Hành vi nhập `.5`/`,5`/`0.5`/`0,5` giữ nguyên (C-02).

## 6. Acceptance (API, PostgreSQL Test)

Test trong `apps/api/src/outbound.int.spec.ts` (block `INV2.4`), `sales-contract-lines.int.spec.ts`, `procurement.int.spec.ts`; Web `shared/utils/quantity.test.ts`, `QuantityInput.test.tsx`, `purchase-needs.test.tsx`.

| ID | Kiểm | Kết quả |
|---|---|---|
| I-QT-01 | SN 1.5/0.25 ở PR; 1.5 ở ĐNXK, PXK; mapping SN ở PO/ĐNNK (I-QT-07) | 422 `SERIAL_QUANTITY_NOT_INTEGER` |
| I-QT-02 | 10.25 non-SN PR → PO (0.1/0.2/9.95) → ĐNNK → PNK → lô → ĐNXK 2.55 → PXK 0.3 (0.1 + 0.2) và 2.25 | Tồn `10.25 → 7.70`, giữ chỗ về 0; vượt còn lại 2.26 bị chặn |
| I-QT-03 | API: 10.255 (số, chuỗi), 0, âm, `1e2`, 0.001. **SQL trực tiếp** trên cả 10 cột dòng: 1.255, 0.001, 2.999, 1000000000, 999999999.991 → vi phạm `chk_*_qty001`; 7 cột tổng hợp: +0.001 → vi phạm CHECK; 1.25, 0.01, 999999999.99 lưu nguyên văn | Đạt |
| I-QT-04 | `10.50` → "10,5" (vi), "10.5" (en); `2`/`2.00` → "2"; `formatQuantity` | Đạt (Vitest) |
| I-QT-05 | M7 gặp 3 chữ số / dòng vượt tối đa / SN lẻ; down gặp tổng hợp 1e15 | Dừng, liệt kê, không đổi dữ liệu; sau sửa chạy được; down/up giữ giá trị |
| I-QT-06 | Dòng HĐ 1.255, 999999999.999, 1000000000 | `SC_LINE_QUANTITY_INVALID` |
| I-QT-07 | Mã tạm → SN tại PO: 2 hợp lệ, 2.5/0.25 chặn (PO, mapping, số lượng không đổi); → không SN 2.5, 2.75 hợp lệ. ĐNNK 1.5 → SN chặn, → không SN hợp lệ; mã thành SN sau khi lưu → Gửi bị chặn | Đạt |
| I-QT-08 | PXK non-SN 2.25 | Đạt (API + UI) |
| I-QT-09 | Biên: HĐ 999999999.99 lưu đúng; `isQuantity` 0.01/1/999999999/999999999.99 hợp lệ, 0/-0.01/0.001/2.999/1000000000/999999999.999/1e9 bị chặn; PR/ĐNXK 1000000000 bị chặn; PR 999999999.99 lưu đúng; Web `quantityIssue` cùng biên (SN 1, 999999999) | Đạt |

## 7. B07 — Tooltip số lượng (CLOSED)

- Nguyên nhân 1: tooltip lỗi hiện khi focus và che ô dòng dưới khi gõ (không chặn click nhờ `disableInteractive`).
- Nguyên nhân 2: lưới HĐ chỉ bọc `ValidationTooltip` khi có lỗi → khi giá trị vừa hợp lệ, input remount và mất focus.
- Sửa: `ValidationTooltip` ẩn popper (`visibility: hidden`) khi gõ ký tự/Backspace/Delete, hiện lại khi rời ô; `ScLineGrid` luôn bọc tooltip (title rỗng khi hợp lệ), như `PoLineGrid`. Không đổi layout.

## 8. Quyết định và giới hạn đã được BA chấp nhận

Không còn câu hỏi mở. BA đã chấp nhận:

- BA01: DB không silent rounding (`numeric` không ép scale + CHECK).
- BA02: dòng chứng từ tối đa 9 chữ số phần nguyên, 2 chữ số thập phân.
- Quy tắc SN enforce ở backend, không dùng trigger cross-table.
- Số dư/tổng hợp có giới hạn kỹ thuật riêng (≤ 2 chữ số thập phân; down M7 dừng nếu giá trị không vừa `numeric(18,3)`), không áp biên trên của dòng chứng từ.
- Chuỗi số của API thay đổi theo schema mới (`2`, `2.5`, `2.00`); consumer hiện hữu xử lý theo giá trị số (đã rà: không có so sánh chuỗi số lượng; lịch sử HĐ đọc `round(q, 2)`).
- Kiểm tra trình duyệt ở 1366 px là đủ cho phạm vi dialog.
- B07 CLOSED.

## 9. Kết quả kiểm chứng

- API Jest (PostgreSQL Test): 37 suite, 437/437. Web Vitest: 34 file, 267/267. `pnpm -r build`, web `tsc -b`, `git diff --check`: đạt.
- Trình duyệt (Test DB cô lập, fixture dựng bằng test tạm đã xóa; user fixture `purchaser`, `warehouse`, `pm`, `sales`; 1366 px; vi và en). Ảnh `.playwright-mcp/inv24-*.png` (gitignore, không commit):

| Màn hình | Kiểm | Kết quả |
|---|---|---|
| HĐ lưới (sales) | 2.5, 1.255; tooltip khi focus/gõ; lỗi → hợp lệ → lỗi | Gõ đúng ký tự, tooltip ẩn khi gõ, không mất focus |
| PO lưới + Đổi mã (purchaser, en) | Mã tạm 2.5 → RT-1 (SN) | Alert giải thích, Xác nhận khóa (`inv24-po-map-sn.png`) |
| | → CB-1, Lưu | Lưu; DB: `2.5`, CB-1 |
| | 2.555 / 1000000000 / 0 / 2.75 | "at most 2 decimal places" (`inv24-po-precision.png`) / "at most 9 digits" / "above zero" / vượt còn đặt 2.5; focus giữ nguyên |
| ĐNNK (warehouse, en) | 1.555, 1000000000 | "From 0.01 to 999,999,999.99, at most 2 decimal places" |
| | 1.5 → RT-1 | Chặn, Xác nhận khóa (`inv24-grr-map-sn.png`); → CB-1 tạo được; DB `1.5`, CB-1 |
| PXK (warehouse, vi) | 2,255 / 1000000000 / 2,25 | Lỗi khoảng hợp lệ, nút tạo khóa / tạo được (`inv24-gi-vi.png`); DB dòng và lô `2.25`; nhãn lô "khả dụng 10,25" |
| ĐNXK (pm, vi) | Router (SN) 1,5; cable 1,5; 1000000000 | SN báo nguyên dương, nút khóa (`inv24-gir-sn-vi.png`); cable hợp lệ; biên báo lỗi; router 1 + cable 1,5 tạo được, DB đúng |
