import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const BASE_URL = (process.env.SITE_URL || 'https://tiwarivinita1990-web.github.io/cricpulse-live').replace(/\/$/, '');

const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/matches.json'), 'utf8'));

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function relRoot(relPath) {
  const depth = relPath.split('/').length - 1;
  return depth === 0 ? './' : '../'.repeat(depth);
}

function renderLayout({ outputRelPath, lang = 'en', title, description, canonicalPath, jsonLd = [], activeSlug = '', bodyHtml }) {
  const root = relRoot(outputRelPath);
  const isHi = lang === 'hi';
  const canon = `${BASE_URL}/${canonicalPath.replace(/^\/+/, '')}`;
  const enAlt = canonicalPath.startsWith('hi/') ? canonicalPath.slice(3) : canonicalPath;
  const hiAlt = canonicalPath.startsWith('hi/') ? canonicalPath : `hi/${canonicalPath}`;

  const schemaScripts = jsonLd
    .map((obj) => `<script type="application/ld+json">${JSON.stringify(obj)}</script>`)
    .join('\n  ');

  return `<!DOCTYPE html>
<html lang="${isHi ? 'hi' : 'en'}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="CricPulse Live">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${esc(canon)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="theme-color" content="#0B1220">
  <link rel="canonical" href="${esc(canon)}">
  <link rel="alternate" hreflang="en" href="${esc(`${BASE_URL}/${enAlt}`)}">
  <link rel="alternate" hreflang="hi" href="${esc(`${BASE_URL}/${hiAlt}`)}">
  <link rel="manifest" href="${root}manifest.json">
  <link rel="icon" type="image/svg+xml" href="${root}assets/icon.svg">
  <link rel="stylesheet" href="${root}assets/main.css">
  ${schemaScripts}
</head>
<body>
  <header class="topbar">
    <div class="container topbar-inner">
      <a class="brand" href="${root}${isHi ? 'hi/' : ''}">
        <span class="brand-badge">CP</span>
        <span>CricPulse Live</span>
      </a>
      <nav class="nav-pills" aria-label="Main navigation">
        <a class="pill-link" href="${root}${isHi ? 'hi/' : ''}">${isHi ? 'लाइव स्कोर' : 'Live Scores'}</a>
        <a class="pill-link" href="${root}series/ipl-2027/">${isHi ? 'IPL 2027 पॉइंट्स' : 'IPL 2027 Table'}</a>
        <a class="pill-link" href="${root}series/ind-vs-aus-t20i-2026/">IND vs AUS</a>
        <span id="cp-conn-status" class="pill-link mono" style="font-size:0.74rem;">Connecting...</span>
        <button id="cp-lang-btn" type="button" class="btn-sm">${isHi ? 'Switch to English' : 'हिंदी में देखें'}</button>
        <button id="cp-theme-btn" type="button" class="btn-sm">Theme</button>
      </nav>
    </div>
    <div class="ticker-bar">
      <div id="cp-ticker" class="container ticker-list"></div>
    </div>
  </header>

  <main class="container">
    ${bodyHtml}
  </main>

  <section id="customer-feedback-section" class="cpfb-section container" data-repo="cricpulse-live" data-project="CricPulse Live" data-api-port="8010" data-lang="${isHi ? 'hi' : 'en'}" data-theme="adaptive"></section>

  <footer class="footer">
    <div class="container" style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;">
      <div><strong>CricPulse Live</strong> — Fast, Ad-Free Cricket Scores, Win Probability, Matchups &amp; Android Play Store App.</div>
      <div style="display:flex;gap:14px;">
        <a href="${root}sitemap.xml">Sitemap</a>
        <a href="${root}privacy/">Privacy Policy</a>
        <a href="${root}manifest.json">PWA Manifest</a>
      </div>
    </div>
  </footer>

  <script>
    window.__CP_BASE__ = ${JSON.stringify(root)};
    window.__ACTIVE_MATCH_SLUG__ = ${JSON.stringify(activeSlug)};
    window.__CRICPULSE_DATA__ = ${JSON.stringify(seed)};
  </script>
  <script src="${root}assets/js/cricket-engine.js"></script>
  <script src="${root}assets/js/app.js"></script>
  <script src="${root}assets/js/feedback-widget.js" defer></script>
</body>
</html>`;
}

