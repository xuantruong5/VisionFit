# HƯỚNG DẪN HUẤN LUYỆN & MỞ RỘNG BÀI TẬP — VISIONFIT AI PRO

Tài liệu kỹ thuật hướng dẫn chi tiết cách **bổ sung dữ liệu & huấn luyện lại** cho các bài tập hiện có (**Squat**, **Push-up**) và quy trình **mở rộng thêm bài tập hoàn toàn mới** (lấy ví dụ thực tế: **Kéo xô — Lat Pulldown**).

Toàn bộ lệnh trong tài liệu này chạy từ thư mục gốc mô-đun AI:
```bash
cd modules/model_AI/build/visionfit-ai-pro
```

---

## 1. Bản đồ các mô hình & Script huấn luyện trong hệ thống

| Mô hình | File trọng số (`.pt`) | Nhiệm vụ | Script huấn luyện | Khi nào cần train lại? |
| :--- | :--- | :--- | :--- | :--- |
| **MediaPipe Pose** | `models/mediapipe/pose_landmarker_full.task` | Cảm biến 33 khớp (mặc định ổn định + tạo nhãn offline) | *Không cần train* | Không cần (tự dùng được cho mọi bài tập mới). |
| **`YOLOv8-Pose v4b`** | `models/pose_yolo_v4b_candidate.pt` | Cảm biến PyTorch tự fine-tune (`freeze=10`, 0% MediaPipe runtime) | `training/build_yolo_pose_dataset.py` → `training/train_yolo_pose_v4b.py` | Khi thêm nhiều video góc quay lạ / bài tập có thiết bị che khuất khớp. |
| **`ActionNet`** | `models/action_visionfit.pt` | **1D-CNN tự train 100% từ đầu** phân loại bài tập từ chuỗi khớp chuẩn hóa | `training/build_mp_cache.py` → `training/train_action_form.py` | **BẮT BUỘC** khi thêm video mới nhiều người hoặc thêm bài tập mới (như Kéo xô). |
| **`FormNet`** | `models/form_visionfit.pt` | 1D-CNN thử nghiệm ước lượng điểm Form (0–100%) theo rep | `training/train_action_form.py` | Khi có thêm bộ nhãn chuẩn cấp từng rep. |
| **`PoseNet v1/v3`** | `models/pose_unified_v1.pt` | Bản nghiên cứu đối chiếu (Ablation Study) | `training/train_unified_v3.py` | *Giữ nguyên làm mốc lịch sử, không cần ghi đè.* |

---

## 2. Kịch bản 1: Thêm video mới cho bài tập ĐÃ CÓ (Squat / Push-up)

Áp dụng khi nhóm quay hoặc sưu tầm thêm video người mới, góc quay mới (chính diện, chéo 45°, khung dọc 9:16, nền phòng khách/ngoài trời...) cho **Squat** hoặc **Push-up**.

### Bước 1: Sắp xếp video vào đúng thư mục & đặt tên chuẩn
Đặt file `.mp4` (không dấu, không khoảng trắng, nên kèm mã người để dễ tách tập theo chủ thể):
- Squat chuẩn: `videos/squat/dung/<ten_nguoi>_squat_chuan.mp4`
- Squat lỗi: `videos/squat/sai/<ten_nguoi>_squat_sai_<ten_loi>.mp4`
- Push-up chuẩn: `videos/push_up/dung/<ten_nguoi>_pushup_chuan.mp4`
- Push-up lỗi: `videos/push_up/sai/<ten_nguoi>_pushup_sai_<ten_loi>.mp4`

> **Quy tắc tách người (Zero Data Leakage):**
> - Nếu video quay **người mới hoàn toàn** dùng để kiểm thử độc lập, đặt vào `videos/holdout/` hoặc thêm tên nhóm vào danh sách `TEST` trong script dataset — **tuyệt đối không để cùng 1 người xuất hiện ở cả `train` và `val`/`test`**.
> - Nếu cùng 1 người quay nhiều clip khác nhau, khai báo gom nhóm trong dict `GROUP_OF` của `training/build_yolo_pose_dataset.py` và `training/train_action_form.py`.

### Bước 2: Cập nhật cache 33 khớp MediaPipe (chạy offline 1 lần)
Script sẽ tự động chỉ quét các video mới chưa có trong `data/mp_cache/`:
```bash
.venv/bin/python training/build_mp_cache.py
```

