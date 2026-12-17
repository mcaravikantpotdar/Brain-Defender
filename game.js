/* ============================================================================
   BRAIN DEFENDER — GAME.JS
   Flat 90s question timer, post-answer review with Continue button until timer
   expires, strict per-class Moral Education JSON loading without cross-subject
   fallback, unlimited cannons per subject across 8 pads + 1 universal Castle
   Cannon, 1-to-1 subject demon matching, mixed subjects from Wave 1, uniform
   Lv. 1–3 main / Lv. 4–9 Endless upgrade caps, 10% HP Ultimate Storm, and
   1000g screen-wide Castle Cannon burst.
   ============================================================================ */

import {
  canonicalSubject,
  loadCombinedQuestionBank,
  generateProceduralMath
} from "./question-loader.js";
import {
  verifyStudentIdRemote,
  submitScoreRemote,
  refreshLeaderboardUI
} from "./leaderboard.js";

const VICTORY_WAVE = 6;
const WAVE_CLOCK_SECONDS = 90;
const QUESTION_TIMER_SECONDS = 90;
const STORM_MANA_COST = 100;
const REPAIR_GOLD_COST = 100;
const REPAIR_HP_GAIN = 100;
const CASTLE_BURST_GOLD_COST = 1000;
const MANA_GOLD_COST = 50;
const MANA_GAIN = 25;
const MANA_CAP = 100;
const CASTLE_CANNON_KEY = "castle";

const BASE_TOWER_SPECS = {
  maths: {
    key: "maths",
    label: "Maths Cannon",
    roleTag: "Maths Target",
    shortDesc: "Destroys Maths demons • Splash on higher levels",
    cost: 40,
    range: 108,
    rangeStep: 24,
    fireRate: 1.05,
    damage: 14,
    primary: "#fbbf24",
    accent: "#fef08a"
  },
  science: {
    key: "science",
    label: "Science Tesla",
    roleTag: "Science Target",
    shortDesc: "Destroys Science demons • Chain arc",
    cost: 45,
    range: 108,
    rangeStep: 24,
    fireRate: 0.78,
    damage: 12,
    primary: "#38bdf8",
    accent: "#bae6fd"
  },
  grammar: {
    key: "grammar",
    label: "Grammar Gale",
    roleTag: "Grammar Target",
    shortDesc: "Destroys Grammar demons • Slows targets",
    cost: 35,
    range: 108,
    rangeStep: 24,
    fireRate: 0.95,
    damage: 11,
    slowDuration: 2.6,
    slowFactor: 0.72,
    primary: "#22c55e",
    accent: "#86efac"
  },
  gk: {
    key: "gk",
    label: "GK Cryo-Prism",
    roleTag: "GK Target",
    shortDesc: "Destroys GK demons • Brief freeze",
    cost: 50,
    range: 126,
    rangeStep: 25,
    fireRate: 1.2,
    damage: 15,
    freezeBase: 0.6,
    primary: "#c084fc",
    accent: "#f3e8ff"
  },
  cs: {
    key: "cs",
    label: "Comp. Sc. Node",
    roleTag: "CS Target",
    shortDesc: "Destroys CS demons • Lv. 4–9 in Endless Mode",
    cost: 42,
    range: 114,
    rangeStep: 24,
    fireRate: 0.74,
    damage: 13,
    primary: "#2dd4bf",
    accent: "#99f6e4"
  }
};

const BUILD_PADS = [
  { x: 150, y: 125 }, { x: 305, y: 125 }, { x: 460, y: 125 }, { x: 615, y: 125 },
  { x: 225, y: 320 }, { x: 380, y: 320 }, { x: 535, y: 320 }, { x: 685, y: 320 }
];

const CASTLE_ANCHOR = { x: 802, y: 222 };

const PATH_SIEGE = [
  { x: 0, y: 222 },
  { x: 205, y: 222 },
  { x: 205, y: 68 },
  { x: 560, y: 68 },
  { x: 560, y: 382 },
  { x: 315, y: 382 },
  { x: 315, y: 222 },
  { x: 812, y: 222 }
];

const PATH_ASSAULT = [
  { x: 0, y: 222 },
  { x: 185, y: 222 },
  { x: 265, y: 74 },
  { x: 525, y: 74 },
  { x: 460, y: 376 },
  { x: 650, y: 376 },
  { x: 715, y: 222 },
  { x: 812, y: 222 }
];

const state = {
  user: null,
  mode: "siege",
  lang: "dual",
  endless: false,
  waveClearedCount: 0,
  failedAuthCount: 0,
  authCooldownUntil: 0,

  questions: [],
  recentIds: [],
  recentGenKeys: [],
  repoLoadedCount: 0,
  repoSyncLabel: "Bank: Syncing...",

  activeTowers: {},
  castleCannonInstalled: false,
  castleCannonLevel: 1,
  castleCannonCooldown: 0,
  castleCannonAngle: Math.PI,
  castleCannonRecoil: 0,

  hp: 100,
  gold: 105,
  mana: 45,
  wave: 1,
  score: 0,
  waveTimeLeft: WAVE_CLOCK_SECONDS,
  waveActive: false,
  modalOpen: false,
  submittingScore: false,

  selectedSubject: "",
  hoveredPad: -1,
  hoveredCastle: false,
  towers: [],
  demons: [],
  projectiles: [],
  zapArcs: [],
  stormEffects: [],
  particles: [],
  popups: [],
  spawnQueue: [],
  spawnDelay: 0,
  screenShake: 0,
  stormFlash: 0,
  worldTime: 0,

  wrongStreak: 0,
  tierOffset: 0,
  stats: {
    moral: { right: 0, asked: 0 }
  },

  currentChallenge: null,
  questionTicker: null
};

let lastHudValues = {
  gold: state.gold,
  mana: state.mana,
  score: state.score
};

function ensureStatBucket(subKey) {
  if (!subKey) return;
  if (!state.stats[subKey]) {
    state.stats[subKey] = { right: 0, asked: 0 };
  }
}

function getAvailableSubjectKeys() {
  return Object.keys(state.activeTowers);
}

function getRandomAvailableSubject() {
  const keys = getAvailableSubjectKeys();
  if (!keys.length) return "maths";
  return keys[Math.floor(Math.random() * keys.length)];
}

function getActivePath() {
  if (state.mode === "test90" || state.endless || state.wave >= 5 || state.wave % 3 === 0) {
    return PATH_ASSAULT;
  }
  return PATH_SIEGE;
}

function getDeployedCountForSubject(subjectKey) {
  return state.towers.filter(t => t.subject === subjectKey).length;
}

// 1-to-1 subject matching: each cannon destroys only its matching demon subject
function canHitDemon(subjectKey, d) {
  if (subjectKey === CASTLE_CANNON_KEY) return true;
  return canonicalSubject(d.subject) === canonicalSubject(subjectKey);
}

function damageDemon(d, dmg) {
  if (d.shield > 0) {
    const absorbed = Math.min(d.shield, dmg);
    d.shield -= absorbed;
    dmg -= absorbed;
    if (d.shield <= 0) {
      d.shield = 0;
      spawnBurst(d.x, d.y, "#93c5fd", 16);
      spawnPopup(d.x, d.y - 30, "SHIELD BROKEN!", "#93c5fd");
    }
  }
  d.hp -= dmg;
}

function applyEnemyKind(e, kind) {
  if (kind === "scout") {
    e.hp = e.maxHp = Math.max(12, Math.round(e.hp * 0.55));
    e.speed = Math.min(155, e.speed * 1.65);
    e.castleDamage = Math.max(6, Math.round(e.castleDamage * 0.7));
    e.goldReward = Math.max(5, e.goldReward - 2);
  } else if (kind === "brute") {
    e.hp = e.maxHp = Math.round(e.hp * 1.15);
    e.shield = e.maxShield = Math.round(e.hp * 0.6);
    e.speed = e.speed * 0.72;
    e.goldReward += 5;
    e.scoreReward += 15;
    e.castleDamage += 6;
  } else if (kind === "flyer") {
    e.hp = e.maxHp = Math.round(e.hp * 0.7);
    e.speed = e.speed * 1.1;
    e.goldReward += 4;
    e.scoreReward += 10;
  }
  e.kind = kind;
  e.isFlyer = kind === "flyer";
  e.isScout = kind === "scout" || Boolean(e.isScout);
  e.isBrute = kind === "brute";
  return e;
}

function pickEnemyKind(i, wave) {
  const flyersAllowed = Boolean(state.activeTowers.science || state.castleCannonInstalled);
  if (wave <= 2) {
    const pattern = ["normal", "scout", "normal", "brute", "scout", flyersAllowed ? "flyer" : "normal"];
    return pattern[i % pattern.length];
  }
  if (i % 6 === 5 && flyersAllowed) return "flyer";
  if (i % 5 === 3) return "brute";
  if (i % 4 === 1) return "scout";
  return "normal";
}

function padHitRadius() {
  const rect = canvas.getBoundingClientRect();
  const scale = canvas.width / (rect.width || canvas.width);
  return Math.min(60, Math.max(28, 22 * scale));
}

// Uniform cap across all subjects: Lv. 1–3 main game, Lv. 4–9 Endless Mode
function getMaxTowerLevel() {
  return state.endless ? 9 : 3;
}

function getTowerRangeForLevel(spec, level) {
  const maxLvl = getMaxTowerLevel();
  const lvl = Math.max(1, Math.min(maxLvl, Number(level) || 1));
  const step = spec.rangeStep || 24;
  return Math.min(280, Math.round(spec.range + (lvl - 1) * step));
}

/* ============================================================================
1. LIGHTWEIGHT RETRO SOUND SYNTHESIS
   ============================================================================ */
const AudioCue = (() => {
  let ctx = null;
  function tone(freq, type = "sine", dur = 0.11, vol = 0.06) {
    try {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(vol, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + dur);
    } catch (_) {}
  }
  return {
    shoot: () => tone(520, "square", 0.05, 0.02),
    hit: () => tone(235, "sine", 0.05, 0.02),
    build: () => tone(440, "square", 0.09, 0.04),
    strike: () => {
      tone(740, "sawtooth", 0.09, 0.05);
      setTimeout(() => tone(1046.5, "sine", 0.14, 0.06), 60);
    },
    storm: () => {
      tone(140, "sawtooth", 0.28, 0.09);
      setTimeout(() => tone(580, "square", 0.18, 0.07), 55);
      setTimeout(() => tone(980, "sine", 0.24, 0.08), 120);
    },
    win: () => {
      tone(587.33, "sine", 0.11, 0.075);
      setTimeout(() => tone(880, "sine", 0.17, 0.075), 85);
    },
    lose: () => tone(180, "sawtooth", 0.22, 0.065)
  };
})();

/* ============================================================================
2. DIFFICULTY TIER SCALING & FLAT 90s QUESTION TIMER
   ============================================================================ */
function computeTier() {
  let base = 1;
  if (state.wave === 2) base = 2;
  else if (state.wave === 3 || state.wave === 4) base = 3;
  else if (state.wave >= 5) base = 4;

  if (state.wave === 1 && !state.endless) return 1;
  return Math.max(1, Math.min(4, base + state.tierOffset));
}

function tierLabel(t) {
  const map = {
    1: "Tier 1: Super Easy",
    2: "Tier 2: Foundation",
    3: "Tier 3: Challenge",
    4: "Tier 4: Master / Boss"
  };
  return map[t] || "Tier 1: Super Easy";
}

function questionDuration() {
  return QUESTION_TIMER_SECONDS;
}

/* ============================================================================
3. QUESTION BANK LOADING & STRICT SELECTION
   ============================================================================ */
