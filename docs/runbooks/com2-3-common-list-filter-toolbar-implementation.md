# COM2.3 — Common List Filter Toolbar Implementation & Verification

> Baseline: `main` @ `603125d` (PR #71, CI PASS). Nguồn: [COM2.1 Audit](com2-1-common-list-filter-toolbar-audit.md), BA decisions COM2.2 (audit §10).
> Quy chuẩn: [COMMON-LIST-003](../architecture/FRONTEND.md#common-list-003), Thanh bộ lọc và COMMON-UI-CHECKLIST-001 trong FRONTEND §11.
> Trạng thái: **BA ACCEPTED, pending merge.** Architecture Review PASS, UI/UX Review PASS, BA UAT 5/5 PASS, Final BA UAT 2/2 PASS (UAT-F01 accepted, UAT-F02 → COM3, UAT-F03 không regression).

## 1. Root causes và giải pháp

| Root cause | Giải pháp |
|---|---|
| HĐ/PR ra đời trước `useListParams`, mỗi list tự quản URL và tự đặt tên tham số | HĐ/PR chuyển sang `useListParams`; URL chuẩn `q/page/size/sort/dir`, không alias (BA-Q2) |
| `useListParams` không cấp `sortModel` ổn định, không validate giá trị, không có "đang lọc?"/Làm mới chung → mỗi list tự viết (lặp, sai khác) | Bổ sung 4 helper nhỏ vào hook (§2) |
| API list ĐNXK trả mảng toàn bộ; FE lọc client | API phân trang theo pattern PXK; FE server mode (BA-Q1) |
| `DocumentDatePicker` giữ text nháp; mỗi list tự remount bằng `key` | `FilterToolbar` dựng lại control khi bấm Làm mới (sửa một chỗ Common) |
| Bốn cách giới hạn chiều cao bảng | List chứng từ: `ListPageLayout fill` + `DataTable fill`, bỏ `maxHeight` (BA-Q5) |
| Quy chuẩn label chưa chốt; HĐ dùng select không label | Label phía trên cho mọi control (BA-Q3) |

## 2. Common API thay đổi

`useListParams(options?)` — `shared/utils/list-params.ts`:

| API | Mô tả |
|---|---|
| `options.sorts` | Trường được sort; `sort` ngoài danh sách đọc là không sort |
| `options.defaultSort` | Thứ tự mặc định của server; hiển thị trên grid, không ghi lên URL |
| `options.context` | Khóa ngữ cảnh drill-down, không tính là "đang lọc" |
| `get(key, allowed?)` | `allowed` là danh sách hoặc RegExp; giá trị ngoài tập đọc là rỗng (không gửi API, control hiện "Tất cả") |
| `sort`, `dir`, `sortModel` | `sortModel` ổn định tham chiếu |
| `onSort` | Chọn đúng thứ tự mặc định → xóa `sort/dir` khỏi URL; về trang 1 |
| `onPage` | Không ghi `page=1` và `size=25`; đổi cỡ trang → trang 1 |
| `filtered` | Có điều kiện ngoài `page`, `size`, `context` |
| `refresh(refetch, keep?)` | Làm mới: URL đã mặc định → `refetch`; ngược lại `replace` về mặc định (giữ `size`, `keep`) và query key mới tự tải → **tải đúng một lần** |

Giữ nguyên: `filter` (push, về trang 1), `reset`, search debounce 300 ms + ref `latest` chống ghi đè.

`FilterToolbar`: bấm Làm mới tăng bộ đếm và dựng lại các control (`Fragment key`), xóa text đang gõ dở. Không đổi API.

Không thêm component, engine hay abstraction mới.

## 3. Findings

| ID | Trạng thái | Ghi chú |
|---|---|---|
| F2-01 ĐNXK lọc client | **Đã xử lý** | API + FE server list (§5) |
| F2-02 HĐ/PR URL | **Đã xử lý** | `useListParams`; tham số `direction`, `order`, `pageSize`, `mine` trên URL bỏ, không alias. API của HĐ/PR giữ tên tham số riêng (`order/pageSize`, `direction`); list ánh xạ khi dựng query |
| F2-03 bố cục cuộn | **Xác nhận + đã xử lý** | 1366×768: PO/PR có `maxHeight: clamp(320px, 100dvh − 270px)` = 498px, với toolbar 2 hàng bảng 25 dòng kết thúc ở ~780px > 768 (đo vị trí lưới + tính). ĐNXK/PXK bảng không `fill`. Nay mọi list chứng từ `fill`; đo lại: không cuộn trang ở cả 8 list |
| F2-04 `sortModel` inline | **Không tái hiện trên trình duyệt** (dữ liệu < 25 dòng); **đã xử lý phòng ngừa** | Trái quy tắc §11 đã có (lỗi PR #17); PXK/ĐNXK nay lấy `sortModel` ổn định từ hook; unit test kiểm tham chiếu ổn định |
| F2-05 Làm mới PR riêng | **Đã xử lý** | `FilterToolbar.onRefresh`, ngay sau control cuối, giữ `size` |
| F2-06 checkbox lệch | **Đã xử lý** | PR, ĐNXK, PXK bọc `FilterToolbarItem` |
| F2-07 empty state | **Đã xử lý** | `filtered` → `common.emptyFiltered` ở HĐ, PR, PO, ĐNNK, PNK, ĐNXK, PXK; câu riêng `eligibleFor` giữ |
| F2-08 tham số không hợp lệ | **Đã xử lý** | `get(key, allowed)` ở 7 list chứng từ; kho không còn trong lựa chọn hiển thị "—" (ĐNNK, PNK, PXK, HĐ) |
| F2-09 ngày dở dang sau Làm mới | **Xác nhận + đã xử lý** | Trước: nhập `12/1` + Làm mới, text còn ở Lịch sử giao dịch và HĐ. Sau: rỗng ở Lịch sử giao dịch, HĐ, PO. Bỏ `dateReset` ở PO/PR |
| F2-10 độ rộng | **Đã xử lý** | Search `flex 1 1 240px`, tối đa 360px (PR 320/400 vì placeholder dài); enum 150–170px; kho/đối tác 200–220px; ngày 155–165px |
| F2-11 select HĐ không label | **Đã xử lý** | BA-Q3; bỏ khóa i18n `sc.allStatuses/allSales/allCustomers` |
| F2-12 tài liệu | **Đã xử lý** | FRONTEND §11 (COMMON-LIST-003, Thanh bộ lọc, trạng thái áp dụng), COMMON-UI-CHECKLIST-001 mục 1, skill định tuyến |
| F2-13 Làm mới tải 2 lần | **Đã xử lý** | `refresh()` ở mọi list chứng từ; Inventory giữ logic riêng đã nghiệm thu (đã đúng) |

Khác: xóa `DocListPage.tsx` (nhánh list chết; Detail PR chuyển thẳng `DocDetailView` như PO), bỏ `DocConfig.columns` và `createPath` không còn dùng.

## 4. Audit bổ sung backend list

| List | Endpoint | Server paging/lọc/sort |
|---|---|---|
| HĐ | `GET /sales-contracts` (`ScListQueryDto`) | Có |
| PR | `GET /purchase-requisitions` (`PrRequestListQuery`) | Có |
| PO | `GET /purchase-orders/list` (`PoListQuery`) | Có |
| ĐNNK | `GET /goods-receipt-requests` (`GrrListQuery`) | Có |
| PNK | `GET /goods-receipts` (`GrListQuery`) | Có |
| PXK | `GET /goods-issues` (`GiListQuery`) | Có |
| ĐNXK | `GET /goods-issue-requests` | **Không** (trước COM2.3) — ngoại lệ duy nhất, đã xử lý |

Ghi nhận (không mở rộng phạm vi): tên tham số sort/cỡ trang của API khác nhau (`order`/`pageSize` ở HĐ, `direction` ở PR, `dir`/`size` ở các list khác). FE ánh xạ khi dựng query; thống nhất API là backlog tùy chọn, cần BA nếu muốn.

## 5. ĐNXK server list — API contract

`GET /goods-issue-requests` (quyền `GIR.VIEW`, scope GIR như cũ).

| Tham số | Giá trị |
|---|---|
| `q` | ≤ 200 ký tự; chứa trong mã ĐNXK hoặc mã HĐ **đọc được** (không khớp mã HĐ ngoài scope) |
| `status` | `DRAFT`, `WAITING_FOR_APPROVE`, `APPROVED`, `REJECTED`, `CANCELED` |
| `category` | `SALES_GOODS`, `MATERIAL` |
| `execution` | `NOT_STARTED`, `IN_PROGRESS`, `COMPLETED` |
| `assignedToMe` | `true`/`false` |
| `eligibleFor` | `GI` — chỉ ĐNXK đủ điều kiện lập PXK |
| `sort` | `documentNumber`, `approvalStatus`, `warehouseGroupName`, `category`, `executionStatus`, `createdAt`, `assignedApproverName` |
| `dir` | `asc`, `desc` |
| `page` | 1…1.000.000 |
| `size` | 1…100 (FE: 25/50/100) |

Giá trị khác → 400. Mặc định `g.id DESC`; mọi sort có tiêu chí phụ `g.id DESC` (ổn định giữa các trang).

Response: `{ items, total }`. `items[]` giữ các trường cũ (`salesContractNumber` = `null` khi HĐ không đọc được) và thêm `canCreateGi`.

- Scope GIR và bộ lọc áp **trước** COUNT; `total` cùng điều kiện với `items`.
- Mã HĐ: `CASE WHEN <scope đọc HĐ> THEN s.document_number END` dùng chung cho hiển thị và tìm kiếm (`SalesContractFacade.readFilter`). Cột Mã HĐ không sort (tránh lộ thứ tự của giá trị bị ẩn).
- `eligibleFor=GI` và `canCreateGi` lấy từ **cùng** tập nguồn `GiService.sources(user)` (COMMON-LIST-SOURCE-001, không viết lại điều kiện); chỉ tính khi người dùng có `GI.VIEW` + `GI.CREATE`, ngược lại `eligibleFor=GI` trả rỗng và cờ `false`.
- Consumer: chỉ `GoodsIssueRequestsPage` (đã kiểm grep FE và test API). Query key `['girs', …]` giữ nguyên nên các invalidate hiện có vẫn đúng. Không đổi workflow, hạn mức, phân bổ tồn, permission catalog, schema.

## 6. Consumer migration

| List | Thay đổi |
|---|---|
| HĐ | `useListParams` (`defaultSort createdAt desc`), label phía trên, `refresh`, empty state đã lọc, `get` có tập hợp lệ |
| PR | `useListParams`, toolbar một lớp (bỏ Stack lồng), `fill`, `FilterToolbarItem`, `assignedToMe` thay `mine` |
| PO | `fill`, `refresh`, bỏ `dateReset`, `get` có tập hợp lệ |
| ĐNNK, PNK | `DataTable fill` (bỏ `maxHeight`), `refresh`, "—" cho kho lạ |
| ĐNXK | Server list, `canCreateGi` từ dòng, `fill`, `FilterToolbarItem`, `sortModel` từ hook |
| PXK | `fill`, `FilterToolbarItem`, `sortModel` từ hook, `refresh` |
| Inventory | Không sửa code; hưởng sửa F2-09 qua `FilterToolbar`; regression kiểm trên trình duyệt |
| Danh mục/Admin, Picker | Không sửa code; hưởng remount khi Làm mới của `FilterToolbar`; test PASS (một test PeoplePicker đọc lại ô tìm sau Làm mới) |

## 7. Verification Matrix

| Phạm vi | Kiểm chứng | Kết quả |
|---|---|---|
| API route/controller (ĐNXK list) | `pnpm --filter api test -- outbound.int public-demo role-admin.int` trên PostgreSQL Test cô lập (container `mini-erp-com23-api-test`, cổng 55464) | **4 suites, 90 tests PASS**, gồm test mới COM2.3 (search, filter, sort, phân trang ổn định, total, scope HĐ, 7 tham số không hợp lệ → 400) |
| Typecheck API | `pnpm --filter api exec tsc --noEmit` | PASS |
| Common UI + consumer | `vitest run` procurement, sales-contracts, outbound, inventory, shared, master-data, administration, architecture | **33 files, 291 tests PASS** (lượt cuối, gồm test list ĐNXK) |
| Typecheck web | `pnpm --filter web exec tsc --noEmit` | PASS |
| Architecture | `src/test/architecture.test.ts` | PASS (trong lượt trên) |
| Build web | `pnpm --filter web build` | PASS |
| Docs | `git diff --check` | PASS |

Test cập nhật theo hành vi mới (không nới lỏng): PR dùng `dir`; thứ tự query HĐ; PeoplePicker đọc lại ô tìm sau Làm mới. Test mới: `shared/utils/list-params.test.tsx` (6), outbound "GIR list (COM2.3)".

Full regression để CI.

## 8. Browser self-review (1366×768)

Môi trường: API + web dev trên DB Test cô lập ở trên, dữ liệu `seed:test-fixture` + 4 lần `seed:demo`, tài khoản UAT riêng user UAT (mọi kho) (ADMIN, mọi kho; chỉ trên DB Test).

| Kiểm tra | Kết quả |
|---|---|
| HĐ, PR toolbar BA-Q3 | Label phía trên mọi control; HĐ 2 hàng; PR: control trên 1 hàng, checkbox + Làm mới hàng 2; Search PR 390px không cắt placeholder |
| Fill layout 8 list | Không cuộn trang (`scrollHeight − innerHeight = 0`), footer phân trang trong viewport |
| PR: lọc → gõ tìm 7 ký tự → sort | URL `?category=SALES_GOODS&q=PR-2026&sort=name&dir=asc`; gõ tìm chỉ tạo **1** mục lịch sử |
| Back ×2 / Forward ×2 | Khôi phục đúng từng bước, ô tìm theo URL |
| Reload | Giữ trạng thái |
| List → Detail → Back | Detail mang tham số list; Back về đúng URL |
| Làm mới | URL `/purchase-requisitions`, ô tìm rỗng, **không** thêm mục lịch sử |
| Ngày dở dang + Làm mới | Rỗng ở Lịch sử giao dịch, HĐ, PO |
| URL không hợp lệ PO (`status=BOGUS&supplierId=abc&page=x&size=7`) | Trạng thái "Tất cả", không lỗi, hiển thị dữ liệu |
| ĐNXK | Request `page=1&size=25&eligibleFor=GI&sort=createdAt&dir=asc` (seed demo chưa có ĐNXK nên bảng rỗng; phân trang kiểm bằng API test) |
| Inventory drill-down | Tổng hợp → PN mở `view=lots&warehouseId=1&productId=1`, chip `PN · RT-AX3000`; Làm mới giữ ngữ cảnh; Back về Tổng hợp |

Screenshot: `docs/screenshots/com2-3/` — `before-*` (PO, HĐ, PR, PXK) và `after-*` (HĐ, PR, PO, ĐNNK, PNK, ĐNXK, PXK, Tồn hiện tại).

## 9. Checklist BA UAT

1. HĐ, PR, PO, ĐNNK, PNK, ĐNXK, PXK ở 1366×768: label nằm trên ô, các ô cùng chiều cao, Làm mới ngay sau bộ lọc cuối, checkbox thẳng hàng với ô nhập.
2. Bảng chiếm phần còn lại của màn hình, thanh phân trang luôn thấy, không có hai thanh cuộn dọc.
3. Lọc, gõ tìm, sort, đổi trang; Back/Forward đi lại đúng từng bước; gõ tìm không tạo mỗi ký tự một bước.
4. Mở một chứng từ từ list rồi quay lại: bộ lọc, trang, sort còn nguyên. Reload cũng giữ nguyên.
5. Làm mới: xóa từ khóa, bộ lọc, sort, kể cả ngày đang gõ dở; giữ số dòng mỗi trang; Back không quay về trạng thái trước Làm mới.
6. ĐNXK: tìm theo mã ĐNXK/mã HĐ, lọc Trạng thái/Phân loại/Tiến độ xuất, "Đủ điều kiện lập PXK", sort cột, chuyển trang; menu dòng "Tạo phiếu xuất" chỉ ở dòng đủ điều kiện. Từ List PXK bấm "Tạo phiếu xuất" mở ĐNXK đã lọc đủ điều kiện.
7. Nguồn chứng từ: List PNK → Tạo PNK, List ĐNNK → Tạo ĐNNK mở list nguồn đã lọc; bỏ lọc được.
8. Inventory: Tổng hợp → Theo lô/Theo SN, chip ngữ cảnh, Làm mới giữ ngữ cảnh, Lịch sử giao dịch từ dòng tồn — không đổi so với đã nghiệm thu.
9. Danh sách rỗng do lọc: câu "Không có chứng từ phù hợp… Bấm Làm mới để bỏ lọc".

## 10. Remaining backlog, blocker, giới hạn

- **COM3 (phạm vi đã chuyển):** menu dòng và action availability HĐ/PR (phần còn lại F-10), thứ tự cột Trạng thái/Thao tác và cột Trạng thái sticky của HĐ; Common Action Availability; Common Document Footer (F-04, F-05, F-12 của COM1.3) gồm điều hướng footer theo Create/Edit/View, dirty guard, permission, tách điều hướng với nghiệp vụ Hủy chứng từ (UAT-F02, §12).
- **Deferred:** Danh mục/Admin sang `useListParams`; thống nhất tên tham số API sort/cỡ trang (§4).
- Bookmark cũ của HĐ/PR dùng `order`, `direction`, `pageSize`, `mine` rơi về mặc định (BA-Q2, không alias).
- Không có blocker.
- Giới hạn: không chạy full regression local (để CI). F2-04 và phân trang ĐNXK đã kiểm bằng dữ liệu thật ở §11.1.
- Môi trường kiểm thử: container `mini-erp-com23-api-test` (Test, cổng 55464) và tài khoản user UAT (mọi kho) chỉ tồn tại trên DB Test này; không chạm Dev/PROD.

## 11. BA Review Follow-up (F01–F05)

| Finding | Kết quả | Thay đổi |
| --- | --- | --- |
| F01 label trên input | PASS, giữ nguyên | — |
| F02 khoảng ngày HĐ bị tách hàng | Đã xử lý | Common mới `FilterToolbarGroup` (Stack ngang, `flexShrink: 0`): nhóm liên quan xuống hàng cùng nhau. Áp dụng HĐ, PR, PO. Quy tắc "Nhóm thị giác" thêm vào [FRONTEND.md](../architecture/FRONTEND.md) COMMON-LIST-TOOLBAR-001. Lịch sử giao dịch đã liền hàng, không đổi. |
| F03 breadcrumb danh sách | Đã chuẩn hóa | Quy tắc đích: List không có breadcrumb (INV2.6c R04, INV2.7 GR01/#47); không có ngoại lệ cho HĐ/ĐNXK/PXK. Bỏ breadcrumb ở 3 list đó; `ListPageLayout` bỏ prop `breadcrumbs`. Detail/Create/Edit giữ nguyên. |
| F04 dữ liệu nhiều chứng từ | Đã kiểm chứng | Xem 11.1. |
| F05 remount khi Làm mới | Không có lỗi, không đổi code | Làm mới: 1 request (đưa URL về mặc định); bấm lần hai ở mặc định: 1 refetch; gõ 5 ký tự: 1 request sau debounce; ngữ cảnh drill-down tồn kho và `eligibleFor` giữ đúng; test `list-params.test.tsx` bao phủ remount. Lần tải đầu ở dev có 2 request do React `StrictMode` (chỉ dev, có từ trước). |

### 11.1 Fixture và bằng chứng F04

- Môi trường cô lập: container `mini-erp-com23-api-test` (PostgreSQL 16, `127.0.0.1:55464/mini_erp_test`). Không chạm Dev/PROD.
- Dữ liệu: `seed:test-fixture` + `seed:demo` ×4, sau đó tạo 40 ĐNXK qua API thật (quota, scope, workflow do server kiểm tra); 20 nộp duyệt cho user UAT người duyệt (thành viên nhóm GIR_APPROVE, nhóm kho PROJECT), 10 được duyệt. Kết quả: 20 DRAFT, 10 WAITING_FOR_APPROVE, 10 APPROVED, 4 đủ điều kiện tạo PXK.
- Kết quả 1366×768 (ĐNXK): trang 1 "1–25 trên 40", cuộn trong bảng, footer ở y=727, không cuộn trang; sort Mã ĐNXK + trang 2 giữ ổn định sau re-render và reload; Back/Forward đúng URL; lọc APPROVED (10) và `eligibleFor=GI` (4, bảng co theo nội dung, footer y=522).
- Network: mọi request mang `page/size/sort/dir/status/eligibleFor/q`; frontend không tải toàn bộ ĐNXK.
- PXK → "Tạo phiếu xuất" mở `/goods-issue-requests?eligibleFor=GI`; chọn ĐNXK → "Tạo phiếu xuất" → `/goods-issues/new?requestId=37&warehouseId=1` (một kho đủ điều kiện nên không hiện dialog), dữ liệu GIR/HĐ/dòng hàng nạp đúng.
- Ảnh: `docs/screenshots/com2-3/f02-sc-list-1366.png`, `f02-inventory-history-1366.png`, `f04-gir-page1-1366.png`, `f04-gir-page2-sorted-1366.png`, `f04-gir-few-rows-1366.png`, `f04-gir-to-gi-create-1366.png`.

### 11.2 Verification follow-up

Web vitest 35 file / 315 test PASS (shared, procurement, sales-contracts, outbound, inventory, master-data, administration, architecture, config, app); `tsc` PASS; build PASS; `git diff --check` PASS. API test outbound/public-demo/role-admin (90 test) PASS từ lượt trước, phần backend không đổi sau đó.

### 11.3 Môi trường BA UAT

- URL: http://localhost:5180 (API :3100 trỏ Test DB cô lập).
- Tài khoản: user UAT người tạo (mọi kho) và user UAT người duyệt ĐNXK, chỉ tồn tại trên Test DB; không ghi thông tin đăng nhập vào repo.

Checklist UAT ngắn:
1. HĐ ở 1366×768: hai ô "Ngày HĐ từ/đến" luôn cùng hàng.
2. Danh sách HĐ, PR, PO, ĐNNK, PNK, ĐNXK, PXK, Tồn kho: không có breadcrumb; Chi tiết vẫn có.
3. ĐNXK: đổi trang, sort, lọc trạng thái, tìm kiếm; Back/Forward/reload giữ trạng thái; không cuộn trang.
4. Lọc ít dòng: bảng co lại; nhiều dòng: cuộn trong bảng, footer luôn thấy.
5. PXK → Tạo phiếu xuất → chọn ĐNXK → màn tạo PXK đúng nguồn.
6. Làm mới trên từng list: về mặc định, không mất ngữ cảnh drill-down tồn kho.

## 12. Final BA UAT Follow-up

BA UAT 5/5 PASS. Ba finding phát sinh:

### UAT-F01 — Common Status Filter (đã xử lý)

- Common mới (nhỏ) `StatusFilterSelect` trong `shared/components/FilterToolbar.tsx`, theo đúng pattern Status Select của PR: `TextField select` + `MenuItem` chứa chip; giá trị đã chọn hiển thị chính chip đó; "Tất cả" là chữ thường; `renderStatus` nhận đúng chip của cột DataTable, nên không có mapping màu mới.
- Consumer: HĐ (`ScStatusChip`), PR, PO, ĐNNK, PNK, ĐNXK, PXK (`ApprovalStatusChip`); PO Tình trạng nhập kho (`ReceiptStatusChip`); ĐNXK Tiến độ xuất (`ExecutionChip`). Phân loại, kho, nhà cung cấp, người đặt giữ select thường. Enum, giá trị URL và hành vi lọc không đổi.
- Quy chuẩn: FRONTEND.md COMMON-LIST-TOOLBAR-001 "Bộ lọc trạng thái" và COMMON-UI-CHECKLIST-001 mục 1b.
- Trình duyệt 1366×768: cả 7 list + 2 filter tiến độ có option dạng badge, "Tất cả" chữ thường, giá trị đã chọn là badge, ô cao 36px, URL `status=…` đúng. Ảnh: `uat-f01-po-status-open-1366.png`, `uat-f01-sc-status-open-1366.png`, `uat-f01-gir-status-open-1366.png`, `uat-f01-po-status-selected-1366.png`, `uat-f01-gir-status-selected-1366.png`.

### UAT-F02 — Document Footer Navigation (chuyển COM3)

Ghi nhận: chứng từ Nháp có "Hủy bỏ" để về danh sách, các trạng thái khác thiếu thao tác điều hướng tương ứng ở footer. Phạm vi COM3: audit footer theo Create/Edit/View, dirty guard, permission và action availability; tách rõ điều hướng (rời màn hình) với nghiệp vụ Hủy chứng từ. Chưa chốt thiết kế; không sửa implementation trong COM2.

### UAT-F03 — Warehouse Selection (không regression)

Hành vi giữ OUT-GI-02a/INV5.6. Fixture bổ sung trên Test DB cô lập, đều qua service/API thật:
- Kho `HN` tạo qua `POST /warehouses` (nhóm PROJECT, chi nhánh HCM); các user UAT và `approver` được cấp quyền kho HN.
- Chuỗi SC-2026-000005 → PR-2026-000009 → PO-2026-000009 → GR-2026-000005 (HCM: router 2, cáp 4) và GR-2026-000006 (HN: router 2). Script: `seed-demo` rút gọn chạy trong scratchpad, không thêm vào repo.
- GIR-2026-000041 (router 3 + cáp 1) và GIR-2026-000042 (cáp 2), cả hai APPROVED.

| Trường hợp | Kết quả |
| --- | --- |
| Nhiều kho đủ điều kiện (GIR-41) | Popup "Chọn kho xuất" liệt kê HCM (2/2 dòng có hàng) và HN (1/2); không kho nào chọn sẵn, "Tiếp tục" khóa tới khi chọn |
| Chọn HN → Tiếp tục | `/goods-issues/new?requestId=41&warehouseId=2`, đúng GIR/HĐ, chỉ dòng router (tồn khả dụng 2, còn được xuất 3) |
| Kho không đủ tồn (GIR-42, HN không có cáp) | Mở thẳng HCM, không popup |
| Warehouse scope (user UAT chỉ HCM, chỉ HCM) với GIR-41 | Mở thẳng HCM, không popup |
| Không tạo chứng từ/giữ tồn trước khi lưu | Sau các thao tác: 0 PXK, `reserved_quantity` = 0 |
| Một kho (lượt trước) | Tái sử dụng evidence §11.1 |

Ảnh: `uat-f03-multi-warehouse-dialog-1366.png`, `uat-f03-multi-warehouse-create-hn-1366.png`.

### Môi trường UAT

Web + API dev trên Test DB cô lập; ba user UAT (mọi kho, chỉ HCM, người duyệt ĐNXK) chỉ tồn tại trên Test DB, không ghi thông tin đăng nhập vào repo. BA Final UAT 2/2 PASS.
