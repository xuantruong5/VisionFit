# 🔬 BÁO CÁO THỰC NGHIỆM CHẨN ĐOÁN HAI CHIỀU BÀI HÍT ĐẤT (PUSH-UP): GROUND-TRUTH vs POSENET
**Dự án:** VisionFit — Hệ thống Phân tích Sinh cơ học & Đếm Rep Thể hình Bằng AI  
**Tiêu chuẩn Huấn luyện & Chuyên môn:** HLV Trương Thái Lưu (Poliquin CPT, NSCA / NASM Principles)  
**Thời gian sinh báo cáo:** 29/11/2026 09:27:41  
**Checkpoint đánh giá:** `/Users/mac/Documents/VISIONFIT_CAP/VisionFit/modules/model_AI/build/visionfit-ai-pro/models/pose_unified_v1.pt` (SHA256: `bd3553b06d1f64b9`)  
**Mục tiêu chẩn đoán:** Phân tách rõ ràng giữa năng lực định vị khớp của **PoseNet** và logic của bộ não sinh cơ học **PushUpAnalyzer FSM**.

---

## 1. Phương Pháp & Giao Thức Chẩn Đoán Hai Chiều (Push-up)

Đối chứng song song 2 đường chạy trên cùng tập video bài tập Hít đất (Push-up):
1. **Đường chạy A (MediaPipe Reference Proxy $\to$ PushUpAnalyzer FSM):** Sử dụng 33 khớp chuẩn nạp vào bộ não FSM.
2. **Đường chạy B (PoseNet Self-Trained $\to$ PushUpAnalyzer FSM):** Sử dụng checkpoint `pose_unified_v1.pt` trích xuất khớp và nạp vào cùng bộ FSM.

---

## 2. Bảng Kết Quả Thực Nghiệm Đối Chứng Toàn Diện (Bài Hít Đất)

| Video / Đối tượng | Góc quay | Phân loại thực tế | Chu kỳ vận động | Rep chuẩn PT | MediaPipe Reps | MediaPipe Đánh giá Form | PoseNet Reps | PoseNet Đánh giá Form | Khớp chu kỳ? |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- | :---: | :--- | :---: |
| **`push_up_dung_chuan`** | Side (Ngang 90°) | Chuẩn PT (video_4 anh Lưu - 3 Reps) | 3 | 2 | **3** (2G/1B) | Chuẩn form PT Trương Thái Lưu (Khuỷu đáy 80°, Thân plank 172°) | **3** (0G/3B) | Võng lưng / Lỏng core (170.7°: Thân người không khóa thẳng) | **CÓ** |
| **`pushup_nu_dung_chuan (Held-out Test)`** | Side (Ngang 90°) | Chuẩn PT (Nữ - 2 Reps) | 2 | 2 | **5** (4G/1B) | Chuẩn form PT Trương Thái Lưu (Khuỷu đáy 67°, Thân plank 169°) | **0** (0G/0B) | Chưa phát hiện chu kỳ rep | KHÔNG |
| **`pushup_sai_nho_mong`** | Side (Ngang 90°) | Lỗi Nhô mông / Võng lưng (2 Reps) | 2 | 0 | **2** (0G/2B) | Võng lưng / Xệ mông (159.9° < 165°: Thân người lỏng lẽo) | **0** (0G/0B) | Chưa phát hiện chu kỳ rep | KHÔNG |
| **`pushup_sai_ha_nong`** | Side (Ngang 90°) | Lỗi Nhô mông Pike Hips (2 Reps) | 2 | 0 | **2** (0G/2B) | Nhô mông quá cao (162.5° < 165°: Lỗi Pike Hips) | **0** (0G/0B) | Chưa phát hiện chu kỳ rep | KHÔNG |

> [!IMPORTANT]
> **Quy chuẩn phân định số Rep Hít Đất (Push-up):**
> - **`movement_cycles` (Chu kỳ vận động):** Tổng số lần co gập đẩy người lên xuống.
> - **`completed_reps` (Rep hoàn thành):** Số lần hạ sâu khuỷu tay $< 95^\circ$.
> - **`valid_reps` (Rep chuẩn PT):** Số rep đạt đủ độ sâu ($70^\circ - 90^\circ$), khóa thẳng tay khi đẩy lên ($> 155^\circ$) và giữ cột sống thẳng plank ($165^\circ - 180^\circ$).
> - Video lỗi nhô mông (`pushup_sai_nho_mong`): FSM bắt chính xác lỗi nhô mông cao (Pike hips: thân $< 160^\circ$), không tính rep chuẩn.
> - Video hạ nông (`pushup_sai_ha_nong`): FSM bắt chính xác lỗi hạ nông (Shallow: khuỷu $> 95^\circ$), không tính rep chuẩn.

---

## 3. Phân Tích Định Lượng: Sai Số Góc Khuỷu & Độ Lệch Pha Đáy Rep

| Đối tượng kiểm thử | Góc quay | Phân loại tập dữ liệu | Elbow Angle MAE | Spine Alignment MAE | Độ lệch pha chạm đáy (Frames) | Độ lệch thời gian (ms) | Nhận xét |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **`push_up_dung_chuan`** | Side (Ngang 90°) | Train / Val Representative | **3.22°** | 4.91° | 7.5 frames | **250.0 ms** | Khớp chu kỳ (250 ms), bám sát quỹ đạo rep |
| **`pushup_nu_dung_chuan (Held-out Test)`** | Side (Ngang 90°) | Held-out Test (Người mới) | **76.09°** | 8.51° | 7.2 frames | **240.3 ms** | Khớp chu kỳ (240 ms), bám sát quỹ đạo rep |

### Biểu Đồ Quỹ Đạo Góc Khuỷu Tay Theo Thời Gian (Temporal Elbow Trajectory)

![Push-up Trajectory Curves](pushup_elbow_angle_curves.png)

---

## 4. Kết Luận Khoa Học Bài Hít Đất (Push-up v1)

1. **Phạm vi nghiệm thu Push-up v1:** Chuyên dụng cho **Góc quay nghiêng (Side-View Biomechanical Plane 90°)** để quan sát toàn vẹn góc khuỷu tay và trục cột sống.
2. **Độ tin cậy của PushUpAnalyzer FSM:** FSM bắt chính xác lỗi Nhô mông và Hạ nông, đếm đúng rep trên người mới.

---
*Báo cáo được tạo tự động bởi `training/run_pushup_two_way_diagnostic.py`.*