function updateRepoBadge() {
  const badge = document.getElementById("hudRepoBadge");
  if (!badge) return;
  badge.textContent = state.repoSyncLabel;
  badge.className = state.repoLoadedCount > 0 ? "badge ok" : "badge";
}

async function loadQuestionBank(forceRefresh = false) {
  const isDemo = Boolean(state.user?.isDemo);
  const bank = await loadCombinedQuestionBank(forceRefresh, isDemo);
  state.questions = bank.questions;
  state.repoLoadedCount = bank.repoLoadedCount;
  state.repoSyncLabel = bank.repoSyncLabel;
  updateRepoBadge();
}

function pickFromCandidates(pool, cls, tier) {
  const notRecent = pool.filter(q => !state.recentIds.includes(q.id));
  const working = notRecent.length > 0 ? notRecent : pool;

  const candidates = [
    working.filter(q => Number(q.class) === cls && Number(q.difficulty || 1) === tier),
    working.filter(q => Number(q.class) === cls && Math.abs(Number(q.difficulty || 1) - tier) === 1),
    working.filter(q => Number(q.class) === cls),
    working.filter(q => Math.abs(Number(q.class) - cls) === 1 && Number(q.difficulty || 1) === tier),
    working.filter(q => Math.abs(Number(q.class) - cls) === 1),
    working
  ].find(bucket => bucket.length > 0);

  if (!candidates || !candidates.length) return null;
  const picked = candidates[Math.floor(Math.random() * candidates.length)];
  state.recentIds.push(picked.id);
  if (state.recentIds.length > 40) state.recentIds.shift();
  return prepareShuffledQuestion(picked);
}

// Strict per-class Moral Education selection: no cross-subject fallback
function selectMoralQuestionForClass(cls) {
  const moralPool = state.questions.filter(
    q => Number(q.class) === Number(cls) && canonicalSubject(q.subject) === "moral"
  );
  if (!moralPool.length) return null;

  const notRecent = moralPool.filter(q => !state.recentIds.includes(q.id));
  const working = notRecent.length > 0 ? notRecent : moralPool;
  const picked = working[Math.floor(Math.random() * working.length)];
  state.recentIds.push(picked.id);
  if (state.recentIds.length > 40) state.recentIds.shift();
  return prepareShuffledQuestion(picked);
}

function selectQuestion(subject) {
  const cls = Number(state.user?.classNum || 10);
  const tier = computeTier();
  const normalizedSub = subject === CASTLE_CANNON_KEY
    ? getRandomAvailableSubject()
    : (canonicalSubject(subject) || subject);

  if (normalizedSub === "moral") {
    return selectMoralQuestionForClass(cls);
  }

  if (normalizedSub === "maths" && Math.random() < 0.45) {
    return prepareShuffledQuestion(generateProceduralMath(cls, tier, state.recentGenKeys));
  }

  let subPool = state.questions.filter(
    q => Number(q.class) === cls && (canonicalSubject(q.subject) || q.subject) === normalizedSub
  );
  if (subPool.length === 0) {
    subPool = state.questions.filter(q => (canonicalSubject(q.subject) || q.subject) === normalizedSub);
  }
  if (subPool.length === 0) {
    subPool = state.questions.filter(q => Number(q.class) === cls && canonicalSubject(q.subject) !== "moral");
  }
  if (subPool.length === 0) {
    return prepareShuffledQuestion(generateProceduralMath(cls, tier, state.recentGenKeys));
  }

  return pickFromCandidates(subPool, cls, tier) || prepareShuffledQuestion(generateProceduralMath(cls, tier, state.recentGenKeys));
}

function prepareShuffledQuestion(raw) {
  const len = raw.options.en.length;
  const order = Array.from({ length: len }, (_, idx) => idx);

  if (!raw.lockOrder) {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  }

  const hiOpts = Array.isArray(raw.options.hi) && raw.options.hi.length === len
    ? raw.options.hi
    : raw.options.en;

  return {
    ...raw,
    shuffledEn: order.map(i => raw.options.en[i]),
    shuffledHi: order.map(i => hiOpts[i]),
    shuffledAnswer: order.indexOf(raw.answerIndex),
    peekActive: false
  };
}

/* ============================================================================
4. DYNAMIC CLASS TOWER DECK + CASTLE CANNON TILE
   ============================================================================ */
function buildClassTowerDeck(classNum) {
  const cls = Number(classNum) || 10;
  const deck = {};
  const extraPalette = [
    { primary: "#2dd4bf", accent: "#99f6e4", roleTag: "Subject Target", shortDesc: "Destroys matching subject demons • Lv. 4–9 Endless" },
    { primary: "#f472b6", accent: "#fbcfe8", roleTag: "Subject Target", shortDesc: "Destroys matching subject demons • Lv. 4–9 Endless" },
    { primary: "#60a5fa", accent: "#bfdbfe", roleTag: "Subject Target", shortDesc: "Destroys matching subject demons • Lv. 4–9 Endless" }
  ];
  let extraIdx = 0;

  state.questions
    .filter(q => q.sourceType === "repo" && Number(q.class) === cls)
    .forEach(q => {
      const subjKey = canonicalSubject(q.subject) || q.subject;
      if (!subjKey || subjKey === "moral" || deck[subjKey]) return;

      ensureStatBucket(subjKey);
      const label = String(q.subjectLabel || subjKey).trim();
      const base = BASE_TOWER_SPECS[subjKey];

      if (base) {
        deck[subjKey] = {
          ...base,
          label,
          roleTag: `${label} Target`,
          shortDesc: `Destroys ${label} demons • Lv. 4–9 in Endless`,
          hasRepoBoost: true,
          cost: Math.max(28, base.cost - 4),
          damage: base.damage + 2,
          upgradeDmgBonus: 14
        };
      } else {
        const pal = extraPalette[extraIdx++ % extraPalette.length];
        deck[subjKey] = {
          key: subjKey,
          label,
          roleTag: `${label} Target`,
          shortDesc: pal.shortDesc,
          cost: 42,
          range: 114,
          rangeStep: 24,
          fireRate: 0.74,
          damage: 14,
          upgradeDmgBonus: 14,
          primary: pal.primary,
          accent: pal.accent,
          hasRepoBoost: true
        };
      }
    });

  state.activeTowers = deck;
  const keys = Object.keys(deck);
  if (!deck[state.selectedSubject] && state.selectedSubject !== CASTLE_CANNON_KEY) {
    state.selectedSubject = keys[0] || CASTLE_CANNON_KEY;
  }
  renderTowerPicker();
  refreshMastery();
}

function renderTowerPicker() {
  const container = document.getElementById("towerPicker");
  const entries = Object.values(state.activeTowers);
  const openPads = Math.max(0, BUILD_PADS.length - state.towers.length);
  const maxLvl = getMaxTowerLevel();

  const subjectCardsHtml = entries.map((t, idx) => {
    const deployed = getDeployedCountForSubject(t.key);
    const sel = t.key === state.selectedSubject ? "selected" : "";
    const boostCls = t.hasRepoBoost ? "boosted" : "";

    return `
      <button type="button" class="tower-card ${sel} ${boostCls}" data-subject="${t.key}">
        <div class="tower-card-top">
          <span class="tower-card-name">${idx + 1}. ${t.label}</span>
          <span class="tower-card-cost">${t.cost}g</span>
        </div>
        <span class="tower-card-desc"><strong>${t.roleTag}:</strong> ${t.shortDesc}</span>
        <div class="tower-card-meta">
          <span class="tower-card-count">${deployed} deployed • ${openPads} pads free</span>
          <span class="tower-card-tag">Max Lv.${maxLvl}</span>
        </div>
      </button>
    `;
  }).join("");

  const castleSel = state.selectedSubject === CASTLE_CANNON_KEY ? "selected" : "";
  const castleCost = state.castleCannonInstalled ? 90 : 85;
  const castleStatus = state.castleCannonInstalled
    ? `Mounted Lv.${state.castleCannonLevel}/${maxLvl}`
    : "Castle Slot Ready";

  const castleCardHtml = `
    <button type="button" class="tower-card castle-card ${castleSel}" data-subject="${CASTLE_CANNON_KEY}">
      <div class="tower-card-top">
        <span class="tower-card-name">🏰 Castle Cannon</span>
        <span class="tower-card-cost">${castleCost}g</span>
      </div>
      <span class="tower-card-desc"><strong>Any Demon + Random Quiz:</strong> Hits any enemy • 1000g wipes screen</span>
      <div class="tower-card-meta">
        <span class="tower-card-count">${castleStatus}</span>
        <span class="tower-card-tag" style="background:rgba(251,191,36,0.2); color:#fde047;">Omni</span>
      </div>
    </button>
  `;

  if (!entries.length) {
    container.innerHTML =
      `<div class="hint-text" style="padding:8px 4px;">No subject JSON folders found for Class ${state.user?.classNum || 10} in Multi-Class-Quiz.</div>` +
      castleCardHtml;
  } else {
    container.innerHTML = subjectCardsHtml + castleCardHtml;
  }

  container.querySelectorAll(".tower-card").forEach(card => {
    card.addEventListener("click", () => {
      container.querySelectorAll(".tower-card").forEach(c => c.classList.remove("selected"));
      card.classList.add("selected");
      state.selectedSubject = card.dataset.subject;
    });
  });
}

/* ============================================================================
5. AUTHENTICATION & MATCH FLOW
   ============================================================================ */
function showEntryMessage(msg, isError = false) {
  const el = document.getElementById("entryNotice");
  el.textContent = msg;
  el.className = isError ? "auth-status err" : "auth-status";
}

async function handleVerifyLogin() {
  const now = Date.now();
  if (now < state.authCooldownUntil) {
    const secs = Math.ceil((state.authCooldownUntil - now) / 1000);
    showEntryMessage(`Too many tries. Please wait ${secs}s.`, true);
    return;
  }

  const input = document.getElementById("studentIdInput");
  const digits = input.value.replace(/\D/g, "");
  input.value = digits;

  if (digits.length < 10 || digits.length > 12) {
    state.failedAuthCount++;
    if (state.failedAuthCount >= 3) {
      state.authCooldownUntil = Date.now() + 30000;
      state.failedAuthCount = 0;
    }
    showEntryMessage("Please enter a valid Student ID.", true);
    return;
  }

  const btn = document.getElementById("verifyEnterBtn");
  btn.disabled = true;
  showEntryMessage("Checking Student ID...", false);

  try {
    const data = await verifyStudentIdRemote(digits);
    if (data.ok && data.student) {
      state.failedAuthCount = 0;
      const cls = Number(document.getElementById("classSelect").value) || 10;
      state.user = {
        pen: String(data.student.pen),
        name: String(data.student.name || "Defender"),
        school: String(data.student.school || ""),
        classNum: cls,
        isDemo: false
      };
      await loadQuestionBank(false);
      enterArena();
    } else {
      state.failedAuthCount++;
      if (state.failedAuthCount >= 3) {
        state.authCooldownUntil = Date.now() + 30000;
        state.failedAuthCount = 0;
      }
      showEntryMessage(data.message || "Student ID not found.", true);
    }
  } catch (_) {
    showEntryMessage("Unable to reach server right now. Please try again.", true);
  } finally {
    btn.disabled = false;
  }
}

async function handleDemoLogin() {
  const cls = Number(document.getElementById("classSelect").value) || 10;
  state.user = {
    pen: "DEMO",
    name: "Demo Explorer",
    school: "",
    classNum: cls,
    isDemo: true
  };
  await loadQuestionBank(false);
  enterArena();
}

