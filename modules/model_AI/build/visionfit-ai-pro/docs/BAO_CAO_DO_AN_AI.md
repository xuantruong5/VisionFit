# BÁO CÁO KỸ THUẬT MÔ-ĐUN TRÍ TUỆ NHÂN TẠO — VISIONFIT AI PRO

**Hệ thống phân tích kỹ thuật tập luyện thể hình thời gian thực (Squat & Push-up) theo kiến trúc Hybrid 3 tầng**

- **Dự án:** VisionFit (Đồ án tốt nghiệp)
- **Phạm vi mô-đun:** `modules/model_AI/build/visionfit-ai-pro`
- **Nhánh phát triển:** `Ngoc-dev`
- **Chuẩn đánh giá cơ sinh học:** PT Trương Thái Lưu (NASM CPT)
- **Ngày cập nhật:** 01/12/2026

---

## 1. Đặt vấn đề & Mục tiêu bài toán

### 1.1. Bối cảnh thực tế
Người mới tập thể hình (tại nhà hoặc phòng gym không có huấn luyện viên kèm) rất dễ mắc các lỗi tư thế dẫn đến kém hiệu quả hoặc chấn thương:
- **Squat (Gánh đùi):** hạ chưa đủ độ sâu, gập thân quá mức về trước, chụm gối vào trong (*Knee Valgus*), chưa đứng thẳng hết biên độ.
- **Push-up (Hít đất):** hạ ngực nông, võng lưng/xệ hông (*Hip Sag*), nhô mông cao (*Pike*), chưa duỗi thẳng tay ở đỉnh động tác (*Lockout*).

### 1.2. Yêu cầu kỹ thuật đặt ra cho VisionFit AI Pro
1. **Độ chính xác và tổng quát hóa trên người mới:** Hệ thống phải bám đúng khung xương và đếm rep ổn định trên người dùng hoàn toàn mới, đa dạng phông nền (phòng gym, phòng khách, ngoài trời), cả khung hình dọc (9:16) lẫn ngang (16:9).
2. **Thống nhất luồng xử lý (Live = Offline):** Kết quả phân tích trực tiếp qua webcam/video trực tuyến (*Live Workout*) và phân tích video tải lên (*Offline Video Analysis*) phải sử dụng cùng một nguồn khớp và cùng một bộ đánh giá cơ sinh học, không lệch số rep hay kết quả Đúng/Sai.
3. **Tính minh bạch và giải thích được (*Explainable AI*):** Mỗi rep phải chỉ rõ giá trị góc khớp thực tế, ngưỡng chuẩn NASM tương ứng và lời khuyên sửa lỗi cụ thể.
4. **Đóng góp mô hình học sâu tự huấn luyện (PyTorch):** Hệ thống tự huấn luyện mô hình phân loại bài tập (`ActionNet`), thử nghiệm mô hình đánh giá form (`FormNet`) và thực hiện nghiên cứu so sánh 3 thế hệ mạng ước lượng tư thế (`PoseNet v1 → v2 → v3`).

---

## 2. Kiến trúc hệ thống Hybrid 3 tầng

Thay vì gộp toàn bộ bài toán thị giác lẫn suy luận cơ sinh học vào một mô hình đơn lẻ, VisionFit AI Pro tách hệ thống thành **3 tầng chuyên biệt**, phân rõ vai trò giữa tầng cảm biến thị giác và tầng trí tuệ nhân tạo tự huấn luyện của nhóm:

