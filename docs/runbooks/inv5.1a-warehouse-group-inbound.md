# INV5.1a — Warehouse Group Master Data & Inbound

**Trạng thái:** **CLOSED · BA PASS** (14/12/2026). Dev đã áp W2a và System Seeder (§5); BA UAT trên Dev PASS, chấp nhận hiện trạng UI. Không M2d Chi nhánh, không PROD.
**Căn cứ:** 03 WH-GROUP-001…003, GRR-01, OUT-INV-08; 04 §Master Data; 05 §J (J-WG-*, J-IN-*, J-MG-01); [ADR-0021](../architecture/decisions/ADR-0021-outbound-common-warehouse-group.md) §1, §2, §10, §11; FRONTEND OUT-UI-001; [INV5.1](inv5.1-outbound-specification.md) §5–§6.

## 1. Quyết định BA trong phase

| # | Câu hỏi | Quyết định (BA, 14/12/2026) | Canonical |
|---|---|---|---|
| P1 | 04 chưa định nghĩa quyền danh mục Nhóm kho và cấu hình Nhóm kho dự án | Theo mẫu Chi nhánh: `WAREHOUSE_GROUP.VIEW/CREATE/UPDATE` (MASTER_DATA, mặc định ADMIN); người có `WAREHOUSE.CREATE/UPDATE` tra cứu Nhóm kho Active cho form kho (mẫu BA R03); cấu hình Nhóm kho dự án cần `WAREHOUSE_GROUP.UPDATE` | 04 §Master Data |

## 2. Phạm vi đã triển khai

| Hạng mục | Nội dung |
|---|---|
| Migration W2a `WarehouseGroups1736726400000` | Bảng `warehouse_groups` (mã duy nhất không phân biệt hoa thường, `is_project` tối đa một dòng — partial unique index, CHECK nhóm dự án phải Active); `warehouses.warehouse_group_id` **nullable**; activity target `WAREHOUSE_GROUP`; 3 quyền mới chỉ cấp ADMIN (chỉ thêm). Down chặn khi đã có lịch sử WAREHOUSE_GROUP (append-only, như Chi nhánh) |
| API danh mục `/warehouse-groups` | List (quản trị / lookup Active), history, create, update, status; ngừng hoạt động bị chặn khi còn kho Active (`WAREHOUSE_GROUP_HAS_ACTIVE_WAREHOUSE`) hoặc là Nhóm kho dự án (`WAREHOUSE_GROUP_IS_PROJECT`) |
| Nhóm kho dự án | `GET/PUT /warehouse-groups/project`; thiết lập lần đầu hoặc đổi khi nhóm hiện tại chưa có ĐNNK/PNK/ĐNXK/PXK nào tại kho của nhóm, mọi trạng thái kể cả Đã hủy (`PROJECT_WAREHOUSE_GROUP_LOCKED`, BA O1); ghi lịch sử trên cả hai nhóm; khóa `FOR UPDATE` dòng nhóm dự án |
| Kho | `warehouseGroupId` bắt buộc khi tạo; sửa kho legacy phải gán trong cùng lần lưu (`WAREHOUSE_GROUP_REQUIRED`, W2b); gán lần đầu luôn được; đổi sau khi kho "đã dùng" bị chặn (`WAREHOUSE_GROUP_LOCKED`, cùng điều kiện BRANCH-002); chọn nhóm Inactive bị chặn (`WAREHOUSE_GROUP_INACTIVE`); lịch sử kho ghi before/after Nhóm kho |
| GRR-01 / OUT-INV-08 | `CatalogFacade.assertInboundWarehouse`: kho Active, có Chi nhánh, thuộc Nhóm kho dự án; đọc dòng nhóm dự án `FOR SHARE`. Áp khi **tạo, mọi lần sửa, Gửi duyệt** ĐNNK. **Không** áp khi Duyệt, Thu hồi, Hủy hay ở PNK → chứng từ đã gửi tiếp tục xử lý; PNK kế thừa kho |
| Web | Danh mục **Nhóm kho** (menu Danh mục, sau Chi nhánh) theo COMMON-MASTER-DATA-001; khối **Nhóm kho dự án** phía trên bộ lọc (giá trị, lý do khóa/chưa cấu hình, nút Thiết lập/Đổi theo quyền); form kho thêm trường Nhóm kho (khóa kèm lý do khi kho đã dùng), cột Nhóm kho trên List kho; picker Kho nhập ĐNNK chỉ hiện kho thuộc Nhóm kho dự án, empty state hướng dẫn liên hệ quản trị |
| System Seeder | `seedProjectWarehouseGroup` trong `seed.ts` (chạy cả PROD): tạo `PROJECT` · Nhóm kho dự án (Active, là nhóm dự án) chỉ khi chưa có cấu hình; đã cấu hình → giữ nguyên; mã `PROJECT` thuộc nhóm thường → không tạo, cảnh báo để BA xử lý. Không gán kho legacy; kho HCM demo (ngoài PROD) chỉ nhận nhóm khi được tạo mới |

