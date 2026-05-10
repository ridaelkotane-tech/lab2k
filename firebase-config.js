// ============================================================
// ⚠️  أرسل لي بيانات Firebase Config وسيتم تعبئتها هنا
// ============================================================
// كيفية الحصول عليها:
// 1. افتح https://console.firebase.google.com
// 2. اختر مشروعك (أو أنشئ مشروعاً جديداً)
// 3. Project Settings → General → Your apps → Web app
// 4. انسخ الـ firebaseConfig object والصقها هنا

const firebaseConfig = {
  apiKey:            "YOUR_API_KEY",
  authDomain:        "YOUR_PROJECT_ID.firebaseapp.com",
  projectId:         "YOUR_PROJECT_ID",
  storageBucket:     "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId:             "YOUR_APP_ID"
};

export default firebaseConfig;
