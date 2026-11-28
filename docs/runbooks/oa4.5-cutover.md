# OA4.5 · Cutover Workflow Eligibility

Phạm vi được BA phê duyệt ngày 29/11/2026. OA4.0–OA4.4 đã nghiệm thu. D05 cho phép bỏ membership pool legacy và Clean Reset hai database Dev/Test đã xác minh. [Quyết định D01–D07](oa4.0-current-state-review.md) · [Bàn giao OA4.4](oa4.4-ui-revision-ba-review.md)

## Kiến trúc đích và rollback

- Migration `RetirePrCandidatePools1734220800000` drop bảng pool trong transaction, với RESTRICT mặc định để lộ dependency ngoài dự kiến. Không dùng CASCADE hay chuyển dữ liệu pool vào nhóm.
- Đã gỡ ba API quản trị pool, DTO và helper riêng. Dùng Hệ thống → Cấu hình quy trình và `/admin/workflow-groups`. Năm nhóm mặc định rỗng. Giữ các permission, scope, audit, workflow task và dữ liệu draft approver/receiver của kiến trúc đích.
- Lịch sử migration vẫn chứa schema pool cũ để nâng cấp database hiện hành đúng thứ tự. Down chỉ tái tạo cấu trúc pool rỗng trên đích rehearsal. Nếu cần phục hồi dữ liệu ngoài Clean Reset, rollback phải theo snapshot được duyệt và phiên bản ứng dụng tương ứng.

## Clean Reset đã thực hiện

- Compose `mini-erp-portfolio-postgres-1`, PostgreSQL 16.16, loopback 5442. Xác minh nhãn Compose, thư mục dự án, volume `mini-erp-portfolio_pgdata`, owner `mini_erp`, data directory và session trước khi drop. Chỉ tạo lại `mini_erp` và `mini_erp_test`. Database `mini_erp_e2e` giữ nguyên OID 35507. Không xóa volume. Storage Dev `.local/dossiers` là thư mục thường và đã trống.
- Dev và Test Compose chạy đủ 33 migration, seed nền với mỗi đích có một tài khoản bootstrap, năm nhóm rỗng, không có HĐ/PR, bảng pool hoặc bảng route cũ. Regression chạy riêng ở container tmpfs `mini-erp-oa44-test` cổng 5544, UAT chạy ở `mini-erp-oa44-uat` cổng 5545. Hai container là PostgreSQL Test biệt lập, database `mini_erp_test`, owner `oa44_test`, storage fixture tách khỏi Dev.
- [Quy trình xác minh và khôi phục](oa3-migration-deployment.md).

## Nghiệm thu

- Full Web 171/171 trong 22 file. Build API/Web đạt. Full API 342/342 trong 24 suite với `--testTimeout=30000`, gồm concurrency khóa grants, HĐ/PR, task đang mở và audit, migration down/up và kiểm 404 cho ba route legacy. `git diff --check` đạt.
- Chromium với API thật kiểm đổi PM trên HĐ ACTIVE. Bắt buộc lý do, HTTP 409 khi phiên khác đã đổi PM, giữ lựa chọn và lý do khi tải lại, yêu cầu xác nhận lại. Thành công trả HTTP 204 và kiểm lại version, người phụ trách và lý do trong audit. Dùng assertions, giữ bộ ảnh OA4.4 đã nghiệm thu.
- OA5 chưa bắt đầu. OA6 giữ thiết kế lại HĐ legacy và mở rộng lịch sử/lifecycle. OA7 giữ bootstrap timeout và cảnh báo pg driver. Web build còn cảnh báo kích thước bundle.
