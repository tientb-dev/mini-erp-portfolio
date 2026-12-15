# COM2.1 — Common List Filter Toolbar Discovery

> Discovery only. Không sửa code, test, schema, cấu hình. Baseline: `main` @ `603125d` (PR #71 COM1).
> Phương pháp: static inspection + tài liệu đã nghiệm thu. Chưa chạy browser inspection (xem §9 Giới hạn).

## 1. Executive Summary

Common List đã có đủ "xương sống" để chuẩn hóa mà **không cần abstraction mới**: `ListPageLayout` (fill), `FilterToolbar` / `FilterToolbarItem`, `SearchInput`, `DataTable` (fill/loading/error) và `useListParams` (URL state, push/replace, debounce 300 ms). Inventory (INV3.x, BA PASS) là consumer đầy đủ nhất và nên là mẫu tham chiếu.

Vấn đề chính không phải Common thiếu, mà là **feature chưa tuân thủ** và **ba thế hệ list cùng tồn tại**:

| Thế hệ | List | URL state |
|---|---|---|
| Legacy tự quản | HĐ (`SalesContractsPage`), PR (`PrList`) | `useSearchParams` riêng, tên tham số riêng |
| `useListParams` (INV2.7) | PO, ĐNNK, PNK, ĐNXK, PXK | hook chung |
| `useListParams` + mở rộng | Tồn hiện tại, Lịch sử giao dịch (`InventoryList`) | hook chung + contextual chips + bộ lọc mở rộng |

Phát hiện quan trọng nhất:

- **F2-01 (P1)** List ĐNXK tải toàn bộ chứng từ và lọc/tìm/phân trang ở client, trái COMMON-LIST-001.
- **F2-02 (P2)** PR luôn `replace` (Back/Forward không khôi phục lọc/trang); HĐ `replace` khi tìm và `push` khi Làm mới — đảo ngược quy tắc. Đây là F-10 (phần URL/toolbar).
- **F2-03 (P2)** Bố cục cuộn không nhất quán: chỉ HĐ và Inventory dùng `DataTable fill`; PO/PR không `fill`; ĐNNK/PNK `fill` + `maxHeight` cứng; ĐNXK/PXK `fill` nhưng bảng không `fill`.
- **F2-04 (P2)** PXK/ĐNXK truyền `sortModel` mới mỗi render ở server mode — đúng mẫu lỗi đã sửa ở PR #17 (cần xác minh browser).

Khuyến nghị: **không tạo filter engine**. Chuẩn hóa bằng (a) di chuyển HĐ/PR sang `useListParams`, (b) sửa tuân thủ toolbar/fill ở các list chứng từ, (c) bổ sung nhỏ cho Common (validate tham số enum, sort ổn định tham chiếu) và (d) chính thức hóa pattern "bộ lọc mở rộng + chip ngữ cảnh" của Inventory thành quy chuẩn tùy chọn.

## 2. Common List Architecture Inventory

| Thành phần | Vị trí | Trách nhiệm | Giới hạn |
|---|---|---|---|
| `ListPageLayout` | `shared/components/ListPageLayout.tsx` | Title, actions, breadcrumbs, toolbar, error, children; `fill` giữ chiều cao main | Không biết về filter/chip; toolbar là slot tự do |
| `FilterToolbar` | `shared/components/FilterToolbar.tsx` | Hàng wrap, gap 12px, căn đáy, ép ô outlined cao 36px, nút Làm mới sau control cuối | Không có slot cho bộ lọc mở rộng/chip; caller tự viết logic reset |
| `FilterToolbarItem` | cùng file | Bọc control không phải ô nhập (checkbox, nút) cao 36px, căn giữa | Nhiều consumer không dùng (F2-06) |
| `SearchInput` / `SearchAutocompleteInput` | `shared/components/SearchInput.tsx` | Icon search, nút xóa, label shrink | Không debounce (do hook làm) — đúng |
| `useListParams` | `shared/utils/list-params.ts` | `page` (1-based, ≤ 1.000.000), `size` ∈ {25,50,100}, `filter()` push + về trang 1, `onSort()` push, `onPage()` push, `reset(context)` replace giữ size, search debounce 300 ms → push, ô tìm theo Back/Forward, `latest` ref chống ghi đè | Không validate giá trị filter/sort; không trả `sortModel` ổn định; không có helper "đang lọc?" (mỗi list tự viết) |
| `useServerList` / `useDebouncedText` | `shared/utils/server-list.ts` | Query server list, giữ dữ liệu cũ; debounce đơn giản | `useDebouncedText` là cơ chế cũ của PR và admin |
| `DataTable` | `shared/components/DataTable.tsx` | Loading phủ, error, empty hint, `fill`, `maxHeight`, cột sticky actions | `maxHeight` và `fill` cùng tồn tại làm 2 cách giới hạn chiều cao |
| `DocumentDatePicker` | `shared/components/DocumentDatePicker.tsx` | Ô ngày theo locale | Giữ `draft` nội bộ; PO/PR phải dùng `key={dateReset}` để xóa khi Làm mới (F2-09) |
| `PersonPickerField` + `useSelectedPerson` | `shared/components/PeoplePicker.tsx` | Autocomplete server cho bộ lọc nguồn Inventory | — |

Consumer mapping (theo `grep FilterToolbar|useListParams`):

| Consumer | Layout | URL hook | Toolbar Common |
|---|---|---|---|
| HĐ `SalesContractsPage` + `ScListFilters` | fill + DataTable fill | riêng (`pageSize`, `order`) | FilterToolbar, select không label |
| PR `PrList` | không fill, `maxHeight` | riêng (`direction`), luôn replace | FilterToolbar bọc 2 Stack lồng + nút Làm mới riêng |
| PO `PoList` | không fill, `maxHeight` | `useListParams` | đúng |
| ĐNNK `GrrPages` | fill + `maxHeight` | `useListParams` | đúng |
| PNK `GrPages` | fill + `maxHeight` | `useListParams` | đúng |
| ĐNXK `GoodsIssueRequestsPage` | fill, bảng không fill | `useListParams` (lọc client) | checkbox ngoài FilterToolbarItem |
| PXK `GoodsIssuesPage` | fill, bảng không fill | `useListParams` | checkbox ngoài FilterToolbarItem |
| Tồn / Lịch sử `InventoryList` | fill + DataTable fill | `useListParams` | FilterToolbar + Tabs + bộ lọc mở rộng + chip |
| Danh mục `CatalogPage`, Admin `UsersPage`/`RolesPage`/`JobTitlesPage` | — | riêng, replace | FilterToolbar |
| Picker (`ProductPicker`, `PeoplePicker`, `GirSourcePicker`…) | dialog | state cục bộ | FilterToolbar |

`DocListPage` chỉ còn dùng cho Detail PR (`PurchaseDocPages.tsx:39`); nhánh list của nó (checkbox, phân trang 0-based) là code chết — dọn khi chạm PR.

## 3. Compliance Matrix

✓ đạt · △ một phần · ✗ chưa đạt · — không áp dụng

| Tiêu chí | HĐ | PR | PO | ĐNNK | PNK | ĐNXK | PXK | Tồn TH/Lô/SN | LSGD GD/SN |
|---|---|---|---|---|---|---|---|---|---|
| Server paging/filter (COMMON-LIST-001) | ✓ | ✓ | ✓ | ✓ | ✓ | **✗** client | ✓ | ✓ | ✓ |
| Hook URL chung | ✗ | ✗ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Tìm kiếm áp dụng = push | ✗ replace | ✗ replace | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Lọc/trang = push | ✓ | ✗ replace | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Làm mới = replace, giữ size | ✗ push | △ xóa cả size | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ giữ ngữ cảnh | ✓ |
| Làm mới ngay sau control cuối | ✓ | ✗ `ml:auto` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Control không phải ô nhập trong `FilterToolbarItem` | — | ✗ | ✓ | ✓ | ✓ | ✗ | ✗ | ✓ | — |
| `ListPageLayout fill` + `DataTable fill` (§11) | ✓ | ✗ | ✗ | △ maxHeight | △ maxHeight | △ bảng không fill | △ bảng không fill | ✓ | ✓ |
| Sort server, `sortModel` ổn định | ✓ | ✓ | — tắt | — tắt | — tắt | client | **✗** inline | ✓ | ✓ |
| Empty state phân biệt "đã lọc" | △ không | △ không | ✓ | ✓ | ✓ | △ `noResults` | △ `noResults` | ✓ riêng | ✓ riêng |
| Tham số URL không hợp lệ | △ `page` NaN | ✓ | △ enum | △ enum | △ enum | △ enum | △ enum | ✓ có "—" | ✓ ngày |
| List → Detail → Back giữ lọc | ✓ `rememberListSearch` | ✓ `?params` | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| Chip ngữ cảnh / bộ lọc mở rộng | — | — | — | — | — | — | — | ✓ | ✓ |

## 4. Findings Register

| ID | Sev | Finding | Evidence | Root cause | Consumer |
|---|---|---|---|---|---|
| F2-01 | **P1** | ĐNXK tải toàn bộ danh sách, lọc trạng thái/loại/thực hiện/từ khóa/`eligibleFor` ở client; phân trang client | `GoodsIssueRequestsPage.tsx:45-56` (`api<GirRow[]>`, `.filter(...)`); `DataTable` không `paginationMode="server"`; nguồn `eligibleFor` lấy từ `/goods-issues/sources` rồi giao ở client | Màn INV5.x dựng nhanh trên API mảng; API chưa có list phân trang | ĐNXK (và `GirSourcePicker` nếu dùng chung API) |
| F2-02 | P2 | PR `replace` mọi thay đổi; HĐ `replace` khi tìm, `push` khi Làm mới; tên tham số khác (`direction`, `order`, `pageSize`) | `PrList.tsx:48-54`; `SalesContractsPage.tsx:35-46,61`; `ScListFilters.tsx:45-49` | Hai list ra đời trước `useListParams` (F-10, FRONTEND §11 ghi backlog) | HĐ, PR |
| F2-03 | P2 | Bốn cách giới hạn chiều cao bảng; tại 1366×768 `maxHeight: calc(100dvh-270px)` ≈ 498px không khớp chiều cao thực của toolbar wrap 2 hàng; ĐNXK/PXK bảng cao tự nhiên → cả trang cuộn, phân trang có thể ra ngoài viewport | `PoList`/`PrList` không `fill`; `GrrPages.tsx:121`, `GrPages.tsx:110` `maxHeight`; `GoodsIssue*Page` `DataTable` không `fill` | §11 ghi "chuyển sang fill ở PR sau"; mỗi màn tự chọn | PR, PO, ĐNNK, PNK, ĐNXK, PXK |
| F2-04 | P2 (cần xác minh) | `sortModel` inline mỗi render ở server mode | `GoodsIssuesPage.tsx:77`, `GoodsIssueRequestsPage.tsx:102` | `useListParams` không cấp `sortModel`; mỗi feature tự dựng | PXK (server), ĐNXK |
| F2-05 | P2 | Làm mới PR: nút riêng `ml:auto` + Tooltip, không dùng `onRefresh` của FilterToolbar; xóa cả `size` | `PrList.tsx:96-98` | Legacy trước OA1.3 | PR |
| F2-06 | P3 | Checkbox "Chờ tôi xử lý"/"Đủ điều kiện" không bọc `FilterToolbarItem` → lệch tâm với ô nhập | `GoodsIssueRequestsPage.tsx:96-98`, `GoodsIssuesPage.tsx:71-72`, `PrList.tsx:91` | Quy chuẩn COMMON-LIST-TOOLBAR-001 không có test/lint | ĐNXK, PXK, PR |
| F2-07 | P3 | Empty state không thống nhất: `common.emptyFiltered` (PO/ĐNNK/PNK), `common.noResults` (ĐNXK/PXK), không phân biệt (HĐ/PR); mỗi list tự viết điều kiện "đang lọc" | `PoList.tsx:95`, `GrPages.tsx:110`, `GoodsIssuesPage.tsx:79` | Không có helper Common | 7 list chứng từ |
| F2-08 | P3 | Giá trị enum/ID không hợp lệ trên URL không được chuẩn hóa: select hiện trống (MUI cảnh báo out-of-range), server có thể trả rỗng/400; HĐ `page=abc` → `NaN` | `useListParams` chỉ validate `page`/`size`; `SalesContractsPage.tsx:66` | Quy tắc "bỏ giá trị không hợp lệ bằng replace" (§11) chưa có cơ chế chung | Mọi list trừ Inventory (đã có fallback "—" cho kho, lọc serialStatus/movementType) |
| F2-09 | P3 | `DocumentDatePicker` giữ text nháp; PO/PR phải remount bằng `key={dateReset}` khi Làm mới. Inventory/HĐ không làm → text ngày dở dang có thể còn sau Làm mới (cần xác minh) | `PoList.tsx:32,100`, `PrList.tsx:24,73`; `DocumentDatePicker.tsx:22-24` | Draft chỉ bị bỏ khi `value` đổi khác `draft.value` | PO, PR, HĐ, LSGD |
| F2-10 | P3 | Độ rộng ô không theo hệ: Search 210/220/240/270/290/390px hoặc flex; select trạng thái 125–170px; ĐNXK 125px có thể cắt nhãn trạng thái dài | các file list | Không có token/hướng dẫn độ rộng cho toolbar chứng từ (chỉ Master Data có 420px) | tất cả |
| F2-11 | P3 | HĐ dùng select không label ("Tất cả trạng thái"), các list khác dùng label shrink + "Tất cả" | `ScListFilters.tsx:9-20` | Quyết định riêng HĐ (đã nghiệm thu 1366×768) | HĐ |
| F2-12 | Doc | FRONTEND §11 ghi "PO, ĐNNK, PNK dùng `useListParams`" — đã lỗi thời (thêm ĐNXK, PXK, Inventory); §11 "Trạng thái áp dụng" và COMMON-UI-CHECKLIST-001 không nêu `fill` là bắt buộc cho list mới | FRONTEND.md:162,188 | Tài liệu không cập nhật theo INV5.x | — |
| F2-13 | P3 | Làm mới ở ĐNNK/PNK gọi `refetch()` rồi `reset()` → có thể tải 2 lần (key cũ rồi key mới); PO/Inventory chỉ refetch khi đã ở mặc định | `GrrPages.tsx:96`, `GrPages.tsx:93` vs `PoList.tsx:86-89` | Mỗi feature tự viết "đã mặc định?" | ĐNNK, PNK, ĐNXK, PXK |

Không phải defect (khác biệt nghiệp vụ hợp lệ):

- PO/ĐNNK/PNK tắt sort cột: thứ tự cố định theo ngày tạo đã nghiệm thu INV2.7.
- Mỗi list có tập bộ lọc riêng; `eligibleFor` chỉ có ở list nguồn (COMMON-LIST-SOURCE-001).
- Inventory có Tabs view và chip ngữ cảnh PN/Lô/SN: drill-down đã BA PASS.
- HĐ cột Trạng thái sticky phải: thuộc COM3 (menu dòng).
- Danh mục/Admin dùng URL riêng với `replace`: ngoài phạm vi chứng từ, đã nghiệm thu theo COMMON-MASTER-DATA-001; deferred.

## 5. Pattern nên giữ

1. **`useListParams`**: push/replace đúng chuẩn, `latest` ref chống debounce ghi đè bộ lọc đã xóa, ô tìm theo Back/Forward. Đây là điểm hội tụ.
2. **Làm mới đặt ngay sau control cuối** (`FilterToolbar.onRefresh`) và giữ `size`.
3. **Inventory `reset(context)`**: Làm mới giữ khóa ngữ cảnh drill-down (view, PN, Lô) — phân biệt rõ filter người dùng chọn với ngữ cảnh điều hướng.
4. **Inventory bộ lọc mở rộng**: nút "Bộ lọc khác (N)" + `aria-expanded`; khi thu gọn, filter đang áp dụng hiện thành chip xóa được. Chỉ dùng khi có bộ lọc nguồn hiếm dùng.
5. **Chip ngữ cảnh** (PN · …, PNK · …, SN · …) có `onDelete` → bỏ lọc ngữ cảnh mà không mất phần còn lại.
6. **Empty state đã lọc** gợi ý "Bấm Làm mới để bỏ lọc" (`common.emptyFiltered`), có câu riêng cho `eligibleFor`.
7. **Giá trị lọc không có trong options** hiển thị "—" thay vì ô trống (PXK kho, Inventory kho).
8. **Detail link mang `?params`** của list để Back/breadcrumb khôi phục.

## 6. Đề xuất chuẩn Common List Toolbar

### 6.1 Kiến trúc (không thêm engine)

Giữ nguyên `ListPageLayout` + `FilterToolbar` + `SearchInput` + `DataTable` + `useListParams`. Bổ sung tối thiểu vào `useListParams`:

| Bổ sung | Lý do | Kích thước |
|---|---|---|
| `sortModel` ổn định (`useMemo`) + `sort`/`dir` chuẩn | F2-04; bỏ code lặp ở 4 list | vài dòng |
| `allowed(key, values)` / `enumParam(key, values)` trả `''` khi không hợp lệ (không tự ghi URL) | F2-08; select không hiển thị giá trị lạ | vài dòng |
| `filtered` (có tham số ngoài `page`/`size`/ngữ cảnh) | F2-07, F2-13; một nguồn cho empty state và "đã mặc định?" | vài dòng |
| `refresh(refetch, context?)`: nếu URL đã mặc định thì `refetch`, ngược lại `reset` | F2-13; thống nhất Làm mới | vài dòng |

Không đề xuất: metadata cột/bộ lọc, form builder, saved views, component `ListPage` bao trọn.

### 6.2 Interaction standards (đề xuất bổ sung FRONTEND §11 / COMMON-LIST-TOOLBAR-001)

- **URL:** tên tham số chuẩn `q`, `page` (1-based), `size`, `sort`, `dir`; filter theo tên trường API. Áp dụng tìm (debounce 300 ms), lọc, sort, trang = `push`; Làm mới và chuẩn hóa = `replace`. Đổi lọc/sort/size → trang 1.
- **Tham số không hợp lệ:** control hiển thị mặc định; không gửi lên server; không tự ghi lại URL (tránh mục lịch sử thừa). Kho/đối tượng không còn trong options hiển thị "—".
- **Ba loại điều kiện:** (1) *mặc định* — không nằm trên URL; (2) *người dùng chọn* — control hiển thị, Làm mới xóa; (3) *ngữ cảnh điều hướng* (drill-down, `eligibleFor`) — hiển thị bằng chip hoặc checkbox, xóa được từng cái. Làm mới giữ (3) chỉ khi màn là drill-down (Inventory); `eligibleFor` bị xóa (COMMON-LIST-SOURCE-001).
- **Bộ lọc mở rộng + chip:** tùy chọn, chỉ khi ≥ 2 bộ lọc ít dùng làm toolbar vượt 2 hàng ở 1366px. Khi thu gọn phải thấy chip của filter đang áp dụng; nút hiển thị số đếm.
- **Thứ tự control:** Tìm kiếm → bộ lọc chính (trạng thái, kho, đối tác) → ngày → toggle (`FilterToolbarItem`) → Làm mới. Nút Tạo ở `ListPageLayout.actions`, không trong toolbar.
- **Bố cục:** `ListPageLayout fill` + `DataTable fill` là bắt buộc cho list chứng từ; bỏ `maxHeight` cố định. Toolbar tối đa 2 hàng ở 1366×768.
- **Độ rộng (định hướng, không cứng):** Search 240–320px (co giãn `flex: 1 1 240px; maxWidth: 360`), select enum 150–170px, kho/đối tác 190–220px, ngày 155–165px, toggle theo nội dung.
- **Empty state:** `common.emptyFiltered` khi `filtered`; câu riêng cho `eligibleFor`; chưa có dữ liệu → hint của module.

## 7. Phạm vi implementation đề xuất

### Trước PROD (COM2.3)

| Gói | Nội dung | Finding | Rủi ro |
|---|---|---|---|
| A. Common | `useListParams`: `sortModel`, `enumParam`, `filtered`, `refresh`; test unit | F2-04/07/08/13 | Thấp — thêm API, consumer cũ không đổi |
| B. HĐ, PR | Chuyển sang `useListParams` (đổi `direction`/`order`→`dir`, `pageSize`→`size`); PR dùng `FilterToolbar.onRefresh`, `FilterToolbarItem`, 1 hàng wrap, `fill`; dọn nhánh list của `DocListPage` | F2-02/05/06 | Trung bình — link cũ dạng `?order=`/`?pageSize=` không còn hiệu lực (chấp nhận theo CLAUDE.md: không giữ hai phiên bản) |
| C. List chứng từ | PO `fill`; ĐNNK/PNK bỏ `maxHeight` → `DataTable fill`; ĐNXK/PXK `DataTable fill`, `FilterToolbarItem`, `sortModel` từ hook, empty state chung | F2-03/04/06/07 | Thấp |
| D. ĐNXK server list | API phân trang/lọc/tìm cho `/goods-issue-requests` (cờ `eligibleForGi` tính trong query, không N+1) + FE server mode | F2-01 | Trung bình — chạm API; cần BA chốt (BA-Q1) |
| E. Docs | Cập nhật FRONTEND §11, COMMON-LIST-TOOLBAR-001, checklist theo §6.2 | F2-12 | — |

Kiểm chứng: test unit hook, test list hiện có, browser 1366×768 cho HĐ/PR/PO/ĐNXK/PXK + Back/Forward + List→Detail→Back (UI-EVIDENCE-001).

### Deferred

- Danh mục/Admin sang `useListParams` (F2-08 tại đó; đã nghiệm thu, rủi ro thấp/ích lợi thấp).
- Thống nhất select không label của HĐ (F2-11) — tùy BA-Q3.
- `DocumentDatePicker` bỏ cơ chế `key` reset (F2-09) — sửa trong Common khi có ca tái hiện.
- Menu dòng HĐ/PR, availability (F-10 phần 2), footer, F-04/F-05/F-12 → **COM3**.

## 8. BA Decisions Required

**BA-Q1 — ĐNXK chuyển sang server list trong COM2 (trước PROD)?**
- *A (khuyến nghị):* Có. Dữ liệu thật sẽ vượt vài trăm chứng từ; client filter vi phạm COMMON-LIST-001 và phạm vi đọc. Chi phí: một endpoint list + test API.
- *B:* Hoãn sau PROD, chỉ sửa toolbar/fill. Rẻ hơn, chấp nhận rủi ro hiệu năng.

**BA-Q2 — Đổi tên tham số URL của HĐ/PR sang chuẩn chung (`dir`, `size`)?**
- *A (khuyến nghị):* Có, không giữ alias. Link bookmark cũ mất sort/size (rơi về mặc định), không mất dữ liệu.
- *B:* Giữ tên cũ qua tham số cấu hình của hook. Trái nguyên tắc "không duy trì hai phiên bản".

**BA-Q3 — Select bộ lọc của HĐ (không label, "Tất cả …") hay label shrink như các list khác?**
- *A (khuyến nghị):* Label shrink + "Tất cả" như PO/Inventory (đa số, đồng nhất chiều cao/label).
- *B:* Giữ HĐ như đã nghiệm thu; ghi nhận là ngoại lệ.

**BA-Q4 — Bộ lọc mở rộng + chip có trở thành quy chuẩn tùy chọn cho list chứng từ?**
- *A (khuyến nghị):* Có, tùy chọn theo tiêu chí §6.2; hiện chưa list chứng từ nào cần (toolbar PO dài nhất vừa 2 hàng ở 1366px).
- *B:* Giữ riêng Inventory.

**BA-Q5 — Bắt buộc `ListPageLayout fill` + `DataTable fill` cho mọi list chứng từ?**
- *A (khuyến nghị):* Có (đúng §11, bảng ưu tiên diện tích, phân trang luôn thấy).
- *B:* Cho phép `maxHeight` khi màn có nội dung dưới bảng.

## 9. Giới hạn và blocker

- Không có blocker.
- Chưa browser inspection tại 1366×768: F2-03 (chiều cao thực), F2-04 (page reset khi sort), F2-09 (text ngày sau Làm mới) đánh dấu *cần xác minh* ở COM2.3 trước khi sửa.
- Không audit backend list của các module ngoài ĐNXK; không chạy regression (docs-only).
- `docs/runbooks/prod3-execution.md` giữ nguyên (untracked, không chạm).

## 10. BA Decisions (COM2.2, đã chốt)

| Câu hỏi | Quyết định | Ghi chú triển khai (COM2.3) |
|---|---|---|
| BA-Q1 | **A** — ĐNXK chuyển sang server list trong COM2 | Tái dùng pattern list PXK; không đổi nghiệp vụ, quyền, scope |
| BA-Q2 | **A** — HĐ/PR dùng `q`, `page`, `size`, `sort`, `dir`; không alias | Giữ tham số ngữ cảnh và luồng điều hướng từ chứng từ nguồn |
| BA-Q3 | Label **phía trên** input cho mọi control của List Filter Toolbar (quy chuẩn Common toàn hệ thống); checkbox label bên cạnh; Làm mới căn theo hàng input; không floating label | Mục tiêu ≤ 2 hàng control ở 1366×768 (không tính hàng label), không phải giới hạn cứng |
| BA-Q4 | **A** — Bộ lọc mở rộng + chip là pattern Common **tùy chọn** | Không thêm vào màn không có nhu cầu; không redesign Inventory |
| BA-Q5 | **A** — List chứng từ độc lập: `ListPageLayout fill` + `DataTable fill` | Không áp cho bảng trong Detail, dialog, dashboard, vùng nhiều bảng |

Kết quả triển khai và xác minh: [COM2.3](com2-3-common-list-filter-toolbar-implementation.md).
