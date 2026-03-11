// ─────────────────────────────────────────────
//  TETRIS GAME ENGINE
// ─────────────────────────────────────────────

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;
const COLORS = {
  0: null,
  I: '#00f5ff',
  O: '#ffff00',
  T: '#ff00ff',
  S: '#00ff88',
  Z: '#ff4444',
  J: '#4488ff',
  L: '#ff8800',
};

const PIECES = {
  I: [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]],
  O: [[1,1],[1,1]],
  T: [[0,1,0],[1,1,1],[0,0,0]],
  S: [[0,1,1],[1,1,0],[0,0,0]],
  Z: [[1,1,0],[0,1,1],[0,0,0]],
  J: [[1,0,0],[1,1,1],[0,0,0]],
  L: [[0,0,1],[1,1,1],[0,0,0]],
};

const PIECE_NAMES = Object.keys(PIECES);

const SCORES_TABLE = [0, 100, 300, 500, 800];

function rotate(matrix) {
  const n = matrix.length;
  const result = Array.from({ length: n }, () => Array(n).fill(0));
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++)
      result[c][n - 1 - r] = matrix[r][c];
  return result;
}

function deepCopy(arr) {
  return arr.map(row => [...row]);
}

// ─── Board ───────────────────────────────────

class Board {
  constructor() {
    this.grid = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
  }

  clone() {
    const b = new Board();
    b.grid = deepCopy(this.grid);
    return b;
  }

  isValid(piece, pos) {
    for (let r = 0; r < piece.length; r++) {
      for (let c = 0; c < piece[r].length; c++) {
        if (!piece[r][c]) continue;
        const nr = pos.y + r, nc = pos.x + c;
        if (nr >= ROWS || nc < 0 || nc >= COLS) return false;
        if (nr >= 0 && this.grid[nr][nc]) return false;
      }
    }
    return true;
  }

  place(piece, pos, colorKey) {
    for (let r = 0; r < piece.length; r++) {
      for (let c = 0; c < piece[r].length; c++) {
        if (!piece[r][c]) continue;
        const nr = pos.y + r, nc = pos.x + c;
        if (nr >= 0) this.grid[nr][nc] = colorKey;
      }
    }
  }

  clearLines() {
    let cleared = 0;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (this.grid[r].every(c => c !== 0)) {
        this.grid.splice(r, 1);
        this.grid.unshift(Array(COLS).fill(0));
        cleared++;
        r++;
      }
    }
    return cleared;
  }

  // ── Heuristics ────────────────────────────

  aggregateHeight() {
    let total = 0;
    for (let c = 0; c < COLS; c++) {
      for (let r = 0; r < ROWS; r++) {
        if (this.grid[r][c]) { total += ROWS - r; break; }
      }
    }
    return total;
  }

  countHoles() {
    let holes = 0;
    for (let c = 0; c < COLS; c++) {
      let blockFound = false;
      for (let r = 0; r < ROWS; r++) {
        if (this.grid[r][c]) blockFound = true;
        else if (blockFound) holes++;
      }
    }
    return holes;
  }

  bumpiness() {
    const heights = [];
    for (let c = 0; c < COLS; c++) {
      let h = 0;
      for (let r = 0; r < ROWS; r++) {
        if (this.grid[r][c]) { h = ROWS - r; break; }
      }
      heights.push(h);
    }
    let bumpy = 0;
    for (let i = 0; i < heights.length - 1; i++)
      bumpy += Math.abs(heights[i] - heights[i + 1]);
    return bumpy;
  }

  score(weights) {
    const tempBoard = this.clone();
    const lines = tempBoard.clearLines();
    return (
      weights.height * tempBoard.aggregateHeight() +
      weights.lines  * lines +
      weights.holes  * tempBoard.countHoles() +
      weights.bumpy  * tempBoard.bumpiness()
    );
  }
}

// ─── Game ─────────────────────────────────────

class TetrisGame {
  constructor(canvas, nextCanvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.nextCanvas = nextCanvas;
    this.nextCtx = nextCanvas.getContext('2d');

    this.reset();
    this.inputQueue = [];
    this.aiMode = false;
    this.paused = false;
    this.gameOver = false;
    this.started = false;
  }

  reset() {
    this.board = new Board();
    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.gameOver = false;
    this.paused = false;
    this.dropInterval = 800;
    this.lastDrop = 0;
    this.nextPiece = this._newPiece();
    this._spawnPiece();
    this._updateUI();
  }

