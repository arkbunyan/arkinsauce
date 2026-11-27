import { ANSWERS, ALLOWED } from './wordbank.js';

const ALLOWED_SET = { 3: new Set(ALLOWED[3]), 4: new Set(ALLOWED[4]) };

const ROWS = 6;
const EPOCH = Date.UTC(2026, 0, 1);
const STEP = { 3: 101, 4: 349 };
const LANGS = [
  ['es', 'spanish'],
  ['fr', 'french'],
  ['de', 'german'],
  ['it', 'italian'],
  ['pt', 'portuguese'],
  ['nl', 'dutch'],
  ['sv', 'swedish'],
  ['pl', 'polish'],
  ['tr', 'turkish'],
  ['ru', 'russian'],
  ['ja', 'japanese'],
  ['ko', 'korean'],
  ['zh', 'chinese'],
  ['ar', 'arabic'],
  ['hi', 'hindi'],
];

const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const RANK = { absent: 0, present: 1, correct: 2 };

const els = {
  title: document.querySelector('#title'),
  board: document.querySelector('#board'),
  message: document.querySelector('#message'),
  keyboard: document.querySelector('#keyboard'),
  mode: document.querySelector('#mode-toggle'),
  play: document.querySelector('#play-toggle'),
  next: document.querySelector('#next'),
  result: document.querySelector('#result'),
  answer: document.querySelector('#answer'),
  lang: document.querySelector('#lang'),
  translation: document.querySelector('#translation'),
  played: document.querySelector('#stat-played'),
  winrate: document.querySelector('#stat-winrate'),
  streak: document.querySelector('#stat-streak'),
  max: document.querySelector('#stat-max'),
};

// --- storage ------------------------------------------------------------
function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable — play on without history */
  }
}

// --- dates & answer -----------------------------------------------------
const pad = (n) => String(n).padStart(2, '0');

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function dayNumber(key) {
  const [y, m, d] = key.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - EPOCH) / 86400000);
}

function answerFor(mode, key) {
  const list = ANSWERS[mode];
  const n = dayNumber(key);
  return list[(((n * STEP[mode]) % list.length) + list.length) % list.length];
}

// --- game state ---------------------------------------------------------
let mode = read('fourdle:mode', 4);
if (mode !== 3 && mode !== 4) mode = 4;
let play = read('fourdle:play', 'daily');
if (play !== 'daily' && play !== 'unlimited') play = 'daily';
let lang = read('fourdle:lang', 'es');
let game;
let answer;
let current = [];
let messageSticky = false;
let messageTimer;

function gameKey() {
  return `fourdle:game:${play}:${mode}`;
}

function randomAnswer() {
  const list = ANSWERS[mode];
  return list[Math.floor(Math.random() * list.length)];
}

function newUnlimited() {
  answer = randomAnswer();
  game = { answer, guesses: [], status: 'playing' };
  current = [];
  saveGame();
}

function loadGame() {
  const saved = read(gameKey(), null);
  if (play === 'daily') {
    const today = todayKey();
    answer = answerFor(mode, today);
    game =
      saved && saved.date === today
        ? saved
        : { date: today, answer, guesses: [], status: 'playing' };
  } else if (saved && saved.answer) {
    game = saved;
    answer = saved.answer;
  } else {
    newUnlimited();
    return;
  }
  current = [];
}

function saveGame() {
  write(gameKey(), game);
}

function statsKey() {
  return `fourdle:stats:${play}:${mode}`;
}

function loadStats() {
  return read(statsKey(), {
    played: 0,
    wins: 0,
    streak: 0,
    maxStreak: 0,
    lastWinDay: null,
    dist: {},
  });
}

// --- evaluation ---------------------------------------------------------
function evaluate(guess) {
  const result = Array(guess.length).fill('absent');
  const counts = {};
  for (const ch of answer) counts[ch] = (counts[ch] || 0) + 1;
  for (let i = 0; i < guess.length; i++) {
    if (guess[i] === answer[i]) {
      result[i] = 'correct';
      counts[guess[i]] -= 1;
    }
  }
  for (let i = 0; i < guess.length; i++) {
    if (result[i] === 'correct') continue;
    const ch = guess[i];
    if (counts[ch] > 0) {
      result[i] = 'present';
      counts[ch] -= 1;
    }
  }
  return result;
}

