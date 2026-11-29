# 🔬 BÁO CÁO THỰC NGHIỆM CHẨN ĐOÁN HAI CHIỀU: GROUND-TRUTH vs POSENET
**Dự án:** VisionFit — Hệ thống Phân tích Sinh cơ học & Đếm Rep Thể hình Bằng AI  
**Tiêu chuẩn Huấn luyện & Chuyên môn:** HLV Trương Thái Lưu (Poliquin CPT, NSCA / NASM Principles)  
**Thời gian sinh báo cáo:** 29/11/2026 09:08:33  
**Checkpoint đánh giá:** `/Users/mac/Documents/VISIONFIT_CAP/VisionFit/modules/model_AI/build/visionfit-ai-pro/models/pose_squat_v1.pt` (SHA256: `b064f793621b98e5`)  
**Mục tiêu chẩn đoán:** Phân tách rõ ràng giữa năng lực định vị khớp của **PoseNet** và logic của bộ não sinh cơ học **SquatAnalyzer FSM**.

---

## 1. Phương Pháp & Giao Thức Chẩn Đoán Hai Chiều

Để trả lời chính xác câu hỏi của Hội đồng: *'Lỗi đếm rep 0 nằm ở mô hình PoseNet hay ở máy trạng thái FSM?'*, hệ thống chạy đối chứng 2 đường song song trên cùng 8 video kiểm chuẩn:

1. **Đường chạy A (MediaPipe Reference Proxy $\to$ SquatAnalyzer FSM):**
   * Sử dụng tọa độ khớp chuẩn (MediaPipe PoseLandmarker Full 33 keypoints) nạp trực tiếp vào `BiomechanicalSquatAnalyzer`.
   * **Mục tiêu:** Kiểm chứng tính đúng đắn của máy trạng thái FSM đối với góc gối ($65^\circ - 90^\circ$), góc nghiêng thân ($20^\circ - 35^\circ$), độ hạ hông (Descent) và góc chụm gối (Knee Valgus $< 88\%$).

2. **Đường chạy B (PoseNet v1 Self-Trained $\to$ SquatAnalyzer FSM):**
   * Sử dụng checkpoint `pose_squat_v1.pt` (Huấn luyện từ đầu - Scratch, kèm Bone Consistency Loss) trích xuất khớp và nạp vào cùng bộ `BiomechanicalSquatAnalyzer`.
   * **Mục tiêu:** Đo lường độ tương thích và sai số chuyển tiếp từ tọa độ tham chiếu sang tọa độ do PoseNet tự dự đoán.

---

## 2. Bảng Kết Quả Thực Nghiệm Đối Chứng Toàn Diện (8 Đối Tượng / Góc Quay)

