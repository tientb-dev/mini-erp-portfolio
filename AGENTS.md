# Hướng dẫn làm việc trong Mini ERP

- Đọc `CLAUDE.md`, sau đó đối chiếu yêu cầu với `docs/02-BUSINESS-FLOWS.md`, `docs/03-BUSINESS-RULES.md`, `docs/04-PERMISSIONS.md` và ADR áp dụng. Với UI, đọc các mục liên quan của `docs/architecture/FRONTEND.md` theo bảng định tuyến trong skill mini-erp-ui-ux. Ghi rõ điểm mâu thuẫn trước khi thay đổi quy tắc.
- **Docs First.** Tài liệu đã phê duyệt là nguồn sự thật: code hiện thực hóa tài liệu, test kiểm chứng code theo tài liệu, UAT xác nhận nghiệp vụ. Tài liệu phải đủ (rules, workflow, quyền, scope, data model, API, UI, acceptance) để tái dựng hành vi khi không còn source. Khi tài liệu, code và test lệch nhau: không mặc định code đúng, không sửa tài liệu để hợp thức hóa code; báo BA, phân biệt tài liệu đã duyệt, draft và câu hỏi mở. Không tạo tài liệu trùng lặp.
- **Agent độc lập.** Claude và Codex ngang vai, dùng chung AGENTS.md, skill và tài liệu repo; không có quy trình riêng cho từng agent và không mặc định review chéo. Agent thực hiện tự audit, implement, test, self-review trong phạm vi giao; PO/BA review, UAT và nghiệm thu. Quyết định quan trọng phải nằm trong repo (tài liệu, ADR, runbook phase), không chỉ trong lịch sử chat, để agent kế tiếp tiếp tục được.
- Giữ module sở hữu chứng từ chịu trách nhiệm kiểm tra tồn tại, quyền và trạng thái. Giao tiếp qua facade; ưu tiên dùng lại các thành phần workflow, ghi chú và lịch sử chung. Organization và Authorization độc lập.
- Ưu tiên kiến trúc đích nhất quán. Không xây backward compatibility cho dữ liệu thử nghiệm, duy trì song song schema/API/permission/logic, hoặc thêm fallback, adapter, auto-mapping hay backfill chỉ để giữ dữ liệu cũ.
- Reset Dev/Test DB và kho dữ liệu nghiệp vụ tương ứng khi BA phê duyệt, sau khi xác minh môi trường, instance, database, storage và quan hệ phụ thuộc. Fixture phá hủy chỉ chạy trên PostgreSQL Test đã xác minh. Dev chỉ seed dữ liệu nền.
- Giữ thay đổi dữ liệu nghiệp vụ trong transaction. Bảo đảm migration, rollback, audit và tính toàn vẹn theo kiến trúc đích.
- <a id="verify-001"></a>**VERIFY-001 — Kiểm chứng tương xứng.** Nguồn duy nhất cho mức kiểm chứng; skill và FRONTEND.md chỉ dẫn chiếu.
  - Xác định phạm vi và rủi ro trước (schema, quyền, workflow, transaction, tồn kho/tiền, Common Component, layout), rồi chọn kiểm chứng làm lộ rủi ro đó. Agent tự mở rộng khi phát hiện rủi ro mới; không có giới hạn cứng về số test hay screenshot.
  - Local luôn chạy `git diff --check`. Trước commit/push, đối chiếu `git diff --name-only main...HEAD` (cộng thay đổi chưa commit) với **Verification Matrix** dưới đây. Đây là mức tối thiểu; các dòng áp dụng cộng dồn, và agent mở rộng khi có rủi ro bổ sung. Targeted tests PASS không đủ nếu còn kiểm chứng bắt buộc chưa chạy.

    | Phạm vi thay đổi | Kiểm chứng bắt buộc (local) |
    |---|---|
    | Feature độc lập | Targeted tests của module và consumer liên quan |
    | Permission catalog, default role grants | Full API tests `pnpm --filter api test` |
    | Migration, seed | Full API tests (globalSetup dựng lại DB Test sạch từ migration + seed; cần `pnpm db:up`) |
    | API route, controller | Public Demo tests (`pnpm --filter api test -- public-demo`) và targeted API tests |
    | AppShell, routing, login | App tests (`pnpm --filter web test src/app`) và consumer liên quan |
    | Common UI (`apps/web/src/shared/components`) | Common tests và consumer liên quan |
    | Import/export xuyên module | Architecture tests và build tương ứng (`pnpm --filter <app> build`) |
    | Thay đổi code | Typecheck module bị ảnh hưởng (web: `pnpm --filter web exec tsc --noEmit`; api: `pnpm --filter api exec tsc --noEmit`) |
    | Thay đổi frontend | Architecture tests (`pnpm --filter web test src/test/architecture.test.ts`) |
    | Chỉ sửa tài liệu | Không cần test ứng dụng |

  - Full regression (`pnpm test`, build, integration PostgreSQL) do CI chạy trên mọi PR vào `main` và push `main`, gồm các job độc lập `api-test`, `web-test-build` và gate `test-build`; CI FAIL thì sửa trước khi merge.
  - Đọc output dạng summary (pass/fail, ca lỗi). Chỉ đọc log chi tiết của ca FAIL.
  - Trình duyệt chỉ khi có giá trị kiểm chứng thực tế theo [UI-EVIDENCE-001](docs/architecture/FRONTEND.md#ui-evidence-001).
  - Không lặp lại kiểm chứng đã PASS khi thay đổi mới không chạm cùng code, dữ liệu hoặc màn hình. Không lặp lại BA UAT đã PASS.
  - Chỉ đọc tài liệu và code cần cho nhiệm vụ; dùng Graphify hoặc tìm kiếm có mục tiêu thay vì khảo sát toàn repo.
  - Báo kết quả thực tế: đã chạy gì, PASS/FAIL, phần để CI hoặc BA kiểm, giới hạn còn lại.
- **Bắt buộc với mọi việc tạo, sửa, polish hoặc review UI trong `apps/web`:** (1) dùng skill [mini-erp-ui-ux](.agents/skills/mini-erp-ui-ux/SKILL.md) (nguồn duy nhất; `.claude/skills/mini-erp-ui-ux` chỉ trỏ tới đây); (2) đọc các mục FRONTEND liên quan theo bảng định tuyến của skill, luôn gồm [COMMON-UI-CHECKLIST-001](docs/architecture/FRONTEND.md#common-ui-checklist-001) và [COMMON-BUTTON-001](docs/architecture/FRONTEND.md#common-button-001); (3) tham chiếu màn hình đã nghiệm thu trước khi sửa và thực hiện Quality Gate (skill §6), kiểm trên trình duyệt theo [UI-EVIDENCE-001](docs/architecture/FRONTEND.md#ui-evidence-001). Sửa ở Common component và FRONTEND.md trước khi thêm style riêng cho một màn hình.
- **Bắt buộc với mọi việc tạo, sửa, render hoặc review video trong `docs/videos`:** dùng skill [mini-erp-video-production](.agents/skills/mini-erp-video-production/SKILL.md) (nguồn duy nhất; `.claude/skills/mini-erp-video-production` chỉ trỏ tới đây), theo quy trình và Quality Gate VQ của skill; pipeline và house style ở [docs/videos/README.md](docs/videos/README.md).
- Bám phạm vi đợt đang làm. Thực hiện commit, push, PR hoặc merge theo phạm vi đã được người dùng cho phép.

## Graphify — Phân tích source code

Dự án sử dụng Graphify để hỗ trợ tìm kiếm source code, phân tích dependency và giảm context/token cho coding agent.

- Ưu tiên Graphify khi tìm implementation chưa biết vị trí, phân tích kiến trúc, dependency, phạm vi ảnh hưởng hoặc tìm Common Components.
- Sử dụng `graphify query "..." --budget 1500` với câu hỏi cụ thể. Tăng budget khi thực sự cần thiết.
- Sử dụng `graphify explain`, `graphify path` và `graphify affected` khi cần phân tích symbol, quan hệ hoặc phạm vi ảnh hưởng.
- Không bắt buộc truy vấn Graphify nếu đã biết chính xác file hoặc symbol cần đọc.
- Graphify là công cụ điều hướng, không phải nguồn xác nhận nghiệp vụ. Luôn đối chiếu source thực tế và tài liệu BA/ADR liên quan trước khi thay đổi.
- Graph hiện tại chỉ index source code bằng AST. Đọc trực tiếp các tài liệu nghiệp vụ cần thiết.
- Không đọc toàn bộ `graph.json` hoặc `GRAPH_REPORT.md` nếu truy vấn có mục tiêu đã đủ.
- Nếu graph thiếu, lỗi hoặc không cập nhật, sử dụng công cụ tìm kiếm source thông thường; không để Graphify cản trở triển khai.
- Chạy `graphify update .` một lần sau khi hoàn thành thay đổi code của mỗi phase, trước khi bàn giao.
- Không commit `graphify-out/` vào Git.
- Không tự bật hooks, semantic extraction bằng LLM, cấu hình API key hoặc gửi source code ra dịch vụ bên ngoài.
- Không mở rộng phạm vi refactoring chỉ vì Graphify phát hiện God Nodes, circular dependencies hoặc các vấn đề kiến trúc ngoài phạm vi phase.