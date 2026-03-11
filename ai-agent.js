#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
//  TETRIS AI AGENT — Genetic Algorithm + Heuristics
//  Based on: https://codemyroad.wordpress.com/2013/04/14/tetris-ai-the-near-perfect-player/
//
//  4 Heuristics:
//    - Aggregate Height  (minimize)
//    - Complete Lines    (maximize)
//    - Holes             (minimize)
//    - Bumpiness         (minimize)
//
//  Uses a Genetic Algorithm to evolve the weight vector [h, l, o, b]
// ─────────────────────────────────────────────────────────────────────────────

const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

// ─── Config ──────────────────────────────────
const CONFIG = {
  POPULATION_SIZE: 20,       // Agents per generation
  MAX_PIECES: 500,           // Pieces per evaluation game
  ELITE_COUNT: 4,            // Top agents carried to next gen
  MUTATION_RATE: 0.05,       // Per-gene mutation probability
  MUTATION_RANGE: 0.2,       // Mutation magnitude
  MOVE_DELAY_MS: 30,         // Delay between moves (lower = faster, 0 = instant)
  HEADLESS: false,           // Show browser window
  SAVE_FILE: './best_weights.json',
  GAME_URL: `file://${path.resolve(__dirname, 'index.html')}`,
};

// ─── Genetic Algorithm ────────────────────────

function randomWeight() {
  return Math.random() * 2 - 1; // [-1, 1]
}

function randomChromosome() {
  return {
    height: randomWeight(),
    lines:  Math.random(),       // lines cleared should be positive
    holes:  -Math.random(),      // holes should be negative
    bumpy:  -Math.random(),      // bumpiness should be negative
  };
}

function crossover(parentA, parentB, fitnessA, fitnessB) {
  // Weighted crossover toward fitter parent
  const totalFit = fitnessA + fitnessB + 1e-9;
  const wA = fitnessA / totalFit;
  const wB = fitnessB / totalFit;
  const child = {};
  for (const key of Object.keys(parentA)) {
    child[key] = wA * parentA[key] + wB * parentB[key];
  }
  return child;
}

function mutate(chromosome) {
  const mutated = { ...chromosome };
  for (const key of Object.keys(mutated)) {
    if (Math.random() < CONFIG.MUTATION_RATE) {
      mutated[key] += (Math.random() * 2 - 1) * CONFIG.MUTATION_RANGE;
      mutated[key] = Math.max(-2, Math.min(2, mutated[key]));
    }
  }
  return mutated;
}

function normalizeChromosome(c) {
  const norm = {};
  const mag = Math.sqrt(Object.values(c).reduce((s, v) => s + v * v, 0)) + 1e-9;
  for (const k of Object.keys(c)) norm[k] = c[k] / mag;
  return norm;
}

function nextGeneration(population, fitnesses) {
  // Sort by fitness descending
  const ranked = population
    .map((c, i) => ({ c, f: fitnesses[i] }))
    .sort((a, b) => b.f - a.f);

  const newPop = [];

  // Elitism — keep top agents unchanged
  for (let i = 0; i < CONFIG.ELITE_COUNT; i++)
    newPop.push({ ...ranked[i].c });

  // Fill rest with crossover + mutation
  while (newPop.length < CONFIG.POPULATION_SIZE) {
    // Tournament selection
    const a = tournamentSelect(ranked);
    const b = tournamentSelect(ranked, a);
    const child = crossover(a.c, b.c, a.f, b.f);
    newPop.push(normalizeChromosome(mutate(child)));
  }

  return newPop;
}

function tournamentSelect(ranked, exclude = null) {
  const size = Math.min(4, ranked.length);
  let best = null;
  for (let i = 0; i < size; i++) {
    const candidate = ranked[Math.floor(Math.random() * ranked.length)];
    if (candidate === exclude) continue;
    if (!best || candidate.f > best.f) best = candidate;
  }
  return best || ranked[0];
}

// ─── Save / Load ──────────────────────────────

function loadBestWeights() {
  try {
    if (fs.existsSync(CONFIG.SAVE_FILE)) {
      const data = JSON.parse(fs.readFileSync(CONFIG.SAVE_FILE, 'utf8'));
      console.log(`📂 Loaded saved weights from ${CONFIG.SAVE_FILE}:`, data.weights);
      return data;
    }
  } catch (e) {}
  return null;
}

function saveBestWeights(weights, fitness, generation) {
  fs.writeFileSync(CONFIG.SAVE_FILE, JSON.stringify({ weights, fitness, generation }, null, 2));
}

// ─── Game Runner ─────────────────────────────

