# BÁO CÁO KỸ THUẬT MÔ-ĐUN TRÍ TUỆ NHÂN TẠO — VISIONFIT AI PRO

**Phiên bản tích hợp ứng dụng (100% PyTorch Runtime): `YOLOv8-Pose VisionFit v4b` + `ActionNet` + Cơ sinh học NASM**

- **Dự án:** VisionFit (Đồ án tốt nghiệp)
- **Phạm vi mô-đun:** `modules/model_AI/build/visionfit-ai-pro`
- **Nhánh phát triển:** `Ngoc-dev`
- **Cảm biến tích hợp chính:** `YOLOv8-Pose VisionFit v4b` (`models/pose_yolo_v4b_candidate.pt` — Fine-tuned trên dữ liệu gym VisionFit, **0% MediaPipe ở runtime**)
- **Chuẩn đánh giá cơ sinh học:** PT Trương Thái Lưu (NASM CPT)
- **Ngày cập nhật:** 01/12/2026

> 📎 **Tài liệu liên quan:**
> - Báo cáo chi tiết 2 phiên bản đối chiếu & nghiên cứu (**PoseNet tự viết `v1 → v3`** và **MediaPipe Baseline**): [BAO_CAO_DOI_CHIEU_PHIEN_BAN_AI.md](BAO_CAO_DOI_CHIEU_PHIEN_BAN_AI.md)
> - Hướng dẫn huấn luyện lại & mở rộng bài tập mới (Squat, Push-up, Kéo xô...): [HUONG_DAN_TRAIN_VA_MO_RONG_BAI_TAP.md](HUONG_DAN_TRAIN_VA_MO_RONG_BAI_TAP.md)

---

## 1. Đặt vấn đề & Mục tiêu bài toán

### 1.1. Bối cảnh thực tế
Người mới tập thể hình tại nhà hoặc phòng gym không có huấn luyện viên kèm dễ mắc các lỗi kỹ thuật làm giảm hiệu quả hoặc gây chấn thương:
- **Squat (Gánh đùi):** hạ chưa đủ độ sâu, gập thân quá mức về trước, chụm gối vào trong (*Knee Valgus*), đứng lên chưa hết biên độ (*Lockout*).
- **Push-up (Hít đất):** hạ ngực nông, võng lưng/xệ hông (*Hip Sag*), nhô mông cao (*Pike*), đẩy chưa thẳng tay ở đỉnh động tác.

### 1.2. Mục tiêu thiết kế phiên bản tích hợp App
1. **Tự chủ mô hình PyTorch ở runtime (0% phụ thuộc MediaPipe khi chạy thật):** Sử dụng mô hình `YOLOv8n-pose` (`6.5 MB`) được **Transfer Learning / Fine-tuning** trực tiếp trên bộ dữ liệu tập gym của VisionFit; MediaPipe chỉ dùng 1 lần ở giai đoạn tiền xử lý offline để hỗ trợ gán nhãn.
2. **Tổng quát hóa trên người dùng mới:** Bám đúng khung xương trên người lạ hoàn toàn, đa dạng phông nền (phòng gym, phòng khách, ngoài trời), khung dọc 9:16 và ngang 16:9.
3. **Đồng nhất luồng Live và Offline:** Cùng một engine bắt khớp, cùng một mô hình nhận diện bài tập (`ActionNet`) và cùng một máy trạng thái cơ sinh học (FSM) cho cả trực tiếp lẫn phân tích video tải lên.
4. **Giải thích rõ ràng từng rep (*Explainable AI*):** Báo rõ giá trị góc khớp đo được, chuẩn PT Trương Thái Lưu (NASM CPT) và hướng dẫn sửa lỗi trực quan bằng tiếng Việt.

---

## 2. Kiến trúc hệ thống 3 tầng (100% PyTorch Runtime)

