// src/main.js — composition root: engine <-> UI.
// Chapter 8: session flow. Boot shows the main menu; "New Game" opens the
// setup screen (opponents, per-seat difficulty, stack, blinds). In-game:
// pause/resume, settings overlay, quit-to-menu, and a game-over screen with
// standings + rematch. Settings persist via localStorage (src/ui/settings.js).

import { Game, GameError } from './engine/game.js';
import { createAi, publicView } from './engine/ai.js';
import { createSound } from './engine/sound.js';
import { TableView } from './ui/table.js';
import { ActionPanel } from './ui/controls.js';
import { HistoryLog } from './ui/history.js';
import { createLegend } from './ui/legend.js';
import { totalPot } from './ui/pots.js';
import { SPEED_SCALES, OPPONENT_NAMES } from '../config/defaults.js';
import { loadSettings, saveSettings } from './ui/settings.js';
import {
  MainMenu,
  NewGameSetup,
  buildSettingsPanel,
  buildPause,
  buildGameOver,
} from './ui/menu.js';
import { buildHelpPanel } from './ui/help.js';

const HERO_ID = 0;
const BETTING_PHASES = ['preflop', 'flop', 'turn', 'river'];

let settings = loadSettings();
const sound = createSound({ muted: !settings.prefs.sound });

let game = null;
let brains = []; // AI per seat index (hero seat unused)
let aiTimer = null;
let currentSetup = null; // setup used for the active game (for rematch)
let session = 'menu'; // 'menu' | 'playing' | 'gameover'
let paused = false;
let modalPaused = false; // we paused the game ourselves to show an overlay
let gameOverShown = false;

const screenMenu = document.getElementById('screen-menu');
const screenGame = document.getElementById('screen-game');
const menuRoot = document.getElementById('menu-root');
const overlayRoot = document.getElementById('overlay-root');
const tableEl = document.getElementById('table');
const controlsEl = document.getElementById('controls');
const historyEl = document.getElementById('history');
const nextBtn = document.getElementById('btn-next');
const pauseBtn = document.getElementById('btn-pause');
const settingsBtn = document.getElementById('btn-settings');
const quitBtn = document.getElementById('btn-quit');
const helpBtn = document.getElementById('btn-help');

const view = new TableView(tableEl, { heroId: HERO_ID });
const log = new HistoryLog(historyEl);
const legendEl = document.getElementById('legend');
if (legendEl) createLegend(legendEl);
const panel = new ActionPanel(controlsEl, {
  onAction: (action) => humanAct(action),
});

// ------------------------------------------------------------------ screens

function showScreen(name) {
  screenMenu.hidden = name !== 'menu';
  screenGame.hidden = name !== 'game';
}

function showOverlay(node) {
  overlayRoot.innerHTML = '';
  const ov = document.createElement('div');
  ov.className = 'overlay';
  const panelEl = document.createElement('div');
  panelEl.className = 'overlay-panel';
  panelEl.append(node);
  ov.append(panelEl);
  overlayRoot.append(ov);
}

function hideOverlay() {
  overlayRoot.innerHTML = '';
}

// --------------------------------------------------------------- settings

function persist() {
  saveSettings(settings);
}

/** Apply persisted prefs to the live page (theme, speed, sound). */
function applyPrefs() {
  document.body.dataset.theme = settings.prefs.theme;
  document.body.dataset.speed = settings.prefs.speed;
  sound.setMuted(!settings.prefs.sound);
  syncThemePicker();
}

function syncThemePicker() {
  for (const btn of document.querySelectorAll('.theme-picker .swatch')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.theme === settings.prefs.theme));
  }
}

// --------------------------------------------------------- modal pausing
//
// Settings/Help are overlays over a live table: pause the game while they are
// open so the AI cannot act out of sight, then resume exactly where we left
// off. A modal opened from the pause menu returns to the pause menu instead.

function pauseForModal() {
  if (session !== 'playing' || !game) return false;
  if (paused) return modalPaused;
  paused = true;
  modalPaused = true;
  stopAi();
  draw();
  return true;
}

function closeModal() {
  if (modalPaused) {
    modalPaused = false;
    resumeGame();
    return;
  }
  if (paused) {
    showOverlay(
      buildPause({ onResume: resumeGame, onSettings: () => openSettings(true), onQuit: quitToMenu })
    );
    return;
  }
  hideOverlay();
}

