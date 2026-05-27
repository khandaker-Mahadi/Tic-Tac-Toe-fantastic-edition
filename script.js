'use strict';

// ============== CONFIG ==============
const WIN_PATTERNS = [
  [0,1,2],[3,4,5],[6,7,8],
  [0,3,6],[1,4,7],[2,5,8],
  [0,4,8],[2,4,6]
];

const CONFETTI_COLORS = ['#00f5ff','#7c3aed','#f472b6','#3b82f6','#ffffff','#fbbf24'];
const WIN_LINE_MAP = {
  '0,1,2': { x1:8, y1:50, x2:292, y2:50 },
  '3,4,5': { x1:8, y1:150, x2:292, y2:150 },
  '6,7,8': { x1:8, y1:250, x2:292, y2:250 },
  '0,3,6': { x1:50, y1:8, x2:50, y2:292 },
  '1,4,7': { x1:150, y1:8, x2:150, y2:292 },
  '2,5,8': { x1:250, y1:8, x2:250, y2:292 },
  '0,4,8': { x1:8, y1:8, x2:292, y2:292 },
  '2,4,6': { x1:292, y1:8, x2:8, y2:292 }
};

// ============== STATE ==============
const state = {
  mode: null,
  difficulty: null,
  board: Array(9).fill(null),
  currentPlayer: 'X',
  winner: null,
  winningCells: null,
  isDraw: false,
  gameOver: false,
  isThinking: false,
  soundEnabled: localStorage.getItem('ttt-sound') !== 'off',
  moveCount: 0,
  scores: { X: 0, O: 0, draws: 0 },
  confirmCallback: null,
  generation: 0,
};

// ============== DOM CACHE ==============
const $ = (s, p = document) => p.querySelector(s);
const $$ = (s, p = document) => [...p.querySelectorAll(s)];

const dom = {};

function cacheDom() {
  dom.app = $('#app');
  dom.loader = $('#loader');
  dom.screenLanding = $('#screen-landing');
  dom.screenDifficulty = $('#screen-difficulty');
  dom.screenGame = $('#screen-game');
  dom.board = $('#board');
  dom.boardContainer = $('.board-container');
  dom.turnBadge = $('#turnBadge');
  dom.turnText = $('#turnText');
  dom.infoText = $('#infoText');
  dom.scoreX = $('#scoreX');
  dom.scoreO = $('#scoreO');
  dom.scoreDraw = $('#scoreDraw');
  dom.scoreOLabel = $('#scoreOLabel');
  dom.winLineSvg = $('#winLineSvg');
  dom.winLinePath = $('#winLinePath');
  dom.modalBackdrop = $('#modalBackdrop');
  dom.resultModal = $('#resultModal');
  dom.resultIcon = $('#resultIcon');
  dom.resultTitle = $('#resultTitle');
  dom.resultSubtitle = $('#resultSubtitle');
  dom.confirmBackdrop = $('#confirmBackdrop');
  dom.confirmText = $('#confirmText');
  dom.soundToggle = $('#soundToggle');
  dom.confettiCanvas = $('#confettiCanvas');
  dom.soundOnIcon = $('.sound-on-icon');
  dom.soundOffIcon = $('.sound-off-icon');
}

// ============== LOCAL STORAGE ==============
function loadScores() {
  try {
    const data = localStorage.getItem('ttt-scores');
    if (data) return JSON.parse(data);
  } catch (_) {}
  return { X: 0, O: 0, draws: 0 };
}

function saveScores() {
  try {
    localStorage.setItem('ttt-scores', JSON.stringify(state.scores));
  } catch (_) {}
}

function updateScoreDisplay() {
  dom.scoreX.textContent = state.scores.X;
  dom.scoreO.textContent = state.scores.O;
  dom.scoreDraw.textContent = state.scores.draws;
}

// ============== SOUND ENGINE ==============
let audioCtx = null;

function getAudioCtx() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