### Bước 3: Train lại `ActionNet` (và `FormNet`)
Huấn luyện lại mạng phân loại bài tập trên chuỗi khớp chuẩn hóa mới (~1–2 phút):
```bash
.venv/bin/python training/train_action_form.py
```
Kiểm tra nhanh kết quả sau khi chạy xong tại:
- `reports/benchmarks/action_form_eval.json` (xem `test_windows` Accuracy/Macro-F1 và `test_videos`).
- Trọng số mới tự lưu vào `models/action_visionfit.pt` và `models/form_visionfit.pt`.

### Bước 4: Fine-tune lại cảm biến `YOLOv8-Pose v4b` (Tùy chọn khi muốn nâng độ bám khớp PyTorch)
1. Tạo lại dataset YOLO-Pose 17 khớp COCO từ `data/mp_cache/` (tăng `--train-frames` nếu thêm nhiều video):
```bash
.venv/bin/python training/build_yolo_pose_dataset.py --train-frames 3000 --val-frames 500
```
2. Chạy fine-tune **có kiểm soát (BẮT BUỘC giữ `freeze=10` và `lr0=0.0005` để không quên khả năng tìm người lạ)**:
```bash
.venv/bin/python training/train_yolo_pose_v4b.py
```
- Checkpoint tốt nhất được lưu tại `models/pose_yolo_v4b_candidate.pt` (~10–15 phút trên Apple Silicon MPS).
- Nhớ dọn thư mục tạm `runs/` sau khi kiểm tra xong để nhẹ ổ cứng.

### Bước 5: Kiểm chứng trước khi đưa vào chạy thật
```bash
# 1. Chạy unit tests + hybrid tests
.venv/bin/pytest tests/ -q

# 2. So sánh A/B trên tập test người lạ (không ghi đè nếu xấu đi)
.venv/bin/python training/ab_yolo_v4.py

# 3. Kiểm chứng đồng bộ Live = Offline = Loop = Auto Detect
.venv/bin/python tests/parity_live_vs_offline.py --engine mediapipe --all
.venv/bin/python tests/parity_live_vs_offline.py --engine yolo_pose --all

# 4. Restart server để nạp model mới vào RAM
pkill -f "web_server.py" || true
.venv/bin/python web_server.py --port 8000
```

---

## 3. Kịch bản 2: Mở rộng sang BÀI TẬP HOÀN TOÀN MỚI (Ví dụ: Kéo xô — `lat_pulldown`)

Khi muốn thêm một bài tập mới hoàn toàn (như **Kéo xô / Lat Pulldown**, **Lunge**, **Plank**, **Bicep Curl**, **Overhead Press**...), làm lần lượt theo **6 bước chuẩn** sau:

### Câu hỏi đầu tiên: Có cần train lại mô hình bắt khớp không?
- **Với `MediaPipe`:** **KHÔNG cần train lại**, nhận diện sẵn 33 khớp ở tư thế ngồi kéo cáp ngay lập tức.
- **Với `YOLOv8-Pose v4b`:** Thường **chưa cần train ngay** ở giai đoạn thử nghiệm đầu tiên (vì tư thế ngồi thẳng giơ tay kéo thanh đã có sẵn trong 200.000 ảnh COCO). Chỉ cần thêm dữ liệu `lat_pulldown` vào `build_yolo_pose_dataset.py` và chạy lại `train_yolo_pose_v4b.py` (`freeze=10`) **nếu thực tế đo thấy dây cáp/thanh tạ che khuất làm lệch khớp vai–khuỷu**.

---

### Bước 1: Thu thập & tổ chức bộ video bài Kéo xô
Tạo 2 thư mục mới:
```bash
mkdir -p videos/lat_pulldown/dung videos/lat_pulldown/sai
```
- **Khuyến nghị dữ liệu tối thiểu để `ActionNet` tổng quát hóa tốt sang người lạ:**
  - Tối thiểu **6–10 người khác nhau** (nam & nữ, trang phục khác nhau, máy kéo khác nhau).
  - Mỗi người 1–2 video (5–10 rep/video), tách sẵn **2 người riêng** làm tập `val` / `test` (zero data leakage).
  - **Góc quay tối ưu cho Kéo xô:** góc **chính diện sau lưng (180°)** hoặc **chéo 45° phía trước/sau** sao cho thấy rõ trọn vẹn **vai (11, 12) – khuỷu tay (13, 14) – cổ tay (15, 16) – hông (23, 24)**.