Không đổi: workflow, tài chính, tồn/lô/SN, thu hồi Inbound; schema/workflow ĐNXK/PXK (INV5.2–5.4).

## 3. Common được tái sử dụng

CatalogPage/CatalogEditor (List, View/Edit/Copy, Switch trạng thái, xác nhận ngừng, Action Result, Activity History), mẫu API Chi nhánh (`branches.ts`: lookup R03, khóa hàng, `appendActivity`), `warehouseUsedSql` (BRANCH-002), `CatalogSelectionDto`, FormDialog, ActionButton, StatusChip, `parentLabel`. Không thêm style riêng.

## 4. Kiểm thử

| Kiểm tra | Kết quả |
|---|---|
| API `warehouse-groups.int.spec.ts` (mới) | J-MG-01, J-WG-01/02/03/05/10/12 (System Seeder)/13 (sửa mã khi chưa có chứng từ), quyền + lookup — PASS |
| API `inbound.int.spec.ts` (bổ sung) | J-IN-01/02/04, J-WG-06, GRR-01 khi sửa/Gửi, Duyệt ĐNNK đang chờ + tạo PNK vẫn chạy; J-WG-04 (khóa nhóm khi chỉ có ĐNNK Đã hủy); J-WG-11 (nhóm dự án chỉ có ĐNNK Đã hủy → không đổi được) — PASS |
| API, lần chạy cuối | 12 suite (warehouse-groups, branches, inbound, outbound, app, user-membership, authorization, sales-contract-lines, price-authorization, default-dossier-permissions, workflow-candidate-groups): **226/226 PASS** |
| Web vitest | master-data, procurement, administration, app: **183/183 PASS** (+ test khối Nhóm kho dự án, form kho) |
| Typecheck API/Web | PASS |
| Không chạy | Full regression, build (CI) |

Hạ tầng test: diễn tập rollback revert qua W2a rồi chạy lại sẽ mất nhóm; `bootTestApp` dựng lại trạng thái template (nhóm `PROJECT` dự án, gán kho chưa có nhóm) — chỉ Test DB.

## 5. Migration và dữ liệu hiện hữu

**Test:** áp qua template Jest và Test DB (`mini_erp_test`, fixture GRR UAT + nhóm `DN`, kho legacy `KHO-CU` cho review).

**Dev — đã áp W2a (14/12/2026, BA duyệt):**
1. Backup `pg_dump -Fc` → `~/mini-erp-backups/dev-before-inv5.1a-20261214.dump` (355.795 byte, 75 bảng dữ liệu). Kiểm chứng: restore vào DB tạm, snapshot khớp hoàn toàn, đã xóa DB tạm.
2. `pnpm migrate` → `WarehouseGroups1736726400000`.