function playTone(freq, dur, type = 'sine', vol = 0.15) {
  if (!state.soundEnabled) return;
  try {
    const ctx = getAudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + dur);
  } catch (_) {}
}

function playClick() { playTone(660, 0.08, 'sine', 0.12); }

function playWin() {
  if (!state.soundEnabled) return;
  const notes = [523, 659, 784, 1047];
  notes.forEach((n, i) => setTimeout(() => playTone(n, 0.2, 'sine', 0.12), i * 120));
}

function playDraw() {
  playTone(350, 0.25, 'triangle', 0.1);
  setTimeout(() => playTone(300, 0.35, 'triangle', 0.08), 250);
}

function playError() {
  playTone(150, 0.12, 'sawtooth', 0.06);
}

function toggleSound() {
  state.soundEnabled = !state.soundEnabled;
  localStorage.setItem('ttt-sound', state.soundEnabled ? 'on' : 'off');
  dom.soundOnIcon.style.display = state.soundEnabled ? '' : 'none';
  dom.soundOffIcon.style.display = state.soundEnabled ? 'none' : '';
  if (state.soundEnabled) playClick();
}

// ============== SCREEN MANAGEMENT ==============
let currentScreen = 'landing';

function showScreen(name) {
  $$('.screen').forEach(s => s.classList.remove('active'));
  const target = $(`[data-screen="${name}"]`);
  if (target) {
    target.classList.add('active');
    target.style.animation = 'none';
    void target.offsetHeight;
    target.style.animation = '';
  }
  currentScreen = name;
}

// ============== GAME LOGIC ==============
function checkWinner(board) {
  for (const p of WIN_PATTERNS) {
    const [a, b, c] = p;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], cells: p };
    }
  }
  return null;
}

function makeMove(index) {
  if (state.gameOver || state.isThinking) return false;
  if (state.board[index] !== null) {
    const cell = dom.board.children[index];
    if (cell) {
      cell.classList.remove('shake');
      void cell.offsetHeight;
      cell.classList.add('shake');
    }
    playError();
    return false;
  }

  state.board[index] = state.currentPlayer;
  state.moveCount++;
  playClick();
  renderBoard();

  const result = checkWinner(state.board);
  if (result) {
    state.winner = result.winner;
    state.winningCells = result.cells;
    state.gameOver = true;
    handleWin(result.winner, result.cells);
    return true;
  }

  if (state.moveCount >= 9) {
    state.isDraw = true;
    state.gameOver = true;
    handleDraw();
    return true;
  }

  state.currentPlayer = state.currentPlayer === 'X' ? 'O' : 'X';
  updateTurnDisplay();
  updateInfoText();

  if (state.mode === 'robot' && state.currentPlayer === 'O' && !state.gameOver) {
    triggerAI();
  }

  return true;
}

function handleWin(player, cells) {
  state.scores[player]++;
  saveScores();
  updateScoreDisplay();
  highlightWinCells(cells);
  showWinLine(cells);
  playWin();
  startConfetti();

  setTimeout(() => {
    if (player === 'X') {
      showResult('X Wins!', 'Player X takes the victory', 'X');
    } else {
      const who = state.mode === 'robot' ? 'Robot Wins!' : 'O Wins!';
      const sub = state.mode === 'robot' ? 'The AI outplayed you' : 'Player O takes the victory';
      showResult(who, sub, 'O');
    }
  }, 800);
}

function handleDraw() {
  state.scores.draws++;
  saveScores();
  updateScoreDisplay();
  playDraw();

  setTimeout(() => {
    showResult("It's a Draw!", 'No winner this time', '—');
  }, 600);
}

