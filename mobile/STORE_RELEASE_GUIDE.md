# CrossTeam Clash — Store Build & Release Guide (Windows 11 + EAS)

Bu rehber, **Windows 11** bilgisayarından **Mac gerekmeden** hem Android (`.apk` / `.aab`) hem iOS (`.ipa`) paketleri üretip Google Play ve App Store'a çıkman için gereken tüm adımları özetler.

---

## 1. Ücretsiz İlk Android Test `.apk` Derlemesi (Hemen Deneyebilirsin)
Expo'nun bulut servisi (EAS) her ay ücretsiz derleme kotası verir:

```bash
cd mobile
npx eas-cli login
npx eas-cli build:configure
npx eas-cli build -p android --profile preview
```

- 5–10 dakika içinde bulutta `.apk` dosyan derlenir ve terminalde bir indirme linki + QR kod çıkar.
- Bu `.apk`'yı bir Android telefona veya Windows'taki **Android Studio Emulator**'a sürükleyip bırakarak **Google Test Reklamları + Native Google Girişi** ile canlı test edebilirsin.
- **Not:** Expo Go'da geliştirme yapmaya devam edebilirsin; native modüller Expo Go'da otomatik olarak güvenli yedek (fallback) moda geçer ve uygulama çökmez.

---

## 2. Gerçek Google AdMob Reklamlarını Bağlama (Mağaza Öncesi)
Geliştirme modunda (`__DEV__`) uygulama her zaman Google'ın resmi **Test ID**'lerini kullanır (hesabın banlanmaması için). Yayına çıkmadan önce:

1. [Google AdMob](https://admob.google.com) hesabı aç ve iOS + Android için 2 uygulama ekle.
2. `mobile/app.json` içindeki `react-native-google-mobile-ads` eklentisinde `androidAppId` ve `iosAppId` değerlerini kendi AdMob App ID'lerinle değiştir.
3. Banner / Interstitial / Rewarded Ad Unit ID'lerini oluşturup EAS environment variables (`eas env:create` veya `eas.json` production env) içine ekle:
   - `EXPO_PUBLIC_ADMOB_BANNER_ANDROID` / `EXPO_PUBLIC_ADMOB_BANNER_IOS`
   - `EXPO_PUBLIC_ADMOB_INTERSTITIAL_ANDROID` / `EXPO_PUBLIC_ADMOB_INTERSTITIAL_IOS`
   - `EXPO_PUBLIC_ADMOB_REWARDED_ANDROID` / `EXPO_PUBLIC_ADMOB_REWARDED_IOS`
4. `public/app-ads.txt` dosyasındaki `# google.com, pub-...` satırına kendi AdMob Publisher ID'ni yazıp deploy et (`https://crossteam-clash.onrender.com/app-ads.txt` üzerinden otomatik servis edilir).

---

## 3. Google Sign-In & Sign in with Apple Ayarları
- **Backend (Render Environment Variables):**
  - `GOOGLE_CLIENT_ID`: Web Client ID (zaten mevcut). Gerekirse virgülle ayırarak veya `GOOGLE_IOS_CLIENT_ID` / `GOOGLE_ANDROID_CLIENT_ID` olarak mobil Client ID'leri ekle.
  - `APPLE_CLIENT_ID`: Varsayılan olarak `com.crossteamclash.app` kabul eder (iOS Bundle ID).
- **Mobile (EAS Env):**
  - `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`: Backend ile aynı Web OAuth Client ID.
  - `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`: Google Cloud Console'da oluşturacağın iOS OAuth Client ID (`com.crossteamclash.app`).
- **Apple Developer Portal:** `com.crossteamclash.app` App ID'si için **"Sign in with Apple"** özelliğini aktif et (App Store Guideline 4.8 gereği Google Girişi varsa Apple Girişi zorunludur).

---

## 4. Mağazalara Gönderim (Production)
- **Google Play (`$25` tek seferlik):**
  1. `npx eas-cli build -p android --profile production` (`.aab` üretir)
  2. Google Play Console'da yeni bireysel geliştirici hesapları için **12 test kullanıcısı × 14 gün kapalı test (Closed Testing)** tamamlandıktan sonra Production'a gönderilir.
- **Apple App Store (`$99`/yıl):**
  1. `npx eas-cli build -p ios --profile production` (bulutta Mac üzerinde `.ipa` üretir)
  2. `npx eas-cli submit -p ios --latest` ile App Store Connect'e doğrudan yüklenir.
  3. İnceleme öncesi backend'i cold-start olmayan bir sunucu planına geçir ve Apple Review ekibi için bir test hesabı sağla.

---

## 5. Domain + Zoho Mail Free + Resend/Brevo E-posta Kurulumu (`$0/ay`)

Domain aldıktan sonra (örn. `crossteamclash.com`):

### A) `support@crossteamclash.com` Gelen Kutusu (Zoho Mail Forever Free)
1. [Zoho Mail](https://www.zoho.com/mail/) → **Forever Free Plan** (5 kullanıcıya kadar ücretsiz) seçip domainini ekle.
2. Zoho'nun verdiği **TXT doğrulama** kaydını ve **MX** kayıtlarını domain DNS paneline (Cloudflare / Porkbun) yapıştır.
3. `support@crossteamclash.com` hesabını aç → Zoho Web / Mobil uygulamasından kullanıcı ve App Store / Google Play maillerini yönet.

### B) Otomatik OTP / Şifre Sıfırlama Gönderimi (Resend veya Brevo — HTTPS Port 443)
Backend (`db/authRoutes.js`) hem **Resend** hem **Brevo** API'sini yerleşik olarak destekler (Render SMTP engeline takılmaz!):
1. **Resend** (aylık 3.000 ücretsiz mail) veya **Brevo** (günde 300 ücretsiz mail) hesabı aç ve domainini ekle (verilen `SPF` + `DKIM` + `DMARC` DNS kayıtlarını yapıştır).
2. Render → **Environment Variables** içine şunları ekle:
   - **Resend kullanıyorsan:** `RESEND_API_KEY=re_...`
   - **Brevo kullanıyorsan:** `BREVO_API_KEY=xkeysib-...`
   - **Gönderen adresi:** `EMAIL_FROM=CrossTeam Clash <noreply@crossteamclash.com>`
   - **Yasal sayfalar iletişim adresi:** `SUPPORT_EMAIL=support@crossteamclash.com`
3. Render'a custom domainini (`crossteamclash.com`) bağlayıp `ALLOWED_ORIGINS=https://crossteamclash.com,https://www.crossteamclash.com` ekle. Mağaza formlarında Privacy Policy olarak **`https://crossteamclash.com/privacy`** URL'sini ver.

