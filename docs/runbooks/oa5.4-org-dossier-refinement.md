# OA5.4 — Cơ cấu tổ chức & Cấu hình hồ sơ chứng từ

**Trạng thái: BA ACCEPTED** (D14 đã duyệt; câu cảnh báo di chuyển chỉnh theo BA khi đóng checkpoint). Nhánh `feat/admin-ux-refinement`. OA5.3 đã đóng (BA ACCEPTED) và commit `7ac8914`, working tree sạch trước khi bắt đầu. OA5.4 **chưa commit**.

Căn cứ: [OA5.0](oa5.0-current-state-review.md) §3–§5.5, §6 (D04, D07), §8 OA5.4, §10 (F34 bắt buộc) · [OA5.1](oa5.1-common-admin-ui.md) · [OA5.3](oa5.3-user-effective-access.md) §8.5 (fixture Test).

Không đổi nghiệp vụ, permission, Data Scope, schema, migration, API. Không mở lại OA4 hay màn đã nghiệm thu ở OA5.2/OA5.3. Không thêm Common component mới.

## 1. Ma trận findings và acceptance criteria

| Mã | Tiêu chí | Kết quả | Bằng chứng |
|---|---|---|---|
| F17 | Chọn đơn vị cha có tìm kiếm theo mã/tên, phân cấp, đường dẫn. Giữ điều kiện hợp lệ | Đạt | MUI `Autocomplete` (có sẵn, không thêm dependency). Lựa chọn xếp theo thứ tự cây (DFS) và thụt lề theo cấp. Mỗi lựa chọn có mã · tên và dòng đường dẫn cha (`CTY › KD`). Tìm theo mã, tên hoặc đường dẫn. Popup rộng bằng ô nhập; tên dài cắt ellipsis, có `title` đầy đủ. Ô hiện đường dẫn của cha đã chọn. Điều kiện giữ nguyên: loại chính nó và cây con; đơn vị ngừng hoạt động chỉ hiện nếu đang là cha đã lưu; backend vẫn kiểm. Test + Chromium (cây 5 cấp, tên > 100 ký tự). |
| F18 | Xác nhận đổi cha bằng `ImpactConfirmDialog`: vị trí trước/sau, cây con, số liệu xác định được | Đạt | Tóm tắt "Chuyển đơn vị cha" (thêm "Cập nhật thông tin đơn vị" nếu sửa cả tên/mô tả/trưởng đơn vị). Khối **Vị trí trong cây** gồm Trước `CTY › KD › KD1 › KD1-NA`, Sau `CTY › MH › KD1-NA`, và câu "Chuyển từ … sang …". Khối **Nhánh di chuyển cùng**: "n đơn vị con · m phân công nhân sự đang hoạt động (theo cây đã tải)", tính từ `memberCount` của cây (đếm phân công, không phải số người). |
| F18 | Cảnh báo phạm vi theo tổ chức, không suy diễn số người/quyền | Đạt | Ghi chú cảnh báo (câu BA chốt): "Việc di chuyển đơn vị **có thể** làm thay đổi phạm vi truy cập và xử lý chứng từ của người dùng có phạm vi ‘Đơn vị và cấp dưới’ tại các đơn vị cấp trên cũ hoặc mới." Không đếm người hay quyền. Test kiểm không có "n người". |
| F18 | Hủy xác nhận giữ bản nháp | Đạt | Hủy chỉ đóng xác nhận; form sửa vẫn mở với cha mới đã chọn, không có PUT (test + Chromium). |
| F29 | Giữ trạng thái mở cây khi chọn đơn vị; deep link tự mở các cấp cha | Đạt | Nguyên nhân: `AppShell` gắn `key` theo id nên trang mount lại mỗi lần chọn đơn vị và mất trạng thái. Không sửa `AppShell` (dùng chung mọi trang). Trạng thái mở cây được nhớ trong phiên ở module của màn. Khi có `initialId`, tự mở mọi cấp cha và cuộn tới node. Chromium: `/org-units/5` (cấp 4) hiện và chọn đúng node; chọn KD rồi node cấp 4 vẫn hiện. |
| F30 | Hết `TypeError` khi hover tên đơn vị | Đạt | `OverflowTooltip` đo qua `ref` thay vì `event.currentTarget` (đã null sau `enterDelay`). Test spy `console.error` không được gọi. Chromium: tooltip tên dài hiện đủ, 0 lỗi console. |
| F34 | Hiển thị "Chưa chỉ định" khi chưa có trưởng đơn vị | Đạt | Ô chọn `displayEmpty` + nhãn luôn nổi (test + Chromium). |
| F23 | Xác nhận lưu cấu hình hồ sơ bằng `ImpactConfirmDialog` | Đạt | Nút Lưu mở xác nhận. Tóm tắt theo thay đổi thật: "Thêm n loại hồ sơ · Gỡ n loại hồ sơ · Đổi thứ tự". Khối Thêm, Gỡ, Thứ tự (trước/sau dạng danh sách đánh số; hiện khi đổi thứ tự hoặc có thêm mới). `dossierChanges` chỉ báo đổi thứ tự khi các loại giữ lại đổi vị trí tương đối. |
| F23 | Phân biệt gỡ khỏi cấu hình với xóa khỏi danh mục | Đạt | Nút đổi tên "Gỡ khỏi cấu hình" (trước: "Xóa khỏi cấu hình"). Khối Gỡ ghi "Chỉ gỡ khỏi cấu hình của chứng từ này; loại hồ sơ vẫn còn trong danh mục Loại hồ sơ." |
| F23 | Cấu hình áp dụng cho chứng từ mới; chứng từ đã lưu giữ snapshot (D04) | Đạt | Câu cố định trên trang và ghi chú trong xác nhận: "Cấu hình áp dụng cho chứng từ khởi tạo hồ sơ sau khi lưu. Chứng từ đã khởi tạo hồ sơ giữ nguyên danh sách hồ sơ, tệp đính kèm và lịch sử." Nghiệp vụ snapshot, kế thừa, tệp, lịch sử không đổi (payload PUT giữ nguyên). |
| F23 | Hủy xác nhận giữ bản nháp | Đạt | Test và Chromium: hủy thì danh sách, thứ tự và chỉ báo "Có thay đổi chưa lưu" giữ nguyên, không có PUT. Lưu lỗi (409) cũng đóng xác nhận, giữ bản nháp (test cũ). |
| F24 (một phần) | Chỉ báo chưa lưu, cảnh báo loại ngừng dùng, guard chung | Đạt | `footerAside` "Có thay đổi chưa lưu". Chip "Ngừng sử dụng" màu cảnh báo, tooltip "Loại hồ sơ đã ngừng sử dụng; nên gỡ khỏi cấu hình." Màn đã dùng `RouteDiscardGuard` và `DiscardDialog` Common; Chromium xác nhận `beforeunload` chặn rời trang khi có thay đổi. Không tự gỡ loại ngừng dùng. |

