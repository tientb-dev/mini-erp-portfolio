# Handover OA6.5 – UI Hợp đồng bán

Dành cho session mới triển khai OA6.5. Trạng thái tại lúc bàn giao: OA6.0–OA6.3c BA ACCEPTED, OA6.4 chờ BA ACCEPTED.

## 1. Git

- Branch `feat/document-business-refinement`, tách từ `main` `e005fb5`. Chưa push, chưa mở PR.
- Commit theo checkpoint (cũ → mới): `6088258` OA6.0 · `0edee50` OA6.1 · `ad66b41` OA6.2 · `ff5cf51` OA6.3a · `b68716d` OA6.3b · `c7242fa` OA6.3c · commit OA6.4 (xem `git log -1`).
- Migration mới của OA6 (Test DB): `1734307200000-SalesContractFile`, `1734393600000-RetireProductProposals`, `1734480000000-RetireAvailableStockIssue`, `1734566400000-LotPurchaseRequisitionLine`, `1734652800000-PrWorkflowAssigneeRoleLabel`. Ba migration OA6.3 **dừng nếu DB có dữ liệu cũ** (GIR B/D, lô không có dòng PR) → Dev chưa chạy; Clean Reset một lần ở OA6.6 (D07).

## 2. Quyết định đã chốt liên quan HĐ

| Mã | Nội dung |
|---|---|
| D02 (điều chỉnh OA6.2) | Một file hợp đồng hiện hành; không bắt buộc khi lưu nháp, **bắt buộc khi chốt**; DRAFT thêm/thay/xóa theo quyền sửa + scope + H-01; ACTIVE/CANCELED chỉ tải theo VIEW + scope; dùng Common dossier storage, không cấu hình hồ sơ động |
| D03 | Hủy HĐ bắt buộc lý do (DRAFT và ACTIVE), kiểm và tăng version, activity cùng transaction |
| D05 | History đầy đủ before/after: CREATE, UPDATE_HEADER, ADD/UPDATE/DELETE_LINE, ACTIVATE, CANCEL, CONTRACT_FILE, ASSIGN_PM |
| D08 | Ghi chú append-only cho người có VIEW trong scope, mọi trạng thái |
| D01/D09 | Không còn đề xuất/xác nhận mã giao trên HĐ; mã nội bộ xác định tại PR |
| F05 (OA2.4) / F12 | Empty state danh sách HĐ chỉ gợi ý tạo khi có `SALES_CONTRACT.CREATE` |

## 3. Đã có (backend + UI tối thiểu)

- API: `POST/GET /sales-contracts/:id/notes`, `GET /sales-contracts/:id/history` (cursor `before`, 25/trang), `POST /sales-contracts/:id/cancel` `{ version, reason }`, `POST /sales-contracts/file-staging/:session`, `GET /sales-contracts/:id/files/:fileId`, create/PATCH nhận `fileId` + `fileSession`, detail trả `contractFile`.
- UI hiện có: dialog hủy có lý do; trường file trong dialog Tạo/Sửa thông tin; file + Tải xuống trong Thông tin chung; lỗi tại trường file khi Chốt thiếu file. Tab: Hàng hóa, Đề nghị mua hàng (khi có `PR.VIEW`).

## 4. Việc còn lại OA6.5 (theo OA6.0 §7)

1. Trang chi tiết HĐ theo Common Document Page: thêm tab **Ghi chú** và **Lịch sử** (tái dùng `DocumentHistoryTable`, `HistoryList`, `DocumentActivityDialog` của procurement); hiển thị before/after và hành động mới (`CONTRACT_FILE` + `fileAction`, `CANCEL` + lý do); file lịch sử tải qua `/sales-contracts/:id/files/:fileId`.
2. Hoàn thiện UX khối file và dialog hủy theo Common UI (không redesign toàn trang).
3. Empty state danh sách HĐ theo quyền CREATE (F12).
4. UI-EVIDENCE Chromium 1366×768 và 1920×1080, không lỗi console.

OA6.6 (sau OA6.5): full regression API/Web + build, kiểm `seed-demo` (OA6.2 đã thêm file mẫu, OA6.3a bỏ bước đề xuất), Clean Reset Dev/Test một lần, UAT có upload tệp (storage Test tách ở OA6.1), cập nhật ORGANIZATION-AUTHORIZATION §11.0, runbook đóng OA6.

## 5. Tài liệu cần đọc

- [CLAUDE.md](../../CLAUDE.md), [AGENTS.md](../../AGENTS.md), [Frontend](../architecture/FRONTEND.md).
- [OA6.0](oa6.0-current-state-review.md) §5–§9 (thiết kế và quyết định), [OA6.1](oa6.1-storage-notes-history-cancel.md), [OA6.2](oa6.2-sales-contract-file.md).
- [03-BUSINESS-RULES §9](../03-BUSINESS-RULES.md), [04-PERMISSIONS](../04-PERMISSIONS.md).
- Mã nguồn chính: `apps/api/src/modules/sales-contracts/`, `apps/web/src/features/sales-contracts/` (`ScDetailView.tsx`, `ScHeaderDialog.tsx`, `ScDialogs.tsx`, `contract-file.ts`), mẫu tab Ghi chú/Lịch sử ở `apps/web/src/features/procurement/DocDetailView.tsx`.

## 6. Lưu ý kỹ thuật

- Test API: fixture `attachContractFile(ds, id)` (Test only) gắn file trước khi chốt HĐ; spec outbound tự điền lô cũ nhất cho dòng GI không chỉ định lô (giống UI D11-N).
- Thu hồi GR: do GI chỉ dùng lô của chính dòng PR (OA6.3c), quy tắc CT11 (`GR_LINKED_TO_GOODS_ISSUE`, `GR_REFERENCED_BY_GIR`) luôn áp dụng trước `GR_STOCK_IN_USE`.
- Bash trên máy này không có `python`; chỉnh file lớn bằng script Node.