function enterArena() {
  document.getElementById("entryScreen").style.display = "none";
  document.getElementById("arenaScreen").style.display = "flex";
  document.getElementById("liveLangSelect").value = state.lang;
  updateRepoBadge();

  document.getElementById("hudPlayerName").textContent = state.user.name;
  document.getElementById("hudClassMode").textContent =
    `CLASS ${state.user.classNum} • ${state.mode === "test90" ? "90S TEST" : "SIEGE"}`;

  const statusBadge = document.getElementById("hudModeStatus");
  if (state.user.isDemo) {
    statusBadge.textContent = "Demo • Not Saved";
    statusBadge.className = "badge demo";
  } else {
    statusBadge.textContent = state.user.school ? `Verified • ${state.user.school}` : "Verified";
    statusBadge.className = "badge ok";
  }

  const isTest90 = state.mode === "test90";
  document.getElementById("hudTimerChip").style.display = isTest90 ? "flex" : "none";
  document.getElementById("arenaHintText").innerHTML = isTest90
    ? `<strong>90s Test Mode:</strong> <strong>8 pads</strong> • <strong>Lv. 1–3</strong> main / <strong>Lv. 4–9</strong> Endless • <strong>Castle Cannon</strong> hits any enemy + <strong>1000g</strong> wipes screen • <strong>100g → +100 HP</strong>`
    : `<strong>8 pads</strong> • <strong>Lv. 1–3</strong> main / <strong>Lv. 4–9</strong> Endless • <strong>Castle Cannon</strong> hits any enemy + <strong>1000g</strong> wipes screen • <strong>100g → +100 HP</strong>`;

  buildClassTowerDeck(state.user.classNum);
  resetMatch(false);
  refreshLeaderboardUI(state.user);
  requestAnimationFrame(renderLoop);
}

function resetMatch(startEndless) {
  const preservedGold = startEndless ? state.gold : 105;
  const preservedMana = startEndless ? state.mana : 45;
  const preservedScore = startEndless ? state.score : 0;

  if (!startEndless) {
    state.hp = 100;
    state.waveClearedCount = 0;
    state.wrongStreak = 0;
    state.tierOffset = 0;
    state.castleCannonInstalled = false;
    state.castleCannonLevel = 1;
    state.castleCannonCooldown = 0;
    state.castleCannonRecoil = 0;
    state.stats = {
      moral: { right: 0, asked: 0 }
    };
    Object.keys(state.activeTowers).forEach(k => ensureStatBucket(k));
  } else {
    const maxLvl = getMaxTowerLevel();
    if (state.castleCannonLevel > maxLvl) state.castleCannonLevel = maxLvl;
    state.towers.forEach(t => {
      if (t.level > maxLvl) t.level = maxLvl;
    });
  }

  state.gold = preservedGold;
  state.mana = preservedMana;
  state.score = preservedScore;
  state.wave = startEndless ? VICTORY_WAVE + 1 : 1;
  state.endless = Boolean(startEndless);
  state.waveTimeLeft = WAVE_CLOCK_SECONDS;
  state.waveActive = false;
  state.modalOpen = false;
  state.submittingScore = false;

  state.towers = [];
  state.demons = [];
  state.projectiles = [];
  state.zapArcs = [];
  state.stormEffects = [];
  state.particles = [];
  state.popups = [];
  state.spawnQueue = [];
  state.screenShake = 0;
  state.stormFlash = 0;

  lastHudValues = {
    gold: state.gold,
    mana: state.mana,
    score: state.score
  };

  const waveBtn = document.getElementById("startWaveBtn");
  waveBtn.disabled = false;
  waveBtn.textContent = `Start Wave ${state.wave}${state.wave % 3 === 0 ? " (Boss)" : ""}`;

  renderTowerPicker();
  refreshHud(false);
  refreshMastery();

  if (startEndless) {
    spawnPopup(440, 180, "ENDLESS MODE • ALL CANNONS UNLOCK LV. 4–9!", "#e879f9");
  }

  if (state.mode === "test90") {
    beginWave();
  }
}

function handleRepairCastleHp() {
  if (state.modalOpen || state.submittingScore) return;
  if (state.gold < REPAIR_GOLD_COST) {
    spawnPopup(795, 175, `Need ${REPAIR_GOLD_COST}g!`, "#fb7185");
    return;
  }

  state.gold -= REPAIR_GOLD_COST;
  state.hp += REPAIR_HP_GAIN;
  AudioCue.build();
  spawnBurst(802, 222, "#4ade80", 16);
  spawnPopup(795, 175, `+${REPAIR_HP_GAIN} HP (-${REPAIR_GOLD_COST}g)`, "#4ade80");
  refreshHud(true);
}

function handleBuyMana() {
  if (state.modalOpen || state.submittingScore) return;
  if (state.mana >= MANA_CAP) {
    spawnPopup(780, 140, "MANA FULL!", "#c4b5fd");
    return;
  }
  if (state.gold < MANA_GOLD_COST) {
    spawnPopup(780, 140, `Need ${MANA_GOLD_COST}g!`, "#fb7185");
    return;
  }
  const gain = Math.min(MANA_GAIN, MANA_CAP - state.mana);
  state.gold -= MANA_GOLD_COST;
  state.mana += gain;
  AudioCue.build();
  spawnBurst(830, 150, "#a5b4fc", 18);
  spawnPopup(780, 140, `+${gain} mana`, "#c4b5fd", 16);
  refreshHud(true);
}

function handleCastleCannonAction() {
  if (state.modalOpen || state.submittingScore) return;
  const maxLvl = getMaxTowerLevel();

  if (!state.castleCannonInstalled) {
    const cost = 85;
    if (state.gold < cost) {
      spawnPopup(CASTLE_ANCHOR.x, CASTLE_ANCHOR.y - 45, `Need ${cost}g!`, "#fb7185");
      return;
    }
    const randomSub = getRandomAvailableSubject();
    openQuestionPrompt({
      subject: randomSub,
      headerText: `MOUNT CASTLE CANNON (${cost}g • RANDOM SUBJECT)`,
      onSuccess: (swift) => {
        if (state.castleCannonInstalled || state.gold < cost) return;
        state.gold -= cost;
        state.castleCannonInstalled = true;
        state.castleCannonLevel = 1;
        AudioCue.build();
        spawnBurst(CASTLE_ANCHOR.x, CASTLE_ANCHOR.y - 25, "#fde047", 20);
        spawnPopup(CASTLE_ANCHOR.x, CASTLE_ANCHOR.y - 52, swift ? "CASTLE CANNON READY!" : "CASTLE CANNON BUILT!", "#fde047");
        renderTowerPicker();
        refreshHud(true);
      },
      onFail: () => {
        spawnPopup(CASTLE_ANCHOR.x, CASTLE_ANCHOR.y - 45, "Gold Kept — Try Again", "#cbd5e1");
      }
    });
    return;
  }

  if (state.castleCannonLevel >= maxLvl) {
    spawnPopup(
      CASTLE_ANCHOR.x,
      CASTLE_ANCHOR.y - 45,
      state.endless ? `MAX LV.${maxLvl}` : "MAX LV.3 (LV.9 IN ENDLESS)",
      "#fde047"
    );
    return;
  }

  const upgCost = 90;
  if (state.gold < upgCost) {
    spawnPopup(CASTLE_ANCHOR.x, CASTLE_ANCHOR.y - 45, `Need ${upgCost}g!`, "#fb7185");
    return;
  }

  const nextLvl = state.castleCannonLevel + 1;
  const randomSub = getRandomAvailableSubject();
  openQuestionPrompt({
    subject: randomSub,
    headerText: `UPGRADE CASTLE CANNON → LV.${nextLvl} (${upgCost}g)`,
    onSuccess: () => {
      if (state.gold < upgCost || state.castleCannonLevel >= maxLvl) return;
      state.gold -= upgCost;
      state.castleCannonLevel = nextLvl;
      AudioCue.build();
      spawnBurst(CASTLE_ANCHOR.x, CASTLE_ANCHOR.y - 25, "#fde047", 22);
      spawnPopup(CASTLE_ANCHOR.x, CASTLE_ANCHOR.y - 52, `CASTLE LV.${nextLvl}`, "#fde047");
      renderTowerPicker();
      refreshHud(true);
    },
    onFail: () => {
      spawnPopup(CASTLE_ANCHOR.x, CASTLE_ANCHOR.y - 45, "Gold Kept — Try Again", "#cbd5e1");
    }
  });
}

function triggerCastleScreenBurst() {
  if (state.modalOpen || state.submittingScore) return;
  if (state.gold < CASTLE_BURST_GOLD_COST) {
    spawnPopup(440, 190, `Need ${CASTLE_BURST_GOLD_COST}g for Castle Burst!`, "#fb7185");
    return;
  }

  state.gold -= CASTLE_BURST_GOLD_COST;
  state.castleCannonInstalled = true;
  state.castleCannonRecoil = 1.2;
  state.screenShake = 1.1;
  state.stormFlash = 0.75;
  AudioCue.storm();

  state.stormEffects.push({
    type: "ring",
    x: CASTLE_ANCHOR.x,
    y: CASTLE_ANCHOR.y - 20,
    radius: 20,
    maxRadius: 680,
    life: 0.75,
    maxLife: 0.75,
    color: "#fde047"
  });

  const slainCount = state.demons.length;
  let totalGoldGain = 0;
  let totalScoreGain = 0;

  state.demons.forEach(d => {
    totalGoldGain += d.goldReward || 0;
    totalScoreGain += d.scoreReward || 0;
    pushStormBolt(d.x, d.y, "#fde047");
    spawnBurst(d.x, d.y, "#fde047", 22);
    spawnPopup(d.x, d.y - 20, "💥 ANNIHILATED!", "#fde047");
  });

  state.demons = [];
  state.gold += totalGoldGain;
  state.score += totalScoreGain + slainCount * 15;

  spawnPopup(
    440,
    155,
    slainCount > 0
      ? `🏰 CASTLE BURST! ${slainCount} FOES DESTROYED (+${totalGoldGain}g)`
      : "🏰 CASTLE BURST FIRED! (-1000g)",
    "#fde047",
    15
  );
  renderTowerPicker();
  refreshHud(true);
}

/* ============================================================================
6. FULL-SCREEN QUESTION MODAL, 90s TIMER & POST-ANSWER REVIEW
   ============================================================================ */
function finishQuestionModal() {
  const ch = state.currentChallenge;
  if (!ch || ch.finished) return;
  ch.finished = true;
  clearInterval(state.questionTicker);
  state.questionTicker = null;

  document.getElementById("questionModal").classList.remove("open");
  state.modalOpen = false;
  state.currentChallenge = null;

  if (ch.answeredRight) {
    triggerTest90QuizStrike(ch.fastAnswer);
    if (ch.onSuccess) ch.onSuccess(ch.fastAnswer);
  } else if (ch.onFail) {
    ch.onFail();
  }
}

