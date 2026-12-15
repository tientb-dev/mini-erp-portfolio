# INV0 — Inventory Discovery & Backlog Reconciliation

**Trạng thái:** Chờ BA review. Discovery/audit, không thay đổi application behavior.
**Ngày:** 08/12/2026 · **Baseline:** `main` = `origin/main` = `8df89e35099d7c0c507c659d3743e122e595dc81` (Production release).
**Thuật ngữ:** ĐNNK = GRR (`goods_receipt_requests`), PNK = GR (`goods_receipts`), ĐNXK = GIR, PXK = GI. Tài liệu 01–05 dùng mã tiếng Anh; UI dùng tiếng Việt.

Báo cáo đủ để agent khác tiếp tục mà không cần lịch sử hội thoại. Đường dẫn tương đối từ repo root.

---

## 1. Executive summary

- **Inbound đã có implementation đầy đủ ở mức nghiệp vụ lõi**, khớp tài liệu đã chốt (03 §1, §2, §2.1, §2.2; ADR-0003/0004/0013): PO `DONE` → ĐNNK (một PO, một kho, hạn mức Σ ĐNNK ≤ PO dưới khóa dòng PO) → PNK kế thừa nguyên ĐNNK → khai báo SN → Duyệt PNK ghi tồn, lô có nguồn gốc (dòng PR, HĐ nguồn, Sales phụ trách), SN, tiến độ nhập PO trong **một transaction**; Thu hồi PNK hoàn tác có điều kiện. Test integration `inbound.int.spec.ts` (23 ca) và `outbound.int.spec.ts` (39 ca) PASS trên PostgreSQL Test.
- **Khoảng cách lớn nằm ở “thế hệ” của module**, không ở công thức tồn kho. ĐNNK/PNK còn dùng engine workflow cũ (`wf.*`: permission + `user_warehouses`, người duyệt = bất kỳ ai có quyền duyệt trong kho), trong khi HĐ/PR/PO đã chuyển sang Common Authorization (Data Scope, nhóm ứng viên workflow, assignment, notes, dossier, history, Common Document Page). ĐNNK/PNK **chưa có** hồ sơ đính kèm, ghi chú, thông báo, phân công (B01), Data Scope và giao diện chuẩn Common.
- **Tài liệu inbound đủ để tái dựng công thức số lượng/tồn kho/SN/thu hồi**, nhưng **chưa đủ để tái dựng** phần authorization, assignment, UI/UX, hồ sơ và trạng thái ngoại lệ (nhận thiếu/thừa, hủy ĐNNK đã duyệt còn treo hạn mức). Một số tài liệu kiến trúc mô tả cơ chế khác implementation (bộ đếm tổng hợp trên dòng PO; ADR-0013 ghi “chưa có migration”).
- **Không phát hiện lỗi toàn vẹn tồn kho nghiêm trọng** trong luồng nhập: duyệt trùng bị chặn bằng `UPDATE … WHERE status`, unique `(product, normalized SN)`, unique lô theo dòng PNK, partial unique “một PNK chưa hủy/ĐNNK”, khóa có thứ tự. Rủi ro còn lại là authorization (đọc dòng PO không kiểm quyền PO) và vận hành (ĐNNK Đã duyệt không có PNK giữ hạn mức vô thời hạn).
- **Đề xuất:** gộp INV1 (đặc tả) với các quyết định BA ở §10, sau đó **một phase “INV2 — Nâng ĐNNK/PNK lên chuẩn Common”** (authorization + assignment + Common Document Page + dossier/notes/history) thay vì tách ĐNNK/PNK, vì hai chứng từ dùng chung engine, quyền kho và màn hình. Ghi nhận tồn kho (INV3 gốc) đã có và chỉ cần bổ sung lịch sử biến động/SN.

## 2. Repository baseline

| Mục | Kết quả |
|---|---|
| Branch | `main`, đồng bộ `origin/main` (sau `git fetch`) |
| HEAD | `8df89e3 feat(identity): demo account provisioning script (PROD4.1) (#36)` = Production release |
| Working tree | Một file untracked có sẵn một runbook vận hành riêng tư — **giữ nguyên**, không thuộc INV0 |
| Graphify | `graphify-out/` có, build từ `2811a30` (cũ hơn HEAD hai commit identity/demo, không chạm kho). Dùng làm điều hướng; nguồn xác nhận là source đọc trực tiếp. Không chạy `graphify update` vì INV0 không đổi code |
| Production | Không truy cập |
| DB | Chỉ dùng `mini_erp_test` (guard theo tên trong `apps/api/src/test-db.ts`), không chạm Dev |

## 3. Documentation inventory