function openSettings(fromPause) {
  if (!fromPause) pauseForModal();
  showOverlay(
    buildSettingsPanel({
      prefs: settings.prefs,
      onChange: (patch) => {
        Object.assign(settings.prefs, patch);
        applyPrefs();
        persist();
      },
      onClose: () => {
        if (fromPause && paused) {
          showOverlay(
            buildPause({ onResume: resumeGame, onSettings: () => openSettings(true), onQuit: quitToMenu })
          );
        } else {
          closeModal();
        }
      },
    })
  );
}

// Rules/terms help overlay ("?" in the header).
function openHelp() {
  pauseForModal();
  showOverlay(buildHelpPanel({ onClose: closeModal }));
}

// Header theme picker stays in sync with the settings "card style".
for (const btn of document.querySelectorAll('.theme-picker .swatch')) {
  btn.addEventListener('click', () => {
    settings.prefs.theme = btn.dataset.theme;
    applyPrefs();
    persist();
  });
}

// ------------------------------------------------------------- main menu

function showMainMenu() {
  session = 'menu';
  paused = false;
  hideOverlay();
  showScreen('menu');
  new MainMenu(menuRoot, {
    onNewGame: showSetup,
    onSettings: () => openSettings(false),
  });
}

function launchSecretGame() {
  fetch('/api/secret', { method: 'POST' })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error('unavailable'))))
    .then((data) => {
      if (data && data.url) window.location.href = data.url;
    })
    .catch(() => {
      // Hidden trigger: fail silently into the normal setup screen.
    });
}

function showSetup() {
  showScreen('menu');
  new NewGameSetup(
    menuRoot,
    {
      onStart: (setup) => startGame(setup),
      onSecret: launchSecretGame,
      onBack: showMainMenu,
    },
    settings
  );
}

// -------------------------------------------------------------- game flow

function newGame(setup) {
  stopAi();
  currentSetup = setup;
  settings.setup = { ...setup };
  persist();
  game = new Game({
    seed: (Date.now() ^ 0x5eed) >>> 0,
    smallBlind: setup.smallBlind,
    bigBlind: setup.bigBlind,
    players: [
      { name: 'You', stack: setup.stack },
      ...Array.from({ length: setup.opponents }, (_, i) => ({
        name: OPPONENT_NAMES[i] ?? `Seat ${i + 2}`,
        stack: setup.stack,
      })),
    ],
  });
  brains = game.players.map((p, i) =>
    i === HERO_ID
      ? null
      : createAi({
          name: p.name,
          difficulty: setup.difficulties[i - 1] ?? 'medium',
          seed: 100 + i,
        })
  );
  log.clear();
}

function startGame(setup) {
  newGame(setup);
  session = 'playing';
  paused = false;
  modalPaused = false;
  gameOverShown = false;
  hideOverlay();
  showScreen('game');
  draw();
  nextHand(); // deal the first hand
}

function quitToMenu() {
  stopAi();
  game = null;
  brains = [];
  paused = false;
  modalPaused = false;
  showMainMenu();
}

function nameOf(playerId) {
  return game.players.find((p) => p.id === playerId)?.name ?? `Seat ${playerId}`;
}

function isHeroTurn(state) {
  return (
    BETTING_PHASES.includes(state.phase) &&
    state.currentIndex === HERO_ID &&
    !state.gameOver
  );
}

function draw() {
  if (!game) return;
  const state = game.getState();
  view.render(state);
  log.render(state, nameOf);

  let legal = null;
  if (isHeroTurn(state) && !paused) {
    try {
      legal = game.legalActions();
    } catch {
      legal = null;
    }
  }
  const hero = state.players.find((p) => p.id === HERO_ID);
  panel.update({
    state,
    legal,
    heroId: HERO_ID,
    potSize: totalPot(state.players),
    heroBet: hero?.bet ?? 0,
    enabled: !paused,
    paused,
  });

  if (state.gameOver) {
    nextBtn.textContent = 'Main menu';
    nextBtn.disabled = false;
    nextBtn.hidden = false;
    if (!gameOverShown) {
      gameOverShown = true;
      session = 'gameover';
      showGameOver(state);
    }
  } else {
    nextBtn.textContent = 'Deal next hand';
    nextBtn.disabled = state.phase !== 'hand-over';
    // Only offer the next deal between hands; hide it while a hand is live.
    nextBtn.hidden = state.phase !== 'hand-over';
  }
}

