# AO1 · Runbook Admin thiết lập hệ thống cho UAT

- **Trạng thái:** Sẵn sàng thực hiện, **chưa chạy**. Căn cứ: [AO0.3 ma trận phân quyền](ao0.3-admin-authorization-matrix.md) (BA đã chốt 12 gap).
- **Người thực hiện:** BA với tài khoản `admin`, thao tác hoàn toàn qua UI.
- **Phạm vi AO1:** thiết lập tổ chức, role, người dùng, kho, nhóm ứng viên, master data tối thiểu và **kiểm tra phân quyền ban đầu**. Không nghiệm thu toàn bộ vòng đời chứng từ.

## A. Môi trường

Kiểm tra chỉ đọc ngày 01/12/2026 (PostgreSQL `localhost:5442`):

| DB | Migration | Dữ liệu hiện có | Ghi chú |
|---|---|---|---|
| `mini_erp` (Dev) | 39/39, mới nhất `SalesContractDocument` | 1 user (`admin`); 7 role (ADMIN + 6 role seed: SALES, PM, PURCHASING, SALES_HEAD, PM_HEAD, WAREHOUSE_MANAGER); kho `HCM`; 1 ĐVT (PCS); 0 đơn vị tổ chức, 0 HĐ/PR/sản phẩm; 5 nhóm ứng viên chưa cấu hình | Đúng trạng thái "chỉ có Admin" |
| `mini_erp_test` (Test) | 39/39 | 8 user fixture, HĐ/PR/sản phẩm fixture | **Bị tái tạo** từ `mini_erp_test_template` mỗi lần chạy API test hoặc browser fixture |

**Đề xuất:** thực hiện AO1 trên **Dev DB `mini_erp`**. Không dùng Test DB vì mọi lần chạy integration test sẽ xóa dữ liệu UAT. Trong thời gian UAT thủ công, không chạy `pnpm seed:demo` trên Dev DB. Nếu cần làm lại từ đầu, BA duyệt reset Dev DB theo [Clean Reset runbook](oa3-migration-deployment.md), sau đó chạy `pnpm migrate` và `pnpm seed`.

Khởi động: theo [README](../../README.md) (`docker compose up`, `pnpm dev`). Web `http://localhost:5180`, API `http://localhost:3100`.

**Role seed có sẵn:** AO1 không dùng 6 role seed vì không coi là thiết kế đúng. Admin tạo 9 role `UAT_*` mới (§B5) và chuyển 6 role seed sang **Ngừng dùng** để tránh chọn nhầm.

## B. Thứ tự thao tác

Mật khẩu mẫu cho mọi tài khoản mới: `Uat@2026!Erp` (form yêu cầu tối thiểu 12 ký tự; đổi khi đăng nhập lần đầu). Ghi lại mật khẩu đã đổi vào sổ UAT, không commit.

### B1. Đăng nhập Admin
1. Đăng nhập `admin`, đổi mật khẩu nếu được yêu cầu.
- **Mong đợi:** thấy menu Hệ thống, Danh mục, Bán hàng, Mua hàng, Kho vận.

### B2. Đơn vị tính (Danh mục → ĐVT)
| Mã | Tên |
|---|---|
| PCS | Cái (đã có) |
| SET | Bộ |
| M | Mét |
| BOX | Hộp |

### B3. Kho (Danh mục → Kho)
| Mã | Tên |
|---|---|
| HCM | Kho A – Hồ Chí Minh (đã có, chỉ đổi tên nếu cần) |
| HN | Kho B – Hà Nội |

### B4. Cơ cấu tổ chức và Chức danh (Hệ thống)
1. **Cơ cấu tổ chức:** tạo theo thứ tự cha trước con:

| Mã | Tên | Đơn vị cha |
|---|---|---|
| CTY | Công ty mẫu | — |
| BGD | Ban Giám đốc | CTY |
| KD | Phòng Kinh doanh | CTY |
| KD-T1 | Team Sales 1 | KD |
| KD-T2 | Team Sales 2 | KD |
| DA | Phòng Dự án | CTY |
| MH | Phòng Mua hàng | CTY |
| KHO | Khối Kho | CTY |
| KHO-A | Kho A (HCM) | KHO |
| KHO-B | Kho B (HN) | KHO |