| Chỉ số | Trước | Sau |
|---|---|---|
| migrations | 60 | 61 |
| role_permissions | 267 | 270 (ADMIN `WAREHOUSE_GROUP.VIEW/CREATE/UPDATE`) |
| warehouse_groups | — | 0 |
| Kho HCM, HN | — | `warehouse_group_id = NULL` |
| ĐNNK / PNK / ĐNXK / PXK | 1 Đã duyệt / 1 Nháp / 0 / 0 | không đổi |
| inventories / lots / serials / activity / users | 2 / 0 / 0 / 411 / 24 | không đổi |

Không reset, không tự gán nhóm, không di chuyển tồn, không sửa chứng từ.

**Dev — System Seeder (BA duyệt, final follow-up):** trước khi chạy: 0 nhóm kho, HCM/HN chưa gán. `pnpm seed` → thêm đúng 1 nhóm `PROJECT` · Nhóm kho dự án (Active, nhóm dự án); chạy lại lần 2 không đổi. HCM, HN vẫn `NULL`; users 24, roles 20, role_permissions 270, ĐNNK 1, PNK 1, migrations 61 không đổi. Gán kho do BA thực hiện qua UI (§8); tới lúc đó ĐNNK mới bị chặn (`WAREHOUSE_NOT_IN_PROJECT_GROUP`), PNK Nháp tại HCM tiếp tục.

W2c/W2d (NOT NULL) ở bản sau khi không còn kho chưa gán; PROD preflight chỉ đọc theo INV5.1 §5.

## 6. Acceptance

| ID | Kết quả |
|---|---|
| J-WG-01, 02, 03, 04, 05, 06, 10, 11 | PASS (API test) |
| J-WG-07 | Regression: guard ngừng kho giữ nguyên (`assertWarehouseCanDeactivate`, test hiện có) |
| J-WG-08 | Chưa kiểm chứng — cần ĐNXK theo Nhóm kho (INV5.3) |
| J-WG-09 | Một phần: cột/khóa độc lập Chi nhánh và Nhóm kho (UI + API); ứng viên PXK theo Chi nhánh ở INV5.4 |
| J-IN-01, 02, 04 | PASS (API + picker trình duyệt) |
| J-IN-03 | Không đổi logic; nhiều ĐNNK/kho thuộc DA vẫn được (regression inbound PASS) |
| J-MG-01 | PASS (W2a nullable, gán qua API/UI, không suy đoán); NOT NULL thuộc bản sau |
| ĐNXK của J-WG-06 | Chưa kiểm chứng — INV5.3 |

## 7. Browser self-review (UI-EVIDENCE-001)

Chromium 1366×768 và 390×844, Test DB, Admin; console 0 lỗi. Ảnh: `docs/screenshots/inv5.1a/`.

| Ảnh | Rủi ro kiểm | Quan sát |
|---|---|---|
| 01, 11 | Khối Nhóm kho dự án: vị trí, thứ bậc, màn hẹp | Mắt rơi vào mã/tên nhóm; lý do khóa một dòng; 390px xuống dòng gọn, không tràn |
| 02, 04 | Form/View theo mẫu Chi nhánh | Lưới mã/tên 4:8, mô tả 2 dòng, lịch sử dưới form |
| 03 | Ngừng Nhóm kho dự án | Nêu lý do, nút xác nhận disabled |
| 05 | Cột Nhóm kho trên List kho | Kho legacy để trống, cùng định dạng `mã · tên` với Chi nhánh |
| 06, 07 | Kho legacy: bắt buộc gán (W2b) | Lỗi inline tại trường, chỉ gợi ý nhóm Active |
| 08 | Kho đã dùng | Chi nhánh và Nhóm kho cùng khóa read-only kèm lý do, cân hai cột |
| 09, 10 | Picker Kho nhập ĐNNK | Chỉ HCM, HN-UAT (DA); không có KDN (DN), KHO-CU (chưa gán) |