// ------------------------------------------------------------- game over

function showGameOver(state) {
  const standings = [...state.players].sort((a, b) => b.stack - a.stack);
  showOverlay(
    buildGameOver({
      standings,
      heroId: HERO_ID,
      onRematch: () => startGame(currentSetup),
      onMenu: quitToMenu,
    })
  );
}

// ---------------------------------------------------------------- sounds

function playEventSound(rec, state) {
  if (!rec) return;
  switch (rec.event) {
    case 'blind':
      sound.play('chip');
      break;
    case 'check':
      sound.play('check');
      break;
    case 'call':
      sound.play(rec.allIn ? 'allin' : 'chip');
      break;
    case 'raise':
      sound.play(rec.allIn ? 'allin' : 'chip');
      break;
    case 'fold':
      sound.play('fold');
      break;
    case 'street':
      sound.play('deal');
      break;
    case 'hand-over': {
      const heroWon = (rec.winners ?? []).includes(HERO_ID);
      if (rec.showdown) {
        sound.play('flip');
        sound.play(heroWon ? 'win' : 'lose');
      } else if (heroWon) {
        sound.play('win');
      }
      break;
    }
    default:
      break;
  }
}

// ------------------------------------------------------------- game loop

function stopAi() {
  if (aiTimer != null) {
    clearTimeout(aiTimer);
    aiTimer = null;
  }
}

/** Apply an action for whoever's turn it is, with sounds + refresh. */
function applyAction(action) {
  const stateBefore = game.getState();
  const streetBefore = stateBefore.community.length;
  try {
    game.act(action);
  } catch (err) {
    if (err instanceof GameError) {
      panel.showError(err.message);
      return false;
    }
    throw err;
  }
  const stateAfter = game.getState();
  playEventSound(stateAfter.history[stateAfter.history.length - 1], stateAfter);
  if (stateAfter.community.length > streetBefore) sound.play('deal');
  draw();
  return true;
}

/** If an AI is up next, schedule its decision; otherwise wait for the hero. */
function pump() {
  stopAi();
  if (paused || !game) return;
  const state = game.getState();
  if (!BETTING_PHASES.includes(state.phase) || state.gameOver) return;
  if (state.currentIndex === HERO_ID) return; // hero's turn — panel is live
  const scale = SPEED_SCALES[settings.prefs.speed] ?? 1;
  const delay = Math.round((600 + Math.floor(Math.random() * 700)) * scale);
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (paused || !game) return;
    const st = game.getState();
    if (!BETTING_PHASES.includes(st.phase) || st.gameOver) return;
    if (st.currentIndex === HERO_ID) return;
    const brain = brains[st.currentIndex];
    if (!brain) return;
    const legal = game.legalActions();
    const action = brain.decide(publicView(game, st.currentIndex), legal);
    applyAction(action);
    pump();
  }, delay);
}

function humanAct(action) {
  if (paused || !game) return;
  stopAi();
  const ok = applyAction(action);
  if (ok) pump();
}

function nextHand() {
  if (!game) return;
  stopAi();
  if (game.gameOver) {
    // Game-over overlay owns the flow now; the footer button returns to menu.
    showMainMenu();
    return;
  }
  if (game.getState().phase === 'hand-over') {
    game.startHand();
    sound.play('deal');
    draw();
    pump();
  }
}

nextBtn.addEventListener('click', nextHand);

// ------------------------------------------------------------ pause/resume

function pauseGame() {
  if (!game || session === 'menu' || paused) return;
  paused = true;
  stopAi();
  draw(); // disables the action panel while paused
  showOverlay(
    buildPause({
      onResume: resumeGame,
      onSettings: () => openSettings(true),
      onQuit: quitToMenu,
    })
  );
}

function resumeGame() {
  if (!paused) return;
  paused = false;
  modalPaused = false;
  hideOverlay();
  draw();
  pump(); // resume AI pacing if it was an AI's turn
}

pauseBtn.addEventListener('click', pauseGame);
settingsBtn.addEventListener('click', () => openSettings(false));
quitBtn.addEventListener('click', quitToMenu);
helpBtn.addEventListener('click', openHelp);

// ------------------------------------------------------------------- boot

applyPrefs();
showMainMenu();