2. **Chức danh:** Quản trị hệ thống, Giám đốc vận hành, Trưởng phòng, Nhân viên kinh doanh, Quản lý dự án, Nhân viên mua hàng, Thủ kho, Nhân viên kho.
- **Mong đợi:** cây hiển thị đúng 3 cấp; chưa có người đứng đầu.

### B5. Vai trò & Phân quyền (Hệ thống)
Tạo 9 role, gán permission và scope **đúng** [AO0.3 §5.1–5.2](ao0.3-admin-authorization-matrix.md#5-cấu-hình-uat-hiện-tại-permission--scope):

| Mã | Tên |
|---|---|
| UAT_COO | Giám đốc vận hành |
| UAT_SALES_HEAD | Trưởng phòng Kinh doanh |
| UAT_SALES | Sales |
| UAT_PM_HEAD | Trưởng phòng Dự án |
| UAT_PM | PM |
| UAT_PURCHASING_HEAD | Trưởng phòng Mua hàng |
| UAT_PURCHASING | Nhân viên Mua hàng |
| UAT_WH_KEEPER | Thủ kho |
| UAT_WH_STAFF | Nhân viên kho |

Sau đó chuyển 6 role seed (SALES, PM, PURCHASING, SALES_HEAD, PM_HEAD, WAREHOUSE_MANAGER) sang Ngừng dùng.
- **Mong đợi:** permission có scope (HĐ/PR) không lưu được khi chưa chọn scope; scope ngoài danh sách hỗ trợ không hiển thị (ví dụ `PR.CREATE` không có ALL/ASSIGNED). Key quản trị (`USER.*`, `ROLE.*`, `ORGANIZATION.*`, `*.CONFIGURE`) không gán được cho role nghiệp vụ.

### B6. Người dùng (Hệ thống → Người dùng)
1. Admin: thêm membership primary **CTY**, chức danh Quản trị hệ thống.
2. Tạo 14 tài khoản theo [AO0.3 §3](ao0.3-admin-authorization-matrix.md#3-danh-sách-15-nhân-sự): mã nhân viên, username, họ tên, role, kho, membership primary + chức danh.
- **Mong đợi:** mỗi user một role, đúng kho, đúng đơn vị; trạng thái "phải đổi mật khẩu".

### B7. Người đứng đầu đơn vị (Hệ thống → Cơ cấu tổ chức)
Làm **sau B6**, vì người đứng đầu phải có membership đang hoạt động tại đơn vị.

| Đơn vị | Người đứng đầu |
|---|---|
| CTY | coo (cần thêm membership phụ tại CTY) hoặc để trống — **BA chọn** |
| BGD | coo |
| KD | tp.kd |
| DA | tp.da |
| MH | tp.mh |
| KHO-A | tk.a |
| KHO-B | tk.b |
| KD-T1, KD-T2, KHO | để trống (hoặc BA chỉ định trưởng team) |

- **Mong đợi:** chọn người không thuộc đơn vị bị từ chối. Người đứng đầu **không** được cấp thêm quyền (kiểm ở B8).

### B8. Kiểm effective access (Hệ thống → Người dùng → chi tiết)
Với từng user, đối chiếu tab quyền hiệu lực với AO0.3 §5: permission, scope, nguồn role, đơn vị và kho. Đặc biệt:
- tp.kd: `PR.VIEW` = ASSIGNED + ORG_UNIT_TREE; đơn vị hiệu lực gồm KD, KD-T1, KD-T2.
- tp.da: không có `SALES_CONTRACT.VIEW` (G-02).
- tk.a: không có `PO.VIEW`; kho chỉ HCM.
- coo: `GI.APPROVE`, kho HCM + HN.

### B9. Cấu hình quy trình (Hệ thống → Cấu hình quy trình)
| Nhóm | Thành viên (Role) |
|---|---|
| Sales phụ trách hợp đồng (`SC_RESPONSIBLE_SALES`) | UAT_SALES |
| PM phụ trách hợp đồng (`SC_RESPONSIBLE_PM`) | UAT_PM |
| Duyệt PR luồng Sales (`PR_APPROVE_SALES`) | UAT_SALES_HEAD |
| Duyệt PR luồng PM (`PR_APPROVE_PM`) | UAT_PM_HEAD |
| Tiếp nhận PR (`PR_RECEIVE`) | UAT_PURCHASING |

- **Mong đợi:** danh sách thành viên hiệu lực hiện đúng người (3 Sales, 2 PM, tp.kd, tp.da, nv.mh). Thêm role thiếu permission bắt buộc bị từ chối.

### B10. Master data tối thiểu
Kiểm luôn phân quyền nghiệp vụ theo G-10 bằng cách đăng nhập đúng người:

| Người tạo | Dữ liệu mẫu |
|---|---|
| sales1 | Khách hàng KH-001 "Công ty Khách A"; sales3: KH-002 "Công ty Khách B" |
| nv.mh | NCC NCC-001 "Nhà cung cấp X"; sản phẩm SP-SN-01 "Thiết bị có SN" (quản lý SN, PCS), SP-01 "Cáp mạng" (không SN, M) |
| admin | Danh mục mua hàng (nếu UAT dùng), Loại hồ sơ / Cấu hình hồ sơ chứng từ (nếu UAT dùng) |

## C. Kiểm tra phân quyền ban đầu (smoke, không đi hết vòng đời)

Mỗi dòng: đăng nhập user, thực hiện, đối chiếu kết quả.

| # | User | Thao tác | Mong đợi |
|---|---|---|---|
| C1 | sales1 | Tạo HĐ nháp cho KH-001, chọn Sales phụ trách sales1, PM phụ trách pm1, Chốt | Thành công; dropdown Sales chỉ có 3 Sales, PM chỉ có pm1/pm2 |
| C2 | sales2 | Danh sách HĐ | **Không** thấy HĐ của C1 |
| C3 | sales3 | Tạo và chốt HĐ cho KH-002 | Thành công |
| C4 | tp.kd | Danh sách HĐ | Thấy HĐ C1 và C3 (ORG_UNIT_TREE) |
| C5 | pm1 | Danh sách HĐ | Thấy HĐ C1 (RESPONSIBLE); không thấy HĐ C3 |
| C6 | tp.da | Menu Hợp đồng bán | Không có quyền xem (G-02, đúng như chốt) |
| C7 | sales1 | Tạo PR hàng bán từ HĐ C1, Gửi duyệt | Người duyệt được giao trong nhóm Duyệt PR luồng Sales (tp.kd) |
| C8 | tp.kd | Duyệt PR C7 | Thành công; PR chuyển nv.mh tiếp nhận |
| C9 | pm1 | Tạo PR vật tư từ HĐ C1, Gửi duyệt | Giao tp.da; tp.da thấy PR (ASSIGNED) |
| C10 | sales2 | Danh sách PR | Không thấy PR C7/C9 |
| C11 | nv.mh | Danh sách PR; mở dialog Tạo PO | Thấy mọi PR (ALL); có nút Tạo PO; dropdown người duyệt PO có tp.mh (và admin, vì ADMIN giữ toàn bộ catalog) |
| C12 | nvk.a | Menu Kho vận | Có Phiếu nhập kho (tạo), không có nút Duyệt PNK; không thấy PO |
| C13 | tk.a | Menu Mua hàng | Không có Đơn đặt hàng (PO) |
| C14 | tk.b | Danh sách PNK/PXK | Chỉ chứng từ kho HN |
| C15 | coo | Menu Kho vận | Xem ĐNXK, PXK, Tồn kho; không có nút tạo ĐNXK/PXK |
| C16 | sales1 | Mở dialog Tạo ĐNXK | Chọn được HĐ C1, kho HCM/HN; dropdown người duyệt gồm tp.kd, tp.da (và admin nếu admin được gán kho) (G-03: chọn tp.kd) |
| C17 | admin | Trang PR C7 → Phân công lại | Có chức năng; các user nghiệp vụ không có |

Ghi nhận mọi sai khác vào bảng lỗi AO1 với: user, bước, kết quả thực tế, ảnh chụp.

## D. Checklist nghiệm thu AO1

- [ ] Dev DB `mini_erp` dùng cho UAT; không chạy test/seed demo trên DB này trong thời gian UAT.
- [ ] 4 ĐVT, 2 kho HCM/HN đang dùng.
- [ ] 10 đơn vị tổ chức đúng cây; 8 chức danh.
- [ ] 9 role `UAT_*` khớp AO0.3 §5; 6 role seed Ngừng dùng.
- [ ] 15 user: đúng role, kho, đơn vị primary, chức danh; admin thuộc CTY.
- [ ] Người đứng đầu đơn vị đặt theo B7.
- [ ] Effective access 14 user nghiệp vụ khớp AO0.3 §5 (B8).
- [ ] 5 nhóm ứng viên cấu hình theo Role, thành viên hiệu lực đúng.
- [ ] Master data tối thiểu do đúng người tạo (B10).
- [ ] C1–C17 đạt, hoặc sai khác đã ghi nhận và BA phân loại.
- [ ] Người tham gia UAT đã được thông báo các giới hạn ở §E.

## E. Giới hạn đã biết (thông báo cho người tham gia UAT)

1. **ĐNXK/PXK không có Data Scope** (G-06, G-07): Sales, PM, TP KD, TP DA được gán kho thấy **mọi** ĐNXK trong kho, không chỉ chứng từ của mình. Không ghi nhận là lỗi.
2. **Người duyệt ĐNXK** (G-03): hệ thống cho chọn bất kỳ TP nào có quyền và kho; người lập tự chọn đúng TP bộ phận.
3. **TP DA không xem HĐ** (G-02).
4. **PO unscoped** (G-04): mọi người có `PO.VIEW` thấy mọi PO.
5. **Phân bổ hàng hóa** = khai báo chi tiết/SN PNK; không có vị trí kho (G-08).
6. **Admin trong dropdown người duyệt**: ADMIN có mọi permission nên xuất hiện khi chọn người duyệt PO (và chứng từ kho nếu admin được gán kho). Không chọn admin khi UAT. Khuyến nghị không gán kho cho admin.

## Seed danh mục UAT/demo (`seed:catalog`)

Bổ sung danh mục phục vụ PR/PO/kho, gồm ĐVT, tiền tệ (VND, USD), thuế (VAT10/8/0), 8 hãng, 4 NCC kèm liên kết hãng–NCC, 14 mã hàng chính (10 quản lý SN, 4 không SN) và 3 mã hàng tạm. Dữ liệu nằm trong [seed-catalog.ts](../../apps/api/src/database/seed-catalog.ts).

```bash
pnpm seed:catalog -- --confirm-db mini_erp   # tên DB phải khớp current_database(), sai thì dừng
```

- Script chỉ thêm mới (`ON CONFLICT DO NOTHING`), không ghi đè bản ghi đã có. Chạy lại an toàn: mỗi bảng in `+N / tổng`, lần chạy sau sẽ là `+0`.
- Script không đụng tới người dùng, phân quyền, tổ chức, kho, nhóm ứng viên hay chứng từ. Không cần chạy `seed:demo`.

| HĐ | Dòng HĐ | Mã hàng đề xuất cho PR |
|---|---|---|
| SC-2026-000001 | RAMD5_6000 RAM DDR5 6000 32GB ×2 | `KF560C36BBE-32` (SN), phương án tạm `TMP-RAM-DDR5-32G` |
| SC-2026-000001 | CHIP_I5 i5 14600k ×1 | `BX8071514600K` (SN), phương án thay thế `BX8071514600KF` |
| SC-2026-000002 | LG27MOR LG 27" 2K 200Hz ×1 | `27GS75Q-B` (SN), phương án tạm `TMP-MON-27-2K` |
| (hàng không SN để thử kho) | | `AMP-CAT6-305`, `AMP-PC-CAT6-2M`, `AMP-RJ45-CAT6`, `INTEL-TIM-KIT` |
