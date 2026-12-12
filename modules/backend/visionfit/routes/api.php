<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\BaiDangController;
use App\Http\Controllers\MembersController;
use App\Http\Controllers\KeHoachAnController;
use App\Http\Controllers\ChatController;
use App\Http\Controllers\BachKhoaToanThuController;
use App\Http\Controllers\DinhDuongTheThaoController;
use App\Http\Controllers\ThucPhamSoTayController;
use App\Http\Controllers\AdminController;
use App\Http\Controllers\TrainerController;
use App\Http\Controllers\DangKyChuongTrinhController;
use App\Http\Controllers\ChuongTrinhBaiTapController;
use App\Http\Controllers\PhongGymController;
use App\Http\Controllers\BuoiTapController;
use App\Http\Controllers\GoiTapController;
use App\Http\Controllers\ThanhToanController;
use App\Http\Controllers\TrainersController;
use App\Http\Controllers\TanSuatThuongController;
use App\Http\Controllers\ThongBaoController;
use App\Http\Controllers\LichTapController;
use App\Http\Controllers\BangLuongController;
use App\Http\Controllers\PhanTichAiController;
use App\Http\Controllers\DeviceTokenController;













// Sổ tay - Bách khoa toàn thư
Route::get('/bach-khoa-toan-thu', [BachKhoaToanThuController::class, 'index']);
Route::get('/bach-khoa-toan-thu/{id}', [BachKhoaToanThuController::class, 'show'])->whereNumber('id');

// Sổ tay - Dinh dưỡng thể thao
Route::get('/dinh-duong-the-thao/categories', [DinhDuongTheThaoController::class, 'getCategories']);
Route::get('/dinh-duong-the-thao', [DinhDuongTheThaoController::class, 'index']);
Route::get('/dinh-duong-the-thao/{id}', [DinhDuongTheThaoController::class, 'show'])->whereNumber('id');

// Sổ tay - Thực phẩm & Lượng calo
Route::get('/so-tay/thuc-pham/categories', [ThucPhamSoTayController::class, 'getCategories']);
Route::get('/so-tay/thuc-pham', [ThucPhamSoTayController::class, 'index']);
Route::get('/so-tay/thuc-pham/{id}', [ThucPhamSoTayController::class, 'show'])->whereNumber('id');

// member










// dashboard
Route::get('/tong-quan', [MembersController::class, 'tongQuan']);
Route::get('/ke-hoach-an', [KeHoachAnController::class, 'keHoachAn']);

// member

// Route::post('/ho-so/cap-nhat', [MembersController::class, 'updateProfile']);
// Route::post('/ho-so/avatar', [MembersController::class, 'uploadAvatar']);

// Route::get('/chuong-trinh-tap', [MembersController::class, 'getChuongTrinhTap']);
// Route::get('/chuong-trinh-tap/khong-muc-tieu', [MembersController::class, 'getChuongTrinhTapKhongMucTieu']);
// Route::get('/chuong-trinh-tap/cap-do', [MembersController::class,'getCapDoChuongTrinh']);
// Route::get('/chuong-trinh-tap/{id}', [MembersController::class, 'getChiTietChuongTrinhTap']);
Route::get('/bai-tap', [MembersController::class, 'getDanhSachBaiTap']);

// Chat routes
Route::middleware(['auth:sanctum', 'ClientMiddleware'])
    ->prefix('chat')
    ->group(function () {
    Route::get('/rooms', [ChatController::class, 'getListRooms']);
    Route::get('/contacts', [ChatController::class, 'getContacts']);
    Route::get('/room/{id}', [ChatController::class, 'getRoom']);
    Route::get('/get-room/{id}', [ChatController::class, 'getRoom']);
    Route::post('/room/group', [ChatController::class, 'createGroupRoom']);
    Route::post('/room/{id}/pin', [ChatController::class, 'togglePinRoom']);
    Route::post('/room/{id}/mute', [ChatController::class, 'toggleMuteRoom']);
    Route::post('/room/{id}/read', [ChatController::class, 'markAsRead']);

    Route::post('/send-message', [ChatController::class, 'sentMessage']);
    Route::match(['get', 'post'], '/history-message', [ChatController::class, 'historyMessage']);
    Route::post('/message/{id}/recall', [ChatController::class, 'recallMessage']);
    Route::post('/message/{id}/reaction', [ChatController::class, 'reactMessage']);
    Route::post('/upload', [ChatController::class, 'uploadMedia']);
});