## 2. Thay đổi

- `features/administration/OrgUnitsPage.tsx`:
  - `pathTo`, `treeOrder`.
  - Nhớ trạng thái mở cây và tự mở tới đơn vị chọn (F29), `data-org-node`.
  - `OverflowTooltip` dùng ref (F30).
  - Autocomplete đơn vị cha. Danh sách lựa chọn được `useMemo` để giữ cố định; nếu tạo lại mỗi lần render, Autocomplete có thể đặt lại chữ đang gõ.
  - `ImpactConfirmDialog` cho di chuyển (F18).
  - Trưởng đơn vị `displayEmpty` (F34).
- `features/document-dossier/DossierConfigurationPage.tsx`: `dossierChanges`, xác nhận lưu (F23), câu D04, `footerAside`, chip/tooltip ngừng dùng.
- `config/i18n.ts`: nhãn mới VI/EN; câu cảnh báo di chuyển viết lại (bản cũ "Khi áp dụng…" theo thì tương lai); "Gỡ khỏi cấu hình".
- Test:
  - `orgUnits.test.tsx`: 4 test mới (F29 deep link + giữ trạng thái khi mount lại; F30; F17 tìm theo đường dẫn, thứ tự cây, bỏ đơn vị ngừng; F18/F34 vị trí, nhánh, hủy) và test chuyển cha cũ cập nhật theo picker mới. Có `forgetOrgTreeState` để cô lập test.
  - `dossier.test.tsx`: 2 test mới (`dossierChanges`; xác nhận đủ loại + hủy + lưu) và test cũ thêm bước xác nhận.

## 3. Kiểm chứng

| Lệnh | Kết quả |
|---|---|
| Full Web regression | **27 file, 215/215 pass** (OA5.3: 209) |
| `pnpm build` (web) | Pass (còn cảnh báo kích thước chunk có từ trước) |
| `git diff --check` | Sạch |

**Chromium với API thật** (`mini_erp_test`, API :3101, Web :5181; không dùng Dev DB):