  _newPiece() {
    const name = PIECE_NAMES[Math.floor(Math.random() * PIECE_NAMES.length)];
    return { name, shape: deepCopy(PIECES[name]) };
  }

  _spawnPiece() {
    this.current = this.nextPiece;
    this.nextPiece = this._newPiece();
    this.pos = {
      x: Math.floor((COLS - this.current.shape[0].length) / 2),
      y: -1
    };
    if (!this.board.isValid(this.current.shape, this.pos)) {
      this.gameOver = true;
    }
    this._drawNext();
  }

  _updateUI() {
    document.getElementById('score').textContent = this.score;
    document.getElementById('lines').textContent = this.lines;
    document.getElementById('level').textContent = this.level;
  }

  moveLeft()  { this._move(-1, 0); }
  moveRight() { this._move(1, 0); }
  softDrop()  { if (!this._move(0, 1)) this._lock(); }

  _move(dx, dy) {
    const newPos = { x: this.pos.x + dx, y: this.pos.y + dy };
    if (this.board.isValid(this.current.shape, newPos)) {
      this.pos = newPos;
      return true;
    }
    return false;
  }

  rotate() {
    const rotated = rotate(this.current.shape);
    const kicks = [0, -1, 1, -2, 2];
    for (const kick of kicks) {
      const newPos = { x: this.pos.x + kick, y: this.pos.y };
      if (this.board.isValid(rotated, newPos)) {
        this.current.shape = rotated;
        this.pos = newPos;
        return;
      }
    }
  }

  hardDrop() {
    while (this._move(0, 1)) {}
    this._lock();
  }

  _lock() {
    this.board.place(this.current.shape, this.pos, this.current.name);
    const cleared = this.board.clearLines();
    this.lines += cleared;
    this.score += SCORES_TABLE[cleared] * this.level;
    this.level = Math.floor(this.lines / 10) + 1;
    this.dropInterval = Math.max(100, 800 - (this.level - 1) * 70);
    this._updateUI();
    this._spawnPiece();
  }

  _ghostPos() {
    let ghostY = this.pos.y;
    while (this.board.isValid(this.current.shape, { x: this.pos.x, y: ghostY + 1 }))
      ghostY++;
    return ghostY;
  }

  // ── Rendering ─────────────────────────────

  _drawBlock(ctx, x, y, colorKey, alpha = 1) {
    const color = COLORS[colorKey];
    if (!color) return;
    ctx.globalAlpha = alpha;

    // Main fill with gradient
    const gradient = ctx.createLinearGradient(x, y, x + BLOCK, y + BLOCK);
    gradient.addColorStop(0, color + 'ee');
    gradient.addColorStop(1, color + '88');
    ctx.fillStyle = gradient;
    ctx.fillRect(x + 1, y + 1, BLOCK - 2, BLOCK - 2);

    // Inner highlight
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(x + 2, y + 2, BLOCK - 4, 4);
    ctx.fillRect(x + 2, y + 2, 4, BLOCK - 4);

    // Glow border
    ctx.strokeStyle = color + 'cc';
    ctx.lineWidth = 1;
    ctx.shadowColor = color;
    ctx.shadowBlur = 8;
    ctx.strokeRect(x + 1, y + 1, BLOCK - 2, BLOCK - 2);
    ctx.shadowBlur = 0;

    ctx.globalAlpha = 1;
  }