```mermaid
flowchart TD
    A["Đầu vào: Webcam / Video tải lên"] --> B["Tầng 1: Cảm biến trích xuất 33 khớp (Pose Sensor)"]
    B --> B1["MediaPipe Pose Landmarker (Mặc định runtime — RunningMode.VIDEO)"]
    B -.-> B2["PoseNet tự huấn luyện v1 (Tùy chọn đối chiếu nghiên cứu)"]
    B1 --> C["Chuỗi tọa độ 33 khớp chuẩn hóa (pixel + hip-centered + 11 góc)"]
    B2 -.-> C
    C --> D["Tầng 2: ActionNet (1D-CNN PyTorch tự huấn luyện)"]
    D -->|"Tự động nhận diện: Squat / Push-up / General"| E["Tầng 3: Bộ phân tích Cơ sinh học & Đánh giá Form"]
    C --> E
    E --> E1["Biomechanical FSM + Luật NASM / PT Trương Thái Lưu (Chuẩn chính)"]
    E --> E2["FormNet (1D-CNN PyTorch tự huấn luyện — Thử nghiệm song song)"]
    E1 --> F["Kết quả hợp nhất: Số Rep, GOOD/BAD, Góc khớp, Gợi ý sửa lỗi & Video HUD"]
    E2 --> F
```

### Vai trò cụ thể từng thành phần
| Thành phần | Công nghệ / Tệp nguồn | Vai trò trong hệ thống |
| :--- | :--- | :--- |
| **Tầng 1 — Pose Sensor** | `core/pose_engines.py` (`MediaPipeEngine`, `PoseNetEngine`) | Trích xuất 33 khớp `(x, y, z, visibility)` theo cùng một giao diện cho cả Live và Offline. Mặc định dùng **MediaPipe** (`RunningMode.VIDEO`, khởi tạo lại theo từng phiên/vòng lặp để tracking mượt); giữ **PoseNet** làm tùy chọn đối chiếu trên giao diện. |
| **Tầng 2 — `ActionNet`** | `models/action_visionfit.pt` (`analyzers/visionfit.py`) | Mô hình **1D-CNN (PyTorch)** do nhóm tự huấn luyện trên chuỗi 33 khớp đã chuẩn hóa theo tâm hông & tỉ lệ thân (110 kênh đầu vào, cửa sổ 2 giây / 32 bước thời gian). Tự động nhận diện bài tập (`squat`, `push_up`, `general`) ở cả Live và Offline mà **không dựa vào tên file**. |
| **Tầng 3a — Biomechanical FSM** | `analyzers/visionfit.py`, `analyzers/push_up_analyzer.py` | Máy trạng thái hữu hạn (FSM) theo chuẩn **PT Trương Thái Lưu (NASM CPT)** kết hợp kiểm tra chất lượng khung xương: đếm rep, tính góc gối/thân/khuỷu/trục plank, xác định lỗi cụ thể và xuất lời khuyên khắc phục. |
| **Tầng 3b — `FormNet`** | `models/form_visionfit.pt` | Mô hình **1D-CNN nhẹ (PyTorch)** nhận chuỗi 10 đặc trưng góc & quỹ đạo của 1 rep (32 bước) để ước lượng xác suất đạt chuẩn NASM (`AI Form %`), gắn nhãn **thử nghiệm** hiển thị song song với bộ luật NASM. |
| **Hiển thị & Đồng bộ** | `web_server.py`, `web/app.js`, `core/hud.py` | Thống nhất phiên FSM ở backend cho cả Live và Offline; tự động reset trạng thái khi đổi video/lặp video; vẽ HUD tiếng Việt đầy đủ dấu không lỗi ký tự `?`. |

---

## 3. Bộ dữ liệu & Quy trình chia tập chống rò rỉ dữ liệu

### 3.1. Tổng quan dữ liệu
- **Quy mô:** **31 video duy nhất** với tổng cộng **12.759 khung hình** được trích xuất tọa độ 33 khớp offline (`training/build_mp_cache.py`, lưu tại `data/mp_cache/`).
- **Cấu trúc phân loại bài tập:**
  - `videos/squat/dung/` và `videos/squat/sai/`: các góc quay ngang (90°), chéo 45°, chính diện, khung ngang 16:9 và khung dọc 9:16.
  - `videos/push_up/dung/` và `videos/push_up/sai/`: bài tập chuẩn và các lỗi võng lưng, nhô mông, hạ ngực nông.
  - `videos/general/` và các đoạn nghỉ đứng thẳng + `incline_press`: dùng cho lớp nền `general`.
  - `videos/holdout/a.mp4`: video người mới hoàn toàn dùng làm chuẩn kiểm thử độc lập cuối cùng.

