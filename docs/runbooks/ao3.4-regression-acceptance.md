# AO3.4 · Regression & Acceptance — CLOSED, BA ACCEPTED

Ngày: 2026-12-02. Chỉ chạy kiểm tra, không đổi code.

## Trạng thái findings (31/31)

| Đợt | Kết quả | Runbook |
|---|---|---|
| AO3.1 | 6/6 BA ACCEPTED | (theo ADR-0018 / ORGANIZATION-AUTHORIZATION, BA-N-11) |
| AO3.2 | 18/18 CLOSED, BA ACCEPTED | [ao3.2-common-ui.md](ao3.2-common-ui.md) |
| AO3.3 | 7/7 CLOSED, BA ACCEPTED (gồm tinh chỉnh cuối F26) | [ao3.3-specific-ui.md](ao3.3-specific-ui.md) |

## Regression

| Kiểm tra | Kết quả |
|---|---|
| API full (`pnpm --filter api test`, Jest, DB `mini_erp_test`) | 28 suites, **359/359 PASS** (190 s). Log lỗi constraint PostgreSQL trong output là từ test âm, đúng mong đợi. |
| Web full (`pnpm --filter web test`, Vitest) | 28 files, **223/223 PASS** |
| API `tsc --noEmit` + `nest build` | PASS |
| Web `tsc --noEmit` + `vite build` | PASS (chỉ cảnh báo chunk > 500 kB, có từ trước) |
| `git diff --check` | PASS |

Bộ test API bao phủ nghiệp vụ, phân quyền, data scope, membership (BA-N-11) và workflow HĐ/PR (`procurement.int.spec`, `user-membership.int.spec`, …); bộ test Web bao phủ permissions, administration, procurement, workflow. Không có lỗi hồi quy; không thêm test.

## Mục UI chuyển tiếp

| Mục | Kết quả | Căn cứ |
|---|---|---|
| Header Danh mục/Hệ thống ở 900–1100px | Không phát hiện vấn đề | Breakpoint `min-width:900px`; AppBar full-width, cụm phải (tiêu đề, 2 dropdown, Ngôn ngữ, Thông báo, Tài khoản) ước tính ~600px. Rà code, chưa đo trên trình duyệt. |
| Bước PR Bị từ chối / Thu hồi / Đã hủy | Đúng quyết định BA F30 | `DocDetailView`: chỉ `DRAFT` → Khởi tạo "Đang khởi tạo"; trạng thái khác giữ quy tắc trước AO3.3 (Khởi tạo Hoàn thành; node `REJECTED` → Bị từ chối; node vô hiệu → Chưa đến bước). Unit test `components.test.tsx` (state `rejected`), stepper `creating`. |
| Product Picker cuộn nhiều hàng, popup Phân công lại, lịch sử HĐ/PR, readonly Luồng xử lý PR, trang 500 | Chỉ unit test PASS | Test DB không có hàng hóa/HĐ/PR. |

## Giới hạn kiểm tra

- Không kiểm tra trình duyệt: cần đăng nhập; agent không đọc thông tin admin trong `.env`. Screenshot F20, F26, F30 đã được BA nghiệm thu, không chụp lại.
- F17 trên dữ liệu thật: theo AO3.3, BA kiểm tra trên UAT.

## Backlog

- Đo header ở 900–1100px với tài khoản nhiều quyền và ngôn ngữ EN (nhãn dài hơn).
- UAT trực quan các mục chỉ có unit test ở bảng trên khi có dữ liệu HĐ/PR.
- Web bundle > 500 kB (code-split) — có từ trước, ngoài AO3.

## Git và dữ liệu

- AO3 merge vào `main` qua PR #26 (branch `feat/ao3-ui-ux-hardening`), merge commit `8fbcb43`. CI `test-build` PASS (4m42s). Các thay đổi trước AO3 (AO0.3/AO1/AO2) được commit riêng ở PR dọn baseline `chore/ao-baseline-cleanup`.
- Automated regression chỉ dùng Test DB `mini_erp_test`. Không reset/seed/sửa Dev/UAT, không Clean Reset.

**Trạng thái: CLOSED – BA ACCEPTED (2026-12-02).** AO3 đóng: 31/31 findings và AO3.4 được BA nghiệm thu; giới hạn kiểm tra và backlog ở trên được BA chấp nhận.