function buildHome({ lang = 'en', outputRelPath }) {
  const isHi = lang === 'hi';
  const matches = seed.matches;
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'CricPulse Live',
    url: `${BASE_URL}/`,
    description: 'Ad-free real-time cricket live scores, win probability, Hindi & English commentary, and player matchups.'
  };

  const preRenderedLinks = matches
    .map((m) => `<li><a href="${isHi ? '../hi/' : './'}cricket-match/${esc(m.slug)}/">${esc(isHi ? m.titleHi : m.titleEn)} — ${esc(isHi ? m.statusNoteHi : m.statusNoteEn)}</a></li>`)
    .join('');

  const bodyHtml = `
    <section class="hero">
      <div>
        <h1>${isHi ? 'तेज़, विज्ञापन-रहित लाइव क्रिकेट स्कोर और मैच सेंटर' : 'Ultra-Fast Live Cricket Scores, Win Probability &amp; Matchups'}</h1>
        <p>${isHi ? 'Cricbuzz से अधिक तेज़ और साफ़ — लाइव बॉल-बाय-बॉल कॉमेंट्री, हिंदी सपोर्ट, वॉन/मैनहट्टन चार्ट्स और Android Play Store ऐप।' : 'Cleaner and faster than legacy portals — zero betting ad clutter, instant ball-by-ball WebSocket ticks, Win % gauge &amp; CREX-style charts.'}</p>
      </div>
      <div class="nav-pills">
        <a class="pill-link btn-accent" href="#cp-server-panel">${isHi ? 'लाइव सर्वर / API सेटअप' : 'Connect Live Server / API'}</a>
      </div>
    </section>

    <div id="cp-home-grid" class="match-grid"></div>

    ${Array.isArray(seed.rssNews) && seed.rssNews.length ? `
    <section id="cp-rss-wire" class="card">
      <h2 class="card-title">${isHi ? 'सभी फ़ॉर्मैट लाइव क्रिकेट अपडेट्स (Test / ODI / T20I — Zero-Key RSS)' : 'All-Format Cricket Live Wire (Test / ODI / T20I · Free Verified RSS)'}</h2>
      <div style="display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));">
        ${seed.rssNews.map((n) => `
          <a href="${esc(n.link)}" target="_blank" rel="noopener" style="display:block;padding:12px;border-radius:10px;border:1px solid var(--border);background:var(--surface-2);color:var(--ink);text-decoration:none;">
            <div class="mono" style="font-size:0.72rem;color:var(--brand);font-weight:700;margin-bottom:4px;">${esc(n.source)}</div>
            <div style="font-size:0.9rem;font-weight:600;line-height:1.35;">${esc(n.title)}</div>
          </a>`).join('')}
      </div>
    </section>` : ''}

    <section id="cp-server-panel" class="card">
      <h2 class="card-title">${isHi ? 'सीधे अपने लाइव सर्वर व Android ऐप बैकएंड से जोड़ें' : 'Sync Website &amp; Android Play Store App with Shared Backend Server'}</h2>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
        <input id="cp-srv-url" type="url" placeholder="https://your-cricpulse-server.com (or leave blank for instant built-in mode)" style="flex:1;min-width:250px;padding:9px 12px;border-radius:8px;border:1px solid var(--border);background:var(--surface-2);color:var(--ink);">
        <button id="cp-srv-save-btn" type="button" class="btn-sm btn-primary">Connect Server</button>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:10px;">
        <select id="cp-api-provider" style="padding:8px 10px;border-radius:8px;border:1px solid var(--border);background:var(--surface-2);color:var(--ink);">
          <option value="SIMULATOR">Built-in Live Simulator (Zero Cost)</option>
          <option value="CRICAPI">CricketData.org (CricAPI Live Key)</option>
          <option value="SPORTMONKS">Sportmonks Cricket API v2.0</option>
          <option value="ENTITYSPORT">EntitySport Cricket API</option>
        </select>
        <input id="cp-api-key" type="password" placeholder="Cricket API Key (stored safely on backend)" style="flex:1;min-width:220px;padding:8px 12px;border-radius:8px;border:1px solid var(--border);background:var(--surface-2);color:var(--ink);">
        <button id="cp-api-save-btn" type="button" class="btn-sm">Save API Key on Server</button>
      </div>
      <div id="cp-api-msg" class="mono" style="font-size:0.8rem;color:var(--brand);margin-top:6px;"></div>
    </section>

    <section class="card">
      <h2 class="card-title">${isHi ? 'सीधे Google SEO मैच पेजेस' : 'Indexable Cricket Match Pages'}</h2>
      <ul style="margin:0;padding-left:20px;line-height:1.8;font-size:0.9rem;">${preRenderedLinks}</ul>
    </section>
  `;

  return renderLayout({
    outputRelPath,
    lang,
    title: isHi ? 'CricPulse Live — लाइव क्रिकेट स्कोर, हिंदी कॉमेंट्री व विन प्रोबेबिलिटी' : 'CricPulse Live — Ad-Free Live Cricket Scores, Win Probability & Matchups',
    description: isHi ? 'विज्ञापन-रहित तेज़ लाइव क्रिकेट स्कोर, बॉल-बाय-बॉल हिंदी कॉमेंट्री, और खिलाड़ी मैचअप।' : 'Fast ad-free live cricket scores, ball-by-ball commentary, win probability bar, Worm & Manhattan charts.',
    canonicalPath: isHi ? 'hi/' : '',
    jsonLd: [schema],
    bodyHtml
  });
}