// --- rendering ----------------------------------------------------------
function renderBoard() {
  els.board.textContent = '';
  for (let r = 0; r < ROWS; r++) {
    const row = document.createElement('div');
    row.className = 'row';
    const guess = game.guesses[r];
    const states = guess ? evaluate(guess) : null;
    const typing = !guess && r === game.guesses.length ? current : null;
    for (let c = 0; c < mode; c++) {
      const tile = document.createElement('div');
      tile.className = 'tile';
      const letter = guess ? guess[c] : typing ? typing[c] : '';
      if (letter) {
        tile.textContent = letter;
        tile.dataset.filled = 'true';
      }
      if (states) tile.dataset.state = states[c];
      row.append(tile);
    }
    els.board.append(row);
  }
}

function keyStates() {
  const best = {};
  for (const guess of game.guesses) {
    const states = evaluate(guess);
    for (let i = 0; i < guess.length; i++) {
      const ch = guess[i];
      if (!(ch in best) || RANK[states[i]] > RANK[best[ch]]) best[ch] = states[i];
    }
  }
  return best;
}

function buildKeyboard() {
  els.keyboard.textContent = '';
  const rows = KEY_ROWS.map((r) => r.split(''));
  rows[2] = ['enter', ...rows[2], 'back'];
  for (const keys of rows) {
    const krow = document.createElement('div');
    krow.className = 'krow';
    for (const key of keys) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = key.length > 1 ? 'key wide' : 'key';
      btn.textContent = key === 'back' ? '⌫' : key;
      btn.dataset.key = key;
      krow.append(btn);
    }
    els.keyboard.append(krow);
  }
}

function paintKeyboard() {
  const best = keyStates();
  for (const btn of els.keyboard.querySelectorAll('.key')) {
    const key = btn.dataset.key;
    if (key.length === 1 && best[key]) btn.dataset.state = best[key];
    else delete btn.dataset.state;
  }
}

function setMessage(text, sticky = false) {
  clearTimeout(messageTimer);
  els.message.textContent = text;
  messageSticky = sticky;
  if (text && !sticky) {
    messageTimer = setTimeout(() => {
      if (!messageSticky) els.message.textContent = '';
    }, 1400);
  }
}

// --- flow ---------------------------------------------------------------
function refresh() {
  els.title.textContent = mode === 4 ? 'fourdle' : 'triodle';
  els.mode.textContent = mode === 4 ? 'triodle' : 'fourdle';
  els.mode.setAttribute(
    'aria-label',
    mode === 4 ? 'Switch to triodle (three letters)' : 'Switch to fourdle (four letters)',
  );
  els.play.textContent = play === 'daily' ? 'unlimited' : 'daily';
  els.play.setAttribute(
    'aria-label',
    play === 'daily' ? 'Switch to unlimited play' : 'Switch to daily puzzle',
  );
  renderBoard();
  paintKeyboard();
  if (game.status === 'playing') {
    els.result.hidden = true;
    setMessage('');
  } else {
    endScreen(false);
  }
}

function submit() {
  if (game.status !== 'playing') return;
  const guess = current.join('');
  if (guess.length !== mode) return setMessage(`${mode} letters`);
  if (!ALLOWED_SET[mode].has(guess)) return setMessage('not in word list');

  game.guesses.push(guess);
  current = [];
  const won = guess === answer;
  if (won) game.status = 'won';
  else if (game.guesses.length >= ROWS) game.status = 'lost';
  saveGame();
  renderBoard();
  paintKeyboard();

  if (game.status !== 'playing') {
    recordStats(won, game.guesses.length);
    endScreen(true);
  }
}

