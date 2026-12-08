# INV2.1 — Chi nhánh và tích hợp Kho

**Trạng thái.** **BA PASS** (Final Remediation và UAT DEV, 08/12/2026). M2d chưa đăng ký, chờ PROD hoàn tất mapping. Baseline `main` `eb030b0`. Branch `feat/inv2.1-branch-master-data`. Nghiệp vụ canonical: 03 BRANCH-001/002, 04 `BRANCH.*`, 05 I-BR-01…14, I-MG-01, ADR-0019 §3, FRONTEND INV-UI-001, [INV1 §7 M2a–M2d](inv1-inventory-specification.md#7-migration-plan). Không thay đổi nghiệp vụ canonical.

## 1. Schema

| Migration | Nội dung |
|---|---|
| `Branches1735430400000` (M2a) | Bảng `branches` (`code` varchar 50, unique `lower(code)`, `name` varchar 200, `address`, `description`, `is_active`, `created_*`, `updated_*`). `warehouses.branch_id` **nullable**, FK `ON DELETE RESTRICT`, index. Permission `BRANCH.VIEW/CREATE/UPDATE` (module MASTER_DATA, sort 51–53) grant ADMIN. `chk_activity_target` thêm `BRANCH`, `WAREHOUSE`. |
| `WarehouseBranchRequired1735516800000` (M2c+M2d) — **bản phát hành sau**, chưa đăng ký trong `data-source.ts` | Khóa bảng `warehouses`, nếu còn kho `branch_id IS NULL` → `RAISE` "M2d stopped: warehouses without a branch: <mã…>", không đặt constraint. Đủ → `SET NOT NULL`. Down: `DROP NOT NULL`. |

Bản này chỉ chạy M2a. M2d được kiểm thử bằng cách gọi trực tiếp class migration (I-MG-01).

## 2. API

| Endpoint | Quyền | Ghi chú |
|---|---|---|
| `GET /branches[?activeOnly&includeId]` | `BRANCH.VIEW`: danh sách quản trị kèm `activeWarehouses`. `WAREHOUSE.CREATE`/`UPDATE` không có `BRANCH.VIEW` (R03): bắt buộc `activeOnly=true` (không → 403), chỉ `id, code, name, isActive`; `includeId` chỉ trả Chi nhánh Inactive nếu đang được kho tham chiếu | Chi nhánh đã lưu của kho hiển thị qua `GET /warehouses` (`WAREHOUSE.VIEW`) |
| `POST /branches` | `BRANCH.CREATE` | Trim; mô tả/địa chỉ rỗng → null; trùng mã (không phân biệt hoa thường) → 409 `DUPLICATE_VALUE` |
| `PATCH /branches/:id` | `BRANCH.UPDATE` | Không đổi gì → không ghi lịch sử |
| `PATCH /branches/:id/status` | `BRANCH.UPDATE` | `FOR UPDATE` Chi nhánh; còn kho Active → 422 `BRANCH_HAS_ACTIVE_WAREHOUSE` (nêu mã kho) |
| `GET /branches/:id/history` | `BRANCH.VIEW` | Activity History: `BRANCH_CREATED/UPDATED/DISABLED/ENABLED`, metadata before/after |
| `GET /warehouses` | `WAREHOUSE.VIEW` | Thêm `branchId, branchCode, branchName, branchActive, branchLocked` |
| `POST /warehouses` | `WAREHOUSE.CREATE` | `branchId` bắt buộc (400), phải Active (422 `BRANCH_INACTIVE`) |
| `PATCH /warehouses/:id`, `/status` | `WAREHOUSE.UPDATE` | Sửa thông tin cần Chi nhánh (`WAREHOUSE_BRANCH_REQUIRED`); đổi Chi nhánh khi kho đã dùng → `WAREHOUSE_BRANCH_LOCKED`; kích hoạt kho dưới Chi nhánh Inactive → `BRANCH_INACTIVE` |
| `GET /warehouses/:id/history` | `WAREHOUSE.VIEW` | `WAREHOUSE_CREATED/UPDATED/ENABLED/DISABLED`; `UPDATED` chỉ chứa trường đổi, Chi nhánh dạng `{code,name}` cũ → mới (lần gán đầu: cũ = null). Ghi cùng transaction; không đổi → không ghi |
| `POST /goods-receipt-requests` | (như cũ) | Kho chưa gán Chi nhánh → 422 `WAREHOUSE_BRANCH_REQUIRED` |

Không có DELETE (404); FK chặn xóa Chi nhánh đang được tham chiếu.

## 3. Ràng buộc và đồng thời

- "Kho đã dùng" = tồn tại `goods_receipt_requests`, `goods_receipts`, `goods_issue_requests` hoặc `goods_issues` với `warehouse_id` (mọi trạng thái, kể cả Đã hủy/Đã kết thúc). Header chứng từ không bao giờ bị xóa cứng nên EXISTS là đủ.
- Đổi Chi nhánh: khóa hàng kho `FOR UPDATE`; tạo chứng từ kho đều lấy kho `FOR SHARE` → không race.
- Ngừng Chi nhánh (`FOR UPDATE`) vs chọn Chi nhánh cho kho Active (`FOR SHARE`) → tuần tự hóa (I-BR-09).
- Kho chưa gán (giai đoạn M2a→M2b) được gán lần đầu kể cả khi đã có chứng từ.

## 4. UI

- Danh mục **Chi nhánh** (Danh mục → Chi nhánh, quyền `BRANCH.VIEW`), dùng `CatalogPage`/`CatalogEditor` (FormDialog như Kho). Trường: Mã, Tên, Địa chỉ, Mô tả. View có Lịch sử hoạt động (`ActivityHistoryTable`).
- Ngừng Chi nhánh còn kho Active: dialog xác nhận nêu mã kho và khóa nút xác nhận; race phía server vẫn hiện Action Result kèm gợi ý.
- **Kho**: cột và bộ lọc Chi nhánh (Chi nhánh Inactive gắn nhãn "(Ngừng hoạt động)"); form có trường Chi nhánh bắt buộc lấy từ danh sách Active (+ giá trị đã lưu). Kho đã dùng → trường chỉ đọc kèm lý do.
- Lỗi API inline của danh mục nay hiển thị theo `errors.<code>` (tiếng Việt) thay vì chi tiết tiếng Anh.

- Kho có Lịch sử hoạt động trong dialog Chi tiết (`ActivityHistoryTable`, như Chi nhánh).
- Bật công tắc kích hoạt kho có Chi nhánh Inactive (hoặc chưa gán): dialog chặn trước khi xác nhận, nêu nguyên nhân. Kho đã khóa Chi nhánh → chỉ gợi ý kích hoạt lại Chi nhánh; kho chưa khóa → gợi ý thêm việc đổi Chi nhánh. Backend vẫn chặn (race).

## 5. Kế hoạch phát hành (BA R01, R02)

| Bước | Bản | Việc |
|---|---|---|
| M0 | 1 | Backup theo PROD2 |
| M2a | 1 | Deploy bản INV2.1: chỉ migration `Branches`. Kho hiện hữu có `branch_id` NULL; ứng dụng vẫn chạy, kho chưa gán không tạo được ĐNNK mới |
| M2b | — | Admin tạo Chi nhánh và gán từng kho **qua UI** (mục 6). Không script, không file mapping, không suy từ tên/đơn vị tổ chức. Mỗi lần gán có Lịch sử Kho |
| M2c | — | `SELECT code FROM warehouses WHERE branch_id IS NULL;` phải rỗng |
| M2d | 2 | Bản sau đăng ký `WarehouseBranchRequired1735516800000` trong `data-source.ts`. Còn kho chưa gán → migration dừng, liệt kê mã kho, không đổi gì |

Áp dụng cho DEV và PROD; DEV giữ nguyên dữ liệu, không Clean Reset. Dev seed (DB mới) và fixture Test gán kho `HCM` vào Chi nhánh `HCM`.

Rollback M2d: `DROP NOT NULL`. Rollback M2a: trước đó xuất mapping `SELECT w.code, b.code, b.name FROM warehouses w JOIN branches b ON b.id = w.branch_id`; down từ chối khi đã có Activity `BRANCH`/`WAREHOUSE` → chỉ restore backup M0.

## 6. Hướng dẫn nghiệm thu DEV cho BA

1. Deploy bản INV2.1 lên DEV (migrate M2a). Không reset dữ liệu.
2. **Danh mục → Chi nhánh → Thêm**: tạo các Chi nhánh (mã, tên tiếng Việt, địa chỉ). Mở Chi tiết → Lịch sử hoạt động hiển thị đúng dấu.
3. **Danh mục → Kho**: kho cũ có cột Chi nhánh trống. Thử tạo ĐNNK trên kho đó → bị chặn "cần gán Chi nhánh".
4. Chỉnh sửa từng kho → chọn Chi nhánh → Lưu. Kho đã có chứng từ vẫn gán được lần đầu; sau đó trường Chi nhánh khóa kèm lý do. Chi tiết kho → Lịch sử: "Chi nhánh: — → <mã> (<tên>)".
5. Ngừng kho rồi ngừng Chi nhánh; bật lại kho → dialog chặn nêu nguyên nhân (kho đã khóa: không gợi ý đổi Chi nhánh).
6. Đăng nhập người chỉ có quyền Kho (không `BRANCH.*`): form kho vẫn chọn được Chi nhánh; menu Chi nhánh không hiện.
7. Kiểm M2c bằng SQL ở bảng trên; báo kết quả để quyết định bản M2d.

## 7. Kiểm thử và bằng chứng

- API `branches.int.spec.ts`: trạng thái chỉ-M2a, I-MG-01 (M2d dừng, không đoán theo tên), gán qua API rồi M2d áp dụng/down, M2a down/up, R03 tra cứu (chỉ 4 trường, `includeId`, 403), R04 lịch sử Kho (tạo/sửa/đổi Chi nhánh/ngừng/kích hoạt, không đổi/không thành công → không ghi, quyền xem), I-BR-01…09.
- API `inbound.int.spec.ts`: I-BR-08 (ĐNNK Đã hủy), R01 kho chưa gán → `WAREHOUSE_BRANCH_REQUIRED`, gán lần đầu được dù đã dùng, sau đó khóa.
- Web `catalogs.test.tsx`: khóa trường, bắt buộc Chi nhánh, cột/lọc, chặn ngừng Chi nhánh còn kho, R05 (hai thông điệp, nút khóa, không gọi API), R04 lịch sử trong View kho.
- **R06 (chữ lỗi ở ảnh 03 cũ):** nguyên nhân là dữ liệu thử nạp bằng `curl` trên dòng lệnh Windows (không gửi UTF-8). DB/API/UI đúng: tạo và sửa dữ liệu tiếng Việt qua UI hiển thị đúng (ảnh 10). Không đổi encoding Common, không sửa dữ liệu.
- Trình duyệt (DB clone tạm, đã xóa): [`docs/screenshots/inv2.1/`](../screenshots/inv2.1/) 01, 02, 04–06, 08 (vòng đầu; 03 và 07 cũ đã thay bằng 10 và 13/14); 10 lịch sử Chi nhánh tiếng Việt; 11 kho đã gán; 12 lịch sử gán lần đầu (kho đã dùng); 13/14 chặn kích hoạt (khóa / đổi được); 15–19 viewport 390px (danh sách Chi nhánh, Kho, trường khóa, validation, lịch sử); 20–21 viewport 768px. Không có tràn ngang trang ở mọi viewport; bảng lịch sử ở 390px cuộn ngang trong dialog (hành vi Common hiện có).
- I-BR-10: ĐNNK/PNK không có trường Chi nhánh.
- Kết quả (08/12/2026): API 35/35 suite, 423/423 test; web 32/32 file, 261/261 test; typecheck API/web, `pnpm build`, `git diff --check` đạt. Repo không cấu hình ESLint.


### Kết quả BA UAT trên DEV (08/12/2026) — PASS

- M0: backup `pg_dump` DEV trước migration, lưu ngoài repo. M2a chạy trên DEV; số kho, PO, lịch sử không đổi; không seed, không reset.
- BA tự tạo Chi nhánh và gán kho qua UI. Đạt: danh mục Chi nhánh/Kho, gán kho, Lịch sử hoạt động Common, chặn ngừng Chi nhánh còn kho Active, ngừng Chi nhánh không có kho thành công.
- Case ĐNNK (kho chưa gán bị chặn, khóa Chi nhánh sau khi dùng): BA chấp nhận bằng chứng test tự động; nghiệm thu trực tiếp ở INV2.6.
- M2c (read-only, sau mapping): `SELECT count(*) FROM warehouses WHERE branch_id IS NULL` = **0** (2 kho, đều thuộc Chi nhánh Active).
- M2d: **chưa đăng ký**; đăng ký ở bản phát hành sau khi PROD làm M2a → M2b → M2c đạt.
## 8. Giới hạn và bàn giao INV2.2

- Chưa có ứng viên theo Chi nhánh (ADR-0019 §4): INV2.2 dùng `GET /branches?activeOnly=true`, `assertActiveBranch()` và Chi nhánh của chứng từ = `warehouses.branch_id`.
- Danh sách Chi nhánh/Kho lọc phía client; không có optimistic version (như các danh mục khác).
- Kiểm responsive bằng Playwright Chromium giả lập viewport, không phải thiết bị thật.