### 3.2. Nguyên tắc chia tập theo chủ thể (*Subject-Disjoint Split*)
Để đánh giá trung thực khả năng tổng quát hóa trên người lạ và loại bỏ hoàn toàn hiện tượng rò rỉ dữ liệu (*Zero Data Leakage*), dữ liệu được chia **tuyệt đối theo nhóm người** (không có bất kỳ người nào xuất hiện đồng thời ở hai tập):
- **Tập Test (Holdout — không dùng khi train và không dùng chọn checkpoint):** `holdout/a.mp4`, `person14_squat`, `pushup_nu_dung_chuan`, `pushup_sai_ha_nong`.
- **Tập Validation (chọn checkpoint tốt nhất):** `person11_squat`, `person13_squat`, `person_push_nam`, `person_push_nhomong`.
- **Tập Train:** các nhóm người còn lại.

---

## 4. Nghiên cứu so sánh (Ablation Study): Tự huấn luyện PoseNet (`v1 → v2 → v3`)

Trước khi quyết định sử dụng MediaPipe làm tầng cảm biến mặc định, nhóm đã thiết kế, huấn luyện và đánh giá định lượng **3 thế hệ kiến trúc PoseNet tự xây dựng bằng PyTorch** (theo mô hình Teacher–Student offline auto-labeling trên 17 nhóm người):

| Phiên bản | Kiến trúc mạng | Đầu ra | NME (Val) | PCK@0.2 (Val) | Sai góc gối (Val) | Sai góc khuỷu (Val) | Kết quả trên người lạ `holdout/a.mp4` (Mốc: 5 rep) |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **`PoseNet v1`** | `BodyPoseNet` (CNN 4 tầng từ đầu — Scratch) | Hồi quy 66 tọa độ + 33 visibility | 1.376 | 37.2% | 54.9° | 69.3° | NME `0.89`, góc gối sai `36.0°` → **0 rep** |
| **`PoseNet v2`** | `ResNet18` (Transfer Learning ImageNet) | Hồi quy trực tiếp (FC DualHead) | **0.422** | 26.6% | 30.6° | **48.5°** | NME `0.30`, góc gối sai `22.9°` → **0 rep** |
| **`PoseNet v3`** | `ResNet18` + FPN + Spatial Soft-Argmax | Heatmap 2D + Soft-Argmax | 0.439 | 29.5% | **24.4°** | 66.1° | NME `0.42`, góc gối sai `22.3°` → **1 rep** *(0 GOOD / 1 BAD)* |
| **MediaPipe** | BlazePose (Pretrained) + cùng bộ Python FSM | 33 khớp + 3D `z` + visibility | — | — | — | — | **5/5 rep** (2 GOOD / 3 BAD) |

