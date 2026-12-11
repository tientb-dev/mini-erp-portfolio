# Technical Discovery — List Page thay Source Page (PO → ĐNNK, ĐNNK → PNK)

Trạng thái: **BA đã chốt hướng (§0), chờ chốt cuối và cập nhật canonical docs trước implementation**.

## Final BA Decisions (INV2.7, 11/12/2026) — đã chuyển vào canonical docs

Nguồn sự thật: FRONTEND.md [COMMON-LIST-SOURCE-001](../architecture/FRONTEND.md#common-list-source-001), [COMMON-ROW-ACTION-001](../architecture/FRONTEND.md#common-row-action-001), §Danh sách phân trang phía server (URL history), 02 §5a/§6, 03 GR-AUTH-01/GRR-SRC-01/DOC-LIST-ACT-01, 04 (GRR.CREATE, GR.CREATE), 05 I-GRR-18/20, I-GR-02a, I-LST-01…04. Báo cáo này chỉ còn giá trị lịch sử khảo sát.

- Triển khai trong INV2.7: URL history (push khi đổi lọc/trang/áp dụng tìm kiếm, replace khi chuẩn hóa), RowActionMenu, List ĐNNK → Tạo PNK + lọc Loại mua hàng, List PO → Tạo ĐNNK, xóa hai Source Page/route/endpoint, **Thu hồi/Hủy trên List PO và ĐNNK ở mọi trạng thái nghiệp vụ cho phép** (kể cả đã duyệt/hoàn tất), lý do theo nghiệp vụ hiện hành.
- HĐ: PR là thông tin bổ sung của HĐ, không phải chứng từ kế tiếp; giữ Tạo PR ở tab PR Detail HĐ, không thêm vào List HĐ, không áp dụng Source Selection. **Supersede** mọi đề xuất HĐ → Tạo PR trước đây.
- Backlog sau INV2.7: menu List HĐ (Xem chi tiết, Chốt HĐ, Hủy HĐ; bỏ sticky cột Trạng thái), List PR, List PNK; khảo sát điều kiện Hủy PR; đánh giá tác động tồn kho khi Thu hồi PNK Đã duyệt (tạm giữ ở Detail); đồng bộ URL history List HĐ/PR.

## 0. BA Decisions (11/12/2026)

- Dùng trực tiếp List nguồn: PO List cho Tạo ĐNNK, ĐNNK List cho Tạo PNK. Không Source Mode, không Source Page, không breadcrumb/Back riêng.
- URL query map 1-1 với filter hiển thị. `eligibleFor=GRR|GR` là filter **hiển thị rõ trên toolbar, bỏ được**; list API trả `canCreateGrr`/`canCreateGr`. Action tạo có ở List thông thường, không phụ thuộc điểm điều hướng.
- Giữ nguyên permission, scope, điều kiện. Không tự cấp quyền xem nguồn. Ẩn nút Tạo ở List đích khi thiếu quyền tạo **hoặc** quyền xem nguồn (ĐNNK: `GRR.CREATE` ∧ `PO.VIEW`; PNK: `GR.CREATE` ∧ `GRR.VIEW`).
- Thêm filter Loại mua hàng trên ĐNNK List.
- Xóa hai Source Page, route `goodsReceiptRequestSources`/`goodsReceiptSources`, endpoint `source-purchase-orders`/`source-requests`; không redirect. `PurchaseDocPages` hiện redirect `/goods-receipt-requests/new` không `poId` về Source Page ([PurchaseDocPages.tsx:52-54](../../apps/web/src/features/procurement/PurchaseDocPages.tsx#L52-L54)) → đổi sang `/purchase-orders?eligibleFor=GRR`.
- URL history theo FRONTEND §151: `push` khi đổi filter/trang/sort; gõ tìm kiếm `replace`; chuẩn hóa URL `replace`.
- Backend: một biểu thức điều kiện mỗi luồng dùng chung cho filter, cờ, validation khi tạo; cờ tính trong cùng query list (không N+1).
- Không đổi luồng tạo PO từ Nhu cầu mua.

Các câu hỏi §6 bên dưới đã được trả lời bởi §0. Kế hoạch triển khai và canonical docs cần cập nhật: xem [list-action-menu-discovery.md §8-9](list-action-menu-discovery.md). Không sửa implementation/specification. Khảo sát trên working tree ngày 11/12/2026 (gồm thay đổi INV2.7 chưa commit).

## 1. Hiện trạng

| | PO → ĐNNK | ĐNNK → PNK |
|---|---|---|
| Nút Tạo ở List đích | `GrrList` → `/goods-receipt-request-sources` ([GrrPages.tsx:100](../../apps/web/src/features/procurement/GrrPages.tsx#L100)) | `GrList` → `/goods-receipt-sources` ([GrPages.tsx:90](../../apps/web/src/features/procurement/GrPages.tsx#L90)) |
| Source Page | `GrrSourcePoPage` ([GrrPages.tsx:127-166](../../apps/web/src/features/procurement/GrrPages.tsx#L127-L166)) | `GrSourcePage` ([GrPages.tsx:126-185](../../apps/web/src/features/procurement/GrPages.tsx#L126-L185)) |
| Route (page key) | `goodsReceiptRequestSources`, quyền `GRR.CREATE` ([routes.ts](../../apps/web/src/app/routes.ts)) | `goodsReceiptSources`, quyền `GR.CREATE` |
| API nguồn | `GET /goods-receipt-requests/source-purchase-orders` (`GRR.CREATE`, scope `PO.VIEW`, điều kiện `OPEN_PO` = PO `DONE` còn dòng chưa giữ hết) — [grr.service.ts:53,77-101](../../apps/api/src/modules/inbound/grr.service.ts#L53) | `GET /goods-receipts/source-requests` (`GR.CREATE`, scope `GRR.VIEW`, ĐNNK `APPROVED` chưa có PNK chưa hủy) — [gr.service.ts:51-71](../../apps/api/src/modules/inbound/gr.service.ts#L51-L71) |
| Filter nguồn | `q`, `supplierId` | `q`, `warehouseId`, `purchaseType` |
| Action dòng | Điều hướng `/goods-receipt-requests/new?poId=` (Create page, chưa ghi DB) | `POST /goods-receipts` ngay, mở PNK vừa tạo |
| Kiểm tra lại khi ghi | `poLinesAvailable` + save kiểm `assertReadablePo`, còn được lập | `GrService.create` khóa ĐNNK `FOR UPDATE`, kiểm scope, trạng thái, PNK trùng ([gr.service.ts:77-81](../../apps/api/src/modules/inbound/gr.service.ts#L77-L81)) |

Danh sách nguồn chính thức của chứng từ:
- PO List `PoList` gọi `GET /purchase-orders/list` (`PO.VIEW`; filter `q, supplierId, buyerId, status, receipt, from, to`) — [PoList.tsx](../../apps/web/src/features/procurement/PoList.tsx), [procurement.controller.ts:41-51,354-358](../../apps/api/src/modules/procurement/procurement.controller.ts#L41-L51).
- ĐNNK List `GrrList` gọi `GET /goods-receipt-requests` (`q, status, warehouseId, assignedToMe`).

Tái sử dụng: Source Page dùng chung `useListParams`, `ListPageLayout`, `FilterToolbar`, `DataTable`, `useServerList`; nhưng **cột, filter, query SQL là bản sao thứ hai** của List nguồn (PO: 2 bộ cột/filter; ĐNNK: 2 bộ). `GrList` còn chép lại nguyên `useListParams` thay vì import ([GrPages.tsx:58-67](../../apps/web/src/features/procurement/GrPages.tsx#L58-L67)).

## 2. Đồng bộ filter với URL

- PO, ĐNNK, PNK List và hai Source Page đều giữ `q`, filter, `page`, `size` trên URL (`useSearchParams`) → **refresh giữ nguyên trạng thái**, link chia sẻ được, quay lại từ chi tiết giữ filter (link mã chứng từ mang `?params`).
- **Lệch spec:** mọi `filter()`/`onPage()` dùng `setParams(..., { replace: true })` ([GrrPages.tsx:56-70](../../apps/web/src/features/procurement/GrrPages.tsx#L56-L70), [PoList.tsx:52-60](../../apps/web/src/features/procurement/PoList.tsx#L52-L60)), trong khi [FRONTEND.md:151](../architecture/FRONTEND.md) yêu cầu đổi lọc/trang/sort là `push`, chỉ gõ tìm kiếm là `replace`. Hệ quả: Back/Forward **không** đi qua từng trạng thái filter; Back rời khỏi trang. Lỗi có sẵn, độc lập với đề xuất, sửa 1 chỗ trong `useListParams` + `PoList`.
- Nhập URL tay: PO List đọc filter trực tiếp từ URL nên `/purchase-orders?status=DONE&receipt=NOT_RECEIVED` đã chạy được hôm nay. Giá trị sai được API chặn bằng DTO (`@IsIn`, `@IsInt`) → lỗi 400 hiển thị ở `ListPageLayout error`, không lộ dữ liệu.

## 3. Khả năng dùng trực tiếp List Page

Có thể, với 2 bổ sung nhỏ mỗi luồng:

1. **Filter "đủ điều kiện lập X"** trên API list nguồn, tái dùng đúng điều kiện SQL đang có:
   - `GET /purchase-orders/list?eligibleFor=GRR` → thêm `AND ${OPEN_PO}` (cần export `OPEN_PO`/`heldSql` cho procurement, hoặc dời vào module dùng chung; chú ý hướng phụ thuộc procurement ↔ inbound).
   - `GET /goods-receipt-requests?eligibleFor=GR` → thêm điều kiện `APPROVED AND NOT EXISTS PNK chưa hủy` (copy từ `sourceGrrs`).
   - Không trùng filter hiện có: `status=DONE`/`receipt=NOT_RECEIVED|PARTIALLY_RECEIVED` **không tương đương** `OPEN_PO` (còn được lập tính theo lượng đã giữ bởi ĐNNK chưa hủy, không theo nhập kho thực).
2. **Contextual action theo dòng**: API trả cờ `canCreateGrr`/`canCreateGr` mỗi dòng = có quyền `GRR.CREATE`/`GR.CREATE` **và** dòng thỏa điều kiện trên (một biểu thức `CASE WHEN … THEN true` trong SELECT; người không có quyền tạo → luôn `false`, không tính thêm). FE hiện `ActionButton` khi cờ = true, ở mọi trạng thái filter (yêu cầu "không phụ thuộc điểm điều hướng").

Authorization và nghiệp vụ:
- **Không nới quyền**: List nguồn dùng đúng scope đang dùng ở Source Page (PO: `PO.VIEW`; ĐNNK: `GRR.VIEW`). Hiện Source Page thực chất cũng cần quyền xem nguồn (scopeFilter trả rỗng nếu thiếu), nên tập người dùng thấy action không đổi.
- Cờ chỉ để hiển thị; điểm chặn thật vẫn là Create/POST (đã kiểm scope, trạng thái, khóa hàng, chống trùng). Dòng hết điều kiện giữa lúc xem và bấm → lỗi API như hiện nay (`GrSourcePage` đã có `ActionResultDialog` + refetch, chuyển nguyên sang).
- Khác biệt cần BA chốt: người có `GR.CREATE` nhưng **không** có `GRR.VIEW` (hoặc `GRR.CREATE` không có `PO.VIEW`) hôm nay mở được Source Page (rỗng); phương án mới họ không vào được List nguồn → nút "Tạo" ở List đích cần ẩn khi thiếu quyền xem nguồn.
- Filter options: Source Page ĐNNK lấy danh sách kho từ tập nguồn đủ điều kiện; List ĐNNK lấy từ toàn bộ ĐNNK đọc được. Chấp nhận được nếu BA đồng ý (thêm 1 lựa chọn kho không có dòng).

## 4. So sánh

| Tiêu chí | Hiện tại (Source Page riêng) | Đề xuất (List nguồn + `eligibleFor` + action) |
|---|---|---|
| Code | 2 page + 2 route + 2 endpoint + 2 DTO nhân bản cột/filter/SQL | Xóa 2 page, 2 route, 2 endpoint; thêm 1 query param + 1 cờ trên mỗi list API, 1 cột action trên 2 List |
| Nhất quán UX | 2 bộ cột/filter khác nhau cho cùng PO/ĐNNK | Một List duy nhất cho mỗi chứng từ; tạo kế tiếp từ bất kỳ đâu |
| Rủi ro | Thấp (đã chạy, có test) | Trung bình: đổi API list (FE+test), xóa route (bookmark cũ → "không tìm thấy"), quyết định quyền ở §3, cột action trên List vốn không có |
| Bảo trì | Mỗi thay đổi điều kiện/cột sửa 2 nơi; dễ lệch (đã lệch `useListParams`) | Điều kiện đủ-điều-kiện ở 1 nơi mỗi luồng; cột 1 nơi |
| Hiệu năng | Query riêng gọn | Thêm `EXISTS`/`CASE` trên list; với `OPEN_PO` có subquery `heldSql` mỗi dòng — chỉ tính khi user có quyền tạo, trên tối đa 100 dòng/trang |

## 5. Đề xuất tối thiểu

Chuẩn hóa chung (một quy ước, không framework):
- List nguồn nhận `eligibleFor=<TARGET>` (URL + API) và trả `canCreate<Target>` mỗi dòng; điều kiện SQL đặt cạnh service đích, dùng chung cho filter, cờ và kiểm tra khi tạo.
- Nút "Tạo X" ở List đích = `navigate('/<source-list>?eligibleFor=X')`; chip/filter "Đủ điều kiện lập X" trên List nguồn bỏ chọn được.
- Sửa `useListParams` theo FRONTEND §151 (push cho filter/trang, replace cho gõ tìm) và cho `GrList`, `PoList` dùng chung hook.

Kế hoạch (mỗi bước 1 PR nhỏ, có test API + UI):
1. **PR-0 (độc lập, nên làm dù chọn phương án nào):** `useListParams` push/replace đúng spec, `GrList`/`PoList` dùng chung hook, test Back/Forward.
2. **PR-1 ĐNNK → PNK** (đơn giản hơn: điều kiện không phụ thuộc module khác): `GrrListQuery.eligibleFor`, cờ `canCreateGr`, cột action trên `GrrList` chuyển mutation + dialog lỗi từ `GrSourcePage`; xóa `GrSourcePage`, route `goodsReceiptSources`, endpoint `source-requests`, i18n/test liên quan.
3. **PR-2 PO → ĐNNK**: `PoListQuery.eligibleFor`, cờ `canCreateGrr` (giải quyết vị trí `OPEN_PO`), action trên `PoList` → `/goods-receipt-requests/new?poId=`; xóa `GrrSourcePoPage`, route, endpoint; `PurchaseDocPages` chuyển redirect `new` không `poId` sang `/purchase-orders?eligibleFor=GRR`.
4. Cập nhật FRONTEND.md (thay mục "Nguồn PNK BA06" và luồng ĐNNK), runbook INV liên quan, ảnh UAT.

Không làm: generic "next-document" registry, cấu hình action theo metadata, multi-select tạo hàng loạt — chưa có nhu cầu.

## 6. Cần BA quyết định

1. Chọn giữ Source Page hay chuyển sang List nguồn (§4).
2. Người có quyền tạo đích nhưng không có quyền xem nguồn: ẩn nút Tạo (đề xuất) hay cấp thêm quyền xem?
3. List ĐNNK hiện không có filter "Loại mua hàng" như Source PNK: có bổ sung không?
4. Bookmark `/goods-receipt-sources`, `/goods-receipt-request-sources`: xóa hẳn (đề xuất, theo nguyên tắc không duy trì hai phiên bản) hay redirect sang List nguồn?
5. Làm PR-0 ngay độc lập?