```mermaid
flowchart TD
    A["Đầu vào: Video tải lên / Camera trực tiếp"] --> B["Tầng 1: YOLOv8-Pose VisionFit v4b (PyTorch Fine-tuned, 6.5 MB)"]
    B -->|"Phát hiện người + 17 khớp COCO → ánh xạ chuẩn hóa (33, 4)"| C["Đặc trưng xương chuẩn hóa (tâm hông + tỉ lệ thân + 11 góc khớp)"]
    C --> D["Tầng 2: ActionNet (1D-CNN PyTorch tự train 100% từ đầu, 1.0 MB)"]
    D -->|"Tự nhận diện: Squat / Push-up / General"| E["Tầng 3: Bộ phân tích Cơ sinh học & Đánh giá Form"]
    C --> E
    E --> E1["Biomechanical FSM + Luật NASM / PT Trương Thái Lưu (Phán quyết chính)"]
    E --> E2["FormNet (1D-CNN PyTorch tự train — Thử nghiệm song song)"]
    E1 --> F["Đầu ra hợp nhất: Số Rep, GOOD/BAD, Góc khớp, Gợi ý sửa lỗi & Video HUD"]
    E2 --> F
```

### Vai trò và mức độ tự huấn luyện từng mô-đun
| Tầng | Mô-đun / File trọng số | Kỹ thuật xây dựng | Chức năng tại runtime |
| :--- | :--- | :--- | :--- |
| **Tầng 1 — Bắt khớp** | `YoloPoseEngine` · `models/pose_yolo_v4b_candidate.pt` (`6.5 MB`) | **Transfer Learning (Fine-tuning có kiểm soát `freeze=10`)** từ `YOLOv8n-pose` trên 3.100 khung hình gym VisionFit | Phát hiện người + bắt 17 khớp COCO trong 1 lượt suy luận (**0% MediaPipe ở runtime**), ánh xạ đầy đủ 12 khớp cơ sinh học (vai, khuỷu, cổ tay, hông, gối, cổ chân) sang chuẩn `(33, 4)`. |
| **Tầng 2 — Phân loại bài tập** | `ActionNet` · `models/action_visionfit.pt` (`1.0 MB`) | **100% tự huấn luyện từ đầu (Scratch)** bằng PyTorch (`1D Temporal CNN`) | Nhận chuỗi 32 bước (cửa sổ 2 giây) gồm 110 kênh đặc trưng xương chuẩn hóa → tự nhận diện `squat` / `push_up` / `general` **không dùng tên file**. |
| **Tầng 3a — Phân tích kỹ thuật** | `BiomechanicalSquatAnalyzer` & `BiomechanicalPushUpAnalyzer` | **100% nhóm tự thiết kế & lập trình** theo chuẩn PT Trương Thái Lưu (NASM CPT) | Đếm rep theo FSM, đo góc gối/thân/khuỷu/trục plank, phát hiện lỗi chi tiết từng rep và sinh phản hồi sửa lỗi. |
| **Tầng 3b — Điểm Form AI** | `FormNet` · `models/form_visionfit.pt` (`100 KB`) | **100% tự huấn luyện từ đầu** bằng PyTorch (`1D-CNN` nhẹ) | Ước lượng xác suất rep đạt chuẩn NASM (`AI Form %`), gắn nhãn **thử nghiệm** song song với bộ luật. |
| **Hiển thị & Đồng bộ** | `web_server.py`, `core/hud.py`, `web/app.js` | Đồng bộ phiên FSM phía backend | Đảm bảo Live = Offline = Lặp video; vẽ HUD tiếng Việt đầy đủ dấu không lỗi font. |

---

## 3. Quy trình Dữ liệu & Chia tập chống rò rỉ (*Zero Data Leakage*)

### 3.1. Thu thập và gán nhãn tự động offline
- **Nguồn dữ liệu:** **31 video duy nhất** (**12.759 khung hình**) gồm Squat (`dung/`, `sai/`), Push-up (`dung/`, `sai/`), General và video kiểm thử độc lập `holdout/a.mp4`.
- **Gán nhãn offline:** Sử dụng MediaPipe chạy 1 lần offline (`training/build_mp_cache.py`) để tạo bộ nhãn khớp ban đầu, sau đó quy đổi sang định dạng **YOLO-Pose 17 khớp COCO + khung bao người (padding 10%)** qua `training/build_yolo_pose_dataset.py` (~2.600 khung hình Train + ~500 khung hình Val).
- **Sa thải MediaPipe khỏi runtime của phiên bản YOLO:** Khi `YOLOv8-Pose VisionFit v4b` vận hành thực tế, toàn bộ suy luận chạy thuần PyTorch (`ultralytics` + `torch`), không nạp MediaPipe.