// member

Route::get('/phong-gym', [PhongGymController::class,'danhSach']);


Route::post('client/login', [MembersController::class, 'login']);
Route::post('client/register', [MembersController::class, 'register']);
Route::post('client/quen-mat-khau', [MembersController::class, 'forgotPassword']);
Route::post('client/dat-lai-mat-khau', [MembersController::class, 'resetPassword']);
Route::group(['prefix' => 'client','middleware' => 'ClientMiddleware'], function () {

    Route::post('/device-token', [DeviceTokenController::class, 'storeClient']);
    Route::post('/device-token/test', [DeviceTokenController::class, 'sendTestClient']);


    Route::get('/user', [BaiDangController::class, 'getUser']);
    Route::get('/bai-dang', [BaiDangController::class, 'index']);
    Route::post('/bai-dang/store', [BaiDangController::class, 'store']);
    Route::post('/bai-dang/{id}/like', [BaiDangController::class, 'like']);
    Route::delete('/bai-dang/{id}/unlike', [BaiDangController::class, 'unlike']);
    Route::post('/bai-dang/{id}/save', [BaiDangController::class, 'savePost']);
    Route::delete('/bai-dang/{id}/save', [BaiDangController::class, 'unsavePost']);

    Route::get('/bai-dang/{id}/binh-luan', [BaiDangController::class, 'getComments']);
    Route::post('/bai-dang/{id}/binh-luan', [BaiDangController::class, 'comment']);
    Route::delete('/binh-luan/{id}', [BaiDangController::class, 'deleteComment']);
    Route::post('/binh-luan/{id}', [BaiDangController::class, 'updateComment']);
    Route::post('/binh-luan/{id}/like', [BaiDangController::class, 'likeComment']);
    Route::delete('/binh-luan/{id}/like',[BaiDangController::class, 'unlikeComment']);

    Route::get('/bai-dang-da-luu', [BaiDangController::class, 'savedPosts']);
    Route::post('/bai-dang/{id}',[BaiDangController::class, 'updatePost']);
    Route::delete('/bai-dang/{id}',[BaiDangController::class, 'deletePost']);



    Route::get('/chuong-trinh-tap', [MembersController::class, 'getChuongTrinhTap']);
    Route::get('/chuong-trinh-tap/khong-muc-tieu', [MembersController::class, 'getChuongTrinhTapKhongMucTieu']);
    Route::get('/chuong-trinh-tap/{id}/noi-tap', [MembersController::class, 'getNoiTap']);
    Route::get('/chuong-trinh-tap/cap-do', [MembersController::class,'getCapDoChuongTrinh']);
    Route::get('/chuong-trinh-tap/{id}', [MembersController::class, 'getChiTietChuongTrinhTap']);
    Route::post('logout', [MembersController::class, 'logoutClient']);
    Route::post('logout-all', [MembersController::class, 'logoutAllClient']);
    Route::post('dang-ky-chuong-trinh', [DangKyChuongTrinhController::class, 'store']);
    // chương trình đã đăng ký để bỏ onloading
    Route::get('/my-programs', [DangKyChuongTrinhController::class, 'getMyPrograms']);
    Route::get('/all-list-programs', [DangKyChuongTrinhController::class, 'getAllListPrograms']);
    Route::get('/list-programs', [DangKyChuongTrinhController::class, 'getListPrograms']);
    Route::get('/list-program-exercises', [DangKyChuongTrinhController::class, 'getListProgramExercises']);
    Route::get('/list-program-exercises/{id}', [DangKyChuongTrinhController::class, 'getExercises']);
    Route::get('/list-meal-plans', [DangKyChuongTrinhController::class,'getListMealPlans']);
    Route::delete('/delete-program/{id}', [DangKyChuongTrinhController::class, 'destroy']);
    Route::post('/activate-program/{id}',[DangKyChuongTrinhController::class, 'activateProgram']);

    Route::post('/chuong-trinh-bai-tap/{id}/bo-qua', [ChuongTrinhBaiTapController::class, 'changeSkip']);
    // Route::get('/my-program-detail',[DangKyChuongTrinhController::class, 'getMyProgramDetail']); // api tổng hợp

    Route::get('/provinces', [MembersController::class, 'getProvinces']);
    Route::get('/provinces/{code}/wards', [MembersController::class, 'getWards']);
    Route::get('/provinces/{code}/gyms', [MembersController::class, 'getGymsByProvince']);
    Route::get('/wards/{id}/gyms', [MembersController::class,'getGymsByWard']);



    // đếm thời gian bài tập và mức độ hoàn thành
    Route::post('/buoi-tap/bat-dau', [BuoiTapController::class, 'batDau']);
    Route::post('/buoi-tap/{id}/khoi-tao-tien-do', [BuoiTapController::class, 'khoiTaoTienDo']);
    Route::post('/buoi-tap/{id}/tien-do/{idTienDo}',[BuoiTapController::class, 'capNhatTienDo']);
    Route::post('/buoi-tap/{id}/tien-do/{idTienDo}/hoan-thanh',[BuoiTapController::class, 'hoanThanhBaiTap']);
    Route::post('/buoi-tap/{id}/ket-thuc',[BuoiTapController::class, 'ketThuc']);

    Route::post('/buoi-tap/{id}/tien-do/{idTienDo}/lich-su-hiep',[BuoiTapController::class, 'luuLichSuHiep']);
    Route::get('/tien-do/{idTienDo}/lich-su-hiep',[BuoiTapController::class, 'getLichSuHiep']);

    // báo cáo
    Route::get('/bao-cao/{id}', [BuoiTapController::class, 'baoCaoBuoiTap']);


    // lấy dữ liệu
    Route::get('/buoi-tap/phan-tram-hoan-thanh',[BuoiTapController::class, 'getLatestProgress']);
    Route::get( '/buoi-tap/phan-tram-hoan-thanh-tat-ca', [BuoiTapController::class, 'getProgressPercent']);
    Route::get('/huan-luyen-tiep-theo',[BuoiTapController::class, 'getHuanLuyenTiepTheo']);


    // check đã đăng ký gói tập chưa để đăng ký
    Route::post('/check-quyen-tap', [ BuoiTapController::class, 'checkQuyenTap']);
    // lấy gói tập
    Route::get('/goi-tap', [GoiTapController::class, 'getAll']);
    // lấy trainer
    Route::get('/trainers', [GoiTapController::class, 'getTrainer']);
    Route::post('/search-trainer', [GoiTapController::class, 'searchTrainer']);
    // thông tin gói tập
    Route::post('/registration-preview', [GoiTapController::class, 'getRegistrationPreview']);
    // tính khuyến mãi
    Route::post('/tinh-khuyen-mai', [GoiTapController::class, 'tinhKhuyenMai']);
    Route::post('/luu-ma-gioi-thieu', [GoiTapController::class, 'luuMaGioiThieu']);
    Route::get('/thong-tin-gioi-thieu', [GoiTapController::class, 'thongTinGioiThieu']);

    Route::post('/dang-ky-goi', [ThanhToanController::class, 'store']);

    Route::get('/auto-thanh-toan-goi/{id}', [ThanhToanController::class, 'autoThanhToanGoi']);

    Route::post('/test-mail', [ThanhToanController::class, 'testGuiMail']);

    // lấy danh sách đã đăng ký gói
    Route::get('/goi-tap-cua-toi', [ ThanhToanController::class, 'danhSachGoiTapCuaToi']);
    Route::get('/goi-tap-cua-toi/{id}', [ ThanhToanController::class, 'chiTietGoiTapCuaToi']);


    Route::get('/profile', [MembersController::class, 'getProfile']);
    Route::post('/profile', [MembersController::class, 'updateProfile']);
    Route::post('/profile/avatar', [MembersController::class, 'uploadAvatar']);
    Route::post('/doi-mat-khau', [MembersController::class, 'changePassword']);

    // tần suất tập và thưởng 
    Route::get('/thong-ke-chuoi-ngay-tap', [TanSuatThuongController::class, 'thongKeChuoiNgayTap']);
    Route::post('/nhan-phan-thuong', [TanSuatThuongController::class, 'nhanPhanThuong']);


    // thong bao 
    Route::get('/thong-bao', [ThongBaoController::class, 'danhSach']);
    Route::post('/thong-bao/{id}/da-doc', [ThongBaoController::class, 'danhDauDaDoc']);
    Route::post('/thong-bao/da-doc-tat-ca', [ThongBaoController::class, 'danhDauTatCaDaDoc']);
    Route::delete('/thong-bao/{id}', [ThongBaoController::class, 'xoa']);
    Route::delete('/thong-bao', [ThongBaoController::class, 'xoaTatCa']);

    Route::post('/luu-ho-so-ban-dau', [MembersController::class, 'luuHoSoBanDau']);
    Route::get('/check-cap-nhat-lan-dau', [MembersController::class, 'checkCapNhatLanDau']);
    Route::get('/check-cap-nhat-chi-so', [MembersController::class, 'checkCapNhatChiSo']);


    Route::get('/lich-pt', [MembersController::class, 'getLichTapPT']);
    Route::get('/lich-ban-trainer', [ LichTapController::class, 'getLichBanTrainer']);
    Route::post('/doi-lich-pt', [LichTapController::class, 'doiLichPT']);

    // Lịch sử phân tích video AI của học viên
    Route::get('/ai-phan-tich/lich-su', [PhanTichAiController::class, 'lichSuHocVien']);
    Route::delete('/ai-phan-tich/{id}', [PhanTichAiController::class, 'xoaBanGhiHocVien']);



















});


