# VisionFit AI Pro — Hệ thống Phân tích Cơ sinh học & Đánh giá Kỹ thuật Tập Gym

**VisionFit AI Pro** là mô-đun trí tuệ nhân tạo cục bộ (PyTorch) phục vụ nhận diện động tác tập thể hình (**Squat**, **Push-up**), đếm số lần lặp (reps) và chấm lỗi kỹ thuật theo chuẩn **NASM CPT** — hoạt động thống nhất trên cả **Web Studio độc lập**, **Mobile App (Hội viên & HLV)** và **Web Admin Portal** thông qua Laravel Backend & MinIO S3 Object Storage.

---

## 1. Kiến trúc AI 3 tầng

```text
Video tải lên / Camera trực tiếp
   │
   ▼
[Tầng 1: Cảm biến trích xuất khớp — core/pose_engines.py]
   • YOLOv8-Pose VisionFit v4b (models/pose_yolo_v4b_candidate.pt — 100% PyTorch Fine-tuned freeze=10, mặc định cho Mobile & Web)
   • MediaPipe Pose Landmarker (Baseline đối chiếu & dự phòng ổn định, RunningMode.VIDEO)
   • PoseNet v1 (models/pose_unified_v1.pt — tùy chọn đối chiếu nghiên cứu)
   │
   ▼
[Tầng 2: ActionNet — models/action_visionfit.pt (1D-CNN PyTorch tự train 100% từ đầu)]
   • Tự động nhận diện Squat / Push-up / General từ chuỗi 33 khớp chuẩn hóa theo tâm hông + 11 góc khớp
   • Độ chính xác tập test người lạ: 93.4% (Macro-F1 0.871), tự nhận diện 30/30 video không phụ thuộc tên file
   │
   ▼
[Tầng 3: Bộ phân tích Cơ sinh học NASM + FormNet (models/form_visionfit.pt — thử nghiệm)]
   • Biomechanical FSM tính góc gối / độ nghiêng thân / khuỷu tay / trục plank, bắt lỗi từng rep + gợi ý sửa form tiếng Việt
   • Xuất video thành phẩm MP4 có khung xương & HUD tiếng Việt đầy đủ dấu (core/hud.py)
```

---

## 2. Luồng tích hợp End-to-End trong hệ thống VisionFit

```text
[Mobile App — Hội viên]  (modules/appmobile/VF — AiVideoAnalysisScreen.tsx)
   │  Tải video tập luyện (Chunked Upload 2MB/chunk)
   ▼
[Laravel Backend Gateway :8000]  (modules/backend/visionfit — PhanTichAiController.php)
   │  Tự động bật ngầm AI Worker nếu chưa chạy & chuyển tiếp file phân tích
   ▼
[VisionFit AI Pro Worker :8001]  (modules/model_AI/build/visionfit-ai-pro/web_server.py)
   │  Trả JSON kết quả từng rep + video khung xương MP4
   ▼
[Lưu trữ & Đồng bộ]
   ├── MinIO S3 Object Storage (bucket visionfit-videos, tự fallback local nếu chưa bật MinIO)
   ├── MySQL (bảng phan_tich_ai_videos, stream HTTP 206 Range cho Android ExoPlayer & Web)
   ├── Mobile App — HLV (TrainerAiReview.tsx): nhận thông báo, xem video khung xương & duyệt/chấm điểm
   └── Web Admin Portal (phanTichAI.vue, video.vue, trainerReview.vue, baoCaoAI.vue)
```

---

## 3. Bộ tài liệu chính thức (`docs/`)

| Tài liệu | Nội dung |
| :--- | :--- |
| **[docs/BAO_CAO_DO_AN_AI.md](docs/BAO_CAO_DO_AN_AI.md)** | **Báo cáo chính khóa luận:** kiến trúc phiên bản tích hợp App (`YOLOv8-Pose v4b` + `ActionNet` + FSM NASM), bảng số liệu Val/Test người lạ, parity `33/33`, tốc độ CPU & hướng phát triển. |
| **[docs/BAO_CAO_DOI_CHIEU_PHIEN_BAN_AI.md](docs/BAO_CAO_DOI_CHIEU_PHIEN_BAN_AI.md)** | **Báo cáo 2 phiên bản còn lại:** nghiên cứu so sánh `PoseNet` tự viết (`v1 → v2 → v3`) và `MediaPipe` Baseline/Fallback, kèm bảng đối chiếu tổng hợp 3 dòng công nghệ. |
| **[docs/HUONG_DAN_TRAIN_VA_MO_RONG_BAI_TAP.md](docs/HUONG_DAN_TRAIN_VA_MO_RONG_BAI_TAP.md)** | **Cẩm nang huấn luyện & mở rộng:** hướng dẫn từng bước khi thêm video Squat/Push-up mới hoặc mở rộng bài tập hoàn toàn mới. |

*(Các tài liệu lịch sử cũ được lưu gọn trong `docs/archive/`.)*

---

## 4. Cấu trúc thư mục chính