// ============== BOARD RENDERING ==============
function renderBoard() {
  const cells = dom.board.children;
  for (let i = 0; i < 9; i++) {
    const cell = cells[i];
    const val = state.board[i];
    cell.innerHTML = '';
    cell.classList.remove('taken', 'win-cell', 'shake');
    cell.dataset.index = i;

    if (val) {
      cell.classList.add('taken');
      const mark = document.createElement('div');
      mark.className = `mark mark-${val.toLowerCase()}`;
      if (val === 'X') {
        mark.innerHTML = `<svg class="mark-svg" viewBox="0 0 100 100"><line x1="18" y1="18" x2="82" y2="82" stroke="currentColor" stroke-width="10" stroke-linecap="round"/><line x1="82" y1="18" x2="18" y2="82" stroke="currentColor" stroke-width="10" stroke-linecap="round"/></svg>`;
      } else {
        mark.innerHTML = `<svg class="mark-svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="32" fill="none" stroke="currentColor" stroke-width="10" stroke-linecap="round"/></svg>`;
      }
      cell.appendChild(mark);
    }
  }

  if (state.gameOver) {
    for (const cell of cells) cell.classList.add('game-over');
    if (state.winningCells) highlightWinCells(state.winningCells);
  }
}

function highlightWinCells(cells) {
  const boardCells = dom.board.children;
  cells.forEach(i => boardCells[i].classList.add('win-cell'));
}

function createBoard() {
  dom.board.innerHTML = '';
  for (let i = 0; i < 9; i++) {
    const cell = document.createElement('button');
    cell.className = 'cell';
    cell.dataset.index = i;
    cell.setAttribute('aria-label', `Cell ${i + 1}`);
    dom.board.appendChild(cell);
  }
}

// ============== TURN & INFO DISPLAY ==============
function updateTurnDisplay() {
  if (state.gameOver) return;
  dom.turnBadge.className = 'turn-badge';
  if (state.currentPlayer === 'X') {
    dom.turnBadge.classList.add('x-turn');
    dom.turnText.textContent = "X's Turn";
  } else {
    if (state.mode === 'robot') {
      dom.turnBadge.classList.add('thinking');
      dom.turnText.textContent = 'AI Thinking...';
    } else {
      dom.turnBadge.classList.add('o-turn');
      dom.turnText.textContent = "O's Turn";
    }
  }
}

function updateInfoText() {
  if (state.gameOver) return;
  if (state.currentPlayer === 'X') {
    dom.infoText.textContent = "Player X's turn";
  } else {
    dom.infoText.textContent = state.mode === 'robot' ? "Robot is thinking..." : "Player O's turn";
  }
}

// ============== WIN LINE ==============
function showWinLine(cells) {
  const key = [...cells].sort((a,b)=>a-b).join(',');
  const coords = WIN_LINE_MAP[key];
  if (!coords) return;

  const { x1, y1, x2, y2 } = coords;
  dom.winLinePath.setAttribute('x1', x1);
  dom.winLinePath.setAttribute('y1', y1);
  dom.winLinePath.setAttribute('x2', x2);
  dom.winLinePath.setAttribute('y2', y2);

  const length = Math.sqrt((x2-x1)**2 + (y2-y1)**2);
  dom.winLinePath.style.setProperty('--line-length', length);
  dom.winLineSvg.style.display = 'block';
  dom.winLineSvg.classList.remove('show');
  void dom.winLineSvg.offsetHeight;
  dom.winLineSvg.classList.add('show');

  const isPink = cells.some(i => state.board[i] === 'O');
  dom.winLinePath.style.stroke = isPink ? 'var(--neon-pink)' : 'var(--neon-cyan)';
}

function hideWinLine() {
  dom.winLineSvg.style.display = 'none';
  dom.winLineSvg.classList.remove('show');
}

// ============== AI ==============
function triggerAI() {
  if (state.isThinking || state.gameOver) return;
  state.isThinking = true;
  dom.board.classList.add('thinking');

  const delay = 400 + Math.random() * 400;
  const gen = state.generation;

  setTimeout(() => {
    if (state.gameOver || gen !== state.generation) {
      state.isThinking = false;
      dom.board.classList.remove('thinking');
      return;
    }

    let move = -1;
    switch (state.difficulty) {
      case 'easy': move = easyMove(); break;
      case 'medium': move = mediumMove(); break;
      case 'hard': move = hardMove(); break;
    }

    state.isThinking = false;
    dom.board.classList.remove('thinking');

    if (move >= 0) {
      makeMove(move);
    }
  }, delay);
}

