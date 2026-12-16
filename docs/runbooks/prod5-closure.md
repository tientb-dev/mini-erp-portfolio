# PROD5 — Đóng milestone

Ngày: 16/12/2026. BA/PO xác nhận kết thúc triển khai và nghiệm thu kỹ thuật PROD5. **PROD5 CLOSED.**

Release đang chạy trên PROD (PO xác nhận): `e86dd67cbd01e6adc02b82bc276b741f5094cb1c` (#79). Vận hành Public Demo theo
[PROD4](prod4-public-demo.md); quy trình deploy theo [PROD2](prod2-production-deployment.md).

| Hạng mục | Nội dung | Trạng thái |
|---|---|---|
| PROD5.0–5.1 | [Readiness review, release hardening](prod5-readiness-review.md) (R-01, B-04, tiêu chí BR-01…BR-10) | BA ACCEPTED |
| PROD5.2 | GIR A/C theo dòng PR trên PO `DONE` (CT1 sửa đổi, #76) | BA ACCEPTED |
| PROD5.3 | Workflow Visualization cho ĐNXK/PXK, UI-F04, IN-F01 (#77) | BA ACCEPTED |
| PROD5.4 | [User & Organization UX](prod5.4-user-organization-ux.md) (#78) | BA ACCEPTED |
| PROD5.5 | [Public Demo finalization, ORG-UX-01](prod5.5-public-demo-finalization.md) (#79) | BA ACCEPTED |
| PROD5.6 | Deploy PROD, đồng bộ Public Demo, demo acceptance ([PROD5.5 §9](prod5.5-public-demo-finalization.md#9-kết-quả-prod56)) | BA/PO ACCEPTED, trừ các mục WAIVED/Deferred bên dưới |

## Kết quả trên PROD

| Kiểm | Kết quả |
|---|---|
| E2E 7 loại chứng từ | PASS (các đợt nghiệm thu trước) |
| Public Demo provisioning | 6 tài khoản cũ giữ nguyên, thêm 3 tài khoản Inventory; 9/9 login PASS; warehouse scope và workflow candidate membership PASS |
| ORG-UX-01 | PASS |
| Final Backup & Offsite Backup `20261216T081916Z` | PASS: VPS và bản sao trên PC đủ `db.dump`, `dossiers.tar`, `SHA256SUMS`; checksum hai nơi PASS; API health sau backup PASS; `PUBLIC_DEMO_ENABLED=true` |

Final Backup là điểm khôi phục khi đóng milestone, **không phải** bản chuẩn demo riêng (PROD4 §4 bước 1). Bản chuẩn demo
chỉ có sau khi làm bộ dữ liệu trải nghiệm (Deferred).

## Accepted Risks và Deferred

| Hạng mục | Trạng thái |
|---|---|
| B-03 Rehearsal backup/restore cô lập ([PROD5 §11.4](prod5-readiness-review.md#114-b-03--tiêu-chí-nghiệm-thu-rehearsal-backuprestore)) | WAIVED — PO Accepted Risk |
| Offsite backup trước cutover | WAIVED — PO Accepted Risk |
| PROD5.5 §6.4.3 — lặp lại Outbound bằng tài khoản demo trên PROD | WAIVED — PO Accepted Risk |
| PROD5.5 §6.4.4 — dữ liệu trải nghiệm có tồn kho sẵn ([PROD4 §4.1](prod4-public-demo.md#41-dữ-liệu-trải-nghiệm-prod55b)) | Deferred |
| R-05 Active monitoring | Deferred (backlog sau go-live, PROD5 §10) |

## Rủi ro còn lại

Giữ nguyên [PROD4 §5](prod4-public-demo.md#5-rủi-ro-còn-lại) và [PROD5.5 §8](prod5.5-public-demo-finalization.md#8-rủi-ro-còn-lại).
`prod3-execution.md` tiếp tục untracked, không đưa thông tin VPS vào Git (R-03).