### 3.2. Nguyên tắc chia tập theo chủ thể (*Subject-Disjoint Split*)
Toàn bộ tập dữ liệu được tách tuyệt đối theo **nhóm người** (không để cùng một người xuất hiện ở cả hai tập):
- **Tập Test Holdout (người hoàn toàn lạ — không train, không val):** `holdout/a.mp4`, `person14_squat`, `pushup_nu_dung_chuan`, `pushup_sai_ha_nong`.
- **Tập Validation (chọn checkpoint tốt nhất):** `person11_squat`, `person13_squat`, `person_push_nam`, `person_push_nhomong`.
- **Tập Train:** các nhóm người Squat và Push-up còn lại.

---

## 4. Kết quả Huấn luyện & Kiểm chứng `YOLOv8-Pose VisionFit v4b`

### 4.1. Cấu hình Fine-tuning có kiểm soát (`training/train_yolo_pose_v4b.py`)
Để mô hình thích nghi sâu với tư thế Squat/Push-up mà **không bị quên khả năng phát hiện người trên phông nền lạ** (*Catastrophic Forgetting*), nhóm áp dụng chiến lược khóa Backbone:
- **Mô hình nền:** `yolov8n-pose.pt` (pretrained COCO-17).
- **Siêu tham số:** `freeze=10` (khóa 10 tầng Backbone CSPDarknet, chỉ tinh chỉnh Neck + Pose Head), `optimizer=AdamW`, `lr0=0.0005`, `lrf=0.1`, `epochs=10`, `imgsz=416`, `batch=16`, `close_mosaic=3`, huấn luyện trên Apple Silicon `MPS`.

### 4.2. So sánh trên tập Validation (4 người lạ tách riêng)
| Mô hình | Chiến lược | `Box mAP50-95` | `Pose mAP50` | `Pose mAP50-95` |
| :--- | :--- | :---: | :---: | :---: |
| **`YOLOv8n-pose` gốc** | Pretrained COCO (chưa fine-tune) | 0.604 | 96.7% | 0.585 |
| **`YOLO v4` (thử nghiệm trước)** | Full fine-tune 20 epoch, không khóa backbone | 0.767 | 93.8% | 0.477 |
| **`YOLOv8-Pose VisionFit v4b`** *(tích hợp)* | **Fine-tune khóa backbone (`freeze=10`), AdamW, 10 epoch** | **0.842** | **99.0%** | **0.664** |

> **`v4b` vượt mô hình `YOLOv8n-pose` gốc trên cả 3 chỉ số tập Val** (`Pose mAP50`: `96.7% → 99.0%`, `Pose mAP50-95`: `0.585 → 0.664`, `Box mAP50-95`: `0.604 → 0.842`).

### 4.3. Kết quả trên 4 video Test người lạ (Holdout — 0% xuất hiện trong Train/Val)
*(NME = sai số vị trí khớp chuẩn hóa theo chiều dài thân so với mốc đối chiếu, càng nhỏ càng tốt; Góc lệch = sai số góc khớp trung bình tính bằng độ.)*