  _drawGrid(ctx) {
    ctx.strokeStyle = 'rgba(255,255,255,0.03)';
    ctx.lineWidth = 0.5;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        ctx.strokeRect(c * BLOCK, r * BLOCK, BLOCK, BLOCK);
      }
    }
  }

  draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // Background grid
    this._drawGrid(ctx);

    // Placed blocks
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (this.board.grid[r][c])
          this._drawBlock(ctx, c * BLOCK, r * BLOCK, this.board.grid[r][c]);
      }
    }

    if (!this.gameOver && this.started) {
      // Ghost piece
      const ghostY = this._ghostPos();
      for (let r = 0; r < this.current.shape.length; r++) {
        for (let c = 0; c < this.current.shape[r].length; c++) {
          if (!this.current.shape[r][c]) continue;
          const px = (this.pos.x + c) * BLOCK;
          const py = (ghostY + r) * BLOCK;
          if (ghostY !== this.pos.y) {
            ctx.fillStyle = COLORS[this.current.name] + '22';
            ctx.strokeStyle = COLORS[this.current.name] + '66';
            ctx.lineWidth = 1;
            ctx.fillRect(px + 1, py + 1, BLOCK - 2, BLOCK - 2);
            ctx.strokeRect(px + 1, py + 1, BLOCK - 2, BLOCK - 2);
          }
        }
      }

      // Active piece
      for (let r = 0; r < this.current.shape.length; r++) {
        for (let c = 0; c < this.current.shape[r].length; c++) {
          if (!this.current.shape[r][c]) continue;
          this._drawBlock(ctx, (this.pos.x + c) * BLOCK, (this.pos.y + r) * BLOCK, this.current.name);
        }
      }
    }
  }

  _drawNext() {
    const ctx = this.nextCtx;
    ctx.clearRect(0, 0, this.nextCanvas.width, this.nextCanvas.height);
    const shape = this.nextPiece.shape;
    const cols = shape[0].length, rows = shape.length;
    const offsetX = Math.floor((4 - cols) / 2);
    const offsetY = Math.floor((4 - rows) / 2);
    const s = 24;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!shape[r][c]) continue;
        const color = COLORS[this.nextPiece.name];
        const x = (offsetX + c) * s + 12;
        const y = (offsetY + r) * s + 12;
        const gradient = ctx.createLinearGradient(x, y, x + s, y + s);
        gradient.addColorStop(0, color + 'ee');
        gradient.addColorStop(1, color + '88');
        ctx.fillStyle = gradient;
        ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.fillRect(x + 2, y + 2, s - 4, 3);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.shadowColor = color;
        ctx.shadowBlur = 6;
        ctx.strokeRect(x + 1, y + 1, s - 2, s - 2);
        ctx.shadowBlur = 0;
      }
    }
  }

  // ── Game loop ─────────────────────────────

  update(timestamp) {
    if (!this.started || this.paused || this.gameOver) return;

    if (timestamp - this.lastDrop > this.dropInterval) {
      this.lastDrop = timestamp;
      if (!this._move(0, 1)) this._lock();
    }
  }

  // ── AI Interface ──────────────────────────

  getState() {
    return {
      board: deepCopy(this.board.grid),
      current: {
        name: this.current.name,
        shape: deepCopy(this.current.shape),
        x: this.pos.x,
        y: this.pos.y
      },
      next: {
        name: this.nextPiece.name,
        shape: deepCopy(this.nextPiece.shape)
      },
      score: this.score,
      lines: this.lines,
      level: this.level,
      gameOver: this.gameOver
    };
  }

  getBestMove(weights) {
    return findBestMove(this.board, this.current.shape, this.current.name, weights);
  }

  executeMoveSequence(targetX, targetRotations) {
    // Apply rotations
    for (let i = 0; i < targetRotations; i++) this.rotate();
    // Move to target x
    while (this.pos.x < targetX) this.moveRight();
    while (this.pos.x > targetX) this.moveLeft();
    // Hard drop
    this.hardDrop();
  }
}

// ─── AI: Find Best Move ───────────────────────

function findBestMove(board, shape, name, weights) {
  let best = null;
  let bestScore = -Infinity;

  let currentShape = deepCopy(shape);
  for (let rot = 0; rot < 4; rot++) {
    for (let x = -2; x < COLS + 2; x++) {
      // Find lowest valid y (drop simulation)
      let y = 0;
      const pos = { x, y };
      if (!board.isValid(currentShape, pos)) { pos.y = -2; }

      // Check if position is reachable at all
      let valid = false;
      for (let startY = -3; startY <= 0; startY++) {
        if (board.isValid(currentShape, { x, y: startY })) { valid = true; break; }
      }
      if (!valid) { currentShape = rotate(currentShape); continue; }

      // Drop it
      while (board.isValid(currentShape, { x, y: y + 1 })) y++;
      if (!board.isValid(currentShape, { x, y })) {
        currentShape = rotate(currentShape);
        continue;
      }

      // Simulate placement
      const testBoard = board.clone();
      testBoard.place(currentShape, { x, y }, name);
      const sc = testBoard.score(weights);

      if (sc > bestScore) {
        bestScore = sc;
        best = { x, y, rotations: rot };
      }
    }
    currentShape = rotate(currentShape);
  }

  return best;
}