Không phát hiện lỗi thị giác/usability có căn cứ. Chưa kiểm trên trình duyệt: hộp thoại Đổi Nhóm kho dự án ở trạng thái chưa khóa (Test DB đã có chứng từ; đã có vitest), empty state picker khi chưa cấu hình. Không thuộc diện review độc lập bắt buộc (không sửa Common Component đã nghiệm thu ngoài thêm tham số tùy chọn cho CatalogEditor).

### 7.1 BA review follow-up (UI01–UI04)

| Finding | Xử lý | Ảnh |
|---|---|---|
| UI01 Thứ bậc khối Nhóm kho dự án | Nhãn → giá trị `mã · tên` + chip "Đã khóa"/"Chưa cấu hình" → dòng lý do có icon; nút chỉ khi chưa khóa | 12 |
| UI02 Thông điệp chặn ngừng nhóm dự án | Khi cấu hình đã khóa: chỉ nêu lý do, không gợi ý đổi cấu hình | 13 |
| UI03 Lọc Nhóm kho trên List Kho | Theo mẫu lọc Chi nhánh, có "Chưa gán nhóm kho"; giữ một hàng ở 1366px | 14, 15 |
| UI04 Header "Thao tác" đè footer | Nguyên nhân Common: `ScrollTable` chỉ tạo stacking context khi có cột sticky trái, nên cột sticky phải (z-index 3) vẽ đè footer chứng từ (z-index 2). Sửa: luôn `isolation: isolate`. Kiểm consumer ĐNNK, PNK | 16, 17, 18 |

Web vitest master-data 27/27 PASS; nhóm procurement/sales-contracts/document-dossier/shared PASS; typecheck web PASS. API không đổi trong vòng này.

### 7.2 Final follow-up (System Seeder, UI01 nội dung)

| Hạng mục | Kết quả | Ảnh |
|---|---|---|
| Khối Nhóm kho dự án | Chưa khóa: mục đích + điều kiện đổi. Đã khóa: mục đích, lý do khóa (nhất quán, truy xuất), dòng riêng "Bạn vẫn có thể chỉnh sửa tên và mô tả của nhóm kho." — tách khóa cấu hình với sửa thông tin danh mục | 19 |
| Hộp thoại ngừng nhóm dự án | Lý do riêng cho việc ngừng (nhóm đang dùng cho nhập/xuất theo hợp đồng); chưa khóa thì hướng dẫn cấu hình nhóm khác | 20 |
| Trường Nhóm kho trong form Kho | Lý do riêng của kho: đã có chứng từ nên giữ nguyên nhóm để dữ liệu theo nhóm nhất quán | 21 |

Ảnh 19–21: Test DB 1366×768. Trạng thái chưa khóa xem trên trình duyệt ở Dev trước khi nạp lại fixture Test (không lưu ảnh) và có vitest. API 3 suite (warehouse-groups, branches, inbound) 94/94 PASS; web master-data 27/27 PASS; typecheck web PASS.

### 7.3 BA UAT findings (final)

| Finding | Xử lý | Ảnh |
|---|---|---|
| Khóa mã Nhóm kho | Backend: đổi mã khi nhóm đã có ĐNNK/PNK/ĐNXK/PXK (mọi trạng thái) → `WAREHOUSE_GROUP_CODE_LOCKED`; list trả `codeLocked`. Form: Mã read-only kèm lý do (cùng cơ chế read-only + helperText của Common Master Data như Sản phẩm đã dùng); tên/mô tả vẫn lưu | 25 |
| Khối cấu hình | Tiêu đề "Cấu hình Nhóm kho dự án" + chip "Đã khóa cấu hình" cùng hàng; mã · tên bên dưới; thông báo ngắn nêu thao tác bị khóa + dòng "vẫn chỉnh sửa tên và mô tả" | 23 |
| Form Kho | Chi nhánh/Nhóm kho cùng mẫu "Không thể thay đổi … vì kho đã phát sinh chứng từ nhập/xuất."; một dòng chú thích chung về chứng từ đã hủy/kết thúc | 26 |
| Ngừng nhóm dự án | Thông báo theo BA; Common FormDialog đã có chế độ chỉ thông báo (không nút xác nhận, nút Đóng như hộp thoại "Không tìm thấy") → tái sử dụng cho trường hợp này, không refactor các hộp thoại chặn khác | 24 |

