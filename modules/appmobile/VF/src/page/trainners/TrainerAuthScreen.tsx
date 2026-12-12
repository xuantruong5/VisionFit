import React, { useState } from "react";
import { StyleSheet, Text, View, TextInput, TouchableOpacity, ScrollView, StatusBar, Alert, ActivityIndicator, } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "react-native-vector-icons/Ionicons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import MaterialCommunityIcons from "react-native-vector-icons/MaterialCommunityIcons";
import { widthPercentageToDP as wp } from "react-native-responsive-screen";
import { TRAINER_COLORS as C, SOFT_SHADOW } from "../../general/theme";
import { pick, types } from "@react-native-documents/picker";
import apiFitlife from "../../general/api";
import { triggerAuthSessionChanged } from "../../components/mascot/mascotEvents";
import { getMessaging, getToken, } from '@react-native-firebase/messaging';
const TrainerAuthScreen = ({ navigation }: any) => {
    const [activeTab, setActiveTab] = useState("social");
    const [showPassword, setShowPassword] = useState(false);
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [showSuccessModal, setShowSuccessModal] = useState(false);
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [firstName, setFirstName] = useState("");
    const [lastName, setLastName] = useState("");
    const [referralCode, setReferralCode] = useState("");
    const [cvFile, setCvFile] = useState<any>(null);
    const [checkingCode, setCheckingCode] = useState(false);
    const [codeVerified, setCodeVerified] = useState(false);
    // Tab xã hội: bước 1 nhập mã PT, bước 2 nhập tài khoản + mật khẩu
    const [step, setStep] = useState("code");
    const [ptCode, setPtCode] = useState("");
    const [account, setAccount] = useState("");
    const [accountPass, setAccountPass] = useState("");
    const [loading, setLoading] = useState(false);




    const passwordCriteria = [
        {
            label: "Ít nhất 8 ký tự",
            valid: password.length >= 8,
        },
        {
            label: "Có chữ cái viết hoa (A-Z)",
            valid: /[A-Z]/.test(password),
        },
        {
            label: "Có chữ cái viết thường (a-z)",
            valid: /[a-z]/.test(password),
        },
        {
            label: "Có chữ số (0-9)",
            valid: /\d/.test(password),
        },
        {
            label: "Có ký tự đặc biệt (@$!%*?&)",
            valid: /[@$!%*?&]/.test(password),
        },
    ];

    const passwordStrength =
        passwordCriteria.filter(item => item.valid).length * 20;

    const passwordStrengthLabel =
        password.length === 0 ? "Chưa nhập mật khẩu" :
            passwordStrength <= 40 ? "Yếu" :
                passwordStrength <= 60 ? "Trung bình" :
                    passwordStrength <= 80 ? "Khá" : "Mạnh";

    const passwordStrengthColor =
        passwordStrength <= 40 ? "#EF4444" :
            passwordStrength <= 60 ? "#F59E0B" :
                passwordStrength <= 80 ? "#3B82F6" : "#22C55E";



    const handleRegister = async () => {
        setLoading(true);
        try {
            const formData = new FormData();
            formData.append("ho_ten", `${lastName.trim()} ${firstName.trim()}`);
            formData.append("email", email.trim());
            formData.append("password", password);
            formData.append("password_confirmation", confirmPassword);
            if (referralCode.trim()) {
                formData.append("ma_gioi_thieu", referralCode.trim().toUpperCase());
            }
            if (cvFile) {
                formData.append("cv", {
                    uri: cvFile.uri,
                    name: cvFile.name || "cv-trainer.pdf",
                    type: cvFile.type || "application/octet-stream",
                } as any);
            }
            const response = await apiFitlife.post(
                "/trainer/dang-ky",
                formData,
                {
                    headers: {
                        Accept: "application/json",
                        "Content-Type": "multipart/form-data",
                    },
                }
            );

            if (response.data.success) {
                console.log("Đăng ký Trainer:", response.data.data);

                setShowSuccessModal(true);

                setEmail("");
                setPassword("");
                setConfirmPassword("");
                setFirstName("");
                setLastName("");
                setReferralCode("");
                setCvFile(null);
            }

        } catch (error: any) {
            console.log(
                "Lỗi đăng ký Trainer:",
                JSON.stringify(error.response?.data || error.message, null, 2)
            );

            const errors = error.response?.data?.errors;

            if (errors) {
                Alert.alert(
                    "Đăng ký thất bại",
                    Object.values(errors).flat().join("\n")
                );
            } else {
                Alert.alert(
                    "Đăng ký thất bại",
                    error.response?.data?.message ||
                    "Không thể kết nối máy chủ. Vui lòng thử lại."
                );
            }
        } finally {
            setLoading(false);
        }
    };


    const handlePickCV = async () => {
        try {
            const [file] = await pick({
                type: [
                    types.pdf,
                    types.doc,
                    types.docx,
                ],
            });
            setCvFile(file);
        } catch (error: any) {
            if (error?.code === "OPERATION_CANCELED") {
                return;
            }
            console.log("Lỗi chọn CV:", error);
        }
    };
    const handleCheckPTCode = async () => {
        const code = ptCode.trim().toUpperCase();
        if (!code) {
            Alert.alert("Thông báo", "Vui lòng nhập mã PT.");
            return;
        }
        try {
            setCheckingCode(true);
            const response = await apiFitlife.post("/trainer/check-ma-pt", {
                ma_gioi_thieu: code,
            });
            if (response.data.status) {
                setPtCode(code);
                setCodeVerified(true);
                // Mã hợp lệ thì chuyển thẳng sang đăng nhập
                setStep("login");
            } else {
                setCodeVerified(false);
                // Mã không hợp lệ thì thông báo
                Alert.alert(
                    "Thông báo",
                    response.data.message || "Mã PT không hợp lệ."
                );
            }
        } catch (error: any) {
            setCodeVerified(false);
            console.log("Lỗi kiểm tra mã PT:", error.response?.data || error);
            Alert.alert("Thông báo", error.response?.data?.message || "Không thể kết nối máy chủ."
            );
        } finally {
            setCheckingCode(false);
        }
    };
    const registerFcmToken = async (authToken: string) => {
        try {
            const messagingInstance = getMessaging();
            const fcmToken = await getToken(messagingInstance);

            console.log('FCM TOKEN TRAINER:', fcmToken);

            const response = await apiFitlife.post(
                '/trainer/device-token',
                {
                    fcm_token: fcmToken,
                    device: 'android',
                },
                {
                    headers: {
                        Authorization: `Bearer ${authToken}`,
                        Accept: 'application/json',
                    },
                }
            );

            console.log('ĐĂNG KÝ FCM TRAINER THÀNH CÔNG:', response.data);

        } catch (error: any) {
            console.log(
                'LỖI ĐĂNG KÝ FCM TRAINER:',
                error.response?.data || error.message
            );
        }
    };


    const handleLoginTrainer = async () => {
        if (!codeVerified) {
            Alert.alert("Thông báo", "Vui lòng kiểm tra mã PT trước.");
            return;
        }

        if (!account.trim() || !accountPass.trim()) {
            Alert.alert("Thông báo", "Vui lòng nhập email và mật khẩu.");
            return;
        }

        try {
            setLoading(true);

            const response = await apiFitlife.post(
                "/trainer/login",
                {
                    email: account.trim(),
                    password: accountPass,
                }
            );

            if (response.data?.status && response.data?.token) {
                const trainerToken = response.data.token;
                // Lưu token đăng nhập và reset phiên hội thoại chatbot
                await AsyncStorage.setItem("token", trainerToken);
                await AsyncStorage.setItem("role", "trainer");
                console.log("BAT DAU DANG KY FCM TRAINER");
                await registerFcmToken(trainerToken);
                console.log("KET THUC DANG KY FCM TRAINER");
                triggerAuthSessionChanged();

                navigation.reset({
                    index: 0,
                    routes: [{ name: "MainTabs" }],
                });
            } else {
                Alert.alert(
                    "Đăng nhập thất bại",
                    response.data.message
                );
            }

        } catch (error: any) {
            console.log("Lỗi đăng nhập Trainer:", error.response?.data || error);

            Alert.alert(
                "Đăng nhập thất bại",
                error.response?.data?.message || "Không thể kết nối máy chủ."
            );
        } finally {
            setLoading(false);
        }
    };
    return (
        <SafeAreaView style={styles.container} edges={["top"]}>
            <StatusBar barStyle="dark-content" />
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
                {/* HEADER */}
                <View style={styles.header}>
                    <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()} >
                        <Ionicons name="chevron-back" size={22} color={C.textPrimary} />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>
                        Đăng ký dành cho huấn luyện viên
                    </Text>
                    <View style={styles.headerSpace} />
                </View>
                {/* TAB */}
                <View style={styles.tabContainer}>
                    <TouchableOpacity
                        style={[styles.tab, activeTab === "social" && styles.activeTab,]} onPress={() => setActiveTab("social")} >
                        <Text style={[styles.tabText, activeTab === "social" && styles.activeTabText,]} >
                            Truyền thông xã hội
                        </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.tab, activeTab === "email" && styles.activeTab,]} onPress={() => setActiveTab("email")} >
                        <Text style={[styles.tabText, activeTab === "email" && styles.activeTabText,]} >
                            Đăng ký bằng email
                        </Text>
                    </TouchableOpacity>
                </View>
                {activeTab === "social" && (
                    <View style={styles.content}>
                        <Text style={styles.description}>
                            Trở thành huấn luyện viên của VisionFit và cung
                            cấp dịch vụ cho khách hàng. Chia sẻ kinh nghiệm của
                            bạn, giao tiếp và giúp người dùng đạt được kết quả mỹ
                            mãn!
                        </Text>
                        {step === "code" && (
                            <>
                                <View style={styles.inputGroup}>
                                    <Text style={styles.label}>Mã PT</Text>
                                    <View style={styles.passwordContainer}>
                                        <TextInput
                                            style={styles.passwordInput}
                                            placeholder="Nhập mã PT của bạn (VD: PT000007)"
                                            placeholderTextColor={C.textLight}
                                            autoCapitalize="characters"
                                            value={ptCode}
                                            onChangeText={(value) => {
                                                setPtCode(value.toUpperCase());
                                                setCodeVerified(false);
                                            }}
                                        />

                                        {/* Mã chưa xác thực: hiện nút kiểm tra */}
                                        {ptCode.trim().length > 0 && !codeVerified && (
                                            <TouchableOpacity style={styles.arrowButton} onPress={handleCheckPTCode} disabled={checkingCode} activeOpacity={0.85} >
                                                {checkingCode ? (
                                                    <ActivityIndicator color={C.white} />
                                                ) : (
                                                    <Ionicons name="checkmark" size={wp("5.5%")} color={C.white} />
                                                )}
                                            </TouchableOpacity>
                                        )}



                                    </View>

                                    {codeVerified && (
                                        <Text style={{ color: "#16A34A", fontSize: 12, marginTop: 8, }}>
                                            <Ionicons name="checkmark-circle" size={14} />
                                            {" "}Mã PT hợp lệ
                                        </Text>
                                    )}
                                </View>

                                <TouchableOpacity>
                                    <Text style={styles.helpText}>
                                        Làm thế nào để nhận được mã giới thiệu?
                                    </Text>
                                </TouchableOpacity>

                                <TouchableOpacity style={[styles.socialButton, styles.appleButton]} >
                                    <MaterialCommunityIcons name="google" size={wp("7%")} color={C.textPrimary} />
                                    <Text style={styles.socialText}>
                                        Đăng nhập bằng Google
                                    </Text>
                                </TouchableOpacity>

                                <TouchableOpacity style={[styles.socialButton, styles.facebookButton]} >
                                    <Ionicons name="logo-facebook" size={wp("7%")} color={C.textPrimary} />
                                    <Text style={styles.socialText}>
                                        Đăng nhập bằng Facebook
                                    </Text>
                                </TouchableOpacity>
                            </>
                        )}
                        {step === "login" && (
                            <>
                                <Text style={styles.ptCodeTag}>
                                    Mã PT: {ptCode.trim().toUpperCase()}
                                </Text>

                                <View style={styles.inputGroup}>
                                    <Text style={styles.label}>Tài khoản</Text>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="Nhập tài khoản (email)"
                                        placeholderTextColor={C.textLight}
                                        keyboardType="email-address"
                                        autoCapitalize="none"
                                        value={account}
                                        onChangeText={setAccount}
                                    />
                                </View>

                                <View style={styles.inputGroup}>
                                    <Text style={styles.label}>Mật khẩu</Text>

                                    <View style={styles.passwordContainer}>
                                        <TextInput
                                            style={styles.passwordInput}
                                            placeholder="Nhập mật khẩu"
                                            placeholderTextColor={C.textLight}
                                            secureTextEntry={!showPassword}
                                            autoCapitalize="none"
                                            value={accountPass}
                                            onChangeText={setAccountPass}
                                        />
                                        <TouchableOpacity style={styles.eyeButton} onPress={() => setShowPassword(!showPassword)} >
                                            <Ionicons name={showPassword ? "eye-outline" : "eye-off-outline"} size={wp("6%")} color={C.textLight} />
                                        </TouchableOpacity>
                                    </View>
                                </View>

                                <TouchableOpacity style={styles.registerButton} onPress={handleLoginTrainer} activeOpacity={0.85} disabled={loading} >
                                    {loading ? (
                                        <ActivityIndicator color={C.white} />
                                    ) : (
                                        <Text style={styles.registerText}>
                                            ĐĂNG NHẬP
                                        </Text>
                                    )}
                                </TouchableOpacity>

                                <TouchableOpacity
                                    onPress={() => {
                                        setStep("code");
                                        setCodeVerified(false);
                                        setPtCode("");
                                        setAccount("");
                                        setAccountPass("");
                                    }}
                                >
                                    <Text style={styles.backLink}>
                                        Nhập lại mã PT
                                    </Text>
                                </TouchableOpacity>
                            </>
                        )}
                        <View style={styles.termsContainer}>
                            <Text style={styles.termsText}>
                                Bằng việc tiếp tục sử dụng Fitness Online, bạn đồng ý
                            </Text>
                            <View style={styles.termsRow}>
                                <Text style={styles.termsLink}>
                                    Thỏa thuận người dùng
                                </Text>
                                <Text style={styles.termsText}>
                                    {" "}và{" "}
                                </Text>
                                <Text style={styles.termsLink}>
                                    Chính sách bảo mật
                                </Text>
                            </View>
                        </View>
                    </View>
                )}
                {/* ================= EMAIL ================= */}
                {activeTab === "email" && (
                    <View style={styles.content}>
                        {/* EMAIL */}
                        <View style={styles.inputGroup}>
                            <Text style={styles.label}>
                                Email
                            </Text>
                            <TextInput
                                style={styles.input}
                                placeholder="Nhập địa chỉ email của bạn"
                                placeholderTextColor={C.textLight}
                                keyboardType="email-address"
                                autoCapitalize="none"
                                value={email}
                                onChangeText={setEmail}
                            />
                        </View>
                        {/* PASSWORD */}
                        <View style={styles.inputGroup}>
                            <Text style={styles.label}>
                                Mật khẩu
                            </Text>
                            <View style={styles.passwordContainer}>
                                <TextInput
                                    style={styles.passwordInput}
                                    placeholder="Nhập mật khẩu của bạn"
                                    placeholderTextColor={C.textLight}
                                    secureTextEntry={!showPassword}
                                    autoCapitalize="none"
                                    value={password}
                                    onChangeText={setPassword}
                                />
                                <TouchableOpacity style={styles.eyeButton} onPress={() => setShowPassword(!showPassword)} >
                                    <Ionicons name={showPassword ? "eye-outline" : "eye-off-outline"} size={wp("6%")} color={C.textLight} />
                                </TouchableOpacity>
                            </View>
                            {password.length > 0 && (
                                <View style={{ marginTop: 10 }}>
                                    <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6, }}>
                                        <Text style={{ fontSize: 12, color: C.textLight }}>
                                            Độ mạnh mật khẩu
                                        </Text>
                                        <Text style={{ fontSize: 12, fontWeight: "600", color: passwordStrengthColor, }}>
                                            {passwordStrengthLabel}
                                        </Text>
                                    </View>
                                    <View style={{ height: 6, backgroundColor: "#E5E7EB", borderRadius: 10, overflow: "hidden", }}>
                                        <View style={{ width: `${passwordStrength}%`, height: "100%", backgroundColor: passwordStrengthColor, borderRadius: 10, }} />
                                    </View>

                                    <View style={{ marginTop: 10 }}>
                                        {passwordCriteria.map((item, index) => (
                                            <View key={index} style={{ flexDirection: "row", alignItems: "center", marginBottom: 5, }} >
                                                <Ionicons name={item.valid ? "checkmark-circle" : "close-circle-outline"} size={15} color={item.valid ? "#16A34A" : "#9CA3AF"} />
                                                <Text style={{ marginLeft: 7, fontSize: 12, color: item.valid ? "#16A34A" : C.textLight, }}>
                                                    {item.label}
                                                </Text>
                                            </View>
                                        ))}
                                    </View>
                                </View>
                            )}
                        </View>


                        {/* NHẬP LẠI MẬT KHẨU */}
                        <View style={styles.inputGroup}>
                            <Text style={styles.label}>
                                Nhập lại mật khẩu
                            </Text>
                            <View style={styles.passwordContainer}>
                                <TextInput
                                    style={styles.passwordInput}
                                    placeholder="Nhập lại mật khẩu của bạn"
                                    placeholderTextColor={C.textLight}
                                    secureTextEntry={!showConfirmPassword}
                                    autoCapitalize="none"
                                    value={confirmPassword}
                                    onChangeText={setConfirmPassword}
                                />

                                <TouchableOpacity style={styles.eyeButton} onPress={() => setShowConfirmPassword(!showConfirmPassword)} >
                                    <Ionicons name={showConfirmPassword ? "eye-outline" : "eye-off-outline"} size={wp("6%")} color={C.textLight} />
                                </TouchableOpacity>
                            </View>
                        </View>

                        {/* TÊN */}
                        <View style={styles.inputGroup}>
                            <Text style={styles.label}>
                                Tên
                            </Text>
                            <TextInput style={styles.input} placeholder="Nhập tên của bạn" placeholderTextColor={C.textLight} value={firstName} onChangeText={setFirstName} />
                        </View>
                        <View style={styles.inputGroup}>
                            <Text style={styles.label}>
                                Họ
                            </Text>
                            <TextInput style={styles.input} placeholder="Nhập họ của bạn" placeholderTextColor={C.textLight} value={lastName} onChangeText={setLastName} />
                        </View>
                        <View style={styles.inputGroup}>
                            <Text style={styles.label}>
                                CV xin việc (PDF/DOC/DOCX)
                            </Text>

                            <TouchableOpacity style={styles.cvButton} activeOpacity={0.85} onPress={handlePickCV} >
                                <Ionicons name="document-attach-outline" size={wp("6%")} color={C.primaryDark} />
                                <Text style={styles.cvText} numberOfLines={1}>
                                    {cvFile ? cvFile.name : "Chọn file CV từ điện thoại"}
                                </Text>
                                <Ionicons name="folder-open-outline" size={wp("5.5%")} color={C.primaryDark} />
                            </TouchableOpacity>

                            {cvFile && (
                                <View style={{ flexDirection: "row", alignItems: "center", marginTop: 8, }}>
                                    <Ionicons name="checkmark-circle" size={18} color="#16A34A" />
                                    <Text style={{ flex: 1, marginLeft: 6, color: "#16A34A", fontSize: 12, }}>
                                        Đã chọn CV thành công
                                    </Text>
                                    <TouchableOpacity onPress={() => setCvFile(null)}>
                                        <Ionicons name="trash-outline" size={20} color="#DC2626" />
                                    </TouchableOpacity>
                                </View>
                            )}
                        </View>
                        <View style={styles.inputGroup}>
                            <Text style={styles.label}>
                                Mã giới thiệu (không bắt buộc)
                            </Text>
                            <TextInput style={styles.input} placeholder="Nhập mã PT người giới thiệu (nếu có)" placeholderTextColor={C.textLight} autoCapitalize="characters" value={referralCode} onChangeText={setReferralCode} />
                        </View>

                        <TouchableOpacity>
                            <Text style={styles.helpText}>
                                Làm thế nào để nhận được mã giới thiệu?
                            </Text>
                        </TouchableOpacity>

                        <TouchableOpacity style={styles.registerButton} onPress={handleRegister} activeOpacity={0.85} disabled={loading} >
                            {loading ? (
                                <ActivityIndicator color={C.white} />
                            ) : (
                                <Text style={styles.registerText}>
                                    ĐĂNG KÝ
                                </Text>
                            )}
                        </TouchableOpacity>
                        <View style={styles.termsContainer}>
                            <Text style={styles.termsText}>
                                Bằng việc tiếp tục sử dụng Fitness Online, bạn đồng ý
                            </Text>
                            <View style={styles.termsRow}>
                                <Text style={styles.termsLink}>
                                    Thỏa thuận người dùng
                                </Text>
                                <Text style={styles.termsText}>
                                    {" "}và{" "}
                                </Text>
                                <Text style={styles.termsLink}>
                                    Chính sách bảo mật
                                </Text>
                            </View>
                        </View>
                    </View>
                )}
            </ScrollView>

            {/* POPUP THÔNG BÁO ĐĂNG KÝ CHỜ DUYỆT */}
            {showSuccessModal && (
                <View style={styles.modalOverlay}>
                    <View style={styles.modalCard}>
                        <View style={styles.modalIconBox}>
                            <Ionicons name="mail-unread" size={38} color={C.primary} />
                        </View>
                        <Text style={styles.modalTitle}>Đăng Ký Thành Công!</Text>
                        <Text style={styles.modalMessage}>
                            Chúng tôi đã nhận được thông tin đăng ký của bạn. Ban quản trị VisionFit sẽ xét duyệt hồ sơ và liên hệ với bạn trong vòng 2 ngày tới qua email.
                        </Text>
                        <View style={styles.modalTipBox}>
                            <Ionicons name="information-circle-outline" size={18} color="#D97706" />
                            <Text style={styles.modalTipText}>
                                Vui lòng kiểm tra hộp thư email (kể cả mục Thư rác/Quảng cáo) để theo dõi thông báo kích hoạt tài khoản.
                            </Text>
                        </View>
                        <TouchableOpacity
                            style={styles.modalCloseBtn}
                            onPress={() => {
                                setShowSuccessModal(false);
                                navigation.navigate("Login");
                            }}
                            activeOpacity={0.85}
                        >
                            <Text style={styles.modalCloseBtnText}>VỀ TRANG ĐĂNG NHẬP</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            )}
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: C.background,
    },
    scrollContent: {
        paddingHorizontal: 16,
        paddingBottom: 32,
    },
    header: {
        flexDirection: "row",
        alignItems: "center",
        paddingTop: 8,
        paddingBottom: 16,
    },
    backButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: C.white,
        alignItems: "center",
        justifyContent: "center",
        ...SOFT_SHADOW,
    },
    headerTitle: {
        flex: 1,
        textAlign: "center",
        fontSize: 16,
        fontWeight: "700",
        color: C.textPrimary,
        paddingHorizontal: 8,
    },
    headerSpace: {
        width: 44,
    },
    tabContainer: {
        flexDirection: "row",
        backgroundColor: C.white,
        borderRadius: 26,
        padding: 5,
        gap: 4,
        ...SOFT_SHADOW,
    },
    tab: {
        flex: 1,
        height: 42,
        borderRadius: 21,
        alignItems: "center",
        justifyContent: "center",
    },
    activeTab: {
        backgroundColor: C.primary,
    },
    tabText: {
        fontSize: 13,
        fontWeight: "700",
        color: C.textMuted,
    },
    activeTabText: {
        color: C.white,
        fontWeight: "700",
    },
    content: {
        backgroundColor: C.white,
        borderRadius: 28,
        padding: 20,
        marginTop: 16,
        ...SOFT_SHADOW,
    },
    description: {
        fontSize: 14,
        lineHeight: 21,
        color: C.textSecondary,
        marginBottom: 18,
        fontWeight: '600',
    },
    inputGroup: {
        marginBottom: 14,
    },
    label: {
        fontSize: 13,
        fontWeight: "700",
        color: C.textPrimary,
        marginBottom: 8,
    },
    input: {
        height: 52,
        borderRadius: 26,
        backgroundColor: C.background,
        paddingHorizontal: 18,
        fontSize: 14,
        color: C.textPrimary,
        fontWeight: '600',
    },
    passwordContainer: {
        flexDirection: "row",
        alignItems: "center",
        height: 52,
        borderRadius: 26,
        backgroundColor: C.background,
        paddingLeft: 18,
        paddingRight: 8,
    },
    passwordInput: {
        flex: 1,
        fontSize: 14,
        color: C.textPrimary,
        fontWeight: '600',
    },
    eyeButton: {
        width: 38,
        height: 38,
        alignItems: "center",
        justifyContent: "center",
    },
    helpText: {
        fontSize: 13,
        fontWeight: "700",
        color: C.primaryDark,
        marginBottom: 20,
    },
    socialButton: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        height: 54,
        borderRadius: 999,
        marginBottom: 12,
    },
    appleButton: {
        backgroundColor: C.background,
    },
    facebookButton: {
        backgroundColor: C.primaryLight,
    },
    socialText: {
        fontSize: 14.5,
        fontWeight: "700",
        color: C.textPrimary,
    },
    arrowButton: {
        width: 38,
        height: 38,
        borderRadius: 19,
        backgroundColor: C.primary,
        alignItems: "center",
        justifyContent: "center",
    },
    ptCodeTag: {
        fontSize: 14,
        fontWeight: "800",
        color: C.primaryDark,
        marginBottom: 14,
    },
    backLink: {
        fontSize: 13,
        fontWeight: "700",
        color: C.primaryDark,
        textAlign: "center",
        marginTop: 10,
    },
    cvButton: {
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        height: 52,
        borderRadius: 26,
        backgroundColor: C.background,
        paddingHorizontal: 18,
    },
    cvText: {
        flex: 1,
        fontSize: 14,
        fontWeight: "600",
        color: C.textLight,
    },
    registerButton: {
        height: 54,
        borderRadius: 999,
        backgroundColor: C.primary,
        alignItems: "center",
        justifyContent: "center",
        marginBottom: 4,
    },
    registerText: {
        fontSize: 15,
        fontWeight: "700",
        letterSpacing: 1,
        color: C.white,
    },
    termsContainer: {
        alignItems: "center",
        marginTop: 16,
    },
    termsText: {
        fontSize: 12,
        color: C.textMuted,
        textAlign: "center",
        fontWeight: '600',
    },
    termsRow: {
        flexDirection: "row",
        marginTop: 2,
    },
    termsLink: {
        fontSize: 12,
        fontWeight: "700",
        color: C.primaryDark,
    },
    modalOverlay: {
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(0, 0, 0, 0.6)",
        justifyContent: "center",
        alignItems: "center",
        paddingHorizontal: 24,
        zIndex: 9999,
        elevation: 20,
    },
    modalCard: {
        width: "100%",
        backgroundColor: C.white,
        borderRadius: 28,
        padding: 24,
        alignItems: "center",
        elevation: 8,
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.18,
        shadowRadius: 12,
    },
    modalIconBox: {
        width: 72,
        height: 72,
        borderRadius: 36,
        backgroundColor: C.primaryLight,
        alignItems: "center",
        justifyContent: "center",
        marginBottom: 16,
    },
    modalTitle: {
        fontSize: 20,
        fontWeight: "800",
        color: C.textPrimary,
        marginBottom: 10,
        textAlign: "center",
    },
    modalMessage: {
        fontSize: 14,
        color: C.textSecondary,
        textAlign: "center",
        lineHeight: 22,
        marginBottom: 16,
    },
    modalTipBox: {
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: "#FEF3C7",
        borderRadius: 14,
        padding: 12,
        gap: 8,
        marginBottom: 20,
    },
    modalTipText: {
        flex: 1,
        fontSize: 12,
        color: "#92400E",
        lineHeight: 18,
        fontWeight: "500",
    },
    modalCloseBtn: {
        width: "100%",
        height: 50,
        borderRadius: 25,
        backgroundColor: C.primary,
        alignItems: "center",
        justifyContent: "center",
    },
    modalCloseBtnText: {
        fontSize: 14,
        fontWeight: "700",
        letterSpacing: 0.8,
        color: C.white,
    },
});

export default TrainerAuthScreen;
