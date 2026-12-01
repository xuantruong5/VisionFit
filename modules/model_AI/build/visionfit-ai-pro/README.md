# VisionFit AI Pro — Hệ thống Phân tích Cơ sinh học & Đánh giá Kỹ thuật Tập Gym

**VisionFit AI Pro** là mô-đun trí tuệ nhân tạo cục bộ (PyTorch) phục vụ nhận diện động tác tập thể hình (**Squat**, **Push-up**), đếm số lần lặp (reps) và chấm lỗi kỹ thuật theo chuẩn **PT Trương Thái Lưu (NASM CPT)** — hoạt động thống nhất trên cả **Live Workout (Webcam/Video trực tiếp)** và **Phân tích Video tải lên (Offline)**.

---

## 1. Kiến trúc hệ thống 3 tầng

```text
Webcam / Video tải lên
   │
   ▼
[Tầng 1: Cảm biến trích xuất khớp — core/pose_engines.py]
   • YOLOv8-Pose VisionFit v4b (models/pose_yolo_v4b_candidate.pt — 100% PyTorch Fine-tuned freeze=10, 0% MediaPipe runtime)
   • MediaPipe Pose Landmarker (Baseline đối chiếu & dự phòng ổn định, RunningMode.VIDEO)
   • PoseNet v1 (models/pose_unified_v1.pt — tùy chọn đối chiếu nghiên cứu)
   │
   ▼
[Tầng 2: ActionNet — models/action_visionfit.pt (1D-CNN PyTorch tự train 100% từ đầu)]
   • Tự động nhận diện Squat / Push-up / General từ chuỗi 33 khớp chuẩn hóa theo tâm hông + 11 góc khớp
   • Độ chính xác tập test người lạ: 93.4% (Macro-F1 0.871), tự nhận diện 30/30 video không dùng tên file
   │
   ▼
[Tầng 3: Bộ phân tích Cơ sinh học NASM + FormNet (models/form_visionfit.pt — thử nghiệm)]
   • Biomechanical FSM tính góc gối / thân / khuỷu / trục plank, bắt lỗi chi tiết từng rep + gợi ý sửa lỗi
   • Xuất video thành phẩm có khung xương & HUD tiếng Việt đầy đủ dấu (core/hud.py)
```

---

## 2. Bộ tài liệu chính thức (`docs/`)

| Tài liệu | Nội dung |
| :--- | :--- |
| **[docs/BAO_CAO_DO_AN_AI.md](docs/BAO_CAO_DO_AN_AI.md)** | **Báo cáo chính khóa luận:** kiến trúc phiên bản tích hợp App (`YOLOv8-Pose v4b` + `ActionNet` + FSM NASM), bảng số liệu Val/Test người lạ, parity `33/33`, tốc độ CPU & hướng phát triển. |
| **[docs/BAO_CAO_DOI_CHIEU_PHIEN_BAN_AI.md](docs/BAO_CAO_DOI_CHIEU_PHIEN_BAN_AI.md)** | **Báo cáo 2 phiên bản còn lại:** nghiên cứu so sánh `PoseNet` tự viết (`v1 → v2 → v3`) và `MediaPipe` Baseline/Fallback, kèm bảng đối chiếu tổng hợp 3 dòng công nghệ. |
| **[docs/HUONG_DAN_TRAIN_VA_MO_RONG_BAI_TAP.md](docs/HUONG_DAN_TRAIN_VA_MO_RONG_BAI_TAP.md)** | **Cẩm nang huấn luyện & mở rộng:** hướng dẫn từng bước khi thêm video Squat/Push-up mới hoặc thêm bài tập hoàn toàn mới (ví dụ **Kéo xô / Lat Pulldown**). |

*(Các tài liệu lịch sử cũ được lưu gọn trong `docs/archive/`.)*

---

## 3. Cấu trúc thư mục chính

```text
visionfit-ai-pro/
├── analyzers/           # Bộ phân tích cơ sinh học & FSM (visionfit.py, push_up_analyzer.py, ...)
├── core/                # Cảm biến (pose_engines.py), AI runtime (ai_models.py), HUD tiếng Việt (hud.py), pose_model.py
├── docs/                # 3 tài liệu chính thức + archive/
├── models/              # Trọng số: pose_yolo_v4b_candidate.pt, action_visionfit.pt, form_visionfit.pt, pose_unified_v1.pt
├── reports/             # Kết quả kiểm chứng JSON & ảnh đối chiếu A/B (ab_yolo_v4b/, ab_compare/, benchmarks/)
├── tests/               # Bộ kiểm thử pytest (20 tests), parity_live_vs_offline.py, live_webfeed_gap.py
├── training/            # Script tạo dataset & huấn luyện (build_mp_cache.py, train_action_form.py, train_yolo_pose_v4b.py, ...)
├── web/                 # Giao diện VisionFit AI Studio (index.html, app.js, style.css)
├── web_server.py        # Backend HTTP server (Live + Upload/Analyze + Benchmark API)
└── run.py               # CLI tiện ích chạy nhanh
```

---

## 4. Khởi chạy nhanh & Kiểm thử

Chạy từ thư mục `modules/model_AI/build/visionfit-ai-pro`:

```bash
# 1. Khởi động Web Studio tại http://localhost:8000
.venv/bin/python web_server.py --port 8000

# 2. Chạy toàn bộ unit & integration tests (20 tests)
.venv/bin/pytest tests/ -q

# 3. Kiểm chứng đồng bộ Offline == Live == Loop == Auto Detect
.venv/bin/python tests/parity_live_vs_offline.py --engine yolo_pose --all
.venv/bin/python tests/parity_live_vs_offline.py --engine mediapipe --all
```

### API chính cho Web & Mobile Integration
- `GET /api/status`: trạng thái hệ thống, danh sách cảm biến và thông tin các mô hình AI đã nạp.
- `POST /api/predict_pose`: xử lý khung hình Live theo phiên FSM backend (nhận `engine`: `yolo_pose` / `mediapipe` / `posenet`, trả 33 khớp + dự đoán `ActionNet` + số rep/form thời gian thực).
- `POST /api/upload_and_analyze?exercise=auto&engine=yolo_pose`: tải video lên, tự động nhận diện bài tập bằng `ActionNet`, phân tích từng rep và trả về video đã gắn khung xương + JSON chi tiết.
- `POST /api/analyze_squat` · `POST /api/analyze_push_up`: phân tích trực tiếp video mẫu có sẵn.