function recordStats(won, rowCount) {
  const stats = loadStats();
  stats.played += 1;
  if (won) {
    stats.wins += 1;
    if (play === 'daily') {
      const todayNum = dayNumber(game.date);
      stats.streak = stats.lastWinDay === todayNum - 1 ? stats.streak + 1 : 1;
      stats.lastWinDay = todayNum;
    } else {
      stats.streak += 1; // consecutive wins in a row
    }
    stats.maxStreak = Math.max(stats.maxStreak, stats.streak);
    stats.dist[rowCount] = (stats.dist[rowCount] || 0) + 1;
  } else {
    stats.streak = 0;
  }
  write(statsKey(), stats);
}

function endScreen(justFinished) {
  const won = game.status === 'won';
  if (play === 'unlimited') {
    setMessage(won ? 'solved' : 'better luck next time', true);
  } else if (justFinished) {
    setMessage(won ? 'solved' : 'better luck next time', true);
  } else {
    setMessage(won ? 'solved today' : 'done for today', true);
  }
  els.next.hidden = play !== 'unlimited';
  els.answer.textContent = answer;
  const stats = loadStats();
  els.played.textContent = stats.played;
  els.winrate.textContent = stats.played
    ? Math.round((stats.wins / stats.played) * 100)
    : 0;
  els.streak.textContent = stats.streak;
  els.max.textContent = stats.maxStreak;
  els.result.hidden = false;
  translate();
}

// --- translation (MyMemory, no key, CORS-friendly) ----------------------
function translate() {
  const word = answer;
  const target = lang;
  const cacheKey = `${word}|${target}`;
  const cache = read('fourdle:tr', {});
  if (cache[cacheKey]) {
    els.translation.textContent = cache[cacheKey];
    return;
  }
  els.translation.textContent = '…';
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
    word,
  )}&langpair=en|${target}`;
  fetch(url)
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((data) => {
      const text = data?.responseData?.translatedText?.trim().toLowerCase();
      if (!text) throw new Error('empty');
      cache[cacheKey] = text;
      write('fourdle:tr', cache);
      if (lang === target && !els.result.hidden) els.translation.textContent = text;
    })
    .catch(() => {
      if (lang === target) els.translation.textContent = 'translation unavailable';
    });
}

// --- input --------------------------------------------------------------
function type(letter) {
  if (game.status !== 'playing' || current.length >= mode) return;
  current.push(letter);
  renderBoard();
}

function backspace() {
  if (game.status !== 'playing' || current.length === 0) return;
  current.pop();
  renderBoard();
}

function handleKey(key) {
  if (key === 'enter') submit();
  else if (key === 'back') backspace();
  else if (/^[a-z]$/.test(key)) type(key);
}

// --- init ---------------------------------------------------------------
function initLangs() {
  for (const [code, label] of LANGS) {
    const opt = document.createElement('option');
    opt.value = code;
    opt.textContent = label;
    els.lang.append(opt);
  }
  els.lang.value = lang;
  els.lang.addEventListener('change', () => {
    lang = els.lang.value;
    write('fourdle:lang', lang);
    translate();
  });
}

els.mode.addEventListener('click', () => {
  mode = mode === 4 ? 3 : 4;
  write('fourdle:mode', mode);
  loadGame();
  refresh();
  els.mode.blur();
});

els.play.addEventListener('click', () => {
  play = play === 'daily' ? 'unlimited' : 'daily';
  write('fourdle:play', play);
  loadGame();
  refresh();
  els.play.blur();
});

els.next.addEventListener('click', () => {
  newUnlimited();
  refresh();
  els.next.blur();
});

els.keyboard.addEventListener('click', (event) => {
  const btn = event.target.closest('.key');
  if (btn) {
    handleKey(btn.dataset.key);
    btn.blur();
  }
});

document.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  // Stop Enter/Space from "clicking" a focused button (e.g. the mode toggle).
  const active = document.activeElement;
  if ((event.key === 'Enter' || event.key === ' ') && active?.tagName === 'BUTTON') {
    event.preventDefault();
  }
  if (event.key === 'Enter') handleKey('enter');
  else if (event.key === 'Backspace') handleKey('back');
  else if (/^[a-zA-Z]$/.test(event.key)) handleKey(event.key.toLowerCase());
});

initLangs();
buildKeyboard();
loadGame();
refresh();