function openQuestionPrompt({ subject, headerText, onSuccess, onFail }) {
  const q = selectQuestion(subject);
  if (!q) {
    if (onFail) onFail();
    return;
  }

  const seconds = questionDuration();

  state.modalOpen = true;
  clearInterval(state.questionTicker);

  state.currentChallenge = {
    q,
    totalSec: seconds,
    leftSec: seconds,
    attempted: false,
    answeredRight: false,
    fastAnswer: false,
    finished: false,
    onSuccess,
    onFail
  };

  const displaySub = q.subjectLabel || headerText || `${subject.toUpperCase()}`;
  document.getElementById("qSubjectBadge").textContent = headerText || displaySub.toUpperCase();
  document.getElementById("qTierBadge").textContent =
    canonicalSubject(q.subject) === "moral" ? "Moral Values" : tierLabel(q.difficulty || computeTier());

  const meterWrap = document.getElementById("qMeterWrap");
  const timerBadge = document.getElementById("qTimerBadge");
  meterWrap.style.display = "block";
  timerBadge.textContent = `${seconds.toFixed(1)}s`;

  document.getElementById("qFeedbackArea").style.display = "none";
  document.getElementById("qFeedbackText").innerHTML = "";
  document.getElementById("peekLangBtn").style.display = state.lang === "dual" ? "none" : "inline-block";

  renderPromptBody();
  document.getElementById("questionModal").classList.add("open");

  updateQuestionTimerBar();
  state.questionTicker = setInterval(() => {
    const ch = state.currentChallenge;
    if (!ch || ch.finished) return;
    ch.leftSec -= 0.1;
    if (ch.leftSec <= 0) {
      ch.leftSec = 0;
      updateQuestionTimerBar();
      if (!ch.attempted) {
        resolveQuestion(-1);
      }
      finishQuestionModal();
    } else {
      updateQuestionTimerBar();
    }
  }, 100);
}

function updateQuestionTimerBar() {
  const ch = state.currentChallenge;
  if (!ch) return;
  const pct = Math.max(0, (ch.leftSec / ch.totalSec) * 100);
  const fill = document.getElementById("qMeterFill");
  fill.style.width = `${pct}%`;
  fill.style.background = pct > 45 ? "#22c55e" : (pct > 20 ? "#fbbf24" : "#fb7185");
  document.getElementById("qTimerBadge").textContent = `${ch.leftSec.toFixed(1)}s`;
}

function renderPromptBody() {
  const ch = state.currentChallenge;
  if (!ch) return;
  const q = ch.q;
  const enText = String(q.prompt?.en || "").trim();
  const hiText = String(q.prompt?.hi || "").trim();
  const hasDistinctHi = hiText && hiText !== enText;

  const isDual = state.lang === "dual";
  const showSecondary = isDual || q.peekActive;
  const primaryIsHi = state.lang === "hi";

  const promptBox = document.getElementById("qPromptArea");
  if (primaryIsHi) {
    const mainHi = hiText || enText;
    promptBox.innerHTML = `<div class="q-stem-main">${mainHi}</div>` +
      (showSecondary && enText !== mainHi ? `<div class="q-stem-sub">EN: ${enText}</div>` : "");
  } else {
    const mainEn = enText || hiText;
    promptBox.innerHTML = `<div class="q-stem-main">${mainEn}</div>` +
      (showSecondary && hasDistinctHi ? `<div class="q-stem-sub">हिन्दी: ${hiText}</div>` : "");
  }

  const choicesBox = document.getElementById("qChoicesArea");
  choicesBox.innerHTML = "";

  q.shuffledEn.forEach((enOpt, idx) => {
    const hiOpt = String(q.shuffledHi[idx] || enOpt).trim();
    const optHasDistinctHi = hiOpt && hiOpt !== enOpt;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "choice-opt";
    if (ch.attempted) {
      btn.disabled = true;
      if (idx === q.shuffledAnswer) btn.classList.add("correct");
      else if (idx === ch.chosenIdx) btn.classList.add("wrong");
    }

    if (primaryIsHi) {
      const mainChoice = hiOpt || enOpt;
      btn.innerHTML = (showSecondary && optHasDistinctHi)
        ? `<strong>${String.fromCharCode(65 + idx)}.</strong> ${mainChoice} <span style="color:var(--muted);">(${enOpt})</span>`
        : `<strong>${String.fromCharCode(65 + idx)}.</strong> ${mainChoice}`;
    } else {
      const mainChoice = enOpt || hiOpt;
      btn.innerHTML = (showSecondary && optHasDistinctHi)
        ? `<strong>${String.fromCharCode(65 + idx)}.</strong> ${mainChoice} <span style="color:var(--muted);">/ ${hiOpt}</span>`
        : `<strong>${String.fromCharCode(65 + idx)}.</strong> ${mainChoice}`;
    }
    btn.onclick = () => resolveQuestion(idx);
    choicesBox.appendChild(btn);
  });
}

function triggerTest90QuizStrike(swift) {
  if (state.mode !== "test90" || state.demons.length === 0) return;

  const target = state.demons.reduce((best, cur) =>
    (cur.wpIndex > best.wpIndex || (cur.wpIndex === best.wpIndex && cur.hp > best.hp)) ? cur : best
  , state.demons[0]);

  const strikeDmg = swift ? 38 : 24;
  damageDemon(target, strikeDmg);
  target.hitFlash = 0.22;

  AudioCue.strike();
  state.zapArcs.push({
    x1: CASTLE_ANCHOR.x,
    y1: CASTLE_ANCHOR.y,
    x2: target.x,
    y2: target.y,
    color: swift ? "#fde047" : "#38bdf8",
    life: 0.35
  });
  spawnBurst(target.x, target.y, swift ? "#fde047" : "#38bdf8", 16);
  spawnPopup(target.x, target.y - 20, `⚡ QUIZ STRIKE -${strikeDmg}!`, swift ? "#fde047" : "#38bdf8");

  state.demons.forEach(other => {
    if (other !== target && Math.hypot(other.x - target.x, other.y - target.y) <= 65) {
      damageDemon(other, Math.round(strikeDmg * 0.45));
      other.hitFlash = 0.14;
    }
  });
}

function resolveQuestion(choiceIdx) {
  const ch = state.currentChallenge;
  if (!ch || ch.attempted || ch.finished) return;
  ch.attempted = true;
  ch.chosenIdx = choiceIdx;

  const q = ch.q;
  const subKey = canonicalSubject(q.subject) || q.subject;
  const isRight = choiceIdx === q.shuffledAnswer;
  const fastAnswer = isRight && (ch.leftSec / ch.totalSec) >= 0.5;
  ch.answeredRight = isRight;
  ch.fastAnswer = fastAnswer;

  ensureStatBucket(subKey);
  state.stats[subKey].asked++;
  if (isRight) state.stats[subKey].right++;
  refreshMastery();

  const optionButtons = document.querySelectorAll("#qChoicesArea .choice-opt");
  optionButtons.forEach((b, i) => {
    b.disabled = true;
    if (i === q.shuffledAnswer) b.classList.add("correct");
    else if (i === choiceIdx) b.classList.add("wrong");
  });

  const fb = document.getElementById("qFeedbackArea");
  const fbText = document.getElementById("qFeedbackText");
  fb.style.display = "block";
  const expText = state.lang === "hi" && q.explanation?.hi ? q.explanation.hi : (q.explanation?.en || "");

  if (isRight) {
    AudioCue.win();
    state.wrongStreak = 0;
    if (state.tierOffset > 0 && Math.random() < 0.4) state.tierOffset--;

    const pts = fastAnswer ? 40 : 25;
    state.score += pts;
    const manaBefore = state.mana;
    state.mana = Math.min(MANA_CAP, state.mana + (fastAnswer ? 16 : 10));
    if (state.mana > manaBefore) spawnPopup(780, 140, `+${state.mana - manaBefore} mana`, "#c4b5fd", 16);

    const strikeNote = (state.mode === "test90" && state.demons.length > 0)
      ? " • Quiz Strike fired!"
      : "";

    fbText.innerHTML = `<strong style="color:#86efac;">${fastAnswer ? "Swift & Right! +" + pts + " pts" : "Correct! +" + pts + " pts"}${strikeNote}</strong> ${expText}`;
  } else {
    AudioCue.lose();
    state.wrongStreak++;
    if (state.wrongStreak >= 2) {
      state.tierOffset = Math.max(-1, state.tierOffset - 1);
      state.wrongStreak = 0;
    }
    fbText.innerHTML = `<strong style="color:#fda4af;">${choiceIdx === -1 ? "Time's Up!" : "Not Quite!"}</strong> ${expText}`;
  }

  refreshHud(true);
}

/* ============================================================================
7. WAVE SPAWNING (ALL AVAILABLE SUBJECTS MIXED FROM WAVE 1), TOWER BUILD/UPGRADE & SIMULATION LOOP
   ============================================================================ */
const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
let prevFrame = performance.now();

function spawnBurst(x, y, color, count = 10) {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = 35 + Math.random() * 115;
    state.particles.push({
      x, y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      life: 0.35 + Math.random() * 0.2,
      maxLife: 0.55,
      color,
      size: 2.2 + Math.random() * 2.5
    });
  }
}

function spawnPopup(x, y, text, color = "#fde047", size = 13) {
  state.popups.push({ x, y, text, color, size, life: 1.1, maxLife: 1.1 });
}

function beginWave() {
  if (state.waveActive || state.modalOpen || state.submittingScore) return;
  state.waveActive = true;
  state.waveTimeLeft = WAVE_CLOCK_SECONDS;
  const waveBtn = document.getElementById("startWaveBtn");
  waveBtn.disabled = true;
  waveBtn.textContent = state.mode === "test90" ? `Wave ${state.wave} Running (90s)...` : `Wave ${state.wave} In Progress...`;
  state.spawnQueue = [];

  const activePath = getActivePath();
  const isTest90 = state.mode === "test90";
  const subjects = getAvailableSubjectKeys();
  const mixPool = subjects.length > 0 ? subjects : ["maths"];

  const pickMixedSubject = (idx) => {
    if (idx < mixPool.length) return mixPool[idx];
    return mixPool[Math.floor(Math.random() * mixPool.length)];
  };

  if (!isTest90 && !state.endless && state.wave === 1) {
    const count = Math.max(4, mixPool.length * 2);
    for (let i = 0; i < count; i++) {
      const subKey = pickMixedSubject(i);
      const spec = state.activeTowers[subKey] || BASE_TOWER_SPECS[subKey];
      state.spawnQueue.push({
        subject: subKey,
        subjectLabel: spec?.label || subKey.toUpperCase(),
        color: spec?.primary || "#fb923c",
        hp: 26,
        maxHp: 26,
        speed: 26,
        goldReward: 8,
        scoreReward: 22,
        castleDamage: 10,
        isBoss: false,
        isScout: i === 0,
        path: activePath
      });
    }
    state.spawnDelay = 0.35;
  } else if (!isTest90 && !state.endless && state.wave === 2) {
    const count = Math.max(6, mixPool.length * 2);
    for (let i = 0; i < count; i++) {
      const subKey = pickMixedSubject(i);
      const spec = state.activeTowers[subKey] || BASE_TOWER_SPECS[subKey];
      state.spawnQueue.push(applyEnemyKind({
        subject: subKey,
        subjectLabel: spec?.label || subKey.toUpperCase(),
        color: spec?.primary || "#fb923c",
        hp: 40,
        maxHp: 40,
        speed: 34,
        goldReward: 9,
        scoreReward: 28,
        castleDamage: 12,
        isBoss: false,
        isScout: false,
        path: activePath
      }, pickEnemyKind(i, 2)));
    }
    state.spawnDelay = 0.3;
  } else {
    const isBossWave = state.wave % 3 === 0;
    const powerScale = Math.max(1, state.wave - (isTest90 ? 0 : 1));
    const baseCount = isTest90
      ? (isBossWave ? 5 + state.wave : 5 + Math.round(state.wave * 1.4))
      : (isBossWave ? 5 + state.wave : 5 + Math.round(state.wave * 1.7));
    const count = Math.max(baseCount, mixPool.length);

    for (let i = 0; i < count; i++) {
      const subKey = pickMixedSubject(i);
      const spec = state.activeTowers[subKey] || BASE_TOWER_SPECS[subKey];
      const boss = isBossWave && i === count - 1;
      const miniGuard = isBossWave && i === count - 2 && state.wave >= 6;
      const baseHp = boss
        ? 210 + powerScale * 90
        : (miniGuard ? 110 + powerScale * 34 : 34 + powerScale * 20 + Math.pow(powerScale, 2) * 4.6);
      const hp = isTest90 ? Math.round(baseHp * 0.88) : Math.round(baseHp);

      const speed = boss
        ? Math.min(64, (isTest90 ? 33 : 28) + powerScale * 2.8)
        : Math.min(115, (isTest90 ? 38 : 30) + powerScale * 5.2);

      const foe = {
        subject: subKey,
        subjectLabel: spec?.label || subKey.toUpperCase(),
        color: spec?.primary || "#fb923c",
        hp,
        maxHp: hp,
        speed,
        goldReward: boss ? 32 : (miniGuard ? 16 : 8 + Math.min(8, powerScale)),
        scoreReward: boss ? 150 : 25 + powerScale * 6,
        castleDamage: boss ? 32 : 12 + Math.min(18, powerScale * 2),
        isBoss: boss || miniGuard,
        isScout: false,
        path: activePath
      };
      state.spawnQueue.push(isBossWave ? foe : applyEnemyKind(foe, pickEnemyKind(i, state.wave)));
    }
    state.spawnDelay = 0.25;
  }

  refreshHud(false);
}

