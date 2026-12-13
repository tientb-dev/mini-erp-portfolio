# INV4 — Integration & Readiness

**Trạng thái:** **CLOSED · BA PASS** (13/12/2026). BA UAT trên Dev đạt, 9 finding UAT-01…09 đã đối ứng (§12), refinement cuối đạt self-review (§12.2). Dev 60/60 (G4). Discovery được BA chấp nhận với Q1–Q3 (§2). Không reset hay migrate Dev/PROD. Không đăng ký M2d. Không bắt đầu Outbound. Runbook PROD riêng tư giữ nguyên.
**Phạm vi canonical:** [INV1 §10](inv1-inventory-specification.md#10-roadmap) dòng INV4: tích hợp, E2E, BA UAT, phát hành (diễn tập M0–M9); gate 05 §B, §E, §I và I-RG-01.

## 1. Baseline

| Mục | Kết quả |
|---|---|
| `main` | Fast-forward tới `b1af9d2` (B28, #61). CI #61 **success** |
| Branch | `test/inv4-integration-readiness` từ `b1af9d2`; runbook discovery giữ nguyên rồi cập nhật tại đây |
| Migration | 61 file, 60 đăng ký; chỉ M2d `WarehouseBranchRequired1735516800000` chưa đăng ký (đúng kế hoạch) |

## 2. Quyết định BA

| Q | Quyết định | Áp dụng |
|---|---|---|
| Q1 | Mở rộng Public Demo đến Inventory, đủ `WAREHOUSE_STAFF`, `WAREHOUSE_MANAGER`, `CHIEF_ACCOUNTANT`; dùng lại tài khoản hiện có nếu phù hợp; không mở rộng quyền | §4 |
| Q2 | Giữ quyết định INV1/INV2.5 về `WAREHOUSE_MANAGER`: Admin thu hẹp thủ công theo report khi phát hành, không migration thu hồi | Checklist §9 bước M8 |
| Q3 | BA chỉ UAT một kịch bản E2E theo vai trò; agent kiểm chứng kỹ thuật, transaction, quyền, migration | §8; §5–§7 |

## 3. Kết quả G1–G6

| Gap | Kết quả |
|---|---|
| G1 E2E một mạch | **Đạt.** `public-demo-flow.int.spec.ts` chạy HĐ → PR → PO → ĐNNK → PNK hai bước → Tồn/Lô/SN/Lịch sử/Tra cứu SN → Thu hồi → duyệt lại, chỉ bằng đăng nhập Public Demo theo vai trò; `RECONCILE_SQL` rỗng sau duyệt và sau duyệt lại; đúng một giao dịch nhập còn hiệu lực |
| G2 Public Demo | **Đạt.** 9 tài khoản (§4); provisioning mở rộng có kiểm Chi nhánh/kho theo mapping |
| G3 Migration rehearsal | **Đạt** (§6): upgrade thật trên bản sao Dev cô lập; rollback trong phạm vi guard; diễn tập trên dữ liệu Inventory đại diện trong suite PostgreSQL |
| G4 Dev migration | **Đạt (13/12/2026, BA chọn UAT trên Dev).** Trước đó Dev 58/60. Backup `pg_dump -Fc` Dev trước khi chạy (giữ ngoài repo); preflight: 2 migration còn thiếu không có điều kiện chặn khi up (diễn tập §6 đạt). `migration:run` → **60/60**, không reset, không M2d. Chuẩn bị UAT ở §8.1 |
| G5 Traceability | **Đạt** (§7): 45 mã đối chiếu theo nội dung. Phát hiện I-TR-* không có test tự động → bổ sung. Bổ sung targeted test cho 12 mã chỉ có bằng chứng gián tiếp |
| G6 Baseline | **Đạt.** `main` đồng bộ, CI #61 PASS |

## 4. Public Demo — tài khoản và role mapping

| Mã NV | Username | Role | Nhóm ứng viên | Kho (scope W) | Bước trong E2E |
|---|---|---|---|---|---|
| DEMO001 | `demo.sales` | `SALES` | `SC_RESPONSIBLE_SALES` | — | Lập, chốt HĐ; lập, gửi PR |
| DEMO002 | `demo.sales-head` | `SALES_HEAD` | `PR_APPROVE_SALES` | — | Duyệt PR |
| DEMO003 | `demo.pm` | `PM` | `SC_RESPONSIBLE_PM` | — | Xem HĐ được phân công |
| DEMO004 | `demo.pm-head` | `PM_HEAD` | `PR_APPROVE_PM` | — | (PR do PM gửi) |
| DEMO005 | `demo.purchaser` | `PURCHASING` | `PR_RECEIVE` | — | Tiếp nhận PR, lập PO, xác nhận; **lập, gửi ĐNNK** (dùng lại) |
| DEMO006 | `demo.director` | `DIRECTOR` | `PO_APPROVE` | — | Duyệt PO |
| DEMO007 | `demo.warehouse-manager` | `WAREHOUSE_MANAGER` | `GRR_APPROVE`, `GR_REVIEW` @ Chi nhánh | Có | Duyệt ĐNNK, xem xét PNK |
| DEMO008 | `demo.warehouse-staff` | `WAREHOUSE_STAFF` | — | Có | Lập PNK, khai báo SN, gửi xem xét, Thu hồi; xem Inventory |
| DEMO009 | `demo.chief-accountant` | `CHIEF_ACCOUNTANT` | `GR_APPROVE` @ Chi nhánh | — | Duyệt cuối PNK |

Cơ chế (code `apps/api/src/database/provision-demo.ts`; vận hành [PROD4 §2](prod4-public-demo.md#2-tạo-tài-khoản-demo-script-prod41)):

- Role mặc định và grant INV2.5 giữ nguyên; script không cấp quyền. Kiểm `isDemoDeniedPermission`/`demoAllowed` như PROD4.1: cả 9 role đạt, không có quyền quản trị.
- Nhóm theo Chi nhánh lấy `branch` từ mapping; kho lấy `warehouses` (mã kho Active) từ mapping. Thiếu/thừa/sai → dừng, không ghi gì (một transaction).
- Tài khoản đã có không bị sửa; thiếu kho đã cấu hình → dừng.
- Kế toán trưởng có `INVENTORY.VIEW_PRICE` nhưng không có `INVENTORY.VIEW` (04): xem Tồn kho → 403. Đây là bộ quyền đã chốt, không mở rộng cho demo.

**Lưu ý phát hành:** `PUBLIC_DEMO_ACCOUNTS` mới (PROD4 §3) chỉ đặt sau khi chạy provisioning trên PROD và BA PASS. Việc này thuộc runbook PROD riêng.

## 5. Kiểm chứng kỹ thuật bổ sung

| Test | Ca |
|---|---|
| `public-demo-flow.int.spec.ts` (4 ca) | PROD4.1 + INV4 mapping (thiếu/thừa Chi nhánh/kho, kho không tồn tại), tạo 9 tài khoản, rerun không đổi, tài khoản có sẵn thiếu kho → dừng; E2E G1; I-GRR-17 |
| `inbound.int.spec.ts` · *INV4 acceptance traceability* (5 ca) | I-GRR-01/02, I-GR-01, I-GR-15/16/09, I-GR-19, I-AU-08 |
| `inbound.int.spec.ts` · *INV4 line trace regression* | I-TR-02, I-TR-05, I-TR-06 |
| `inbound.int.spec.ts` · *INV4 release rehearsal* (2 ca) | I-MG-03 (M6 preflight); I-MG-02/04, M9 |
| `catalogs.test.tsx` | I-BR-14 (thông báo chặn kích hoạt kho thuộc Chi nhánh ngừng, khóa/không khóa Chi nhánh) |

## 6. Migration rehearsal

**A. Upgrade verification và M0 trên bản sao Dev cô lập** (`mini_erp_inv4_rehearsal`, cùng PostgreSQL local; Dev chỉ bị đọc bằng `pg_dump`):

| Bước | Kết quả |
|---|---|
| M0 backup | `pg_dump -Fc` Dev → file ngoài repo (≈ 335 KB, `pg_restore -l` 72 TABLE DATA) |
| M0 restore | `pg_restore` vào DB mới; snapshot 16 chỉ số (HĐ, dòng HĐ, PR, PO, ĐNNK, PNK, chi tiết PNK, PXK, lô, SN, giao dịch, Σ thực tế, Σ giữ chỗ, user, grant) **giống hệt** Dev |
| M1 preflight | Bản sao giống Dev: ĐNNK/PNK = 0 (Q10), role trùng mã = 0 và kho chưa có Chi nhánh = 0 theo PRE-INV3; preflight QTY/M6 nằm trong chính migration |
| Upgrade | `pnpm migration:run`: `InventoryViewPrice`, `InventoryCurrentInformation` thành công → 60/60. Số liệu nghiệp vụ không đổi; `role_permissions` +8 đúng bảng 04 (`INVENTORY.VIEW_PRICE`: ADMIN, CHIEF_ACCOUNTANT, COO, PURCHASING, WAREHOUSE_MANAGER; `INVENTORY.UPDATE_INFO`: ADMIN, WAREHOUSE_MANAGER, WAREHOUSE_STAFF). `RECONCILE_SQL` rỗng |
| Rollback | `migration:revert` ×2 → snapshot trùng trước upgrade; `migration:run` lại → trùng lần upgrade đầu; reconcile rỗng |

Dev không có ĐNNK/PNK/lô/SN nên A chưa phủ dữ liệu Inventory. Vì vậy có thêm B.

**B. Diễn tập trên dữ liệu Inventory đại diện** (suite PostgreSQL, DB Test clone cô lập, dữ liệu do suite tạo qua API: HĐ, PR, PO, ĐNNK, PNK đủ trạng thái, lô, SN, PXK, thông tin hiện tại):

| Ca | Kết quả |
|---|---|
| I-MG-03 | Có ĐNNK và PNK `WAITING_FOR_APPROVE` → `up()` của `GrrCommonWorkflow`/`GrCommonWorkflow` dừng với thông điệp M6; số liệu không đổi |
| Down guard | Có thông tin hiện tại INV3.5 → `down` dừng "restore a backup instead", không đổi gì. Đúng contract: hệ thống đã phát sinh dữ liệu mới thì rollback = restore M0. Không sửa migration |
| I-MG-02/04, M9 | Chỉ trên bản sao: bỏ bản ghi INV3.5 → down 2 migration INV3 → up. HĐ, PR, PO, ĐNNK, PNK, chi tiết, lô, SN, giao dịch, Σ tồn/giữ chỗ, trạng thái PNK không đổi; `RECONCILE_SQL` rỗng |

Không kiểm: up/down các migration trước INV3 (đã kiểm ở checkpoint tương ứng: M2a/M2d `branches`, M4 `I-DP-03`, P2/P3/P4 price, INV2.6c/2.7 down guard), M2d (không thực hiện).

Bản sao `mini_erp_inv4_rehearsal` và file dump nằm ngoài repo, có thể xóa sau khi BA PASS.

## 7. Acceptance mapping (45 mã chưa ánh xạ ở discovery)

| Nhóm | Mã | Bằng chứng |
|---|---|---|
| Có trong tên test dạng dải | I-AU-02/11/15, I-GRR-14, I-PG-02, I-IVF-02, I-PT-03/04, I-GRF-07, I-CD-11, I-PRC-12 | `inbound.int.spec.ts` (I-AU-01/02/15, I-AU-09/11/12/14, I-GRR-10…15, I-PG-01/02/04/05, I-IVF-01…05, I-PT-01/03/04/05, I-GRF-05…09); `branch-workflow-candidates` I-CD-09/11; `price-authorization` I-PRC-05/12 |
| Có bằng chứng theo nội dung | I-BR-11 (`branches` reference lookup), I-BR-12 (`branches` R04 history), I-BR-13 (`inbound` R01 `WAREHOUSE_BRANCH_REQUIRED`), I-CD-04 (`workflow-candidate-groups` `ACCOUNT_INACTIVE`/`EMPLOYMENT_INACTIVE`), I-GR-05/06 (I-GR-04/B25, GR10), I-GR-10 (web `gr.test` GR10/GR14), I-GR-11 (stale/after submit), I-GR-12/14 (B10 R3), I-GR-13 (B07/B09, C72), I-GR-17 (C68c, B20 PRE-INV3, G1), I-GR-20/21 (I-AU-04/12), I-GR-22 (`toApproval` cùng người), I-GRF-14 (nhiều ĐNNK/PO trong I-GRR-10…15), I-LST-03 (web `list-actions`, API stale 409), I-TR-01/03/04 (INV3.4 REST + E03b.2 trong suite) | Đạt |
| **Thiếu bằng chứng, đã bổ sung test** | I-GRR-01/02, I-GRR-17, I-GR-01, I-GR-09, I-GR-15, I-GR-16, I-GR-19, I-AU-08, I-TR-02/05/06, I-MG-02/03/04, I-BR-14 (UI) | §5 |

**Gap phát hiện:** I-TR-01…06 (INV3.4) chỉ có bằng chứng REST thủ công; không có test tự động cho `/inventories/line-trace`. Đã thêm regression cho I-TR-02/05/06. I-TR-01/03/04 còn dựa trên bằng chứng INV3.4 và web test hiện có, không chặn.

## 8. BA UAT — kịch bản E2E theo vai trò

**Môi trường:** Dev local (`mini_erp`, API + web với `PUBLIC_DEMO_ENABLED=true`, 9 tài khoản demo). URL và cách dựng ở §8.1. Mỗi bước: màn Đăng nhập → **Trải nghiệm nhanh theo vai trò** → chọn vai trò → làm → Đăng xuất.

| # | Vai trò | Thao tác | Kết quả mong đợi |
|---|---|---|---|
| 1 | Nhân viên Mua hàng | Danh mục → Hàng hóa: thêm PN `UAT-SW-24` "Switch 24 cổng", quản lý SN | Lưu thành công |
| 2 | Nhân viên Sales | Tạo HĐ (khách hàng mới, file PDF, PM = Demo PM, dòng "Switch 24 cổng" SL 2), Chốt HĐ; tạo PR từ dòng HĐ với PN `UAT-SW-24` SL 2; Gửi duyệt (Trưởng Sales, Mua hàng) | HĐ Đang hiệu lực; PR Chờ duyệt |
| 3 | Trưởng bộ phận Sales | Duyệt PR | PR Đã duyệt |
| 4 | Nhân viên Mua hàng | Tiếp nhận PR; lập PO từ dòng PR (SL 2); Gửi duyệt Giám đốc | PO Chờ duyệt |
| 5 | Giám đốc | Duyệt PO | PO Đã duyệt |
| 6 | Nhân viên Mua hàng | Xác nhận đặt hàng; từ List PO → Tạo ĐNNK, kho **HCM**, hóa đơn GTGT; Gửi duyệt **Demo Thủ kho** | PO Hoàn tất; ĐNNK Chờ duyệt; tiến độ PO: Đang giữ chưa nhập 2 |
| 7 | Thủ kho | Duyệt ĐNNK | ĐNNK Đã duyệt; Tồn kho chưa có `UAT-SW-24` |
| 8 | Nhân viên kho | List ĐNNK → Tạo PNK; nhập SN `UAT-SN-01`, `UAT-SN-02`; Gửi xem xét (người xem xét Demo Thủ kho, người duyệt Demo Kế toán trưởng) | PNK Chờ xem xét |
| 9 | Thủ kho | Xem xét PNK | PNK Chờ duyệt |
| 10 | Kế toán trưởng | Duyệt PNK. Thử mở Tồn kho | PNK Đã duyệt; Tồn kho không có trong menu hoặc báo không có quyền |
| 11 | Nhân viên kho | Tồn kho (Tổng hợp, Theo lô, Theo SN), Lịch sử giao dịch, Tra cứu SN `UAT-SN-01` → truy vết | HCM `UAT-SW-24` thực tế 2, khả dụng 2; 1 lô nguồn HĐ bước 2; 2 SN; 1 giao dịch nhập; truy vết đủ HĐ → PR → PO → ĐNNK → PNK; không có cột giá |
| 12 | Nhân viên kho | Thu hồi PNK (lý do) → Gửi xem xét lại → (Thủ kho xem xét, Kế toán trưởng duyệt như 9–10) | Sau Thu hồi tồn 0, lô/SN biến mất, Lịch sử PNK có Thu hồi; sau duyệt lại tồn 2, đúng 1 giao dịch nhập |

BA không cần kiểm lại các ca quyền/transaction/migration (§5–§7).

### 8.1 Dựng môi trường UAT

Đã dựng sẵn trên **DB Dev** (13/12/2026, BA quyết định UAT trên Dev và dùng lại dữ liệu cho các checkpoint sau), giữ đến khi BA PASS:

| Thành phần | Giá trị |
|---|---|
| Web | http://127.0.0.1:5186/login (vite, `VITE_API_BASE_URL=http://127.0.0.1:31436`) |
| API | http://127.0.0.1:31436, build từ branch INV4, `DATABASE_URL` Dev (`.env`), `PUBLIC_DEMO_ENABLED=true`, `PUBLIC_DEMO_ACCOUNTS` = `publicDemoAccountsValue()` |
| DB | PostgreSQL local `mini_erp` **60/60**; dữ liệu Dev có sẵn giữ nguyên (2 HĐ, 4 PR, 2 PO, 14 hàng hóa…) |
| Master data dùng lại | Chi nhánh/kho HCM, 14 hàng hóa, 4 NCC, 6 ĐVT, 8 thương hiệu, 2 tiền tệ, 3 thuế suất, đơn vị KD/DA/MH/BGD/KHO/CTY, chức danh HEAD/SALES/PM/PURCHASER/WH_KEEPER/WH_STAFF/COO |
| Bổ sung (thiếu trên Dev) | Role `DIRECTOR` theo PROD4 §2 (tạo bằng `RoleAdminService`, actor `admin`, có audit); điều khoản thanh toán `NET30`, địa điểm giao hàng `KHO-HCM` (PO bắt buộc). Không tạo chứng từ |
| Provisioning PROD4 §2 | Mapping: Giám đốc BGD/COO; Trưởng Sales KD/HEAD; Trưởng PM DA/HEAD; Sales KD/SALES; PM DA/PM; Mua hàng MH/PURCHASER; Thủ kho KHO/WH_KEEPER (CN HCM, kho HCM); NV kho KHO/WH_STAFF (kho HCM); KTT CTY/HEAD (CN HCM). Dry-run sạch → `--apply`: 9 CREATED, nhóm đủ (`GRR_APPROVE`/`GR_REVIEW`/`GR_APPROVE` @ HCM) |
| Smoke | 9 demo-login 200; danh mục hàng hóa/NCC/ĐVT/thương hiệu/tiền tệ/thuế/ĐKTT/ĐĐGH 200; Khách hàng 200 (Sales), 403 (Mua hàng, đúng quyền); Tồn kho 200 (NV kho), 403 (KTT); web 200 |

Lưu ý: không có cấu hình hồ sơ chứng từ và vị trí lưu trữ trên Dev, giống Test (đều không bắt buộc cho luồng). Khách hàng của HĐ do BA tạo ở bước 2.

[Ảnh màn Đăng nhập 1366×768](../screenshots/inv4/01-public-demo-roles-1366.png): 9 vai trò, nhãn và mô tả đúng. Danh sách dài hơn khung 768px nên phải cuộn để thấy Kế toán trưởng. Bố cục không vỡ; chỉ ghi nhận.

## 9. Migration / preflight checklist và readiness trước Outbound

| # | Bước | Điều kiện đạt | Trạng thái |
|---|---|---|---|
| M0 | Backup DB + storage hồ sơ; diễn tập restore | Restore khớp snapshot | Đạt trên bản sao Dev (§6A) |
| M1 | Preflight chỉ đọc: số lượng > 2 chữ số thập phân; SN lẻ; ĐNNK/PNK = 0 (Q10); `M4_ROLE_CODE_CONFLICT_SQL`; ảnh chụp `M4_UNSCOPED_GRANTS_SQL` | Mọi giả định đúng, nếu không: dừng, báo BA | Đạt Dev (PRE-INV3); PROD theo runbook riêng |
| M2a–c | Chi nhánh nullable; Admin gán; `branch_id IS NULL` rỗng | Không còn kho chưa gán | Dev đạt |
| M2d | **Không thực hiện ở bản này**; đăng ký ở bản sau khi M2c đạt trên môi trường đích | — | Deferred |
| M3–M7 | Chạy 60 migration đã đăng ký | Không lỗi preflight | Đạt trên bản sao; Dev 60/60 (13/12/2026) |
| M8 | `RECONCILE_SQL`; đếm trước/sau; checklist [INV2.5 §4.3](inv2.5-inventory-authorization.md#43-checklist-cấu-hình-quyền-tại-inv4-trước-khi-mở-hệ-thống-cho-người-dùng) (Q2: Admin thu hẹp `WAREHOUSE_MANAGER` theo report); nhóm ứng viên Chi nhánh; Public Demo provisioning (§4); smoke theo role | Số liệu khớp; mỗi role đúng phạm vi | Đạt trên Test (G1); PROD khi phát hành |
| M9 | Rollback = restore M0 khi đã có dữ liệu/grant mới | Đã diễn tập | Đạt (§6) |

**Readiness trước Outbound:** kỹ thuật **sẵn sàng**. Điều kiện còn lại: (1) BA UAT §8 PASS; (2) CI của PR INV4 PASS; (3) BA duyệt riêng việc đưa Dev lên 60/60 (không bắt buộc cho Outbound trên Test). M2d và PROD không thuộc điều kiện này.

## 10. Kiểm chứng

| Kiểm tra | Kết quả (local, PostgreSQL Compose 5442) |
|---|---|
| API Jest full `--runInBand` | **38/38 suite, 500/500 PASS** |
| Targeted mới | `public-demo-flow` 4/4; `inbound` 76/76 (thứ tự cả suite); `catalogs.test` 24/24 |
| Web Vitest full | 298/300 khi chạy song song toàn bộ; ca fail **đổi giữa các lần** (I-IVF-03, AO3.1 F04, list-actions), đều ở file không sửa, và **PASS khi chạy riêng** (24/24). Đây là flaky do tải, không phải regression. CI là nguồn kết luận |
| Typecheck API, Web | Đạt |
| Build `pnpm -r build` | Đạt (cảnh báo chunk > 500 kB có sẵn, B12) |
| `git diff --check` | Đạt |
| Trình duyệt (UI-EVIDENCE-001) | Chromium 1366×768: màn Đăng nhập Public Demo (§8.1). Không đổi màn nghiệp vụ nên không chạy lại Quality Gate |
| Dev | Chỉ đọc bảng `migrations` và `pg_dump`; Dev giữ 58/58 |
| Graphify | `graphify update .` PASS |

## 11. Backlog sau INV4

| Nhóm | Mục |
|---|---|
| Đã xử lý | B03, B04, B06, B07, B10, B11, B14–B18, B20, B23, B24, B27, B28; G1–G6 |
| Deferred Outbound (INV5+) | ĐNXK/PXK theo Common (scope, assignment, hồ sơ, giá trị xuất INV-FIN-04), truy vết outbound, SG-05. Lập kế hoạch tại [INV5.1](inv5.1-outbound-specification.md) |
| Không blocking | B02, B05, B08, B09, B12, B13, B19, B21, B22 (BA decision riêng); test tự động I-TR-01/03/04 dạng API khi chạm truy vết lần sau |

## 12. BA UAT trên Dev và đối ứng UAT-01…09

BA chạy trọn HĐ → PR → PO → ĐNNK → PNK → Inventory → Tra cứu SN → Cập nhật thông tin hàng hóa trên Dev bằng tài khoản Public Demo: **luồng chính đạt**. Dữ liệu BA trên Dev giữ nguyên (không reset/reseed/xóa); kiểm chứng ghi dữ liệu chỉ trên Test. Ảnh ở `docs/screenshots/inv4/uat*`.

| # | Finding | Root cause | Xử lý | Bằng chứng |
|---|---|---|---|---|
| UAT-01 | Đăng nhập xong URL vẫn `/login`, trang 404 | Login hiển thị theo state, không phải route; sau đăng nhập AppShell khớp `/login` vào `/:page` | AppShell: `/login` khi đã đăng nhập → `/` → trang mặc định (giữ deep link khi phiên hết hạn) | `App.test` UAT-01 (Public Demo, tài khoản, đăng xuất, vào lại `/login`); Dev: vào `/sales-contracts`, không 404 |
| UAT-02 | Hai dòng PR khác mã/NCC cùng một dòng HĐ | — | **Không lỗi:** N:1 hợp lệ theo DEC-19-02 (03 §, 02 bước 2: "Một dòng HĐ có thể phục vụ nhiều dòng PR"), A33; dòng HĐ = nhu cầu theo hợp đồng, dòng PR = mã nội bộ cần mua; schema không có ràng buộc duy nhất; không thêm 1:1 | `procurement.int.spec` "PO5 serializes mapping…" (2 dòng PR khác mã cùng dòng HĐ, duyệt được) |
| UAT-03 | Card Người phê duyệt khó đọc | `WorkflowCardField` xếp mọi trường label-trên-value, trạng thái ở chân card | Common `DocumentWorkflow`: trường người thực hiện 2 dòng, tên 15px semibold; trường khác "nhãn: giá trị" cùng dòng, cột nhãn ≥84px; trạng thái cạnh tiêu đề bước. Consumer: PR, PO, ĐNNK (`DocDetailView`), PNK (`GrPages`) | uat03-pr/po/gr 1366, gr 1920 |
| UAT-04 | Icon truy vết PR ở Tên hàng, PO ở Mã hàng | Mỗi bảng tự đặt | PR (`PrLineTable`) và bảng hàng ĐNNK/PNK (`GrrLineGrid`) chuyển sang cột Mã hàng như PO; tooltip/hành vi giữ | uat04-pr-trace-pn, uat03-gr |
| UAT-05 | Ô ghi chú một dòng | PR/PO/ĐNNK/PNK không đặt `minRows`; HĐ 2 dòng | `PrNotes`, `ScRecords`: `minRows=3`, `maxRows=6` | Dev: 79px → 139px khi 8 dòng (cuộn trong ô); padding root 9.5/12, textarea 0 |
| UAT-06 | Tab Chi tiết hàng nhập kho đứng | Mount mọi dòng × 4 input (2 DatePicker); mỗi phím render lại toàn bộ dòng; `indexOf` O(n²) | Virtualized (`@tanstack/react-virtual`, overscan 10, đo chiều cao), `DetailRow` memo, STT từ map; lỗi API cuộn tới dòng rồi focus | Bảng dưới; `gr.test` UAT-06/07 (3.000 dòng) |
| UAT-07 | Cột STT cắt số 2 chữ số | Cột 40px − padding 2×16px | 64px, căn phải, tabular | uat06-3000-bottom (2994–2999 đủ) |
| UAT-08 | Cập nhật thông tin ở Tra cứu SN dùng toast, bị sidebar che | `Snackbar` riêng trong `InventoryInformationDialog` | Common `ActionResultDialog` (UI-15) cho thành công (nêu SN/lô, tự đóng ~3 s) và thất bại (Đã hiểu); áp dụng cả Tra cứu SN và Tồn theo lô | uat08-result-popup; `information.test` |
| UAT-09 | Có quyền nhưng tưởng không vì nút disabled | Không có nhóm/chú thích khi chưa thay đổi | Nhóm "Thông tin có thể cập nhật", chú thích "Chưa có thay đổi"; không quyền → read-only, ẩn nút (giữ). Backend authorization giữ | uat09-no-change, uat09-changed; Dev: đổi → bật, hoàn nguyên → tắt; `information.test` |

**UAT-06 hiệu năng** (Test, fixture cô lập qua service thật: 1 hàng SN, ĐNNK 20 và 3.000 → PNK nháp; production build, Chromium 1366×768, cùng máy; mở tab = click đến khi ô SN đầu tiên thao tác được và frame kế tiếp vẽ xong; phím = 1 ký tự ô SN #1 đến frame vẽ xong):

| PNK | Trước: mở tab | Trước: dòng/input mount | Trước: 1 phím | Sau: mở tab | Sau: dòng/input mount | Sau: 1 phím |
|---|---|---|---|---|---|---|
| 20 dòng | 197 ms (lần đầu), 26–28 ms | 20 / 81 | 69–95 ms | 231 ms (lần đầu), 29–31 ms | ~20 / 73 | 41–49 ms |
| 3.000 dòng | **37.804 ms** | 3.000 / **12.001** | **6.111 ms** | **185 ms** (lần đầu), 32–33 ms | **~20 / 73** | **37–69 ms** |

Toàn vẹn dữ liệu 3.000 dòng (trình duyệt, API thật): nhập SN dòng 1, cuộn cuối nhập dòng 3.000 (dòng 1 đã unmount), giữa nhập dòng 1.500, quay về đầu → dòng 1 còn giá trị; bộ lọc thiếu SN đếm 2.997; Lưu 144 ms; DB: 3.000 dòng, đúng 3 SN ở dòng 1/1.500/3.000. Ghi chú: BA dùng web dev server (React development, chậm hơn bản build nhiều lần) nên cảm nhận đứng ở 20 dòng; bản build đo 26–231 ms.

**Common bị ảnh hưởng:** `DocumentWorkflow` (`WorkflowCardField person`, vị trí trạng thái) → PR, PO, ĐNNK, PNK; `ScrollTable` (`containerRef` tùy chọn, không đổi hành vi khi không truyền); `GrrLineGrid` (vị trí `lineAction`) → bảng hàng PNK. Dependency mới: `@tanstack/react-virtual` (web).

**BA kiểm tra lại (không cần chạy lại E2E):** đăng nhập Public Demo từ `/login` (UAT-01); tab Người phê duyệt PR/PO/ĐNNK/PNK (UAT-03); icon truy vết ở Mã hàng PR (UAT-04); ô ghi chú (UAT-05); tab Chi tiết hàng nhập kho PNK (UAT-06/07); cập nhật thông tin ở Tra cứu SN: chú thích và popup (UAT-08/09).

### 12.1 Follow-up sau BA kiểm tra lại

BA xác nhận UAT-01…09 hoạt động đúng; hoàn thiện thêm:

| Mục | Nguyên nhân / xử lý | Bằng chứng |
|---|---|---|
| Divider card phê duyệt | Common `DocumentWorkflow`: hairline `divider` dưới hàng tiêu đề/trạng thái; PR, PO, ĐNNK, PNK | final-pr/po/gr 1366 |
| Chuyển tab Chi tiết hàng nhập kho còn đứng | Profile: tab chỉ mount khi mở và mỗi lần mở dựng lại toàn bộ trong **một task** — trình duyệt không vẽ được frame nào cho đến khi xong (dev: `insertBefore` style của Emotion ở chế độ development chiếm ~700 ms; build: ~60–125 ms). Xử lý: `DetailTabs keepMounted` (Common, tùy chọn từng tab), loading cục bộ vẽ trước rồi dựng bảng ở task sau frame; virtualizer bỏ qua kích thước 0 khi tab ẩn (nếu không sẽ dựng cả 3.000 dòng — phát hiện và sửa trong lúc đo) | Bảng dưới; `gr.test` "INV4 follow-up" |
| Validation dòng ngoài viewport | Kiểm trên trình duyệt PNK 3.000 dòng: SN trùng dòng 1 và 2.999, cuộn về đầu (dòng 2.999 không mount), Lưu → 422, bảng cuộn tới dòng 2.999, ô đỏ, thông báo dưới ô, focus "SN #2999"; sửa đổi giữ qua chuyển tab | uat06-error-offscreen-1366 |
| Cột Mã hàng có nút truy vết | 184px trên PR, PO, ĐNNK/PNK (trước 154/137/136); `BX8071514600K`, `27GS75Q-B` không còn bị cắt | final-pr-card-pn, final-gr-card-pn |
| "Chưa có thay đổi" ở dialog Tồn theo lô | `FormDialog footerAside` có sẵn, không sửa Common | `information.test` (lot dialog) |

**Chuyển tab — trước/sau** (Test, PNK nháp 20 và 3.000 dòng; Chromium 1366×768; *khung đầu* = từ click đến frame đầu tiên được vẽ; *sẵn sàng* = ô SN #1 thao tác được và đã vẽ):

| Môi trường | PNK | Trước: khung đầu | Trước: sẵn sàng | Sau: khung đầu (loading) | Sau: sẵn sàng | Sau: quay lại tab (khung đầu / sẵn sàng) |
|---|---|---|---|---|---|---|
| Dev server | 20 | 816–850 ms | 829–864 ms | 22–32 ms | 591–601 ms | 41 ms / 57 ms |
| Dev server | 3.000 | 1.111–1.181 ms | 1.122–1.194 ms | 22–28 ms | 729–755 ms | 47 ms / 63 ms |
| Production build | 20 | 60–79 ms | 65–84 ms | 8–23 ms | 67–129 ms | 16 ms / 22 ms |
| Production build | 3.000 | 85–114 ms | 90–125 ms | 7–14 ms | 79–106 ms | 29 ms / 40 ms |

Còn lại: thời gian dựng bảng lần đầu trên dev server (~0,6–0,75 s) chủ yếu là chi phí chèn style của Emotion ở chế độ development; người dùng thấy loading ngay, bản build không có chi phí này.

### 12.2 Refinement cuối và BA Acceptance

- Tab Chi tiết hàng nhập kho bỏ tiêu đề lặp tên tab và banner cảnh báo/thành công; thay bằng toolbar gọn (icon + "Còn N dòng thiếu SN" / "Đã khai báo đủ SN", tooltip quy tắc Xem xét, checkbox "Chỉ hiện dòng còn thiếu"); ẩn khi không có dòng quản lý SN. Nguyên tắc chung ghi ở FRONTEND.md COMMON-DOC-TABS-001.
- Không đổi quy tắc nghiệp vụ, validation, virtualization, loading, keep tab.
- Self-review trình duyệt 1366×768: vị trí bảng không đổi giữa trạng thái thiếu, lọc, đủ SN (top 348px); tooltip hiển thị đúng. Ảnh: `docs/screenshots/inv4/final-toolbar-*.png`.
- Kiểm chứng: web targeted 159/159 pass; typecheck, build đạt. Không chạy lại E2E/ca BA đã PASS. Dữ liệu Dev giữ nguyên.
- **BA Acceptance: PASS.**