// ─────────────────────────────────────────────
//  UI CONTROLLER
// ─────────────────────────────────────────────

const gameCanvas = document.getElementById('game-canvas');
const nextCanvas = document.getElementById('next-canvas');
const overlay    = document.getElementById('overlay');
const startBtn   = document.getElementById('start-btn');
const overlayTitle = document.getElementById('overlay-title');
const overlayMsg   = document.getElementById('overlay-msg');

const game = new TetrisGame(gameCanvas, nextCanvas);

let animId = null;
let lastTimestamp = 0;

function gameLoop(timestamp) {
  game.update(timestamp);
  game.draw();
  animId = requestAnimationFrame(gameLoop);
}

function startGame() {
  game.reset();
  game.started = true;
  overlay.classList.add('hidden');
  if (animId) cancelAnimationFrame(animId);
  animId = requestAnimationFrame(gameLoop);
}

function showGameOver() {
  overlayTitle.textContent = 'GAME OVER';
  overlayMsg.textContent = `Score: ${game.score}  |  Lines: ${game.lines}`;
  startBtn.textContent = 'PLAY AGAIN';
  overlay.classList.remove('hidden');
}

startBtn.addEventListener('click', startGame);

document.addEventListener('keydown', e => {
  if (!game.started || game.gameOver || game.aiMode) return;
  switch (e.code) {
    case 'ArrowLeft':  e.preventDefault(); game.moveLeft();  break;
    case 'ArrowRight': e.preventDefault(); game.moveRight(); break;
    case 'ArrowUp':    e.preventDefault(); game.rotate();    break;
    case 'ArrowDown':  e.preventDefault(); game.softDrop();  break;
    case 'Space':      e.preventDefault(); game.hardDrop();  break;
    case 'KeyP':
      game.paused = !game.paused;
      break;
    case 'Enter':
      if (!game.started || game.gameOver) startGame();
      break;
  }
});

// Monitor game over
setInterval(() => {
  if (game.gameOver && game.started && !game.aiMode) {
    game.started = false;
    showGameOver();
  }
}, 100);

// Show initial overlay
overlayTitle.textContent = 'TETRIS';
overlayMsg.textContent = 'Press START or ENTER to play';
startBtn.textContent = 'START GAME';
overlay.classList.remove('hidden');
requestAnimationFrame(gameLoop);

// ─────────────────────────────────────────────
//  AI INTERFACE (called by Playwright agent)
// ─────────────────────────────────────────────

window.TetrisAI = {
  // Start a fresh game for AI
  startAIGame() {
    game.aiMode = true;
    game.reset();
    game.started = true;
    overlay.classList.add('hidden');
    document.getElementById('ai-mode').textContent = 'AI';
  },

  // Stop AI mode, return to human
  stopAI() {
    game.aiMode = false;
    document.getElementById('ai-mode').textContent = 'Human';
  },

  // Get full game state
  getState() {
    return game.getState();
  },

  // Execute a move: given target x position and number of rotations
  executeMove(targetX, rotations) {
    if (game.gameOver || !game.started) return false;
    game.executeMoveSequence(targetX, rotations);
    return true;
  },

  // Get best move for given weights
  getBestMove(weights) {
    return game.getBestMove(weights);
  },

  // Update AI status display
  updateStatus(status) {
    if (status.generation !== undefined)
      document.getElementById('ai-gen').textContent = status.generation;
    if (status.agent !== undefined)
      document.getElementById('ai-agent').textContent = status.agent;
    if (status.best !== undefined)
      document.getElementById('ai-best').textContent = status.best;
    if (status.weights) {
      const w = status.weights;
      const updateBar = (id, val) => {
        // Normalize -1..1 to 0..100%
        const pct = Math.min(100, Math.max(0, (val + 1) * 50));
        document.getElementById('w-' + id).style.width = pct + '%';
        document.getElementById('wv-' + id).textContent = val.toFixed(2);
      };
      updateBar('height', w.height);
      updateBar('lines',  w.lines);
      updateBar('holes',  w.holes);
      updateBar('bumpy',  w.bumpy);
    }
  },

  isGameOver() {
    return game.gameOver;
  },

  getScore() {
    return game.score;
  },

  getLines() {
    return game.lines;
  }
};