function buildSkyLightningBolt(targetX, targetY) {
  const startX = targetX + (Math.random() - 0.5) * 90;
  const pts = [{ x: startX, y: 0 }];
  const segments = 9;
  for (let s = 1; s < segments; s++) {
    const t = s / segments;
    const bx = startX + (targetX - startX) * t + (Math.random() - 0.5) * 40;
    const by = targetY * t;
    pts.push({ x: bx, y: by });
  }
  pts.push({ x: targetX, y: targetY });
  return pts;
}

function buildBoltBranches(points) {
  const branches = [];
  for (let i = 2; i < points.length - 2; i += 2) {
    if (Math.random() < 0.6) {
      const p = points[i];
      const dir = Math.random() < 0.5 ? -1 : 1;
      branches.push([
        p,
        { x: p.x + dir * (14 + Math.random() * 18), y: p.y + 14 + Math.random() * 12 },
        { x: p.x + dir * (26 + Math.random() * 22), y: p.y + 30 + Math.random() * 16 }
      ]);
    }
  }
  return branches;
}

function pushStormBolt(x, y, color) {
  const points = buildSkyLightningBolt(x, y);
  state.stormEffects.push({
    type: "bolt",
    points,
    branches: buildBoltBranches(points),
    life: 0.7,
    maxLife: 0.7,
    color
  });
}

// 100-Mana Ultimate Storm reduces every active enemy's HP down to 10%
function triggerUltimateStorm() {
  if (state.mana < STORM_MANA_COST || state.modalOpen || state.submittingScore) return;
  const pickedSub = getRandomAvailableSubject();

  openQuestionPrompt({
    subject: pickedSub,
    headerText: "⚡ ULTIMATE STORM (100 MANA) • ANSWER TO UNLEASH",
    onSuccess: () => {
      if (state.mana < STORM_MANA_COST) return;
      state.mana -= STORM_MANA_COST;
      state.screenShake = 1.0;
      state.stormFlash = 0.8;
      AudioCue.storm();

      state.stormEffects.push({
        type: "ring",
        x: 440,
        y: 225,
        radius: 18,
        maxRadius: 520,
        life: 0.8,
        maxLife: 0.8,
        color: "#e879f9"
      });
      [120, 330, 560, 760].forEach((bx, idx) => {
        pushStormBolt(bx + (Math.random() - 0.5) * 60, 200 + Math.random() * 200, idx % 2 === 0 ? "#a5f3fc" : "#f0abfc");
      });

      state.demons.forEach((d, idx) => {
        const tenPctHp = Math.max(1, Math.round(d.maxHp * 0.1));
        const prevHp = d.hp;
        d.hp = Math.min(d.hp, tenPctHp);
        d.shield = 0;
        d.hitFlash = 0.28;
        d.freezeTimer = Math.max(d.freezeTimer || 0, 0.75);

        pushStormBolt(d.x, d.y, idx % 2 === 0 ? "#38bdf8" : "#f0abfc");
        state.stormEffects.push({
          type: "ring",
          x: d.x,
          y: d.y,
          radius: 8,
          maxRadius: 68,
          life: 0.48,
          maxLife: 0.48,
          color: "#fde047"
        });
        spawnBurst(d.x, d.y, "#e879f9", 22);
        const reducedBy = Math.max(0, prevHp - d.hp);
        spawnPopup(d.x, d.y - 22, `⚡ 10% HP (-${reducedBy})`, "#f0abfc");
      });

      if (state.demons.length === 0) {
        [240, 440, 640].forEach((bx, idx) => {
          pushStormBolt(bx, 222, idx % 2 === 0 ? "#38bdf8" : "#f0abfc");
          spawnBurst(bx, 222, "#38bdf8", 18);
        });
      }

      state.score += 75;
      spawnPopup(440, 175, "⚡ ULTIMATE STORM! FOES REDUCED TO 10% HP", "#f0abfc");
      refreshHud(true);
    }
  });
}

function handleBoardClick(evt) {
  if (state.modalOpen || state.submittingScore) return;
  const rect = canvas.getBoundingClientRect();
  const px = (evt.clientX - rect.left) * (canvas.width / rect.width);
  const py = (evt.clientY - rect.top) * (canvas.height / rect.height);

  // Check universal Castle Cannon click on the castle
  if (Math.hypot(px - CASTLE_ANCHOR.x, py - (CASTLE_ANCHOR.y - 25)) <= 46) {
    handleCastleCannonAction();
    return;
  }

  const hitR = padHitRadius();
  const maxLvl = getMaxTowerLevel();

  for (let idx = 0; idx < BUILD_PADS.length; idx++) {
    const pad = BUILD_PADS[idx];
    if (Math.hypot(px - pad.x, py - pad.y) <= hitR) {
      const existing = state.towers.find(t => t.padIndex === idx);

      if (existing) {
        if (existing.level >= maxLvl) {
          const hint = !state.endless
            ? "MAX LV.3 (LV.9 IN ENDLESS)"
            : `MAX LEVEL (${maxLvl})`;
          spawnPopup(existing.x, existing.y - 22, hint, existing.primary);
          return;
        }
        const cfg = state.activeTowers[existing.subject] || BASE_TOWER_SPECS[existing.subject];
        const nextLvl = existing.level + 1;
        openQuestionPrompt({
          subject: existing.subject,
          headerText: `UPGRADE ${cfg.label.toUpperCase()} → LV.${nextLvl}`,
          onSuccess: (swift) => {
            existing.level = nextLvl;
            existing.range = getTowerRangeForLevel(cfg, existing.level);
            const endlessScale = existing.level >= 4 ? 1.35 : 1;
            existing.damage += Math.round(((cfg.upgradeDmgBonus || 12) + (swift ? 4 : 0)) * endlessScale);
            existing.fireRate = Math.max(0.24, existing.fireRate * 0.86);
            AudioCue.build();
            spawnBurst(existing.x, existing.y, existing.primary, existing.level >= 4 ? 26 : 18);
            spawnPopup(existing.x, existing.y - 24, `LV.${existing.level} • RANGE ${existing.range}`, existing.primary);
          }
        });
        return;
      }

      if (state.selectedSubject === CASTLE_CANNON_KEY) {
        handleCastleCannonAction();
        return;
      }

      const cfg = state.activeTowers[state.selectedSubject];
      if (!cfg) {
        spawnPopup(pad.x, pad.y - 20, "No Subject Tile Selected", "#fb7185");
        return;
      }

      if (state.gold < cfg.cost) {
        spawnPopup(pad.x, pad.y - 20, `Need ${cfg.cost}g!`, "#fb7185");
        return;
      }

      openQuestionPrompt({
        subject: cfg.key,
        headerText: `BUILD ${cfg.label.toUpperCase()} (${cfg.cost}g)`,
        onSuccess: (swift) => {
          if (state.gold < cfg.cost) return;
          state.gold -= cfg.cost;
          const startRange = getTowerRangeForLevel(cfg, 1);
          state.towers.push({
            padIndex: idx,
            x: pad.x,
            y: pad.y,
            subject: cfg.key,
            level: 1,
            cooldown: 0,
            angle: 0,
            recoil: 0,
            damage: cfg.damage + (swift ? 4 : 0),
            range: startRange,
            fireRate: cfg.fireRate,
            primary: cfg.primary,
            accent: cfg.accent
          });
          AudioCue.build();
          spawnBurst(pad.x, pad.y, cfg.primary, 15);
          spawnPopup(pad.x, pad.y - 22, `-${cfg.cost}g BUILT!`, "#fde047");
          renderTowerPicker();
          refreshHud(true);
        },
        onFail: () => {
          spawnPopup(pad.x, pad.y - 20, "Gold Kept — Try Again", "#cbd5e1");
        }
      });
      return;
    }
  }
}

