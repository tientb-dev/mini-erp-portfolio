# Nguồn nghiên cứu (VP01, 18/12/2026)

Chắt lọc, không chép nguyên văn. Con số lấy từ nguồn thứ cấp được đánh dấu *(cần đối chiếu bản gốc)*.

| Nguồn | Bài học | Áp dụng trong skill |
|---|---|---|
| IBM Carbon — Motion ([overview](https://carbondesignsystem.com/elements/motion/overview/), [@carbon/motion](https://www.npmjs.com/package/@carbon/motion)) | Hai kiểu *productive* (nhanh, phục vụ thao tác) và *expressive* (chậm hơn, cho khoảnh khắc quan trọng); thời lượng theo quãng di chuyển; token 70–700 ms; đường cong entrance/exit riêng. | motion.md §2–3: video giới thiệu dùng nhịp expressive (400–900 ms), easing decelerate cho vào, standard cho di chuyển. |
| Material Design motion ([M1 duration & easing](https://m1.material.io/motion/duration-easing.html); M3 tokens qua [Flutter gen_defaults](https://flutter.googlesource.com/mirrors/flutter/+/adc7dfe87ebc5ff6cb6ceb786efaa83058fdc1a1/dev/tools/gen_defaults/lib/motion_template.dart)) | Emphasized/decelerate cho phần tử vào màn; duration tăng theo kích thước thay đổi; tránh linear cho chuyển vị. | motion.md §3, §6 (camera dài hơn highlight). |
| Nielsen Norman Group ([Animation duration](https://www.nngroup.com/articles/animation-duration/), [Animation purpose](https://www.nngroup.com/articles/animation-purpose-ux/)) | Animation phải có mục đích (phản hồi, quan hệ không gian, hướng chú ý); thay đổi lớn ~200–500 ms; animation thu hút chú ý trước mọi thứ khác → dùng tiết kiệm. | motion.md §1, §4 (một chuyển động chính); storytelling (dẫn chú ý). |
| Adobe — [Six principles of animation in UX](https://blog.adobe.com/en/publish/2019/06/19/designing-animation-six-principles-using-animation-ux) | Easing, offset/delay (stagger), parent–child, continuity. | motion.md §4 stagger 80–150 ms; diagrams (cha–con). |
| Disney 12 principles (Thomas & Johnston), phần áp dụng cho motion graphics | Staging, timing, slow in/out, follow-through; *staging* = một ý rõ ràng mỗi lúc. | motion.md §4, quality-review (khung trống, nhiều tiêu điểm). |
| Edward Tufte; Gestalt principles | Tỉ lệ dữ liệu/mực, bỏ trang trí không mang nghĩa; proximity, similarity, alignment. | visual-design §2 (nhịp khoảng cách), §6 nhất quán; diagrams §1 (mỗi đường là khẳng định). |
| WCAG 2.2 (1.4.3 Contrast) | 4.5:1 chữ thường, 3:1 chữ lớn; không chỉ dựa vào màu. | visual-design §4–5. |
| BBC Subtitle Guidelines (qua [tóm tắt](https://clevercast.com/bbc-subtitling-guidelines)) *(cần đối chiếu bản gốc)*; Netflix Timed Text Style Guide | ~160–180 wpm, ≤ 2 dòng, ngắt theo cụm nghĩa, ~15–17 ký tự/giây, dòng ≤ ~42 ký tự. | quality-review §3.7. |
| EBU R 128 / title-safe & action-safe (SMPTE ST 2046-1 ~5%/3.5%) | Mức to ~−23 LUFS cho broadcast; web thường −14…−16; lề an toàn ~5%. | quality-review §3.7 dùng dải các scene đã nghiệm thu (−16…−18 LUFS); visual-design §2 lề 80 px. |
| Anthropic — [Equipping agents with Agent Skills](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills), [Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices) | Progressive disclosure: SKILL.md ngắn như mục lục (< 500 dòng), reference nạp khi cần; description nói *khi nào* dùng; hướng dẫn cụ thể + ví dụ thật hơn nguyên tắc chung. | Cấu trúc skill: SKILL.md + bảng định tuyến reference; ví dụ hiệu chuẩn có timestamp thật. |
| OpenAI Codex — [Agent Skills](https://developers.openai.com/codex/skills) | Codex quét `.agents/skills` từ thư mục làm việc lên repo root; frontmatter `name`/`description`. | Đặt skill tại `.agents/skills/`; Claude Code dùng file trỏ `.claude/skills/`. |

Không đưa vào: token thời lượng UI vi mô (< 150 ms) — không phù hợp video xem thụ động; parallax/3D/particle — trái house style; quy tắc phụ đề 3 dòng — pipeline giới hạn 2.