### Phân tích nguyên nhân & Kết luận khoa học
1. **Kiến trúc Heatmap (`v3`) có hiệu quả toán học rõ rệt:** `v3` giảm sai số góc gối trên tập `val` từ `54.9°` (`v1`) xuống còn **`24.4°`** và đạt sai số rất thấp trên các video nằm trong tập train (`NME = 0.048`, đếm đúng 10/10 rep ở `pushup_dung_nu_chuan_10reps`).
2. **Nút thắt nằm ở quy mô dữ liệu cho bài toán học từ pixel:** Dù đã nâng cấp từ CNN tự viết → Transfer Learning → Heatmap FPN, trên tập train loss tiếp tục giảm sâu (`7.5 → 3.3`) nhưng `val` chững lại sớm và cả 3 mô hình đều gặp khó trên người hoàn toàn lạ (`a.mp4`, các video push-up ngoài tập train). Nguyên nhân cốt lõi là **17 nhóm người không đủ đa dạng bối cảnh/trang phục/góc quay** để học bài toán ước lượng khớp trực tiếp từ ảnh pixel (vốn thường cần hàng chục đến hàng trăm nghìn ảnh như MPII/COCO).
3. **Quyết định thiết kế kiến trúc Hybrid:**
   - Chọn **MediaPipe** làm tầng trích xuất 33 khớp mặc định ở runtime để đảm bảo độ ổn định thực tế cho mọi người dùng mới.
   - Chuyển trọng tâm tự huấn luyện AI của VisionFit sang **không gian đặc trưng xương chuẩn hóa (`ActionNet`)**, nơi ảnh hưởng của phông nền và trang phục đã được triệt tiêu.
   - Giữ lại **`pose_unified_v1.pt`** (SHA256: `bd3553b06d1f64b9`) và toàn bộ kết quả `v1/v2/v3` (`reports/ab_compare/`) làm phần đối chiếu khoa học.

---

## 5. Kết quả mô hình AI tự huấn luyện chạy ở Runtime

### 5.1. Mô hình `ActionNet` (`models/action_visionfit.pt`) — Phân loại bài tập tự động
- **Kiến trúc:** Mạng `1D Temporal CNN` (`in_ch = 110`, `t_steps = 32`, cửa sổ trượt `2.0s`), nhận đầu vào gồm tọa độ 33 khớp đã tịnh tiến về tâm hông, chia chuẩn theo chiều dài thân, kết hợp 11 góc khớp và vector định hướng thân.
- **Checkpoint chọn lọc:** Epoch `51` (chọn theo tập `val` tách người).

#### Bảng hiệu năng chi tiết
| Tập đánh giá | Số mẫu | Accuracy | Macro-F1 | Chi tiết theo lớp (F1) |
| :--- | :---: | :---: | :---: | :--- |
| **Validation** *(4 nhóm người tách biệt)* | 77 cửa sổ | **97.4%** | **0.882** | Squat `1.000` (28) · Push-up `0.978` (46) · General `0.667` (3) |
| **Test Holdout** *(4 người hoàn toàn lạ)* | 61 cửa sổ | **93.4%** | **0.871** | Squat `1.000` (34) · Push-up `0.900` (22) · General `0.714` (5) |

- **Ma trận nhầm lẫn trên tập Test Holdout** *(hàng = nhãn thật; cột = dự đoán; thứ tự: `squat`, `push_up`, `general`)*:

| Thực tế \ Dự đoán | `squat` | `push_up` | `general` |
| :--- | :---: | :---: | :---: |
| **`squat`** | **34** | 0 | 0 |
| **`push_up`** | 0 | **18** | 4 |
| **`general`** | 0 | 0 | **5** |

- **Đánh giá cấp toàn video trên tập Test người lạ (không dùng tên file): 4/4 chính xác:**
  - `holdout/a.mp4`: dự đoán **`squat`** (độ tin cậy `89.6%`)
  - `person14_squat`: dự đoán **`squat`** (độ tin cậy `86.5%`)
  - `pushup_nu_dung_chuan`: dự đoán **`push_up`** (độ tin cậy `92.5%`)
  - `pushup_sai_ha_nong`: dự đoán **`push_up`** (độ tin cậy `51.2%`)
- **Kiểm thử toàn hệ thống không dựa vào tên file:** **30/30 video** nhận diện đúng bài tập (26 clip train/val + **4/4 clip held-out**).
- **Tích hợp Live Auto-Detect:** Khi người dùng chọn chế độ *Tự động*, backend gom bộ đệm khung hình chờ `ActionNet` đạt đủ độ tin cậy rồi phát lại bộ đệm qua FSM tương ứng, giúp **không bị mất rep đầu tiên** và đạt đồng bộ **30/30** với Offline.