| Kịch bản | 1366×768 | 1920×1080 |
|---|---|---|
| Deep link `/org-units/5` (cấp 4, tên > 100 ký tự) | Node hiện và được chọn | Như trên, không cuộn ngang |
| Chọn đơn vị khác | Node cấp 4 vẫn hiện (trạng thái giữ) | — |
| Hover tên dài | Tooltip đủ tên, 0 lỗi console | — |
| Picker cha của KD1-NA | 6 lựa chọn (không có KD1-NA, KD1-NA-T1, CU ngừng hoạt động), có đường dẫn. Tìm "mua" → MH. Popup rộng bằng ô nhập. | — |
| Xác nhận di chuyển KD1-NA → MH | Trước/Sau đúng đường dẫn, "1 đơn vị con · 0 phân công…", cảnh báo phạm vi | — |
| Hủy xác nhận di chuyển | Form còn mở, cha = MH | — |
| Cấu hình PR: thêm BBGN + gỡ SS + đưa PD lên đầu | Tóm tắt 3 loại, khối Thêm/Gỡ/Thứ tự, không cần cuộn | Gỡ 1 loại: không cuộn, không tràn |
| Hủy xác nhận hồ sơ | Bản nháp và "Có thay đổi chưa lưu" giữ nguyên | — |
| Rời trang khi có thay đổi | `beforeunload` chặn | — |

Không lưu gì qua UI: DB Test sau kiểm tra còn PR `version 1`, `BG,SS,PD,HDNT`; KD1-NA vẫn thuộc KD1.

**Ảnh:**

1. [01-org-move-confirm.png](../screenshots/oa5.4/01-org-move-confirm.png): 1366×768, xác nhận di chuyển đơn vị tên dài (vị trí trước/sau, nhánh, cảnh báo).
2. [02-dossier-save-confirm.png](../screenshots/oa5.4/02-dossier-save-confirm.png): 1366×768, xác nhận lưu cấu hình PR với thêm, gỡ và đổi thứ tự.

## 4. Tồn tại và giới hạn kiểm chứng

- **Môi trường:** trong lúc làm, container PostgreSQL cục bộ bị tắt (máy khởi động lại). Tôi bật lại bằng `pnpm db:up`. Lệnh này chỉ khởi động container, không đổi dữ liệu Dev hay Test.
- Trạng thái mở cây (F29) nhớ trong bộ nhớ của phiên trình duyệt (module), không lưu qua lần tải lại trang. Tải lại vẫn tự mở tới đơn vị trong URL.
- Số "phân công nhân sự đang hoạt động" của nhánh là tổng `memberCount` của cây đã tải. Một người thuộc nhiều đơn vị trong nhánh được đếm nhiều lần, đúng như nhãn "phân công".
- F24 không làm thêm phần lịch sử cấu hình hồ sơ (cần API, ngoài phạm vi theo OA5.0 §7).
- D12 (vệt chữ khi cuộn) vẫn để OA5.5 theo quyết định BA.

## 5. Fixture Test bổ sung (dọn tại OA5.5)

Bổ sung vào danh sách OA5.3 §8.5, chỉ trên `mini_erp_test`, tạo qua API:

| Dữ liệu |
|---|
| Đơn vị `KD1-NA` (tên dài), `KD1-NA-T1` (tên dài, cấp 5), `KD2`, `MH`, `CU` (ngừng hoạt động) |
| Loại hồ sơ `BG`, `SS`, `PD`, `HDNT` (ngừng sử dụng), `BBGN` |
| Cấu hình hồ sơ PR = BG, SS, PD, HDNT |

Dọn cùng kế hoạch OA5.3: chạy lại regression API (tạo lại schema Test) hoặc Clean Reset Test.

## 6. Quyết định cần BA xác nhận

| Mã | Nội dung | Đề xuất |
|---|---|---|
| D14 | F29 nhớ trạng thái mở cây ở mức module của màn Cơ cấu tổ chức thay vì sửa `AppShell` | **BA duyệt** — giữ cách hiện tại. |

## 7. Git

- OA5.3 commit: `7ac8914 feat(admin): OA5.3 user detail tabs and effective access`.
- OA5.4 (chưa commit):

```
 M apps/web/src/config/i18n.ts
 M apps/web/src/features/administration/OrgUnitsPage.tsx
 M apps/web/src/features/administration/orgUnits.test.tsx
 M apps/web/src/features/document-dossier/DossierConfigurationPage.tsx
 M apps/web/src/features/document-dossier/dossier.test.tsx
?? docs/runbooks/oa5.4-org-dossier-refinement.md
?? docs/screenshots/oa5.4/
```

**OA5.4 đóng — BA ACCEPTED.**