async function evaluateAgent(page, chromosome, agentIndex, generation, bestEver) {
  // Start a fresh game
  await page.evaluate(() => window.TetrisAI.startAIGame());
  await page.waitForTimeout(200);

  let pieces = 0;
  let lastLines = 0;

  while (pieces < CONFIG.MAX_PIECES) {
    // Check game state
    const state = await page.evaluate(() => window.TetrisAI.getState());

    if (state.gameOver) break;

    // Get best move from game engine
    const move = await page.evaluate((w) => window.TetrisAI.getBestMove(w), chromosome);

    if (!move) break;

    // Execute the move
    const ok = await page.evaluate(
      ({ x, r }) => window.TetrisAI.executeMove(x, r),
      { x: move.x, r: move.rotations }
    );
    if (!ok) break;

    pieces++;

    // Update status display
    if (pieces % 10 === 0) {
      const lines = await page.evaluate(() => window.TetrisAI.getLines());
      await page.evaluate((s) => window.TetrisAI.updateStatus(s), {
        generation,
        agent: `${agentIndex + 1}/${CONFIG.POPULATION_SIZE}`,
        best: bestEver,
        weights: chromosome,
      });
      lastLines = lines;
    }

    // Small delay for visual feedback (set to 0 for max speed)
    if (CONFIG.MOVE_DELAY_MS > 0)
      await page.waitForTimeout(CONFIG.MOVE_DELAY_MS);
  }

  const finalLines = await page.evaluate(() => window.TetrisAI.getLines());
  const finalScore = await page.evaluate(() => window.TetrisAI.getScore());

  return { lines: finalLines, score: finalScore, pieces };
}

// ─── Main ─────────────────────────────────────

async function main() {
  console.log(`
╔════════════════════════════════════════╗
║     TETRIS AI — GENETIC ALGORITHM      ║
║  Population: ${CONFIG.POPULATION_SIZE}  | Max pieces: ${CONFIG.MAX_PIECES}    ║
╚════════════════════════════════════════╝
`);

  // Launch browser
  const browser = await chromium.launch({
    headless: CONFIG.HEADLESS,
    args: ['--window-size=800,700', '--window-position=100,50'],
  });
  const context = await browser.newContext({
    viewport: { width: 800, height: 700 },
  });
  const page = await context.newPage();

  await page.goto(CONFIG.GAME_URL);
  await page.waitForTimeout(500);

  console.log('🌐 Browser opened, game loaded.\n');

  // Initialize population
  let population = Array.from({ length: CONFIG.POPULATION_SIZE }, randomChromosome);

  // Inject known-good starting point if saved weights exist
  const saved = loadBestWeights();
  let bestEverFitness = saved ? saved.fitness : 0;
  let bestEverWeights = saved ? saved.weights : null;
  let startGen = saved ? saved.generation + 1 : 1;

  if (saved) {
    population[0] = { ...saved.weights };
    console.log(`🔄 Continuing from generation ${startGen}, best fitness: ${bestEverFitness}\n`);
  }

  // Generational loop
  for (let gen = startGen; ; gen++) {
    console.log(`\n═══ Generation ${gen} ═══`);

    const fitnesses = [];

    for (let i = 0; i < population.length; i++) {
      const chromosome = population[i];
      process.stdout.write(
        `  Agent ${String(i + 1).padStart(2)}/${CONFIG.POPULATION_SIZE} ` +
        `[h:${chromosome.height.toFixed(2)} l:${chromosome.lines.toFixed(2)} ` +
        `o:${chromosome.holes.toFixed(2)} b:${chromosome.bumpy.toFixed(2)}] `
      );

      const result = await evaluateAgent(page, chromosome, i, gen, bestEverFitness);
      const fitness = result.lines * 10 + result.score * 0.001 + result.pieces * 0.1;
      fitnesses.push(fitness);

      process.stdout.write(`→ lines:${result.lines} score:${result.score} fit:${fitness.toFixed(1)}\n`);

      // Track best ever
      if (fitness > bestEverFitness) {
        bestEverFitness = fitness;
        bestEverWeights = { ...chromosome };
        saveBestWeights(bestEverWeights, bestEverFitness, gen);
        console.log(`  🏆 NEW BEST! fitness=${fitness.toFixed(1)} lines=${result.lines}`);
      }
    }

    // Generation summary
    const maxFit = Math.max(...fitnesses);
    const avgFit = fitnesses.reduce((s, f) => s + f, 0) / fitnesses.length;
    const bestIdx = fitnesses.indexOf(maxFit);
    console.log(`\n  📊 Gen ${gen}: max=${maxFit.toFixed(1)} avg=${avgFit.toFixed(1)} best-ever=${bestEverFitness.toFixed(1)}`);
    console.log(`  🥇 Best agent: ${JSON.stringify(population[bestIdx])}`);

    // Update display with best weights
    await page.evaluate((s) => window.TetrisAI.updateStatus(s), {
      generation: gen,
      agent: 'evolving...',
      best: bestEverFitness.toFixed(0),
      weights: population[bestIdx],
    });

    // Evolve
    population = nextGeneration(population, fitnesses);

    // Always keep best-ever in population
    if (bestEverWeights) population[0] = { ...bestEverWeights };
  }
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