function buildMatchPage(m, lang = 'en') {
  const isHi = lang === 'hi';
  const outputRelPath = `${isHi ? 'hi/' : ''}cricket-match/${m.slug}/index.html`;
  const canonicalPath = `${isHi ? 'hi/' : ''}cricket-match/${m.slug}/`;
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'SportsEvent',
    name: isHi ? m.titleHi : m.titleEn,
    sport: 'Cricket',
    eventStatus: m.status === 'UPCOMING' ? 'https://schema.org/EventScheduled' : 'https://schema.org/EventLive',
    location: { '@type': 'Place', name: isHi ? (m.venueHi || m.venue) : m.venue },
    competitor: [
      { '@type': 'SportsTeam', name: m.team1.name },
      { '@type': 'SportsTeam', name: m.team2.name }
    ],
    description: isHi ? m.statusNoteHi : m.statusNoteEn
  };

  const bodyHtml = `
    <div id="cp-match-root" class="match-layout">
      <div>
        <section class="card">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
            <div>
              <span class="badge-status badge-${esc(m.status)}">${esc(m.format)} · ${esc(m.status)}</span>
              <h1 id="cp-m-title" style="margin:8px 0 4px;font-size:1.35rem;">${esc(isHi ? m.titleHi : m.titleEn)}</h1>
              <div id="cp-m-sub" style="font-size:0.84rem;color:var(--ink-muted);">${esc(isHi ? (m.venueHi || m.venue) : m.venue)}</div>
            </div>
            <div id="cp-event-flash" class="event-flash">LIVE</div>
          </div>

          <div style="margin:14px 0;padding:12px;border-radius:10px;background:var(--surface-2);">
            <div id="cp-m-t1" class="team-row"><strong>${esc(m.team1.name)}</strong><span class="mono">${m.team1.runs}/${m.team1.wickets} (${m.team1.overs})</span></div>
            <div id="cp-m-t2" class="team-row" style="margin-top:6px;"><strong>${esc(m.team2.name)}</strong><span class="mono">${m.team2.runs}/${m.team2.wickets} (${m.team2.overs})</span></div>
            <div id="cp-m-note" class="status-note" style="margin-top:8px;">${esc(isHi ? m.statusNoteHi : m.statusNoteEn)}</div>
            <div id="cp-m-crr" class="mono" style="font-size:0.8rem;color:var(--ink-muted);margin-top:4px;">CRR: ${m.crr}</div>
          </div>

          <div id="cp-prob-box" class="prob-bar-wrap" style="margin-bottom:12px;"></div>
          <div id="cp-recent-balls" class="balls-row"></div>

          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
            <button id="cp-tick-btn" type="button" class="btn-sm btn-primary">${isHi ? 'अगली गेंद चलाएं' : 'Simulate Next Ball'}</button>
            <button id="cp-tick-6-btn" type="button" class="btn-sm">Hit SIX (6)</button>
            <button id="cp-tick-w-btn" type="button" class="btn-sm">Wicket (W)</button>
            <button id="cp-auto-btn" type="button" class="btn-sm btn-accent">${isHi ? 'ऑटो लाइव (4s)' : 'Auto Live (4s)'}</button>
          </div>
        </section>

        <div class="tabs-bar">
          <button type="button" class="tab-btn is-active" data-cp-tab="live">${isHi ? 'स्कोरकार्ड व कॉमेंट्री' : 'Live &amp; Commentary'}</button>
          <button type="button" class="tab-btn" data-cp-tab="charts">${isHi ? 'वर्म व मैनहट्टन चार्ट' : 'Worm &amp; Manhattan Charts'}</button>
          <button type="button" class="tab-btn" data-cp-tab="matchups">${isHi ? 'बनाम आंकड़े (Matchups)' : 'Batter vs Bowler Matchups'}</button>
        </div>

        <div data-cp-panel="live">
          <section class="card">
            <h2 class="card-title">${isHi ? 'बल्लेबाज़ी व गेंदबाज़ी' : 'Batting &amp; Bowling Scorecard'}</h2>
            <table class="score-table">
              <thead><tr><th>Batter</th><th class="num">R</th><th class="num">B</th><th class="num">4s</th><th class="num">6s</th><th class="num">SR</th></tr></thead>
              <tbody id="cp-bat-tbody"></tbody>
            </table>
            <table class="score-table" style="margin-top:14px;">
              <thead><tr><th>Bowler</th><th class="num">O</th><th class="num">M</th><th class="num">R</th><th class="num">W</th><th class="num">Econ</th></tr></thead>
              <tbody id="cp-bowl-tbody"></tbody>
            </table>
          </section>

          <section class="card">
            <h2 class="card-title">${isHi ? 'लाइव बॉल-बाय-बॉल कॉमेंट्री' : 'Ball-by-Ball Commentary'}</h2>
            <div id="cp-comm-list" class="comm-list"></div>
          </section>
        </div>

        <div data-cp-panel="charts" style="display:none;">
          <section class="card">
            <h2 class="card-title">Worm Run Progression (${esc(m.team1.code)} Amber vs ${esc(m.team2.code)} Emerald)</h2>
            <canvas id="cp-worm-canvas" class="chart-canvas"></canvas>
          </section>
          <section class="card">
            <h2 class="card-title">Manhattan Runs Per Over</h2>
            <canvas id="cp-manhattan-canvas" class="chart-canvas"></canvas>
          </section>
        </div>

        <div data-cp-panel="matchups" style="display:none;">
          <section class="card">
            <h2 class="card-title">${isHi ? 'प्रमुख खिलाड़ी आमने-सामने (H2H)' : 'Key Batter vs Bowler Head-to-Head'}</h2>
            <table class="score-table">
              <thead><tr><th>Duel</th><th class="num">Runs (Balls)</th><th class="num">Outs</th><th class="num">SR</th></tr></thead>
              <tbody id="cp-matchup-tbody"></tbody>
            </table>
          </section>
        </div>
      </div>

      <aside>
        <section class="card">
          <h2 class="card-title">${isHi ? 'आज कौन जीतेगा? (Live Poll)' : 'Live Fan Poll — Who Wins?'}</h2>
          <div id="cp-poll-bars" style="margin-bottom:10px;"></div>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn-sm btn-primary" style="flex:1;" data-poll-vote="team1">Vote ${esc(m.team1.code)}</button>
            <button type="button" class="btn-sm btn-accent" style="flex:1;" data-poll-vote="team2">Vote ${esc(m.team2.code)}</button>
          </div>
        </section>

        <section class="card">
          <h2 class="card-title">${isHi ? 'पिच व वैगन व्हील ज़ोन' : 'Pitch Report &amp; Scoring Zones'}</h2>
          <p style="font-size:0.86rem;color:var(--ink-muted);margin-top:0;">${esc(isHi ? (m.pitchHi || m.pitchEn) : m.pitchEn)}</p>
          <div id="cp-wagon-box"></div>
        </section>
      </aside>
    </div>
  `;

  return renderLayout({
    outputRelPath,
    lang,
    title: `${isHi ? m.titleHi : m.titleEn} | CricPulse Live`,
    description: `${isHi ? m.statusNoteHi : m.statusNoteEn} — Live scorecard, win probability, Hindi commentary, and player matchups.`,
    canonicalPath,
    activeSlug: m.slug,
    jsonLd: [schema],
    bodyHtml
  });
}

