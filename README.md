# CricPulse Live — Better-than-Cricbuzz Cricket Platform

Unified real-time cricket ecosystem combining:
1. **Backend API & WebSocket Server (`backend/`):** FastAPI + SQLite + WebSocket (`/ws/live/{slug}`), dynamic `SportsEvent` SSR SEO match pages (`/cricket-match/{slug}/`), and CricketData/EntitySport API adapter.
2. **Google-SEO Web Portal (`src/`, `scripts/build-site.mjs`):** Ad-free CREX/ESPNcricinfo-inspired UI with Live Win Probability, Worm & Manhattan Canvas Charts, Wagon Zones, Batter-vs-Bowler H2H Matchups, Hindi/English switch, PWA manifest, and `sitemap.xml`.
3. **Play Store Android App (`android/`):** Native Java Android WebView wrapper (`com.cricpulse.live`, SDK 35) wired to your live server endpoint + bundled offline fallback + Deep Links (`assetlinks.json`) + Share bridge + GitHub Actions APK/AAB builder.