// trainner
Route::post('/trainer/check-ma-pt', [TrainerController::class, 'checkMaPT']);
Route::post('trainer/login', [TrainerController::class, 'loginTrainer']);
Route::post('/trainer/dang-ky', [TrainerController::class, 'dangKy']);
Route::group(['prefix' => '/trainer','middleware' => 'TrainerMiddleware'], function () {


    Route::post('/device-token', [DeviceTokenController::class, 'storeTrainer']);

    Route::get('/chat/contacts', [ChatController::class, 'getTrainerContacts']);
    Route::get('/chat/rooms', [ChatController::class, 'getTrainerRooms']);
    Route::get('/chat/room/{id}', [ChatController::class, 'getTrainerRoom']);
    Route::match(['get', 'post'], '/chat/history-message', [ChatController::class, 'getTrainerHistory']);
    Route::post('/chat/send-message', [ChatController::class, 'sendTrainerMessage']);
    Route::post('/chat/room/{id}/read', [ChatController::class, 'markAsRead']);
    Route::post('/chat/room/{id}/pin', [ChatController::class, 'togglePinRoom']);
    Route::post('/chat/room/{id}/mute', [ChatController::class, 'toggleMuteRoom']);
    Route::post('/chat/message/{id}/recall', [ChatController::class, 'recallMessage']);
    Route::post('/chat/message/{id}/reaction', [ChatController::class, 'reactMessage']);
    Route::post('/chat/upload', [ChatController::class, 'uploadMedia']);



    Route::get('/user', [BaiDangController::class, 'getUser']);
    Route::get('/check-token', [TrainerController::class, 'checkTokenTrainer']);
    Route::post('logout', [TrainerController::class, 'logoutTrainer']);


    Route::get('/bai-dang', [BaiDangController::class, 'index']);
    Route::post('/bai-dang/store', [BaiDangController::class, 'store']);
    Route::post('/bai-dang/{id}/like', [BaiDangController::class, 'like']);
    Route::delete('/bai-dang/{id}/unlike', [BaiDangController::class, 'unlike']);
    Route::post('/bai-dang/{id}/save', [BaiDangController::class, 'savePost']);
    Route::delete('/bai-dang/{id}/save', [BaiDangController::class, 'unsavePost']);

    Route::get('/bai-dang/{id}/binh-luan', [BaiDangController::class, 'getComments']);
    Route::post('/bai-dang/{id}/binh-luan', [BaiDangController::class, 'comment']);
    Route::delete('/binh-luan/{id}', [BaiDangController::class, 'deleteComment']);
    Route::post('/binh-luan/{id}', [BaiDangController::class, 'updateComment']);
    Route::post('/binh-luan/{id}/like', [BaiDangController::class, 'likeComment']);
    Route::delete('/binh-luan/{id}/like',[BaiDangController::class, 'unlikeComment']);


    Route::get('/bai-dang-da-luu', [BaiDangController::class, 'savedPosts']);
    Route::post('/bai-dang/{id}',[BaiDangController::class, 'updatePost']);
    Route::delete('/bai-dang/{id}',[BaiDangController::class, 'deletePost']);


    // Hồ sơ Trainer
    Route::get('/profile', [TrainerController::class, 'getProfile']);
    Route::post('/profile', [TrainerController::class, 'updateProfile']);

    // Quản lý học viên của HLV
    Route::get('/members', [TrainerController::class, 'getMembers']);
    Route::get('/members/{id}', [TrainerController::class, 'getMemberDetail']);
    Route::get('/candidates', [TrainerController::class, 'getCandidates']);
    Route::post('/add-member', [TrainerController::class, 'addMember']);
    Route::put('/members/{id}', [TrainerController::class, 'updateMember']);
    Route::delete('/members/{id}', [TrainerController::class, 'deleteMember']);

    Route::get('/thong-bao', [ThongBaoController::class, 'MemberTrainers']);
    Route::get('/lich-members-moi', [TrainerController::class, 'getMemberNew']);

    Route::post('/thong-bao/{id}/da-doc', [ThongBaoController::class, 'TrainersDaDoc']);
    Route::post('/thong-bao/da-doc-tat-ca', [ThongBaoController::class, 'TrainersTatCaDaDoc']);
    Route::delete('/thong-bao/{id}', [ThongBaoController::class, 'TrainersXoa']);
    Route::delete('/thong-bao', [ThongBaoController::class, 'TrainersXoaTatCa']);

    // tạo lịch pt với member 
    Route::post('/tao-lich-pt', [TrainerController::class, 'taoLichPT']);
    Route::get('/lich-pt', [TrainerController::class, 'getLichTapPT']);
    Route::put('/lich-pt/{id}/trang-thai', [TrainerController::class, 'capNhatTrangThai']);
    Route::get('/lich-pt/{id}/bai-tap',[TrainerController::class, 'getBaiTapBuoiPT']);


    Route::get('/dashboard', [TrainerController::class, 'getDashboard']);
    Route::get('/yeu-cau-doi-lich-pt', [TrainerController::class, 'getDoiLichMember']);
    Route::get('/lich-ban', [LichTapController::class, 'getLichBan']);
    Route::post('/doi-lich', [LichTapController::class, 'doiLich']);

    // Trainer kiểm tra & duyệt video phân tích AI của học viên
    Route::get('/ai-phan-tich/danh-sach', [PhanTichAiController::class, 'danhSachChoTrainer']);
    Route::post('/ai-phan-tich/{id}/duyet', [PhanTichAiController::class, 'trainerDuyetVideo']);
    

    
    
});


