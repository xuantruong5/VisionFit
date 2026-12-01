# Báo cáo kiến trúc Hybrid (Pha A + Pha B) — 01/12/2026

Nhánh `Ngoc-dev` @ `9430228` + thay đổi chưa commit. Mọi số liệu do script trong `tests/` và `training/` tạo ra, chạy lại được.
`pose_unified_v1.pt` giữ nguyên (SHA `bd3553b06d1f64b9`). Không động vào `modules/appmobile/`.

Kiến trúc: camera/video → cảm biến 33 khớp (**MediaPipe mặc định**, PoseNet tùy chọn nghiên cứu) → bộ phân tích cơ sinh học Python
(FSM + luật NASM / PT Trương Thái Lưu, ngưỡng không đổi) → AI tự huấn luyện (**ActionNet** nhận diện bài tập, **FormNet** độ khớp chuẩn) → UI.

## Pha A — MediaPipe làm cảm biến mặc định (đã qua cổng)
- `core/pose_engines.py`: `MediaPipeEngine` (RunningMode.VIDEO, timestamp tăng dần, detector mới cho mỗi phiên/lặp video) và `PoseNetEngine`.
  Cả hai trả keypoints pixel `(33,4)`, nên Live và Offline đi qua cùng một đường.
- Mặc định `engine="mediapipe"` ở `web_server.py` (Live + mọi endpoint phân tích), `analyzers/*.py`, `web/app.js`. API nhận `engine`; UI có ô chọn
  "MediaPipe (Mặc định)" / "PoseNet Self-Trained (Nghiên cứu)". Đổi engine = phiên mới.
- Nhãn trung thực: tiêu đề trang, huy hiệu header, trạng thái cảm biến, HUD video và trường `ai_engine` của báo cáo đều ghi đúng engine đang chạy
  (`MediaPipe Pose + VisionFit AI` hoặc `PoseNet Self-Trained (Research) + VisionFit AI`). Câu "PoseNet 100% Self-Trained" đã bỏ khỏi header.
- **Cổng kiểm chứng** (`tests/parity_live_vs_offline.py`):
  | Kiểm tra | MediaPipe | PoseNet (tùy chọn) |
  |---|---|---|
  | offline = Live = lặp video (rep, GOOD/BAD/UNK) | **30/30** video | 6/6 (bộ baseline) |
  | 5 video baseline + `a.mp4` | 6/6 | 6/6 |
  | pytest | 19/19 | |
- Số rep MediaPipe (rep / GOOD / BAD): `person10_squat` 5/5/0 · `squat_dung_nu_chuan_2` 3/1/2 · `squat_dung_nu_45do_chuan` 3/3/0 ·
  `pushup_dung_nu_chuan_10reps` 10/9/1 · **`a.mp4` 5/2/3** · `squat_sai_ha_nong_doc_1080p` 0. Bảng đủ 30 video: `reports/parity_mediapipe_all_final.json`.
- **Video ra 0 rep, nguyên nhân đã xác minh (không hạ ngưỡng):**
  - `squat_sai_ha_nong_doc_1080p` (= `6868320…`): góc gối nhỏ nhất ~131° → squat nông, không chạm đáy → đúng là không có rep hợp lệ.
  - `person12_squat`: góc gối nhỏ nhất ~102° (p5 113°) → không chạm đáy; ngoài ra 95 frame bị cổng "Tỷ lệ giải phẫu bất thường".
  - `squatsai`: góc gối luôn ≥157° nhưng hông hạ 0.55 → nhiều khả năng quay chính diện bị FSM nhận là góc nghiêng (hạn chế phát hiện góc nhìn của FSM, chưa sửa).
- **Thời gian xuất video (tuần tự, 1 tiến trình), MediaPipe ≈ 20 ms/frame (PoseNet ≈ 11 ms):**
  `person10_squat` (1101 frame) 22.3 s · `squat_dung_nu_chuan_2` 7.0 s · `squat_dung_nu_45do_chuan` 9.6 s ·
  `squat_sai_ha_nong_doc_1080p` 6.8 s · `pushup_10reps` 15.0 s · `a.mp4` 8.9 s. **Clip ≤ ~12 s nằm trong 7–10 s; clip dài vượt mốc 3–7 s.**
  Chưa có file `pose_landmarker_lite.task` để thử cấu hình nhanh hơn.

## Pha B — ActionNet + FormNet chạy thật ở runtime
Dữ liệu: `training/build_mp_cache.py` lưu keypoints MediaPipe (offline) của 31 video duy nhất (12,759 frame) vào `data/mp_cache/`.
Chia **theo người**, không nhóm nào ở hai tập:
- **test (không train, không chọn model):** `holdout/a.mp4` + `person14_squat` + `pushup_nu_dung_chuan` + `pushup_sai_ha_nong`.
- val: `person11_squat`, `person13_squat`, `person_push_nam`, `person_push_nhomong`. train: phần còn lại.
- Thư mục `videos/general/` chỉ chứa bản sao của `person10_squat`, nên lớp `general` lấy từ các đoạn đứng/nghỉ trong video + video incline press.

