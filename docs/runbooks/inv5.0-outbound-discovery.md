# INV5.0 — Outbound Discovery & BA Alignment

**Trạng thái:** BA chấp thuận kết quả discovery (14/12/2026); quyết định ghi tại [INV5.1](inv5.1-outbound-specification.md). Chỉ tài liệu: không đổi code, schema, migration, test hay dữ liệu Dev/Test/PROD. Không thực hiện M2d.
**Ngày:** 13/12/2026 · **Tiếp nối:** [INV1 §10](inv1-inventory-specification.md#10-roadmap) (INV5+), [INV0 §5.4](inv0-inventory-discovery.md#54-đnxkpxk-tổng-quan-dependency), [INV4 §11](inv4-integration-readiness.md#11-backlog-sau-inv4)
**Thuật ngữ:** ĐNXK = GIR, PXK = GI. Nhãn: **[Chốt]** nghiệp vụ đã có trong tài liệu canonical · **[Code]** hiện trạng implementation · **[Gap]** khoảng cách · **[BA]** cần BA quyết định.

## 1. Tóm tắt

- Nghiệp vụ xuất kho cốt lõi **đã chốt** và đã chạy: GIR chỉ lập từ dòng PR `PO done` (A hàng bán, C vật tư); hạn mức dòng PR và dòng HĐ; GI chọn lô/SN của đúng dòng PR, giữ chỗ khi Gửi, trừ tồn khi Duyệt; Hoàn thành xuất; Thu hồi GIR có điều kiện.
- **B/D (`AVAILABLE_STOCK`) đã gỡ ở OA6.3b** — không còn là loại ĐNXK cần thiết kế. Không hỏi lại.
- Khoảng cách chính nằm ở **nền tảng Common**: GIR/GI vẫn dùng engine `wf` cũ, quyền đọc/duyệt theo `user_warehouses`, không ứng viên theo Chi nhánh, không hồ sơ/ghi chú/thông báo/chuyển giao, UI dạng dialog cũ. Đây chính là phần "ĐNXK/PXK giữ giới hạn kho đến milestone xuất kho" mà 04 §1 đã treo lại.
- Giá trị xuất kho (INV-FIN-04) đã chốt nguyên tắc nhưng chưa triển khai.
- Cần BA quyết định 9 điểm (§7), chủ yếu về mô hình quyền, ứng viên, role mặc định và phạm vi UI — không đổi quy tắc tồn kho.

## 2. Baseline

| Mục | Giá trị |
|---|---|
| Branch | `main` = `origin/main` = `61077ec` (INV4, PR #62) |
| Working tree | Chỉ `?? docs/runbooks/prod3-execution.md` (runbook riêng, giữ nguyên) + file này |
| CI main | PASS — run `49134210234` của #62 (`61077ec`) |
| Phương pháp | Đọc tài liệu và source (chỉ đọc). Không chạy test, không truy cập DB |

Nguồn đã đọc: 02 §B/§E/§G; 03 §1, §1e, §3, §3a, §4, §5, §5a, §6, §7, §10; 04 §1–§6; 05 §C/§D; ADR-0010, OA6.3b; INV0 §5.4/§8; INV1; INV4 §9/§11; OPEN-QUESTIONS §1/§3. Code: `modules/outbound/*`, `modules/workflow/workflow.ts`, `database/seed.ts`, `document-records.ts`, `apps/web/src/features/outbound/*`, `outbound.int.spec.ts` (45 ca).

## 3. Nghiệp vụ đã chốt (không hỏi lại)

| Chủ đề | Quy tắc | Canonical |
|---|---|---|
| Loại ĐNXK | Chỉ A (hàng bán theo PR) và C (vật tư theo PR). B/D đã gỡ | 03 §3, OA6.3b |
| Điều kiện tạo | HĐ `ACTIVE`, một kho, một phân loại; nguồn là dòng PR thuộc PR `PO done` của chính HĐ; mỗi dòng = (dòng PR, mã thực tế), duy nhất trong GIR | 03 §3, CT1, CT10 |
| `PO done` | Kiểm khi chọn nguồn và mỗi lần Gửi; không hồi tố GIR đã gửi | 03 §3 |
| Hạn mức | Dòng PR (A, C) và dòng HĐ (chỉ A). Chiếm: Chờ duyệt, Bị từ chối, Đã duyệt; Nháp/Hủy không chiếm; `COMPLETED` chỉ chiếm lượng thực xuất. Kiểm khi Gửi và Duyệt, có khóa | 03 §10.1, CT2 |
| Workflow GIR | Một cấp; sửa chỉ ở Nháp/Bị từ chối; Thu hồi về Nháp khi chưa có GI hoặc mọi GI đã Hủy | 03 §6, §10.4 |
| GIR và tồn | GIR **không** giữ chỗ, không kiểm tồn; lập/duyệt được khi chưa nhập | 03 §3, §7 |
| GR tham chiếu | GR `APPROVED` đầu tiên theo (dòng PR, mã); chặn Thu hồi GR đó khi GIR chưa Hủy | 03 §3a, §2.2 |
| GI | Từ một GIR Đã duyệt, cùng kho; tập con dòng; nhiều đợt; Σ GI Chờ duyệt + Đã duyệt ≤ dòng GIR | 03 §4 |
| Lô/SN | Chỉ lô của đúng dòng PR + kho + Product; non-SN chọn lô và số lượng; SN chọn SN thuộc lô đó. **Không FIFO** | 03 §4, §5, OA6.3c |
| Giữ chỗ | Gửi GI giữ chỗ (Kho+PN và theo lô); Duyệt trừ tồn; Từ chối/Thu hồi giải phóng; Nháp/Bị từ chối không giữ | 03 §4, §5 |
| Bất biến | GI Đã duyệt không Thu hồi/Hủy; xử lý nguyên chứng từ | 03 §4, §6 |
| Hoàn thành xuất | Quản lý kho; chặn khi còn GI Nháp/Chờ/Bị từ chối; thiếu thì bắt buộc lý do; giải phóng hạn mức phần chưa xuất | 03 §10.3 |
| Số lượng | QTY-001 cho dòng GIR, GI, phân bổ lô | 03 §1e |
| Truy vết | Gốc dòng PR, kéo tới dòng ĐNXK → PXK; TRACE-04 cho nút thiếu quyền | 03 §5a |
| Giá trị xuất | Tính theo lô thực tế xuất (INV-FIN-04), giá trị tham khảo, không kế toán | 03 §5a |
| Giao diện | ĐNXK/PXK chuyển sang Common Document Page ở milestone xuất kho | 02 §F, 03 §12 |
| Quyền | ĐNXK/PXK giữ giới hạn kho **đến milestone xuất kho** (tức là milestone này phải quyết mô hình mới) | 04 §1 |

## 4. Implementation hiện tại

### 4.1 Backend

| Điểm | Hiện trạng [Code] |
|---|---|
| Engine | `modules/workflow/workflow.ts` (`wf.submit/approve/reject/recallPending/cancel`), lịch sử `approval_histories`. Inbound/PO/PR đã chuyển sang workflow Common riêng (`grr-workflow.ts`, `gr-workflow.ts`, `po-workflow.ts`) |
| Đọc | `canReadIssue(Request)`: người tạo **hoặc** người được giao **hoặc** kho thuộc `user_warehouses` — chính là "đọc ngầm" đã bị bỏ với ĐNNK/PNK (BA-AUTH-03) |
| Tạo/sửa GIR | `GIR.CREATE` + `assertWarehouse` (người lập phải thuộc kho — SG-05) + kiểm đọc dòng PR qua `ProcurementFacade.readableLines` |
| Ứng viên duyệt | `eligibleApprovers` = có `GIR.APPROVE`/`GI.APPROVE` + kho, khác người tạo; không nhóm ứng viên, không Chi nhánh |
| Hạn mức, `PO done` | `checkBeforeApproval`, `checkQuota` dưới khóa dòng HĐ/PR; đúng CT2 |
| GI | `writeLines/writeLots` kiểm lô/SN đúng dòng PR + kho (`STOCK_OUT_OF_SCOPE`); `InventoryFacade.reserve/issue/release`; khóa GIR khi tạo/gửi/duyệt; `checkGirRemaining` |
| Hoàn thành / Thu hồi GIR | Theo §10.3/§10.4, có khóa GIR |
| Quyền catalog | `GIR.VIEW/CREATE/APPROVE/COMPLETE`, `GI.VIEW/CREATE/APPROVE`. Không có scope, `REASSIGN`, `DOSSIER_MANAGE`, `VIEW_PRICE`, `CONFIGURE` cho GIR/GI. Mã `GIR.SALES_CONFIRM` chỉ còn trong migration lịch sử/test |
| Seed | SALES: `GIR.VIEW`; PM: `GIR.VIEW/CREATE`; WAREHOUSE_MANAGER: `GIR.VIEW/APPROVE/COMPLETE`, `GI.VIEW/CREATE/APPROVE`. WAREHOUSE_STAFF, CHIEF_ACCOUNTANT, COO: không có quyền xuất |
| Common Document | `DOCUMENT_TARGETS` đã có `GIR`, `GI` nhưng không có endpoint hồ sơ, ghi chú, Activity History, thông báo cho hai loại này |
| Inventory | Giao dịch OUT, Lịch sử giao dịch, Tra cứu SN, truy vết đã đọc PXK/ĐNXK (INV3.2–3.4) |
| Test | `outbound.int.spec.ts` 45 ca: hạn mức, `PO done`, lô/SN, giữ chỗ, đồng thời (D08), hoàn thành, thu hồi |

### 4.2 Frontend

`features/outbound`: `GoodsIssueRequestsPage`, `GoodsIssuesPage`, `CreateGirDialog`, `CreateGiDialog`, `GirDetailView`, `GiDetailView` (~655 dòng). Dùng `shared/components` cơ bản và `features/workflow`; **không** dùng Common Document Page, Common List/source selection, `DocumentDossierPanel`, notes, virtualized grid, `QuantityInput` chỉ ở dialog.

## 5. Ma trận gap

Ma trận ghi baseline discovery. Theo dõi các gap đã xử lý ở [INV5.2](inv5.2-outbound-permissions.md) và [INV5.3](inv5.3-gir-common-document.md#triển-khai). Luồng Common PXK, chọn nguồn và phân bổ lô/SN, giữ chỗ/giải phóng/thực xuất, và tab Phiếu xuất của ĐNXK đã **BA PASS** tại [INV5.4](inv5.4-gi-common-document.md). Định giá xuất triển khai tại [INV5.5](inv5.5-outbound-valuation.md).

Đợt BA UAT INV5.3 theo dõi đối ứng UI06–UI16 và evidence ở [runbook INV5.3](inv5.3-gir-common-document.md#đối-ứng-ba-uat-ui06ui16). UI07, Source List, workflow và màn hình Common PXK được theo dõi tại [INV5.4](inv5.4-gi-common-document.md).

Vòng refinement INV5.4 theo dõi GI-UI01–GI-UI06 tại [đối ứng BA](inv5.4-gi-common-document.md#đối-ứng-ba-gi-ui01gi-ui06), gồm header theo quyền, trace, master-detail lô/SN, readonly, Approval Card và lọc Kho.

Vòng UAT cuối theo dõi GI-UI07–10 và GI-UAT01–11 tại [runbook INV5.4](inv5.4-gi-common-document.md#đối-ứng-cuối-gi-uat0111). Toolbar danh sách, audit Common Document và đồng bộ action availability liên chứng từ được xem xét sau INV5.4.

Đối ứng UI17–UI20 và điều kiện đóng checkpoint nằm trong [Final BA feedback](inv5.3-gir-common-document.md#final-ba-feedback).

Ba mục Common UI cuối được theo dõi trong [Final Common UI Closure](inv5.3-gir-common-document.md#final-common-ui-closure).

| # | Chủ đề | Chốt | Code | Gap / hướng |
|---|---|---|---|---|
| G1 | Loại A/B/C/D | A/C | A/C | Không gap. Tài liệu còn đoạn B/D chưa đánh dấu (§6) |
| G2 | Quyền đọc/scope | Chờ milestone xuất kho (04 §1) | Đọc ngầm creator/assignee + kho | **[BA] Q1** |
| G3 | Người lập thuộc kho (SG-05) | INV1 R01: "giữ cho outbound" | `assertWarehouse` khi tạo GIR/GI | **[BA] Q2** |
| G4 | Ứng viên duyệt | Common theo Chi nhánh cho ĐNNK/PNK; outbound chưa | `user_warehouses` + permission | **[BA] Q3** |
| G5 | Role mặc định | 04 §2: Thủ kho phụ trách GI và duyệt GIR | Thủ kho có cả `GI.CREATE` và `GI.APPROVE`; người tạo không tự duyệt → cần ≥ 2 Thủ kho mỗi kho | **[BA] Q4** |
| G6 | Workflow Common | 02 §F, 03 §12 | Engine `wf` cũ: không chuyển giao, không vòng/bước, không `ActionContext` | Chuyển sang workflow Common như GRR. **[BA] Q5** (chuyển giao) |
| G7 | Hồ sơ, ghi chú, lịch sử, thông báo | BA-05 cho ĐNNK/PNK; 04 §6 thông báo GIR | Chưa có cho GIR/GI | Áp DOSSIER-PERM-001 + Common. **[BA] Q6** |
| G8 | Màn tạo GIR/GI | B10 mẫu ĐNNK: list nguồn → action dòng → Create page | Dialog cũ | **[BA] Q7** |
| G9 | Chọn lô/SN | OA6.3c | Có, trong dialog | Dời sang grid virtualized của PNK (hiệu năng nhiều SN) — kỹ thuật, không cần BA |
| G10 | Giá trị xuất | INV-FIN-04 | Đã triển khai INV5.5: PXK theo `GI.VIEW_PRICE`, Lịch sử giao dịch theo `INVENTORY.VIEW_PRICE`; Lập/Sửa có giá trị dự kiến trực tiếp, chi tiết lô/SN có đơn giá lô (F01/F02); SN Nháp đã bị phiếu khác xuất được đánh dấu (F03) | Q8 (a), **BA PASS** INV5.5; lô không còn khả dụng và bộ đếm SN đã xử lý ở [INV5.6](inv5.6-outbound-integration-readiness.md) (BA nghiệm thu); lô legacy thiếu tỷ giá hiển thị Chưa đầy đủ (BA D2); lô vượt khả dụng chặn Lưu (BA D1) |
| G11 | Kho khách hàng (kho ảo) | OPEN-QUESTIONS §1: dành cho discovery Outbound | Không có; SN đã xuất giữ kho hiện hành (INV3.5) | **[BA] Q9** |
| G12 | Truy vết/Tra cứu SN/Lịch sử | INV3.2–3.4 | Đã đọc ĐNXK/PXK | Chỉ cần nối link Common Document Reference sang màn mới và kiểm TRACE-04 theo quyền mới |
| G13 | Thông tin hiện tại khi xuất | INV3.5 | SN đã xuất chỉ đọc, giữ bảo hành lúc xuất | Không gap |
| G14 | Concurrency | 03 §7 | Khóa dòng HĐ/PR/GIR, `inventories`, phân bổ lô; test D08 | Giữ; thêm test đồng thời khi đổi engine |
| G15 | Thu hồi GR vs outbound | 03 §2.2, CT11/CT14 | `GR_REFERENCED_BY_GIR`, `GR_LINKED_TO_GOODS_ISSUE`, `GR_STOCK_IN_USE`; Inbound đọc thẳng bảng Outbound (`shortcut`, IM31) | Giữ; xem lại nếu đổi bảng |
| G16 | Price visibility trên GIR | PRICE-AUTH (03 §1g) chỉ định PR/PO/GRR/GR/Inventory | GIR/GI không hiển thị giá | Không gap trừ Q8 |

## 6. Tài liệu lệch/stale (sửa ở INV5.1, không sửa trong discovery)

| Vị trí | Nội dung stale |
|---|---|
| 04 §1 (dòng "Một cấp phê duyệt") | Vẫn ghi GIR `AVAILABLE_STOCK` hai bước là ngoại lệ hiện hành |
| 04 §2 Scope HĐ và PR (D07) | "Sales nguồn đủ eligibility cho bước đầu GIR B/D" |
| 02 §B.1 mục 1a | "Luồng A/C lưu `issue_type = PURCHASE_REQUISITION`" — cột đã bỏ |
| 05 §D | Ca D01, D02, D09, D12–D27 (B/D) còn trong bảng; chỉ có ghi chú đầu mục |
| OPEN-QUESTIONS §3 | IM15, IM27, IM30 mô tả B/D/FIFO chưa đánh dấu Superseded |
| ADR-0010 | Thân ADR còn hạn mức/duyệt hai bước `AVAILABLE_STOCK` (có ghi chú OA6.3b ở đầu) |

Đề xuất: đánh dấu **Superseded** tại chỗ như INV1 §5, không viết lại.

## 7. Câu hỏi BA

Mỗi câu có phương án đề xuất. Không câu nào đổi quy tắc tồn kho, hạn mức hay lô/SN đã chốt.

| # | Câu hỏi | Phương án | Đề xuất | Tác động |
|---|---|---|---|---|
| Q1 | Mô hình đọc ĐNXK/PXK | (a) Common A/C/G/W như ĐNNK/PNK, bỏ đọc ngầm; (b) thêm scope theo HĐ (RESPONSIBLE/PM của HĐ) cho GIR; (c) giữ theo kho | **(a)**, cộng: Sales/PM đọc GIR qua quyền HĐ chỉ ở mức mã + trạng thái (TRACE-04) | (a) đồng nhất inbound, cần migration grant (M4-like) và cấu hình W cho Thủ kho; (b) thêm loại scope mới cho Outbound; (c) không đóng được 04 §1 |
| Q2 | Người lập phải thuộc kho? (SG-05) | (a) GIR: không cần (PM lập theo HĐ), GI: bắt buộc thuộc kho; (b) cả hai không cần, kiểm bằng CREATE + scope + đọc nguồn; (c) giữ hiện trạng | **(a)** | PM không cần `user_warehouses`; GI vẫn do người tại kho thực hiện vì động tới tồn thật |
| Q3 | Ứng viên duyệt | (a) Nhóm `GIR_APPROVE`, `GI_APPROVE` theo Chi nhánh của kho (INV2.2), không fallback; (b) giữ permission + kho | **(a)** | Admin phải cấu hình nhóm trước khi mở; thiếu ứng viên → chặn Gửi (như ĐNNK) |
| Q4 | Role mặc định cho GI | (a) WAREHOUSE_STAFF lập GI (`GI.CREATE` C, `GI.VIEW` W), WAREHOUSE_MANAGER duyệt GIR/GI (G) và Hoàn thành xuất; (b) giữ Thủ kho vừa lập vừa duyệt | **(a)**, khớp mẫu PNK | Hết phụ thuộc "≥ 2 Thủ kho/kho". 04 §2 và 10.2 "Quản lý kho phụ trách GI" cần diễn đạt lại → BA xác nhận |
| Q5 | Chuyển giao bước đang chờ (`GIR.REASSIGN`, `GI.REASSIGN`) | Có / Không | **Có**, mẫu PO/ĐNNK | Dùng lại workflow Common; thêm thông báo chuyển giao |
| Q6 | Hồ sơ, ghi chú, lịch sử, thông báo cho GIR/GI | (a) Đủ bộ Common + `*.DOSSIER_MANAGE` C mặc định cho role có CREATE; (b) chỉ ghi chú + lịch sử | **(a)** | Thêm danh mục loại hồ sơ cho GIR/GI (BA cung cấp danh sách loại, hoặc để trống ban đầu) |
| Q7 | Luồng tạo | (a) GIR: từ HĐ/danh sách dòng PR `PO done` → Create page; GI: từ danh sách GIR Đã duyệt chưa hoàn thành → action dòng → Create page, số lượng mặc định = còn được xuất; (b) giữ dialog | **(a)** | Theo B10 và COMMON-UI; chọn lô/SN dùng grid virtualized |
| Q8 | Giá trị xuất (INV-FIN-04) | (a) Hiển thị trên PXK + Lịch sử giao dịch theo `GI.VIEW_PRICE` mới và `INVENTORY.VIEW_PRICE`; (b) chỉ ở Inventory; (c) hoãn | **(a)**; GIR không hiển thị giá | Thêm permission mới, grant mặc định như `INVENTORY.VIEW_PRICE` |
| Q9 | Kho khách hàng (kho ảo) cho hàng đã xuất | (a) Ngoài MVP: SN đã xuất hiện "Đã xuất" + HĐ/PXK đích; (b) tạo kho ảo theo khách hàng | **(a)** | (b) kéo theo điều chuyển/nhập lại, bảo hành — phạm vi lớn |

## 8. Đề xuất checkpoint

Mỗi checkpoint là một PR theo `feature-pr`; gate: acceptance đạt + BA PASS.

| Checkpoint | Phạm vi | Phụ thuộc | Acceptance |
|---|---|---|---|
| **INV5.1 Đặc tả** (docs) | Đưa Q1–Q9 vào 03/04/05, ADR-0021 Outbound Common; đánh dấu Superseded §6; bộ ca §J mới | BA trả lời §7 | Self-review như INV1 §11 |
| **INV5.2 Authorization & ứng viên** | Scope GIR/GI, bỏ đọc ngầm, SG-05 theo Q2, nhóm `GIR_APPROVE`/`GI_APPROVE` theo Chi nhánh, permission mới (`REASSIGN`, `DOSSIER_MANAGE`, `CONFIGURE`, `VIEW_PRICE` nếu Q8a), grant mặc định, migration chỉ thêm grant | 5.1 | J-AU-*, J-CD-* |
| **INV5.3 ĐNXK Common · CLOSED · BA PASS** | Workflow Common (vòng, chuyển giao, thông báo), Common Document Page, hồ sơ/ghi chú/lịch sử, luồng tạo Q7, breadcrumb/Document Reference; giữ nguyên hạn mức/`PO done` | 5.2 | J-GIR-*, regression 05 §C |
| **INV5.4 PXK Common · CLOSED · BA PASS** | Workflow Common GI, Create page từ GIR, grid lô/SN virtualized, giữ chỗ/giải phóng, Hoàn thành xuất trên ĐNXK theo B4. [Runbook](inv5.4-gi-common-document.md) | 5.3 | J-GI-*, 05 §D (ca GI), D08 |
| **INV5.5 Giá trị xuất** | INV-FIN-04 trên PXK, Lịch sử giao dịch, Tồn. [Runbook](inv5.5-outbound-valuation.md) | 5.4 (+ Q8) | J-FIN-* |
| **INV5.6 Tích hợp & UAT** · BA nghiệm thu 15/12/2026 | Link từ Tồn/Lịch sử/Tra cứu SN/truy vết sang màn mới, TRACE-04 theo quyền mới, Public Demo, migration rehearsal, BA UAT E2E nhập → xuất (PASS 9/9); chọn kho trước khi Lập PXK (OUT-GI-02a) | 5.1–5.5 | 05 §E, I-TR-*, E2E |

INV5.5 có thể chạy song song 5.3 nếu chỉ hiển thị ở Inventory.

## 9. Migration và dữ liệu

- Schema chính (`goods_issue_*`, `goods_issue_line_allocations`, lô có `purchase_requisition_line_id`) **đã đúng** đích; không cần đổi mô hình tồn.
- Đổi engine workflow có thể cần cột vòng/bước/`version` cho GIR/GI theo mẫu GRR. Theo AGENTS: không duy trì hai engine, không adapter; Dev/Test reset khi BA duyệt. PROD: preflight đếm GIR/GI hiện có (như M6) — nếu có chứng từ đang chờ, dừng và báo BA.
- Grant: chỉ thêm, không thu hồi (như M4/M5).
- M2d không thuộc phạm vi.

## 10. Kiểm chứng của discovery

| Kiểm tra | Kết quả |
|---|---|
| `git fetch`, `git status -sb` | `main` = `origin/main`; chỉ `prod3-execution.md` untracked |
| `gh run list --branch main` | #62 `49134210234` success |
| Đọc tài liệu và source | Như §2 |
| Không chạy | Test, build, trình duyệt, DB (discovery chỉ đọc) |

Giới hạn: chưa audit UI outbound trên trình duyệt; số ca 05 §C/§D chưa ánh xạ từng ca sang test tự động.