function easyMove() {
  const empty = state.board.map((v, i) => v === null ? i : null).filter(v => v !== null);
  if (empty.length === 0) return -1;
  return empty[Math.floor(Math.random() * empty.length)];
}

function mediumMove() {
  const b = state.board;

  for (let i = 0; i < 9; i++) {
    if (b[i] === null) {
      b[i] = 'O';
      if (checkWinner(b)) { b[i] = null; return i; }
      b[i] = null;
    }
  }

  for (let i = 0; i < 9; i++) {
    if (b[i] === null) {
      b[i] = 'X';
      if (checkWinner(b)) { b[i] = null; return i; }
      b[i] = null;
    }
  }

  if (b[4] === null) return 4;

  const corners = [0, 2, 6, 8];
  for (const c of corners) {
    if (b[c] === 'X') {
      const opp = 8 - c;
      if (b[opp] === null) return opp;
    }
  }

  const shuffledCorners = [...corners].sort(() => Math.random() - 0.5);
  for (const c of shuffledCorners) {
    if (b[c] === null) return c;
  }

  const sides = [1, 3, 5, 7];
  const shuffledSides = [...sides].sort(() => Math.random() - 0.5);
  for (const s of shuffledSides) {
    if (b[s] === null) return s;
  }

  return -1;
}

function hardMove() {
  let bestScore = -Infinity;
  let bestMove = -1;
  const b = [...state.board];

  for (let i = 0; i < 9; i++) {
    if (b[i] === null) {
      b[i] = 'O';
      const score = minimax(b, 0, false, -Infinity, Infinity);
      b[i] = null;
      if (score > bestScore) {
        bestScore = score;
        bestMove = i;
      }
    }
  }

  return bestMove;
}

// Minimax with alpha-beta pruning
function minimax(board, depth, isMaximizing, alpha, beta) {
  const result = checkWinner(board);
  if (result) {
    return result.winner === 'O' ? 10 - depth : depth - 10;
  }
  if (board.every(c => c !== null)) return 0;

  if (isMaximizing) {
    let best = -Infinity;
    for (let i = 0; i < 9; i++) {
      if (board[i] === null) {
        board[i] = 'O';
        const score = minimax(board, depth + 1, false, alpha, beta);
        board[i] = null;
        best = Math.max(score, best);
        alpha = Math.max(alpha, score);
        if (beta <= alpha) break;
      }
    }
    return best;
  } else {
    let best = Infinity;
    for (let i = 0; i < 9; i++) {
      if (board[i] === null) {
        board[i] = 'X';
        const score = minimax(board, depth + 1, true, alpha, beta);
        board[i] = null;
        best = Math.min(score, best);
        beta = Math.min(beta, score);
        if (beta <= alpha) break;
      }
    }
    return best;
  }
}

// ============== CONFETTI ==============
let confettiParticles = [];
let confettiRAF = null;

function startConfetti() {
  if (confettiRAF) cancelAnimationFrame(confettiRAF);
  confettiParticles = [];
  const canvas = dom.confettiCanvas;
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const rect = { x: canvas.width / 2, y: canvas.height / 2 };

  for (let i = 0; i < 120; i++) {
    confettiParticles.push({
      x: rect.x + (Math.random() - 0.5) * 100,
      y: rect.y + (Math.random() - 0.5) * 60,
      vx: (Math.random() - 0.5) * 14,
      vy: (Math.random() - 0.5) * 14 - 6,
      w: Math.random() * 8 + 4,
      h: Math.random() * 5 + 3,
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
      rot: Math.random() * 360,
      rotV: (Math.random() - 0.5) * 12,
      opacity: 1,
      gravity: 0.2 + Math.random() * 0.15,
      friction: 0.97 + Math.random() * 0.02,
    });
  }

  if (confettiRAF) cancelAnimationFrame(confettiRAF);
  animateConfetti();
}