Kiểm chứng: API warehouse-groups + inbound 86/86 PASS (J-WG-13: sửa mã trước chứng từ được; chỉ ĐNNK Đã hủy → chặn; nhóm đã dùng chặn mã, lưu tên/mô tả được); web master-data 28/28 PASS; typecheck API/web PASS. Ảnh 23–26: Test DB 1366×768, console 0 lỗi. Test DB được Jest dựng lại rồi nạp lại fixture chuẩn + GRR UAT; Dev không bị chạm.

## 8. Hướng dẫn BA UAT (Dev)

Dev đã áp W2a và System Seeder (§5): có sẵn `PROJECT` · Nhóm kho dự án, HCM/HN chưa gán. Tài khoản Admin, 1366×768. Không lặp các case đã có bằng chứng Test (đổi cấu hình trước khi có chứng từ, picker, phân quyền, migration kỹ thuật, UI02–UI04 đã nghiệm thu).
1. **Danh mục → Nhóm kho:** khối hiển thị `PROJECT · Nhóm kho dự án`, chưa khóa, nội dung nêu mục đích. Không cần tạo nhóm dự án; nhóm khác (vd. doanh nghiệp) tạo nếu muốn.
2. **Danh mục → Kho:** lọc "Chưa gán nhóm kho" → HCM, HN. Gán cả hai vào PROJECT; mở lại HCM → trường Nhóm kho khóa với lý do riêng của kho.
3. Quay lại **Nhóm kho:** vì HCM đã có ĐNNK/PNK, khối chuyển **Đã khóa** với lý do nghiệp vụ và dòng "vẫn sửa được tên và mô tả". Sửa tên/mô tả PROJECT → được. Không chuyển nhóm dự án.
4. Ngừng PROJECT → hộp thoại chỉ thông báo lý do, nút Đóng.
6. Sau bước 2, sửa PROJECT: Mã read-only kèm lý do; đổi tên/mô tả lưu được. Một nhóm mới chưa có chứng từ vẫn sửa được mã.
5. **ĐNNK mới** từ PO: Kho nhập chọn được HCM/HN. PNK Nháp cũ vẫn tiếp tục.

## 9. Vấn đề còn mở (deferred)

- **Concurrency đổi mã Nhóm kho (đánh giá tại INV5.3):** kiểm tra khóa mã (J-WG-13) khóa dòng Nhóm kho `FOR UPDATE` nhưng chứng từ đầu tiên chỉ khóa nhóm dự án `FOR SHARE` (GRR-01). Với nhóm không phải nhóm dự án, đổi mã và lập chứng từ đầu tiên đồng thời có thể cùng thành công. Hiện chỉ ĐNNK lập theo kho thuộc nhóm dự án nên rủi ro thấp; INV5.3 (ĐNXK theo `warehouse_group_id`) cần khóa dòng nhóm khi lập chứng từ.
- Hộp thoại chặn ngừng khác (Chi nhánh/Nhóm kho còn kho Active) giữ nút xác nhận vô hiệu như Common hiện tại.

- "Kho đã dùng" (khóa Nhóm kho/Chi nhánh) và điều kiện khóa Nhóm kho dự án vẫn xét `goods_issue_requests.warehouse_id` vì ĐNXK còn tham chiếu kho đến INV5.3 (W3); ghi `shortcut` trong code, chuyển sang `warehouse_group_id` ở INV5.3.
- Danh sách Nhóm kho không đánh dấu nhóm dự án trên từng dòng (BA chốt: không cần).