### 5.2. Mô hình `FormNet` (`models/form_visionfit.pt`) — Thực nghiệm đánh giá form & Phân tích độ nhiễu nhãn
- **Kiến trúc:** Mạng `1D-CNN` nhẹ (`in_ch = 10` đặc trưng góc & quỹ đạo, `t_steps = 32` cho mỗi rep).
- **Dữ liệu rep:** 117 rep được tách bằng FSM (101 rep train+val trên 17 nhóm người, 11 rep test, 5 rep `a.mp4`).

| Chiến lược gán nhãn | Leave-One-Person-Out CV (101 rep) | Tập Test Holdout (11 rep) | Nhận xét |
| :--- | :---: | :---: | :--- |
| **Nhãn theo thư mục video (`dung/` vs `sai/`)** | Accuracy **22.8%** (F1 `0.215`) | 36.4% | Dự đoán ngược do nhãn cấp video bị nhiễu mạnh. |
| **Chưng cất phán quyết bộ luật NASM** *(bản thử nghiệm)* | Khớp luật **84.2%** · So nhãn thư mục **69.3%** | Khớp luật **54.5%** · So nhãn thư mục **45.5%** | Xấp xỉ được luật NASM trên CV nhưng còn dao động trên test nhỏ. |
| *Mốc tham chiếu: Bộ luật NASM so nhãn thư mục* | *67.3%* | *72.7%* | *Chuẩn giải thích lỗi chính của hệ thống.* |
| *Mốc tham chiếu: Đoán lớp đa số* | *55.4%* | — | |

- **Phát hiện thực nghiệm quan trọng:** Nhãn đặt ở mức cả video (`dung/` hay `sai/`) chỉ khớp phán quyết từng rep của chuẩn NASM ở mức **67.3%** — ví dụ trong video `squat_sai_ha_nong` hoặc `pushup_sai_vong_lung_user_2` vẫn có các rep đạt chuẩn kỹ thuật, ngược lại trong video chuẩn vẫn có rep bị lỗi. Ngoài ra, đầu ra `FormNet` khá nhạy với sai khác nhỏ của keypoints (ví dụ rep 1 của `a.mp4` thay đổi từ `27.6%` lúc huấn luyện sang `52.1%` lúc suy luận thực tế).
- **Cách xử lý trung thực trong sản phẩm:** Giữ **bộ luật cơ sinh học NASM / PT Trương Thái Lưu** làm tiêu chuẩn chấm form và giải thích lỗi chính; hiển thị điểm `FormNet` kèm nhãn rõ ràng **"AI Form (thử nghiệm)"** để người dùng tham khảo.

---

## 6. Kiểm thử tích hợp hệ thống (End-to-End Parity & Hiệu năng)

### 6.1. Kiểm chứng đồng bộ Live, Offline và Tự động (`tests/parity_live_vs_offline.py`)
| Hạng mục kiểm thử | Kết quả |
| :--- | :--- |
| Đồng bộ `Offline == Live == Lặp video` (Engine MediaPipe) | **30/30 video khớp tuyệt đối** (số rep, GOOD, BAD, UNKNOWN) |
| Đồng bộ `Live Tự động (ActionNet) == Offline` | **30/30 video khớp tuyệt đối** |
| Tùy chọn đối chiếu `PoseNet Self-Trained` (6 video baseline + holdout) | **6/6 video khớp tuyệt đối** |
| Bộ kiểm thử đơn vị & tích hợp (`pytest`) | **19/19 pass** |