function buildSeriesPage(s) {
  const outputRelPath = `series/${s.slug}/index.html`;
  const rows = (s.pointsTable || [])
    .map((r) => `<tr><td><strong>${esc(r.teamName)} (${esc(r.team)})</strong></td><td class="num">${r.p}</td><td class="num">${r.w}</td><td class="num">${r.l}</td><td class="num">${esc(r.nrr)}</td><td class="num"><strong>${r.pts}</strong></td></tr>`)
    .join('');

  const matchCards = seed.matches
    .filter((m) => m.seriesSlug === s.slug)
    .map((m) => `<li><a href="../../cricket-match/${esc(m.slug)}/">${esc(m.titleEn)} — ${esc(m.statusNoteEn)}</a></li>`)
    .join('');

  const bodyHtml = `
    <section class="hero">
      <div>
        <h1>${esc(s.nameEn)}</h1>
        <p>${esc(s.nameHi)} · ${esc(s.format)}</p>
      </div>
    </section>
    <section class="card">
      <h2 class="card-title">Points Table &amp; Net Run Rate</h2>
      <table class="score-table">
        <thead><tr><th>Team</th><th class="num">P</th><th class="num">W</th><th class="num">L</th><th class="num">NRR</th><th class="num">Pts</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </section>
    <section class="card">
      <h2 class="card-title">Series Matches &amp; Live Links</h2>
      <ul style="margin:0;padding-left:20px;line-height:1.8;">${matchCards}</ul>
    </section>
  `;

  return renderLayout({
    outputRelPath,
    lang: 'en',
    title: `${s.nameEn} Points Table & Schedule | CricPulse Live`,
    description: `${s.nameEn} updated standings, NRR, and live scorecards.`,
    canonicalPath: `series/${s.slug}/`,
    bodyHtml
  });
}