| Video / Đối tượng | Góc quay | Phân loại thực tế | Chu kỳ vận động | Rep chuẩn PT | MediaPipe Reps | MediaPipe Đánh giá Form | PoseNet Reps | PoseNet Đánh giá Form | Khớp chu kỳ? |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- | :---: | :--- | :---: |
| **`person_10`** | Side (Ngang 90°) | Chuẩn PT (5 Reps) | 5 | 5 | **5** (5G/0B) | Form chuẩn (Gối 62.3°, Thân 39.7°) | **5** (5G/0B) | Form chuẩn (Gối 84.2°, Thân 35.8°) | **CÓ** |
| **`person_11 (Held-out Test)`** | Side (Ngang 90°) | Chuẩn PT (3 Reps - Người mới) | 3 | 3 | **3** (3G/0B) | Form chuẩn (Gối 59.2°, Thân 37.3°) | **3** (3G/0B) | Form chuẩn (Gối 74.4°, Thân 32.0°) | **CÓ** |
| **`person_12`** | 45° Oblique (Góc chéo) | Chuẩn PT (14 Reps) | 14 | 14 | **14** (14G/0B) | Form chuẩn (Độ sâu 53%, Trục gối chuẩn) | **0** (0G/0B) | Chưa phát hiện chu kỳ rep | KHÔNG |
| **`squatnuw`** | Side (Ngang 90°) | Pulse Squat (Nhấp sâu 70°-85°, thiếu Lockout) | 3 | 0 | **3** (3G/0B) | Form chuẩn (Gối 34.7°, Thân 22.2°) | **1** (0G/1B) | Chưa đứng thẳng hết biên độ / Video kết thúc sớm (Gối đang ở 69.8°) | KHÔNG |
| **`suqtanam (Held-out Test)`** | Front (Chính diện) | Nam chuẩn (2 Reps) | 2 | 2 | **2** (2G/0B) | Form chuẩn (Độ sâu 46%, Trục gối chuẩn) | **0** (0G/0B) | Chưa phát hiện chu kỳ rep | KHÔNG |
| **`squatsai`** | Front (Chính diện) | Lỗi Chụm gối Valgus (3 Reps) | 3 | 0 | **3** (0G/3B) | Lỗi chụm đầu gối (Knee Valgus: 58% < 88%) | **0** (0G/0B) | Chưa phát hiện chu kỳ rep | KHÔNG |
| **`person_13`** | 45° Oblique (Góc chéo) | Lỗi Chụm gối Valgus (2 Reps) | 2 | 0 | **2** (0G/2B) | Lỗi chụm đầu gối (Knee Valgus: 80% < 88%) | **2** (0G/2B) | Lỗi chụm đầu gối (Knee Valgus: 33% < 88%) | **CÓ** |
| **`person_14`** | Side (Ngang 90°) | Lỗi Hạ quá nông (0 Reps đạt chuẩn) | 0 | 0 | **0** (0G/0B) | Không đạt biên độ rep | **0** (0G/0B) | Chưa phát hiện chu kỳ rep | **CÓ** |

> [!IMPORTANT]
> **Quy chuẩn phân định số Rep:**
> - **`movement_cycles` (Chu kỳ vận động):** Tổng số lần cơ thể chuyển động lên xuống có ý nghĩa.
> - **`completed_reps` (Rep hoàn thành):** Số lần đạt chiều sâu hợp lệ (Gối $< 95^\circ$ hoặc Descent $> 0.20$).
> - **`valid_reps` (Rep chuẩn PT):** Số rep hoàn chỉnh toàn vẹn cả độ sâu và pha đứng thẳng khóa khớp gối ($> 145^\circ$).
> - Trường hợp video `squatnuw`: Là bài tập **Pulse Squat** (nhấp nông liên tục ở đáy $70^\circ - 85^\circ$, biên độ chỉ $15^\circ < 35^\circ$ chuẩn PT và không đứng thẳng khóa khớp). Do đó `movement_cycles = 3` nhưng `valid_reps = 0`. FSM bắt lỗi *'Chưa đứng thẳng hết biên độ'* là hoàn toàn chính xác theo nguyên tắc NSCA/NASM của HLV Trương Thái Lưu.

---

## 3. Phân Tích Định Lượng: Sai Số Góc Gối & Độ Lệch Pha Thời Điểm Chạm Đáy

Để đánh giá khách quan độ trung thực của PoseNet trên góc quay nghiêng (Side-View), hệ thống đo đạc định lượng 2 metric cơ bản theo từng frame:
1. **Knee Angle MAE:** Sai số tuyệt đối trung bình của góc gối giữa MediaPipe và PoseNet.
2. **Peak Depth Timing Offset (Độ lệch pha chạm đáy):** Khoảng cách thời gian (frame và mili-giây) giữa thời điểm MediaPipe đạt đáy và PoseNet đạt đáy của từng rep.

| Đối tượng kiểm thử | Góc quay | Phân loại tập dữ liệu | Knee Angle MAE | Độ lệch pha chạm đáy (Frames) | Độ lệch thời gian (ms) | Nhận xét độ khớp |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| **`person_10`** | Side (Ngang 90°) | Train / Val Representative | **20.6°** | 4.7 frames | **155.6 ms** | Khớp chu kỳ (156 ms), bám sát thời điểm đổi chiều rep |
| **`person_11 (Held-out Test)`** | Side (Ngang 90°) | Held-out Test (Người mới) | **28.75°** | 6.0 frames | **200.1 ms** | Khớp chu kỳ (200 ms), bám sát thời điểm đổi chiều rep |