### Bước 2: Trích xuất đặc trưng 33 khớp vào cache
1. Mở `training/build_mp_cache.py`, đảm bảo vòng quét thư mục bao gồm `videos/lat_pulldown/` (script hiện tại quét toàn bộ thư mục con trong `videos/` theo cấu trúc `<bai_tap>/<dung|sai>/`).
2. Chạy trích xuất:
```bash
.venv/bin/python training/build_mp_cache.py
```

### Bước 3: Thêm nhãn `lat_pulldown` và train lại `ActionNet`
1. Mở `training/train_action_form.py`:
   - Thêm `'lat_pulldown'` vào danh sách nhãn (ví dụ `LABELS = ['squat', 'push_up', 'lat_pulldown', 'general']`).
   - Ánh xạ thư mục `lat_pulldown` → nhãn `'lat_pulldown'` và thêm 1–2 nhóm người kéo xô mới vào `VAL_GROUPS` / `TEST` để đánh giá trung thực.
   - Bổ sung góc cơ sinh học đặc trưng của kéo xô (nếu chưa có trong 11 kênh góc) như góc vai–khuỷu–cổ tay và góc hông–vai–khuỷu (cả 2 góc này **đều đã có sẵn** trong 11 kênh góc của `core/ai_models.py`!).
2. Chạy train lại `ActionNet`:
```bash
.venv/bin/python training/train_action_form.py
```
3. Kiểm tra `reports/benchmarks/action_form_eval.json`: đảm bảo Confusion Matrix không bị nhầm giữa `lat_pulldown` với `squat` / `general`.

### Bước 4: Xây dựng Bộ phân tích Cơ sinh học & FSM riêng cho Kéo xô
Tạo file mới `analyzers/lat_pulldown_analyzer.py` (tham khảo cấu trúc chuẩn từ `analyzers/push_up_analyzer.py`):

1. **Các chỉ số cơ sinh học chuẩn PT cho Kéo xô (`BiomechanicalLatPulldownAnalyzer`):**
   - **Góc khuỷu tay `(11-13-15)` và `(12-14-16)` (Biên độ kéo & duỗi):**
     - Pha chuẩn bị / Duỗi tay đỉnh (*TOP / READY*): góc khuỷu **`>= 150°–160°`** và cổ tay cao hơn vai (`wrist_y < shoulder_y`).
     - Pha kéo xuống (*PULLING*): góc khuỷu giảm dần, cổ tay đi xuống ngang cằm / ngực trên.
     - Pha đáy (*BOTTOM*): góc khuỷu đạt **`<= 75°–95°`** (kéo sâu đủ biên độ kích hoạt cơ xô).
     - Lỗi kéo nông (*Incomplete Pull*): góc khuỷu thấp nhất `> 105°`.
     - Lỗi không duỗi hết tay ở đỉnh (*Incomplete Extension*): góc khuỷu cao nhất `< 145°`.
   - **Độ ngả thân người (Vector Hông → Vai so với phương thẳng đứng):**
     - Chuẩn kỹ thuật: ngả nhẹ cố định **`10°–25°`**.
     - Lỗi ngả người giật đà (*Excessive Momentum / Lean Back*): góc thân **`> 35°`** hoặc biên độ đung đưa thân trong 1 rep `> 18°`.
   - **Cân xứng hai tay (Góc quay chính diện/sau lưng):**
     - So sánh độ cao cổ tay trái & phải `|y_wrist_L - y_wrist_R| / torso_len`: nếu lệch `> 0.12` ở pha đáy → cảnh báo **Kéo lệch tay (Asymmetry)**.
   - **Lỗi nhún vai (Shoulder Shrug):**
     - Theo dõi khoảng cách dọc giữa tai (`7, 8`) và vai (`11, 12`) ở pha đáy: nếu vai bị kéo rút sát lên tai → cảnh báo **Hạ thấp bả vai, không rụt cổ**.

2. **Chuẩn giao diện hàm xuất video (để ăn khớp 100% với Live & Offline):**
   - Dùng chung `make_engine(engine, "lat_pulldown")` từ `core/pose_engines.py`.
   - Dùng chung `draw_hud_box(...)` từ `core/hud.py` (hỗ trợ tiếng Việt có dấu, không lỗi `?`).
   - Trả về dict report cùng định dạng chuẩn: `status`, `exercise: "lat_pulldown"`, `ai_engine`, `engine_type`, `total_reps_counted`, `good_reps_count`, `bad_reps_count`, `reps_detail`, `ai_form`.