| Video Test người lạ | `YOLO gốc` (COCO) | `YOLO v4` (Full FT) | **`YOLOv8-Pose VisionFit v4b`** |
| :--- | :--- | :--- | :--- |
| **`holdout/a.mp4`** *(Squat dọc, mốc 5 rep)* | NME `0.095` · Góc `4.6°` · **5 rep** · Mất `0` frame | NME `0.229` · Góc `15.3°` · 1 rep · **Mất `201/413` frame** | **NME `0.127` · Góc `6.6°` · 3 rep (2G/1B) · Mất `0` frame** |
| **`person14_squat`** *(Squat chéo)* | NME `0.077` · Góc `9.7°` · 0 rep | NME `0.164` · Góc `6.3°` · 4 rep (3G/1B) | **NME `0.081` · Góc `5.6°`** · 0 rep · Mất `0` frame |
| **`pushup_nu_dung_chuan`** *(Push-up dọc)* | NME `0.162` · Góc `12.3°` · 5 rep (3G/2B) | NME `0.145` · Góc `11.3°` · 5 rep (5G/0B) | **NME `0.085` · Góc `9.5°` · 5 rep (4G/1B)** *(khớp chuẩn)* |
| **`pushup_sai_ha_nong`** *(Push-up ngang)* | NME `0.153` · Góc `8.5°` · 1 rep (0G/1B) | NME `0.064` · Góc `3.9°` · 2 rep (2G/0B) | **NME `0.071` · Góc `6.1°` · 1 rep (0G/1B)** |
| **Trung bình 4 video người lạ** | NME `0.122` · Góc `8.8°` | NME `0.151` · Góc `9.2°` | **NME `0.091` · Góc `6.95°` · `0` frame mất người** |

### 4.4. Kết quả trên 5 video Baseline (Squat & Push-up tiêu biểu)
| Video Baseline | NME (`YOLO gốc` → **`v4b`**) | Góc lệch (`YOLO gốc` → **`v4b`**) | Rep đếm được (`v4b`) | Tốc độ suy luận CPU |
| :--- | :---: | :---: | :---: | :---: |
| `person10_squat.mp4` | `0.111` → **`0.061`** | `4.0°` → **`3.0°`** | **5 (5G / 0B)** | 28.2 ms/frame |
| `squat_dung_nu_chuan_2.mp4` | `0.143` → **`0.085`** | `6.4°` → **`4.4°`** | **3 (0G / 3B)** | 24.1 ms/frame |
| `squat_dung_nu_45do_chuan.mp4` | `0.075` → **`0.046`** | `14.0°` → **`6.4°`** | **2 (2G / 0B)** | 28.5 ms/frame |
| `squat_sai_ha_nong_doc_1080p.mp4` | `0.064` → **`0.045`** | `6.5°` → `7.1°` | **0** *(hạ quá nông)* | 34.3 ms/frame |
| `pushup_dung_nu_chuan_10reps.mp4` | `0.159` → **`0.046`** | `12.5°` → **`5.7°`** | **10 (9G / 1B)** | 27.0 ms/frame |

- **Khớp ngoài COCO-17:** Các bộ phân tích Squat/Push-up và `ActionNet` chỉ dùng 12 khớp chính (vai, khuỷu, cổ tay, hông, gối, cổ chân), đều có đủ trong 17 khớp COCO nên **không hạ bất kỳ ngưỡng NASM nào**; các điểm gót/mũi chân (`29–32`) chỉ dùng hỗ trợ hiển thị trực quan.

---

## 5. Kết quả Tầng AI "Bộ não" tự huấn luyện từ đầu (`ActionNet` & `FormNet`)

### 5.1. `ActionNet` (`models/action_visionfit.pt`) — Tự động nhận diện bài tập
- **Kiến trúc:** `1D Temporal CNN` (`in_ch = 110`, `t_steps = 32`, cửa sổ `2.0s`), đầu vào là chuỗi khớp chuẩn hóa theo tâm hông & tỉ lệ thân + 11 góc/định hướng thân (bất biến với nền nhà và khoảng cách camera).
- **Checkpoint chọn lọc:** Epoch `51`.

| Tập đánh giá | Số mẫu | Accuracy | Macro-F1 | Chi tiết F1 theo lớp |
| :--- | :---: | :---: | :---: | :--- |
| **Validation** *(4 người tách biệt)* | 77 cửa sổ | **97.4%** | **0.882** | Squat `1.000` · Push-up `0.978` · General `0.667` |
| **Test Holdout** *(4 người hoàn toàn lạ)* | 61 cửa sổ | **93.4%** | **0.871** | Squat `1.000` (34/34) · Push-up `0.900` (18/22) · General `0.714` (5/5) |
| **Cấp toàn video (không dùng tên file)** | 4 clip Test / 30 clip tổng | **4/4** · **30/30** | — | `a.mp4`: `squat` (89.6%), `pushup_nu`: `push_up` (92.5%) |