// admin
Route::post('admin/login', [AdminController::class, 'loginAdmin']);
Route::group(['prefix' => 'admin', 'middleware' => 'AdminMiddleware'], function () {
    Route::post('logout', [AdminController::class, 'logoutAdmin']);
    Route::get('/check-token', [AdminController::class, 'checkTokenAdmin']);
    
    Route::post('/device-token', [DeviceTokenController::class, 'storeAdmin']);
    // Thống kê Bảng điều khiển (Dashboard)
    Route::get('/dashboard-stats', [AdminController::class, 'thongKeDashboard']);

    // Quản lý Huấn luyện viên (Trainer)
    Route::get('/trainers', [AdminController::class, 'danhSachTrainer']);
    Route::post('/trainers', [AdminController::class, 'themMoiTrainer']);
    Route::get('/trainers/ung-vien',[AdminController::class, 'danhSachUngVien']);
    Route::post( '/gui-thu-moi-phong-van', [AdminController::class, 'guiThuMoiPhongVan']);
    Route::post('/trainers/{id}/ket-qua-phong-van',[AdminController::class, 'capNhatKetQuaPhongVan']);
    Route::post('/trainers/{id}/kich-hoat', [AdminController::class, 'kichHoatTrainer']);
    Route::get('/trainers/{id}', [AdminController::class, 'chiTietTrainer']);
    Route::match(['put', 'post'], '/trainers/{id}', [AdminController::class, 'capNhatTrainer']);
    Route::post('/trainers/{id}/trang-thai', [AdminController::class, 'doiTrangThaiTrainer']);

    // Quản lý Gymmer (Hội viên)
    Route::get('/gymmers', [AdminController::class, 'danhSachGymmer']);
    Route::post('/gymmers', [AdminController::class, 'themMoiGymmer']);
    Route::match(['put', 'post'], '/gymmers/{id}', [AdminController::class, 'capNhatGymmer']);
    Route::post('/gymmers/{id}/trang-thai', [AdminController::class, 'doiTrangThaiGymmer']);
    Route::get('/gymmers/{id}', [AdminController::class, 'chiTietGymmer']);

    // Phân công Huấn luyện viên
    Route::get('/phan-cong', [AdminController::class, 'danhSachPhanCong']);
    Route::post('/phan-cong', [AdminController::class, 'themMoiPhanCong']);
    Route::match(['put', 'post'], '/phan-cong/{id}', [AdminController::class, 'capNhatPhanCong']);
    Route::post('/phan-cong/{id}/trang-thai', [AdminController::class, 'doiTrangThaiPhanCong']);

    // Quản lý Gói tập (Admin)
    Route::get('/goi-tap', [GoiTapController::class, 'danhSachGoiTapAdmin']);
    Route::post('/goi-tap', [GoiTapController::class, 'themMoiGoiTapAdmin']);
    Route::get('/goi-tap/tim-kiem', [GoiTapController::class, 'timKiemGoiTapAdmin']);
    Route::get('/goi-tap/{id}', [GoiTapController::class, 'chiTietGoiTapAdmin']);
    Route::match(['put', 'post'], '/goi-tap/{id}', [GoiTapController::class, 'capNhatGoiTapAdmin']);
    Route::delete('/goi-tap/{id}', [GoiTapController::class, 'xoaGoiTapAdmin']);
    Route::post('/goi-tap/{id}/trang-thai', [GoiTapController::class, 'doiTrangThaiGoiTapAdmin']);



    Route::get('/notifications', [ ThongBaoController::class, 'AdminGetAll']);
    Route::get('/notifications/unread-count', [ ThongBaoController::class,'AdminUnreadCount']);
    Route::post('/notifications/{id}/read', [ ThongBaoController::class, 'AdminDaDoc']);
    Route::post('/notifications/read-all', [ ThongBaoController::class, 'AdminTatCaDaDoc']);
    Route::delete('/thong-bao/{id}', [ThongBaoController::class, 'AdminXoa']);
    Route::delete('/thong-bao', [ThongBaoController::class, 'AdminXoaTatCa']);


    Route::post('/bang-luong', [BangLuongController::class, 'tinhBangLuong']);
    Route::post('/bang-luong/chot', [BangLuongController::class, 'chotLuong']);
    Route::post('/bang-luong/thanh-toan', [BangLuongController::class, 'thanhToanLuong']);

    // Quản lý & báo cáo phân tích video AI (Admin)
    Route::get('/ai-phan-tich/danh-sach', [PhanTichAiController::class, 'danhSachAdmin']);
    Route::get('/ai-phan-tich/bao-cao', [PhanTichAiController::class, 'baoCaoAdmin']);
    Route::delete('/ai-phan-tich/{id}', [PhanTichAiController::class, 'xoaBanGhiAdmin']);

    // Bán gói, Hóa đơn, Giao dịch & Báo cáo doanh thu (Admin)
    Route::get('/hoa-don', [AdminController::class, 'danhSachHoaDon']);
    Route::post('/hoa-don', [AdminController::class, 'taoHoaDonBanGoi']);
    Route::post('/hoa-don/{id}/xac-nhan-thanh-toan', [AdminController::class, 'xacNhanThanhToanHoaDon']);
    Route::post('/hoa-don/{id}/huy', [AdminController::class, 'huyHoaDon']);
    Route::get('/giao-dich', [AdminController::class, 'danhSachGiaoDich']);
    Route::get('/bao-cao-doanh-thu', [AdminController::class, 'baoCaoDoanhThu']);
});





// Phân tích động tác AI (tích hợp trực tiếp trong BE, tự bật ngầm Python AI nội bộ)
Route::prefix('/ai-phan-tich')->group(function () {
    Route::get('/trang-thai', [PhanTichAiController::class, 'kiemTraTrangThai']);
    Route::post('/tai-manh-video', [PhanTichAiController::class, 'taiManhVideo']);
    Route::post('/phan-tich-video', [PhanTichAiController::class, 'phanTichVideoDaTai']);
    Route::post('/phan-tich-truc-tiep', [PhanTichAiController::class, 'phanTichVideoTrucTiep']);
    Route::get('/xem-video', [PhanTichAiController::class, 'xemVideoKetQua']);
});

// VisionFit Assistant integration
require __DIR__ . '/assistant.php';