### Bước 5: Nối bài tập mới vào Backend & Giao diện Web
1. **`web_server.py`:**
   - Trong `LiveSession`: thêm nhánh khởi tạo `BiomechanicalLatPulldownAnalyzer()` khi `exercise == 'lat_pulldown'`.
   - Trong `do_POST()`: thêm route `/api/analyze_lat_pulldown` và thêm nhánh `elif detected_exercise == 'lat_pulldown':` trong `handle_api_upload_and_analyze()`.
   - Trong `handle_api_list_videos()`: thêm `lat_pulldown_videos` quét `videos/lat_pulldown/`.
2. **`web/index.html` & `web/app.js`:**
   - Thêm `<option value="lat_pulldown">🏋️ Thủ công: Kéo xô (Lat Pulldown)</option>` vào `#exerciseTargetSelect` và thêm video mẫu vào dropdown demo.
   - Thêm thanh hiển thị xác suất `Lat Pulldown (Kéo xô)` lấy trực tiếp từ `action.probs.lat_pulldown` của `ActionNet`.
   - Thêm hướng dẫn kỹ thuật chuẩn PT cho Kéo xô trong panel *Hướng dẫn Kỹ thuật & Góc Khớp*.

### Bước 6: Kiểm thử toàn diện cho bài tập mới
1. Bổ sung 1–2 test case trong `tests/test_hybrid.py` kiểm tra `BiomechanicalLatPulldownAnalyzer` và route API.
2. Thêm đường dẫn video kéo xô vào `tests/parity_live_vs_offline.py` và chạy xác nhận:
   ```bash
   .venv/bin/pytest tests/ -q
   .venv/bin/python tests/parity_live_vs_offline.py --engine mediapipe --all
   .venv/bin/python tests/parity_live_vs_offline.py --engine yolo_pose --all
   ```
3. Mở `http://localhost:8000` (sau khi restart server), tải video kéo xô người lạ ở chế độ **Auto Detect** và kiểm tra:
   - `ActionNet` tự nhận diện đúng `Lat Pulldown` (không phụ thuộc tên file).
   - Live và Phân tích video bên dưới trùng số rep & kết quả GOOD/BAD.
   - Chữ tiếng Việt trên HUD video xuất ra rõ nét.

---

## 4. Quy tắc vàng khi Train & Quản lý dự án (Tránh lặp lại lỗi cũ)

1. **Tuyệt đối chia tập theo chủ thể (Subject-Disjoint Split):** Không bao giờ chia ngẫu nhiên theo frame trong cùng 1 video (sẽ làm điểm val ảo ~99% nhưng ra người lạ hỏng nặng).
2. **Luôn khóa backbone (`freeze=10`) + LR thấp (`0.0005`) khi fine-tune `YOLOv8n-pose`:**
   - Bài học thực nghiệm đã chứng minh: fine-tune tự do 20 epoch (`v4`) làm đầu phát hiện người bị quên nền dọc lạ (`a.mp4` mất 201/413 frame), còn khóa backbone (`v4b`) giữ **0 frame mất** và nâng `Pose mAP50-95` từ `0.585 → 0.664`.
3. **Không ghi đè model đang chạy ổn trước khi qua cổng A/B:** Luôn lưu file mới dạng `*_candidate.pt`, chạy kiểm chứng trên tập test người lạ và `parity_live_vs_offline.py` đạt rồi mới trỏ mặc định.
4. **Không hạ thấp ngưỡng cơ sinh học (NASM / PT Trương Thái Lưu)** để làm đẹp tỉ lệ GOOD/BAD.
5. **Quản lý Git sạch:**
   - Không commit thư mục nặng (`data/mp_cache/`, `data/yolo_pose_gym/`, `runs/`, `videos/`).
   - Khi có file trọng số mới cần đưa lên Git (ví dụ `models/pose_yolo_v4b_candidate.pt`), thêm ngoại lệ `!models/<ten_file>.pt` vào `.gitignore` thay vì bỏ chặn cả thư mục `models/`.
   - Luôn **restart `web_server.py`** sau khi thay model hoặc sửa file Python để tiến trình nạp code mới vào RAM.