### 6.2. Kết quả chi tiết trên các video tiêu biểu (MediaPipe + FSM chuẩn NASM)
| Video kiểm thử | Bài tập (ActionNet) | Số Rep (Offline = Live = Loop) | GOOD / BAD | Thời gian xuất video (CPU tuần tự) |
| :--- | :---: | :---: | :---: | :---: |
| `squat/dung/person10_squat.mp4` *(36.7s, 1101 frame)* | Squat | **5** | 5 / 0 | 22.3 s |
| `squat/dung/squat_dung_nu_45do_chuan.mp4` *(dọc 9:16, 45°)* | Squat | **3** | **3 / 0** | 9.6 s |
| `squat/dung/squat_dung_nu_chuan_2.mp4` *(ngang, ngược sáng)* | Squat | **3** | 1 / 2 | 7.0 s |
| `push_up/dung/pushup_dung_nu_chuan_10reps.mp4` | Push-up | **10** | **9 / 1** | 15.0 s |
| `holdout/a.mp4` *(người lạ hoàn toàn)* | Squat | **5** | 2 / 3 | 8.9 s |
| `squat/sai/squat_sai_ha_nong_doc_1080p.mp4` | Squat | **0** *(gối min ~131°, hạ quá nông)* | 0 / 0 | 6.8 s |

### 6.3. Kiểm thử khoảng cách luồng trình duyệt thật (`tests/live_webfeed_gap.py`)
- Trên **15 video** gửi qua luồng nén JPEG độ phân giải `480px` mô phỏng trình duyệt thật:
  - Số rep trùng hoàn toàn với Offline: **14/15 video**.
  - Phán quyết GOOD/BAD trùng hoàn toàn: **11/15 video** (4 video lệch 1 rep ở biên độ sát ngưỡng do ảnh nén 480px làm góc khớp dịch nhẹ vài độ, ví dụ `a.mp4` từ `2/3` sang `1/4`).
- **Tốc độ suy luận trên CPU:** MediaPipe ≈ **20 ms/frame** (clip ngắn ≤ 12s xuất trong 7–10s; clip dài 37s mất ~22s); PoseNet ≈ **11 ms/frame**.

---

## 7. Hạn chế hiện tại & Hướng phát triển

1. **Mở rộng lớp `general` cho `ActionNet`:** Dữ liệu lớp `general` hiện còn ít (50 cửa sổ train, 5 cửa sổ test) và chưa được kiểm thử trên các video sinh hoạt dài (đi bộ, ngồi, vươn vai). Cần bổ sung thêm video không phải bài tập để giảm cảnh báo nhầm khi người dùng nghỉ dài.
2. **Nâng cấp `FormNet` bằng nhãn thủ công cấp từng rep:** Thay vì dùng nhãn cấp cả video, cần chuyên gia/PT gán nhãn trực tiếp `GOOD`/`BAD` và mã lỗi cho từng rep (tối thiểu 300–500 rep từ nhiều người) để huấn luyện `FormNet` độc lập có giá trị bổ trợ thật sự cho bộ luật.
3. **Cải thiện nhận diện góc quay chính diện trong Squat FSM:** Một số video quay thẳng chính diện (như `squatsai.mp4`) bị FSM nhận nhầm sang góc nghiêng dẫn tới không đếm được rep; cần nâng cấp tiêu chí phân loại góc camera ổn định hơn.
4. **Tối ưu tốc độ xuất video dài & triển khai Mobile:** Thử nghiệm phiên bản `pose_landmarker_lite.task` để rút ngắn thời gian xuất video dài xuống dưới 7 giây và tích hợp mô-đun vào ứng dụng di động `appmobile/VF`.

---

## 8. Lệnh tái lập toàn bộ kết quả kiểm chứng

Toàn bộ số liệu trong báo cáo này có thể chạy lại trực tiếp từ thư mục `modules/model_AI/build/visionfit-ai-pro`:

```bash
# 1. Chạy toàn bộ bộ kiểm thử tự động (19 tests)
.venv/bin/pytest tests/

# 2. Kiểm chứng đồng bộ Offline = Live = Loop = Auto Detect (30/30 video)
.venv/bin/python tests/parity_live_vs_offline.py --engine mediapipe --all

# 3. Kiểm chứng luồng Live mô phỏng trình duyệt nén JPEG 480px
.venv/bin/python tests/live_webfeed_gap.py

# 4. Khởi chạy giao diện demo kiểm thử trực tiếp
.venv/bin/python web_server.py --port 8000
```
