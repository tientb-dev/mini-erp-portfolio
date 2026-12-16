# Kiến trúc Frontend (`apps/web`)

React 19 + TypeScript + Vite + MUI 9 + MUI X Data Grid + TanStack Query + `react-i18next`. Một SPA, điều hướng bằng **React Router** (`BrowserRouter` trong `main.tsx`): mỗi trang có URL `/<kebab-key>` và `/<kebab-key>/<id>` (`pagePath` trong `shared/navigation.ts`); trang nhận id qua `initialId`. URL không có quyền → "không tìm thấy"; server vẫn kiểm tra quyền.

## 1. Cấu trúc thư mục

```text
apps/web/src/
├── main.tsx                  # entry duy nhất ở root: QueryClient + i18n + <App/>
├── app/                      # ghép ứng dụng; không chứa nghiệp vụ
│   ├── App.tsx               # theme theo ngôn ngữ, Login ↔ AppShell
│   ├── routes.ts             # PAGES (trang + quyền VIEW + icon) và NAV (nhóm sidebar + icon)
│   └── layouts/              # AppShell (AppBar, Routes, NavContext), SideNav (nhóm cha/con, thu gọn được)
├── config/                   # i18n.ts (vi/en), theme.ts (tokens, statusTones)
├── services/api-client.ts    # HTTP client duy nhất: base URL, token, ApiError (RFC 9457 code)
├── shared/                   # không biết nghiệp vụ
│   ├── components/           # PageHeader, StatusChip, ErrorAlert, DataTable, FormDialog, Field,
│   │                         # ListPageLayout, DetailPageLayout, DetailTabs, PageBreadcrumbs (+ index.ts)
│   ├── navigation.ts         # NavContext (mở chứng từ ở trang khác), pagePath (URL theo page key)
│   └── utils/format.ts       # fmtDate, fmtDateIn, fmtDay, num
├── features/<feature>/       # một thư mục cho mỗi module nghiệp vụ backend
│   ├── index.ts              # public API của feature — nơi DUY NHẤT feature khác/app được import
│   ├── *Page.tsx, *DetailView.tsx, Create*Dialog.tsx
│   ├── types.ts, api.ts      # khi có nhiều file cùng dùng
│   └── *.test.tsx            # test đặt cạnh code
└── test/
    ├── setup.ts              # nạp i18n, cleanup + restoreAllMocks sau mỗi test
    ├── helpers/api.tsx       # wrap (QueryClient), mockApi (fetch giả theo path), me(permissions)
    └── architecture.test.ts  # kiểm tra quy tắc phụ thuộc (§3)
```

Features hiện có (khớp module backend, ARCHITECTURE §2):

| Feature | Nội dung | Public API (`index.ts`) |
|---|---|---|
| `identity` | Login, `useMe` | `Login`, `useMe`, `Me` |
| `workflow` | Hộp thoại Gửi duyệt/Duyệt/Từ chối/Thu hồi/Hủy/Hoàn thành, lịch sử | `DocActionDialog`, `HistoryList`, `DocAction`, `HistoryEntry`, `Person` |
| `master-data` | Product, Warehouse, Khách hàng, NCC | các `*Page`, `Product`, `Uom`, `Warehouse` |
| `sales-contracts` | HĐ: danh sách (tìm/lọc/sắp xếp/phân trang phía server, trạng thái trên URL), chi tiết (tab Hàng hóa, Đề nghị mua), lưu từng dòng qua dialog, đề xuất/xác nhận Product | `SalesContractsPage` |
| `procurement` | PR, PO, GRR (dùng chung `DocListPage`/`DocDetailView` + cấu hình) | 3 `*Page` |
| `procurement` | GR (INV2.7) | `GoodsReceiptsPage` (`GrPages.tsx`) |
| `outbound` | GIR, GI | `GoodsIssueRequestsPage`, `GoodsIssuesPage` |
| `inventory` | Tồn kho, truy vết lô | `InventoryPage`, `InventoryLotsPage` |

**Khác định hướng ban đầu và lý do:** không tạo `shared/hooks`, `shared/types`, `shared/constants`, `services/auth.ts` (chưa có nội dung dùng chung thật; token nằm trong `api-client.ts` cùng chỗ đọc nó); GRR nằm trong `procurement` vì đang dùng chung list/detail với PR/PO (backend: GRR thuộc Inbound) — tách khi màn hình GRR khác biệt; `useMe` thuộc `identity` thay vì `shared/hooks` vì nó gọi API `/auth/me`.

## 2. Quy tắc tổ chức

- Component chỉ một feature dùng → để trong feature đó (vd. `outbound/ExecutionChip.tsx`, `procurement/SourceLines.tsx`).
- `shared/` chỉ nhận thứ **không phụ thuộc nghiệp vụ** và có ≥ 2 nơi dùng. Không đưa trạng thái/workflow cụ thể (vd. `ApprovalStatusChip` chỉ map `approval_status` chung → tone; chip trạng thái riêng như `ScStatusChip` ở lại feature).
- Gọi API: luôn qua `api()` của `services/api-client.ts`; endpoint nghiệp vụ nằm trong feature. Mutation/lỗi hiển thị bằng `ErrorAlert` (map `errors.<code>` của i18n).
- Quy tắc nghiệp vụ (hạn mức, quyền) do server quyết định; UI chỉ ẩn/disable thao tác theo `useMe().permissions` và trạng thái.
- Không tạo file tổng hợp lớn; một file ~≤ 250 dòng, một component chính.

## 3. Quy tắc phụ thuộc (được kiểm tra bởi `src/test/architecture.test.ts`, chạy trong `pnpm test`)

1. `shared/`, `services/`, `config/` **không** import `features/` hoặc `app/`.
2. Chỉ `main.tsx` import `app/`.
3. Feature khác (và `app/`) chỉ import một feature qua `features/<x>` (tức `index.ts`), không import file nội bộ.
4. Không có import vòng (kể cả trong một feature).
5. Root `src/` chỉ có `main.tsx`.

Hướng cho phép: `app → features → (features khác qua index) → shared/services/config`. `tsconfig` bật `noUnusedLocals` để không còn import/biến chết.

## 4. Đặt tên file

- Component: `PascalCase.tsx` theo tên export chính (`DocDetailView.tsx`, `CreateGrrDialog.tsx`); trang danh sách `XxxPage.tsx`.
- Không phải component: `kebab-case.ts`/`camelCase` ngắn (`types.ts`, `api.ts`, `format.ts`, `api-client.ts`).
- Test: `<feature>.test.tsx` cạnh code; test shared: `shared/components/components.test.tsx`.

## 5. Thêm một feature mới

1. Tạo `src/features/<ten-feature>/` với `XxxPage.tsx` và `index.ts` export trang.
2. Khai báo trang + quyền VIEW trong `app/routes.ts` (`PAGES`) và nhóm sidebar (`NAV`); thêm `nav.<key>` vào `config/i18n.ts` (vi + en).
3. Dùng `ListPageLayout` cho danh sách, `DetailPageLayout` + `DetailTabs` cho chi tiết, `FormDialog` cho form.
4. Cần thứ của feature khác → export nó trong `index.ts` của feature đó, import từ `../<feature>`.
5. Viết `<feature>.test.tsx` với `wrap`/`mockApi`/`me` từ `test/helpers/api`.

## 6. Shared UI

| Component | Dùng khi | Ví dụ thật |
|---|---|---|
| `ListPageLayout` | Trang danh sách: `title`, `actions` (header), `toolbar` (tìm kiếm/lọc do feature tự làm), `error`, `children` (bảng). List chứng từ và Tồn kho **không có breadcrumb** (BA INV2.6c R04, INV2.7 GR01, COM2.3 F03); breadcrumb chỉ ở Detail/Create/Edit (`ListPageLayout` không nhận `breadcrumbs`) | `procurement/PoList.tsx`, `master-data/CatalogPage.tsx` |
| `DataTable` | Bảng: DataGrid compact, sort/phân trang/empty/loading sẵn; `emptyHint` | mọi trang |
| `DetailPageLayout` | Chi tiết chứng từ: `title` + `documentNumber`, `status`, `actions`, `notice`, `breadcrumbs`, `backTo` (mũi tên Back về route cố định, không dựa browser history); `loading` → thanh tiến trình, `error` khi tải lỗi | `procurement/DocDetailView.tsx` |
| `DetailTabs` | Tab do feature cấp `{ key, label, content, hidden? }`; tự quản lý hoặc `value`/`onChange` theo key | `procurement/DocDetailView.tsx` |
| `FormDialog` | Mọi form/xác nhận: tiêu đề + nút X, nội dung, lỗi, footer **Hủy bỏ + hành động chính căn phải**; Enter submit; nút chính disabled khi `!canSubmit` hoặc `pending` (chống submit trùng); không đóng khi đang lưu; `dirty` → hỏi trước khi bỏ thay đổi (X/Hủy bỏ/Escape/backdrop); `submitColor="error"` cho thao tác phá hủy. Chỉ đóng trong `onSuccess`. Khi `dirty`/`pending`, dialog chặn rời route (`useBlocker`); `onSuccess` chạy lúc mutation còn `pending`, nên dialog **điều hướng trong `onSuccess`** (mở bản ghi mới, về bản ghi cha sau khi xóa) phải đặt `pageGuardsNavigation`, nếu không lệnh điều hướng bị bỏ và kết quả không hiện (ORG-UX-01) | các `Create*Dialog`, `workflow/DocActionDialog` |
| `Field` | Dòng nhãn/giá trị ở phần thông tin chung | `DocDetailView`, `GirDetailView` |
| `StatusChip`, `ApprovalStatusChip`, `ActiveChip` | Nhãn trạng thái theo tone của theme | danh sách/chi tiết |
| `ErrorAlert` | Hiển thị Problem Details (`errors.<code>` hoặc `detail`) | mọi nơi |
| `PageBreadcrumbs` | `Trang chủ / Nhóm / Trang / [Mã]`: mục có `to` là link, mục cuối là trang hiện tại; feature chỉ truyền route người dùng có quyền | `sales-contracts` |

Xác nhận dùng `FormDialog` hoặc `DocActionDialog`. `DataTable` và `DetailPageLayout` xử lý trạng thái tải. `DocumentEmptyState` phục vụ vùng chứng từ trống dạng gọn, như tab Hồ sơ của PR.

## 7. Quy ước Button / Link / vị trí thao tác

