(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CricPulseEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  function oversToBalls(overs) {
    const whole = Math.floor(Number(overs) || 0);
    const balls = Math.round(((Number(overs) || 0) - whole) * 10);
    return whole * 6 + Math.min(5, Math.max(0, balls));
  }

  function ballsToOvers(balls) {
    const b = Math.max(0, Math.floor(balls));
    return Number(((Math.floor(b / 6)) + ((b % 6) / 10)).toFixed(1));
  }

  function computeWinProbability(match) {
    if (!match || match.status === 'RESULT') {
      return match?.winProb || { team1: 0, team2: 100 };
    }
    const limitOvers = Number(match.chaseOversLimit) || 20;
    const target = Number(match.target) || 0;
    const t1 = match.team1;
    const t2 = match.team2;

    if (target > 0 && oversToBalls(t2.overs) > 0) {
      const bowled = oversToBalls(t2.overs);
      const total = limitOvers * 6;
      const rem = Math.max(0, total - bowled);
      const need = Math.max(0, target - Number(t2.runs));
      const wkts = Number(t2.wickets);
      if (need === 0) return { team1: 0, team2: 100 };
      if (wkts >= 10 || rem === 0) return { team1: 100, team2: 0 };

      const crr = bowled > 0 ? (t2.runs * 6) / bowled : 8.0;
      const rrr = (need * 6) / rem;
      const hand = 10 - wkts;
      const z = 0.45 * (crr - rrr) + 0.34 * (hand - 5) + (need <= rem ? 1.2 : -0.25 * ((need - rem) / 6));
      const clamped = Math.max(-10, Math.min(10, z));
      const probT2 = Number(Math.min(99, Math.max(1, 100 / (1 + Math.exp(-clamped)))).toFixed(1));
      return { team1: Number((100 - probT2).toFixed(1)), team2: probT2 };
    }

    const bowled1 = oversToBalls(t1.overs);
    if (bowled1 === 0) return { team1: 50, team2: 50 };
    const crr1 = (t1.runs * 6) / bowled1;
    const par = limitOvers === 20 ? 8.6 : 5.8;
    const z1 = Math.max(-8, Math.min(8, 0.42 * (crr1 - par) - 0.25 * (t1.wickets - bowled1 / 24)));
    const probT1 = Number(Math.min(95, Math.max(5, 100 / (1 + Math.exp(-z1)))).toFixed(1));
    return { team1: probT1, team2: Number((100 - probT1).toFixed(1)) };
  }

  function simulateNextBall(match, forcedOutcome) {
    const m = JSON.parse(JSON.stringify(match));
    if (m.status !== 'LIVE') return m;

    const isChase = Number(m.target) > 0 && oversToBalls(m.team2.overs) > 0;
    const batting = isChase ? m.team2 : m.team1;
    const limitBalls = (Number(m.chaseOversLimit) || 20) * 6;
    let curBalls = oversToBalls(batting.overs);

    if (curBalls >= limitBalls || batting.wickets >= 10) {
      m.status = 'RESULT';
      return m;
    }

    const pool = ['0', '1', '1', '2', '4', '6', '1', 'W', '0', '4'];
    const outcome = ['0', '1', '2', '4', '6', 'W'].includes(forcedOutcome)
      ? forcedOutcome
      : pool[Math.floor(Math.random() * pool.length)];
    const runsAdded = outcome === 'W' ? 0 : Number(outcome);

    curBalls += 1;
    batting.overs = ballsToOvers(curBalls);
    batting.runs = Number(batting.runs) + runsAdded;
    if (outcome === 'W') batting.wickets = Math.min(10, Number(batting.wickets) + 1);

    const batters = m.batsmen || [];
    const striker = batters.find((b) => b.onStrike) || batters[0];
    if (striker) {
      striker.balls += 1;
      striker.runs += runsAdded;
      if (outcome === '4') striker.fours += 1;
      if (outcome === '6') striker.sixes += 1;
      striker.sr = Number(((striker.runs * 100) / Math.max(1, striker.balls)).toFixed(2));
      if (runsAdded % 2 === 1 && batters.length > 1) {
        batters.forEach((b) => { b.onStrike = !b.onStrike; });
      }
    }

    const bowler = (m.bowlers || [])[0];
    if (bowler) {
      const bBalls = oversToBalls(bowler.overs) + 1;
      bowler.overs = ballsToOvers(bBalls);
      bowler.runs += runsAdded;
      if (outcome === 'W') bowler.wickets += 1;
      bowler.econ = Number(((bowler.runs * 6) / Math.max(1, bBalls)).toFixed(2));
    }

    m.crr = Number(((batting.runs * 6) / Math.max(1, curBalls)).toFixed(2));
    const overIdx = Math.floor((curBalls - 1) / 6);
    m.manhattanTeam2 = m.manhattanTeam2 || [];
    while (m.manhattanTeam2.length <= overIdx) m.manhattanTeam2.push(0);
    m.manhattanTeam2[overIdx] += runsAdded;

    const wormKey = isChase ? 'wormTeam2' : 'wormTeam1';
    m[wormKey] = m[wormKey] || [];
    while (m[wormKey].length <= overIdx) m[wormKey].push(batting.runs);
    m[wormKey][overIdx] = batting.runs;

    m.recentBalls = (m.recentBalls || []).concat([outcome]).slice(-12);
    const overLabel = batting.overs.toFixed(1);
    const bName = striker ? striker.name.replace('*', '') : 'Batter';
    const bwName = bowler ? bowler.name.replace('*', '') : 'Bowler';

    const copy = {
      '6': [`CLEAN HIT! ${bName} deposits ${bwName} over the ropes for SIX!`, `${overLabel}: शानदार छक्का! ${bName} ने ${bwName} की गेंद को दर्शकों में भेजा!`, 'SIX'],
      '4': [`CRACKING FOUR! ${bName} threads the off-side gap off ${bwName}.`, `${overLabel}: चौका! ${bName} ने ${bwName} पर गैप ढूँढकर 4 रन बटोरे!`, 'FOUR'],
      'W': [`OUT! Sharp breakthrough from ${bwName} — sends ${bName} packing!`, `${overLabel}: आउट! ${bwName} को बड़ी सफलता — ${bName} पवेलियन लौटे!`, 'W'],
      '2': [`Quick brace by ${bName}, aggressive running.`, `${overLabel}: तेज़ दौड़ से ${bName} के 2 रन।`, '2'],
      '1': [`Worked cleanly to square leg for a single.`, `${overLabel}: सिंगल के साथ स्ट्राइक बदली।`, '1'],
      '0': [`Tight line by ${bwName}, dot ball.`, `${overLabel}: सटीक गेंद, कोई रन नहीं।`, '0']
    };
    const [enTxt, hiTxt, ev] = copy[outcome];
    m.commentary = [{ over: overLabel, runs: runsAdded, event: ev, textEn: `${overLabel}: ${enTxt}`, textHi: hiTxt }, ...(m.commentary || [])].slice(0, 25);

    m.winProb = computeWinProbability(m);
    if (isChase) {
      const remRuns = Math.max(0, Number(m.target) - Number(batting.runs));
      const remBalls = Math.max(0, limitBalls - curBalls);
      m.rrr = remBalls > 0 ? Number(((remRuns * 6) / remBalls).toFixed(2)) : 0;
      if (remRuns === 0) {
        m.status = 'RESULT';
        m.statusNoteEn = `${batting.name} won by ${10 - batting.wickets} wickets!`;
        m.statusNoteHi = `${batting.nameHi} ने ${10 - batting.wickets} विकेट से जीत दर्ज की!`;
      } else if (remBalls === 0 || batting.wickets >= 10) {
        m.status = 'RESULT';
        const margin = remRuns - 1;
        m.statusNoteEn = margin > 0 ? `${m.team1.name} won by ${margin} runs!` : 'Match Tied!';
        m.statusNoteHi = margin > 0 ? `${m.team1.nameHi} ${margin} रन से जीती!` : 'मैच टाई!';
      } else {
        m.statusNoteEn = `${batting.name} need ${remRuns} runs in ${remBalls} balls`;
        m.statusNoteHi = `${batting.nameHi} को ${remBalls} गेंदों में ${remRuns} रन चाहिए`;
      }
    }
    return m;
  }

  return {
    oversToBalls,
    ballsToOvers,
    computeWinProbability,
    simulateNextBall
  };
});
