# Motion design

Cơ chế: `build-video.mjs` pause mọi CSS animation và seek từng frame (30 fps) → timing chính xác tuyệt đối, nhưng **mọi trạng thái trung gian đều được ghi lại** và phải được review. Class dùng chung trong `motion.css`: `.in`, `.pop`, `.fade`, `.draw`, `.flash` (`--d` vào, `--o` ra), `.glow`.

## 1. Vai trò của chuyển động

Mỗi animation phải trả lời được: *nó giúp người xem hiểu gì?* Hợp lệ: chỉ hướng chú ý (highlight), thể hiện quan hệ/luồng (draw connector theo hướng nghiệp vụ), thể hiện thay đổi trạng thái, giữ liên tục không gian (camera). Không hợp lệ: nảy, xoay, lắc, parallax, particle, chuyển động nền liên tục (README: no decorative effects).

## 2. Thời lượng

Video xem thụ động nên chậm hơn UI một chút (Carbon *expressive* ≈ 400–700 ms vs *productive* 70–240 ms):

| Loại | Thời lượng | Ghi chú |
|---|---|---|
| Fade/flash highlight | 250–350 ms | `.flash` 0.3 s |
| Xuất hiện phần tử (`.in`, `.pop`) | 400–500 ms | |
| Vẽ connector (`.draw`) | 500–900 ms | dài hơn cho đường dài; tốc độ cảm nhận đều giữa các đường |
| Camera zoom/pan trên still | 700–1000 ms | quãng càng xa càng lâu, nhưng ≤ 1.2 s |
| Giữ nhãn đồ hoạ sau highlight | ≥ 1 s/nhãn ngắn; nhãn note ~ 0.3 s + 0.06 s/ký tự | |
| Giữ trạng thái tổng kết cuối | ≥ 1 s | README |

## 3. Easing

- Vào màn / dừng lại: **decelerate** (`cubic-bezier(.2,.7,.2,1)` — `.in`).
- Camera/di chuyển giữa hai vị trí trên màn: **standard ease-in-out** (`cubic-bezier(.45,0,.25,1)` — build-ui-pages.mjs).
- `.pop` có overshoot nhẹ (1.2): chỉ cho phần tử *mới sinh ra* quan trọng (ví dụ PR xuất hiện), không cho mọi thứ.
- Không dùng `linear` cho chuyển động vị trí (trông máy móc); `linear` chỉ hợp lý cho opacity rất ngắn.

## 4. Staging và sequencing

- Một chuyển động chính tại một thời điểm. Có thể nhấn hai vùng cùng chứng minh một quan hệ theo [UI Context](ui-evidence.md#ui-context).
- Stagger trong nhóm 80–150 ms khi cần cho thấy thứ tự; > 300 ms trông chậm chạp.
- Highlight trước → giữ → hạ xuống trạng thái "đã nói" (`soft-ring`) thay vì tắt hẳn, để người xem nhớ ngữ cảnh. Chuyển giữa ring → soft-ring không được để một khung **không có gì** (khe giữa `--o` của cái cũ và `--d` của cái mới) — trừ khi chủ đích.
- Connector vẽ **theo hướng nghiệp vụ** (từ nguồn → đích); mũi tên xuất hiện khi nét vẽ tới (`data-arrow` = `--d` + thời lượng draw).

## 5. Đồng bộ voice

- Mốc lấy từ silence map: `ffmpeg -i voice.mp3 -af silencedetect=noise=-35dB:d=0.25 -f null -`. Với từ giữa câu, nội suy theo tỉ lệ âm tiết trong đoạn và kiểm lại bằng khung tại mốc.
- Quy đổi rõ ràng: `--d = audio_s − segment_start_audio_s` (ghi công thức trong comment đầu file như Scene 02).
- Mục tiêu: highlight sớm hơn từ khoá 0–150 ms.
- Đổi audio/timing → kiểm tất cả mốc sau, không chỉ mốc sửa.

## 6. Camera (zoom/pan trên still UI)

Chọn góc nhìn và thời gian quan sát theo [UI Context](ui-evidence.md#ui-context). Khi cần di chuyển, chỉ dùng CSS transform frame-exact (build-ui-pages.mjs `cam()`), **không** ffmpeg `zoompan` (giật do làm tròn pixel). Quy tắc:

- Khung đích chứa trọn đơn vị có nghĩa (field đủ nhãn + giá trị, bảng đủ cột cần nói). Không cắt ngang chữ/field ở mép trừ khi phần bị cắt hoàn toàn không liên quan và được cắt dứt khoát (không để "nửa ô").
- Kiểm độ nét ở kích thước thật. Ảnh 4K trên khung 1080p có thể mềm khi phóng quá 2×.
- **Camera chạm giới hạn ảnh chụp:** `cam()` kẹp để still luôn phủ khung; khi vùng cần xem nằm sát mép ảnh, khung thực tế lệch khỏi đích và lộ thêm vùng không định nói (Scene 03 C: tổng tiền, nút Back). Ưu tiên chỉnh khung trên still có sẵn. Nếu không giữ được nhóm dữ liệu ở cỡ đọc được, áp dụng Reuse Before Capture. Kiểm bằng frame full-size tại điểm dừng camera, không tin toạ độ đích.
- Đoạn kế cùng đối tượng ưu tiên giữ khung trước. Đặt lại ngữ cảnh khi đổi đối tượng hoặc quan hệ.

## 7. Lượng thông tin

Tại mọi thời điểm: tối đa 1 điểm nhấn mạnh + 1 note + phụ đề. Note UI và phụ đề nói cùng điều → rút note thành nhãn ngắn (danh từ), để phụ đề mang câu.

## 8. Trạng thái trung gian — nơi lỗi ẩn

Kiểm connector clearance ở **mọi** trạng thái: ring/disc-ring bật lên sau khi mũi tên đã vẽ, badge pop, thẻ scale khi `.pop`, thẻ đang di chuyển. Hai nhãn trạng thái cùng chỗ (chip Draft → Waiting…) **đổi tuần tự** (cái cũ tắt hẳn rồi cái mới hiện, ~0.25 s), không cross-fade tại chỗ (chồng chữ — Scene 03 D, VP02.1).


Lỗi chỉ xuất hiện giữa animation: connector vẽ nửa chừng chạm thẻ khác, mũi tên xuất hiện trước nét, `.pop` scale làm thẻ chồng viền thẻ bên cạnh, camera đang pan lộ mép ảnh (nền), highlight box chạy theo camera nhưng note thì không. Review bằng khung dày quanh mỗi mốc (quality-review.md §3).
