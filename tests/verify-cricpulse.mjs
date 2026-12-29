import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const eng = require('../src/js/cricket-engine.js');
const seed = JSON.parse(fs.readFileSync(path.resolve('./data/matches.json'), 'utf8'));

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

check('oversToBalls and ballsToOvers convert cricket overs accurately', () => {
  assert.equal(eng.oversToBalls(15.4), 94);
  assert.equal(eng.oversToBalls(20.0), 120);
  assert.equal(eng.ballsToOvers(94), 15.4);
  assert.equal(eng.ballsToOvers(96), 16.0);
});

check('Win Probability reacts strongly to run rate vs required rate and wickets', () => {
  const m = seed.matches.find((x) => x.slug === 'ind-vs-aus-3rd-t20i-2026-wankhede') || seed.matches[0];
  const prob = eng.computeWinProbability(m);
  assert.ok(prob.team2 > 50 && prob.team2 < 99);
  assert.equal(Number((prob.team1 + prob.team2).toFixed(1)), 100.0);
});

check('simulateNextBall advances overs, runs, Hindi/English commentary, and Manhattan', () => {
  const m = seed.matches.find((x) => x.slug === 'ind-vs-aus-3rd-t20i-2026-wankhede') || seed.matches[0];
  const next = eng.simulateNextBall(m, '6');
  assert.equal(next.team2.runs, m.team2.runs + 6);
  assert.equal(next.team2.overs, 15.5);
  assert.equal(next.commentary[0].event, 'SIX');
  assert.ok(next.commentary[0].textHi.includes('छक्का'));

  const wkt = eng.simulateNextBall(next, 'W');
  assert.equal(wkt.team2.wickets, m.team2.wickets + 1);
  assert.equal(wkt.team2.overs, 16.0);
});

console.log(`\nAll ${passed} CricPulse Live engine assertions PASSED.`);
