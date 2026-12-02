# AO0.3 · Ma trận phân quyền cho Admin Operational UAT

- **Trạng thái:** **AO0 đóng về mặt tài liệu** — BA đã review và chốt 12 gap (§8). Bước tiếp theo: [AO1 runbook](ao1-admin-setup-uat.md).
- **Ngày:** 01/12/2026. Baseline `b3df6fc` (main, sau PR #25). Không thay đổi code, migration, seed hay DB.
- **Căn cứ:** [ORGANIZATION-AUTHORIZATION](../architecture/ORGANIZATION-AUTHORIZATION.md), [ADR-0018](../architecture/decisions/ADR-0018-organization-authorization.md), [04-PERMISSIONS](../04-PERMISSIONS.md), [02-BUSINESS-FLOWS](../02-BUSINESS-FLOWS.md); source: `database/migrations/1734048000000-DataScope.ts` (`SUPPORTED_SCOPES`), `1734134400000-WorkflowCandidateGroups.ts`, `database/oa3-default-scopes.ts`, `database/seed.ts`, `modules/workflow/candidate-group-registry.ts`, `modules/workflow/workflow.ts`, `modules/identity/authorization.ts` (`usersWithPermission`), controller/service inbound, outbound, procurement, sales-contracts; web `CreateGirDialog`, `GoodsReceiptsPage`, `GirDetailView`.
- **Nguyên tắc:** role seed hiện tại **không** được coi là thiết kế đúng. Tài liệu tách **ma trận nghiệp vụ mục tiêu** (§4) và **cấu hình UAT hiện tại** (§5).

Thuật ngữ: HĐ = Sales Contract; PR; PO; ĐNNK = GRR; PNK = GR; ĐNXK = GIR; PXK = GI.

## 1. Năng lực phân quyền hiện có

| Cơ chế | Hiện trạng | Áp dụng cho |
|---|---|---|
| Permission Catalog | Hệ thống định nghĩa; Admin tạo Role nghiệp vụ, gán permission và scope qua UI (OA5.2). Key `admin_only` (USER/ROLE/ORGANIZATION/…CONFIGURE/DOSSIER_*) chỉ gán được cho ADMIN. | Mọi chứng từ |
| Data Scope (`ALL, CREATOR, RESPONSIBLE, ASSIGNED, ORG_UNIT, ORG_UNIT_TREE`) | **Chỉ** HĐ và PR. Các key khác unscoped. Nhiều scope của một permission là **union** (OR). | `SALES_CONTRACT.VIEW/CREATE/ASSIGN_PM`, `PR.VIEW/CREATE/APPROVE/RECEIVE/REASSIGN/DOSSIER_MANAGE` |
| Scope `WAREHOUSE` | Có trong engine, không permission nào khai báo. | — |
| Warehouse Access (`user_warehouses`) | Kiểm cứng: tạo/duyệt GRR/GR/GIR/GI trong kho được gán; danh sách = kho được gán ∪ mình tạo (∪ GIR mình được giao duyệt). | ĐNNK, PNK, ĐNXK, PXK, tồn kho |
| Người duyệt PO/GRR/GR/GIR/GI | Người tạo chọn từ dropdown: user active có `<DOC>.APPROVE` (và có kho của chứng từ), trừ chính mình. Không lọc theo tổ chức. | |
| Candidate Group (5) | Membership Role + User, tại Hệ thống → Cấu hình quy trình; thành viên phải có `processPermission`. | HĐ, PR |
| Cây tổ chức | Không tự cấp quyền; chỉ có tác dụng qua `ORG_UNIT(_TREE)`. Owner HĐ/PR = đơn vị primary của người tạo lúc tạo. | HĐ, PR |

**Kiểm tra nhất quán `SALES_CONTRACT.ASSIGN_PM`:** migration `WorkflowCandidateGroups` khai báo `supported_scopes = ALL, CREATOR, RESPONSIBLE, ORG_UNIT, ORG_UNIT_TREE`; seed SALES cấp `CREATOR, RESPONSIBLE` ⊂ supported. Service kiểm ASSIGN_PM trên trạng thái dự kiến của HĐ khi chọn/đổi PM. **Nhất quán**, không có gap.

## 2. Mô hình tổ chức

```
CTY  Công ty mẫu                        (Admin)            head: COO
├── BGD   Ban Giám đốc                  (COO)              head: COO
├── KD    Phòng Kinh doanh              (TP KD)            head: TP KD
│   ├── KD-T1  Team Sales 1             (Sales 1, Sales 2) head: — (BA chọn, xem AO1 §B6)
│   └── KD-T2  Team Sales 2             (Sales 3)          head: —
├── DA    Phòng Dự án                   (TP DA, PM 1, PM 2) head: TP DA
├── MH    Phòng Mua hàng                (TP MH, NV MH)     head: TP MH
└── KHO   Khối Kho                      —                  head: —
    ├── KHO-A  Kho A (HCM)              (Thủ kho A, NV kho A) head: Thủ kho A
    └── KHO-B  Kho B (HN)               (Thủ kho B, NV kho B) head: Thủ kho B
```

Admin thuộc đơn vị **CTY** (quyết định BA). Kho master data: `HCM` (Kho A, đã có từ seed), `HN` (Kho B). Đơn vị kho chỉ để hiển thị; quyền kho đi qua `user_warehouses`. Head đơn vị không cấp quyền.

## 3. Danh sách 15 nhân sự

| # | Username | Họ tên (mẫu) | Đơn vị primary | Chức danh | Role UAT | Kho |
|---|---|---|---|---|---|---|
| 1 | admin | Quản trị hệ thống | CTY | Quản trị hệ thống | ADMIN | — |
| 2 | coo | Giám đốc vận hành | BGD | Giám đốc vận hành | UAT_COO | HCM, HN |
| 3 | tp.kd | Trưởng phòng Kinh doanh | KD | Trưởng phòng | UAT_SALES_HEAD | HCM, HN |
| 4 | sales1 | Nhân viên Sales 1 | KD-T1 | Nhân viên kinh doanh | UAT_SALES | HCM, HN |
| 5 | sales2 | Nhân viên Sales 2 | KD-T1 | Nhân viên kinh doanh | UAT_SALES | HCM, HN |
| 6 | sales3 | Nhân viên Sales 3 | KD-T2 | Nhân viên kinh doanh | UAT_SALES | HCM, HN |
| 7 | tp.da | Trưởng phòng Dự án | DA | Trưởng phòng | UAT_PM_HEAD | HCM, HN |
| 8 | pm1 | PM 1 | DA | Quản lý dự án | UAT_PM | HCM, HN |
| 9 | pm2 | PM 2 | DA | Quản lý dự án | UAT_PM | HCM, HN |
| 10 | tp.mh | Trưởng phòng Mua hàng | MH | Trưởng phòng | UAT_PURCHASING_HEAD | HCM, HN |
| 11 | nv.mh | Nhân viên Mua hàng | MH | Nhân viên mua hàng | UAT_PURCHASING | HCM, HN |
| 12 | tk.a | Thủ kho A | KHO-A | Thủ kho | UAT_WH_KEEPER | HCM |
| 13 | tk.b | Thủ kho B | KHO-B | Thủ kho | UAT_WH_KEEPER | HN |
| 14 | nvk.a | Nhân viên kho A | KHO-A | Nhân viên kho | UAT_WH_STAFF | HCM |
| 15 | nvk.b | Nhân viên kho B | KHO-B | Nhân viên kho | UAT_WH_STAFF | HN |

Sales/PM được gán hai kho để lập ĐNXK (G-06); TP KD/DA để duyệt ĐNXK (G-07). Một Role cho mỗi vai trò; kho phân biệt bằng `user_warehouses`.

## 4. Ma trận nghiệp vụ mục tiêu

Mô tả điều BA muốn, độc lập với khả năng hệ thống. Cột "UAT" cho biết mức đáp ứng: **Đủ**, **Một phần** (kèm gap), **Backlog**.

| Vai trò | Mục tiêu nghiệp vụ | UAT |
|---|---|---|
| Admin | Quản trị hệ thống, danh mục hệ thống; giữ `PR.REASSIGN` | Đủ |
| COO | Duyệt PXK hai kho; xem PXK, ĐNXK, tồn kho hai kho | Đủ |
| TP KD | Duyệt PR, ĐNXK của phòng và đơn vị trực thuộc; chỉ xem dữ liệu phòng | Một phần: PR đủ; ĐNXK không ép đúng phòng (G-03), xem mọi ĐNXK trong kho (G-07) |
| Sales | Lập HĐ, PR, ĐNXK; tạo/cập nhật khách hàng; chỉ xem chứng từ mình tạo/phụ trách | Một phần: HĐ/PR đủ; ĐNXK/PXK xem toàn kho (G-06) |
| TP DA | Duyệt PR, ĐNXK của phòng; xem HĐ dự án của phòng | Một phần: không xem được HĐ do Sales tạo (G-02); ĐNXK như TP KD |
| PM | Phụ trách HĐ, lập PR, ĐNXK; chỉ xem chứng từ mình tạo/phụ trách | Một phần: như Sales (G-06) |
| TP MH | Duyệt PO, ĐNNK | Đủ (PO unscoped, G-04) |
| NV MH | Tiếp nhận PR, lập PO, ĐNNK; tạo/cập nhật sản phẩm, NCC | Đủ |
| Thủ kho | Duyệt PNK, lập PXK, xác nhận hoàn thành xuất tại kho phụ trách | Đủ |
| NV kho | Lập PNK, khai báo chi tiết PNK/SN (= phân bổ hàng hóa) tại kho phụ trách | Đủ (G-08) |

## 5. Cấu hình UAT hiện tại (permission × scope)

Ký hiệu: ● unscoped; scope ghi rõ; — không cấp. "Kho" = cần `user_warehouses` (§3).

### 5.1 HĐ, PR, danh mục

| Permission | SALES | PM | SALES_HEAD | PM_HEAD | PURCHASING | PURCHASING_HEAD | COO | WH_KEEPER | WH_STAFF |
|---|---|---|---|---|---|---|---|---|---|
| `SALES_CONTRACT.VIEW` | CREATOR, RESPONSIBLE | RESPONSIBLE | ORG_UNIT_TREE | — (G-02) | — | — | — | — | — |
| `SALES_CONTRACT.CREATE` | CREATOR, RESPONSIBLE | — | — | — | — | — | — | — | — |
| `SALES_CONTRACT.ASSIGN_PM` | CREATOR, RESPONSIBLE | — | — | — | — | — | — | — | — |
| `CUSTOMER.VIEW` / `CREATE` / `UPDATE` | ● ● ● | VIEW | VIEW | — | — | — | — | — | — |
| `PR.VIEW` | CREATOR, RESPONSIBLE, ASSIGNED | CREATOR, RESPONSIBLE, ASSIGNED | ASSIGNED, ORG_UNIT_TREE | ASSIGNED, ORG_UNIT_TREE | ALL | — | — | — | — |
| `PR.CREATE` | CREATOR, RESPONSIBLE | CREATOR, RESPONSIBLE | — | — | — | — | — | — | — |
| `PR.APPROVE` | — | — | ASSIGNED | ASSIGNED | — | — | — | — | — |
| `PR.RECEIVE` | — | — | — | — | ASSIGNED | — | — | — | — |
| `PR.DOSSIER_MANAGE` | CREATOR, RESPONSIBLE | CREATOR, RESPONSIBLE | — | — | ASSIGNED | — | — | — | — |
| `PRODUCT.VIEW` | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `PRODUCT.CREATE` / `UPDATE` | — | — | — | — | ● ● | — | — | — | — |
| `SUPPLIER.VIEW` / `CREATE` / `UPDATE` | — | — | — | — | ● ● ● | VIEW | — | — | — |
| `WAREHOUSE.VIEW` | ● | ● | ● | ● | ● | ● | ● | ● | ● |

`PR.REASSIGN` chỉ ADMIN (G-09). `PR.DOSSIER_MANAGE` theo trách nhiệm chứng từ: người lập (CREATOR/RESPONSIBLE) và người tiếp nhận (ASSIGNED). TP KD giữ `SALES_CONTRACT.VIEW` ORG_UNIT_TREE để đọc HĐ của Sales trong phòng (HĐ owner = KD-T1/KD-T2).

### 5.2 Mua hàng, kho

| Permission | SALES | PM | SALES_HEAD | PM_HEAD | PURCHASING | PURCHASING_HEAD | COO | WH_KEEPER | WH_STAFF |
|---|---|---|---|---|---|---|---|---|---|
| `PO.VIEW` / `CREATE` | — | — | — | — | ● ● | VIEW | — | — | — |
| `PO.APPROVE` | — | — | — | — | — | ● | — | — | — |
| `GRR.VIEW` / `CREATE` | — | — | — | — | ● ● kho | VIEW kho | — | VIEW kho | VIEW kho |
| `GRR.APPROVE` | — | — | — | — | — | ● kho | — | — | — |
| `GR.VIEW` / `CREATE` | — | — | — | — | — | — | — | VIEW kho | ● ● kho |
| `GR.DECLARE_DETAILS` | — | — | — | — | — | — | — | — | ● kho |
| `GR.APPROVE` | — | — | — | — | — | — | — | ● kho | — |
| `GIR.VIEW` / `CREATE` | ● ● kho | ● ● kho | VIEW kho | VIEW kho | — | — | VIEW kho | VIEW kho | — |
| `GIR.APPROVE` | — | — | ● kho | ● kho | — | — | — | — | — |
| `GIR.COMPLETE` | — | — | — | — | — | — | — | ● kho | — |
| `GI.VIEW` / `CREATE` | — | — | — | — | — | — | VIEW kho | ● ● kho | VIEW kho |
| `GI.APPROVE` | — | — | — | — | — | — | ● kho | — | — |
| `INVENTORY.VIEW` | — | ● kho | — | — | — | — | ● kho | ● kho | ● kho |

Quản trị (ADMIN): `USER.*`, `ROLE.*`, `ORGANIZATION.*`, `UOM.MANAGE`, `WAREHOUSE.CREATE/UPDATE`, `SALES_CONTRACT.CONFIGURE`, `PR.CONFIGURE`, `PR.REASSIGN`, `PROCUREMENT_CATALOG.MANAGE`, `DOSSIER_TYPE.*`, `DOSSIER_CONFIG.MANAGE`; ADMIN có toàn bộ catalog nhưng không bypass nghiệp vụ.

### 5.3 Dependency quyền đọc nguồn (đã kiểm source)

| Thao tác | Quyền bắt buộc | Kết luận |
|---|---|---|
| NV kho lập PNK | `GR.CREATE` + kho; danh sách GRR nguồn lấy qua `/goods-receipt-requests/available-for-gr` (chỉ cần `GR.CREATE`) | **Không cần** `GRR.VIEW`. Cấp `GRR.VIEW` để mở xem ĐNNK nguồn (khuyến nghị, không bắt buộc). |
| NV MH lập ĐNNK | `GRR.CREATE` + kho; chọn PO cần `PO.VIEW` | NV MH có `PO.VIEW`. |
| TP MH duyệt ĐNNK/PO | `GRR.APPROVE` + kho, `GRR.VIEW`; `PO.APPROVE`, `PO.VIEW` | Đã cấp. |
| Sales/PM lập ĐNXK | `GIR.CREATE` + kho; chọn HĐ qua `GET /sales-contracts` cần `SALES_CONTRACT.VIEW` khớp scope; dòng PR qua `gir-pr-lines` (`GIR.CREATE`) | Đã cấp (CREATOR/RESPONSIBLE). |
| Thủ kho lập PXK | Nút "Tạo PXK" nằm trong chi tiết ĐNXK: cần `GIR.VIEW` + `GI.CREATE` + kho | Đã cấp `GIR.VIEW` cho Thủ kho. |
| Thủ kho xem PNK để duyệt | `GR.VIEW` + `GR.APPROVE` + kho | Đã cấp. `PO.VIEW` **không** cần (G-04). |
| COO duyệt PXK | `GI.VIEW` + `GI.APPROVE` + kho | Đã cấp. |
| Chọn kho trên form | `WAREHOUSE.VIEW` (mọi role) | Đã cấp. |

## 6. Candidate Group (cấu hình theo Role)

| Nhóm | Thành viên (Role) | Permission bắt buộc |
|---|---|---|
| `SC_RESPONSIBLE_SALES` | UAT_SALES | `SALES_CONTRACT.CREATE` |
| `SC_RESPONSIBLE_PM` | UAT_PM | `PR.CREATE` |
| `PR_APPROVE_SALES` | UAT_SALES_HEAD | `PR.APPROVE` |
| `PR_APPROVE_PM` | UAT_PM_HEAD | `PR.APPROVE` |
| `PR_RECEIVE` | UAT_PURCHASING | `PR.RECEIVE` |

PO, ĐNNK, PNK, ĐNXK, PXK không có nhóm ứng viên; người tạo chọn người duyệt từ dropdown.

## 7. Trình tự Admin thiết lập

Chi tiết từng bước, dữ liệu mẫu và checklist: [AO1 runbook](ao1-admin-setup-uat.md). Tóm tắt: ĐVT → Kho → Cơ cấu tổ chức → Chức danh → Role → Người dùng (role, kho, membership) → Người đứng đầu đơn vị → Kiểm effective access → Candidate Group → Master data.

## 8. Quyết định BA cho 12 gap (đã chốt)

| Mã | Quyết định | Backlog |
|---|---|---|
| G-01 | `PR.APPROVE` = ASSIGNED; `PR.VIEW` của TP = ASSIGNED + ORG_UNIT_TREE (union). | — |
| G-02 | Không cấp ALL cho TP DA để xem HĐ. | Scope HĐ cho phòng Dự án |
| G-03 | TP đúng bộ phận duyệt ĐNXK; khi UAT người lập tự chọn đúng người. | Ràng buộc người duyệt ĐNXK theo bộ phận |
| G-04 | PO unscoped; TP MH duyệt PO; Thủ kho không có `PO.VIEW`. | — |
| G-05 | NV MH lập ĐNNK, TP MH duyệt; cả hai gán hai kho. | — |
| G-06 | Sales và PM lập ĐNXK. Giới hạn hiện tại: người được gán kho thấy mọi ĐNXK/PXK trong kho. | Data Scope ĐNXK/PXK (review nghiệp vụ sau AO) |
| G-07 | Gán hai kho cho TP KD/DA khi UAT. | Giới hạn phạm vi dữ liệu |
| G-08 | Phân bổ hàng hóa = khai báo chi tiết PNK và SN. Không quản lý vị trí kho. | — |
| G-09 | Admin giữ `PR.REASSIGN`; Thủ kho giữ `GIR.COMPLETE`; hồ sơ PR theo trách nhiệm chứng từ. | — |
| G-10 | Sales tạo/cập nhật khách hàng; NV MH tạo/cập nhật sản phẩm, NCC; Admin quản lý danh mục hệ thống. | — |
| G-11 | COO xem PXK, ĐNXK, tồn kho hai kho. | — |
| G-12 | Chỉ COO có `GI.APPROVE` trong role nghiệp vụ. | — |

**Backlog sau AO:** G-02, G-03, G-06, G-07. Các giới hạn này phải được thông báo cho người tham gia UAT (AO1 §E).
