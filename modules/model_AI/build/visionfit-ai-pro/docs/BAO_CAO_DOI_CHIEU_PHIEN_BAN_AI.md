# BÁO CÁO ĐỐI CHIẾU 2 PHIÊN BẢN CẢM BIẾN CÒN LẠI (POSENET TỰ VIẾT v1–v3 & MEDIAPIPE BASELINE)

Tài liệu này bổ sung cho báo cáo chính [BAO_CAO_DO_AN_AI.md](BAO_CAO_DO_AN_AI.md) (phiên bản tích hợp App dùng **`YOLOv8-Pose VisionFit v4b`**), ghi lại đầy đủ quá trình nghiên cứu, số liệu đo đạc và đánh giá trung thực của **2 phiên bản cảm biến còn lại** hiện vẫn được giữ song song trong hệ thống VisionFit AI Pro:

1. **Phiên bản nghiên cứu 1 — `PoseNet` tự thiết kế & huấn luyện (`v1 → v2 → v3`)**: cơ sở thực nghiệm (*Ablation Study*) chứng minh giới hạn dữ liệu khi học bắt khớp trực tiếp từ pixel.
2. **Phiên bản đối chiếu 2 — `MediaPipe Pose Landmarker` (Baseline & Dự phòng an toàn)**: công cụ gán nhãn tự động offline (*Teacher*), mốc chuẩn so sánh góc khớp và phương án dự phòng ổn định trên Web Studio.

---

## 1. Phiên bản A — `PoseNet` tự xây dựng (`v1 → v2 → v3`)

### 1.1. Mục tiêu nghiên cứu
Kiểm chứng khả năng tự xây dựng mạng nơ-ron tích chập (PyTorch) ước lượng trực tiếp 33 khớp từ khung hình `128×128` letterbox theo mô hình *Teacher–Student Distillation* (dùng MediaPipe chấm nhãn offline trên **17 nhóm người**, sau đó loại bỏ hoàn toàn MediaPipe ở runtime).

### 1.2. Tiến hóa 3 kiến trúc đã thử nghiệm
| Phiên bản | File checkpoint / Script | Kiến trúc mạng | Đầu ra | Đặc điểm chính |
| :--- | :--- | :--- | :--- | :--- |
| **`PoseNet v1`** | `models/pose_unified_v1.pt` (SHA `bd3553b06d1f64b9`) | `BodyPoseNet` (CNN 4 tầng Residual tự viết từ đầu — Scratch) | Hồi quy trực tiếp 66 tọa độ + 33 visibility | Siêu nhẹ, chạy CPU rất nhanh (~5–7 ms/frame), nhưng học thuộc mạnh các video phòng gym có trong train. |
| **`PoseNet v2`** | `models/pose_unified_v2_candidate.pt` (`train_unified_v2.py`) | `ResNet18` pretrained ImageNet + DualHead MLP | Hồi quy trực tiếp 66 tọa độ + 33 visibility | NME ổn định hơn `v1`, nhưng val chững lại ngay từ epoch 2; đầu hồi quy FC có xu hướng kéo người lạ về dáng đứng trung bình. |
| **`PoseNet v3`** | `models/pose_unified_v3_candidate.pt` (`train_unified_v3.py`) | `ResNet18` + FPN + Spatial Soft-Argmax | Heatmap 2D + Soft-Argmax | Khớp tập train gần như tuyệt đối (`NME = 0.048`), giảm mạnh sai góc gối trên val (`24.4°`), nhưng vẫn chạm trần trên người lạ. |

### 1.3. Bảng kết quả định lượng `v1` vs `v2` vs `v3`

#### A. Trên tập Validation tách người (2.377 khung hình)
| Chỉ số | `PoseNet v1` (Scratch) | `PoseNet v2` (ResNet18 + FC) | `PoseNet v3` (ResNet18 + Heatmap) |
| :--- | :---: | :---: | :---: |
| **NME** *(càng nhỏ càng tốt)* | 1.376 | **0.422** | 0.439 |
| **PCK@0.2** *(càng lớn càng tốt)* | **37.2%** | 26.6% | 29.5% |
| **Sai số góc gối (MAE)** | 54.9° | 30.6° | **24.4°** |
| **Sai số góc khuỷu (MAE)** | 69.3° | **48.5°** | 66.1° |

#### B. Trên video Holdout người lạ hoàn toàn `holdout/a.mp4` (Mốc thực tế: 5 rep)
| Chỉ số | `PoseNet v1` | `PoseNet v2` | `PoseNet v3` |
| :--- | :---: | :---: | :---: |
| **NME (sai số khớp)** | 0.892 | **0.300** | 0.416 |
| **Sai số góc gối** | 36.0° | 22.9° | **22.3°** |
| **Góc gối thấp nhất đo được** *(thực tế ~85°)* | ~151° | ~138° | ~110° |
| **Số Rep FSM đếm được** | 0 | 0 | 1 *(0G / 1B)* |
| **Tốc độ suy luận CPU** | **~5.1 ms/frame** | ~9–11 ms/frame | ~10.4 ms/frame |