- **Button** = hành động (gọi API, mở dialog). **Link** (`@mui/material/Link`) = điều hướng sang chứng từ/trang khác (vd. số GR/HĐ trong truy vết lô, qua `NavContext`). Không dùng Link thay Button.
- Biến thể: hành động chính `variant="contained"` (một nút chính mỗi vùng); phụ `text` (mặc định) hoặc `outlined`; phá hủy/từ chối `color="error"`; điều kiện chưa đủ → `disabled`, không ẩn khi người dùng có quyền.
- Đang chạy: nút chính disabled bởi `pending` của mutation.
- Thao tác theo dòng trong bảng: danh mục/quản trị dùng `IconButton` + `Tooltip` + `aria-label` (kèm mã); **danh sách chứng từ** dùng menu `⋯` theo [COMMON-ROW-ACTION-001](#common-row-action-001); click thao tác không mở dòng. Mã chứng từ là Link thật (mở tab mới/copy URL được); click vùng còn lại của dòng hoặc Enter cũng mở chi tiết.
- Vị trí: dialog/form → footer căn phải (Hủy bỏ trước, hành động chính cuối). Trang chi tiết → theo [COMMON-DETAIL-PAGE-001](#common-detail-page-001): Back là mũi tên cạnh tiêu đề; **mọi thao tác lưu/thay đổi đối tượng nằm ở footer cố định** (`DetailPageLayout.footer`), không ở góc trên bên phải. Danh sách → thao tác chung ở header (`ListPageLayout.actions`); thao tác theo dòng ở cột cuối bảng (hoặc bấm dòng để mở).
- <a id="common-doc-footer-001"></a>**COMMON-DOC-FOOTER-001 — Footer chứng từ (BA PO6.2a, mở rộng COM3.2 BA-C3-01/02, thay mọi mô tả footer chứng từ khác):**
  - **Điều hướng (BA-C3-01):** Create/Edit luôn có **Hủy bỏ**; View luôn có **Quay lại**, kể cả khi không có action nghiệp vụ. Cả hai rời màn hình về cùng đích với Back cạnh tiêu đề (giữ tham số danh sách, COMMON-DOC-NAV-001) và đi qua dirty guard hiện có, kể cả khi đang sửa hồ sơ ở View. Back và breadcrumb giữ nguyên. Hủy bỏ/Quay lại là **điều hướng**, khác nghiệp vụ **Hủy chứng từ**.
  - **Thứ tự (BA-C3-02):** căn phải, bốn nhóm trái → phải: (1) Điều hướng: Hủy bỏ / Quay lại · (2) Rút/hủy: Hủy chứng từ → Thu hồi · (3) Soạn thảo: Sửa → Lưu → Gửi duyệt / Gửi xem xét / Chốt · (4) Workflow: Từ chối → Xem xét → Duyệt / Tiếp nhận → Xác nhận / Xác nhận hoàn thành. Action không áp dụng thì không render, thứ tự tương đối giữ nguyên; Lưu và Gửi duyệt luôn liền nhau khi cùng xuất hiện. Một hàng duy nhất, khoảng cách theo `Stack spacing={1}`, wrap khi thiếu chỗ.
  - **Nhãn Lưu (Pre-PROD UI-F02):** action lưu chứng từ ở footer của cả 7 chứng từ (HĐ, PR, PO, ĐNNK, PNK, ĐNXK, PXK) là **"Lưu"** (EN **"Save"**), một key i18n chung `doc.save` (cạnh `doc.submit`), `ActionButton action="save"` primary outlined. Không dùng "Lưu nháp" hay key riêng theo feature cho action này; trạng thái Nháp thể hiện ở chip trạng thái.
  - Component footer chỉ chịu trách nhiệm trình bày (thứ tự nhóm, căn lề, khoảng cách); feature quyết định nút nào render và trạng thái của nút. Không chứa logic nghiệp vụ, quyền hay điều phối workflow.
  - Hủy chứng từ: xác nhận và bắt buộc lý do (mọi chứng từ, gồm PR — BA-C3-07). Không có chức năng xóa chứng từ đã lưu. Hồ sơ ở Create/Edit lưu cùng chứng từ; ở View người đủ quyền lưu hồ sơ độc lập.
- <a id="common-action-style-001"></a>**COMMON-ACTION-STYLE-001 — Semantic action và nút chính (BA-C3-03, COM3.2).** Mức ưu tiên và mức rủi ro là hai khía cạnh độc lập; dùng `ActionButton` + màu theme MUI hiện có, không hardcode màu, không palette mới.

  | Nhóm | Action | Màu | Variant |
  |---|---|---|---|
  | Điều hướng | Hủy bỏ, Quay lại | Neutral | Outlined |
  | Thường | Lưu, Sửa | Primary | Outlined |
  | Cảnh báo | Thu hồi | Warning | Outlined |
  | Phá hủy | Hủy chứng từ, Từ chối | Error | Outlined |
  | Chính | Gửi duyệt, Gửi xem xét, Chốt | Primary | Contained |
  | Tiến trình workflow | Xem xét, Duyệt, Tiếp nhận, Xác nhận, Xác nhận hoàn thành | Primary | Contained khi là bước xử lý chính, ngược lại Outlined |

  - Mỗi footer **tối đa một** contained; được phép không có. Nút chính là bước tiến chính của workflow theo ngữ cảnh nghiệp vụ (Gửi duyệt ưu tiên hơn Lưu), feature khai báo rõ; **không** suy ra theo số lượng nút và không tự nâng Lưu, Sửa, Thu hồi, Hủy chứng từ, Quay lại thành contained khi là nút duy nhất.
  - Thu hồi (đảo ngược tiến trình) luôn có xác nhận; Hủy chứng từ xác nhận + lý do bắt buộc; các yêu cầu xác nhận/lý do khác theo Business Rules.
  - Cùng semantic trên List (`RowActionMenu`: Hủy chứng từ màu error, Thu hồi màu warning), Detail và dialog xác nhận (nút xác nhận mang màu của action), theo cách trình bày của từng Common component.
  - **Phạm vi (BA-C3-10):** Hủy bỏ neutral outlined áp cho mọi consumer `ActionButton` (gồm dialog/form Admin, Danh mục) — chỉ đổi màu, không đổi behavior/layout/nút chính. Quy tắc Lưu outlined và tối đa một contained chỉ bắt buộc ở Document Footer; dialog/form khác giữ nguyên.
- <a id="common-action-avail-001"></a>**COMMON-ACTION-AVAIL-001 — Action availability (BA-C3-04, COM3.2).** Backend là nguồn xác định availability nghiệp vụ; frontend không tự tính lại khi backend đã cung cấp cờ.

  | Điều kiện | List | Detail |
  |---|---|---|
  | Thiếu quyền/scope hoặc không được phân công | Ẩn | Ẩn |
  | Không áp dụng theo trạng thái hiện tại | Ẩn | Ẩn |
  | Phù hợp nhưng bị ràng buộc nghiệp vụ chặn | Ẩn | **Disabled + lý do** (lý do do backend trả) |
  | Hợp lệ | Hiện | Hiện, enabled |
  | Dữ liệu form chưa hợp lệ | — | Cho bấm và validate (FE-VALIDATION-001) |

  - Cờ List và Detail của cùng action dùng chung một biểu thức/hàm nghiệp vụ ở backend (cùng tham số trạng thái, người lập, scope, chứng từ con). Backend vẫn kiểm lại quyền, phân công, trạng thái và điều kiện nghiệp vụ khi thực hiện.
  - Chỉ bổ sung lý do chặn cho action thực sự có ràng buộc nghiệp vụ (vd. HĐ `cancelBlockedReason`); không mở rộng API ngoài nhu cầu.
  - Không disable Lưu/Gửi duyệt chỉ vì dữ liệu form chưa hợp lệ; request đang xử lý và Lưu khi Edit chưa đổi vẫn disabled (FE-VALIDATION-001).
- <a id="common-doc-save-001"></a>**COMMON-DOC-SAVE-001 — Lưu chứng từ và dirty state (BA INV2.7 GR14):**
  - **Lưu** ghi đầy đủ mọi thông tin hợp lệ được phép sửa trên form, không phân biệt tab: thông tin chung, hàng hóa, chi tiết nghiệp vụ, hồ sơ và **người xử lý dự kiến** (người xem xét/duyệt/tiếp nhận). Create và Edit cùng semantics; Lưu là một giao dịch.
  - Người xử lý không bắt buộc khi Lưu Nháp: lưu được khi chưa chọn, chọn một phần hoặc đủ; được chọn, đổi, xóa khi chứng từ còn sửa được. Người được chọn phải là ứng viên hợp lệ tại thời điểm lưu (chỉ kiểm giá trị thay đổi). Mở lại Nháp khôi phục đúng giá trị đã lưu.
  - Lưu Nháp không khởi tạo workflow, không kích hoạt bước, không gửi thông báo/task.
  - **Gửi duyệt/Gửi xem xét** lưu thay đổi chưa lưu rồi kiểm tra lại đầy đủ điều kiện, người xử lý hợp lệ và khởi tạo workflow, trong cùng một giao dịch.
  - **Dirty state** ghi nhận mọi thay đổi có thể lưu, kể cả chỉ đổi hoặc xóa người xử lý; nút Lưu enable theo dirty state; chuyển tab không mất dữ liệu đang sửa; sau Lưu thành công dirty state đồng bộ lại theo dữ liệu đã lưu; Hủy bỏ/rời form khi dirty dùng Common dirty guard.
  - *[HT INV2.7]* PR (`draft_approver_id/draft_receiver_id`, mẫu tham chiếu), HĐ (PM/Sales lưu cùng form), PNK (`draft_reviewer_id/draft_approver_id`). *B23:* PO và ĐNNK lưu người duyệt dự kiến trên header. Edit khôi phục lựa chọn, Lưu bật khi form hoặc hồ sơ có thay đổi. View tách người dự kiến của Nháp khỏi người đang nhận việc.
- Hiển thị thao tác theo quyền + trạng thái + vai trò (người tạo/người duyệt) theo cờ backend ([COMMON-ACTION-AVAIL-001](#common-action-avail-001)); server kiểm tra lại.

## 8. Test

- Test hành vi người dùng qua Testing Library, tìm theo role/label tiếng Việt (ngôn ngữ mặc định).
- Gọi API giả bằng `mockApi({ '/path': json })`; kiểm tra body POST/PATCH trả về từ `mockApi`.
- Test feature đặt cạnh feature; helper chung trong `src/test/helpers`; không lặp setup i18n/cleanup (đã có `test/setup.ts`).
- Unit test không thay thế kiểm tra trình duyệt khi luồng chứng từ đổi hành vi hoặc layout; mức kiểm chứng theo [VERIFY-001](../../AGENTS.md#verify-001) và UI-EVIDENCE-001.

## 9. Sidebar

- Nhóm cha (icon nghiệp vụ) → trang con (icon nhỏ) theo `NAV`; chỉ hiện con có quyền VIEW, nhóm không còn con thì ẩn.
- Mặc định mọi nhóm mở; người dùng thu gọn từng nhóm, lựa chọn lưu ở `localStorage` (`mini-erp.nav.collapsed`, lỗi storage → mặc định mở). Vào trang thuộc nhóm đang thu gọn → nhóm tự mở. Nhóm chứa trang hiện tại có màu nhấn.

## 10. Design system ("Hồ sơ chứng từ", PR #17)

Toàn bộ token và quy tắc component nằm trong `config/theme.ts` (MUI theme); feature không đặt cứng màu hay kích thước.

**Padding của Common Input outlined.** Ô một dòng tiêu chuẩn đặt padding `9.5px 12px` trên input. Textarea đặt cùng padding trên wrapper, giữ padding của textarea hiển thị và textarea đo chiều cao ở `0`. Với start/end adornment, wrapper giữ lề ngoài ở phía có adornment, còn `InputAdornment` tạo khoảng cách tới nội dung. Input bỏ padding ở phía có adornment và giữ lề chuẩn ở phía còn lại. FilterToolbar và form compact áp dụng chiều cao theo quy chuẩn tương ứng.

**Common Autocomplete outlined.** Wrapper giữ lề trái `12px`. Ô nhập và chip đầu tiên (khi chip đứng đầu wrapper) bắt đầu tại lề này. Với icon tìm kiếm, icon nằm tại lề `12px` và `InputAdornment` tạo khoảng cách tới nội dung. Giữ padding dọc và phần chừa bên phải cho nút xóa, nút xổ xuống theo kích cỡ và biến thể Autocomplete.

| Nhóm | Quy tắc |
|---|---|
| Màu | Primary `#1F5FC4` (hover `#184DA3`, nền nhạt `#EAF1FC`); nền trang `#F5F7FA`; bề mặt trắng; chữ `#18222F` / `#5A6878`; viền `#DCE2E9`. Trạng thái giữ nghĩa qua `statusTones` (Nháp xám, Chờ vàng, Đã chốt/duyệt xanh lá, Từ chối đỏ, Đã hủy xám nhạt). |
| Chữ | Be Vietnam Pro tự host (`@fontsource`, không gọi CDN). Tiêu đề trang 22/600, tiêu đề vùng 16/600, nội dung và bảng 14px, nhãn 13px màu phụ. |
| Nút | Contained: một nút chính mỗi vùng. Outlined: phụ. Text: hủy, điều hướng. Màu đỏ: thao tác phá hủy, luôn có xác nhận. Cao 36px (pointer thô: 44px), bo 6px. |
| Form | Nhãn luôn nằm trên ô (không nổi trong viền), ô cao 40px, khoảng cách bội số 8. Thanh lọc không có nhãn trên: giá trị rỗng ghi "Tất cả …", tên trường là `aria-label`. |
| Bảng | DataGrid dòng 44px, header 40px, chữ 14px; số căn phải; ngày trong danh sách `dd/MM/yyyy`, giờ đầy đủ ở tooltip; phân trang tiếng Việt ("1–3 trên 3"). |
| Thao tác theo dòng | Mỗi dòng đúng một menu `⋯` (`MoreHoriz`) trong ô cố định, căn phải. Menu **chỉ liệt kê thao tác chạy được ngay**: không có quyền, hoặc trạng thái/điều kiện chưa cho phép (cùng điều kiện server) → ẩn, không hiện mờ. Lý do chưa đủ điều kiện (vd. chưa thể Chốt) do trang chi tiết giải thích. Danh sách chứng từ: [COMMON-ROW-ACTION-001](#common-row-action-001). DataGrid tắt menu cột (`disableColumnMenu`). |
| Chi tiết chứng từ | Tiêu đề là mã chứng từ, chip trạng thái ngay cạnh, phụ đề là loại chứng từ. Header không chứa nút thao tác. Mọi thao tác nằm ở `DetailPageLayout.footer`, thứ tự và kiểu nút theo [COMMON-DOC-FOOTER-001](#common-doc-footer-001). Không có thao tác nào thì không hiện footer. |
| Layout và cuộn | `AppShell` cao đúng `100dvh` nên document không bao giờ cuộn. Topbar cố định; sidebar cuộn riêng; `[data-main-scroll]` là vùng cuộn dọc duy nhất của nội dung. `DetailPageLayout` lấp đầy vùng đó, footer `sticky` ở đáy (nằm trong luồng trang nên không che dòng cuối). Bảng rộng cuộn ngang trong khung bảng: `DataTable` luôn dùng thanh cuộn ngang cổ điển 12px (`documentScrollbar`, không phụ thuộc scrollbar overlay của hệ điều hành), chỉ xuất hiện khi tổng chiều rộng cột vượt khung; feature không tự style scrollbar (INV2.7 UI01). Bảng ít dòng không có vùng cuộn riêng (DataGrid `autoHeight`). Menu, select, dialog render qua portal nên không bị overflow cắt. |
| Dialog | Tiêu đề + X, một dòng `description`, footer có đường kẻ, Hủy bỏ + nút chính căn phải. Trường văn bản chiếm cả hàng; cặp giá trị đọc cùng nhau (Số lượng + ĐVT) chung một hàng. |

## 11. Quy chuẩn bố cục và cuộn (mọi chứng từ: HĐ, PR, PO, PNK, PXK, chứng từ sau này)

**Hai chế độ**, chuyển bằng một media query duy nhất `fillMedia` (`config/theme.ts`: rộng ≥ 600px và cao ≥ 700px):

| | Màn đủ lớn (fill) | Màn thấp hoặc điện thoại |
|---|---|---|
| Trang đánh dấu `data-fill-page` | Cao đúng vùng main; tiêu đề, bộ lọc, thông tin chung, tabs, footer đứng yên | Cao theo nội dung; vùng main cuộn cả trang |
| Vùng dữ liệu `data-fill-grow` | Chiều cao tự nhiên khi ít dòng; co lại và **cuộn bên trong** khi nhiều dòng; header cột dính | Cao theo nội dung, không cuộn lồng nhau |
| Cuộn ngang | Luôn bên trong khung bảng | Như bên trái |

**Dùng thế nào** (không viết CSS cuộn trong feature):
- **List page:** `<ListPageLayout fill>` + `<DataTable fill>`. DataGrid cuộn dòng bên trong, thanh phân trang luôn nhìn thấy. Bảng ít dòng không có vùng cuộn thừa.
- **Detail page:** `DetailPageLayout` luôn là fill page. Tab dạng bảng (hàng hóa, vật tư, serial…) đặt bảng trong `<ScrollTable label minWidth>` (MUI Table, `stickyHeader`) ngay trong nội dung tab của `DetailTabs`; các phần khác của tab (thanh công cụ, ghi chú) tự đứng yên.
- **Chuỗi flex:** `AppShell` (`:has([data-fill-page])`) → trang (`data-fill-page`) → `DetailTabs`/`DataTable` (`data-fill-grow`) → `ScrollTable` (`data-fill-grow`). Mỗi cấp chỉ cho phần tử `data-fill-grow` co lại; phần còn lại `flexShrink: 0`. Không đặt cứng chiều cao bảng.
- **Tab có bảng phân bổ (PXK, Pre-PROD UI-F01):** trang dùng `naturalFlow` vì bảng hàng hóa nằm dưới tabs chỉ bật fill ở tab có bảng lớn (`naturalFlow={tab !== 'details'}`); trong tab đó workspace và từng cột là `data-fill-grow` (`fillColumn`), bảng dùng `DataTable fill`. Ít dòng: cao theo nội dung; nhiều dòng: cuộn trong bảng, phân trang luôn nhìn thấy trên footer.
- **Footer quyết định** (`DetailPageLayout.footer`): cao tối thiểu `tokens.bottomBar` (61px), nội dung căn giữa theo chiều dọc (không đệm dọc cố định: nút cao 36.5px sẽ đẩy footer lên 61.5px, PROD5.3 UI-F04), cùng token với thanh thu gọn sidebar nên hai đường viền trên luôn cùng cao độ; ở đáy vùng main, nằm trong luồng trang nên không che dòng cuối.
- Menu, select, dialog render qua portal nên không bị `overflow` cắt.

<a id="common-list-003"></a>**Danh sách phân trang phía server — COMMON-LIST-003 (COM2.3, BA COM2.2)** (mẫu: `PoList`, `GoodsIssuesPage`, `InventoryList`):
- **Server bắt buộc:** List chứng từ tìm kiếm, lọc, sort, phân trang và đếm tổng ở server; API áp quyền và data scope **trước** COUNT, validate trường sort và cỡ trang, thứ tự ổn định giữa các trang (tiêu chí phụ ID giảm dần). Không tải toàn bộ danh sách về frontend rồi lọc.
- **Hook chung `useListParams`** (`shared/utils/list-params.ts`) là nguồn duy nhất của trạng thái list trên URL; feature không tự quản `useSearchParams` cho list. Hook cấp: `get(key, allowed?)` (giá trị ngoài `allowed` đọc như rỗng), `filter`, `onPage`, `onSort` + `sortModel` ổn định tham chiếu (tùy chọn `sorts`, `defaultSort`), `paginationModel`, `search`/`setSearch`/`applied`/`searching` (debounce 300 ms, chống ghi đè bộ lọc vừa xóa), `filtered` (có điều kiện ngoài `page`/`size` và khóa ngữ cảnh), `refresh(refetch, context?)` (Làm mới).
- **Tham số URL chuẩn:** `q`, `page` (từ 1), `size` (25/50/100, mặc định 25 không ghi), `sort`, `dir` (`asc`/`desc`); bộ lọc theo tên trường API. Không alias tham số cũ (BA-Q2). Tham số ngữ cảnh (`eligibleFor`, `warehouseId`/`productId`/`lotId`/`serialId` của drill-down, `view`) giữ nguyên tên.
- **Lịch sử:** áp dụng tìm kiếm, lọc, sort, trang = `push` (Back/Forward khôi phục trạng thái đã áp dụng; ô tìm theo URL); không tạo mục theo từng ký tự. Làm mới = `replace`. Đổi lọc, từ khóa, sort hoặc cỡ trang → trang 1.
- **Tham số không hợp lệ:** giá trị enum/ID ngoài tập hợp lệ đọc như rỗng (control hiển thị "Tất cả", không gửi lên server), không tự ghi lại URL; `page`/`size` sai về mặc định. ID hợp lệ về dạng nhưng không còn trong lựa chọn hiển thị "—".
- **Ba loại điều kiện:** (1) mặc định — không nằm trên URL; (2) người dùng chọn — control hiển thị, Làm mới xóa; (3) ngữ cảnh điều hướng — hiển thị rõ (chip, checkbox) và xóa được từng cái. Làm mới giữ (3) chỉ ở màn drill-down đã nghiệm thu (Inventory: view, PN, Lô); `eligibleFor` bị Làm mới xóa (COMMON-LIST-SOURCE-001).
- **Reload / Làm mới / background refetch:** reload khôi phục từ URL; Làm mới đặt lại điều kiện (2) và tải lại đúng một lần (đã mặc định → `refetch`, ngược lại đổi URL tự tải); refetch nền (invalidate sau thao tác) giữ nguyên trạng thái list.
- **Empty state:** `filtered` → `common.emptyFiltered` (hoặc câu riêng của module/`eligibleFor`); chưa có dữ liệu → hint của module.
- List → Detail → Back: link Detail mang `?params` hiện tại; breadcrumb/Back của Detail trở về đúng URL list.
- *[HT COM2.3]* Consumer `useListParams`: HĐ, PR, PO, ĐNNK, PNK, ĐNXK, PXK, Tồn hiện tại, Lịch sử giao dịch. Danh mục/Admin còn URL riêng (deferred, COM2.1 §7).
- `sortModel`/`paginationModel` truyền cho DataGrid phải **ổn định tham chiếu** (lấy từ hook). Một object mới mỗi lần render bị grid coi là sort vừa đổi, và grid tự quay về trang 1 (đây là lỗi pagination đã sửa ở PR #17).
- Query key chứa toàn bộ tham số; `placeholderData: keepPreviousData`. Phản hồi về trễ của tham số cũ chỉ ghi vào cache của key cũ, không đè dữ liệu đang hiển thị.
- `DataTable`: `loading = isFetching || isPlaceholderData` → lớp mờ + spinner phủ vùng dòng, dữ liệu cũ vẫn ở dưới, không hiện empty state; phân trang bị khóa và vẫn mô tả dữ liệu đang hiển thị cho tới khi trang mới về. `error` → xóa dòng, thông báo không tải được, giữ trang và tổng số (không tự nhảy về trang 1); trang hiển thị chi tiết lỗi qua `ErrorAlert`.

<a id="common-row-action-001"></a>**COMMON-ROW-ACTION-001 — Menu thao tác dòng của danh sách chứng từ (BA INV2.7, 11/12/2026).** Component `RowActionMenu` (`shared/components`); không registry/metadata engine, không bulk action.
- Cột `actions` "Thao tác" cuối bảng, rộng cố định 72px, căn giữa, không sort, **luôn hiển thị** (kể cả khi chỉ có Xem chi tiết), sticky phải bằng class `common-grid-actions` do `DataTable` gắn (giữ thêm class của caller); cuộn ngang tới cuối vẫn xem đủ mọi cột. Mỗi bảng chỉ một cột sticky phải.
- Nút `IconButton` `MoreHoriz`, tooltip "Thao tác", `aria-label` "Thao tác {mã chứng từ}"; Enter/Space mở menu, mũi tên di chuyển, Esc đóng và trả focus về nút; click/phím trong ô không kích hoạt điều hướng của dòng.
- Thứ tự nhóm: (1) **Xem chi tiết** luôn đầu (cùng URL với link mã chứng từ, giữ tham số danh sách); (2) **Tạo chứng từ kế tiếp** ("Tạo …", không dùng "Lập …"); (3) **Thu hồi**, **Hủy chứng từ** (Hủy màu `error`, Thu hồi màu `warning` — COMMON-ACTION-STYLE-001). Thứ tự Thu hồi → Hủy chứng từ trong menu là có chủ đích (BA-C3-11: menu dọc theo rủi ro tăng dần, Hủy cuối), khác footer (Hủy chứng từ → Thu hồi). Divider chỉ giữa hai nhóm cùng có mục; không divider đầu, cuối hoặc liền nhau. Mã chứng từ vẫn là Link.
- Chỉ hiện action khả dụng theo cờ của API danh sách (cùng quy tắc với Detail); không hiện disabled vì thiếu quyền/điều kiện. **Không** đưa ra List: Gửi duyệt, Phê duyệt, Từ chối, Xem xét, Xác nhận hoàn tất, Giao lại, Khai báo chi tiết, Ghi chú; không có Chỉnh sửa riêng (Detail tự chọn Edit/View). Tạo chứng từ kế tiếp chỉ ở List của chứng từ nguồn, không thêm vào Detail.
- Thu hồi/Hủy mở `DocActionDialog` như Detail (xác nhận, lý do bắt buộc theo nghiệp vụ hiện hành) với ActionContext (`version`, `round`, `step`) **của dòng người dùng đã xem**; không tự lấy context mới rồi thử lại. Nút xác nhận khóa khi đang gửi. Lỗi (409 stale, điều kiện đổi, chứng từ con) → `ActionResultDialog` + làm mới danh sách để người dùng quyết định lại. Thành công → `ActionResultDialog` kết quả + làm mới danh sách. URL (lọc, trang) giữ nguyên.
- Action Tạo chứng từ tiếp theo (Tạo ĐNNK, Tạo PNK) chỉ **mở form Create** kế thừa nguồn, không ghi DB; chứng từ được tạo khi Lưu/Gửi ở footer Common (GR-CREATE-01).
- **Thứ tự cột Document List (BA INV2.7 BD01):** mã chứng từ rồi trạng thái chính ở đầu bảng; trạng thái nghiệp vụ bổ sung (vd. Tình trạng nhập kho) đặt cạnh trạng thái chính khi phù hợp; thứ tự do từng list khai báo, `DataTable` không áp thứ tự. Danh sách rỗng do tìm kiếm/bộ lọc dùng `common.emptyFiltered` (không gợi ý tạo mới); lọc đủ điều kiện có câu riêng. *[HT INV2.7]* List PO, List ĐNNK.
- Mỗi loại chứng từ có tập action riêng; Common chuẩn hóa tương tác, không ép cùng tập action. *[HT INV2.7]* List PO, List ĐNNK, List PNK (Xem chi tiết, Thu hồi, Hủy chứng từ; Xem xét/Phê duyệt chỉ ở Detail — BA01). *COM3.2–COM3.3 (BA-C3-06/08/09):* List HĐ (Xem chi tiết · Tạo ĐNXK theo `canCreateGir` = HĐ ACTIVE ∧ quyền + scope ∧ còn dòng PR đủ điều kiện tạo ĐNXK, BA-C3-09 · Hủy chứng từ theo `canCancel`; **không** Chốt HĐ trên List vì cần validation toàn chứng từ), List PR và List PXK (Xem chi tiết · Thu hồi · Hủy chứng từ theo cờ backend, dùng chung `useListLeaveAction`). HĐ/PR: cột Mã → Trạng thái ở đầu bảng, bỏ sticky cột Trạng thái HĐ, cột Thao tác luôn hiển thị và sticky cuối bảng.

<a id="common-list-source-001"></a>**COMMON-LIST-SOURCE-001 — Chọn chứng từ nguồn bằng List của chứng từ nguồn (BA INV2.7, thay Source Page).** Không có Source Page, Source Mode, breadcrumb hay Back riêng.
- Nút **Tạo {đích}** ở List đích điều hướng tới List nguồn với `eligibleFor=<ĐÍCH>`; ẩn khi thiếu quyền tạo đích **hoặc** quyền xem nguồn (không tự cấp quyền xem nguồn).
- `eligibleFor` là bộ lọc hiển thị trên thanh lọc (ô chọn "Đủ điều kiện", chọn/bỏ được, `push`; Làm mới bỏ lọc). Action Tạo {đích} ở menu dòng hiện theo cờ `canCreate<Đích>` từng dòng, **độc lập với bộ lọc**: tạo được từ List thông thường.
- Backend: một biểu thức điều kiện cho mỗi cặp nguồn → đích, dùng chung cho bộ lọc, cờ và validation khi tạo; cờ tính trong query danh sách (không N+1). Tạo vẫn kiểm lại quyền, scope, trạng thái trong transaction.
- Áp dụng: PO → ĐNNK (`eligibleFor=GRR`, `canCreateGrr`), ĐNNK → PNK (`eligibleFor=GR`, `canCreateGr`). HĐ → PR **không** áp dụng (PR là thông tin nghiệp vụ bổ sung của HĐ; Tạo PR giữ ở tab PR của Detail HĐ). Tạo PO giữ luồng Nhu cầu mua.

**Thanh bộ lọc** (mọi màn danh sách có bộ lọc; dùng `FilterToolbar` trong `shared/components`, feature chỉ đưa các ô tìm kiếm/lọc vào) — quyết định BA OA1.3 thay "Xóa bộ lọc" bằng **"Làm mới"**:
- Nút **"Làm mới"** (outlined primary, icon Refresh + chữ, cao 36px) nằm **ngay sau ô lọc cuối cùng**, đúng vị trí cũ của "Xóa bộ lọc", cùng `gap` với các ô lọc; **không** dùng spacer hay `margin-left: auto`. Thiếu chiều ngang thì nút xuống dòng như một ô lọc. Mỗi thanh chỉ có **một** nút Làm mới, không có Xóa bộ lọc.
- Luôn khả dụng, kể cả khi chưa áp dụng bộ lọc; chỉ disabled khi đang làm mới (hoặc lần tải đầu đang chạy).
- Bấm: đặt lại từ khóa, mọi bộ lọc và sort về mặc định, quay về trang đầu, **giữ số hàng mỗi trang** (và ngữ cảnh drill-down theo COMMON-LIST-003), rồi truy vấn lại server đúng một lần. `FilterToolbar` dựng lại các control khi Làm mới, nên text đang gõ dở (ví dụ ngày chưa hợp lệ) cũng bị xóa; feature không dùng `key` riêng để reset. Bảng dùng loading chuẩn ở trên, không giật.
- **Label (BA-Q3, COM2.2):** mọi control có nhãn **phía trên** ô (như Common Form: Search, Select, Autocomplete, DatePicker); không floating label, không select chỉ có chữ "Tất cả …" thay nhãn. Checkbox/switch nhãn bên cạnh, bọc `FilterToolbarItem`. Select dùng "Tất cả" cho giá trị rỗng.
- **Thứ tự và độ rộng:** Tìm kiếm → bộ lọc chính (trạng thái, kho, đối tác) → khoảng ngày → toggle → Làm mới. Nút Tạo ở `ListPageLayout.actions`. Độ rộng theo nội dung và mức quan trọng (định hướng): Search co giãn `1 1 240px`, tối đa 360px; select enum 150–170px; kho/đối tác 190–220px; ngày 155–165px. Mục tiêu ≤ 2 hàng control ở 1366×768 (không tính hàng label); không cắt chữ để đạt mục tiêu.
- **Bộ lọc trạng thái (COM2.3 UAT-F01):** bộ lọc Trạng thái và các bộ lọc trạng thái/tiến độ nghiệp vụ có badge trong DataTable (vd. Tình trạng nhập kho của PO, Tiến độ xuất của ĐNXK) dùng `StatusFilterSelect` với `renderStatus` = đúng chip của cột tương ứng (`ApprovalStatusChip`, `ScStatusChip`, `ReceiptStatusChip`, `ExecutionChip`); giá trị đã chọn và mọi option hiển thị badge, "Tất cả" là chữ thường. Không tạo mapping màu riêng cho filter. Filter thường (phân loại, kho, nhà cung cấp…) giữ `TextField select`. Mẫu: PR, PO, ĐNXK.
- **Nhóm thị giác (COM2.3 F02):** control đọc cùng nhau (Từ ngày + Đến ngày, các toggle cùng loại) đặt cạnh nhau và wrap như **một khối**: khoảng ngày bọc `FilterToolbarGroup`, toggle bọc chung một `FilterToolbarItem`. Không để một nửa khoảng ngày sang hàng khác. Mẫu: HĐ, PR, PO.
- **Bộ lọc mở rộng và chip (BA-Q4, tùy chọn):** chỉ khi list có nhiều bộ lọc ít dùng. Nút "Bộ lọc khác (N)" (`aria-expanded`) trong toolbar; vùng mở rộng ngay dưới toolbar; khi thu gọn, mỗi bộ lọc đang áp dụng hiện chip xóa được. Bộ lọc ngữ cảnh điều hướng hiện chip `Nhãn · giá trị` có nút xóa. Mẫu: `InventoryList` (Theo lô).

**Trạng thái áp dụng (COM2.3, BA-Q5):** List chứng từ độc lập dùng `ListPageLayout fill` + `DataTable fill`, không `maxHeight` cố định: HĐ, PR, PO, ĐNNK, PNK, ĐNXK, PXK, Tồn hiện tại, Lịch sử giao dịch. Không áp máy móc cho bảng trong Detail, dialog, dashboard hoặc vùng nhiều bảng.

## Chuẩn UAT cho Đề nghị mua hàng

- Header có mũi tên về danh sách, loại chứng từ, mã, tên và trạng thái. Footer sticky chỉ chứa action nghiệp vụ. Primary solid theo theme xanh, icon + text và ngoài cùng phải; secondary outlined; destructive outlined đỏ. Action theo dòng có thể icon-only kèm tooltip. Giữ Be Vietnam Pro và primary #1F5FC4.
- Dialog dùng tiêu đề Xác nhận [hành động], nêu loại/mã chứng từ, hậu quả và lý do theo action. Nút Hủy bỏ outlined, nút xác nhận gọi tên hành động. Chặn gửi lặp khi đang xử lý. Duyệt PR chuyển sang Chờ tiếp nhận. Popup kết quả dùng check xanh tự đóng khoảng 3 giây hoặc X đỏ và nút Đã hiểu. Lỗi validation nằm inline và focus field lỗi đầu tiên.
- Stepper dưới header. Check xanh cho bước hoàn tất, ba chấm xanh cho bước đang chờ, vòng xám rỗng cho bước tương lai và X đỏ đúng bước từ chối. Giữ check ở bước hoàn tất trước đó. Hiển thị vòng hiện tại, xem lý do trong card hoặc lịch sử.
- Tabs theo thứ tự Thông tin chung, Hồ sơ, Người phê duyệt, Ghi chú, Lịch sử. Bảng hàng hóa nằm phía dưới nội dung tab. Xem lý do bằng dialog readonly. Nút Phân công lại nằm tại card đang chờ nếu đủ quyền.
- Notes mới nhất trước và có tải thêm, composer phía trên trong chuẩn UI mục tiêu. Ô nhập ghi chú (PR/PO/ĐNNK/PNK `PrNotes`, HĐ `ScRecords`) là multiline `minRows=3`, `maxRows=6`, tự giãn theo nội dung rồi cuộn trong ô; padding theo theme (root 9.5/12px, textarea 0, không double padding B27) (UAT-05). Hiển thị tác giả, thời gian, wrap nội dung. History mới nhất trước, có thời gian, vòng, hành động, người thực hiện, trạng thái sau và chi tiết read-only.
- Chuông phân biệt yêu cầu phê duyệt/tiếp nhận với sự kiện đã phê duyệt, từ chối, tiếp nhận, thu hồi hoặc phân công lại.
- Cảnh báo dữ liệu chưa lưu khi rời trang, ưu tiên giữ search, filter và paging khi trở về danh sách. Mở rộng nghiệp vụ dòng hàng thuộc PR #19. Import/Export/In theo mẫu thuộc backlog.

**COMMON-DOC-PAGE-001, COMMON-DOC-LAYOUT-001.** PR dùng chung DetailPageLayout cho Tạo, Sửa và Xem. Nháp hoặc Bị từ chối của người tạo có quyền sửa mở thẳng chế độ Sửa. Header có lối quay về danh sách. Footer dành cho thao tác nghiệp vụ theo [COMMON-DOC-FOOTER-001](#common-doc-footer-001) và footer vẫn chiếm diện tích trong luồng bố cục.

**COMMON-DOC-FORM-001.** DocumentFormGrid có 12 cột, khoảng cách ngang 16px và dọc 12px. Trường ngắn dùng 2–3 cột, trung bình 4–6 cột, dài 6–12 cột. Màn hình hẹp xếp một trường mỗi hàng. Label semibold nằm trên input cao khoảng 36–40px. Textarea mặc định hai dòng và tự giãn. Đặt trường bắt buộc lên trước và dùng cùng bố cục cho Tạo, Sửa, Xem.

**COMMON-DOC-TABS-001.** Tạo chỉ hiện ba tab đầu. Hồ sơ dùng DocumentEmptyState với icon và nhãn Chưa có hồ sơ khi danh sách trống. ScrollTable giữ header khi cuộn dọc, hỗ trợ cuộn ngang, giới hạn chiều cao theo viewport và giữ toolbar cùng tổng số dòng ngoài vùng cuộn. Chế độ Tạo/Sửa luôn hiển thị nút Thêm hàng hóa và nêu lý do khi nút bị khóa. Popup thêm, sửa, xóa cập nhật state cục bộ. **Không lặp tiêu đề tab (INV4):** khi tên tab đã mô tả đủ nội dung, panel không đặt lại tiêu đề trùng tên tab; phần đầu panel chỉ chứa thông tin hoặc thao tác thật sự (toolbar tóm tắt, bộ lọc).

**COMMON-WORKFLOW-CARD-001.** Stepper dùng chung một kích thước cho mọi chứng từ (PR, PO, ĐNNK, PNK; HĐ chưa có stepper): vòng 30×30px, icon 18px, đường nối 2px cách vòng 5px, nhãn 13px cách vòng 4px, vùng stepper cao tối thiểu 54px. Không có biến thể compact theo màn hình. Tạo mới và Nháp đều hiển thị ba chấm trắng trên nền #1F5FC4 ở bước Khởi tạo. Gửi duyệt thành công chuyển bước Khởi tạo sang dấu check trên nền #2E7D32. Bước tương lai có viền xám và bước từ chối dùng dấu X trên nền #D32F2F. Card chia đều chiều rộng; trạng thái bước nằm cùng hàng tiêu đề bước, căn phải, giống nhau ở mọi card (UAT-03); một divider mảnh (`divider`) tách hàng tiêu đề/trạng thái với phần thông tin. Trường người thực hiện (Người tạo/Người duyệt/Người xem xét/Người tiếp nhận/Người xác nhận, `WorkflowCardField person`) xếp nhãn 13px trên một dòng và tên 15px semibold ở dòng dưới; các trường khác (Vai trò, Luồng xử lý, Ngày tạo/Ngày xử lý) đặt "nhãn: giá trị" cùng dòng, cột nhãn rộng tối thiểu 84px để giá trị thẳng hàng. Dropdown chọn người nằm đúng card khi có quyền sửa. Nút thao tác của bước (Xem lý do, Phân công lại) nằm ở chân card, căn phải. Vai trò lấy từ ứng viên hoặc snapshot của bước xử lý. Chuỗi dài hiển thị một dòng với tooltip chỉ khi bị cắt. Action footer căn phải, nút 32px và chỉ chiếm chỗ khi hàng card có thao tác.

**Common Status Badge.** Header PR dùng StatusChip nổi bật cao 30px, chữ 14px semibold. Card workflow và bảng dùng biến thể compact với màu trạng thái từ theme.

**Notification Scroll.** Menu có header ghim phía trên, chiều cao tối đa 66% viewport và cuộn nội bộ. Nhãn phân biệt tác vụ cần xử lý với tác vụ đã kết thúc.

**COMMON-DOC-NAV-001, DOC-LINE-001, FE-VALIDATION-001.** Giữ tham số danh sách khi đi và quay lại. Cảnh báo khi rời trang có thay đổi. State sống ở editor nên chuyển tab và lỗi API giữ nội dung nhập. Lưu nháp và Gửi duyệt đều cần ít nhất một dòng hợp lệ. Gửi duyệt cần thêm ứng viên hợp lệ. Hiển thị validation cạnh trường và đánh dấu tab lỗi.

**HĐ bán · Phase 5.2.3.** Áp dụng COMMON-DOC-PAGE-001 cho Full Page Create/Edit/View, với ngoại lệ DOC-LINE-001 cho Lưu nháp HĐ trống theo Business Rules §9.1. Common Document Form 12 cột và grid inline dùng state cấp editor. Lỗi ở tab khác thì mở tab và focus trường đầu tiên. Chỉ bypass Dirty Guard sau khi máy chủ xác nhận lưu và form đã được đánh dấu sạch. Dùng Action Result và COMMON-BUTTON-001 cho các thao tác nghiệp vụ.

**HĐ bán · OA6.5b (đã triển khai).** `ScEditor` là một trang cho Create (`/sales-contracts/new`), Edit (DRAFT có quyền) và View. Tabs Thông tin chung / Hàng hóa / PR / Ghi chú / Lịch sử, Create chỉ hai tab đầu; mọi tab dùng chung state editor. Chuyển tab không phải điều hướng (tab chỉ ghi vào URL bằng `history.replaceState`), nên Dirty Guard không hỏi khi đổi tab. Form 12 cột: Mã HĐ 2 · Số HĐ 3 · Tên 7 / Khách hàng 6 · Ngày HĐ 3 · Ngày giao 3 / Sales 4 · PM 4 · Đơn vị 4 / Diễn giải 7 · File 5 (Sales và PM cùng hàng trách nhiệm). PM theo `ASSIGN_PM`; thay PM đã lưu hiện ô lý do; ACTIVE có Phân công lại cạnh trường PM. File một ô (`FileAttachmentCell`, staging Common). Grid `ScLineGrid` nhập trực tiếp (STT, mã, tên, mô tả, số lượng, ĐVT, ghi chú, thao tác), kính lúp mở `ProductPicker single` chỉ điền nhanh và hỏi trước khi ghi đè. `fieldIssue` của API mở tab và focus trường/ô lỗi. Create giữ request key khi retry cùng payload. Người tạo/Cập nhật lần cuối nằm ở tab Lịch sử (P7). Tạo PR từ tab PR mở trang tạo PR với HĐ điền sẵn và khóa.

**COMMON ProductPicker single.** `single` cho chọn một mã, chọn mã khác thay thế và không có checkbox cả trang; mặc định multi-select của PR giữ nguyên.

Common Product Picker dùng chung API server-side cho hai tab mã chính/mã tạm. PR giữ multi-select; HĐ dùng single-select để điền snapshot. Inline grid giữ chỗ adornment cuối ô mã cho kính lúp và cảnh báo trùng, tooltip hỗ trợ bàn phím. Dùng Common Document Form để cân bằng padding multiline và chiều cao mặc định của diễn giải với Common File Attachment Cell. File HĐ là một ô trong Thông tin chung; trạng thái upload tạm và chính thức theo [roadmap File Attachment](DOCUMENT-DOSSIER-ORGANIZATION-ROADMAP.md).

**UI-15, UI-EVIDENCE-001.** Popup kết quả dùng chung chiều rộng 460px, chiều cao tối thiểu 260px và icon 64px nền tròn có dấu check hoặc X trắng. Áp dụng cho thao tác nghiệp vụ trên chứng từ và Master Data. Tiêu đề nêu thao tác và kết quả; nội dung nêu chứng từ hoặc danh mục tương ứng. Snackbar dành cho thông báo nhẹ, không dùng cho kết quả thao tác (UAT-08: cập nhật thông tin hàng hóa INV3.5 ở Tra cứu SN và Tồn theo lô dùng popup này). Thành công nêu trạng thái mới nếu thay đổi và tự đóng sau khoảng 3 giây. Thất bại hiển thị nguyên nhân dạng chữ và nút Đã hiểu. Kiểm chứng theo UI-EVIDENCE-001. **Tiêu đề theo thao tác (BA INV5.5 F04):** consumer truyền `action` (nhãn i18n của thao tác: Lưu, Gửi duyệt, Duyệt, Từ chối, Thu hồi, Hủy chứng từ, Lưu hồ sơ…) và `reference` (mã chứng từ khi đã có); `ActionResultDialog` dựng tiêu đề "<thao tác> thành công" / "<thao tác> không thành công" (`common.actionSucceededFor/actionFailedFor`) và hiển thị mã khi consumer không có nội dung riêng. Nguyên nhân lỗi vẫn lấy từ `errors.<code>` hoặc thông điệp lỗi hiện hành. Tiêu đề riêng (`title`) chỉ dùng khi thao tác không phải hành động chứng từ. Không tạo popup riêng theo chứng từ.


## COMMON-DOC-GRID-001 — Bảng chứng từ và danh mục

- DataTable và ScrollTable dùng độ rộng cột theo loại dữ liệu và chiều cao dòng nhất quán. Cột văn bản dài (tên, đối tác, người) của DataTable khai báo `width` và `flex`: `width` là độ rộng tối thiểu, màn rộng chia phần dư theo `flex`, màn hẹp cuộn ngang; cột số, ngày, trạng thái, thao tác giữ `width` cố định. Cột người dùng tự kéo bỏ `flex`. Mã, tên, mô tả và văn bản dài hiển thị một dòng với ellipsis. GridText mở tooltip đầy đủ khi rê chuột hoặc dùng bàn phím nếu nội dung thực sự bị cắt. Giữ nguyên giá trị gốc.
- Số lượng và giá trị tiền căn phải. Header giữ vị trí khi cuộn dọc. Cột thao tác giữ vị trí bên phải khi cuộn ngang; bảng phải cuộn được tới cột và dòng cuối. Toolbar và tổng số dòng nằm ngoài vùng bảng cuộn.
- Giữ biểu tượng cảnh báo trùng cạnh mã, kể cả khi phần chữ của mã bị cắt.
- GridText dành 8 px giữa phần mã và nút truy vết theo token spacing. Mã dài co lại và hiện tooltip đầy đủ, nút giữ chiều rộng và nằm trong ô.
- Với ScrollTable có colgroup, dành cột tên hàng co giãn bằng cột không đặt width và tính `minWidth` gồm cả chiều rộng tối thiểu của cột tên. Cột định danh ngắn, số lượng, ĐVT và thao tác giữ độ rộng. Khi container không đủ chiều rộng tối thiểu, cuộn ngang bên trong bảng.
- Grid PR ở Create/Edit dùng cùng checkbox cho Sửa và Xóa nhiều dòng. Nút Xóa (N) luôn có vị trí cố định và dùng kiểu destructive. Confirm Dialog giữ danh sách ID dòng đã chọn. Xác nhận cập nhật form cục bộ, giữ thứ tự các dòng còn lại và xóa selection. Hủy giữ dữ liệu và selection. View chỉ hiển thị grid.

## COMMON-MASTER-DATA-001 — Danh mục

- Mỗi danh mục có mục điều hướng riêng. List dùng ListPageLayout, FilterToolbar, SearchInput và DataTable. Mã mở View; cột Thao tác sticky cuối bảng dùng Pencil mở Edit và Copy mở Create theo quyền. URL giữ từ khóa, bộ lọc, sort, trang và cỡ trang qua các mode. Làm mới theo Thanh bộ lọc ở trên: ngay sau bộ lọc cuối, luôn khả dụng ngoài lúc đang làm mới, đặt lại trạng thái danh sách (giữ số hàng mỗi trang) rồi tải lại. Picker giữ quy tắc refresh và selection riêng.
- Dùng cùng form cho Create, View và Edit. Create chưa có ID, View/Edit dùng cùng ID. Mở Edit, Create hoặc Copy từ List thì Hủy bỏ, Đóng, Quay lại hoặc lưu thành công trở về đúng List. Mở Edit từ View thì Hủy bỏ, Đóng, Quay lại hoặc lưu thành công trở về View tại chỗ, với dữ liệu mới sau lưu. Lưu thất bại giữ mode và dữ liệu nhập. Đóng View trở về List. View chỉ đọc, hiện Chỉnh sửa theo quyền. Create/Edit dùng cùng validation, chỉ rõ lỗi tại trường tương ứng và xác nhận bỏ thay đổi chưa lưu.
- Mã chính dùng DetailPageLayout với footer dùng chung. Hãng (UAT R11), Mã tạm, ĐVT, Kho, Khách hàng, NCC, Tiền tệ, Thuế suất và Loại hồ sơ dùng FormDialog. Mỗi danh mục dùng chung form, lưới 12 cột ưu tiên mã/tên 4:8. Mô tả tùy chọn mặc định 2 dòng, cột đứng sau Tên. View chuyển Edit tại chỗ. Trạng thái dùng StatusChip và chỉnh ở danh sách. Nút chính ở bên phải.
- Hiển thị tỷ giá, thuế suất theo locale và bỏ số 0 cuối phần thập phân. Kết quả tạo và sửa dùng Action Result Dialog theo UI-15; lỗi trường tiếp tục hiển thị inline. Hãng và NCC được quản lý độc lập.

## COMMON-MASTER-DATA-STATUS-001 — Trạng thái danh mục

- Mọi Master Data dùng MUI Switch trên List và có bộ lọc mặc định Tất cả, kể cả danh mục bổ sung sau này. Active dùng primary, Inactive dùng màu trung tính; hiển thị nhãn và khóa thao tác nếu thiếu quyền. Create mặc định Active. View đọc trạng thái, Edit tập trung vào thông tin danh mục.
- Xác nhận trước khi chuyển Inactive, kích hoạt lại trực tiếp. Gửi trạng thái đích tới API, khóa Switch của bản ghi trong khi xử lý, cập nhật khi thành công và giữ giá trị hiện tại nếu lỗi. Dùng Action Result Dialog cho kết quả nghiệp vụ sau khi API phản hồi. Đóng dialog xác nhận trước khi hiển thị kết quả.
- Dropdown gọi API lựa chọn Active. Khi sửa hiển thị thêm giá trị Inactive đã lưu; danh sách quản trị và dữ liệu lịch sử giữ đủ hai trạng thái. Backend kiểm tra theo quy tắc tại 03 §1d. Trạng thái không cascade.

## <a id="ui-evidence-001"></a>UI-EVIDENCE-001 — Kiểm chứng bằng trình duyệt

- Trước khi triển khai, mở màn hình đã nghiệm thu gần nhất có cùng thao tác. Đối chiếu mã nguồn và giao diện ở trạng thái có dữ liệu. Chọn pattern dùng lại và ghi rõ điểm khác do nghiệp vụ.
- **Khi nào cần trình duyệt.** Cần khi thay đổi layout, Common Component, tương tác, luồng chứng từ hoặc hành vi mà unit test không quan sát được. Không cần khi chỉ đổi nhãn/i18n, dữ liệu hiển thị qua field sẵn có đã có unit test, hoặc kịch bản tương ứng đã PASS (kể cả BA UAT) và thay đổi mới không chạm tới. Ghi rõ lý do khi bỏ qua.
- **Cách chạy.** Chromium có backend và PostgreSQL Test đã xác minh. Gom các bước thành một Playwright script chạy một lần, trả về summary và ảnh; chỉ tương tác từng bước khi cần chẩn đoán. Viewport mặc định 1366×768; thêm 2560×1440 khi có rủi ro layout (responsive, grid, document workspace); thêm 768×1024, 390×844 khi chạm layout đáp ứng hoặc màn dùng trên thiết bị đó. Ảnh trước/sau chỉ khi thay đổi thị giác. Chọn dữ liệu và trạng thái theo rủi ro của tác vụ: dữ liệu dài, trạng thái nghiệp vụ, thao tác chính, lỗi API/console và các màn hình trực tiếp dùng Common đã sửa.
- Screenshot trước hết là đầu vào để phản biện chất lượng giao diện, đồng thời là bằng chứng kiểm chứng; chụp ảnh không đồng nghĩa đã review. Xác định rủi ro cần kiểm trước, mở ảnh và tự kiểm thứ tự đọc, vùng nhìn ban đầu, mật độ, cuộn, lỗi nhập liệu và khả năng tìm thao tác. Ghi kết quả quan sát thực tế: lỗi có căn cứ hoặc không phát hiện lỗi, không có số lượng tối thiểu; được gộp theo nhóm rủi ro khi nhiều screenshot cùng kiểm một nội dung. Sửa rồi chạy lại các kịch bản liên quan. Test và build đạt hay việc dùng Common chỉ là kiểm chứng bổ sung. Review độc lập và cách chọn phạm vi theo skill [mini-erp-ui-ux](../../.agents/skills/mini-erp-ui-ux/SKILL.md) §6.
- Chỉ chụp screenshot cần cho đánh giá UI/UX. Lưu ảnh cuối cần BA xem tại `docs/screenshots/<phase>/`, tên có số thứ tự và nội dung màn hình (`01-tree-detail.png`), báo bằng đường dẫn tương đối từ repo root; không bàn giao qua Temp hoặc `.playwright-mcp/`. Giữ ảnh trước và trace phục vụ chẩn đoán trong `artifacts/evidence/` khi cần. Bàn giao các kịch bản đã kiểm thực tế và giới hạn còn lại. Đánh dấu BLOCKED nếu không chạy được trình duyệt.

## Danh sách và grid chứng từ PR

**COMMON-LIST-001.** Với danh sách phân trang phía server, gửi tìm kiếm sau khoảng 300 ms, lọc và sắp xếp một cột trên toàn bộ tập dữ liệu. API áp dụng phạm vi dữ liệu trước khi tính tổng và dùng danh sách trường sort cho phép. Danh sách PR lưu truy vấn và trang trên URL, mặc định 25 dòng theo ngày tạo mới nhất với ID giảm dần làm tiêu chí phụ. Cột tiền thanh toán tắt sắp xếp vì danh sách có nhiều tiền tệ. Query key riêng theo tham số và tín hiệu hủy giữ phản hồi cũ khỏi lượt tìm mới.

**COMMON-LIST-002.** Nút Làm mới dùng kiểu outlined primary, có icon và nhãn, đặt ngay sau bộ lọc cuối (Thanh bộ lọc). Đặt lại từ khóa, bộ lọc, chế độ chờ xử lý, sort và pagination về mặc định rồi tải lại kể cả khi ở trạng thái mặc định. Với Product Picker, áp dụng đặt lại cho tab hiện hành và giữ các mục đã chọn. Search, dropdown và Làm mới trong FilterToolbar cao 36px, căn đáy và cách nhau 12px. Search của Master Data đơn giản có chiều rộng mục tiêu 420px và co giãn theo viewport. Picker dùng cùng lề ngang ở header, nội dung và footer. Checkbox đầu bảng áp dụng cho trang hiện tại sau lọc/sort, có trạng thái chọn một phần. Duy trì lựa chọn qua tìm kiếm, lọc, sort, phân trang và refresh.

**COMMON-STABLE-SELECTION-001 (BA INV5.5 F05).** Check/uncheck một dòng trong bảng chọn không đổi thứ tự dòng, vị trí cuộn, trang, tìm kiếm hay bộ lọc; số đã chọn, tiến độ và giá trị cập nhật ngay. Thứ tự chỉ được tính khi mở hoặc tải lại dữ liệu, không tính lại khi chuyển tab hay refetch nền trong lúc chỉnh sửa. Lưu thất bại giữ nguyên lựa chọn và thứ tự, chỉ điều hướng tới dòng lỗi. Ưu tiên bản ghi đã lưu lên đầu là quy tắc theo nghiệp vụ, không mặc định cho mọi Common Table: PXK áp dụng cho bảng chọn SN (SN đã lưu của chứng từ trước, rồi SN khả dụng theo thứ tự API), thứ tự ưu tiên cập nhật sau khi Lưu thành công khi editor mở lại với chứng từ mới; bảng lô giữ thứ tự FIFO của API.

**Common Search Input.** Giữ label phía trên, icon tìm kiếm bên trái và vùng cố định cho nút X có tooltip và tên truy cập. Placeholder mô tả dữ liệu mà truy vấn hiện tại hỗ trợ, bắt đầu bằng “Nhập” trong giao diện tiếng Việt. X chỉ xóa từ khóa, giữ bộ lọc và sort. Màn hình điều khiển debounce, URL và đưa danh sách về trang đầu theo cách xử lý tìm kiếm hiện hữu.

**COMMON-EDITABLE-GRID-001.** Grid nhập liệu dùng một hàng cho mỗi dòng, cột có chiều rộng cố định phù hợp, sticky header, nhóm cột định danh bên trái và thao tác bên phải. Chỉ grid cuộn ngang và dọc. Toolbar, tổng tiền và footer nằm ngoài vùng cuộn. Dùng chung ScrollTable và GridText theo COMMON-DOC-GRID-001. Popup sửa dòng giữ bản sao cục bộ theo ID ổn định, áp dụng vào chứng từ khi Xác nhận.

**COMMON-EDITABLE-GRID-002.** Thời điểm phát hiện lỗi theo [FE-VALIDATION-001](#fe-validation-001); mục này quy định cách trình bày trên grid. Dành sẵn một hàng thông báo lỗi. Đánh dấu các ô lỗi và hiện nguyên nhân qua tooltip khi hover hoặc focus. Ô có hạn mức hiện hạn mức qua cùng tooltip ở dạng trung tính khi chưa lỗi (`ValidationTooltip hint`), nêu rõ khi hạn mức gồm cả số lượng chứng từ đang giữ. Khi bấm hành động còn lỗi, cuộn đến và focus ô lỗi đầu tiên theo thứ tự dòng/cột, chừa khoảng cho sticky header và các cột sticky. Sửa giá trị cập nhật số lỗi mà không tự cuộn lại. API có thể trả `fieldIssue` gồm chỉ số dòng và tên trường để mở editor tại ô tương ứng.

**Chỉnh sửa trực tiếp.** HĐ và PO dùng `ExpandableGridTextInput` cho ô văn bản dài. Ô mở rộng khi focus và giữ nguyên chiều cao hàng. PO dùng `DocumentNumericInput` cho số lượng và đơn giá, dropdown danh mục cho thuế suất và preview theo DEC-19-07. Lưới nằm dưới vùng tab, giữ dữ liệu bản nháp khi chuyển tab. Toolbar và tổng tiền nằm ngoài vùng cuộn của bảng.

**Phân bổ cột dòng PO.** Tên hàng và mô tả đặt hàng chia chiều rộng còn dư của ScrollTable sau các cột cố định. Độ rộng tối thiểu của bảng dành chỗ cho cả hai cột văn bản và giữ nguyên độ rộng cột số lượng, đơn giá, thành tiền. Từ breakpoint `sm`, nhóm checkbox, mã PR và mã hàng giữ vị trí bên trái. Ở viewport hẹp hơn, các cột này cuộn cùng bảng để giữ vùng đọc giữa hai mép.

Đặt thông báo lỗi ở vùng cố định cạnh toolbar khi còn đủ chỗ. Giữa toolbar và grid header dùng khoảng cách 8px. Với bảng rộng, ưu tiên dữ liệu cần xử lý ở vùng nhìn đầu tiên. Khai báo chiều rộng cột sticky để ScrollTable chừa đủ khoảng khi cuộn tới ô cần focus. ScrollTable luôn tạo stacking context riêng (`isolation: isolate`) để header/cột sticky không vẽ đè footer sticky của DetailPageLayout (INV5.1a UI04). Giữ nguyên chiều cao vùng validation khi nội dung xuất hiện hoặc biến mất.

**COMMON-DOC-TOTAL-001.** Một hàng dưới grid, bên trái là số dòng, bên phải là tổng trước thuế, tổng thuế và tổng thanh toán. Mã tiền tệ theo sau tổng thanh toán. Preview dùng số nguyên theo đơn vị tiền nhỏ nhất, làm tròn mỗi dòng theo DEC-19-07. Chứng từ đã lưu dùng số tiền do backend trả.

**COMMON-DATETIME-001 (B28, BA PASS).** Mọi hiển thị thời điểm dùng formatter Common trong `shared/utils/format.ts`: Date `dd/MM/yyyy` (`fmtDay`), DateTime `dd/MM/yyyy HH:mm` (`fmtDate`, hoặc `fmtDateIn` khi màn hình cố định múi giờ nghiệp vụ `Asia/Ho_Chi_Minh`). Ngày trước, giờ sau, năm 4 chữ số, 24 giờ, không dấu phẩy, giống nhau ở mọi ngôn ngữ. Ngày chứng từ `YYYY-MM-DD` ở chế độ hiển thị (List, Detail, ReadOnlyField, lịch sử) dùng `displayDocumentDate` trong `shared/utils/document-date.ts`, cũng `dd/MM/yyyy`. `formatDocumentDate(value, locale)` chỉ dành cho văn bản trong ô nhập của DocumentDatePicker, nơi tiếng Anh vẫn nhập `mm/dd/yyyy`. Lịch sử bảo mật dùng `fmtDateTime` (`dd/MM/yyyy HH:mm:ss`). Không tạo `Intl.DateTimeFormat`/`toLocaleString` cục bộ để hiển thị; serialization, API và giá trị ngày `YYYY-MM-DD` giữ nguyên.

**Nhập ngày và số trên chứng từ.** DocumentDatePicker hiển thị ngày và placeholder theo locale, dùng `dd/mm/yyyy` cho tiếng Việt và trao đổi chuỗi `YYYY-MM-DD` với API. Nhập và kiểm tra ngày theo lịch trực tiếp trên chuỗi để giữ nguyên ngày qua các múi giờ. DocumentNumericInput hiển thị phân cách hàng nghìn theo locale, giữ chuỗi thập phân chính xác và để nguyên phần vượt precision cho validation DEC-19-07. Nút lịch mở lịch tháng chung của ứng dụng (không dùng lịch native của trình duyệt): tên tháng, thứ theo ngôn ngữ đang chọn, tuần bắt đầu thứ Hai, nút Hôm nay; phím mũi tên chuyển ngày, PageUp/PageDown chuyển tháng, Enter chọn, Esc đóng (PROD UAT R12).

**Validation trên grid.** Dùng token `error.main` cho icon, chữ và đường viền ở input, message và tooltip lỗi. Message và tooltip nền trắng. Slot thông báo giữ chiều cao cố định và tooltip thường giữ style mặc định.

**Căn lề PR.** Form, toolbar, grid và tổng tiền dùng cùng lề ngang của card. Tiêu đề hàng hóa hiển thị cả khi View. Tổng tiền dùng cỡ chữ 16px, tổng thanh toán 18px màu chủ đạo, với divider nhẹ giữa ba nhóm.

## Quản trị Common Dossier

Danh mục Loại hồ sơ dùng Common Master Data với Search Input, filter trạng thái, Làm mới và popup Create/View/Edit. Hệ thống có trang Cấu hình hồ sơ chứng từ lấy loại chứng từ từ API. Mã loại chứng từ mở Detail Page với ScrollTable, các nút di chuyển và xóa, và picker nhiều lựa chọn dùng Search Input, DataTable và FormDialog. Picker giữ lựa chọn qua tìm kiếm và phân trang, hiển thị loại Active chưa áp dụng. Thay đổi chỉ áp dụng khi Lưu cấu hình. Dirty Guard bảo vệ dữ liệu chưa lưu. Action Result Dialog hiển thị kết quả và giữ danh sách đang sửa nếu API thất bại.

## <a id="common-detail-page-001"></a>COMMON-DETAIL-PAGE-001 — Full Page Detail (chứng từ và quản trị)

Áp dụng cho mọi Full Page Create/View/Edit: chứng từ (HĐ, PR, PO, kho), danh mục full page và màn quản trị (Vai trò, Người dùng…). Dùng `DetailPageLayout` + `DetailTabs`, không tạo layout/footer riêng.

- **Page Header:** nút Quay lại (`backTo`/`onBack`), tiêu đề, mã đối tượng và Status Badge (`StatusChip`/`ActiveChip`); phụ đề tùy chọn. **Không** đặt nút lưu hoặc thay đổi đối tượng ở góc trên bên phải.
- **Detail Tabs:** ngay dưới header; trên màn `fillMedia` header và tabs đứng yên.
- **Content:** panel của tab là vùng cuộn độc lập (`DetailTabs` cuộn panel trên trang fill), nội dung dài không đẩy mất header, tabs hay footer. Trang có lưới dòng riêng (PR) dùng `naturalFlow` theo COMMON-DOC-LAYOUT-001.
- **Fixed Footer** (`DetailPageLayout.footer`): luôn ở đáy vùng làm việc, nút căn phải, hành động chính ngoài cùng phải. Create/Copy/Edit: Hủy bỏ, Lưu. View (từ trái sang phải): Ngừng hoạt động (outlined đỏ) hoặc Kích hoạt (outlined), Sao chép (outlined primary, icon Copy, cùng luồng Copy của danh sách), Chỉnh sửa (contained primary). Đối tượng hệ thống chỉ có thao tác được phép. Không lặp nút Quay lại ở footer.
- **Trạng thái** hiển thị **một lần**, bằng Status Badge ở Page Header (View/Edit); không lặp lại thành trường trong tab. Create/Copy không hiện trường trạng thái (mặc định hoạt động). Đổi trạng thái bằng action riêng + Confirm Dialog, không dùng switch disabled.

## <a id="common-doc-ref-001"></a>COMMON-DOC-REF-001 — Tham chiếu chứng từ (BA INV2.6c)

- Mã chứng từ nguồn/liên quan (HĐ, PR, PO, ĐNNK, PNK, PXK) trên trường chỉ đọc, cột grid và danh sách liên quan **luôn** là hyperlink (`Link component={RouterLink}`) khi có chứng từ; không ẩn link theo quyền người xem. "—" màu `text.disabled` chỉ khi thực sự không có tham chiếu.
- Màn đích kiểm VIEW + scope; không có quyền hiện trạng thái 403 (không lộ dữ liệu). Quy tắc quyền: [04 Permissions](../04-PERMISSIONS.md).
- Tab chứng từ liên quan (tab PR trên HĐ, tab Nhập kho trên PO) dùng `DataTable` với cột mã là link, chip trạng thái và `emptyHint` như `ScPrsTab`.
- Header cột có gợi ý dùng một tooltip duy nhất (nhãn + giải thích), không chồng tooltip cắt chữ của `GridText`.

## COMMON-CONFIRM-001 — Confirm Dialog

`DialogHeading` giữ ID nhãn trên phần văn bản của tiêu đề. `aria-labelledby` của dialog trỏ đến đúng một node và tên truy cập chỉ chứa tiêu đề.

`FormDialog` làm xác nhận: tiêu đề nêu thao tác, `description` nêu mã · tên đối tượng, nội dung nêu hệ quả (số người dùng bị ảnh hưởng, phần được giữ nguyên). Thao tác phá hủy (Ngừng hoạt động, Hủy) dùng `submitAction="void"` (outlined đỏ); khôi phục/xác nhận dùng primary. Thay đổi quyền cần xác nhận trước khi lưu. Nội dung tính từ dữ liệu ban đầu và dữ liệu sắp lưu, nêu đúng đối tượng: người dùng được thêm (nhận quyền nếu đối tượng đang hoạt động), bị gỡ, giữ nguyên (chỉ chịu tác động khi quyền đổi), số quyền thêm/gỡ, tổng sau khi lưu; đối tượng ngừng hoạt động thì nói rõ chưa tạo quyền hiệu lực; không đếm trùng; không khẳng định người dùng mất hẳn một quyền vì có thể còn từ vai trò khác. Chỉ đổi tên/mô tả thì không hiện cảnh báo quyền. Khi chưa tính hợp quyền từ nhiều Role, dùng số người dùng được gán vai trò sau khi lưu. Bảng thay đổi Role trình bày Quyền chức năng, Trước thay đổi và Sau thay đổi trong vùng cuộn của FormDialog.

**Đổi mã hàng trên PO và ĐNNK.** Dùng ActionButton, Common Product Picker ở chế độ chọn một mã chính đang hoạt động cùng ĐVT và `FormDialog` xác nhận mã trước/sau với lý do bắt buộc. Kết quả xác nhận được giữ trong form chứng từ đến khi lưu, có thao tác bỏ đổi mã. ĐNNK chỉ hiện thao tác trên dòng mã tạm. Chi tiết chứng từ và lịch sử hiển thị lý do trên các dòng đã đổi mã.

## COMMON-LIST-TOOLBAR-001 — Toolbar của danh sách

- Toolbar dùng `FilterToolbar` (căn đáy, cao 36px). Control không phải ô nhập (switch + nhãn, số đếm, nút chữ như Mở tất cả/Đóng tất cả) bọc trong `FilterToolbarItem`: cao bằng ô nhập và căn giữa theo chiều dọc, nên tâm của chúng thẳng hàng với **tâm ô nhập**, không với cả khối gồm label. Không dùng margin, transform hay pixel offset để bù lệch. Thiếu chiều ngang thì wrap theo hàng, không chồng lấn.
- Toolbar điều khiển một danh sách dài nằm **ngoài phần cuộn của danh sách**: trên trang fill, toolbar sticky ở đầu vùng cuộn duy nhất của panel (không tạo thanh cuộn lồng nhau), danh sách bên dưới cuộn; tìm kiếm, lọc, tổng số đã chọn và mở/đóng nhóm luôn tiếp cận được.

## COMMON-PICKER-001 — Picker chọn nhiều

Theo Product Picker: `FormDialog` + `FilterToolbar` (Search, Làm mới) + `DataTable` phân trang/sort **phía server** + `pickerSelectionColumn`. Điều kiện **loại trừ** (ví dụ chính người thao tác) áp dụng ở server **trước COUNT và phân trang**, frontend không lọc bớt dòng của trang đã nhận; mục **hiển thị nhưng không chọn được** (đã gán) dùng `isLocked`, checkbox chọn trang chỉ áp dụng cho dòng chọn được. Lựa chọn giữ qua trang, tìm kiếm, sort và Làm mới; footer trái hiện "Đã chọn N"; mục đã gán hiển thị khóa (`isLocked`); Hủy bỏ không đổi dữ liệu; liên kết chỉ được lưu khi lưu đối tượng cha. Không có giới hạn cứng số kết quả.

Common Role/User Picker dùng cùng FormDialog, Search Input, DataTable và lựa chọn theo ID. Picker đơn yêu cầu chọn tường minh kể cả khi API trả một người. Picker nhiều giữ lựa chọn qua trang, từ khóa và tải lại. Với ứng viên chứng từ, query key và tín hiệu hủy gắn ngữ cảnh của module sở hữu. Kiểm người đang lưu theo ID riêng để cảnh báo mất điều kiện mà vẫn giữ giá trị. FormDialog lồng nhau chỉ gửi thao tác của dialog đang xác nhận.

**Common Picker Field và Conflict Alert.** Picker đơn dùng radio, nút tìm và xóa có nhãn truy cập trong input; trường chỉ đọc ẩn thao tác. Conflict Alert thay lỗi chung cùng nguyên nhân, giữ bản nhập và hiển thị nút tải lại trên một dòng. Khi thiếu chiều ngang, nút chuyển xuống dưới và căn phải. Dialog có bảng phân trang có thể cố định chiều cao trong giới hạn viewport để nội dung cuộn giữa header và footer.

Picker cần cuộn bên trong DataTable có thể bật `FormDialog constrainContent`. Để phần mô tả, alert và thanh lọc lấy chiều cao tự nhiên; vùng bảng co lại trong phần không gian còn lại. Giữ header bảng, phân trang và nút hành động trong vùng nhìn.

Trong dialog workflow và cấu hình ứng viên, Conflict Alert dùng cho ngữ cảnh đã đổi hoặc 409 với mã `STALE_VERSION`, `STALE_WORKFLOW_CONTEXT`, `VERSION_CONFLICT`. Các mã nghiệp vụ dùng thông báo lỗi theo mã, gồm lỗi chặn thu hồi PNK đã có PXK trên dòng PR.

## COMMON-ACTIVITY-001 — Lịch sử đối tượng quản trị

`ActivityHistoryTable` ẩn cột Hành động khi caller chọn `hideAction` vì các dòng có cùng ý nghĩa. Cột Nội dung thay đổi sử dụng phần chiều rộng còn lại. Mặc định tiếp tục hiển thị cột Hành động.

`ActivityHistoryTable` (shared) cho Vai trò và các đối tượng quản trị sau (Người dùng OA2, Cấu hình quy trình OA4): cột Thời gian, Người thực hiện, Hành động, Nội dung thay đổi; mới nhất trước; đọc metadata theo quy ước `before`/`after` (giá trị trước → sau), mảng mục được thêm/gỡ, `copiedFrom`; giá trị dạng đối tượng hiện mã (tên); mục lồng (membership) qua `formatItem`. Không hiển thị JSON thô. Chứng từ có vòng duyệt tiếp tục dùng `DocumentHistoryTable`.

## <a id="fe-validation-001"></a>FE-VALIDATION-001 — Validation form và nút Lưu

Nguồn duy nhất về **thời điểm** validation cho form, dialog và grid nhập liệu. Cách trình bày lỗi trên grid theo COMMON-EDITABLE-GRID-002.

- Không hiện lỗi khi vừa mở form (Create, Edit, dialog). Dấu * chỉ là bắt buộc khi Lưu, không phải lỗi; trường chỉ bắt buộc cho một hành động (ví dụ Gửi duyệt) không dùng dấu *, hiện helper trung tính "Bắt buộc khi gửi duyệt." ngay từ đầu, được kiểm theo hành động đó và cùng helper chuyển sang trạng thái lỗi.
- **Hạn mức đã biết:** khi frontend đã có dữ liệu hạn mức tin cậy (ví dụ số lượng tối đa do API trả cùng dòng), báo lỗi ngay khi giá trị nhập đủ để so sánh. Không gọi API theo từng phím gõ để validation.
- **Định dạng:** báo khi thay đổi nếu giá trị chắc chắn sai (ký tự không hợp lệ, vượt số chữ số cho phép); giá trị có thể đang nhập dở (chuỗi ngày chưa đủ, số chưa xong) báo khi rời trường (blur).
- **Bắt buộc và điều kiện của hành động:** kiểm khi bấm hành động tương ứng (Lưu, Gửi duyệt…) theo điều kiện nghiệp vụ đã nghiệm thu; sau lần bấm đó, lỗi cập nhật theo giá trị đang nhập. Frontend không tự thêm hay bớt điều kiện so với Business Rules.
- Label, viền và thông báo lỗi dùng cùng một trạng thái; giá trị trở lại hợp lệ thì xóa lỗi ngay.
- Nút Lưu **không** bị disable vì validation ẩn; chỉ disable khi đang gửi hoặc không có quyền. Bấm hành động khi chưa hợp lệ: mở tab chứa lỗi, focus trường hoặc ô lỗi đầu tiên.
- Backend vẫn kiểm tra dữ liệu, quyền, concurrency và tính toàn vẹn; validation frontend chỉ để phản hồi sớm.
- Lỗi backend gắn đúng trường khi xác định được (ví dụ trùng mã); lưu thất bại giữ nguyên dữ liệu đang nhập; xung đột version nêu cách xử lý.

**Điều phối validation (BA COM1.2, F-03).** Hook `useActionValidation(setTab)` (`shared/components/DocumentValidation.tsx`) là Common cho phần *điều phối*:
- `attempt` (`'save' | 'submit' | null`): lần bấm hành động gần nhất; `begin(action)` khi bấm Lưu/Gửi duyệt.
- `reveal(tab, fieldId)`: mở tab chứa lỗi, rồi cuộn và focus trường có `id = fieldId` ngay sau khi tab render (chờ phần tử xuất hiện, không dùng timeout).
- **Feature** quyết định điều kiện nghiệp vụ, trường bắt buộc theo hành động, thông báo lỗi và thứ tự lỗi; tự truyền `error`/`helperText` vào trường và `invalid` vào `DetailTabs`. Lỗi được **tính từ `attempt` và giá trị hiện tại** (không lưu thành state riêng), nên đổi tab không mất lỗi và sửa hợp lệ chỉ xóa đúng lỗi đó.
- Validation frontend thất bại thì không gửi request. Không có validation engine/schema registry.
- **Ba cấp lỗi:** *trường* (input, dropdown, Person Picker: viền, label, helper đỏ) · *grid* (COMMON-EDITABLE-GRID-002: ô lỗi + hàng `ValidationMessage`) · *chứng từ* (không gắn được trường: `ValidationMessage` hoặc `ActionResultDialog`). Banner không thay lỗi trường. Mọi tab chứa lỗi đều được đánh dấu.
- **Ranh giới action availability:** chỉ dữ liệu nhập được kiểm khi bấm; quyền, scope, trạng thái workflow, điều kiện nghiệp vụ của chứng từ, request đang xử lý và Lưu khi Edit chưa đổi vẫn quyết định disabled/ẩn (policy tổng quát: [COMMON-ACTION-AVAIL-001](#common-action-avail-001)).
- Áp dụng: ĐNXK, PXK (COM1.3). Chứng từ mới dùng hook này; editor hiện có (HĐ, PR, PO, ĐNNK, PNK) chuyển dần khi có thay đổi liên quan, không refactor hàng loạt.

## <a id="common-ui-checklist-001"></a>COMMON-UI-CHECKLIST-001

Checklist bắt buộc trước khi tạo màn hình mới và khi nghiệm thu:

1. List: `ListPageLayout fill` + `FilterToolbar` (Làm mới sau bộ lọc cuối, không có Xóa bộ lọc; label phía trên) + `DataTable fill`; trạng thái list qua `useListParams` theo [COMMON-LIST-003](#common-list-003) (tham số chuẩn, push/replace, tham số không hợp lệ, empty state đã lọc); quay lại giữ trạng thái; server tìm/lọc/sort/phân trang và áp điều kiện lọc/loại trừ trước COUNT. Kiểm trình duyệt 1366×768: Back/Forward, reload, List → Detail → Back, Làm mới.
1a. Toolbar theo COMMON-LIST-TOOLBAR-001 (căn theo ô nhập; toolbar danh sách dài không cuộn theo danh sách).
1b. Bộ lọc trạng thái/tiến độ có badge trong bảng dùng `StatusFilterSelect` cùng chip với cột; kiểm trên trình duyệt cả giá trị đã chọn và danh sách option (COM2.3 UAT-F01).
2. Full page: COMMON-DETAIL-PAGE-001 (header không có nút lưu/thay đổi, trạng thái chỉ ở header, footer cố định đủ thao tác, panel cuộn).
3. Readonly theo COMMON-READONLY-001, không dùng disabled cho dữ liệu chỉ đọc.
4. Validation theo FE-VALIDATION-001; Dirty Guard khi rời trang có thay đổi.
4a. **Validation Contract Quality Gate** (chứng từ mới hoặc thay đổi validation): test hành vi chứng minh Lưu Nháp/Gửi duyệt kiểm đúng điều kiện của từng hành động; nút bấm được khi thiếu dữ liệu; trường lỗi và tab lỗi có `aria-invalid`; focus đúng trường lỗi đầu tiên; đổi tab không mất lỗi; sửa hợp lệ xóa đúng lỗi; validation thất bại không gửi request. Mẫu: `features/outbound/outbound.test.tsx` (COM1.3).
5. Nút theo COMMON-BUTTON-001; xác nhận theo COMMON-CONFIRM-001; kết quả bằng `ActionResultDialog` (UI-15).
6. Picker theo COMMON-PICKER-001; lịch sử theo COMMON-ACTIVITY-001 hoặc `DocumentHistoryTable` với chứng từ.
7. Tự nghiệm thu theo UI-EVIDENCE-001, gồm các màn hình dùng chung component vừa sửa.

## <a id="common-button-001"></a>COMMON-BUTTON-001

Nút thao tác nghiệp vụ dùng `ActionButton` và mapping icon theo ngữ nghĩa, bên trái chữ và giữ icon khi disabled. Thêm dùng Add, Lưu dùng Save, Hủy bỏ dùng Close, Chỉnh sửa dùng Edit, Xác nhận dùng Check, Làm mới và Thay thế dùng Refresh, Xóa dùng Delete, Gửi duyệt dùng Send, Tải lên/xuống dùng Upload/Download, Hủy chứng từ dùng Block và Từ chối dùng CancelOutlined. Nút chính nền xanh. Nút phụ nền trắng viền xanh. Nút phá hủy nền trắng viền đỏ. `FormDialog` nhận `submitAction` và dùng mapping chung với footer thao tác và xác nhận workflow. Nút chỉ có icon dùng cho phần tử compact trong grid, file và điều khiển giao diện, kèm tooltip và tên truy cập. Tab, link điều hướng và control giao diện theo quy chuẩn riêng.

### Header grid, trường View và dialog

- DataTable và ScrollTable dùng header #E8EEF5, chữ #334155, weight 600, viền dưới #CBD5E1 và phân cách cột nhẹ #E2E8F0; nền header kéo liền tới mép phải bảng (DataGrid lấy từ `palette.DataGrid.headerBg`). Dòng lẻ #FFFFFF, dòng chẵn #F5F7FA, hover #E6EFFC (sắc xanh, tách khỏi header trung tính) và selected #D6E4FA, selected khi hover #CADCF7. Selected ưu tiên hơn hover và nền xen kẽ. Phân cách dòng #E2E8F0. Ô sticky giữ cùng nền với dòng; ô nhập và lỗi validation vẫn dùng style hiện tại. Header và nội dung văn bản dài nằm một dòng.
- **COMMON-READONLY-001.** `ReadOnlyField` dùng nền #F8FAFC, chữ #334155, viền #E2E8F0 (kể cả khi hover/focus). Readonly **khác** disabled: không dùng `disabled` cho dữ liệu chỉ đọc (View Mode và trường bất biến trong Edit, ví dụ mã). Dữ liệu chọn và sao chép được; giá trị trống dùng dấu —. View hiển thị nhãn lựa chọn dạng văn bản và bỏ required, mũi tên dropdown, clear. Disabled chỉ dành cho control tạm thời không thao tác được (đang gửi, thiếu quyền).
- Header dialog nền trắng cao tối thiểu 56px, padding ngang 24px và flex căn giữa title 18px weight 600 cùng icon Đóng. Content cuộn riêng, padding 24px hoặc 12px ở biến thể compact. Footer có divider, thông tin selection ở trái khi có và nhóm nút ở phải. Dialog bo 12px. ActionResultDialog giữ trình bày riêng.
- Thông báo validation của `DocumentNumericInput` được xuống dòng trong ô nhập số, kể cả khi ô thuộc `ScrollTable` có nội dung mặc định một dòng.

## COMMON-FILE-CELL-001

`FileAttachmentCell` hiển thị nút Tải lên có icon khi trống và có quyền quản lý. Khi có file, icon file, tên file, icon tải xuống, icon thay thế và icon xóa nằm cạnh nhau trong một dòng. Bấm tên mở PDF/PNG/JPEG trong tab mới (chỉ khi media type server trả về thuộc nhóm này), loại khác tải xuống; icon tải xuống luôn tải file. Cả hai đi qua cùng API đã kiểm quyền (PROD UAT R05). `GridText` bổ sung ellipsis và tooltip truy cập bàn phím khi tên bị cắt. Cell chỉ đọc hiện tên file kèm icon tải xuống hoặc dấu —. Xác nhận dùng Common FormDialog. Lỗi dùng Action Result Dialog. Loading giới hạn tại cell đang xử lý.

Tab Hồ sơ PR và PO cùng cấu trúc `DocumentDossierPanel` (PROD UAT R04): section **Hồ sơ theo cấu hình** và **Hồ sơ bổ sung** (file ngoài cấu hình, lưu cùng lần Lưu hồ sơ, gỡ vẫn giữ lịch sử). Bảng hồ sơ theo cấu hình dùng `ScrollTable` với một tầng header sticky, 7 cột và footer đếm hồ sơ. Có bản giấy mặc định bỏ tích và độc lập với file. Người có quyền quản lý có thể nhập ngày phát hành, người phát hành và ghi chú bất kể Có bản giấy. Bỏ tích giữ cả ba giá trị. Document Grid hàng hóa tiếp tục nằm dưới tab. Create/Edit lưu cùng PR. View có nút Lưu hồ sơ dạng phụ khi có quyền quản lý và có dòng hồ sơ. Dirty Guard giữ dữ liệu qua các lần chuyển tab và bảo vệ khi rời trang. Xem [vòng đời và lưu trữ](DOCUMENT-DOSSIER-ORGANIZATION-ROADMAP.md#phase-42).

Grid Hồ sơ dành đủ chỗ cho tên loại thông dụng và cho cột Ghi chú, File đính kèm co giãn. Hộp thoại thay thế tách file hiện tại và file thay thế thành hai khối, dùng chung FormDialog. Kết quả lưu dùng Action Result Dialog theo UI-15, nêu mã PR khi thành công và nguyên nhân kèm hướng xử lý khi thất bại.

`DocumentTotals` hiển thị số 0 theo precision tiền tệ. Gắn mã tiền tệ với tổng thanh toán có giá trị, ví dụ **0 VND**. Giá trị thiếu dùng **—**.

## COMMON-TREE-VIEW-001 — Tree View

Cây (ví dụ Cơ cấu tổ chức) dùng MUI List/Collapse, không thêm dependency. Thanh công cụ của cây gồm Search Input, nút mở rộng toàn bộ (`KeyboardDoubleArrowDown`) và thu gọn toàn bộ (`KeyboardDoubleArrowUp`) dạng `IconButton` 32×32px màu trung tính (`text.secondary`, không viền), có tooltip và `aria-label`, cùng Làm mới có chữ ở bên phải. Tìm kiếm giữ đường dẫn tổ tiên. Mỗi nút hiện mã · tên và dòng phụ (trạng thái, số con, số nhân sự). Thêm/sửa/kết thúc dữ liệu con hoặc Làm mới chỉ invalidate query: trạng thái mở/thu gọn, nút đang chọn và tab chi tiết được giữ nguyên.

Cột boolean "có/không" trong bảng quản trị (đơn vị chính, trưởng đơn vị) dùng dấu check `CheckCircle` màu success căn giữa, ô trống khi không; thống nhất giữa màn User và Organization. Selector chọn một mục từ danh mục có thể lớn dùng autocomplete tìm phía server (`q`, phân trang), không tải toàn bộ hoặc cắt cứng số mục.

## <a id="common-price-001"></a>COMMON-PRICE-001 — Hiển thị theo quyền xem giá (BA chốt INV2.6a)

Nghiệp vụ: 03 §1g, §2d, §5a INV-FIN. Backend quyết định: API không trả trường giá khi thiếu `<LOẠI>.VIEW_PRICE`; frontend chỉ trình bày, không phải lớp bảo mật. Thực hiện theo skill `mini-erp-ui-ux`, dùng lại Common hiện hữu (`DocumentTotals`, grid dòng, dialog Duyệt).

- **Một nguồn quyết định:** API trả cờ năng lực theo chứng từ (`canViewPrice`, `canEditFinance`, `financeComplete`) cùng dữ liệu; frontend không tự suy ra từ role.
- **Bố cục chi tiết/form:** tách thông tin nghiệp vụ (trái) và tài chính (phải), tỷ lệ **khoảng 70:30**. Đây là định hướng, không phải kích thước cứng; co giãn theo màn hình và xếp dọc ở màn hẹp theo Common.
- **PR/PO (BA chốt INV2.6b, G3):** Common `DocumentFinanceLayout` — vùng "Tài chính" compact bên phải (264px, ngăn bằng đường kẻ) trong Thông tin chung cho Create/Edit/View; dưới `md` xếp xuống dưới vùng nghiệp vụ. Create/Edit: Tiền tệ, Nhập tỷ giá thủ công, Tỷ giá. View: Tiền tệ, Nguồn tỷ giá, Tỷ giá. `DocumentTotals` giữ dưới grid. Thiếu `VIEW_PRICE`: không render vùng (kể cả Tiền tệ — PRICE-AUTH-04, BA01), ẩn cột Tiền tệ ở List; các ô nghiệp vụ reflow.
- **Role Management:** dòng `PR/PO.CREATE` thiếu `VIEW_PRICE` tương ứng hiển thị cảnh báo và nút cấp quyền ngay trên dòng (cùng mẫu D03 thiếu VIEW), trước khi lưu.
- **Thiếu quyền:** ẩn **toàn bộ** vùng tài chính; vùng nghiệp vụ chiếm hết chiều ngang. Ẩn cả cột, label, totals, filter/sort giá ở List, grid dòng, Picker. Không để khoảng trống, ô "—" hay biểu tượng khóa từng ô. **Một** component cho cả hai trường hợp (render có điều kiện), không tạo hai phiên bản UI.
- **Create/Edit khi thiếu quyền:** không render ô nhập giá; request không chứa trường giá (backend từ chối nếu có, PRICE-AUTH-08).
- **Activity History:** giữ hiển thị hiện tại; không có trường giá để che (PRICE-AUTH-06).
- **ĐNNK:** ô thuế null hiển thị "Chưa khai báo", 0 hiển thị theo định dạng tiền; không tự điền 0. Người không có quyền xem giá thấy nhãn "Tài chính: Đầy đủ / Chưa đầy đủ" (không giá trị, không liệt kê trường thiếu) ở vùng nghiệp vụ. Trước thao tác gây reset thuế (GRR-FIN-08: đổi số lượng, thêm/bỏ dòng, đổi tỷ giá) hiển thị cảnh báo; người không xem giá chỉ thấy cảnh báo chung.
- **Duyệt kèm hoàn thiện tài chính** dùng chính dialog Duyệt của Common Workflow, mở rộng vùng nhập trường tài chính cho phép khi `canEditFinance`; không thêm nút "Lưu tài chính" riêng. *[HT] INV2.6d:* `DocActionDialog` nhận `extension` (nội dung, body gửi kèm cùng request, `valid` chặn nút Duyệt, `dirty` bật xác nhận đóng); ĐNNK dùng `GrrApproveFinance` (Nhập khẩu: tỷ giá, thuế GTGT NK, thuế NK từng dòng; Trong nước: thuế suất từng dòng), mọi ô bắt buộc vì Duyệt cần đủ tài chính. Đổi tỷ giá trong dialog đặt lại các khoản thuế (GRR-FIN-08). Vùng Tài chính ĐNNK dùng `DocumentFinanceLayout` với `rows` (≈60:40, panel tối đa 560px từ xl), `status` (chip trên tiêu đề) và `DocumentFinanceRow` (nhãn và giá trị cùng hàng, giá trị căn phải, dòng tổng nổi bật); PR/PO giữ panel 264px mặc định; hóa đơn/tờ khai là nhóm riêng dưới thông tin chung (`GrrDocInfoSection`).
- **Inventory (INV3.1):** theo cờ `canViewPrice` của API, danh sách hiển thị **Giá trị tồn tham khảo (VND)** sau các cột số lượng. Trên danh sách lô, giá trị mở hộp thoại chỉ đọc chứa đơn giá nguyên tệ cùng mã tiền tệ, tỷ giá nhập kho, đơn giá nhập kho tham khảo và giá trị tồn VND. Cột tài chính không dùng để lọc hoặc sắp xếp. Lịch sử giao dịch (INV5.5) thêm cột **Giá trị (VND)** trước Chứng từ nguồn qua cùng `priceColumn` và cờ `canViewPrice` của API.
- **PXK — chọn kho trước khi Lập (UAT-F03, INV5.6):** action Tạo phiếu xuất trên danh sách ĐNXK mở `GiWarehouseDialog` (`FormDialog`, footer Hủy bỏ → Tiếp tục, cao theo nội dung trong giới hạn viewport, nội dung cuộn, mô tả hai dòng: ĐNXK · Nhóm kho rồi hướng dẫn). Mỗi kho một dòng radio (mã · tên, Chi nhánh bên dưới), chỉ số "x/N dòng có hàng" (không nói "đủ hàng"), nút mở rộng độc lập với lựa chọn, có thể mở nhiều kho; bảng mở rộng STT, PN, Tên hàng (kèm mã PR khi đọc được), ĐVT, Còn được xuất, Khả dụng; không giá, không số lượng xuất, không lô/SN. Một kho đủ điều kiện → vào thẳng Lập. Lập nhận kho qua URL `warehouseId`, trường Kho chỉ đọc; URL thiếu kho mở lại popup, URL sai kho hiện cảnh báo trong trang và chỉ còn Hủy bỏ. Dữ liệu: một lần `GET /goods-issues/sources?requestId=&includeUnstocked=true` (cùng truy vấn, phạm vi và quy tắc tồn của Lập), nhóm theo kho ở client.
- **PXK (INV5.5):** tab Thông tin chung dùng `DocumentFinanceLayout rows` như ĐNNK/PNK, header nghiệp vụ chuyển các ô sang 4/12 cột khi có panel. Panel có một `DocumentFinanceRow` tổng: **Giá trị dự kiến (VND)** (Nháp, Bị từ chối, Chờ duyệt) hoặc **Giá trị xuất (VND)** khi Đã duyệt, gợi ý nguồn theo trạng thái và chip `FinanceStatus`. Chưa phân bổ đủ hiển thị "Chưa phân bổ đủ", không hiển thị 0. Lưới Hàng hóa thêm cột giá trị cùng nhãn. Lập/Sửa dùng cùng panel và cột Giá trị dự kiến (VND), tính trên client bằng `issueValueExact`/`issueValueVnd` (BigInt, làm tròn một lần); tổng chỉ có khi mọi dòng hợp lệ và phân bổ đủ. Tab Chi tiết hàng xuất kho: lưới lô thêm Đơn giá (VND) và Giá trị (VND) (header ngắn, tooltip nhãn đầy đủ, thu hẹp cột số lượng), lưới SN thêm Đơn giá (VND); View dùng nhãn đầy đủ theo trạng thái. Không có `GI.VIEW_PRICE` hoặc PXK Đã hủy: không render panel và cột.

## <a id="inv-ui-001"></a>INV-UI-001 — Nhập kho, tồn kho và truy vết (INV1, nghiệp vụ đã chốt; bố cục đề xuất cho INV2/INV3)

Nghiệp vụ: 03 §2a–§2c, §5a. Thực hiện theo skill `mini-erp-ui-ux`, COMMON-UI-CHECKLIST-001, COMMON-BUTTON-001 và Quality Gate trên trình duyệt thật; dùng lại Common trước khi thêm thành phần riêng. Mô tả dưới đây là bố cục đề xuất, không phải mockup bắt buộc.

- **ĐNNK, PNK:** List theo `ListPageLayout fill` + `FilterToolbar` + phân trang server (mẫu PO); View/Create/Edit theo COMMON-DETAIL-PAGE-001, tab Thông tin chung, Hồ sơ, Người phê duyệt, Ghi chú, Lịch sử; PNK thêm Chi tiết hàng nhập kho. Thông tin chung có **Diễn giải** (INB-DESC-01, PROD5.3): hàng riêng 12 cột cuối lưới nghiệp vụ trong `GrrGeneral` (dùng chung ĐNNK/PNK), `DescriptionInput` nhiều dòng, `maxLength` 1.000, bộ đếm khi vượt 90%; View dùng `ReadOnlyField multiline`; Create luôn trống (không kế thừa); PNK sửa khi đang tạo hoặc `canDeclareDetails`, Diễn giải chưa lưu chặn thao tác quy trình như chi tiết (trừ Gửi xem xét, gửi kèm). Breadcrumb chung cho PO, ĐNNK, PNK (B03; PO và ĐNNK xong ở INV2.6c, mục giữa về danh sách và giữ tham số lọc). Kho hiển thị thống nhất `mã · tên` trên danh sách, bộ lọc, form và View. Cột tiến độ PO (Đã nhập kho, SL còn phải nhập, Đang giữ chưa nhập, Còn được lập ĐNNK) có tooltip công thức ở header (`describeChild`, giữ tên cột).
- **Tạo ĐNNK từ PO (BA 09/12/2026, INV2.6, B10; nguồn theo COMMON-LIST-SOURCE-001 từ INV2.7):** List ĐNNK có nút **Tạo ĐNNK** mở **List PO** lọc `eligibleFor=GRR` (PO `DONE` đọc được theo `PO.VIEW` + scope, còn số lượng Còn được lập); nút ẩn khi thiếu `GRR.CREATE` hoặc `PO.VIEW`. Menu dòng PO có **Tạo ĐNNK** (cờ `canCreateGrr`) mở màn Create ĐNNK riêng theo COMMON-DETAIL-PAGE-001 (`/goods-receipt-requests/new?poId=`, PO nguồn cố định; mở không có `poId` → List PO lọc đủ điều kiện), grid hàng hóa kế thừa dòng PO còn được lập (PN, tên, ĐVT, Còn được lập; số lượng mặc định bằng Còn được lập, chỉ được giảm, được bỏ dòng không nhập). Kho nhập chọn tại header của màn Create (BA 09/12/2026). **Không** dùng popup gộp chọn PO, chọn kho và nhập số lượng (`CreateGrrDialog` legacy, thay thế ở INV2.6).
- **Loại mua hàng và tài chính ĐNNK (BA chốt INV2.6a):** PO có trường Loại mua hàng (Trong nước/Nhập khẩu) ở Thông tin chung, chỉ sửa ở Nháp/Bị từ chối; ĐNNK/PNK hiển thị chỉ đọc. Thông tin chung ĐNNK có nhóm Hóa đơn (Trong nước: số, ký hiệu, ngày hóa đơn VAT; Nhập khẩu: số/ngày hóa đơn thương mại, Có tờ khai, số/ngày tờ khai, mã loại hình hoặc lý do) ở vùng nghiệp vụ (dữ liệu nghiệp vụ, PQ05), và vùng Tài chính bên phải theo COMMON-PRICE-001 (tỷ giá, giá trị nhập hàng tham khảo, tổng thuế GTGT NK, tổng gồm thuế, trạng thái hoàn thiện); grid dòng thêm thuế NK (VND) cho Nhập khẩu, thuế suất sửa được cho Trong nước. PNK hiển thị cùng các nhóm ở dạng ReadOnlyField.
- **Nguồn PNK (INV2.7, COMMON-LIST-SOURCE-001, thay Source Page BA06):** List PNK có nút **Tạo PNK** mở **List ĐNNK** lọc `eligibleFor=GR` (Đã duyệt, chưa có PNK chưa hủy, đọc được); nút ẩn khi thiếu `GR.CREATE` hoặc `GRR.VIEW`. List ĐNNK có bộ lọc Loại mua hàng. Menu dòng ĐNNK có **Tạo PNK** (cờ `canCreateGr`) mở form Tạo PNK `/goods-receipts/new?grrId=` (GR-CREATE-01; Common Document page, footer Hủy bỏ → Lưu → Gửi xem xét, dirty guard). Menu dòng PO, ĐNNK và PNK có **Thu hồi**, **Hủy chứng từ** theo COMMON-ROW-ACTION-001. Mở Create khi ĐNNK không còn đủ điều kiện → error state Common có nút quay lại List ĐNNK, không tự chuyển sang PNK đã có (GR09).
- **Kho và người xử lý:** chọn kho bắt buộc trước khi chọn người xử lý; Common Role/User Picker lấy ứng viên theo kho. Đổi kho → bỏ lựa chọn không còn hợp lệ kèm thông báo tại trường. PNK hiển thị hai trường Người xem xét và Người duyệt, chọn tại tab Người phê duyệt (BA11); dialog Gửi xem xét chỉ xác nhận và cảnh báo.
- **Khai báo chi tiết PNK:** bảng `ScrollTable` theo dòng chi tiết; ô SN, vị trí lưu (chọn từ Danh mục Vị trí lưu Active của kho nhập), ngày bắt đầu/kết thúc bảo hành theo COMMON-EDITABLE-GRID-002. **Virtualized (UAT-06):** chỉ mount các dòng trong vùng nhìn + overscan 10 (`@tanstack/react-virtual`, chiều cao dòng đo thực tế, spacer giữ màu xen kẽ); mỗi dòng là component `memo`, sửa một dòng chỉ render dòng đó. Giá trị sửa nằm trong state trang nên dòng bị gỡ khi cuộn hiện lại đúng dữ liệu; Lưu/Gửi xem xét/Xem xét, cảnh báo thiếu SN và bộ lọc "Chỉ hiện dòng còn thiếu" tính trên toàn bộ dòng; lỗi API cuộn tới dòng rồi focus ô. Cột STT rộng 64px, căn phải, đủ 4 chữ số (UAT-07). Không phân trang. Tab dùng `DetailTabs keepMounted`: lần mở đầu vẽ loading cục bộ (`role=status`) rồi dựng bảng ở task sau frame đó (rAF → task, không thêm độ trễ); các lần quay lại giữ nguyên bảng, bộ lọc và vị trí cuộn. Khi tab ẩn, virtualizer bỏ qua kích thước 0 (vùng cuộn và dòng) để không dựng toàn bộ dòng. Grid nhập liệu khác có thể vượt vài trăm dòng dùng cùng cách (`ScrollTable containerRef`). Bộ lọc "Còn thiếu" chỉ hiện khi có thể sửa hoặc còn dòng thiếu. Dòng thiếu có dấu hiệu và bộ lọc "Còn thiếu". Đầu tab không có tiêu đề hay banner: toolbar gọn chiều cao cố định 38px, trái là icon + "Còn N dòng thiếu SN" hoặc "Đã khai báo đủ SN" (tooltip nêu quy tắc bắt buộc đủ SN khi Xem xét), phải là checkbox "Chỉ hiện dòng còn thiếu"; ẩn toàn bộ toolbar khi chứng từ không có dòng quản lý SN. Gửi xem xét khi còn thiếu: Confirm Dialog nêu số dòng thiếu. Ở Nháp/Bị từ chối, người lập và nhân viên kho có `GR.DECLARE_DETAILS` thấy ô nhập chi tiết (nhân viên kho chỉ có Lưu chi tiết, không có Gửi/Hủy). Ở Chờ xem xét, người được giao thấy ô nhập; footer có Từ chối và Xem xét (contained), không có Lưu. Validation thất bại khi Gửi xem xét/Xem xét/Duyệt (BA05): đóng dialog xác nhận, chuyển đến tab chứa lỗi, đánh dấu và focus ô lỗi đầu tiên xác định được; dữ liệu đang nhập giữ nguyên. Rời trang khi còn thay đổi → xác nhận.
- **Số lượng (INV2.4):** `shared/utils/quantity.ts` (`quantityIssue`, `QUANTITY_PRECISION = 2`, `formatQuantity`) là quy tắc chung (0,01 → 999.999.999,99, BA02); số lượng trong hint/thông báo hiển thị qua `formatQuantity` theo locale (10,5 / 10.5); ô số lượng ngoài lưới dùng `QuantityInput` (bọc `DocumentNumericInput`: nhập theo locale vi/en, báo lỗi khi blur, không tự làm tròn, `max`/`overText` chỉ cảnh báo vượt nguồn); lưới PR/PO/HĐ dùng `DocumentNumericInput` precision 2 + `quantityIssue`. Hàng SN chỉ nhận số nguyên dương: picker mã chính trả `isSerialTracked`; dialog Đổi mã hàng (`ChangeProduct`, nhận `quantity`) chặn tại chỗ kèm giải thích khi mã đích có SN mà số lượng lẻ. Tooltip lỗi lưới không bắt chuột, ẩn khi đang gõ, và ô luôn được bọc tooltip (title rỗng khi hợp lệ) để không remount/mất focus (B07, xem runbook INV2.4). Picker/ô số lượng ĐNNK hiển thị và giới hạn theo Còn được lập ĐNNK (+ phần chính ĐNNK đang giữ). Xác định mã chính có SN cho dòng số lẻ: chặn tại chỗ và giải thích.
- **Tiến độ trên PO (BA-04, INV-Q12):** cột Đã nhập, Đang giữ chưa nhập, Còn được lập (hoặc tooltip/thanh tiến độ tương đương) trên lưới dòng PO `DONE`, thanh tiến độ nhỏ trong ô; tab hoặc panel "Nhập kho" liệt kê ĐNNK/PNK liên quan theo quyền, có trạng thái và liên kết.
- **Tồn kho (INV3.1–3.3):** Tồn theo Kho + PN và theo lô hiển thị ba cột Thực tế, Đang giữ, Khả dụng; lịch sử giao dịch có lọc kho, mã hàng, thời gian, loại chứng từ; tra cứu SN có trạng thái hiện tại và dòng thời gian nhập/xuất.
- **Kiến trúc Tồn kho (BA chốt sau UAT INV3.3):** Module Tồn kho ngang cấp Kho vận, có ba menu con theo lộ trình. **Tồn hiện tại** gồm Tổng hợp Kho + PN, Theo lô, Theo SN. **Lịch sử giao dịch** gồm Theo giao dịch và Theo SN. **Tra cứu SN** triển khai tại INV3.4 để xem thông tin và vòng đời của một SN. Drill-down kế thừa khóa dữ liệu chính xác ở cấp đích và Back phục hồi ngữ cảnh nguồn.
- **Tồn hiện tại (INV3.1):** `/inventory` mặc định Tổng hợp, `view=lots` chuyển Theo lô. Link PN trong Tổng hợp chuyển Theo lô với `warehouseId` và `productId` chính xác. Dùng `ListPageLayout fill`, `FilterToolbar`, `SearchInput` và `DataTable fill`. Ưu tiên ô tìm PN/tên hàng (lô tìm thêm mã PNK) và Kho. HĐ nguồn, Sales nguồn và PNK gốc nằm trong bộ lọc mở rộng, tìm phía server với kết quả giới hạn, hiển thị lựa chọn đã áp dụng khi thu gọn. Truy vấn, lọc, sort và phân trang ở server, lưu trên URL theo COMMON-LIST-001/002. Xem [hợp đồng API](../runbooks/inv3.1-stock-and-lots.md#hợp-đồng-api).
- **Lịch sử giao dịch (INV3.2):** `/inventory-transactions` tái sử dụng Common List của Tồn hiện tại. Tìm PN hoặc tên hàng và lọc Kho, Giao dịch (Nhập kho hoặc Xuất kho), Từ ngày và Đến ngày theo ngày Việt Nam. Link **Lịch sử** trên mỗi dòng Tồn hiện tại truyền chính xác Kho + PN, thêm ID lô khi mở từ Theo lô. Các khóa được giữ trên URL và Back phục hồi danh sách nguồn. Số lượng hiển thị dấu `+` khi nhập, `−` khi xuất. Mã PNK/PXK áp dụng COMMON-DOC-REF-001. Xem [hợp đồng INV3.2](../runbooks/inv3.2-inventory-transactions.md#hợp-đồng-api).
- **Theo SN (INV3.3):** `/inventory?view=serials` hiển thị SN trong kho hoặc đang giữ chỗ. Từ dòng lô quản lý SN, link PN mở đúng Kho + PN + Lô. Bấm SN mở `/inventory-transactions?view=serials` với thêm `serialId`. Trên Lịch sử giao dịch, chuyển **Theo SN** để tra cả SN đã xuất cùng trạng thái hiện tại, thời điểm và giao dịch còn hiệu lực. PN trong hai danh sách SN mở đúng lô. Giữ bộ lọc và điều hướng Back qua URL. Mã PNK/PXK dùng COMMON-DOC-REF-001. Xem [hợp đồng INV3.3](../runbooks/inv3.3-serial-history.md#hợp-đồng-api).
- **Đối ứng INV3.3:** Tồn hiện tại → Theo SN có lọc trạng thái Trong kho/Đang giữ chỗ ở server và lưu trên URL. Cột trạng thái ở Lịch sử giao dịch → Theo SN mang nhãn **Trạng thái hiện tại**. Chip lô ưu tiên mã **PNK gốc** từ dữ liệu được phép đọc, giữ ID lô trong truy vấn. Khi không có định danh được phép hiển thị, chip vẫn cho bỏ lọc lô.
- **Tra cứu SN (INV3.4):** Một ô tra cứu SN phía trên, phân biệt PN khi SN trùng. Sau tra cứu, vùng trái khoảng 35–40% hiển thị SN, PN, tên hàng, trạng thái, HĐ nguồn/HĐ đích, kho, vị trí và bảo hành nếu xác định được. Với SN đã xuất, ghi rõ thông tin gần nhất và phân biệt với dữ liệu hiện tại. Vùng phải khoảng 60–65% hiển thị truy vết hai cấp. Áp dụng D04 cho HĐ nguồn và HĐ đích ở vùng thông tin SN. Trong vùng luồng truy vết áp dụng TRACE-04 cho từng nút. Tỷ lệ là định hướng, màn hẹp xếp vùng theo thứ tự đọc. Điều hướng từ Inventory truyền SN đã chọn theo khóa chính xác và Back phục hồi ngữ cảnh.
  - **Cấp chứng từ:** từ chứng từ gần nhất về nguồn gốc, nối PXK, ĐNXK, PNK, ĐNNK, PO, PR và HĐ theo liên kết thực tế, phân nhánh khi cần. Ưu tiên trạng thái và chứng từ gần nhất. Mỗi nút được phép đọc có tên loại, mã, trạng thái và liên kết chi tiết. Timeline dọc đọc từ chứng từ gần nhất về nguồn gốc. Dành cột riêng cho node và trục nối bên trái card workflow. Đường nối chỉ xuất hiện giữa các chứng từ có quan hệ xác thực. Tra cứu một SN chỉ hiển thị trạng thái, giữ số lượng và tiến độ tại truy vết dòng PR. Trên desktop đủ chiều cao, giữ vùng thông tin SN khi cuộn luồng trong vùng cuộn chính. Nút ngoài quyền chỉ có mã và trạng thái theo TRACE-04.
  - **Cấp workflow:** dùng workflow riêng từng loại chứng từ và ưu tiên Common Workflow Stepper 30px. Phân biệt bước hoàn thành, đang chờ, chưa thực hiện. Đọc người thực sự xử lý và thời điểm từ lịch sử vòng hiện hành, kể cả sau thu hồi/duyệt lại. Mặc định mở workflow ở Tra cứu SN và thu gọn ở truy vết dòng PR. Che dữ liệu workflow của nút ngoài quyền.
- **Truy vết theo dòng PR (INV3.4):** duy trì điểm mở từ dòng PR, dòng PO, PNK, lô và SN theo TRACE-05. Trình bày các giai đoạn và nhánh, gồm số lượng dự kiến/đang xử lý/thực tế theo TRACE-02. Điểm mở dùng nút outlined có biểu tượng và tooltip giải thích phạm vi toàn bộ dòng PR. Trên bảng hàng hóa, nút truy vết dòng nằm ở cột **Mã hàng (PN)**, sau mã (mã cắt bằng dấu … khi hẹp, nút không bị che) — PR, PO, bảng hàng ĐNNK/PNK (UAT-04). Cột này rộng 184px trên cả ba bảng, đủ PN khoảng 14 ký tự cùng nút. Dialog giữ ngữ cảnh hàng hóa trên đầu, nhận diện gốc HĐ/PR rồi tách hai vùng Mua và nhập kho / Xuất kho. Đường cây có cột riêng, nối đúng cha–con tới chứng từ, lô và phân bổ. Vùng hẹp xếp hai nhánh theo chiều dọc. Vùng nội dung dialog cuộn khi cây dài. Tra cứu SN bổ sung góc nhìn theo hàng hóa, đồng thời giữ phạm vi truy vết theo dòng PR.
- **Thông tin hàng hóa hiện tại (INV3.5, UI03–05 · BA PASS).** Tra cứu SN hiển thị vị trí và bảo hành trực tiếp trong card Thông tin hàng hóa. Menu dòng lô không SN gồm Thông tin hàng hóa (Common Dialog) và Lịch sử cập nhật. Theo SN dùng liên kết Tra cứu SN. Người đủ quyền và trạng thái cho phép thấy input ngay khi mở. Các trường hợp chỉ đọc hiển thị text. Cập nhật chỉ bật khi có thay đổi hợp lệ. Hủy bỏ khôi phục dữ liệu đã lưu. Khi lưu thành công, giữ card hoặc dialog mở, đồng bộ dữ liệu và đánh dấu sạch. Common Dirty Guard bảo vệ đóng dialog, đổi SN và rời màn. Lịch sử ưu tiên cột Nội dung thay đổi và ẩn cột Hành động. SN đã xuất hiển thị bảo hành lúc xuất và vị trí —.
  - **Quyền và trạng thái chỉnh sửa (UAT-09, BA chốt):** không có quyền cập nhật → hiển thị read-only, ẩn Hủy bỏ/Cập nhật. Có quyền → nhóm **Thông tin có thể cập nhật** có tiêu đề riêng; chưa thay đổi → hai nút disabled kèm chú thích **Chưa có thay đổi** bên trái nút; có thay đổi hợp lệ → bật nút tương ứng (Hủy bỏ bật khi có thay đổi, Cập nhật khi thay đổi hợp lệ); hoàn nguyên đúng giá trị đã lưu → về trạng thái chưa thay đổi. Kết quả theo UI-15. Dialog cập nhật ở Tồn theo lô dùng `FormDialog` (Common), giữ hành vi nút của nó và đặt "Chưa có thay đổi" vào `footerAside`.
- **Chi nhánh:** danh mục theo COMMON-MASTER-DATA-001; form kho thêm trường Chi nhánh bắt buộc; khi kho đã dùng trên chứng từ, trường khóa kèm giải thích (BRANCH-002). Ngừng Chi nhánh còn kho Active hiển thị lỗi nêu kho. Cấu hình quy trình: nhóm theo Chi nhánh có bộ chọn Chi nhánh ở đầu, thành viên và xem trước ứng viên theo Chi nhánh, cảnh báo thiếu quyền/scope (B06). *[HT] INV2.2:* Chi nhánh đang chọn nằm trên URL (`branch`) và giữ khi đổi loại chứng từ; Chi nhánh Inactive còn thành viên ghi "(ngừng hoạt động)", editor khóa Thêm kèm giải thích; hộp "Điều kiện ứng viên" nêu điều kiện nhóm và điều kiện trên chứng từ; chưa có Chi nhánh → cảnh báo thay bảng bước; lịch sử ghi Chi nhánh của từng lần lưu. Bộ chọn Chi nhánh và ghi chú dùng CSS grid (nhãn hàng riêng, ghi chú căn giữa theo ô chọn; màn hẹp xếp dọc). **Sơ đồ quy trình** (HĐ, PR, PO, ĐNNK, PNK, ĐNXK, PXK; PROD5.3 WF-VIZ): luôn hiển thị kể cả khi chưa có Chi nhánh/Nhóm kho (node nhóm ghi "Cấu hình theo Chi nhánh/Nhóm kho"), cảnh báo thiếu master-data chỉ thay bảng bước. Một `WorkflowDiagram` khai báo theo dữ liệu, node người lập (viền xám) tách khỏi node nhóm ứng viên (nền xanh nhạt), bước hoàn tất xanh lá, phân công HĐ nét đứt, có chú giải; node 224–260px, màn hẹp cuộn trong vùng sơ đồ. Chi tiết: [runbook INV2.2 §5a](../runbooks/inv2.2-branch-workflow-candidates.md#5a-sơ-đồ-quy-trình-cách-tái-hiện).

## <a id="out-ui-001"></a>OUT-UI-001 — Xuất kho theo Common (INV5.1, nghiệp vụ đã chốt; bố cục đề xuất cho INV5.3/5.4)

**Action availability (BA INV5.4).** Trên PXK, quyền, trạng thái chứng từ và thao tác đang xử lý quyết định khả năng bấm Lưu/Gửi duyệt. Kiểm dữ liệu khi bấm và dẫn tới lỗi đầu tiên. Lưu bản nháp không đổi giữ người dùng trong editor và không phát sinh mutation. Chính sách trên các chứng từ khác được xem xét riêng.

PXK có Diễn giải tùy chọn lưu cùng chứng từ. Tab theo thứ tự Thông tin chung, Chi tiết hàng xuất kho, Hồ sơ, Người phê duyệt, Ghi chú, Lịch sử. Gửi duyệt xác nhận người đã chọn ở Approval Card.

**Đối ứng BA INV5.4.** Header PXK dùng Common Form ở Create/Edit/View với ngữ cảnh nguồn trong phạm vi đọc. Goods Grid giữ định danh dòng ĐNXK và tham chiếu PR/Trace theo quyền nguồn. Tab Chi tiết hàng xuất kho dùng master-detail. Master có tìm kiếm, tiến độ phân bổ và điều hướng dòng chưa đủ. Detail chỉ mount bảng của dòng đang chọn. View dùng bản phân bổ đã lưu. Danh sách PXK lọc Kho trên toàn tập trong scope và lưu trạng thái lọc trên URL. [Đối ứng và evidence](../runbooks/inv5.4-gi-common-document.md#đối-ứng-ba-gi-ui01gi-ui06).

Quy tắc: [03 §3, §3b, §4](../03-BUSINESS-RULES.md), luồng [02 §B.5](../02-BUSINESS-FLOWS.md). Dùng lại Common, không tạo component riêng khi Common đáp ứng.

- **ĐNXK:** HĐ List → Row Action Menu "Tạo ĐNXK" (BA-C3-06; trước COM3.3 nhãn "Xuất hàng cho HĐ") → popup chọn dòng PR (COMMON-PICKER-001; chỉ chọn dòng, không nhập số lượng) → Create theo COMMON-DETAIL-PAGE-001. Nhóm kho hiển thị chỉ đọc; không có trường kho vật lý; số lượng dùng `QuantityInput` (QTY-001). Không có cột giá. Hạn mức dòng PR và dòng HĐ xác định số mặc định. Tab Người phê duyệt dùng Common Workflow Card và Person Picker, hiển thị người dự kiến khi chưa gửi và người đang nhận việc khi Chờ duyệt.
- **Chi tiết ĐNXK:** tab theo 02 §F. Dòng hiển thị kho thực tế/PNK nguồn (trống khi chưa nhập) và tiến độ; tiến độ theo kho chỉ ở trang chi tiết (OUT-GIR-03). Mã PNK/PXK trên Document Page luôn là hyperlink theo COMMON-DOC-REF-001. Tham chiếu được trả định danh điều hướng, mã và trạng thái. Màn đích kiểm VIEW + scope độc lập và trả 403 khi thiếu quyền. Trên màn truy vết SN/dòng PR, nút ngoài quyền chỉ hiện mã và trạng thái, không có định danh điều hướng, hyperlink hay chi tiết theo TRACE-04.
- **Grid ĐNXK:** dùng thứ tự dòng, mã PR, mặt hàng HĐ, PN thực tế, tên hàng và ĐVT nhất quán giữa Tạo/Sửa/Xem. Picker tìm được PN HĐ và PN thực tế. Tạo/Sửa hiển thị hạn mức còn được đề nghị. Xem hiển thị số đề nghị, số đã xuất và tham chiếu PNK/kho đầu tiên. Bảng tiến độ theo kho dùng cùng số thứ tự dòng để phân biệt khi trùng PN, hiển thị riêng đã nhập, đã lập phiếu (PXK chờ duyệt hoặc đã duyệt) và đã xuất (PXK đã duyệt). Lượng nhập lấy từ PNK đã duyệt và dùng để tham khảo nguồn nhập. Mã PR và thao tác truy vết dòng PR dùng quyền nguồn hiện hành. Tab Phiếu xuất dùng bảng tham chiếu chứng từ theo COMMON-DOC-REF-001.
- **Form và thao tác ĐNXK:** mở trực tiếp chế độ Sửa khi API cho phép. Tab Thông tin chung dùng Common Form Layout cho HĐ, Nhóm kho, loại hàng, khách hàng, Sales, PM và diễn giải. Diễn giải nhiều dòng ở cả Tạo/Sửa/Xem. Người lập nằm trong Approval Card. Chuyển giao nằm ở Approval Card. Từ chối, Duyệt và Xác nhận hoàn thành nằm trong Common Footer theo quyền và trạng thái. Thu hồi ẩn sau khi hoàn thành. Trường hợp còn PXK hoặc đã xuất, Thu hồi bị khóa với lý do tại nút. Common Result Popup hiển thị tên thao tác, mã chứng từ khi đã có mã và trạng thái mới nếu thay đổi. Xung đột phiên bản nhận diện theo mã lỗi; lỗi hạn mức hiển thị nguyên nhân nghiệp vụ. Tạo PXK qua Source List theo INV5.4.
- **PXK:** Common List mở danh sách ĐNXK với bộ lọc `eligibleFor=GI`. Tác vụ trên dòng ĐNXK đủ điều kiện mở Create với `requestId`. Kho được chọn trong các kho thuộc Nhóm kho của ĐNXK, được phân công và có dòng đủ điều kiện. Create nạp số lượng theo OUT-GI-03. Chi tiết hàng xuất cho phép chọn lô và SN; người lập chọn cả trường hợp chỉ có một lô. Hạn mức, tồn và workflow kiểm lại khi Gửi duyệt. Màn hình dùng Common Document, hồ sơ, ghi chú và lịch sử. Tab Phiếu xuất của ĐNXK thêm kho, số dòng hàng và ngày tạo khi người xem có quyền đọc PXK tương ứng. Giá trị xuất theo COMMON-PRICE-001 với `GI.VIEW_PRICE` ([INV5.5](../runbooks/inv5.5-outbound-valuation.md)). [Runbook INV5.4](../runbooks/inv5.4-gi-common-document.md).
- **Danh mục Nhóm kho:** COMMON-MASTER-DATA-001; form kho thêm trường Nhóm kho, khóa kèm lý do khi kho đã dùng (WH-GROUP-003); cấu hình Nhóm kho dự án hiển thị riêng, chỉ người có quyền quản trị kho thao tác.