function stepSimulation(dt) {
  if (state.modalOpen || state.submittingScore) return;
  state.worldTime += dt;
  if (state.screenShake > 0) state.screenShake = Math.max(0, state.screenShake - dt);
  if (state.stormFlash > 0) state.stormFlash = Math.max(0, state.stormFlash - dt);

  if (state.mode === "test90" && state.waveActive) {
    state.waveTimeLeft = Math.max(0, state.waveTimeLeft - dt);
    refreshHud(false);
    if (state.waveTimeLeft <= 0) {
      const breachLoss = Math.min(state.hp, 15 + state.demons.length * 8);
      state.hp = Math.max(0, state.hp - breachLoss);
      state.demons = [];
      state.spawnQueue = [];
      state.waveActive = false;
      spawnPopup(795, 190, `90S TIME UP! -${breachLoss} HP`, "#fb7185");
      refreshHud(false);
      if (state.hp <= 0) {
        concludeMatch(false);
        return;
      }
      completeWaveStep();
      return;
    }
  }

  if (state.waveActive && state.spawnQueue.length > 0) {
    state.spawnDelay -= dt;
    if (state.spawnDelay <= 0) {
      const next = state.spawnQueue.shift();
      const route = next.path || getActivePath();
      state.demons.push({
        ...next,
        path: route,
        x: route[0].x,
        y: route[0].y,
        wpIndex: 1,
        slowTimer: 0,
        slowStrength: BASE_TOWER_SPECS.grammar.slowFactor,
        freezeTimer: 0,
        hitFlash: 0,
        shield: next.shield || 0,
        maxShield: next.maxShield || 0,
        flap: Math.random() * Math.PI * 2
      });
      state.spawnDelay = state.mode === "test90"
        ? Math.max(0.35, 0.92 - state.wave * 0.05)
        : (state.wave === 1 ? 1.12 : (state.wave === 2 ? 0.96 : Math.max(0.4, 0.94 - state.wave * 0.05)));
    }
  }

  for (let i = state.demons.length - 1; i >= 0; i--) {
    const d = state.demons[i];
    const route = d.path || getActivePath();
    if (d.hitFlash > 0) d.hitFlash -= dt;
    if (d.freezeTimer > 0) d.freezeTimer = Math.max(0, d.freezeTimer - dt);

    if (d.hp <= 0) {
      state.gold += d.goldReward;
      state.score += d.scoreReward;
      spawnBurst(d.x, d.y, d.color || "#fb923c", d.isBoss ? 22 : 12);
      spawnPopup(d.x, d.y - 16, `+${d.goldReward} gold`, "#fde047", 15);
      state.demons.splice(i, 1);
      refreshHud(true);
      continue;
    }

    if (d.slowTimer > 0) d.slowTimer -= dt;
    const isFrozen = d.freezeTimer > 0;
    const speedNow = isFrozen
      ? 0
      : (d.slowTimer > 0 ? d.speed * (d.slowStrength || 0.65) : d.speed);

    const targetPt = route[d.wpIndex] || route[route.length - 1];
    const dx = targetPt.x - d.x;
    const dy = targetPt.y - d.y;
    const dist = Math.hypot(dx, dy);

    if (!isFrozen && dist < 3.5) {
      d.wpIndex++;
      if (d.wpIndex >= route.length) {
        state.hp = Math.max(0, state.hp - d.castleDamage);
        AudioCue.lose();
        spawnBurst(805, 222, "#fb7185", 18);
        spawnPopup(785, 185, `-${d.castleDamage} CASTLE HP!`, "#fb7185");
        state.demons.splice(i, 1);
        refreshHud(false);
        if (state.hp <= 0) {
          concludeMatch(false);
          return;
        }
      }
    } else if (!isFrozen && dist > 0) {
      d.x += (dx / dist) * speedNow * dt;
      d.y += (dy / dist) * speedNow * dt;
    }
  }

  // Subject cannons fire strictly at matching subject demons within range
  state.towers.forEach(t => {
    t.cooldown -= dt;
    if (t.recoil > 0) t.recoil = Math.max(0, t.recoil - dt * 5);

    const foe = state.demons.find(d => canHitDemon(t.subject, d) && Math.hypot(d.x - t.x, d.y - t.y) <= t.range);
    if (foe) {
      t.angle = Math.atan2(foe.y - t.y, foe.x - t.x);
      if (t.cooldown <= 0) {
        t.cooldown = t.fireRate;
        t.recoil = 1;
        AudioCue.shoot();

        state.projectiles.push({
          x: t.x,
          y: t.y,
          target: foe,
          speed: 430,
          damage: t.damage,
          level: t.level,
          subject: t.subject,
          color: t.primary
        });
      }
    }
  });

  // Universal Castle Cannon fires at any demon within wide castle range
  if (state.castleCannonInstalled) {
    state.castleCannonCooldown -= dt;
    if (state.castleCannonRecoil > 0) {
      state.castleCannonRecoil = Math.max(0, state.castleCannonRecoil - dt * 5);
    }
    const castleRange = Math.min(460, 260 + (state.castleCannonLevel - 1) * 25);
    const anyFoe = state.demons.find(
      d => Math.hypot(d.x - CASTLE_ANCHOR.x, d.y - (CASTLE_ANCHOR.y - 25)) <= castleRange
    );
    if (anyFoe) {
      state.castleCannonAngle = Math.atan2(anyFoe.y - (CASTLE_ANCHOR.y - 25), anyFoe.x - CASTLE_ANCHOR.x);
      if (state.castleCannonCooldown <= 0) {
        state.castleCannonCooldown = Math.max(0.32, 0.85 - (state.castleCannonLevel - 1) * 0.06);
        state.castleCannonRecoil = 1;
        AudioCue.shoot();
        state.projectiles.push({
          x: CASTLE_ANCHOR.x,
          y: CASTLE_ANCHOR.y - 25,
          target: anyFoe,
          speed: 490,
          damage: 16 + (state.castleCannonLevel - 1) * 10,
          level: state.castleCannonLevel,
          subject: CASTLE_CANNON_KEY,
          color: "#fde047"
        });
      }
    }
  }

  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    if (!state.demons.includes(p.target)) {
      state.projectiles.splice(i, 1);
      continue;
    }
    const dx = p.target.x - p.x;
    const dy = p.target.y - p.y;
    const dist = Math.hypot(dx, dy);

    if (dist < 10) {
      AudioCue.hit();
      damageDemon(p.target, p.damage);
      p.target.hitFlash = 0.12;
      spawnBurst(p.target.x, p.target.y, p.color, 7);

      if (p.subject === "maths" && p.level >= 2) {
        const splashRad = p.level >= 3 ? 76 : 56;
        const splashDmg = Math.round(p.damage * 0.55);
        state.demons.forEach(other => {
          if (other !== p.target && canHitDemon("maths", other) && Math.hypot(other.x - p.target.x, other.y - p.target.y) <= splashRad) {
            damageDemon(other, splashDmg);
            other.hitFlash = 0.1;
          }
        });
      } else if (p.subject === "grammar") {
        p.target.slowTimer = BASE_TOWER_SPECS.grammar.slowDuration + (p.level - 1) * 0.4;
        p.target.slowStrength = p.level >= 3 ? 0.42 : 0.62;
        spawnPopup(p.target.x, p.target.y - 24, "SLOWED", "#86efac");
      } else if (p.subject === "gk") {
        const freezeDur = Math.min(1.6, 0.6 + (p.level - 1) * 0.25);
        p.target.freezeTimer = Math.max(p.target.freezeTimer || 0, freezeDur);
        spawnPopup(p.target.x, p.target.y - 24, `FROZEN ${freezeDur.toFixed(1)}s`, "#e9d5ff");
      }

      state.projectiles.splice(i, 1);
    } else {
      p.x += (dx / dist) * p.speed * dt;
      p.y += (dy / dist) * p.speed * dt;
    }
  }

  for (let i = state.zapArcs.length - 1; i >= 0; i--) {
    state.zapArcs[i].life -= dt;
    if (state.zapArcs[i].life <= 0) state.zapArcs.splice(i, 1);
  }

  for (let i = state.stormEffects.length - 1; i >= 0; i--) {
    const ef = state.stormEffects[i];
    ef.life -= dt;
    if (ef.type === "ring") {
      const progress = 1 - Math.max(0, ef.life / ef.maxLife);
      ef.radius = 10 + (ef.maxRadius - 10) * progress;
    }
    if (ef.life <= 0) state.stormEffects.splice(i, 1);
  }

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
    if (pt.life <= 0) state.particles.splice(i, 1);
  }

  for (let i = state.popups.length - 1; i >= 0; i--) {
    const pop = state.popups[i];
    pop.y -= 24 * dt;
    pop.life -= dt;
    if (pop.life <= 0) state.popups.splice(i, 1);
  }

  if (state.waveActive && state.spawnQueue.length === 0 && state.demons.length === 0) {
    state.waveActive = false;
    if (state.mode === "test90") {
      const bonus = Math.round(state.waveTimeLeft * 3);
      state.score += bonus;
      spawnPopup(440, 145, `90S CLEAR! +${bonus} SPEED PTS`, "#86efac");
    }
    refreshHud(true);
    completeWaveStep();
  }
}

function completeWaveStep() {
  const finishedWave = state.wave;
  state.waveClearedCount++;
  const cls = Number(state.user?.classNum || 10);
  const moralAvailable = state.questions.some(
    q => Number(q.class) === cls && canonicalSubject(q.subject) === "moral"
  );

  if (!moralAvailable) {
    afterWaveMoralStep(finishedWave);
    return;
  }

  openQuestionPrompt({
    subject: "moral",
    headerText: "⚖️ MORAL EDUCATION • 90S CHECK",
    onSuccess: () => {
      afterWaveMoralStep(finishedWave);
    },
    onFail: () => {
      afterWaveMoralStep(finishedWave);
    }
  });
}

function afterWaveMoralStep(finishedWave) {
  if (!state.endless && finishedWave === VICTORY_WAVE) {
    concludeMatch(true);
    return;
  }

  state.wave = finishedWave + 1;
  const waveBtn = document.getElementById("startWaveBtn");
  waveBtn.disabled = false;
  waveBtn.textContent = `Start Wave ${state.wave}${state.wave % 3 === 0 ? " (Boss)" : ""}`;
  refreshHud(false);

  if (state.mode === "test90") {
    beginWave();
  }
}

function setSavingSpinnerVisible(visible, titleText = "Saving Final Score...", subText = "Syncing your result with the Castle Leaderboard.") {
  const modal = document.getElementById("savingModal");
  if (!modal) return;
  document.getElementById("savingTitle").textContent = titleText;
  document.getElementById("savingSubtext").textContent = subText;
  modal.classList.toggle("open", Boolean(visible));
}

async function submitScoreWithSpinner({ titleText, subText }) {
  if (!state.user || state.user.isDemo || state.score <= 0) {
    return { saved: false, msg: state.user?.isDemo ? "Demo mode: scores are not saved to the leaderboard." : "No points scored yet to submit." };
  }

  state.submittingScore = true;
  setSavingSpinnerVisible(true, titleText, subText);

  try {
    const saveResult = await submitScoreRemote({
      user: state.user,
      mode: state.mode,
      score: state.score,
      wave: state.wave,
      stats: state.stats
    });
    if (saveResult.saved) {
      await refreshLeaderboardUI(state.user);
    }
    return saveResult;
  } finally {
    state.submittingScore = false;
    setSavingSpinnerVisible(false);
  }
}

async function concludeMatch(victory) {
  state.modalOpen = true;
  state.waveActive = false;
  clearInterval(state.questionTicker);

  const bonus = victory ? 150 + state.hp : 0;
  if (bonus > 0) {
    state.score += bonus;
    refreshHud(true);
  }

  const saveResult = await submitScoreWithSpinner({
    titleText: victory ? "Saving Victory Score..." : "Saving Final Score...",
    subText: "Updating the Castle Leaderboard without freezing your screen."
  });

  document.getElementById("endIcon").textContent = victory ? "👑" : "🛡️";
  const titleEl = document.getElementById("endTitle");
  const summaryEl = document.getElementById("endSummary");
  const saveEl = document.getElementById("endSaveStatus");
  const endlessBtn = document.getElementById("endlessBtn");

  if (victory) {
    titleEl.textContent = "Castle Saved — Wave 6 Victory!";
    titleEl.style.color = "#fde047";
    summaryEl.textContent =
      `Outstanding defense! Castle HP: ${state.hp} • Victory Bonus: +${bonus} pts • Final Score: ${state.score}.`;
    endlessBtn.style.display = "inline-block";
  } else if (state.endless) {
    titleEl.textContent = "Endless Run Ended — Castle Destroyed!";
    titleEl.style.color = "#fda4af";
    summaryEl.textContent = `You held out through Wave ${state.wave} with ${state.score} points before the castle fell.`;
    endlessBtn.style.display = "none";
  } else {
    titleEl.textContent = "Castle Fallen!";
    titleEl.style.color = "#fda4af";
    summaryEl.textContent = `You reached Wave ${state.wave} with ${state.score} points.`;
    endlessBtn.style.display = "none";
  }

  if (state.user.isDemo) {
    saveEl.style.color = "#fda4af";
    saveEl.textContent = "Demo mode: scores are not saved to the leaderboard.";
  } else if (saveResult.saved) {
    saveEl.style.color = "#86efac";
    saveEl.textContent = `Score Saved! Personal Best: ${saveResult.bestScore}`;
  } else {
    saveEl.style.color = "#fde047";
    saveEl.textContent = saveResult.msg || "Match complete.";
  }

  document.getElementById("endModal").classList.add("open");
}

/* ============================================================================
8. DOS-ERA / RETRO-REALISTIC CANVAS RENDERING
   ============================================================================ */
function renderLoop(now) {
  const dt = Math.min(0.05, (now - prevFrame) / 1000);
  prevFrame = now;

  if (state.user) {
    stepSimulation(dt);
    drawScene();
  }
  requestAnimationFrame(renderLoop);
}