#### C. Trên 5 video Baseline (nằm trong tập Train của `v2`/`v3`)
- `PoseNet v3` đạt `NME` trung bình **`0.048`** (góc lệch chỉ `3.2°`), đếm đúng `10/10` rep ở `pushup_dung_nu_chuan_10reps` (9G/1B), `5/5` ở `person10_squat`, `3/3` ở `squat_dung_nu_chuan_2`.
- `PoseNet v1` bám tốt trên các video có trong tập train ban đầu (`person10_squat`: NME `0.085`, `5/5` GOOD; `push_up_dung_chuan`: `3/3`), nhưng rớt khớp nặng trên các video mới chưa thấy (`squat_dung_nu_chuan_2`: `0.776`, `squat_dung_nu_45do_chuan`: `0.93`, `pushup_nu_dung_chuan`: `1.01`).

### 1.4. Kết luận khoa học của phiên bản `PoseNet v1–v3`
- **Giá trị chứng minh:** Chuỗi thí nghiệm chứng minh kiến trúc Heatmap (`v3`) học rất tốt trên phân phối đã thấy (`NME = 0.048`), nhưng với chỉ **17 nhóm người**, mạng khởi tạo từ đầu hoặc từ ImageNet (vốn học phân loại vật thể, không học giải phẫu người) bị **quá khớp vào phông nền và dáng người quen** (loss train giảm từ `7.5 → 3.3` nhưng val đi ngang).
- **Ý nghĩa trực tiếp cho đồ án:** Đây chính là cơ sở khoa học để chuyển sang **Transfer Learning từ mô hình tiền huấn luyện chuyên biệt cho Pose (`YOLOv8n-pose v4b`)** tích hợp vào App.
- **Trạng thái hiện tại trong hệ thống:** `models/pose_unified_v1.pt` được giữ nguyên vẹn làm tùy chọn `"PoseNet Self-Trained (Nghiên cứu)"` trên Web Studio (parity đạt **6/6** trên bộ baseline), phục vụ demo đối chiếu trước hội đồng.

---

## 2. Phiên bản B — `MediaPipe Pose Landmarker` (Baseline & Dự phòng an toàn)

### 2.1. Vai trò trong hệ thống VisionFit
MediaPipe (`models/mediapipe/pose_landmarker_full.task`, kiến trúc BlazePose của Google) được sử dụng với **3 vai trò rõ ràng**:
1. **Công cụ gán nhãn tự động offline (*Teacher*):** Chạy 1 lần duy nhất (`training/build_mp_cache.py`) để tạo bộ nhãn 33 khớp cho 31 video (12.759 khung hình) phục vụ huấn luyện `YOLOv8-Pose v4b`, `ActionNet` và `FormNet`.
2. **Mốc chuẩn đối chiếu (*Reference Baseline*):** Làm chuẩn so sánh sai số khớp (NME) và sai số góc khớp cho toàn bộ các phiên bản tự train (`v1`, `v2`, `v3`, `v4`, `v4b`).
3. **Phương án dự phòng ổn định trên Web Studio (`MediaPipeEngine`):** Chạy `RunningMode.VIDEO` (timestamp tăng dần, reset sạch mỗi phiên/lặp video), nối chung vào cùng `ActionNet` và `Biomechanical FSM`.

### 2.2. Kết quả kiểm chứng phiên bản MediaPipe Hybrid (`reports/parity_mediapipe_all_final.json`)
| Hạng mục kiểm thử | Kết quả |
| :--- | :--- |
| Đồng bộ `Offline == Live == Lặp video` | **30/30 video khớp tuyệt đối** |
| Đồng bộ `Live Tự động (ActionNet) == Offline` | **30/30 video khớp tuyệt đối** |
| Kiểm thử luồng trình duyệt thật nén JPEG 480px (`tests/live_webfeed_gap.py`, 15 video) | Trùng số rep **14/15** · Trùng phán quyết GOOD/BAD **11/15** |
| Tốc độ suy luận CPU | **~16–22 ms/frame** (clip ≤ 12s xuất trong 7–10s; clip 37s ~22s) |