```text
visionfit-ai-pro/
├── analyzers/           # Bộ phân tích cơ sinh học & FSM (visionfit.py, push_up_analyzer.py, ...)
├── core/                # Cảm biến (pose_engines.py), AI runtime (ai_models.py), HUD tiếng Việt (hud.py), pose_model.py
├── docs/                # 3 tài liệu chính thức + archive/
├── models/              # Trọng số: pose_yolo_v4b_candidate.pt, action_visionfit.pt, form_visionfit.pt, pose_unified_v1.pt
├── reports/             # Video tạm xuất ra, kết quả kiểm chứng JSON & ảnh đối chiếu A/B
├── tests/               # Bộ kiểm thử pytest (20 tests), parity_live_vs_offline.py, live_webfeed_gap.py
├── training/            # Script tạo dataset & huấn luyện (build_mp_cache.py, train_action_form.py, train_yolo_pose_v4b.py, ...)
├── web/                 # Giao diện VisionFit AI Studio độc lập (index.html, app.js, style.css)
├── web_server.py        # HTTP Worker server (Live + Upload/Analyze + Benchmark API)
└── run.py               # CLI tiện ích chạy nhanh
```

---

## 5. Cài đặt & Khởi chạy nhanh

### 5.1. Cài môi trường Python (lần đầu trên máy mới)

Chạy từ thư mục `modules/model_AI/build/visionfit-ai-pro`:

```bash
python3 -m venv .venv
.venv/bin/pip install --upgrade pip
.venv/bin/pip install torch numpy opencv-python ultralytics mediapipe pillow pytest
```

### 5.2. Chạy AI Worker & Kiểm thử

> **Lưu ý cổng:** Khi chạy cùng hệ thống VisionFit, **Laravel Backend** sử dụng cổng **`8000`**, còn **VisionFit AI Pro** chạy ở cổng **`8001`** (Laravel sẽ tự động khởi chạy ngầm `web_server.py --port 8001` khi nhận yêu cầu phân tích đầu tiên nếu dịch vụ chưa bật).

```bash
# 1. Khởi động thủ công AI Worker / Web Studio tại http://127.0.0.1:8001
.venv/bin/python web_server.py --port 8001

# 2. Chạy toàn bộ unit & integration tests (20 tests)
.venv/bin/pytest tests/ -q

# 3. Kiểm chứng đồng bộ Offline == Live == Loop == Auto Detect
.venv/bin/python tests/parity_live_vs_offline.py --engine yolo_pose --all
.venv/bin/python tests/parity_live_vs_offline.py --engine mediapipe --all
```

### 5.3. Cấu hình tích hợp Backend & Lưu trữ MinIO (`modules/backend/visionfit/.env`)

```env
AI_VISION_URL=http://127.0.0.1:8001
AI_VIDEO_DISK=minio        # Đổi thành 'local' nếu không bật MinIO (hệ thống cũng tự fallback local)
AI_VIDEO_RETENTION_DAYS=30

MINIO_ENDPOINT=http://127.0.0.1:9005
MINIO_KEY=minioadmin
MINIO_SECRET=minioadmin123
MINIO_BUCKET=visionfit-videos
MINIO_REGION=us-east-1
```

Lệnh dọn video AI đã quá hạn lưu trữ (có thể đưa vào cron job):

```bash
cd modules/backend/visionfit
php artisan ai:don-video-cu
```

---

## 6. Danh sách API chính

### AI Worker trực tiếp (`web_server.py` — cổng `8001`)
- `GET /api/status`: trạng thái hệ thống, danh sách cảm biến và thông tin các mô hình AI đã nạp.
- `POST /api/predict_pose`: xử lý khung hình Live theo phiên FSM backend (nhận `engine`: `yolo_pose` / `mediapipe` / `posenet`, trả 33 khớp + dự đoán `ActionNet` + số rep/form thời gian thực).
- `POST /api/upload_and_analyze?exercise=auto&engine=yolo_pose`: nhận video tải lên, tự động nhận diện bài tập bằng `ActionNet`, phân tích từng rep và trả về đường dẫn video khung xương MP4 + JSON chi tiết.

### Laravel Gateway cho Mobile & Web Admin (`PhanTichAiController` — cổng `8000`)
- `POST /api/ai-phan-tich/upload-chunk` & `POST /api/ai-phan-tich/hoan-tat-upload`: tải video lớn theo từng chunk 2MB từ Mobile App và kích hoạt phân tích AI.
- `GET /api/ai-phan-tich/xem-video?id={id}`: stream video khung xương từ MinIO/local chuẩn **HTTP 206 Partial Content (Range)**.
- `GET /api/ai-phan-tich/lich-su` · `DELETE /api/ai-phan-tich/lich-su/{id}`: xem & xóa lịch sử phân tích của Hội viên.
- `GET /api/trainer/ai-phan-tich/cho-duyet` · `POST /api/trainer/ai-phan-tich/{id}/duyet`: danh sách & duyệt kết quả AI phía Huấn luyện viên.
- `GET /api/admin/ai-phan-tich/danh-sach` · `GET /api/admin/ai-phan-tich/bao-cao` · `DELETE /api/admin/ai-phan-tich/{id}`: quản trị, thống kê AI & dung lượng lưu trữ MinIO trên Web Admin.