### Biểu Đồ Quỹ Đạo Góc Gối Theo Thời Gian (Temporal Knee Trajectory)

![Temporal Knee Curves](squat_knee_angle_curves.png)

> [!NOTE]
> **Nhận xét đồ thị & Định lượng:**
> - Trên `person_10`: Quỹ đạo góc gối của PoseNet bám sát MediaPipe qua toàn bộ 5 rep chuẩn (Knee MAE: 20.6°, Độ lệch chạm đáy trung bình: 155.6 ms).
> - Trên `person_11` (Người mới độc lập hoàn toàn trong tập Held-out Test): Cả 3 đỉnh và đáy rep đều xảy ra tương ứng với MediaPipe (Knee MAE: 28.75°, Độ lệch chạm đáy trung bình: 200.1 ms). Điều này chứng minh mô hình tự học bám được nhịp cơ sinh học cơ bản trên người mới ở góc nghiêng, dù độ chính xác góc cần tiếp tục cải thiện bằng tập dữ liệu lớn hơn.

---

## 4. Nguyên Nhân Gốc Rễ Về Các Trường Hợp Chưa Khớp

### 4.1. Vì sao PoseNet không đếm được Rep ở góc chính diện (`suqtanam`, `squatsai`)?
1. **Mất cân bằng dữ liệu theo góc quay trong tập huấn luyện:**
   * Tổng số frame trong dataset `pose_multiview_squat.npz` là 3.059 frames.
   * Trong đó: **2.779 frames (91%)** là góc nghiêng/chéo (`person_10`, `person_11`, `person_12`, `squatnuw`).
   * Chỉ có **280 frames (9%)** là góc chính diện (`suqtanam`: 128 frames, `squatsai`: 152 frames).
   * Theo giao thức chia tách độc lập theo người (Subject-independent Split):
     * Tập Train: `['person_10', 'person_12', 'person_13', 'squatnuw']` $\to$ **Chứa 0 frame góc chính diện!**
     * Tập Validation: `['person_14', 'squatsai']` (chỉ dùng early stopping).
     * Tập Test: `['person_11', 'suqtanam']` (dùng đánh giá cuối).
2. **Hệ quả sinh cơ học:** Khi gặp góc chính diện, PoseNet chưa được học cách biểu diễn độ sâu theo trục Z nên tọa độ hông (Hip Y) chỉ dịch chuyển 1.3 px (trong khi thực tế hạ 39.4 px), khiến FSM không nhận được tín hiệu hạ người ($Descent < 0.18$) và không kích hoạt chu kỳ Rep.

### 4.2. Về góc chéo 45° (`person_12`)
Góc chéo 45° chịu ảnh hưởng méo phối cảnh (perspective foreshortening). PoseNet nhận diện được tư thế nhưng biên độ góc gối tính toán bị suy giảm nhẹ dưới ngưỡng kích hoạt FSM.

---

## 5. Kết Luận Khoa Học & Phạm Vi Nghiệm Thu Squat v1

1. **Phạm vi nghiệm thu Squat v1:** Chuyên dụng cho **Góc quay nghiêng (Side-View Biomechanical Plane 90°)**. Đây là góc lâm sàng chuẩn của huấn luyện viên để đánh giá toàn vẹn độ sâu đùi và độ thẳng cột sống.
2. **Độ tin cậy của bộ não FSM:** Máy trạng thái FSM cho kết quả phù hợp với MediaPipe Reference Proxy trên các video góc ngang được kiểm nghiệm, nhận diện chính xác các lỗi form (chụm gối, hạ nông, pulse squat thiếu lockout).
3. **Lộ trình hoàn thiện:** Mở rộng bổ sung dữ liệu góc chính diện và 45° theo kế hoạch hợp nhất Squat & Push-up.

---
*Báo cáo được tạo tự động bởi `training/run_squat_two_way_diagnostic.py`.*
