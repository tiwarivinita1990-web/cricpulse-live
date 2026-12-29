# CricPulse Live — Google Play Store & Custom Domain Launch Guide

## 1. लाइव Backend Server चलाना (WebSocket + Live Cricket API Proxy + Dynamic SEO)
```bash
cd backend
pip install -r requirements.txt
uvicorn server:app --host 0.0.0.0 --port 8010
```
- **API & WebSocket:**
  - `GET /api/matches` — लाइव व अपकमिंग मैच लिस्ट
  - `GET /api/matches/{slug}` — पूरा स्कोरकार्ड, Win %, H2H Matchups, Worm/Manhattan डेटा
  - `WS /ws/live/{slug}` — अल्ट्रा-फास्ट रीयल-टाइम गेंद-दर-गेंद अपडेट (<50ms)
  - `POST /api/config/provider` — अपना **CricketData.org (`CRICAPI`)** या **EntitySport** API की-सीक्रेट सुरक्षित रूप से सर्वर पर सेव करें
  - `GET /cricket-match/{slug}/` — डायनेमिक Googlebot SEO पेज (`SportsEvent` JSON-LD सहित)

## 2. Google Search (.com / .in डोमेन) पर रैंक करने के स्टेप्स
1. वेबसाइट अभी लाइव है: `https://tiwarivinita1990-web.github.io/cricpulse-live/` (या अपना `.com`/`.in` डोमेन इस पर पॉइंट करें)।
2. हर मैच पेज का URL स्ट्रक्चर `/cricket-match/{match-slug}/` व `/hi/cricket-match/{match-slug}/` है, जिसमें `SportsEvent` JSON-LD व `sitemap.xml` शामिल हैं।
3. **Google Search Console** में प्रॉपर्टी जोड़कर `sitemap.xml` सबमिट करें।

## 3. Google Play Store में `.aab` अपलोड करने के स्टेप्स
1. GitHub Actions में `Build Android APK & Play Store AAB Bundle` वर्कफ़्लो हर पुश पर तैयार `app-debug.apk` और `app-release.aab` बनाता है (या लोकल Android Studio में `android/` खोलकर Build -> Generate Signed App Bundle चुनें)।
2. **Release Keystore बनाएं:**
   ```bash
   keytool -genkey -v -keystore cricpulse-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias cricpulse
   ```
3. **Google Play Console** ($25 वन-टाइम अकाउंट) में **Create App -> Package `com.cricpulse.live`** बनाकर `app-release.aab` अपलोड करें, और Privacy Policy URL में अपनी लाइव वेबसाइट का `/privacy/` लिंक डालें।
4. अपनी `.well-known/assetlinks.json` में Play App Signing की `SHA-256` फिंगरप्रिंट अपडेट कर दें ताकि सभी क्रिकबज-स्टाइल लिंक सीधे Android ऐप में खुलें।