function drawScene() {
  ctx.save();
  if (state.screenShake > 0) {
    const mag = state.screenShake * 16;
    ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const assaultActive = getActivePath() === PATH_ASSAULT;
  const skyGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  if (assaultActive) {
    skyGrad.addColorStop(0, "#140722");
    skyGrad.addColorStop(0.55, "#1f0e38");
    skyGrad.addColorStop(1, "#090617");
  } else {
    skyGrad.addColorStop(0, "#050c1f");
    skyGrad.addColorStop(0.55, "#0b1838");
    skyGrad.addColorStop(1, "#060e22");
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < 32; i++) {
    const sx = (i * 179) % canvas.width;
    const sy = (i * 101) % canvas.height;
    const tw = 0.2 + 0.22 * Math.sin(state.worldTime * 2.4 + i);
    ctx.fillStyle = `rgba(224, 242, 254, ${tw.toFixed(2)})`;
    ctx.fillRect(sx, sy, 2, 2);
  }

  ctx.strokeStyle = "rgba(56, 189, 248, 0.06)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= canvas.width; x += 44) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
  }
  for (let y = 0; y <= canvas.height; y += 45) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
  }

  const activePath = getActivePath();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#060a14";
  ctx.lineWidth = 50;
  ctx.beginPath();
  activePath.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();

  ctx.strokeStyle = assaultActive ? "#4c287a" : "#283f78";
  ctx.lineWidth = 36;
  ctx.stroke();

  ctx.setLineDash([12, 18]);
  ctx.lineDashOffset = -state.worldTime * (assaultActive ? 48 : 34);
  ctx.strokeStyle = assaultActive ? "rgba(232, 121, 249, 0.55)" : "rgba(56, 189, 248, 0.45)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.setLineDash([]);

  drawCastleRetro3D(773, 162, 58, 118);

  BUILD_PADS.forEach((pad, idx) => {
    const built = state.towers.find(t => t.padIndex === idx);
    const hovered = state.hoveredPad === idx;

    if (hovered) {
      const ref = built || state.activeTowers[state.selectedSubject] || BASE_TOWER_SPECS.maths;
      const previewRange = built ? built.range : getTowerRangeForLevel(ref, 1);
      ctx.beginPath();
      ctx.arc(pad.x, pad.y, previewRange, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(56, 189, 248, 0.09)";
      ctx.fill();
      ctx.strokeStyle = "rgba(125, 211, 252, 0.55)";
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (!built) {
      const pulse = 20 + Math.sin(state.worldTime * 3.8 + idx) * 2;
      ctx.fillStyle = "rgba(2, 6, 16, 0.65)";
      ctx.beginPath();
      ctx.ellipse(pad.x, pad.y + 8, pulse, pulse * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(pad.x, pad.y, pulse, 0, Math.PI * 2);
      ctx.fillStyle = hovered ? "rgba(56, 189, 248, 0.24)" : "rgba(56, 189, 248, 0.1)";
      ctx.fill();
      ctx.strokeStyle = hovered ? "#fde047" : "#38bdf8";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#e2e8f0";
      ctx.font = "900 14px monospace";
      ctx.textAlign = "center";
      ctx.fillText("+", pad.x, pad.y + 5);
    }
  });

  state.towers.forEach(t => drawTowerRetro3D(t));
  state.demons.forEach(d => drawDemonRetro3D(d));

  state.zapArcs.forEach(z => {
    ctx.save();
    ctx.strokeStyle = z.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(z.x1, z.y1);
    const midX = (z.x1 + z.x2) / 2 + (Math.random() - 0.5) * 16;
    const midY = (z.y1 + z.y2) / 2 + (Math.random() - 0.5) * 16;
    ctx.lineTo(midX, midY);
    ctx.lineTo(z.x2, z.y2);
    ctx.stroke();
    ctx.restore();
  });

  state.stormEffects.forEach(ef => {
    const alpha = Math.max(0, ef.life / ef.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    if (ef.type === "bolt" && ef.points?.length) {
      const flicker = Math.random() < 0.25 ? 0.55 : 1;
      ctx.globalAlpha = alpha * flicker;
      ctx.shadowColor = ef.color;
      ctx.shadowBlur = 28;
      ctx.strokeStyle = ef.color;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ef.points.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.stroke();

      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      ctx.stroke();

      (ef.branches || []).forEach(br => {
        ctx.beginPath();
        br.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.2;
        ctx.stroke();
      });

      const end = ef.points[ef.points.length - 1];
      const impact = ctx.createRadialGradient(end.x, end.y, 0, end.x, end.y, 34);
      impact.addColorStop(0, "rgba(255, 255, 255, 0.9)");
      impact.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = impact;
      ctx.beginPath();
      ctx.arc(end.x, end.y, 34, 0, Math.PI * 2);
      ctx.fill();
    } else if (ef.type === "ring") {
      ctx.strokeStyle = ef.color;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(ef.x, ef.y, ef.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  });

  state.projectiles.forEach(p => {
    ctx.save();
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.fill();
    ctx.strokeStyle = "#040914";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  });

  state.particles.forEach(pt => {
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - pt.size * 0.7, pt.y - pt.size * 0.7, pt.size * 1.4, pt.size * 1.4);
  });
  ctx.globalAlpha = 1;

  if (state.stormFlash > 0) {
    if (state.stormFlash > 0.62) {
      ctx.fillStyle = `rgba(255, 255, 255, ${((state.stormFlash - 0.62) * 3.2).toFixed(2)})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.fillStyle = `rgba(232, 121, 249, ${Math.min(0.45, state.stormFlash * 0.5).toFixed(2)})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  state.popups.forEach(pop => {
    const maxLife = pop.maxLife || 1;
    const age = 1 - pop.life / maxLife;
    const scale = age < 0.15 ? 0.7 + age * 2.6 : 1.09 - Math.min(0.09, (age - 0.15) * 0.3);
    const size = Math.round((pop.size || 13) * scale);
    ctx.globalAlpha = Math.max(0, Math.min(1, pop.life * 1.6));
    ctx.font = `900 ${size}px monospace`;
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#040914";
    ctx.strokeText(pop.text, pop.x, pop.y);
    ctx.shadowColor = pop.color;
    ctx.shadowBlur = 8;
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, pop.x, pop.y);
    ctx.shadowBlur = 0;
  });
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawCastleRetro3D(x, y, w, h) {
  ctx.save();
  const t = state.worldTime;
  const hpRatio = Math.max(0, Math.min(1, state.hp / 100));

  ctx.fillStyle = "rgba(0, 0, 0, 0.56)";
  ctx.beginPath();
  ctx.ellipse(x + w * 0.5, y + h + 7, w * 0.95, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  const stone = (gx, gy, gw, gh) => {
    const g = ctx.createLinearGradient(gx, gy, gx + gw, gy);
    g.addColorStop(0, "#3d5aa3");
    g.addColorStop(0.55, "#22356a");
    g.addColorStop(1, "#0e1834");
    return g;
  };
  const battlements = (bx, by, bw, count) => {
    const mw = bw / (count * 2 - 1);
    for (let i = 0; i < count; i++) {
      ctx.fillRect(bx + i * mw * 2, by - 7, mw, 7);
      ctx.strokeRect(bx + i * mw * 2, by - 7, mw, 7);
    }
  };
  ctx.strokeStyle = "#060b18";
  ctx.lineWidth = 1.2;

  const towerW = 16;
  [x - 10, x + w - 6].forEach((tx, i) => {
    const ty = y - 6;
    const th = h + 6;
    ctx.fillStyle = stone(tx, ty, towerW, th);
    ctx.fillRect(tx, ty, towerW, th);
    ctx.strokeRect(tx, ty, towerW, th);
    ctx.fillStyle = "#22356a";
    battlements(tx, ty, towerW, 2);
    ctx.fillStyle = i === 0 ? "#be123c" : "#7e22ce";
    ctx.beginPath();
    ctx.moveTo(tx - 3, ty - 7);
    ctx.lineTo(tx + towerW / 2, ty - 30);
    ctx.lineTo(tx + towerW + 3, ty - 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    const glow = 0.55 + 0.45 * Math.sin(t * 3 + i * 1.7);
    ctx.fillStyle = `rgba(253, 224, 71, ${glow.toFixed(2)})`;
    ctx.fillRect(tx + 5, ty + 16, 6, 9);
    ctx.fillRect(tx + 5, ty + 52, 6, 9);
  });

  ctx.fillStyle = stone(x, y, w, h);
  ctx.strokeStyle = state.hoveredCastle ? "#ffffff" : "#fbbf24";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "#060b18";
  ctx.lineWidth = 1.2;
  ctx.fillStyle = "#2d4585";
  battlements(x + 2, y, w - 4, 4);

  const glow = 0.65 + 0.35 * Math.sin(t * 3.8);
  ctx.fillStyle = `rgba(253, 224, 71, ${glow.toFixed(2)})`;
  [x + 13, x + w - 23].forEach(wx => {
    ctx.beginPath();
    ctx.moveTo(wx, y + 34);
    ctx.lineTo(wx, y + 24);
    ctx.arc(wx + 5, y + 24, 5, Math.PI, 0);
    ctx.lineTo(wx + 10, y + 34);
    ctx.closePath();
    ctx.fill();
  });

  const gx = x + w / 2 - 12;
  const gy = y + h - 34;
  ctx.fillStyle = "#050913";
  ctx.beginPath();
  ctx.moveTo(gx, y + h);
  ctx.lineTo(gx, gy + 12);
  ctx.arc(gx + 12, gy + 12, 12, Math.PI, 0);
  ctx.lineTo(gx + 24, y + h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#fbbf24";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  if (hpRatio < 0.7) {
    ctx.strokeStyle = "rgba(2, 6, 16, 0.85)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + 8, y + 44); ctx.lineTo(x + 16, y + 56); ctx.lineTo(x + 12, y + 68);
    if (hpRatio < 0.4) {
      ctx.moveTo(x + w - 8, y + 40); ctx.lineTo(x + w - 18, y + 52); ctx.lineTo(x + w - 12, y + 62);
    }
    ctx.stroke();
  }

  // Mounted Castle Cannon on top of the keep
  const cx = CASTLE_ANCHOR.x;
  const cy = CASTLE_ANCHOR.y - 25;
  const recoil = (state.castleCannonRecoil || 0) * 4;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(state.castleCannonAngle);
  ctx.translate(-recoil, 0);
  ctx.fillStyle = "#fde047";
  ctx.fillRect(3, -5, 18, 10);
  ctx.strokeStyle = "#060b18";
  ctx.lineWidth = 1.4;
  ctx.strokeRect(3, -5, 18, 10);
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, state.castleCannonInstalled ? 12 : 9, 0, Math.PI * 2);
  ctx.fillStyle = state.castleCannonInstalled ? "#fbbf24" : "rgba(251, 191, 36, 0.25)";
  ctx.fill();
  ctx.strokeStyle = "#fde047";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  if (state.castleCannonInstalled) {
    ctx.fillStyle = "#040914";
    ctx.font = "900 9px monospace";
    ctx.textAlign = "center";
    ctx.fillText(`C${state.castleCannonLevel}`, cx, cy + 3);
  }

  // Castle HP bar
  const barW = w + 12;
  ctx.fillStyle = "#050914";
  ctx.fillRect(x - 6, y + h + 12, barW, 6);
  ctx.fillStyle = hpRatio > 0.5 ? "#22c55e" : (hpRatio > 0.25 ? "#fbbf24" : "#fb7185");
  ctx.fillRect(x - 6, y + h + 12, barW * hpRatio, 6);
  ctx.strokeStyle = "rgba(251, 191, 36, 0.6)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x - 6, y + h + 12, barW, 6);

  ctx.fillStyle = "#fde047";
  ctx.font = "900 9px monospace";
  ctx.textAlign = "center";
  ctx.fillText("CASTLE", x + w * 0.5, y + 52);
  ctx.restore();
}

function drawTowerRetro3D(t) {
  ctx.save();
  const recoilOffset = (t.recoil || 0) * 4.5;

  if (t.level >= 4) {
    ctx.beginPath();
    ctx.arc(t.x, t.y, 24 + Math.sin(state.worldTime * 5) * 2, 0, Math.PI * 2);
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
  ctx.beginPath();
  ctx.ellipse(t.x + 3, t.y + 16, 21, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  const baseGrad = ctx.createLinearGradient(t.x - 19, t.y - 19, t.x + 19, t.y + 19);
  baseGrad.addColorStop(0, "#2d437a");
  baseGrad.addColorStop(1, "#090f21");
  ctx.beginPath();
  ctx.arc(t.x, t.y, 20, 0, Math.PI * 2);
  ctx.fillStyle = baseGrad;
  ctx.fill();
  ctx.strokeStyle = t.level >= 4 ? "#fde047" : t.primary;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.save();
  ctx.translate(t.x, t.y);
  ctx.rotate(t.angle);
  ctx.translate(-recoilOffset, 0);

  ctx.fillStyle = t.accent;
  ctx.fillRect(4, -5, 17, 10);
  ctx.strokeStyle = "#060b18";
  ctx.lineWidth = 1.4;
  ctx.strokeRect(4, -5, 17, 10);
  ctx.restore();

  ctx.beginPath();
  ctx.arc(t.x - 1, t.y - 1, 11.5, 0, Math.PI * 2);
  ctx.fillStyle = t.primary;
  ctx.fill();
  ctx.strokeStyle = "#060b18";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#040914";
  ctx.font = "900 10px monospace";
  ctx.textAlign = "center";
  ctx.fillText(`L${t.level}`, t.x - 1, t.y + 2.5);
  ctx.restore();
}

function drawEnemyBars(d, cx, topY) {
  const barW = d.isBoss ? 42 : (d.isBrute ? 32 : 26);
  const barX = cx - barW / 2;
  const isFrozen = (d.freezeTimer || 0) > 0;
  let barY = topY - 8;

  ctx.fillStyle = "#050914";
  ctx.fillRect(barX - 1, barY - 1, barW + 2, 6);
  ctx.fillStyle = isFrozen ? "#38bdf8" : (d.isBoss ? "#fb7185" : "#22c55e");
  ctx.fillRect(barX, barY, barW * Math.max(0, d.hp / d.maxHp), 4);

  if (d.maxShield > 0 && d.shield > 0) {
    barY -= 6;
    ctx.fillStyle = "#050914";
    ctx.fillRect(barX - 1, barY - 1, barW + 2, 5);
    ctx.fillStyle = "#93c5fd";
    ctx.fillRect(barX, barY, barW * Math.max(0, d.shield / d.maxShield), 3);
  }
}

function drawDemonRetro3D(d) {
  const isFrozen = (d.freezeTimer || 0) > 0;
  const bob = isFrozen ? 0 : Math.sin(state.worldTime * 8.5 + d.x * 0.04) * 2.5;
  const radius = d.isBoss ? 21 : (d.isBrute ? 16 : (d.isScout ? 11 : 13));
  const lift = d.isFlyer ? 16 : 0;
  const cx = d.x;
  const cy = d.y + bob - lift;

  ctx.save();
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.beginPath();
  ctx.ellipse(d.x, d.y + radius + 3, radius * 0.9, radius * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = d.hitFlash > 0 ? "#ffffff" : (isFrozen ? "#7dd3fc" : (d.color || "#fb923c"));
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  if (d.isBrute) {
    ctx.roundRect(cx - radius, cy - radius, radius * 2, radius * 2, 5);
  } else {
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#090d16";
  ctx.fillRect(cx - 5, cy - 3, 3, 3);
  ctx.fillRect(cx + 2, cy - 3, 3, 3);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "900 8px monospace";
  ctx.textAlign = "center";
  ctx.fillText(String(d.subject || "").toUpperCase().slice(0, 5), cx, cy + 8);

  drawEnemyBars(d, cx, cy - radius - 4);
  ctx.restore();
}

/* ============================================================================
9. FLYING HUD COUNTERS & MASTER TRACKER
   ============================================================================ */
function triggerFlyBadge(chipId, delta, suffix = "") {
  const chip = document.getElementById(chipId);
  if (!chip || !delta) return;

  const isPos = delta > 0;
  const el = document.createElement("span");
  el.className = `fly-delta ${isPos ? "pos" : "neg"}`;
  el.textContent = `${isPos ? "+" : ""}${delta}${suffix}`;
  chip.appendChild(el);

  chip.classList.remove("pulse-up", "pulse-down");
  void chip.offsetWidth;
  chip.classList.add(isPos ? "pulse-up" : "pulse-down");

  setTimeout(() => {
    el.remove();
    chip.classList.remove("pulse-up", "pulse-down");
  }, 1050);
}

function refreshHud(animateDeltas = true) {
  const dGold = state.gold - lastHudValues.gold;
  const dMana = state.mana - lastHudValues.mana;
  const dScore = state.score - lastHudValues.score;

  document.getElementById("hudHp").textContent = state.hp;
  document.getElementById("hudGold").textContent = state.gold;
  document.getElementById("hudMana").textContent = state.mana;
  document.getElementById("hudWave").textContent = state.endless
    ? `${state.wave} (∞)`
    : `${Math.min(state.wave, VICTORY_WAVE)}/${VICTORY_WAVE}`;
  document.getElementById("hudScore").textContent = state.score;

  const timerEl = document.getElementById("hudTimer");
  timerEl.textContent = `${state.waveTimeLeft.toFixed(1)}s`;
  timerEl.style.color = state.waveTimeLeft <= 20 ? "#fb7185" : "#86efac";

  document.getElementById("hudTierBadge").textContent = tierLabel(computeTier());
  document.getElementById("stormBtn").disabled = state.mana < STORM_MANA_COST;
  document.getElementById("repairHpBtn").disabled = state.gold < REPAIR_GOLD_COST;
  document.getElementById("castleBurstBtn").disabled = state.gold < CASTLE_BURST_GOLD_COST;
  document.getElementById("buyManaBtn").disabled = state.gold < MANA_GOLD_COST || state.mana >= MANA_CAP;

  if (animateDeltas) {
    if (dGold !== 0) triggerFlyBadge("goldChip", dGold, "g");
    if (dMana !== 0) triggerFlyBadge("manaChip", dMana, "m");
    if (dScore !== 0) triggerFlyBadge("scoreChip", dScore, " pts");
  }

  lastHudValues = {
    gold: state.gold,
    mana: state.mana,
    score: state.score
  };
}

function refreshMastery() {
  const uniqueKeys = Array.from(new Set(Object.keys(state.activeTowers).concat("moral")));
  document.getElementById("masteryList").innerHTML = uniqueKeys
    .filter(k => state.stats[k])
    .map(k => {
      const label = k === "moral"
        ? "Moral Education"
        : (state.activeTowers[k]?.label || k.toUpperCase());
      return `<div class="mastery-row"><span>${label}</span><strong>${state.stats[k].right} / ${state.stats[k].asked}</strong></div>`;
    })
    .join("");
}

/* ============================================================================
10. EVENT WIRING
   ============================================================================ */
document.addEventListener("DOMContentLoaded", async () => {
  await loadQuestionBank(false);

  document.getElementById("studentIdInput").addEventListener("input", e => {
    e.target.value = e.target.value.replace(/\D/g, "");
  });

  document.querySelectorAll("#modeGroup .seg-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#modeGroup .seg-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      state.mode = btn.dataset.mode;
    });
  });

  document.querySelectorAll("#langGroup .seg-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#langGroup .seg-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      state.lang = btn.dataset.lang;
    });
  });

  document.getElementById("verifyEnterBtn").addEventListener("click", handleVerifyLogin);
  document.getElementById("demoEnterBtn").addEventListener("click", handleDemoLogin);

  document.getElementById("liveLangSelect").addEventListener("change", e => {
    state.lang = e.target.value;
    if (state.currentChallenge) renderPromptBody();
  });

  document.addEventListener("keydown", e => {
    if (!state.user || state.modalOpen || state.submittingScore) return;
    const keys = Object.values(state.activeTowers);
    const idx = Number(e.key) - 1;
    if (idx >= 0 && idx < keys.length) {
      state.selectedSubject = keys[idx].key;
      renderTowerPicker();
    }
  });

  canvas.addEventListener("mousemove", evt => {
    if (state.modalOpen || state.submittingScore) return;
    const rect = canvas.getBoundingClientRect();
    const px = (evt.clientX - rect.left) * (canvas.width / rect.width);
    const py = (evt.clientY - rect.top) * (canvas.height / rect.height);
    const hitR = padHitRadius();
    state.hoveredPad = BUILD_PADS.findIndex(p => Math.hypot(px - p.x, py - p.y) <= hitR);
    state.hoveredCastle = Math.hypot(px - CASTLE_ANCHOR.x, py - (CASTLE_ANCHOR.y - 25)) <= 46;
  });

  canvas.addEventListener("click", handleBoardClick);
  document.getElementById("startWaveBtn").addEventListener("click", beginWave);
  document.getElementById("castleBurstBtn").addEventListener("click", triggerCastleScreenBurst);
  document.getElementById("repairHpBtn").addEventListener("click", handleRepairCastleHp);
  document.getElementById("buyManaBtn").addEventListener("click", handleBuyMana);
  document.getElementById("stormBtn").addEventListener("click", triggerUltimateStorm);
  document.getElementById("continueQuestionBtn").addEventListener("click", finishQuestionModal);

  document.getElementById("refreshBoardBtn").addEventListener("click", async () => {
    await loadQuestionBank(true);
    if (state.user) buildClassTowerDeck(state.user.classNum);
    refreshLeaderboardUI(state.user);
  });

  document.getElementById("openLatest50Btn").addEventListener("click", () => {
    document.getElementById("latest50Modal").classList.add("open");
    refreshLeaderboardUI(state.user);
  });
  document.getElementById("refreshLatest50Btn").addEventListener("click", () => refreshLeaderboardUI(state.user));
  document.getElementById("closeLatest50Btn").addEventListener("click", () => {
    document.getElementById("latest50Modal").classList.remove("open");
  });

  document.getElementById("peekLangBtn").addEventListener("click", () => {
    if (!state.currentChallenge) return;
    state.currentChallenge.q.peekActive = !state.currentChallenge.q.peekActive;
    renderPromptBody();
  });

  document.getElementById("endlessBtn").addEventListener("click", () => {
    document.getElementById("endModal").classList.remove("open");
    resetMatch(true);
  });

  document.getElementById("replayMatchBtn").addEventListener("click", () => {
    document.getElementById("endModal").classList.remove("open");
    resetMatch(false);
  });

  document.getElementById("exitArenaBtn").addEventListener("click", async () => {
    clearInterval(state.questionTicker);
    state.modalOpen = false;
    document.getElementById("questionModal").classList.remove("open");

    await submitScoreWithSpinner({
      titleText: "Saving Score Before Exit...",
      subText: "Syncing your current match points to the leaderboard."
    });

    state.user = null;
    document.getElementById("arenaScreen").style.display = "none";
    document.getElementById("entryScreen").style.display = "flex";
  });
});