#### Kết quả chi tiết trên các video tiêu biểu (MediaPipe + `ActionNet` + FSM NASM)
| Video | Bài tập (`ActionNet`) | Số Rep (Offline = Live = Loop) | GOOD / BAD | Thời gian xuất video |
| :--- | :---: | :---: | :---: | :---: |
| `holdout/a.mp4` *(người lạ hoàn toàn)* | Squat (89.6%) | **5** | 2 / 3 | 8.9 s |
| `person14_squat.mp4` *(người lạ)* | Squat (86.5%) | **4** | 2 / 2 | 5.4 s |
| `pushup_nu_dung_chuan.mp4` *(người lạ)* | Push-up (92.5%) | **5** | 4 / 1 | 6.2 s |
| `pushup_sai_ha_nong.mp4` *(người lạ)* | Push-up (51.2%) | **2** | 0 / 2 | 17.6 s |
| `person10_squat.mp4` *(36.7s, 1.101 frame)* | Squat | **5** | 5 / 0 | 22.3 s |
| `squat_dung_nu_45do_chuan.mp4` | Squat | **3** | 3 / 0 | 9.6 s |
| `squat_dung_nu_chuan_2.mp4` | Squat | **3** | 1 / 2 | 7.0 s |
| `pushup_dung_nu_chuan_10reps.mp4` | Push-up | **10** | 9 / 1 | 15.0 s |
| `squat_sai_ha_nong_doc_1080p.mp4` | Squat | **0** *(gối min ~131°, hạ quá nông)* | 0 / 0 | 6.8 s |

### 2.3. Ưu điểm và Giới hạn của phiên bản MediaPipe
- **Ưu điểm:** Độ ổn định cao nhất trên mọi người lạ (đếm đủ rep 4/4 video test holdout), có sẵn 33 khớp gồm cả bàn chân/ngón tay và tọa độ `z`, tốc độ CPU nhanh (~16–22 ms/frame).
- **Giới hạn cho mục tiêu tự chủ mô hình AI:** Là mô hình đóng gói sẵn (*off-the-shelf*) của Google, không thể tự fine-tune lại trọng số trên dữ liệu gym riêng của VisionFit.

---

## 3. Bảng tổng hợp đối chiếu cả 3 dòng công nghệ trong VisionFit

| Tiêu chí so sánh | `PoseNet v1–v3` *(Tự viết từ đầu / ImageNet)* | **`YOLOv8-Pose VisionFit v4b`** *(Tích hợp App — Fine-tuned `freeze=10`)* | `MediaPipe Pose` *(Baseline & Dự phòng)* |
| :--- | :--- | :--- | :--- |
| **Mức độ tự huấn luyện** | Tự viết kiến trúc & train từ đầu (`v1`) / ImageNet (`v2`, `v3`) | **Fine-tune trên 3.100 frame gym VisionFit (`0%` MediaPipe ở runtime)** | 0% tự train ở tầng bắt khớp (chỉ dùng sẵn) |
| **Chất lượng trên 4 người lạ (Test)** | NME `0.485–0.618` · Góc lệch `~30°` *(rớt khớp)* | **NME `0.091` · Góc lệch `6.95°` · `0` frame mất người** *(vượt YOLO gốc `0.122` / `8.8°`)* | Mốc chuẩn tham chiếu (đếm đủ rep 4/4 test) |
| **Số khớp hỗ trợ** | 33 khớp | 17 khớp COCO *(đủ 100% 12 khớp cơ sinh học NASM)* | 33 khớp + 3D `z` |
| **Đồng bộ Live = Offline** | 6/6 baseline | **33/33 toàn bộ kho video** | **30/30 toàn bộ kho video** |
| **Tốc độ CPU** | **~5–13 ms/frame** *(nhanh nhất)* | ~20–28 ms/frame | ~16–22 ms/frame |
| **Vai trò trong đồ án** | **Nghiên cứu Ablation Study** (chứng minh giới hạn dữ liệu) | **Phiên bản chính tích hợp ứng dụng (100% PyTorch)** | **Teacher gán nhãn offline + Baseline đối chiếu + Fallback** |

---

## 4. Vị trí lưu trữ số liệu & ảnh đối chiếu gốc
- Số liệu & ảnh đối chiếu `PoseNet v1` vs `v2` vs `v3`: `reports/ab_compare/ab_results.json`, `reports/ab_compare/*.jpg`, `reports/benchmarks/pose_unified_v{2,3}_candidate_train.json`.
- Số liệu & ảnh đối chiếu `YOLO v4` vs `v4b` vs `v1/v3/MediaPipe`: `reports/ab_yolo_v4/ab_yolo_v4_results.json`, `reports/ab_yolo_v4b/ab_results.json`, `reports/ab_yolo_v4b/*.jpg`.
- Báo cáo kiểm chứng đồng bộ: `reports/parity_mediapipe_all_final.json`, `reports/parity_yolo_pose.json`, `reports/parity_posenet.json`, `reports/live_webfeed_gap_mediapipe.json`.
