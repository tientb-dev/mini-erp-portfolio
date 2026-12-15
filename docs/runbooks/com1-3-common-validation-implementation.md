# COM1.3 — Common Validation Implementation & Compliance

- **Trạng thái:** **BA ĐÃ NGHIỆM THU** — Architecture Review PASS, UI/UX Review PASS, BA UAT **4/4 PASS**; COMMON-VAL-01 đạt kỳ vọng, không yêu cầu refinement.
- **Baseline:** `main` @ `a7b8ff3` (PR #70, main CI PASS).
- **Căn cứ:** [Audit COM1.1](com1-1-common-architecture-compliance-audit.md), quyết định BA COM1.2 (BA-Q1 = A, BA-Q2 = A), [FE-VALIDATION-001](../architecture/FRONTEND.md#fe-validation-001), [COMMON-UI-CHECKLIST-001](../architecture/FRONTEND.md#common-ui-checklist-001).

## 1. Root cause và giải pháp

`PersonPickerField` đã hỗ trợ lỗi trường từ trước. Lỗi COMMON-VAL-01 đến từ phần điều phối: ĐNXK/PXK tự dựng shell, không có Common điều phối validation, nên PXK báo bằng banner `ValidationMessage` và ĐNXK khóa nút. Giải pháp gồm ba phần:

1. Hook Common tối thiểu điều phối "lần bấm hành động" và "mở tab → focus trường".
2. ĐNXK/PXK tính lỗi trường, lỗi tab và lỗi grid từ lần bấm hành động cùng giá trị hiện tại.
3. Test hợp đồng (contract test) và Quality Gate trong FRONTEND.md để chặn tái diễn.

## 2. Common hook API

`useActionValidation(setTab)` trong `apps/web/src/shared/components/DocumentValidation.tsx`:

| Thành phần | Trách nhiệm |
|---|---|
| `attempt: 'save' \| 'submit' \| null` | Lần bấm hành động gần nhất; giữ đến lần bấm sau (đổi tab không mất lỗi) |
| `begin(action)` | Gọi khi bấm Lưu/Gửi duyệt |
| `reveal(tab, fieldId)` | Mở tab, rồi cuộn và focus `#fieldId` ngay khi phần tử có trong DOM (`MutationObserver`, không timeout); bấm lại sẽ focus lại. Observer disconnect khi focus xong, khi component unmount hoặc khi có reveal mới (cleanup của effect) |

**Feature** chịu trách nhiệm điều kiện nghiệp vụ, thứ tự lỗi, thông báo, và truyền `error`/`helperText`/`invalid`. Không có engine, schema registry hay metadata. Mở rộng duy nhất ở Common hiện có là `QuantityInput.required` (opt-in): ô rỗng là lỗi khi đã yêu cầu validation. Consumer cũ không bị ảnh hưởng.

## 3. Findings đã xử lý

| ID | Kết quả |
|---|---|
| F-01 COMMON-VAL-01 | PXK, ĐNXK: Person Picker có helper "Bắt buộc khi gửi duyệt." và chuyển sang lỗi đỏ "Chọn người phê duyệt." khi Gửi duyệt; tab Người phê duyệt có `*`/`aria-invalid`; mở tab và focus dropdown; lỗi giữ qua đổi tab; chọn người duyệt thì xóa đúng lỗi đó. Người duyệt mất điều kiện → lỗi trường "Người duyệt dự kiến đã mất điều kiện…" |
| F-02 | ĐNXK không disable Lưu/Gửi duyệt theo dữ liệu nhập. Vẫn disable khi: request/hồ sơ đang xử lý, đang kiểm người duyệt, chưa có Nhóm kho, hoặc Edit chưa có thay đổi (Lưu). Lưu Nháp vẫn cho phép thiếu người duyệt; người duyệt đã chọn nhưng mất điều kiện chặn Lưu tại trường (COMMON-DOC-SAVE-001) |
| F-03 | Hook `useActionValidation`, áp dụng cho ĐNXK/PXK. Các editor khác chưa chuyển (theo phạm vi) |
| F-07 | **NOT A DEFECT.** PXK đã dùng `useBeforeUnload` của react-router (dòng `GiCreatePage.tsx` ~302). Grep `beforeunload` ở COM1.1 không bắt được hook này. Trình duyệt: trang dirty → `beforeunload` bị chặn (true); sau Lưu không cảnh báo. ĐNXK cũng hiện hộp thoại beforeunload khi dirty |
| F-08 | Contract test outbound + test hook + helper `src/test/helpers/validation.ts` (`expectFieldError`, `expectFocused`) |
| F-09 | PXK bỏ banner cho người duyệt; banner chỉ còn cho lỗi grid/phân bổ (giữ cơ chế INV5.5/5.6) và hồ sơ (cấp chứng từ, kèm tab Hồ sơ `invalid`). ĐNXK: lỗi số lượng hiện bằng tooltip ô + hàng thông báo grid (COMMON-EDITABLE-GRID-002) |
| F-11 | Dùng `po.approverRequired` cho cả hai; xóa khóa `gir.pickApproverToSubmit` (không còn consumer) và bỏ câu nhắc người duyệt ở `footerAside` của ĐNXK (đã có helper tại trường) |

Phát sinh khi browser review, đã sửa trong phạm vi:
- Ô số lượng rỗng ở ĐNXK được focus nhưng không đỏ → thêm `QuantityInput.required`.
- Helper lỗi nhiều dòng trong ô grid hẹp làm vỡ chiều cao dòng → chuyển sang chế độ `grid` (tooltip).
- Khi Gửi duyệt không còn bị khóa, Lưu `contained` động (F-05) thành hai nút chính → Lưu của ĐNXK luôn `outlined`, như PXK/PO. Policy F-05 chung vẫn để COM3.

## 4. Xác minh các mục NOT VERIFIED (COM1.1)

| Mục | Kết luận | Evidence |
|---|---|---|
| Footer PR | **Finding mới F-12 (P2) → COM3.** Editor PR không có nút **Hủy bỏ**: `DocDetailView.tsx` chỉ render Hủy bỏ khi `isPo \|\| isGrr`; PR rời form bằng mũi tên Back (có dirty guard). Thứ tự còn lại đúng: Hủy chứng từ → Lưu nháp → Gửi duyệt | static |
| Price visibility PNK | **COMPLIANT.** API chỉ trả `finance` khi có `GR.VIEW_PRICE` (`gr.service.ts`), UI chỉ render khi có dữ liệu | `apps/api/src/price-authorization.int.spec.ts` |
| Lỗi backend gắn trường | HĐ, PR, PNK, PXK: **COMPLIANT** (`fieldIssue` → tab + ô/trường). PO, ĐNNK, ĐNXK: **Deferred (P3), finding độc lập**: lỗi backend hiện ở `ActionResultDialog` (ĐNNK/PO chuyển tab Hồ sơ khi đổi mẫu). Không phụ thuộc việc dùng hook (ĐNXK đã dùng hook nhưng chưa map `fieldIssue`) | static |

## 5. Documentation & prevention

- FRONTEND.md: FE-VALIDATION-001 thêm *Điều phối validation* (hook, ranh giới Common/feature, ba cấp lỗi, ranh giới action availability, phạm vi áp dụng, chuyển dần); COMMON-UI-CHECKLIST-001 thêm mục **4a Validation Contract Quality Gate**.
- Skill `mini-erp-ui-ux` và `feature-pr`: chỉ thêm tham chiếu tới mục canonical, không nhân bản nội dung.
- Audit COM1.1 ghi quyết định BA, trạng thái finding và F-12. Gap Analysis có mục COM1. Graphify (`graphify update .`) đã cập nhật.

## 6. Verification Matrix

| Kiểm tra | Kết quả |
|---|---|
| Web typecheck `tsc --noEmit` | PASS |
| Hook tests `DocumentValidation.test.tsx` (tab chưa mount, field render muộn, reveal lần hai) | PASS 2/2 |
| Outbound targeted (3 contract test mới + 21 cũ) | PASS 24/24 |
| Consumer Common bị ảnh hưởng: shared, procurement, sales-contracts, architecture test | PASS (20 file, 161 test) |
| Full web vitest (thêm, vì `QuantityInput` là Common) | 335/336. 1 fail `sales-contracts` AO3.1 F04 khi chạy song song (timing 1,1 s); chạy riêng PASS 3/3, file PASS 17/17; test này không dùng code đã đổi. Chưa kết luận chắc chắn là flaky |
| `git diff --check` | PASS |
| Browser 1366×768 (container cô lập `mini-erp-com13-browser`, API 3173, web 5273, Public Demo) | PASS, xem §7 |

Không chạy API/integration suite (không đổi backend), không lặp lại Inventory UAT.

## 7. Screenshot (`docs/screenshots/com1-3/`)

| Ảnh | Nội dung |
|---|---|
| `01-pxk-submit-no-approver-after.png` | **After COMMON-VAL-01** trên PXK: dropdown viền đỏ, lỗi tại trường, tab `Người phê duyệt *`, không banner. *Before*: evidence BA trên GI-2026-000004 (banner, dropdown không đỏ, tab không đánh dấu) |
| `02-pxk-save-draft-without-approver.png` | PXK Lưu Nháp không người duyệt → Lưu thành công (Nháp) |
| `03-gir-multiple-errors-first-quantity.png` | ĐNXK: số lượng rỗng được focus trước, ô đỏ + tooltip + hàng "1 ô cần sửa" |
| `04-gir-submit-no-approver.png` | ĐNXK Gửi duyệt thiếu người duyệt: tab `*`, dropdown đỏ, focus |
| `05-gir-save-draft-without-approver.png` | ĐNXK Lưu Nháp không người duyệt → thành công |

Đã kiểm thêm bằng script trên trình duyệt: focus = `gi-draft-approver`; đổi tab rồi quay lại vẫn `aria-invalid=true`; PXK dirty → `beforeunload` bị chặn.

**Dữ liệu:** chỉ trên container cô lập mới tạo cho COM1.3 (dựng theo công thức INV5.6). Để có ĐNXK Nháp, đã hủy GI-2026-000003 (PXK nháp do review tạo) và thu hồi GIR-2026-000001 trên DB cô lập. Không chạm Dev/UAT INV5.6/Prod.

## 8. Checklist BA UAT

1. PXK Create: đủ phân bổ, chưa chọn người duyệt → Gửi duyệt: mở tab Người phê duyệt (`*`), dropdown đỏ "Chọn người phê duyệt.", con trỏ ở dropdown, **không** có banner.
2. Đổi sang tab khác rồi quay lại: lỗi vẫn còn. Chọn người duyệt: lỗi và dấu `*` biến mất.
3. PXK Lưu khi chưa có người duyệt: lưu Nháp thành công.
4. ĐNXK Edit: nút Lưu/Gửi duyệt bấm được khi dữ liệu chưa hợp lệ (Lưu chỉ khóa khi chưa có thay đổi).
5. ĐNXK: xóa số lượng một dòng và bỏ người duyệt → Gửi duyệt: focus ô số lượng (đỏ, tooltip, hàng "1 ô cần sửa"), tab Người phê duyệt đồng thời có `*`; sửa số lượng → Gửi duyệt lần nữa → focus dropdown người duyệt.
6. ĐNXK Lưu Nháp không người duyệt: thành công. Có người duyệt hợp lệ → Gửi duyệt mở hộp xác nhận như trước.
7. PXK: lỗi phân bổ lô/SN vẫn hiển thị như INV5.5/5.6.

## 9. Backlog, blocker, giới hạn

- F-12 (PR thiếu Hủy bỏ ở footer) → COM3 cùng F-04/F-05. F-10 → COM2/COM3. F-06 giữ nguyên.
- Lỗi backend gắn trường cho PO/ĐNNK/ĐNXK: deferred finding độc lập (P3), không gắn với việc migrate hook.
- Editor HĐ/PR/PO/ĐNNK/PNK chưa dùng hook (theo phạm vi).
- Test HĐ AO3.1 F04: fail 1 lần trong full web suite (335/336), chạy riêng PASS. **Chưa kết luận chắc chắn là flaky**; theo dõi ở các lần CI sau.
- Tên file dùng `com1-1-…`, `com1-3…` thay `com1.1-…`, `com1.3…`: `COM1` là tên thiết bị dành riêng của Windows, Git for Windows từ chối đường dẫn có phần tên `com1` trước dấu chấm.
- Không có blocker.