| Nghiệp vụ | Canonical | Trạng thái | Ghi chú |
|---|---|---|---|
| Phạm vi, thuật ngữ | [01-MVP-SCOPE](../01-MVP-SCOPE.md) | MVP baseline 13/11/2026 | Định nghĩa tồn thực tế/khả dụng |
| Luồng PO → GRR → GR | [02 §A.5–A.9](../02-BUSINESS-FLOWS.md) | Baseline + cập nhật PO | Ngắn, đủ khung |
| Quy tắc ĐNNK | [03 §1](../03-BUSINESS-RULES.md) (dòng “Một GRR…”, “Tổng số lượng GRR…”), §1a (mã chính/UoM) | Đã chốt | Không có mục riêng cho GRR; nằm trong §1 mua hàng |
| Quy tắc PNK | [03 §2, §2.1, §2.2](../03-BUSINESS-RULES.md) | Đã chốt | Chi tiết nhất của inbound |
| Vòng đời | [03 §6](../03-BUSINESS-RULES.md) | Đã chốt | GRR/GR theo vòng đời một cấp chung |
| Tồn kho, lô, nguồn gốc | [03 §5](../03-BUSINESS-RULES.md), [ADR-0004](../architecture/decisions/ADR-0004-inventory-model.md), [ADR-0013](../architecture/decisions/ADR-0013-inventory-provenance.md) | Nghiệp vụ đã chốt; ADR-0013 §3–6 còn ghi “chờ review” | Xem mâu thuẫn D-03 |
| Tiến độ nhập PO | [ADR-0003](../architecture/decisions/ADR-0003-procurement-inbound-progress.md), [ARCHITECTURE §2.1](../architecture/ARCHITECTURE.md) | Accepted | Cơ chế khác code (D-01) |
| Quyền | [04 §1, §3, §5, §6](../04-PERMISSIONS.md), [04 §Quyền PO](../04-PERMISSIONS.md#quyền-po) | Đã chốt cho legacy kho; PO/PR theo OA3 | “Phân công lập ĐNNK thuộc giai đoạn nhập kho” — chưa định nghĩa |
| Authorization chung | [ORGANIZATION-AUTHORIZATION](../architecture/ORGANIZATION-AUTHORIZATION.md), [ADR-0018](../architecture/decisions/ADR-0018-organization-authorization.md) | Accepted | Chưa áp cho GRR/GR/GIR/GI |
| Nghiệm thu | [05 §B](../05-ACCEPTANCE-TESTS.md) (B01–B26), §E | Baseline | Map vào test `inbound.int.spec.ts` |
| Hồ sơ chứng từ | [03 DOSSIER-001…009](../03-BUSINESS-RULES.md#hồ-sơ-chứng-từ) | Đã chốt cho PR/PO | Không có quy tắc cho GRR/GR |
| UI | [03 §12](../03-BUSINESS-RULES.md), [02 §F](../02-BUSINESS-FLOWS.md), [FRONTEND](../architecture/FRONTEND.md), skill `mini-erp-ui-ux` | Common Document Page đã chuẩn cho SC/PR/PO | GRR dùng `DocListPage` cũ, GR trang riêng |
| Xuất kho | 02 §B, 03 §3, §3a, §4, §10, ADR-0010/0012 | Đã chốt, kèm OA6.3a/b/c gỡ B/D | Nhiều đoạn lịch sử B/D còn trong văn bản |
| Câu hỏi mở | [OPEN-QUESTIONS](../architecture/OPEN-QUESTIONS.md) | Sống | CT4 stale (D-03); mục “Nội dung chuyển tiếp sau PO” |
| Backlog | [post-po-ui-ux-ba-review](post-po-ui-ux-ba-review.md) Phase C.3, [po0-gap-analysis](po0-gap-analysis.md) “Nội dung chuyển tiếp”, [oa7.3 §6](oa7.3-security-review-closure.md#6-backlog) | Đã nghiệm thu, deferred | Nguồn đối chiếu §9 |

## 4. Documentation completeness assessment

Thang: **Đủ** (tái dựng được hành vi) · **Một phần** · **Thiếu**.

| Khía cạnh | ĐNNK | PNK | Tồn kho | ĐNXK/PXK |
|---|---|---|---|---|
| Business rules số lượng/hạn mức | Đủ | Đủ | Đủ | Đủ |
| Workflow/trạng thái | Đủ (chung 03 §6) | Đủ | — | Đủ |
| Permission | Một phần (mã quyền chỉ có trong OPEN-QUESTIONS IM16/IM20, không có bảng quyền canonical như PO) | Một phần | Một phần | Một phần |
| Data scope | Thiếu (chỉ “theo kho”) | Thiếu | Một phần | Thiếu |
| Assignment / người lập | **Thiếu** (B01) | Thiếu | — | Một phần (PM lập ĐNXK, QLK lập PXK) |
| Người duyệt mặc định | Một phần (04 §3 chung; IM12 là assumption) | Một phần | — | Một phần |
| Data model | Một phần (ADR-0004 + ARCHITECTURE; cột cụ thể chỉ trong migration) | Một phần | Một phần (ADR-0013 stale) | Một phần |
| API contract | Thiếu (chỉ có Swagger từ code) | Thiếu | Thiếu | Thiếu |
| UI/UX | Thiếu (03 §12 chỉ liệt tab) | Một phần (tab chi tiết) | Thiếu | Thiếu |
| Hồ sơ/ghi chú/lịch sử | Một phần (03 §12 yêu cầu tab, không có quy tắc) | Một phần | — | Một phần |
| Thông báo | Đủ (04 §6 chung) | Đủ | — | Đủ |
| Ngoại lệ (nhận thiếu/thừa, ĐNNK treo) | **Thiếu** | **Thiếu** | — | — |
| Acceptance | Đủ cho rules (05 §B) | Đủ | Một phần (§E) | Đủ |

**Kết luận:** nếu mất source, agent có thể tái dựng **lõi số lượng, tồn kho, SN, lô, thu hồi**; không thể tái dựng tương đương **quyền/scope, phân công, màn hình, API, hồ sơ** của inbound. INV1 cần bổ sung đúng các ô “Thiếu”/“Một phần” này, không viết lại phần đã đủ.

### Mâu thuẫn/stale trong tài liệu (không tự sửa — chờ BA)

| ID | Tài liệu | Nội dung | Thực tế |
|---|---|---|---|
| D-01 | ADR-0003, ARCHITECTURE §2.1 bảng “Gửi duyệt GRR… cộng lượng cam kết”, “Tạo/Hủy GRR cập nhật số GRR chưa Hủy” | Bộ đếm tổng hợp trên dòng PO | Code tính `SUM` GRR `WAITING/APPROVED` dưới khóa `FOR UPDATE` dòng PO (`inbound.service.ts:136-152`); chỉ `received_quantity` là tổng hợp. OPEN-QUESTIONS IM11/IM22 đã ghi nhận. Hành vi tương đương, tài liệu kiến trúc lệch |
| D-02 | 03 §2 / 03 §12 / 02 §F | Tab Hồ sơ đính kèm, Ghi chú cho mọi chứng từ | GRR/GR không có (xem §5) |
| D-03 | ADR-0013 “Thiết kế kỹ thuật §3–§6 đề xuất, chờ review — chưa có migration”; OPEN-QUESTIONS CT4 “Không có chiều nguồn” | | Đã có `1731974400000-InventoryLots`, `1732060800000-LotAllocations`, `1734566400000-LotPurchaseRequisitionLine` |
| D-04 | 03 §5 (FIFO), 03 §3 và 02 §B.2 (B/D) | Văn bản lịch sử vẫn ở thể khẳng định, chỉ có ghi chú OA6.3b/c đầu mục | Code: chọn lô theo dòng PR, không FIFO, không B/D. Dễ gây hiểu nhầm cho agent mới |
| D-05 | 04 §1 “Người tạo quản lý chứng từ của mình”; 04 §5 | | Code cho người tạo đọc PNK/ĐNNK cả khi ngoài kho (`getGr`, `getGrr`, `listGrs`) — chưa ghi trong tài liệu |
| D-06 | 01 §2 “Tồn khả dụng = tồn thực tế − GI Chờ duyệt” | Định nghĩa theo Kho+PN | Đúng ở `inventories`; ở cấp lô giữ chỗ theo allocation (OA6.3c). Không mâu thuẫn, nên ghi rõ hai cấp |

## 5. Implementation alignment matrix

Ký hiệu: **A** = IMPLEMENTED & ALIGNED · **P** = PARTIALLY · **M** = IMPLEMENTED BUT MISALIGNED · **D** = DOCUMENTED BUT NOT IMPLEMENTED · **U** = IMPLEMENTED BUT NOT DOCUMENTED · **BA** = UNDEFINED / BA DECISION.

### 5.1 ĐNNK (GRR)

| Chức năng | Loại | Bằng chứng |
|---|---|---|
| Nguồn PO `DONE`, một kho, kiểm lại PO `DONE` khi sửa/gửi/duyệt | A | `inbound.service.ts:54-72, 489-497`; 03 §1 |
| Mỗi dòng PO tối đa một lần/ĐNNK | A | `wf.assertUniqueSourceLines`; test “GRR rejects duplicate PO sources…” |
| Σ ĐNNK `WAITING+APPROVED` ≤ dòng PO, khóa dòng PO | A (cơ chế lệch tài liệu D-01) | `inbound.service.ts:136-152`; test B02 |
| Nhiều ĐNNK/PO (nhập từng phần) | A | 05 B01; `poLinesAvailableForGrr` |
| Kế thừa UoM/mã thực tế; xác định mã chính; chặn gửi khi mã tạm/UoM lệch | A | `writeGrrLine`, `checkGrrProducts`; 03 §1a |
| Workflow Nháp → Chờ duyệt → Đã duyệt/Bị từ chối; Thu hồi/Hủy Đã duyệt khi không có PNK chưa hủy | A | `workflow.ts:182-191`, `decideGrr`; 03 §6 |
| Lưu Nháp **không** chiếm hạn mức nhưng lúc lưu vẫn kiểm cả chính nó | U | `checkGrrLimits(…, true)` ở create/update; tài liệu không nói lưu Nháp có bị chặn khi vượt |
| Người duyệt: mọi user có `GRR.APPROVE` + kho, khác người tạo | P/M | `wf.eligibleApprovers`; IM12 là assumption; khác mô hình nhóm ứng viên OA4.5 |
| Phân công người lập ĐNNK (B01) | BA | 04 §2 “thuộc giai đoạn nhập kho”; không có code |
| Quyền đọc PO nguồn | M | UI lấy PO qua `GET /purchase-orders` (PO.VIEW + scope), lọc `DONE` phía client (`CreateGrrDialog.tsx:22,35`); API `GET /purchase-orders/:id/lines-available-for-grr` và `POST /goods-receipt-requests` chỉ cần `GRR.CREATE`, không kiểm PO.VIEW (`inbound.controller.ts:61-65`). 04 §Quyền PO yêu cầu “lấy nguồn PO DONE theo quyền hiện hành” |
| Data Scope (ALL/CREATOR/ASSIGNED/ORG_UNIT…) | D/BA | Chỉ `user_warehouses`; người tạo thấy cả ngoài kho (D-05) |
| Hồ sơ đính kèm | D | Không có endpoint dossier GRR (chỉ PR/PO trong `procurement.controller.ts`) |
| Ghi chú | D | Không có endpoint notes GRR; `DocDetailView.tsx:94,254` chỉ bật cho PR/PO |
| Lịch sử | P | `wf.history` → legacy activity (SUBMIT/APPROVE/…); không có before/after dòng như PR/PO |
| Thông báo (04 §6) | D | Chỉ `procurement.service.ts` dùng notifications |
| UI Common Document Page | M | GRR dùng `DocListPage` + `CreateGrrDialog` (select thuần, không tìm/lọc); list không phân trang server |
| Hint “PO đã duyệt” (chuyển tiếp PO) | A (đã xử lý) | `i18n.ts:820-821` ghi “PO đã hoàn tất” |

### 5.2 PNK (GR)

| Chức năng | Loại | Bằng chứng |
|---|---|---|
| Từ ĐNNK Đã duyệt, tối đa một PNK chưa hủy | A | `createGr`; partial unique `uq_goods_receipts_active_grr` (migration `1731542400000`) |
| Kế thừa nguyên dòng/số lượng/kho; rã chi tiết SN/không SN | A | `inbound.service.ts:206-246`; 05 B04/B05 |
| Khai báo chi tiết: người tạo hoặc `GR.DECLARE_DETAILS` trong kho, Nháp/Bị từ chối, kiểm version | A | `updateGrDetails`; 05 B08 |
| SN: đủ, không trùng trong PNK, chưa từng nhập; kiểm lại khi duyệt; đồng thời | A | `checkGrSerials`, unique `uq_inventory_serials_product_sn`; 05 B10/B11 |
| Duyệt PNK: tồn + biến động + lô nguồn gốc + SN + tiến độ PO trong một transaction | A | `approveGr` → `ProcurementFacade.applyReceipt`, `InventoryFacade.receive` |
| Chặn duyệt khi HĐ nguồn thiếu Sales phụ trách | A | IM26 `SOURCE_RESPONSIBLE_SALES_MISSING` |
| Hủy Nháp/Bị từ chối; Thu hồi Chờ duyệt | A | 05 B12–B15 |
| Thu hồi Đã duyệt có điều kiện (SN/lô dùng bởi PXK, GR tham chiếu ĐNXK, CT11/CT14) | A | `recallApprovedGr`, `InventoryFacade.reverseReceipt` |
| Nhận khác số lượng ĐNNK (thiếu/thừa/hỏng) | BA | 03 §2 “không tự chỉnh số lượng”; không có quy tắc ngoại lệ |
| Người tạo đọc PNK ngoài kho | U | `getGr:470`, `listGrs:447` |
| Hồ sơ, ghi chú, thông báo | D | Như ĐNNK |
| Chỉ người tạo xem/sửa vị trí/bảo hành, “người sửa cuối” | A | `updated_by/updated_at` trên detail (04 §5) |
| UI | M | `GoodsReceiptsPage.tsx` (256 dòng) riêng, ba tab, không Common Document Page |

### 5.3 Tồn kho

| Chức năng | Loại | Bằng chứng |
|---|---|---|
| Số dư Kho+Mã (thực tế, giữ chỗ, khả dụng) theo kho được phép | A | `GET /inventories`, `InventoryPage.tsx` |
| Truy vết lô (HĐ nguồn, Sales, PNK, SN trong kho/giữ/xuất) | A | `GET /inventories/lots`, `InventoryLotsPage.tsx` (IM32) |
| Lịch sử biến động tồn kho (`inventory_transactions`) | D | Bảng có, không API/UI. 01 §1 “tồn kho và lịch sử serial” |
| Lịch sử SN (02 §E) — tìm SN, nguồn nhập/xuất | D | Không có endpoint/màn hình |
| Đối soát tồn (`RECONCILE_SQL`, 6 kiểm tra) | U | Migration `1731974400000-InventoryLots`; chỉ dùng trong migration/test, không có quy trình vận hành |

### 5.4 ĐNXK/PXK (tổng quan dependency)

| Điểm | Loại | Ghi chú cho thiết kế nhập |
|---|---|---|
| Chỉ luồng A/C theo dòng PR; B/D đã gỡ | A | Lô **phải** mang `purchase_requisition_line_id` — mọi thay đổi PNK phải giữ |
| PXK chọn lô/SN theo dòng PR, cùng kho, cùng mã | A | Nhập sai kho → không xuất được cho ĐNXK kho khác (GIR một kho). Ảnh hưởng quyết định chọn kho ĐNNK |
| Số lượng PXK nguyên (`CHECK quantity = trunc`) trong khi nhập cho phép 3 chữ số thập phân | BA | Hàng không SN nhập lẻ (vd. 10,5 m cáp) không xuất được phần lẻ. 03 §4 “nguyên dương” |
| ĐNXK/PXK cùng engine `wf` cũ, không dossier/notes/notifications/scope | P | Nên nâng chuẩn cùng cách với inbound để không duy trì hai mô hình |

## 6. Current business flow (as-is)

```
PR DONE → PO (Nháp → Chờ duyệt → Chờ xác nhận → DONE)
  └─ ĐNNK: user có GRR.CREATE + kho; chọn PO DONE (đọc được theo PO.VIEW) + kho của mình
        Lưu Nháp (kiểm Σ ≤ PO cho chính nó) → Gửi duyệt (chọn người có GRR.APPROVE trong kho)
        → Đã duyệt (kiểm lại PO DONE, Σ, mã chính/UoM)
        Thu hồi/Hủy Đã duyệt chỉ khi không có PNK chưa hủy
     └─ PNK: user có GR.CREATE + kho; chọn ĐNNK Đã duyệt chưa có PNK
           Kế thừa toàn bộ → khai báo SN/vị trí/bảo hành → Gửi duyệt (kiểm SN) → Duyệt
           Duyệt = trong 1 transaction: status + approved_at, PO received_quantity,
                   inventories (+), inventory_transactions IN, inventory_lots (dòng PR, HĐ, Sales),
                   inventory_serials + serial_transactions
           Thu hồi Đã duyệt: hoàn tác toàn bộ nếu lô/SN chưa dùng bởi PXK, không là GR tham chiếu ĐNXK
  └─ PO receipt status: suy ra từ received_quantity (Chưa/Một phần/Đã nhập kho)
```

**Thời điểm ghi nhận tồn:** duy nhất khi Duyệt PNK. **Giữ chỗ:** ĐNNK giữ hạn mức PO (không phải tồn); PNK không giữ SN; tồn chỉ bị giữ bởi PXK Chờ duyệt.

## 7. Permission, scope và assignment assessment

| Quyền | Seed role | Kiểm tra trong code |
|---|---|---|
| `GRR.VIEW/CREATE/APPROVE`, `GR.VIEW/CREATE/DECLARE_DETAILS/APPROVE`, `INVENTORY.VIEW` | Chỉ `WAREHOUSE_MANAGER` (+ ADMIN) — `database/seed.ts:38-40` | `@RequirePermissions` + `wf.assertWarehouse` |
| `PO.VIEW` | `WAREHOUSE_MANAGER`: ALL (`oa3-default-scopes.ts`) | Chỉ qua UI picker |

Nhận định:
1. **Một vai trò làm cả lập và duyệt** trong seed (QLK): hợp lệ nhờ “người tạo không tự duyệt”, nhưng cần ít nhất hai QLK cùng kho để vận hành. Chưa có quy định ai lập ĐNNK (Mua hàng? Kho? người đặt PO?) — **B01**.
2. **Kho là scope duy nhất.** Không có CREATOR/ASSIGNED/ORG_UNIT; không “Chờ tôi xử lý” theo assignment ngoài “Chờ tôi duyệt”.
3. **Lỗ hổng nhỏ:** `GRR.CREATE` đọc được dòng PO bất kỳ theo ID (`lines-available-for-grr`) và tạo ĐNNK từ PO không đọc được — trái 04 §Quyền PO (“không tự cấp VIEW từ GRR.CREATE”). Dữ liệu lộ: mã/tên hàng, SL, số PR (số PR đã được che nếu không đọc được PR).
4. **Người tạo ngoài kho** vẫn đọc ĐNNK/PNK của mình (D-05) nhưng mọi thao tác ghi đều chặn bởi `assertWarehouse`.
5. **Public Demo:** `isDemoDeniedPermission` chặn `USER/ROLE/ORGANIZATION.*` và `*.MANAGE`/`*.CONFIGURE`, nhưng **giữ** `*_DOSSIER_MANAGE` của chứng từ (`modules/identity/public-demo.ts:11-16`). Quyền mới `GRR.*`/`GR.*` sẽ theo role trong demo; cần kiểm danh sách demo khi đổi seed.

## 8. Inventory integrity risks

| # | Rủi ro | Mức | Hiện trạng / bằng chứng | Đề xuất |
|---|---|---|---|---|
| R1 | Duyệt PNK trùng / retry ghi tồn hai lần | Thấp | `UPDATE … WHERE approval_status` + unique lô theo dòng PNK + unique `inventory_transactions`; test “a repeated approve…” | Giữ |
| R2 | Hai PNK cùng SN duyệt đồng thời | Thấp | Unique `(product, normalized SN)`; test B11 | Giữ |
| R3 | Hai PNK cho một ĐNNK đồng thời | Thấp | Partial unique index | Giữ |
| R4 | Σ ĐNNK vượt PO khi gửi đồng thời | Thấp | Khóa `FOR UPDATE` dòng PO theo id; chưa có test đồng thời riêng cho ĐNNK | Thêm test ở INV2 |
| R5 | ĐNNK Đã duyệt không bao giờ có PNK giữ hạn mức PO vô thời hạn | Trung bình (vận hành) | Hợp lệ theo 03 §1; chỉ giải phóng bằng Thu hồi/Hủy thủ công | BA-04 |
| R6 | Hàng thực nhận khác ĐNNK | Trung bình (nghiệp vụ) | PNK không cho sửa SL; cách duy nhất: hủy PNK + thu hồi/sửa ĐNNK | BA-03 |
| R7 | Thu hồi PNK xóa dòng `inventory_transactions` (không ledger đảo) | Chấp nhận | 03 §2.2 “không có reversal ledger trong MVP”; lịch sử ở cấp chứng từ | Ghi rõ trong đặc tả lịch sử biến động (BA-06) |
| R8 | Đọc dòng PO không kiểm quyền PO | Trung bình (bảo mật) | §7.3 | Sửa cùng INV2 |
| R9 | Nhập số lẻ, xuất số nguyên | Trung bình (phụ thuộc xuất) | §5.4 | BA-07 |
| R10 | Tài liệu kiến trúc lệch (D-01, D-03, D-04) làm agent mới thiết kế sai | Trung bình (Docs First) | §4 | INV1 |
| R11 | Kho ngừng sử dụng khi còn chứng từ mở | Thấp | Đã chặn (03 §1d; test “protects a warehouse…”) | Giữ |

## 9. Backlog reconciliation

| ID | Backlog | Hiện trạng đã xác minh | Phân loại | Ưu tiên | Bằng chứng |
|---|---|---|---|---|---|
| B01 | Assignment nghiệp vụ nhập kho | Chưa có tài liệu lẫn code | **INVENTORY BLOCKER** (cho INV2) | P1 | 04 §2; po0-gap-analysis “Nội dung chuyển tiếp” |
| B02 | Sao chép chứng từ PR | Không có chức năng copy PR (`features/procurement` không có copy); chưa có tài liệu | **SEPARATE BACKLOG** + BA DECISION (rules chi tiết). Chỉ PR. Khác kế thừa nguồn (ĐNNK kế thừa PO là nghiệp vụ, không phải copy) | P3 | Grep `copy/duplicate` chỉ thấy cảnh báo trùng mã |
| B03 | PO thiếu breadcrumb | Đã sửa INV2.6c cho PO và ĐNNK (Mua hàng / Đơn đặt hàng (PO) / số; Kho vận / Đề nghị nhập kho / số); PNK làm ở INV2.7 | **FIX WITH INVENTORY** — làm khi đưa ĐNNK/PNK lên Common Document Page (cùng component) | P2 | |
| B04 | Quyền mặc định PR/PO.DOSSIER_MANAGE | Còn: chỉ ADMIN có (migration `1733184000000`, `1734825600000`); không role nghiệp vụ nào trong `oa3-default-scopes.ts` | **BA DECISION REQUIRED** (BA-08), áp chung cho GRR/GR.DOSSIER_MANAGE | P2 | |
| B05 | Lưu và tạo tiếp nhân viên | Chưa có (`administration/` không có save-and-new) | **SEPARATE BACKLOG** | P3 | |
| B06 | Nhận biết permission/scope khi cấu hình workflow candidates | Một phần: `WorkflowConfigurationPage.tsx:220` hiển thị quyền bắt buộc, không cảnh báo ứng viên thiếu quyền/scope | **FIX WITH INVENTORY** nếu ĐNNK/PNK dùng nhóm ứng viên (BA-02); ngược lại SEPARATE | P2 | |
| B07 | Tooltip cản nhập số lượng | Còn, deferred tại Post-PO C.3 (`ValidationTooltip`) | **FIX WITH INVENTORY** — grid số lượng ĐNNK/PNK sẽ dùng cùng Common | P2 | post-po-ui-ux-ba-review C.3 |
| B08 | DocumentTotals trên mobile | Deferred R-01 | **DEFERRED** (ĐNNK/PNK không có tiền) | P3 | |
| B09 | Helper text và PR toolbar | Deferred R-05 + toolbar Làm mới PR 1366 | **SEPARATE BACKLOG** | P3 | |
| B10 | Giới hạn tìm kiếm/lọc document picker | Còn (PO6.2b chấp nhận). ĐNNK chọn PO bằng `select` không tìm kiếm, tải toàn bộ PO rồi lọc client | **RESOLVED INV2.7** — bỏ picker/trang nguồn: chọn nguồn ngay trên List PO (`eligibleFor=GRR`) và List ĐNNK (`eligibleFor=GR`), tìm kiếm + lọc + phân trang server (COMMON-LIST-SOURCE-001, GRR-SRC-01) | — | inv2.7 runbook §9, §10 (UI01–UI03: scrollbar Common DataTable, độ rộng cột, toolbar), §11 (BD01 thứ tự cột, empty state lọc) |
| B11 | Fixture tiếng Việt có dấu | Fixture GRR `seed-grr-uat.ts` (INV2.6c); fixture kho theo từng checkpoint INV3. INV4: kịch bản E2E tạo dữ liệu tiếng Việt qua Public Demo, không thêm seed | **CLOSED với INV4** (BA PASS) | P2 | [INV4](inv4-integration-readiness.md) |
| B12 | Vite bundle warning | Còn; không có `manualChunks`/`chunkSizeWarningLimit` | **SEPARATE BACKLOG** | P3 | oa7.3 §6 |
| B13 | Kiến trúc picker và MUI overlay | Deferred (BA-05 CSS variable khi nâng MUI) | **DEFERRED** | P3 | |
| B14 | Hint ĐNNK “PO đã duyệt” | Đã sửa “PO đã hoàn tất” | **ALREADY RESOLVED** | — | `i18n.ts:820-821` |
| B15 | Hồ sơ/ghi chú/thông báo cho ĐNNK/PNK | Thiếu (D-02) | **INVENTORY BLOCKER** cho “chuẩn Common” | P1 | §5 |
| B16 | Lịch sử SN, lịch sử biến động tồn | INV3.2 bổ sung tra giao dịch theo PN/lô. INV3.3 bổ sung Tồn hiện tại Theo SN và lịch sử theo SN, gồm SN đã xuất và link PNK/PXK. | INV3.2 và INV3.3 **CLOSED · BA PASS**, gồm đối ứng UI/UX. INV3.4 **CLOSED · BA PASS**, gồm 5/5 UAT nghiệp vụ, bằng chứng kỹ thuật và phân quyền, cùng toàn bộ UI-01–06. Đóng E03b và E03 tổng thể. | P2 | [INV3.2](inv3.2-inventory-transactions.md) · [INV3.3](inv3.3-serial-history.md) · [INV3.4](inv3.4-serial-lookup-trace.md) |
| B17 | Đồng bộ tài liệu stale D-01/D-03/D-04 | Thiếu | **FIX WITH INVENTORY** (INV1) | P1 | §4 |
| B21 | Menu dòng List HĐ (Xem chi tiết, Chốt HĐ, Hủy HĐ; bỏ sticky cột Trạng thái), List PR | Chưa có; List PO/ĐNNK đã có (INV2.7); List PNK có menu Xem chi tiết (INV2.7 GR02) | **SEPARATE BACKLOG** (BA Decision INV2.7) | P2 | list-action-menu-discovery; audit [COM3.1](com3-1-common-action-availability-audit.md) C3-09 |
| B22 | Điều kiện Hủy PR (lý do chỉ khi DONE, lệch Common) | Lệch có từ trước | **BA DECIDED (BA-C3-07: luôn bắt buộc lý do), triển khai COM3.3** | P2 | inv2.7 runbook §8; audit [COM3.1](com3-1-common-action-availability-audit.md) C3-10, BA-C3-07 |
| B20 | Thu hồi PNK đã duyệt: ảnh hưởng tồn kho | PRE-INV3 xác nhận luồng thu hồi theo 03 §2.2. INV3.1 bổ sung kiểm chứng I-IVF-05 trên API tồn/lô, giao dịch còn hiệu lực và Lịch sử PNK | **CLOSED · BA PASS** trong phạm vi INV3.1 | P2 | [PRE-INV3 §3](pre-inv3-readiness.md#3-đánh-giá-b20), [INV3.1](inv3.1-stock-and-lots.md) |
| B23 | Common Document Save: PO, ĐNNK chưa lưu người duyệt dự kiến khi Lưu Nháp (chỉ gửi kèm Gửi duyệt); mở lại Nháp mất lựa chọn | PR, HĐ, PNK đã đúng (INV2.7 GR14) | **CLOSED** — [checkpoint B23](b23-common-document-save.md) | P2 | FRONTEND COMMON-DOC-SAVE-001 |
| B24 | Quản lý thông tin hiện tại của hàng trong kho (đổi vị trí trong kho, bảo hành, có lịch sử) | BA chấp nhận UAT01–04, UI03–05, bằng chứng kỹ thuật và giới hạn migration. | **INV3.5 · CLOSED · BA PASS** | P2 | INV-CUR-01…03 · I-CUR-01…03 · [Runbook INV3.5](inv3.5-current-inventory-information.md) |
| B27 | Common Input Double Padding | Đã sửa tại MUI Theme cho textarea, input có adornment và Autocomplete outlined | **CLOSED · BA PASS** sau hai lượt đối ứng. BA chấp nhận kết quả kiểm chứng các biến thể Common còn lại của agent. | P3 | Phản hồi BA INV3.2 · [Runbook B27](b27-common-input-padding.md) |
| B28 | Common DateTime Display Format | Chuẩn hóa toàn hệ thống theo thứ tự ngày trước, giờ sau. Date dùng `dd/MM/yyyy`, DateTime dùng `dd/MM/yyyy HH:mm`. | **CLOSED · BA PASS** 13/12/2026 — chuẩn hóa tại Common formatter (COMMON-DATETIME-001). Ngoại lệ được duyệt: ô nhập DatePicker theo locale, lịch sử bảo mật giữ giây. | P3 | Yêu cầu INV3.5, 13/12/2026 · [Runbook B28](b28-common-datetime-format.md) |
| B18 | Scope/Reassign cho PO/kho (oa7.3 §6 “Tính năng”) | Chưa | Gộp vào BA-01/BA-02 | P1 | oa7.3 §6 |
| B19 | Bảo mật/vận hành (Swagger, headers, rate-limit store, argon2), Orval | Chưa | **SEPARATE BACKLOG** | — | oa7.3 §6 |

Backup định kỳ, offsite, restore rehearsal: theo dõi riêng, ngoài báo cáo này.

## 10. BA Decision Required

Chỉ các điểm chưa được tài liệu phê duyệt xác định. Thứ tự = mức chặn INV2.

### BA-01 — Mô hình quyền/scope của ĐNNK, PNK (và về sau ĐNXK, PXK)
- **Tài liệu:** 04 §1 “chứng từ kho giới hạn theo `user_warehouses`”; Common Authorization chỉ áp HĐ/PR/PO.
- **Code:** permission + kho; người tạo đọc ngoài kho.
- **Gap:** CLAUDE.md/AGENTS.md yêu cầu kiến trúc đích thống nhất; hiện có hai mô hình.
- **Phương án:** (a) giữ kho làm scope duy nhất; (b) **Data Scope chuẩn (CREATOR/ASSIGNED/ALL) kết hợp kho làm điều kiện bắt buộc**; (c) thay kho bằng ORG_UNIT.
- **Khuyến nghị:** (b). Kho là ràng buộc vật lý (ai được đụng hàng), scope là ràng buộc chứng từ. Trade-off: thêm migration quyền, Clean Reset Test; phải áp lại cho xuất kho sau.
- **Ảnh hưởng:** seed role, Public Demo, ĐNXK/PXK.

### BA-02 — Phân công lập ĐNNK và người duyệt (B01)
- **Tài liệu:** “Phân công lập ĐNNK thuộc giai đoạn nhập kho” (04 §2, §Quyền PO). Người duyệt mặc định 04 §3 chung.
- **Code:** ai có `GRR.CREATE` + kho đều lập được; người duyệt chọn từ mọi người có quyền duyệt trong kho (IM12).
- **Phương án:** (a) tự do theo quyền + kho (hiện trạng); (b) **người tạo PO (Mua hàng) lập ĐNNK, QLK duyệt** qua nhóm ứng viên `GRR_APPROVE`; (c) giao task “cần lập ĐNNK” khi PO `DONE` cho nhóm kho nhận.
- **Khuyến nghị:** (b) nếu Mua hàng nắm lịch giao hàng; (c) chỉ khi cần SLA/nhắc việc. (b) dùng lại Common Workflow Configuration (OA4.5), ít code nhất.
- **Ảnh hưởng:** quyền Mua hàng cần `GRR.CREATE` + kho nhận; B06.

### BA-03 — Hàng thực nhận khác ĐNNK (thiếu, thừa, hỏng)
- **Tài liệu:** 03 §2 “GR kế thừa, không tự chỉnh số lượng”. Không có quy tắc ngoại lệ.
- **Code:** PNK không sửa số lượng.
- **Phương án:** (a) giữ: nhận thiếu → hủy PNK, thu hồi/sửa ĐNNK, lập lại; (b) **PNK cho giảm số lượng (≤ ĐNNK), phần còn lại tự giải phóng về hạn mức PO**; (c) (b) + ghi nhận hàng lỗi/không đạt.
- **Khuyến nghị:** (a) cho MVP nếu tần suất thấp (không đổi code, chỉ ghi rõ quy trình); (b) nếu nhận thiếu là thường xuyên. Không đề xuất (c) ở MVP.
- **Ảnh hưởng:** tiến độ PO, hạn mức ĐNNK, SN.

### BA-04 — ĐNNK Đã duyệt không có PNK (treo hạn mức)
- **Tài liệu:** Σ `WAITING+APPROVED` ≤ PO; GRR Đã duyệt Thu hồi/Hủy khi không có PNK.
- **Code:** đúng như tài liệu; không có “đóng”/hết hạn.
- **Phương án:** (a) giữ thủ công; (b) hiển thị “ĐNNK chờ nhập” trên PO + danh sách lọc; (c) tự hết hạn.
- **Khuyến nghị:** (b) — chỉ là đọc/UX, không đổi quy tắc.

### BA-05 — Hồ sơ, ghi chú, lịch sử ĐNNK/PNK
- **Tài liệu:** 03 §12 yêu cầu tab; DOSSIER-001…009 chỉ định nghĩa PR/PO.
- **Code:** không có.
- **Phương án:** (a) áp nguyên mẫu PO (DOSSIER-007: hồ sơ theo cấu hình + bổ sung, lưu cùng chứng từ, `*.DOSSIER_MANAGE` riêng, sửa được sau Đã duyệt); (b) chỉ ghi chú + lịch sử, chưa hồ sơ.
- **Khuyến nghị:** (a) cho PNK (biên bản giao nhận, phiếu giao hàng NCC là chứng từ thật); ĐNNK có thể chỉ ghi chú + lịch sử. BA xác nhận loại hồ sơ mặc định.

### BA-06 — Lịch sử biến động tồn và lịch sử SN
- **Tài liệu:** 02 §E đã định nghĩa lịch sử SN; lịch sử biến động chưa định nghĩa; 03 §2.2 không có reversal ledger.
- **Code:** không có màn hình/API.
- **Khuyến nghị:** làm Lịch sử SN theo 02 §E; lịch sử biến động chỉ hiển thị biến động **hiện hành** (đúng ADR-0004), lần nhập đã thu hồi xem ở lịch sử PNK. BA xác nhận có cần ledger đảo (ngoài MVP) hay không.

### BA-07 — Số lượng lẻ: nhập thập phân, xuất nguyên
- **Tài liệu:** 1d DEC-19-07 (3 chữ số thập phân); 03 §4 “số lượng xuất nguyên dương”.
- **Code:** nhập `numeric(18,3)`; PXK `CHECK quantity = trunc(quantity)`.
- **Phương án:** (a) chặn nhập lẻ ở ĐNNK cho hàng không SN; (b) cho xuất lẻ; (c) giữ và chấp nhận phần lẻ kẹt.
- **Khuyến nghị:** BA chọn theo danh mục hàng thực tế. Nếu có hàng đo lường (m, kg) → (b), làm ở phase xuất kho; nhập không cần đổi.

### BA-08 — Quyền mặc định `*.DOSSIER_MANAGE` (B04)
- Hiện chỉ ADMIN có `PR.DOSSIER_MANAGE`, `PO.DOSSIER_MANAGE`. Đề xuất cấp cho role lập chứng từ với scope CREATOR (PR: Sales/PM; PO: Mua hàng; GRR/GR: theo BA-02). Public Demo sẽ tự có quyền này theo role (`*_DOSSIER_MANAGE` không bị chặn), nên BA cần xác nhận khách demo được tải hồ sơ lên hay không.

### BA-09 — Phạm vi sửa tài liệu lịch sử (D-03, D-04)
- Khuyến nghị: ADR-0013 đổi trạng thái thành “Đã triển khai” kèm migration; 03 §3/§5 và 02 §B.2 chuyển đoạn B/D và FIFO vào khối “Lịch sử, đã thay thế” giống 03 §9.2. Cần BA cho phép sửa tài liệu canonical.

## 11. Proposed roadmap

Nguyên tắc: không tách ĐNNK/PNK thành hai phase vì cùng engine, quyền, màn hình; không mở lại PR/PO.

### INV1 — Đặc tả nhập kho (docs only)
- **Objective:** tài liệu đủ để tái dựng inbound theo kiến trúc đích.
- **Scope:** chốt BA-01…BA-09; viết mục quyền GRR/GR theo mẫu “Quyền PO” (04); bổ sung 03 mục ĐNNK riêng (nguồn, hạn mức, ngoại lệ BA-03/04), DOSSIER cho GRR/GR, UI theo Common Document Page (FRONTEND), API contract tóm tắt; sửa stale D-01/D-03/D-04; cập nhật 05 §B cho phần mới.
- **Out of scope:** code, ĐNXK/PXK chi tiết.
- **Dependencies:** BA quyết định §10.
- **Backlog:** B17, B01 (đặc tả).
- **Acceptance:** BA duyệt; checklist §4 không còn ô “Thiếu” cho ĐNNK/PNK.

### INV2 — ĐNNK + PNK theo chuẩn Common
- **Objective:** đưa GRR/GR lên cùng mô hình với PR/PO mà giữ nguyên lõi tồn kho đã nghiệm thu.
- **Scope:** authorization/scope + kho (BA-01), assignment/nhóm ứng viên (BA-02), sửa R8; Common Document Page List/Create/Edit/View, picker PO `DONE` có tìm/lọc (B10), breadcrumb chung (B03), grid số lượng (B07); dossier/notes/history/notifications (BA-05, B15); ngoại lệ nhận hàng theo BA-03/04; fixture tiếng Việt (B11); Clean Reset Test nếu đổi quyền.
- **Out of scope:** đổi công thức tồn/lô/SN, xuất kho.
- **Dependencies:** INV1.
- **Acceptance:** 05 §B giữ PASS; test mới cho quyền/scope, assignment, đồng thời Σ ĐNNK (R4); Quality Gate UI skill `mini-erp-ui-ux`; Chromium 1366×768.

### INV3 — Tồn kho: lịch sử biến động và SN · CLOSED · BA PASS

Toàn bộ checkpoint INV3.1–INV3.5 đã được BA nghiệm thu. [Closure INV3.5](inv3.5-current-inventory-information.md#ba-acceptance-và-closure)
- **INV3.1 · CLOSED · BA PASS:** đã xử lý gap định giá tham khảo, bảo vệ giá và Common List. Fixture Test có hai lô nhập khẩu cùng PN để kiểm B11 trong phạm vi INV3.1. BA nghiệm thu cả 8/8 ca bổ sung sau lượt chỉnh Tồn hiện tại. Xem [runbook INV3.1](inv3.1-stock-and-lots.md).
- **INV3.2 · CLOSED · BA PASS:** BA trực tiếp kiểm UAT-01–06 và chấp nhận UAT-07–10 do agent kiểm trên ứng dụng/Test DB. BA nghiệm thu Common Error Handling, hyperlink chứng từ và dấu +/−. Xem [runbook INV3.2](inv3.2-inventory-transactions.md).
- **INV3.3 · CLOSED · BA PASS:** BA nghiệm thu 6/6 ca UAT, đối ứng UI/UX và chấp nhận bằng chứng kỹ thuật. E03a đạt. BA chốt menu Tra cứu SN, workflow hai cấp và truy vết đầy đủ cho INV3.4, giữ phạm vi truy vết dòng PR. Cập nhật thông tin hiện tại trong Inventory thuộc INV3.5. Xem [runbook INV3.3](inv3.3-serial-history.md) và [INV-UI-001](../architecture/FRONTEND.md#inv-ui-001).
- **Window focus refetch (discovery INV3.4):** mặc định TanStack Query áp dụng cho các truy vấn stale toàn hệ thống, gồm phiên/quyền và thông báo. Đã sửa dịch chuyển bố cục cục bộ ở Tra cứu SN và dialog dòng PR. **CLOSED theo BA.** Giữ chính sách refetch TanStack Query và bản sửa dịch chuyển bố cục. Chỉ xem lại khi có bằng chứng hiệu năng thực tế. [Bằng chứng trước/sau](inv3.4-serial-lookup-trace.md#window-focus-refetch)
- **Objective:** hoàn thiện phần đọc của Inventory (B16, BA-06).
- **Scope:** Tồn hiện tại theo Kho + PN, lô và SN. Lịch sử giao dịch dùng chung cho biến động tồn và SN, lọc theo kho/mã/thời gian và liên kết chứng từ theo quyền. Đối soát qua `RECONCILE_SQL`.
- **Acceptance:** nghiệm thu theo từng checkpoint của [roadmap](inv1-inventory-specification.md#10-roadmap). E03a thuộc INV3.3, E03b thuộc INV3.4. SN ngoài kho được phép luôn được che theo E04.

### INV4 — Nghiệm thu nhập kho end-to-end
- PR → PO → ĐNNK → PNK → Tồn/Lô/SN → (PXK hiện có) trên Test; regression API/Web; UAT theo vai trò Public Demo (cập nhật danh sách quyền demo).
- **Trạng thái (13/12/2026): CLOSED · BA PASS.** Triển khai xong G1–G6; BA UAT trên Dev đạt luồng chính, 9 finding UAT-01…09 đã đối ứng ([§12](inv4-integration-readiness.md#12-ba-uat-trên-dev-và-đối-ứng-uat-01-09)), refinement cuối toolbar SN ([§12.2](inv4-integration-readiness.md#122-refinement-cuối-và-ba-acceptance)). UAT-02 không phải gap (DEC-19-02, A33). Hiệu năng grid chi tiết PNK (3.000 dòng) đóng bằng virtualization; follow-up: chuyển tab phản hồi ngay (loading cục bộ, giữ tab đã mở), validation dòng ngoài viewport kiểm trên trình duyệt ([§12.1](inv4-integration-readiness.md#121-follow-up-sau-ba-kiểm-tra-lại)). Kết quả, acceptance mapping và readiness trước Outbound ở [runbook INV4](inv4-integration-readiness.md).

### Tiếp theo — ĐNXK, PXK, nghiệm thu tổng thể
- Áp cùng mẫu INV2 cho GIR/GI (scope, assignment, Common UI, dossier/notes), quyết định BA-07; nghiệm thu tổng thể tồn kho.
- **Cập nhật 14/12/2026:** discovery [INV5.0](inv5.0-outbound-discovery.md), [INV5.0b](inv5.0b-warehouse-group-discovery.md); đặc tả và roadmap ở [INV5.1](inv5.1-outbound-specification.md).
- **INV5.1a (14/12/2026) · CLOSED · BA PASS:** danh mục Nhóm kho (khóa mã khi đã có chứng từ), Nhóm kho dự án (System Seeder `PROJECT`), GRR-01 theo Nhóm kho dự án, migration W2a (nullable, đã áp Dev); deferred đến INV5.3: "kho đã dùng" còn xét ĐNXK theo kho, concurrency đổi mã Nhóm kho với chứng từ đầu tiên. [Runbook INV5.1a](inv5.1a-warehouse-group-inbound.md).
- **INV5.2 (14/12/2026) · CLOSED · BA PASS.** BA chấp nhận 7/7 ca UAT cho catalog và grant mặc định ĐNXK/PXK, W4, cấu hình ứng viên theo Nhóm kho/Chi nhánh và quyền, eligibility trên PXK. Scope và eligibility trên ĐNXK đi cùng W3 ở INV5.3. Tích hợp chuyển giao và hồ sơ theo INV5.3/INV5.4, quyền giá và giá trị xuất theo INV5.5. [Runbook INV5.2 và evidence](inv5.2-outbound-permissions.md).

- **INV5.3 (14/12/2026) · CLOSED · BA PASS.** Common ĐNXK, W3, nhóm duyệt ĐNXK và tiến độ theo kho. [Runbook INV5.3](inv5.3-gir-common-document.md) · [PR #66](https://github.com/tientb-dev/mini-erp-portfolio/pull/66).
- **INV5.4 (15/12/2026) · CLOSED · BA PASS.** Common PXK, chọn nguồn từ ĐNXK, phân bổ lô/SN và workflow tồn kho. [Runbook INV5.4](inv5.4-gi-common-document.md#kết-quả-nghiệm-thu-và-backlog).
- **INV5.5 (15/12/2026) · CLOSED · BA PASS (F01–F05).** Giá trị xuất dự kiến/thực tế trên PXK theo `GI.VIEW_PRICE`, giá trị giao dịch trong Lịch sử giao dịch theo `INVENTORY.VIEW_PRICE`. [Runbook INV5.5](inv5.5-outbound-valuation.md). Chuyển INV5.6: (1) đồng nhất bộ đếm SN hợp lệ trên giao diện; (2) phân bổ lô không còn khả dụng xử lý tương đương SN (validation feedback, tiến độ phân bổ, giá trị dự kiến).

## 12. Verification evidence

| Kiểm tra | Kết quả |
|---|---|
| `git status -sb`, `git rev-parse HEAD`, `git fetch` + `origin/main` | `main` = `origin/main` = `8df89e3`; chỉ một runbook vận hành riêng tư untracked có sẵn |
| `npx jest src/inbound.int.spec.ts src/outbound.int.spec.ts` (apps/api, PostgreSQL Compose `127.0.0.1:5442`, DB `mini_erp_test` clone theo template) | **2 suites, 62/62 PASS**, 34 s |
| Đọc source | `inbound.service.ts`, `inbound.controller.ts`, `inventory.service.ts`, `inventory.controller.ts`, `workflow.ts`, `seed.ts`, `oa3-default-scopes.ts`, migrations inbound/lô, `CreateGrrDialog.tsx`, `PurchaseDocPages.tsx`, `DocDetailView.tsx`, `i18n.ts` |
| Grep xác minh backlog | breadcrumb, save-and-new, copy PR, `DOSSIER_MANAGE` grants, Vite chunk config, notes/dossier endpoints, notifications |
| Không chạy | Full regression, Web test, build — INV0 không đổi code; Dev/Production không chạm |

## 13. Known limitations và unresolved findings

- Chưa chạy UI trên trình duyệt: đánh giá UI ĐNNK/PNK dựa trên source và chuẩn FRONTEND, không có ảnh chụp.
- Chưa kiểm Swagger thực tế; “API contract thiếu” nghĩa là thiếu trong tài liệu, không phải thiếu Swagger.
- Chưa test đồng thời riêng cho Σ ĐNNK (R4); đánh giá dựa trên khóa trong SQL.
- Phân loại ĐNXK/PXK chỉ ở mức dependency, chưa audit sâu.
- Graphify chưa cập nhật tới HEAD (khác biệt không chạm kho).
- Mã quyền inbound (`GRR.*`, `GR.*`) chỉ được liệt kê trong OPEN-QUESTIONS IM16/IM20 và seed; cần đưa vào 04 ở INV1.
