# OA4.2 — Sales Contract Integration

**BA Accepted.** Nhánh `feat/workflow-eligibility` từ OA4.1 BA Accepted (`f6b5faa`). D01–D07 là căn cứ nghiệm thu. OA4.2 chuyển phân công Sales/PM sang Candidate Group Foundation, giới hạn thay đổi Web ở contract của picker Sales và bộ lọc danh sách HĐ. [Quyết định BA](oa4.0-current-state-review.md#5-quyết-định-ba-đã-duyệt)

## API và phân quyền actor

| API | Ngữ cảnh và phản hồi |
|---|---|
| `GET /sales-contracts/assignment-candidates` | Preview Sales khi lập HĐ. `ownerOrgUnitId` bỏ trống để dùng đơn vị chính, `null` khi actor không có membership, hoặc ID đơn vị actor đang tham gia. Server dùng actor làm creator. |
| `GET /sales-contracts/:id/assignment-candidates` | `slot=SALES\|PM`, `version` bắt buộc. Server đọc creator, owner, trạng thái và slot còn lại từ HĐ. Scope trước thay đổi, H-01, trạng thái và version dùng cùng điều kiện với mutation. |
| `GET /sales-contracts/responsible-sales-filter` | Mảng `{id,fullName}` duy nhất từ Sales đang được lưu trên các HĐ actor đọc được, gồm người đã mất eligibility. Bộ lọc danh sách HĐ theo ID giữ semantics hiện có. |
| `POST /sales-contracts`, `PATCH /sales-contracts/:id` | Giữ contract tạo/sửa. Sales null được lưu ở Draft. PATCH bỏ trường hoặc gửi lại giá trị hiện tại giữ phân công; nếu đổi thì kiểm prospective authorization và ứng viên mới. |
| `POST /sales-contracts/:id/activate` | Giữ H-01, điều kiện trạng thái, dòng hàng và Sales bắt buộc. Kiểm lại Sales hiện tại bằng group và scope trên HĐ thực trước khi chốt. |
| `PUT /sales-contracts/:id/responsible-pm` | `{version,userId,reason?}`, `userId` nhận ID hoặc null. Thành công 204. Lý do trim và bắt buộc khi đổi hoặc gỡ PM đã lưu. Cùng giá trị sau khi kiểm actor, trạng thái và version là no-op. |

Hai picker trả `{items,total}`. Mỗi item có `id, employeeCode, fullName`. Cho tìm theo `q`; nếu gửi `page` (từ 1), `pageSize` mặc định 25, tối đa 100. Nếu bỏ `page`, trả toàn bộ kết quả đã lọc để dropdown Web hiện có vẫn hiển thị đủ. Ứng viên không đủ eligibility không xuất hiện. API ghi trả lỗi chung cho ID không đủ điều kiện, không tiết lộ nguyên nhân riêng về User.

Actor được đánh giá độc lập. Tạo HĐ dùng VIEW và CREATE trên dự kiến. Sửa Sales dùng VIEW/CREATE trên HĐ đã lưu, H-01, rồi VIEW/CREATE trên dự kiến nếu đổi. PM dùng VIEW và `SALES_CONTRACT.ASSIGN_PM` trước và sau, áp H-01 ở DRAFT, cho ACTIVE và chặn CANCELED. Thiếu VIEW hoặc action scope trả 403; HĐ không tồn tại hoặc nằm ngoài VIEW scope trả 404 khi actor có VIEW. Scope sẽ mất sau đổi trả 403 `SCOPE_WOULD_BE_LOST`. Version cũ hoặc trạng thái không phù hợp trả 409. ADMIN dùng grant canonical và tuân H-01.

## Eligibility

| Slot | Nhóm và quyền hiệu lực | Phép chiếu |
|---|---|---|
| Sales | `SC_RESPONSIBLE_SALES`, nhân sự/tài khoản active, `SALES_CONTRACT.VIEW` và `SALES_CONTRACT.CREATE` khớp scope | Dựng slot Sales dự kiến, giữ creator, owner và PM. Chốt kiểm trên Sales đã lưu. Sales bất biến khi ACTIVE. |
| PM | `SC_RESPONSIBLE_PM`, nhân sự/tài khoản active, `PR.CREATE` và `PR.VIEW` đều có scope hiệu lực không rỗng, `SALES_CONTRACT.VIEW` khớp scope | Dựng slot PM dự kiến trên chính HĐ và giữ các trường còn lại. D01 không dựa vào owner hoặc đối tượng PR tương lai. |

Foundation hợp nguồn Role/User, trạng thái theo D03 và grant hiệu lực qua mọi Role. Picker tải ứng viên nhóm bằng một truy vấn, tải scope theo lô qua cùng phép chiếu OA3 bằng một truy vấn, rồi dùng `matchesDraft` để lọc trước count và phân trang. Số truy vấn nạp scope không tăng theo số ứng viên. Đường ghi nạp riêng ứng viên được chọn trong transaction.

## Locking, audit và propagation

- Preview dùng snapshot REPEATABLE READ. Ghi lấy grants shared trước HĐ `FOR UPDATE`, kiểm lại actor, trạng thái, version và ứng viên trong transaction. Writer nhóm, grant, tài khoản và membership tiếp tục lấy grants exclusive. PR ghi giữ khóa HĐ nguồn `FOR SHARE` trước khóa PR, theo graph OA3. Đổi PM giữ HĐ `FOR UPDATE` đến commit.
- Đổi/gỡ PM ghi assignment, version, `updated_by` và Common Activity `ASSIGN_PM` cùng transaction. History lưu actor, lý do, PM ID và version trước/sau. No-op giữ version, thời điểm sửa và lịch sử. Lỗi audit rollback cả thay đổi HĐ.
- PR tiếp tục tính RESPONSIBLE từ HĐ nguồn. Thay PM làm đổi quyền đọc và scope thao tác dựa trên quan hệ này, giữ creator/owner/route/approver/receiver/round/version, node, task và lịch sử PR. D06 giữ quyền nghiệp vụ theo nguồn và grant OA3 sau khi Sales/PM rời nhóm. Hai Creator Route SALES/PM, masking nguồn, PO/GIR/GR và provenance giữ quy tắc hiện có.

## Consumer và carryover

- Gỡ `GET /sales-contracts/responsible-sales-candidates` và `PUT /pr-workflow/contracts/:id/responsible-pm`, gồm DTO, Procurement wrapper và facade ghi PM. Web chuyển sang picker theo ngữ cảnh và API lọc lịch sử. Fixture API chuyển PM về HĐ với version và lý do. Demo vẫn đi qua service thật và yêu cầu cấu hình nhóm Sales trên Test.
- Pool PR và các thao tác workflow PR giữ nguyên tại OA4.2. OA4.3 chuyển eligibility PR. OA4.4 triển khai UI hoàn chỉnh và browser evidence. OA4.5 gỡ pool PR legacy. Common History HĐ chưa mở thêm endpoint thuộc OA6.

| Checkpoint | Carryover từ BA Review |
|---|---|
| OA4.3 | **Đã đóng tại OA4.3.** Sáu ca hai chiều giữa đổi PM và tạo PR, submit hoặc reassign dùng RESPONSIBLE scope, kiểm theo thứ tự commit và lock graph HĐ trước PR. [Kết quả OA4.3](oa4.3-ba-review.md#kiểm-thử-postgresql-và-hồi-quy) |
| OA4.4 | Dùng Common User Picker phân trang phía server và bỏ contract trả toàn bộ ứng viên. Giữ Sales đã lưu khi mất eligibility và hiển thị cảnh báo. Khi đổi hoặc gỡ PM, hiển thị tác động lên quyền RESPONSIBLE của PR nguồn để người thao tác xác nhận. |
| OA7 | Điều tra và xử lý nguyên nhân gốc của bootstrap timeout. |

Điểm vào kiểm tra là controller và service HĐ, cùng evaluator nhóm và loader Scope Engine. [Sales Contracts controller](../../apps/api/src/modules/sales-contracts/sales-contracts.controller.ts) · [Sales Contracts service](../../apps/api/src/modules/sales-contracts/sales-contracts.service.ts) · [Group eligibility](../../apps/api/src/modules/workflow/candidate-eligibility.ts) · [Scope Engine](../../apps/api/src/modules/identity/data-scope.ts) · [Kiểm thử OA4.2](../../apps/api/src/sales-contract-eligibility.int.spec.ts)

## Kiểm thử

Đích kiểm chứng là PostgreSQL 16.16 biệt lập `mini-erp-oa42-test`, loopback `5542`, database `mini_erp_test`, owner `oa42_test`, storage tmpfs tách khỏi volume dự án. Bootstrap regression dùng schema fixture trên instance này. Dev/Test hiện có giữ nguyên. Không thêm migration trong OA4.2.

| Phạm vi | Kết quả |
|---|---|
| API OA4.2 | 23 ca trong suite HĐ eligibility. Bao phủ D01/D02/D03/D06, VIEW và action scope, prospective RESPONSIBLE, CREATOR, ORG_UNIT/TREE và NULL, stale picker, lọc lịch sử, H-01, version/no-op, lý do, rollback audit, CT17 và hai Creator Route. |
| Concurrency | Đạt 18 ca. Hai chiều của group/grant/account/membership với phân công Sales và chốt HĐ, cùng hai chiều đổi PM và ghi ghi chú PR. Kiểm advisory key/mode, backend PID đang chờ và blocker PID qua helper OA3.5; kiểm khóa dòng đúng bảng HĐ/PR và khóa audit khi cần giữ PM transaction. |
| Full API | 330/330 test, 24 suite đạt. Lượt đầu gặp timeout bootstrap 5 giây khi chạy song song với Web/build và fixture Role dùng version cũ. Lượt cuối dùng `--testTimeout=30000` và version live. Cảnh báo pg driver đã biết vẫn xuất hiện. |
| Full Web | 164/164 test, 21 file đạt. Ca đổi owner kiểm picker tải lại theo owner mới. Chuẩn hóa ID trong dropdown thành chuỗi để giữ lựa chọn hợp lệ sau khi dữ liệu tải xong. |
| Build API/Web | Đạt. Vite còn cảnh báo kích thước chunk trên 500 kB. |
| Git diff | `git diff --check`, whitespace file mới và đường dẫn trong báo cáo đều đạt. |

BA đã nghiệm thu OA4.2. Lần cập nhật trạng thái và carryover chỉ sửa tài liệu, sử dụng kết quả regression đã ghi ở trên.