### 5.2. `FormNet` (`models/form_visionfit.pt`) — Thực nghiệm đánh giá form từng rep
- **Kiến trúc:** `1D-CNN` (`in_ch = 10`, `t_steps = 32` cho mỗi rep), huấn luyện trên 101 rep (17 nhóm người), test 11 rep.
- **Kết quả trung thực:** Gán nhãn thô cấp cả video (`dung/` vs `sai/`) gây nhiễu mạnh (chỉ khớp bộ luật NASM `67.3%`, khiến model đạt `22.8%` LOPO). Khi chưng cất theo phán quyết NASM, model đạt **`84.2%`** Leave-One-Person-Out CV và **`54.5%`** trên 11 rep test. Do đó trong sản phẩm, **bộ luật cơ sinh học NASM giữ vai trò phán quyết chính**, còn `FormNet` hiển thị song song với nhãn **"AI Form (thử nghiệm)"**.

---

## 6. Kiểm thử tích hợp hệ thống (Parity & Hiệu năng)

| Hạng mục kiểm thử | Kết quả |
| :--- | :--- |
| Đồng bộ `Offline == Live == Lặp video` (`--engine yolo_pose`, toàn bộ kho video) | **33/33 video khớp tuyệt đối** |
| Đồng bộ `Live Tự động (ActionNet) == Offline` (`--engine yolo_pose`) | **30/33 video khớp** |
| Bộ kiểm thử tự động (`pytest tests/`) | **20/20 pass** |
| Tốc độ suy luận `YOLOv8-Pose v4b` trên CPU | **~20–28 ms/frame** (clip test trung bình **~9.6s**) |
| Độc lập ứng dụng di động | Đã kiểm chứng API tách biệt, sẵn sàng tích hợp qua HTTP `/api/upload_and_analyze?engine=yolo_pose` và `/api/predict_pose` |

---

## 7. Hạn chế hiện tại & Hướng phát triển

1. **Một số góc quay khó ở Squat FSM với `v4b`:** Dù sai số góc trên `person14_squat` chỉ còn `5.6°` và `a.mp4` chỉ `6.6°` (0 frame mất), một số rep ở biên độ sát ngưỡng vẫn bị hụt (`a.mp4`: 3/5 rep; `person14`: 0/4 rep). Cần bổ sung thêm ~5–10 video người mới quay góc chéo/dọc rồi fine-tune lại theo quy trình `freeze=10` trong [HUONG_DAN_TRAIN_VA_MO_RONG_BAI_TAP.md](HUONG_DAN_TRAIN_VA_MO_RONG_BAI_TAP.md).
2. **Mở rộng lớp `general` cho `ActionNet`:** Cần bổ sung thêm video không phải bài tập (đi bộ, đứng nghỉ dài) để tránh nhận nhầm khi người dùng chưa vào bài.
3. **Nâng cấp `FormNet` bằng nhãn thủ công từng rep:** Gán nhãn trực tiếp `GOOD`/`BAD` cho từng rep thay vì nhãn cấp thư mục để `FormNet` hoạt động độc lập với bộ luật.
4. **Mở rộng bài tập mới:** Áp dụng quy trình 6 bước chuẩn để bổ sung **Kéo xô (Lat Pulldown)**, **Lunge**, **Plank** và tối ưu xuất mô hình sang ONNX/CoreML khi đóng gói vào ứng dụng di động.

---

## 8. Lệnh tái lập toàn bộ kết quả kiểm chứng

Chạy từ thư mục `modules/model_AI/build/visionfit-ai-pro`:

```bash
# 1. Chạy toàn bộ bộ kiểm thử tự động (20 tests)
.venv/bin/pytest tests/ -q

# 2. So sánh A/B YOLOv8-Pose v4b trên tập test người lạ và baseline
.venv/bin/python training/ab_yolo_v4.py

# 3. Kiểm chứng đồng bộ Offline = Live = Loop = Auto Detect (33 video)
.venv/bin/python tests/parity_live_vs_offline.py --engine yolo_pose --all

# 4. Khởi chạy Web Studio kiểm thử trực tiếp
.venv/bin/python web_server.py --port 8000
```
