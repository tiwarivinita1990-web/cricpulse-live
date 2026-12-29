(function () {
  const DATA = window.__CRICPULSE_DATA__ || { matches: [], series: [] };
  const ENG = window.CricPulseEngine;
  const CFG_KEY = 'cricpulse_server_url_v1';
  const POLL_KEY = 'cricpulse_user_votes_v1';
  const THEME_KEY = 'cricpulse_theme_v1';

  let lang = document.documentElement.lang === 'hi' ? 'hi' : 'en';
  let activeSlug = window.__ACTIVE_MATCH_SLUG__ || (DATA.matches[0] && DATA.matches[0].slug) || '';
  let matchesMap = {};
  (DATA.matches || []).forEach((m) => { matchesMap[m.slug] = JSON.parse(JSON.stringify(m)); });

  let ws = null;
  let autoTimer = null;

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getServerBase() {
    const saved = localStorage.getItem(CFG_KEY);
    if (saved) return saved.replace(/\/$/, '');
    if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
      return location.port === '4188' ? 'http://127.0.0.1:8010' : location.origin;
    }
    return '';
  }

  function setServerBadge(text, ok) {
    const el = document.getElementById('cp-conn-status');
    if (!el) return;
    el.textContent = text;
    el.style.borderColor = ok ? '#10B981' : '#F59E0B';
    el.style.color = ok ? '#10B981' : '#F59E0B';
  }

  async function syncFromServer() {
    const base = getServerBase();
    if (!base) {
      setServerBadge(lang === 'hi' ? 'इंस्टेंट लोकल इंजन सक्रिय' : 'Instant Browser Engine', false);
      return;
    }
    try {
      const r = await fetch(`${base}/api/matches`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const payload = await r.json();
      if (Array.isArray(payload.matches)) {
        payload.matches.forEach((m) => { matchesMap[m.slug] = m; });
      }
      setServerBadge(lang === 'hi' ? 'लाइव सर्वर कनेक्टेड' : `Server Sync (${payload.provider || 'LIVE'})`, true);
      renderAll();
      connectWs(activeSlug);
    } catch (_) {
      setServerBadge(lang === 'hi' ? 'ऑफ़लाइन / लोकल मोड' : 'Instant Local Fallback', false);
    }
  }

  function connectWs(slug) {
    const base = getServerBase();
    if (!base || !slug) return;
    try {
      if (ws) ws.close();
      const wsUrl = base.replace(/^http/, 'ws') + `/ws/live/${encodeURIComponent(slug)}`;
      ws = new WebSocket(wsUrl);
      ws.onopen = () => setServerBadge(lang === 'hi' ? 'रियल-टाइम WebSocket लाइव' : 'WebSocket Live (<50ms)', true);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.match && msg.match.slug) {
            matchesMap[msg.match.slug] = msg.match;
            renderAll();
          } else if (msg.poll && matchesMap[slug]) {
            matchesMap[slug].poll = msg.poll;
            renderPoll(matchesMap[slug]);
          }
        } catch (_) {}
      };
      ws.onclose = () => {};
    } catch (_) {}
  }

  function renderTicker() {
    const wrap = document.getElementById('cp-ticker');
    if (!wrap) return;
    const base = window.__CP_BASE__ || './';
    const prefix = lang === 'hi' ? 'hi/' : '';
    wrap.innerHTML = Object.values(matchesMap)
      .map((m) => {
        const isLive = m.status === 'LIVE';
        return `<a class="ticker-chip" href="${base}${prefix}cricket-match/${esc(m.slug)}/">
          ${isLive ? '<span class="dot-live"></span>' : ''}
          <strong>${esc(m.team1.code)} ${m.team1.runs}/${m.team1.wickets}</strong>
          <span>vs</span>
          <strong>${esc(m.team2.code)} ${m.team2.runs}/${m.team2.wickets}</strong>
          <span style="color:var(--ink-muted);font-size:0.75rem;">${esc(m.status)}</span>
        </a>`;
      })
      .join('');
  }

  function renderHomeCards() {
    const grid = document.getElementById('cp-home-grid');
    if (!grid) return;
    const base = window.__CP_BASE__ || './';
    const prefix = lang === 'hi' ? 'hi/' : '';
    grid.innerHTML = Object.values(matchesMap)
      .map((m) => {
        const t1 = m.team1;
        const t2 = m.team2;
        const wp = m.winProb || ENG.computeWinProbability(m);
        const note = lang === 'hi' ? (m.statusNoteHi || m.statusNoteEn) : m.statusNoteEn;
        const t1Name = lang === 'hi' ? (t1.nameHi || t1.name) : t1.name;
        const t2Name = lang === 'hi' ? (t2.nameHi || t2.name) : t2.name;
        const href = `${base}${prefix}cricket-match/${esc(m.slug)}/`;
        return `<article class="match-card">
          <div class="match-meta">
            <span>${esc(m.format)} · ${esc(lang === 'hi' ? (m.venueHi || m.venue) : m.venue)}</span>
            <span class="badge-status badge-${esc(m.status)}">${esc(m.status)}</span>
          </div>
          <div class="team-row"><span>${esc(t1Name)}</span><span class="score-val">${t1.runs}/${t1.wickets} <small style="color:var(--ink-muted);">(${t1.overs})</small></span></div>
          <div class="team-row"><span>${esc(t2Name)}</span><span class="score-val">${t2.runs}/${t2.wickets} <small style="color:var(--ink-muted);">(${t2.overs})</small></span></div>
          <div class="status-note">${esc(note)}</div>
          <div class="prob-bar-wrap">
            <div class="prob-labels"><span>${esc(t1.code)} ${wp.team1}%</span><span>${esc(t2.code)} ${wp.team2}%</span></div>
            <div class="prob-track"><div class="prob-fill-1" style="width:${wp.team1}%"></div><div class="prob-fill-2" style="width:${wp.team2}%"></div></div>
          </div>
          <div style="display:flex;gap:8px;margin-top:4px;">
            <a class="btn-sm btn-primary" href="${href}">${lang === 'hi' ? 'लाइव मैच सेंटर →' : 'Open Match Center →'}</a>
          </div>
        </article>`;
      })
      .join('');
  }

  function renderMatchDetail() {
    const root = document.getElementById('cp-match-root');
    if (!root || !activeSlug || !matchesMap[activeSlug]) return;
    const m = matchesMap[activeSlug];
    const t1 = m.team1;
    const t2 = m.team2;
    const wp = m.winProb || ENG.computeWinProbability(m);

    const elTitle = document.getElementById('cp-m-title');
    const elSub = document.getElementById('cp-m-sub');
    const elT1 = document.getElementById('cp-m-t1');
    const elT2 = document.getElementById('cp-m-t2');
    const elNote = document.getElementById('cp-m-note');
    const elCrr = document.getElementById('cp-m-crr');
    const elFlash = document.getElementById('cp-event-flash');
    const elBalls = document.getElementById('cp-recent-balls');
    const elProbBar = document.getElementById('cp-prob-box');

    if (elTitle) elTitle.textContent = lang === 'hi' ? (m.titleHi || m.titleEn) : m.titleEn;
    if (elSub) elSub.textContent = `${lang === 'hi' ? (m.venueHi || m.venue) : m.venue} · ${lang === 'hi' ? (m.tossHi || m.tossEn) : m.tossEn}`;
    if (elT1) elT1.innerHTML = `<strong>${esc(lang === 'hi' ? (t1.nameHi || t1.name) : t1.name)}</strong> <span class="mono">${t1.runs}/${t1.wickets} (${t1.overs})</span>`;
    if (elT2) elT2.innerHTML = `<strong>${esc(lang === 'hi' ? (t2.nameHi || t2.name) : t2.name)}</strong> <span class="mono">${t2.runs}/${t2.wickets} (${t2.overs})</span>`;
    if (elNote) elNote.textContent = lang === 'hi' ? (m.statusNoteHi || m.statusNoteEn) : m.statusNoteEn;
    if (elCrr) {
      const part = m.partnership ? `${m.partnership.runs} (${m.partnership.balls})` : '—';
      elCrr.textContent = `CRR: ${m.crr || 0}  •  RRR: ${m.rrr || '—'}  •  Partnership: ${part}`;
    }

    const lastBall = (m.recentBalls || [])[m.recentBalls.length - 1] || m.status;
    if (elFlash) {
      const labelMap = { '4': 'FOUR!', '6': 'SIXER!', 'W': 'WICKET!', '0': 'DOT', '1': '1 RUN', '2': '2 RUNS' };
      elFlash.textContent = labelMap[lastBall] || String(lastBall);
      elFlash.className = 'event-flash' + (lastBall === '4' ? ' is-four' : lastBall === '6' ? ' is-six' : lastBall === 'W' ? ' is-wicket' : '');
    }

    if (elBalls) {
      elBalls.innerHTML = (m.recentBalls || [])
        .map((b) => `<span class="ball-dot is-${esc(b)}">${esc(b)}</span>`)
        .join('');
    }

    if (elProbBar) {
      elProbBar.innerHTML = `
        <div class="prob-labels"><span>${esc(t1.code)} Win ${wp.team1}%</span><span>${esc(t2.code)} Win ${wp.team2}%</span></div>
        <div class="prob-track"><div class="prob-fill-1" style="width:${wp.team1}%"></div><div class="prob-fill-2" style="width:${wp.team2}%"></div></div>
      `;
    }

    const batBody = document.getElementById('cp-bat-tbody');
    if (batBody) {
      const activeRows = (m.batsmen || []).map((b) => `<tr><td><strong>${esc(b.name)}</strong>${b.onStrike ? ' ●' : ''}</td><td class="num"><strong>${b.runs}</strong></td><td class="num">${b.balls}</td><td class="num">${b.fours}</td><td class="num">${b.sixes}</td><td class="num">${b.sr}</td></tr>`);
      const outRows = (m.dismissedBatters || []).map((b) => `<tr><td>${esc(b.name)} <div style="font-size:0.75rem;color:var(--ink-muted);">${esc(b.howOut)}</div></td><td class="num">${b.runs}</td><td class="num">${b.balls}</td><td class="num">${b.fours}</td><td class="num">${b.sixes}</td><td class="num">${b.sr}</td></tr>`);
      batBody.innerHTML = activeRows.concat(outRows).join('') || '<tr><td colspan="6" style="color:var(--ink-muted);">Match has not started yet.</td></tr>';
    }

    const bowlBody = document.getElementById('cp-bowl-tbody');
    if (bowlBody) {
      bowlBody.innerHTML = (m.bowlers || [])
        .map((bw) => `<tr><td><strong>${esc(bw.name)}</strong></td><td class="num">${bw.overs}</td><td class="num">${bw.maidens}</td><td class="num">${bw.runs}</td><td class="num"><strong>${bw.wickets}</strong></td><td class="num">${bw.econ}</td></tr>`)
        .join('') || '<tr><td colspan="6" style="color:var(--ink-muted);">Pre-match preview mode.</td></tr>';
    }

    const muBody = document.getElementById('cp-matchup-tbody');
    if (muBody) {
      muBody.innerHTML = (m.matchups || [])
        .map((mu) => `<tr><td><strong>${esc(mu.batter)}</strong> vs ${esc(mu.bowler)}<div style="font-size:0.76rem;color:var(--ink-muted);">${esc(lang === 'hi' ? (mu.noteHi || mu.noteEn) : mu.noteEn)}</div></td><td class="num">${mu.runs} (${mu.balls})</td><td class="num">${mu.dismissals}</td><td class="num">${mu.sr}</td></tr>`)
        .join('') || '<tr><td colspan="4">Matchup analytics populate once innings start.</td></tr>';
    }

    const commBox = document.getElementById('cp-comm-list');
    if (commBox) {
      commBox.innerHTML = (m.commentary || [])
        .map((c) => `<div class="comm-item is-${esc(c.event)}">${esc(lang === 'hi' ? (c.textHi || c.textEn) : c.textEn)}</div>`)
        .join('');
    }

    const wagonBox = document.getElementById('cp-wagon-box');
    if (wagonBox) {
      const wz = m.wagonZones || [];
      wagonBox.innerHTML = wz.length
        ? wz.map((z) => `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);font-size:0.86rem;"><span>${esc(z.zone)}</span><span class="mono"><strong>${z.runs} runs</strong> (${z.fours}×4, ${z.sixes}×6)</span></div>`).join('')
        : '<p style="color:var(--ink-muted);font-size:0.85rem;">Shot zones appear live during innings.</p>';
    }

    renderPoll(m);
    drawCharts(m);
  }

  function renderPoll(m) {
    const box = document.getElementById('cp-poll-bars');
    if (!box || !m.poll) return;
    const v1 = Number(m.poll.team1Votes || 0);
    const v2 = Number(m.poll.team2Votes || 0);
    const tot = Math.max(1, v1 + v2);
    const p1 = Math.round((v1 / tot) * 100);
    const p2 = 100 - p1;
    box.innerHTML = `
      <div class="prob-labels"><span>${esc(m.team1.code)}: ${p1}% (${v1})</span><span>${esc(m.team2.code)}: ${p2}% (${v2})</span></div>
      <div class="prob-track"><div class="prob-fill-1" style="width:${p1}%"></div><div class="prob-fill-2" style="width:${p2}%"></div></div>
    `;
  }

  function drawCharts(m) {
    const wormCanvas = document.getElementById('cp-worm-canvas');
    if (wormCanvas && wormCanvas.getContext) {
      const ctx = wormCanvas.getContext('2d');
      const w = (wormCanvas.width = wormCanvas.clientWidth || 480);
      const h = (wormCanvas.height = 210);
      ctx.clearRect(0, 0, w, h);
      const s1 = m.wormTeam1 || [];
      const s2 = m.wormTeam2 || [];
      const maxY = Math.max(60, ...s1, ...s2);
      const maxX = Math.max(20, s1.length, s2.length);
      const pad = 28;
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad, h - pad);
      ctx.lineTo(w - 10, h - pad);
      ctx.moveTo(pad, 10);
      ctx.lineTo(pad, h - pad);
      ctx.stroke();

      function plot(series, color) {
        if (!series.length) return;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        series.forEach((val, idx) => {
          const x = pad + ((idx + 1) / maxX) * (w - pad - 14);
          const y = h - pad - (val / maxY) * (h - pad - 16);
          if (idx === 0) ctx.moveTo(pad, h - pad);
          ctx.lineTo(x, y);
        });
        ctx.stroke();
      }
      plot(s1, '#F59E0B');
      plot(s2, '#10B981');
    }

    const manCanvas = document.getElementById('cp-manhattan-canvas');
    if (manCanvas && manCanvas.getContext) {
      const ctx = manCanvas.getContext('2d');
      const w = (manCanvas.width = manCanvas.clientWidth || 480);
      const h = (manCanvas.height = 210);
      ctx.clearRect(0, 0, w, h);
      const bars = m.manhattanTeam2 || [];
      if (!bars.length) return;
      const maxBar = Math.max(18, ...bars);
      const pad = 24;
      const bw = Math.max(8, ((w - pad * 2) / Math.max(20, bars.length)) - 3);
      bars.forEach((runs, idx) => {
        const bh = (runs / maxBar) * (h - pad - 20);
        const x = pad + idx * (bw + 3);
        const y = h - pad - bh;
        ctx.fillStyle = runs >= 12 ? '#10B981' : '#38BDF8';
        ctx.fillRect(x, y, bw, bh);
      });
    }
  }

  async function triggerBall(outcome) {
    if (!activeSlug || !matchesMap[activeSlug]) return;
    const base = getServerBase();
    if (base) {
      try {
        const r = await fetch(`${base}/api/matches/${encodeURIComponent(activeSlug)}/tick`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ outcome: outcome || null })
        });
        if (r.ok) {
          matchesMap[activeSlug] = await r.json();
          renderAll();
          return;
        }
      } catch (_) {}
    }
    matchesMap[activeSlug] = ENG.simulateNextBall(matchesMap[activeSlug], outcome || undefined);
    renderAll();
  }

  function renderAll() {
    renderTicker();
    renderHomeCards();
    renderMatchDetail();
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (localStorage.getItem(THEME_KEY) === 'light') {
      document.body.classList.add('theme-light');
    }

    document.querySelectorAll('[data-cp-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-cp-tab');
        document.querySelectorAll('[data-cp-tab]').forEach((b) => b.classList.toggle('is-active', b === btn));
        document.querySelectorAll('[data-cp-panel]').forEach((p) => {
          p.style.display = p.getAttribute('data-cp-panel') === target ? 'block' : 'none';
        });
        if (target === 'charts' && matchesMap[activeSlug]) {
          setTimeout(() => drawCharts(matchesMap[activeSlug]), 40);
        }
      });
    });

    const themeBtn = document.getElementById('cp-theme-btn');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const isLight = document.body.classList.toggle('theme-light');
        localStorage.setItem(THEME_KEY, isLight ? 'light' : 'dark');
      });
    }

    document.getElementById('cp-lang-btn')?.addEventListener('click', () => {
      lang = lang === 'hi' ? 'en' : 'hi';
      document.getElementById('cp-lang-btn').textContent = lang === 'hi' ? 'Switch to English' : 'हिंदी में देखें';
      renderAll();
    });

    document.getElementById('cp-tick-btn')?.addEventListener('click', () => triggerBall(null));
    document.getElementById('cp-tick-6-btn')?.addEventListener('click', () => triggerBall('6'));
    document.getElementById('cp-tick-w-btn')?.addEventListener('click', () => triggerBall('W'));

    const autoBtn = document.getElementById('cp-auto-btn');
    if (autoBtn) {
      autoBtn.addEventListener('click', () => {
        if (autoTimer) {
          clearInterval(autoTimer);
          autoTimer = null;
          autoBtn.textContent = lang === 'hi' ? 'ऑटो लाइव (4s)' : 'Auto Live (4s)';
          autoBtn.classList.remove('btn-primary');
        } else {
          autoTimer = setInterval(() => triggerBall(null), 4000);
          autoBtn.textContent = lang === 'hi' ? 'ऑटो बंद करें' : 'Stop Auto-Stream';
          autoBtn.classList.add('btn-primary');
        }
      });
    }

    document.querySelectorAll('[data-poll-vote]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const choice = btn.getAttribute('data-poll-vote');
        const m = matchesMap[activeSlug];
        if (!m || !m.poll) return;
        const base = getServerBase();
        if (base) {
          try {
            const r = await fetch(`${base}/api/matches/${encodeURIComponent(activeSlug)}/vote`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ choice })
            });
            if (r.ok) {
              const d = await r.json();
              m.poll = d.poll;
              renderPoll(m);
              return;
            }
          } catch (_) {}
        }
        if (choice === 'team1') m.poll.team1Votes += 1;
        else m.poll.team2Votes += 1;
        localStorage.setItem(`${POLL_KEY}_${activeSlug}`, choice);
        renderPoll(m);
      });
    });

    const srvSaveBtn = document.getElementById('cp-srv-save-btn');
    const srvUrlIn = document.getElementById('cp-srv-url');
    if (srvUrlIn) srvUrlIn.value = localStorage.getItem(CFG_KEY) || '';
    if (srvSaveBtn && srvUrlIn) {
      srvSaveBtn.addEventListener('click', () => {
        const val = srvUrlIn.value.trim().replace(/\/$/, '');
        if (val) localStorage.setItem(CFG_KEY, val);
        else localStorage.removeItem(CFG_KEY);
        syncFromServer();
      });
    }

    const apiSaveBtn = document.getElementById('cp-api-save-btn');
    if (apiSaveBtn) {
      apiSaveBtn.addEventListener('click', async () => {
        const base = getServerBase();
        const msgEl = document.getElementById('cp-api-msg');
        if (!base) {
          if (msgEl) msgEl.textContent = 'Connect your CricPulse Backend Server URL first to save API keys securely server-side.';
          return;
        }
        try {
          const r = await fetch(`${base}/api/config/provider`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              provider: document.getElementById('cp-api-provider')?.value || 'SIMULATOR',
              apiKey: document.getElementById('cp-api-key')?.value || ''
            })
          });
          const res = await r.json();
          if (msgEl) msgEl.textContent = `Saved ${res.provider} cleanly on server! Live feed synced.`;
          syncFromServer();
        } catch (err) {
          if (msgEl) msgEl.textContent = `Server config error: ${err.message}`;
        }
      });
    }

    renderAll();
    syncFromServer();
  });
})();