function buildPrivacyPage() {
  const bodyHtml = `
    <section class="hero"><div><h1>Privacy Policy — CricPulse Live (Web &amp; Play Store App)</h1></div></section>
    <section class="card" style="line-height:1.7;">
      <p><strong>CricPulse Live</strong> respects your privacy. We do not sell personal data, track GPS location, or require intrusive device permissions.</p>
      <ul>
        <li><strong>Local Preferences:</strong> Theme mode, language choice (English/Hindi), favorite match pins, and optional server URLs are stored locally on your device.</li>
        <li><strong>No Financial/UPI Collection:</strong> This sports score &amp; analytics app is ad-free and strictly informational.</li>
        <li><strong>Contact:</strong> For Google Play Store privacy inquiries, contact via our official GitHub repository.</li>
      </ul>
    </section>
  `;
  return renderLayout({
    outputRelPath: 'privacy/index.html',
    lang: 'en',
    title: 'Privacy Policy — CricPulse Live',
    description: 'Privacy Policy for CricPulse Live Web Portal and Android Google Play Store App.',
    canonicalPath: 'privacy/',
    bodyHtml
  });
}

function buildSite() {
  fs.rmSync(DIST, { recursive: true, force: true });
  ensureDir(DIST);
  ensureDir(path.join(DIST, 'assets/js'));
  ensureDir(path.join(DIST, '.well-known'));

  fs.copyFileSync(path.join(ROOT, 'src/css/main.css'), path.join(DIST, 'assets/main.css'));
  fs.copyFileSync(path.join(ROOT, 'src/js/cricket-engine.js'), path.join(DIST, 'assets/js/cricket-engine.js'));
  fs.copyFileSync(path.join(ROOT, 'src/js/app.js'), path.join(DIST, 'assets/js/app.js'));
  fs.copyFileSync(path.join(ROOT, 'src/js/feedback-widget.js'), path.join(DIST, 'assets/js/feedback-widget.js'));

  const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#0B1220"/><circle cx="256" cy="256" r="165" fill="#10B981"/><text x="256" y="290" text-anchor="middle" font-family="sans-serif" font-weight="900" font-size="145" fill="#0B1220">CP</text></svg>`;
  fs.writeFileSync(path.join(DIST, 'assets/icon.svg'), iconSvg);

  fs.writeFileSync(path.join(DIST, 'index.html'), buildHome({ lang: 'en', outputRelPath: 'index.html' }));
  ensureDir(path.join(DIST, 'en'));
  fs.writeFileSync(path.join(DIST, 'en/index.html'), buildHome({ lang: 'en', outputRelPath: 'en/index.html' }));
  ensureDir(path.join(DIST, 'hi'));
  fs.writeFileSync(path.join(DIST, 'hi/index.html'), buildHome({ lang: 'hi', outputRelPath: 'hi/index.html' }));

  const urls = [`${BASE_URL}/`, `${BASE_URL}/hi/`];
  for (const m of seed.matches) {
    ensureDir(path.join(DIST, 'cricket-match', m.slug));
    fs.writeFileSync(path.join(DIST, 'cricket-match', m.slug, 'index.html'), buildMatchPage(m, 'en'));
    ensureDir(path.join(DIST, 'hi/cricket-match', m.slug));
    fs.writeFileSync(path.join(DIST, 'hi/cricket-match', m.slug, 'index.html'), buildMatchPage(m, 'hi'));
    urls.push(`${BASE_URL}/cricket-match/${m.slug}/`, `${BASE_URL}/hi/cricket-match/${m.slug}/`);
  }

  for (const s of seed.series) {
    ensureDir(path.join(DIST, 'series', s.slug));
    fs.writeFileSync(path.join(DIST, 'series', s.slug, 'index.html'), buildSeriesPage(s));
    urls.push(`${BASE_URL}/series/${s.slug}/`);
  }

  ensureDir(path.join(DIST, 'privacy'));
  fs.writeFileSync(path.join(DIST, 'privacy/index.html'), buildPrivacyPage());
  urls.push(`${BASE_URL}/privacy/`);

  // PWA Manifest, Service Worker, TWA assetlinks.json, robots & sitemap.xml
  fs.writeFileSync(
    path.join(DIST, 'manifest.json'),
    JSON.stringify(
      {
        name: 'CricPulse Live — Fast Cricket Scores',
        short_name: 'CricPulse',
        start_url: `${BASE_URL}/`,
        display: 'standalone',
        background_color: '#0B1220',
        theme_color: '#10B981',
        icons: [{ src: 'assets/icon.svg', sizes: '512x512', type: 'image/svg+xml' }]
      },
      null,
      2
    )
  );
  fs.writeFileSync(
    path.join(DIST, 'sw.js'),
    `self.addEventListener('install', () => self.skipWaiting());\nself.addEventListener('activate', () => self.clients.claim());\n`
  );
  fs.writeFileSync(
    path.join(DIST, '.well-known/assetlinks.json'),
    JSON.stringify([{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: 'com.cricpulse.live', sha256_cert_fingerprints: ['REPLACE_WITH_PLAY_APP_SIGNING_SHA256'] } }], null, 2)
  );
  fs.writeFileSync(
    path.join(DIST, 'robots.txt'),
    `User-agent: *\nAllow: /\n\nSitemap: ${BASE_URL}/sitemap.xml\n`
  );
  const today = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(
    path.join(DIST, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(u)}</loc><lastmod>${today}</lastmod></url>`).join('\n')}\n</urlset>\n`
  );

  console.log(`Built CricPulse Live (${urls.length} SEO routes + sitemap + manifest) into ${DIST}`);
}

buildSite();