### ActionNet (`models/action_visionfit.pt`) — hoạt động tốt, mẫu test nhỏ
Kiến trúc: ActionNet 1D-CNN có sẵn, đầu vào mở rộng: skeleton chuẩn hóa theo tâm hông/tỉ lệ thân + 11 góc/định hướng thân (không phụ thuộc nền/vị trí).
| Tập test (người chưa thấy) | Kết quả |
|---|---|
| Cửa sổ 2 s (61 cửa sổ) | accuracy **93.4%**, macro-F1 **0.871**; confusion (hàng = thật; squat/push_up/general): `[[34,0,0],[0,18,4],[0,0,5]]` |
| Cả video (4 clip, gồm `a.mp4`) | **4/4** đúng (`a.mp4` squat 0.90) |
| Tự nhận diện 30 video, **không dùng tên file** | **30/30** (26 clip thuộc train/val, **4/4 clip held-out**) |
- Tích hợp: Live (`/api/predict_pose` trả `action`; chế độ **Tự động** chờ ActionNet đủ tin cậy rồi phát lại frame đệm qua FSM, nên không mất rep — parity chế độ tự động = offline **30/30**),
  `/api/predict_action`, và `auto_detect_exercise_type()` (ActionNet quyết định trước; tên file chỉ dùng khi ActionNet không chắc hoặc cho incline press).
- Hạn chế: chỉ 3 lớp; `general` có rất ít dữ liệu (50 cửa sổ train, 5 cửa sổ test) và **chưa được thử trên video không phải bài tập** (đi bộ, đứng yên dài…).

### FormNet (`models/form_visionfit.pt`) — **thử nghiệm, chưa được chứng minh**
Dữ liệu: 117 rep cắt bằng FSM; 101 rep train+val, 11 rep test, 5 rep `a.mp4` (không nhãn).
| Cách đặt nhãn | Leave-one-person-out (101 rep) | Test (11 rep) |
|---|---|---|
| **Nhãn thư mục dung/sai** (yêu cầu ban đầu) | accuracy **22.8%** (tệ hơn đoán ngẫu nhiên, dự đoán ngược nhãn) | 36% |
| **Phán quyết bộ luật NASM** (chưng cất, **bản triển khai**) | khớp luật **84.2%**; so nhãn thư mục 69.3% | khớp luật 54.5%, so nhãn thư mục 45.5% |
| Mốc: bộ luật so nhãn thư mục | 67.3% | 72.7% |
| Mốc: luôn đoán lớp đa số | 55.4% | |
- **Vấn đề nằm ở nhãn:** nhãn thư mục chỉ khớp phán quyết bộ luật 67%. Ví dụ `squat_sai_ha_nong` (thư mục "sai") có cả 7 rep đạt luật,
  `pushup_dung_nu_met4_chuan` (thư mục "đúng") chỉ 2/8 rep đạt luật, `pushup_sai_vong_lung_user_2` ("sai") 10/10 đạt luật.
- Vì vậy model đưa vào hệ thống được huấn luyện để **xấp xỉ phán quyết của bộ luật NASM**. Điểm "AI Form xx%" nghĩa là "xác suất rep đạt chuẩn NASM theo bộ luật",
  **không phải** độ chính xác độc lập của việc chấm form. FormNet không hơn bộ luật (so nhãn thư mục 69% so với 67%).
- Điểm FormNet nhạy với sai khác nhỏ của keypoints: rep 1 của `a.mp4` ra 27.6% lúc huấn luyện, 52.1% khi chạy thật.
- UI ghi "AI Form (thử nghiệm)" kèm chú thích; `/api/status` công bố các con số trên. Bộ luật NASM vẫn là chuẩn giải thích từng lỗi.

### Live trên luồng trình duyệt thật (ảnh JPEG 480px)
`tests/live_webfeed_gap.py` (Live tự động vs offline file gốc, 15 video): số rep trùng **14/15**; phán quyết GOOD/BAD trùng **11/15**
(khác: `squat_dung_nu_chuan_2`, `a.mp4` 2/3 → 1/4, `person14_squat`, `pushup_nam_dung_chuan_2`). Nguyên nhân: ảnh nhỏ và nén làm keypoints dịch nhẹ.

## Việc cần lưu ý
- `models/*.pt` bị `.gitignore`: muốn commit hai model mới phải `git add -f models/action_visionfit.pt models/form_visionfit.pt`. `data/` và `data/mp_cache/` cũng không nên commit (nặng).
- Server cổng 8000 cần **restart** để nạp code mới.
- Giao diện mới chỉ được kiểm bằng HTTP + `node --check`, chưa kiểm bằng trình duyệt thật.
- Vòng PoseNet v2/v3 (ablation) giữ nguyên: `reports/ab_compare/`, `reports/benchmarks/pose_unified_v{2,3}_candidate_train.json`.
