# Pre-PROD UI Follow-up (UI-F01, UI-F02)

Baseline: `main` ff392ef (COM3 #73, CI PASS). Phạm vi: hai follow-up BA APPROVED trong [COM3.3](com3-3-common-action-availability-implementation.md) và [Gap Analysis](po0-gap-analysis.md). Không đổi nghiệp vụ, API, permission, schema.

## UI-F01 — Bố cục bảng SN của PXK

**Root cause.** PXK Create/Edit/View dùng `DetailPageLayout naturalFlow` cho mọi tab (vì tab khác có bảng hàng hóa `below` dưới tabs), nên trang không thuộc chuỗi fill của FRONTEND §11. Để bảng không kéo dài vô hạn, INV5.4 đặt cứng `maxHeight` cho các bảng trong `GiAllocationWorkspace`/`GiStockPickers`. Ở 1366×768 vùng main cao hơn khung 47 px, footer sticky che thanh phân trang bảng SN; ở 1920×1080 bảng bị chặn ở ~330 px, bỏ trống ~270 px.

**Giải pháp (tái sử dụng Common layout, không component mới).**
- `GiCreatePage`, `GiDetailView`: `naturalFlow={tab !== 'details'}` — tab Chi tiết hàng xuất kho là fill page; các tab khác giữ nguyên hành vi.
- `GiAllocationWorkspace`: workspace là `data-fill-grow` (grid một hàng `minmax(0,1fr)` từ md); mỗi cột theo `fillColumn` (chỉ phần `data-fill-grow` co lại).
- Bảng hàng hóa, bảng lô, bảng chọn SN, bảng phân bổ đã lưu: `DataTable fill` thay `maxHeight` cố định; `SerialPicker`/`LotPicker`/`GiSavedAllocation` là `data-fill-grow`.
- Màn thấp/điện thoại (ngoài `fillMedia`) giữ hành vi chuẩn: cao theo nội dung, vùng main cuộn.

**Verification** (Chromium, Vite dev, API/DB bản sao riêng của Test INV5.6; `available-serials` mock 3.000 SN theo phương pháp INV5.4). Tràn main = `scrollHeight − clientHeight` của `[data-main-scroll]`.

| Kịch bản | Trước 1366 | Sau 1366 | Trước 1920 | Sau 1920 |
|---|---|---|---|---|
| 3.000 SN: tràn main / đáy phân trang SN / đỉnh footer | 47 / 732 / 707 (bị che) | 0 / 685 / 707 | 0 / 750 / 1019 | 0 / 983 / 1019 |
| Trang 2 | 47 | 0, phân trang 685 | 0 | 0, 983 |
| Tìm SN (1 dòng) | 0 | 0, bảng co theo nội dung | 0 | 0 |
| Chọn/bỏ chọn SN | PASS | PASS | PASS | PASS |
| Dòng lô (ít dữ liệu) | 0 | 0, không khoảng trắng thừa | 0 | 0 |
| PXK View (đã duyệt), tab chi tiết | — | 0, phân trang 603/539 < 707 | — | — |
| Tab Thông tin chung | 33 (natural flow) | 33, không đổi | 0 | 0 |

Ảnh: `docs/screenshots/pre-prod-ui/f01-*`. Hiệu năng: logic dữ liệu/lọc/virtualization không đổi (chỉ chiều cao khung); chưa đo lại thời gian 5 lượt như COM3.3.

## UI-F02 — Nhãn action Lưu

- Key chung mới `doc.save` ("Lưu"/"Save") cạnh `doc.submit`; footer 7 chứng từ (HĐ, PR, PO, ĐNNK, PNK, ĐNXK, PXK) và nhãn action của dialog kết quả dùng key này.
- Bỏ `pr.saveDraft`, `scDoc.saveDraft` ("Lưu nháp") và `grr.save` (key dùng chung sai chỗ cho 5 chứng từ). Text PO/ĐNNK/PNK/ĐNXK/PXK không đổi.
- `ActionButton action="save" variant="outlined"` giữ nguyên; không đổi trạng thái, validation, API, hành vi lưu. Không thay "Lưu nháp" ở ngữ cảnh khác (không còn chỗ nào trong UI).
- Canonical: FRONTEND COMMON-DOC-FOOTER-001 (nhãn Lưu) và §11 (tab bảng phân bổ PXK).
- Evidence: footer PR "Hủy bỏ | Lưu | Gửi duyệt", HĐ "Hủy bỏ | Lưu | Chốt hợp đồng" (`f02-pr-footer.png`, `f02-hd-footer.png`); PXK `f01-after-*` ("Lưu").

## UI-F03 — Căn đường viền Footer với thanh thu gọn Sidebar (BA bổ sung)

**Root cause.** Hai thanh đáy tự lấy chiều cao từ nội dung, không chung token: footer chứng từ = viền 1 + 12 + nút 36 + 12 ≈ 61px; thanh thu gọn sidebar = viền 1 + 8 + IconButton small ~32 + 8 ≈ 49px → viền trên lệch 12px (1366: 707 vs 719).

**Giải pháp.** Token `tokens.bottomBar = 61` (config/theme.ts); `DetailPageLayout` footer và thanh thu gọn `SideNav` cùng `minHeight: tokens.bottomBar` (border-box), thanh sidebar căn giữa dọc. Không offset riêng PXK; padding, nút, semantic footer COM3 không đổi (footer vẫn 61px).

**Verification** (PXK View + List PXK): 1366 mở rộng/thu gọn: footer 707 = sidebar 707; 1920: 1019 = 1019. List không có footer: chỉ thanh thu gọn sidebar cao 61px (trước 49px), nội dung List không đổi. Ảnh `bars-before-1366-expanded.png`, `bars-after-*`.

## Kiểm tra
- `tsc --noEmit` (web) PASS; vitest `procurement.test.tsx`, `sales-contracts`, `outbound`: 66/66 PASS (test PR/HĐ đổi sang "Lưu"); `src/shared` + `src/app` 90/90 PASS. Lint và full regression để CI.

## Remaining risks
- UI-F03: trên thiết bị cảm ứng (nút 44px) footer cao hơn 61px nên hai viền có thể lệch; desktop thẳng hàng.
- Chiều cao bảng giờ phụ thuộc viewport: màn 600–900 px rộng (một cột) trong `fillMedia` chưa chụp kiểm.
- Không đo lại thời gian 3.000 SN.
- PO/ĐNNK/PNK/ĐNXK chỉ đổi key (text giữ nguyên), không chụp lại footer.

**Clean reload (đóng checkpoint):** List PXK, PXK View/Edit tab chi tiết, thu gọn sidebar — không lỗi console.

**Trạng thái: BA APPROVED** UI-F01, UI-F02, UI-F03. Rủi ro được BA chấp nhận: không benchmark lại 3.000 SN; không kiểm responsive 600–900 px và thiết bị cảm ứng trong checkpoint này; không chụp thêm footer PO/ĐNNK/PNK/ĐNXK; thanh thu gọn sidebar cao thêm 12px trên trang List. Lưu ý quy trình: checkpoint này cập nhật canonical docs sau implementation; từ checkpoint sau áp dụng Docs First đúng thứ tự.
