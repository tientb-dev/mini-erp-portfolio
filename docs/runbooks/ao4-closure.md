# AO4 — Đóng giai đoạn

Ngày: 03/12/2026. BA nghiệm thu chính thức toàn bộ AO4.

| Hạng mục | Nội dung | Trạng thái |
|---|---|---|
| AO4.1 | Admin Guide VI/EN + PDF ([vi](../user-guides/vi/admin-guide.md), [en](../user-guides/en/admin-guide.md)), cải tiến UI (brand mark, Login, AppShell) | BA ACCEPTED |
| AO4.2 | Bảy phân cảnh video Authorization (01–07), giọng ElevenLabs · Mark | BA ACCEPTED |
| AO4.3 | Video chính thức `mini-erp-authorization.mp4` (6:18,97), phụ đề VI/EN | BA ACCEPTED |

Không chỉnh sửa hoặc render lại. Cách dựng: [docs/videos/README.md](../videos/README.md).

## Quản lý trong Git

`docs/videos/`: `tools/` (pipeline, templates, fonts), `authorization/script/` (kịch bản VI/EN),
`authorization/scenes/` (motion graphics HTML, shot list, timeline, cues, `final.json`, `test-dataset.json`),
`authorization/subtitles/` và `authorization/output/mini-erp-authorization.{vi,en}.srt`, `source/brand/`.

## Lưu ngoài Git (bắt buộc lưu trữ để dựng lại)

Bị loại bởi `.gitignore`; giữ nguyên trên máy local và sao lưu vào kho lưu trữ ngoài (ổ/cloud của BA):

| Tài nguyên | Đường dẫn | Ghi chú |
|---|---|---|
| Video chính thức | `docs/videos/authorization/output/mini-erp-authorization.mp4` | Bản bàn giao, 57 MB |
| MP4 từng phân cảnh | `docs/videos/authorization/output/*.mp4` | Bản chính thức theo bảng trong README + bản so sánh |
| Audio gốc | `docs/videos/authorization/source/audio/vi/*.mp3` | ElevenLabs Mark (chính thức), MiniMax Serene (so sánh); không tái tạo được |
| Footage UI | `docs/videos/authorization/source/footage/` | Ảnh chụp Test; scene 07 gắn với dữ liệu giao dịch thực trên Test, không chụp lại y hệt được |
| Reference thiết kế | `docs/videos/authorization/references/` | Ảnh tham chiếu BA duyệt |
| Bản render trung gian | `docs/videos/authorization/output/.work/` | Có thể bỏ, tái tạo được |
| Mật khẩu tài khoản quay | file `E1001_PASSWORD_FILE`, `ROLE_USERS_PASSWORD_FILE` | Ngoài repo, không lưu cùng media |

`tools/node_modules/` cài lại bằng `npm install`.