function animateConfetti() {
  const canvas = dom.confettiCanvas;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  let alive = false;

  for (const p of confettiParticles) {
    if (p.opacity <= 0) continue;
    alive = true;

    p.vx *= p.friction;
    p.vy += p.gravity;
    p.x += p.vx;
    p.y += p.vy;
    p.rot += p.rotV;
    p.opacity -= 0.008;

    ctx.save();
    ctx.globalAlpha = Math.max(0, p.opacity);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot * Math.PI / 180);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    ctx.restore();
  }

  if (alive) {
    confettiRAF = requestAnimationFrame(animateConfetti);
  } else {
    confettiParticles = [];
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    confettiRAF = null;
  }
}

// ============== MODALS ==============
function showResult(title, subtitle, icon) {
  dom.resultTitle.textContent = title;
  dom.resultSubtitle.textContent = subtitle;

  if (icon === 'X') {
    dom.resultIcon.textContent = 'X';
    dom.resultIcon.style.color = 'var(--neon-cyan)';
    dom.resultIcon.style.textShadow = '0 0 40px rgba(0,245,255,0.5)';
  } else if (icon === 'O') {
    dom.resultIcon.textContent = 'O';
    dom.resultIcon.style.color = 'var(--neon-pink)';
    dom.resultIcon.style.textShadow = '0 0 40px rgba(244,114,182,0.5)';
  } else {
    dom.resultIcon.textContent = '—';
    dom.resultIcon.style.color = 'var(--text-muted)';
    dom.resultIcon.style.textShadow = 'none';
  }

  dom.modalBackdrop.classList.add('active');
}

function hideResultModal() {
  dom.modalBackdrop.classList.remove('active');
}

function showConfirm(text, callback) {
  dom.confirmText.textContent = text;
  state.confirmCallback = callback;
  dom.confirmBackdrop.classList.add('active');
}

function hideConfirmModal() {
  dom.confirmBackdrop.classList.remove('active');
  state.confirmCallback = null;
}

// ============== GAME CONTROLS ==============
function resetGame() {
  if (state.moveCount === 0 && !state.gameOver) return;
  showConfirm('Restart current game?', () => {
    doReset();
    hideConfirmModal();
  });
}

function doReset() {
  state.board = Array(9).fill(null);
  state.currentPlayer = 'X';
  state.winner = null;
  state.winningCells = null;
  state.isDraw = false;
  state.gameOver = false;
  state.isThinking = false;
  state.moveCount = 0;
  state.generation++;
  dom.board.classList.remove('thinking');
  hideWinLine();
  stopConfetti();
  renderBoard();
  updateTurnDisplay();
  dom.infoText.textContent = "Player X's turn";
}

function newMatch() {
  state.scores = { X: 0, O: 0, draws: 0 };
  saveScores();
  updateScoreDisplay();
  doReset();
}

function goHome() {
  if (state.moveCount > 0 && !state.gameOver) {
    showConfirm('Return to main menu?', () => {
      hideConfirmModal();
      doHome();
    });
  } else {
    doHome();
  }
}

function doHome() {
  hideResultModal();
  hideConfirmModal();
  stopConfetti();
  hideWinLine();
  doReset();
  if (state.mode === 'robot') {
    showScreen('difficulty');
  } else {
    showScreen('landing');
  }
}

function stopConfetti() {
  if (confettiRAF) {
    cancelAnimationFrame(confettiRAF);
    confettiRAF = null;
  }
  confettiParticles = [];
  const ctx = dom.confettiCanvas.getContext('2d');
  if (ctx) ctx.clearRect(0, 0, dom.confettiCanvas.width, dom.confettiCanvas.height);
}

