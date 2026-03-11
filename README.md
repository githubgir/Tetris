# Tetris AI — Genetic Algorithm Agent

A visually polished Tetris game with an AI agent that **learns to play** using a genetic algorithm and heuristic evaluation, based on the approach from [this video](https://youtu.be/l1jnOXc52NY?si=bg5AK68ZGXc52NY).

## Playing in the Browser

Open `index.html` directly in your browser. No server needed.

| Key | Action |
|-----|--------|
| `←` / `→` | Move piece |
| `↑` | Rotate |
| `↓` | Soft drop |
| `Space` | Hard drop (accelerate) |
| `P` | Pause |

## AI Agent

The AI uses **4 heuristics** to evaluate every possible board state after placing a piece:

| Heuristic | Goal | Description |
|-----------|------|-------------|
| **Aggregate Height** | Minimize | Sum of all column heights |
| **Complete Lines** | Maximize | Number of full rows cleared |
| **Holes** | Minimize | Empty cells with a block above them |
| **Bumpiness** | Minimize | Sum of height differences between adjacent columns |

The scoring function is:
```
score = w_height × aggregate_height
      + w_lines  × complete_lines
      + w_holes  × holes
      + w_bumpy  × bumpiness
```

A **genetic algorithm** evolves the weight vector `[w_height, w_lines, w_holes, w_bumpy]` across generations to maximize lines cleared.

### Setup

```bash
npm install
npx playwright install chromium
```

### Run the AI

```bash
npm run ai
```

This opens a browser window where you can watch the AI play and improve in real time. The right panel shows:
- Current generation and agent
- Best fitness achieved
- Live weight visualization

Best weights are saved to `best_weights.json` — training resumes automatically across sessions.

### Configuration

Edit `ai-agent.js` top section:

```js
const CONFIG = {
  POPULATION_SIZE: 20,   // agents per generation
  MAX_PIECES: 500,       // pieces per evaluation game
  ELITE_COUNT: 4,        // top agents kept unchanged
  MUTATION_RATE: 0.05,   // per-gene mutation probability
  MUTATION_RANGE: 0.2,   // mutation magnitude
  MOVE_DELAY_MS: 30,     // ms between moves (0 = instant)
  HEADLESS: false,       // show/hide browser
};
```

Set `MOVE_DELAY_MS: 0` and `MAX_PIECES: 2000` for fastest training.