// ============== START GAME ==============
function startGame(mode, difficulty = null) {
  state.mode = mode;
  state.difficulty = difficulty;
  state.board = Array(9).fill(null);
  state.currentPlayer = 'X';
  state.winner = null;
  state.winningCells = null;
  state.isDraw = false;
  state.gameOver = false;
  state.isThinking = false;
  state.moveCount = 0;
  state.scores = loadScores();

  dom.scoreOLabel.textContent = mode === 'robot' ? 'AI' : 'O';

  hideResultModal();
  hideConfirmModal();
  hideWinLine();
  renderBoard();
  updateScoreDisplay();
  updateTurnDisplay();
  dom.infoText.textContent = "Player X's turn";
  dom.board.classList.remove('thinking');

  showScreen('game');
}

// ============== EVENT HANDLING ==============
function setupEvents() {
  // Board clicks
  dom.board.addEventListener('click', e => {
    const cell = e.target.closest('.cell');
    if (!cell) return;
    const index = parseInt(cell.dataset.index);
    makeMove(index);
  });

  // Landing page buttons
  document.querySelector('[data-action="play-friend"]').addEventListener('click', () => {
    startGame('duo');
  });

  document.querySelector('[data-action="play-robot"]').addEventListener('click', () => {
    showScreen('difficulty');
  });

  // Difficulty cards
  $$('.diff-card').forEach(card => {
    card.addEventListener('click', () => {
      const diff = card.dataset.difficulty;
      startGame('robot', diff);
    });
  });

  // Back to landing from difficulty
  document.querySelector('[data-action="back-landing"]').addEventListener('click', () => {
    showScreen('landing');
  });

  // Game controls
  document.querySelector('[data-action="back-from-game"]').addEventListener('click', goHome);
  document.querySelector('[data-action="reset-game"]').addEventListener('click', resetGame);
  document.querySelector('[data-action="new-match"]').addEventListener('click', newMatch);
  document.querySelector('[data-action="game-home"]').addEventListener('click', goHome);

  // Result modal buttons
  document.querySelector('[data-action="play-again"]').addEventListener('click', () => {
    hideResultModal();
    doReset();
  });

  document.querySelector('[data-action="modal-home"]').addEventListener('click', () => {
    hideResultModal();
    doHome();
  });

  // Confirm modal buttons
  document.querySelector('[data-action="confirm-cancel"]').addEventListener('click', hideConfirmModal);
  document.querySelector('[data-action="confirm-ok"]').addEventListener('click', () => {
    if (state.confirmCallback) state.confirmCallback();
  });

  // Sound toggle
  dom.soundToggle.addEventListener('click', toggleSound);

  // Ripple effect on buttons
  document.addEventListener('mousemove', e => {
    const btn = e.target.closest('.btn');
    if (btn) {
      const rect = btn.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      btn.style.setProperty('--mouse-x', x + '%');
      btn.style.setProperty('--mouse-y', y + '%');
    }
  });

  // Resize handler for confetti canvas
  window.addEventListener('resize', () => {
    dom.confettiCanvas.width = window.innerWidth;
    dom.confettiCanvas.height = window.innerHeight;
  });

  // Keyboard support
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (dom.confirmBackdrop.classList.contains('active')) {
        hideConfirmModal();
      } else if (dom.modalBackdrop.classList.contains('active')) {
        hideResultModal();
        doHome();
      }
    }
  });

  // Close modals on backdrop click
  dom.modalBackdrop.addEventListener('click', e => {
    if (e.target === dom.modalBackdrop) hideResultModal();
  });

  dom.confirmBackdrop.addEventListener('click', e => {
    if (e.target === dom.confirmBackdrop) hideConfirmModal();
  });
}

// ============== INIT ==============
function init() {
  cacheDom();
  createBoard();
  renderBoard();
  updateTurnDisplay();
  updateScoreDisplay();

  // Sound toggle state
  dom.soundOnIcon.style.display = state.soundEnabled ? '' : 'none';
  dom.soundOffIcon.style.display = state.soundEnabled ? 'none' : '';

  setupEvents();

  // Show landing after load delay
  setTimeout(() => {
    dom.loader.classList.add('hidden');
    dom.app.classList.add('visible');
    showScreen('landing');
  }, 1200);
}

document.addEventListener('DOMContentLoaded', init);
