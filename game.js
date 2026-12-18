/* ============================================================================
   BRAIN DEFENDER — GAME.JS
   Core simulation, economy, Wellbeing gate, Shiv-Tandav, 60s subject lock,
   targeting modes, bonus DOT/ELC quizzes, audio unlock, and save/restore.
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

const CASTLE_MAX_HP = 1000;
const STARTING_GOLD = 120;
const STARTING_SHAKTI = 80;
const SHAKTI_CAP = 100;
const STORM_SHAKTI_COST = 100;
const SHAKTI_REFILL_COST = 100;

const TANDAV_RELOAD_COST = 1000;
const TANDAV_SEGMENTS = 4;
const TANDAV_BURST_PCT = 0.5;

const BONUS_QUIZ_GOLD = 10;
const SUBJECT_LOCK_SECONDS = 60;
const BASE_CANNON_COST = 20;
const UPGRADE_CANNON_STEP = 10;
const CASTLE_CANNON_KEY = "castle";

const TARGET_MODES = ["first", "strongest", "weakest", "closest"];
const TARGET_LABELS = {
  first: "First",
  strongest: "Strongest",
  weakest: "Weakest",
  closest: "Closest"
};

const BASE_TOWER_SPECS = {
  maths: {
    key: "maths",
    label: "Maths Cannon",
    roleTag: "Maths Target",
    shortDesc: "Maths demons • Splash on higher levels",
    cost: BASE_CANNON_COST,
    range: 112,
    rangeStep: 22,
    fireRate: 1.0,
    damage: 14,
    primary: "#fbbf24",
    accent: "#fef08a"
  },
  science: {
    key: "science",
    label: "Science Tesla",
    roleTag: "Science Target",
    shortDesc: "Science demons • High-voltage arc",
    cost: BASE_CANNON_COST,
    range: 114,
    rangeStep: 22,
    fireRate: 0.78,
    damage: 13,
    primary: "#38bdf8",
    accent: "#bae6fd"
  },
  grammar: {
    key: "grammar",
    label: "Grammar Gale",
    roleTag: "Grammar Target",
    shortDesc: "Grammar demons • Slows targets",
    cost: BASE_CANNON_COST,
    range: 112,
    rangeStep: 22,
    fireRate: 0.94,
    damage: 12,
    slowDuration: 2.6,
    slowFactor: 0.7,
    primary: "#22c55e",
    accent: "#86efac"
  },
  gk: {
    key: "gk",
    label: "GK Cryo-Prism",
    roleTag: "GK Target",
    shortDesc: "GK demons • Brief freeze",
    cost: BASE_CANNON_COST,
    range: 128,
    rangeStep: 24,
    fireRate: 1.15,
    damage: 15,
    freezeBase: 0.6,
    primary: "#c084fc",
    accent: "#f3e8ff"
  },
  cs: {
    key: "cs",
    label: "Comp. Sc. Node",
    roleTag: "CS Target",
    shortDesc: "CS demons • Lv. 3 main / Lv. 9 Endless",
    cost: BASE_CANNON_COST,
    range: 116,
    rangeStep: 22,
    fireRate: 0.75,
    damage: 14,
    primary: "#2dd4bf",
    accent: "#99f6e4"
  },
  pol_sc: {
    key: "pol_sc",
    label: "Pol. Sc. Bastion",
    roleTag: "Pol. Sc. Target",
    shortDesc: "Pol. Sc. demons • Precision bolts",
    cost: BASE_CANNON_COST,
    range: 116,
    rangeStep: 22,
    fireRate: 0.85,
    damage: 14,
    primary: "#60a5fa",
    accent: "#bfdbfe"
  }
};

const BUILD_PADS = [
  { x: 150, y: 125 }, { x: 305, y: 125 }, { x: 460, y: 125 }, { x: 615, y: 125 },
  { x: 225, y: 320 }, { x: 380, y: 320 }, { x: 535, y: 320 }, { x: 685, y: 320 }
];

const CASTLE_ANCHOR = { x: 802, y: 222 };

const PATH_SIEGE = [
  { x: 0, y: 222 }, { x: 205, y: 222 }, { x: 205, y: 68 }, { x: 560, y: 68 },
  { x: 560, y: 382 }, { x: 315, y: 382 }, { x: 315, y: 222 }, { x: 812, y: 222 }
];

const PATH_ASSAULT = [
  { x: 0, y: 222 }, { x: 185, y: 222 }, { x: 265, y: 74 }, { x: 525, y: 74 },
  { x: 460, y: 376 }, { x: 650, y: 376 }, { x: 715, y: 222 }, { x: 812, y: 222 }
];

const state = {
  user: null,
  mode: "siege",
  lang: "dual",
  endless: false,
  failedAuthCount: 0,
  authCooldownUntil: 0,

  questions: [],
  bonusQuestions: [],
  recentIds: [],
  recentGenKeys: [],
  repoLoadedCount: 0,
  bonusLoadedCount: 0,
  repoSyncLabel: "Bank: Syncing...",

  activeTowers: {},
  subjectLocks: {}, // { [subjectKey]: expiresAtMs }

  castleCannonInstalled: false,
  castleCannonLevel: 1,
  castleCannonCooldown: 0,
  castleCannonAngle: Math.PI,
  castleCannonRecoil: 0,
  tandavCharges: 0,

  hp: CASTLE_MAX_HP,
  gold: STARTING_GOLD,
  mana: STARTING_SHAKTI,
  wave: 1,
  score: 0,
  waveTimeLeft: WAVE_CLOCK_SECONDS,
  waveActive: false,
  pausedForModal: false,
  modalOpen: false,
  submittingScore: false,
  lastFailedPayload: null,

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
  stats: { wellbeing: { right: 0, asked: 0 } },

  currentChallenge: null,
  questionTicker: null
};

let lastHudValues = { gold: state.gold, mana: state.mana, score: state.score };
let nextDemonId = 1;

/* ============================================================================
   1. AUDIO (MOBILE UNLOCK + MUTE)
   ============================================================================ */
const AudioCue = (() => {
  let ctx = null;
  let muted = false;

  function unlock() {
    try {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
    } catch (_) {}
  }

  function tone(freq, type = "sine", dur = 0.11, vol = 0.06) {
    if (muted) return;
    try {
      unlock();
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
    unlock,
    isMuted: () => muted,
    toggleMute: () => {
      muted = !muted;
      return muted;
    },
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
   2. HELPERS, LOCKS, SPEED SCALING & SAVE/RESTORE
   ============================================================================ */
function saveKey() {
  const cls = Number(state.user?.classNum || 10);
  const pen = String(state.user?.pen || "demo");
  return `brain_defender_v1_${cls}_${pen}`;
}

function saveRunState() {
  if (!state.user) return;
  try {
    const snap = {
      savedAt: Date.now(),
      user: state.user,
      mode: state.mode,
      lang: state.lang,
      endless: state.endless,
      hp: state.hp,
      gold: state.gold,
      mana: state.mana,
      wave: state.wave,
      score: state.score,
      waveTimeLeft: state.waveTimeLeft,
      waveActive: state.waveActive,
      selectedSubject: state.selectedSubject,
      castleCannonInstalled: state.castleCannonInstalled,
      castleCannonLevel: state.castleCannonLevel,
      tandavCharges: state.tandavCharges,
      subjectLocks: state.subjectLocks,
      stats: state.stats,
      towers: state.towers.map(t => ({
        padIndex: t.padIndex,
        x: t.x,
        y: t.y,
        subject: t.subject,
        level: t.level,
        damage: t.damage,
        range: t.range,
        fireRate: t.fireRate,
        totalSpent: t.totalSpent || BASE_CANNON_COST,
        targetMode: t.targetMode || "first",
        primary: t.primary,
        accent: t.accent
      }))
    };
    localStorage.setItem(saveKey(), JSON.stringify(snap));
  } catch (_) {}
}

function clearSavedRunState() {
  if (!state.user) return;
  try { localStorage.removeItem(saveKey()); } catch (_) {}
}

function loadSavedRunState(user) {
  try {
    const raw = localStorage.getItem(`brain_defender_v1_${Number(user.classNum || 10)}_${user.pen}`);
    if (!raw) return null;
    const snap = JSON.parse(raw);
    if (!snap || typeof snap !== "object") return null;
    return snap;
  } catch (_) {
    return null;
  }
}

function getLockRemainingSec(subjectKey) {
  const exp = state.subjectLocks[subjectKey] || 0;
  const rem = Math.max(0, (exp - Date.now()) / 1000);
  if (rem <= 0 && exp) delete state.subjectLocks[subjectKey];
  return rem;
}

function lockSubjectFor60s(subjectKey) {
  if (!subjectKey || subjectKey === "wellbeing" || subjectKey === CASTLE_CANNON_KEY) return;
  state.subjectLocks[subjectKey] = Date.now() + SUBJECT_LOCK_SECONDS * 1000;
  renderTowerPicker();
  saveRunState();
}

function getWaveSpeedMultiplier() {
  const exp = Math.max(0, (state.wave || 1) - 1);
  return Math.min(3.0, Math.pow(1.1, exp));
}

function getMaxTowerLevel() {
  return state.endless ? 9 : 3;
}

function getTowerRangeForLevel(spec, level) {
  const maxLvl = getMaxTowerLevel();
  const lvl = Math.max(1, Math.min(maxLvl, Number(level) || 1));
  return Math.min(280, Math.round((spec.range || 112) + (lvl - 1) * (spec.rangeStep || 22)));
}

function ensureStatBucket(subKey) {
  if (!subKey) return;
  if (!state.stats[subKey]) state.stats[subKey] = { right: 0, asked: 0 };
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

function canHitDemon(subjectKey, d) {
  if (subjectKey === CASTLE_CANNON_KEY) return true;
  return canonicalSubject(d.subject) === canonicalSubject(subjectKey);
}

function chooseTarget(originX, originY, candidates, mode = "first", path = PATH_SIEGE) {
  if (!candidates.length) return null;
  if (mode === "strongest") {
    return candidates.reduce((b, c) => (c.hp > b.hp ? c : b), candidates[0]);
  }
  if (mode === "weakest") {
    return candidates.reduce((b, c) => (c.hp < b.hp ? c : b), candidates[0]);
  }
  if (mode === "closest") {
    return candidates.reduce((b, c) =>
      Math.hypot(c.x - originX, c.y - originY) < Math.hypot(b.x - originX, b.y - originY) ? c : b
    , candidates[0]);
  }
  return candidates.reduce((b, c) => {
    const dB = b.wpIndex * 10000 - Math.hypot(b.x - (path[b.wpIndex]?.x || 0), b.y - (path[b.wpIndex]?.y || 0));
    const dC = c.wpIndex * 10000 - Math.hypot(c.x - (path[c.wpIndex]?.x || 0), c.y - (path[c.wpIndex]?.y || 0));
    return dC > dB ? c : b;
  }, candidates[0]);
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
    e.hp = e.maxHp = Math.max(14, Math.round(e.hp * 0.6));
    e.speed = Math.min(140, e.speed * 1.55);
    e.castleDamage = Math.max(12, Math.round(e.castleDamage * 0.75));
    e.goldReward = Math.max(8, e.goldReward - 2);
  } else if (kind === "brute") {
    e.hp = e.maxHp = Math.round(e.hp * 1.2);
    e.shield = e.maxShield = Math.round(e.hp * 0.6);
    e.speed = e.speed * 0.74;
    e.goldReward += 6;
    e.scoreReward += 15;
    e.castleDamage += 14;
  } else if (kind === "flyer") {
    e.hp = e.maxHp = Math.round(e.hp * 0.75);
    e.speed = e.speed * 1.1;
    e.goldReward += 5;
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

function computeTier() {
  if (state.wave === 1 && !state.endless) return 1;
  const base = state.wave === 2 ? 2 : (state.wave <= 4 ? 3 : 4);
  return Math.max(1, Math.min(4, base + state.tierOffset));
}

function tierLabel(t) {
  return ({
    1: "Tier 1: Super Easy",
    2: "Tier 2: Foundation",
    3: "Tier 3: Challenge",
    4: "Tier 4: Master / Boss"
  })[t] || "Tier 1: Super Easy";
}

/* ============================================================================
   3. QUESTION BANK & SELECTION
   ============================================================================ */
function updateRepoBadge() {
  const badge = document.getElementById("hudRepoBadge");
  if (!badge) return;
  badge.textContent = state.repoSyncLabel;
  badge.className = state.repoLoadedCount > 0 ? "badge ok" : "badge";
}

async function loadQuestionBank(forceRefresh = false) {
  const bank = await loadCombinedQuestionBank(forceRefresh);
  state.questions = bank.questions;
  state.bonusQuestions = bank.bonusQuestions || [];
  state.repoLoadedCount = bank.repoLoadedCount;
  state.bonusLoadedCount = bank.bonusLoadedCount || 0;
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
    working
  ].find(b => b.length > 0);

  if (!candidates?.length) return null;
  const picked = candidates[Math.floor(Math.random() * candidates.length)];
  state.recentIds.push(picked.id);
  if (state.recentIds.length > 40) state.recentIds.shift();
  return prepareShuffledQuestion(picked);
}

function selectWellbeingQuestionForClass(cls) {
  const pool = state.questions.filter(q => {
    const sub = canonicalSubject(q.subject);
    return Number(q.class) === Number(cls) && (sub === "wellbeing" || sub === "moral");
  });
  if (!pool.length) return null;
  const notRecent = pool.filter(q => !state.recentIds.includes(q.id));
  const working = notRecent.length > 0 ? notRecent : pool;
  const picked = working[Math.floor(Math.random() * working.length)];
  state.recentIds.push(picked.id);
  if (state.recentIds.length > 40) state.recentIds.shift();
  return prepareShuffledQuestion(picked);
}

function selectBonusQuestion() {
  if (!state.bonusQuestions.length) return null;
  const notRecent = state.bonusQuestions.filter(q => !state.recentIds.includes(q.id));
  const working = notRecent.length > 0 ? notRecent : state.bonusQuestions;
  const picked = working[Math.floor(Math.random() * working.length)];
  state.recentIds.push(picked.id);
  if (state.recentIds.length > 40) state.recentIds.shift();
  return prepareShuffledQuestion(picked);
}

function selectQuestion(subject) {
  const cls = Number(state.user?.classNum || 10);
  const tier = computeTier();
  const norm = subject === CASTLE_CANNON_KEY ? getRandomAvailableSubject() : (canonicalSubject(subject) || subject);

  if (norm === "wellbeing") return selectWellbeingQuestionForClass(cls);
  if (norm === "maths" && Math.random() < 0.45) {
    return prepareShuffledQuestion(generateProceduralMath(cls, tier, state.recentGenKeys));
  }

  let subPool = state.questions.filter(q => Number(q.class) === cls && canonicalSubject(q.subject) === norm);
  if (!subPool.length) subPool = state.questions.filter(q => canonicalSubject(q.subject) === norm);
  if (!subPool.length) {
    subPool = state.questions.filter(q => {
      const s = canonicalSubject(q.subject);
      return Number(q.class) === cls && s !== "wellbeing" && s !== "moral";
    });
  }
  if (!subPool.length) return prepareShuffledQuestion(generateProceduralMath(cls, tier, state.recentGenKeys));
  return pickFromCandidates(subPool, cls, tier) || prepareShuffledQuestion(generateProceduralMath(cls, tier, state.recentGenKeys));
}

function prepareShuffledQuestion(raw) {
  const len = raw.options.en.length;
  const order = Array.from({ length: len }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const hiOpts = Array.isArray(raw.options.hi) && raw.options.hi.length === len ? raw.options.hi : raw.options.en;
  return {
    ...raw,
    shuffledEn: order.map(i => raw.options.en[i]),
    shuffledHi: order.map(i => hiOpts[i]),
    shuffledAnswer: order.indexOf(raw.answerIndex),
    peekActive: false
  };
}

/* ============================================================================
   4. TOWER DECK & PICKER
   ============================================================================ */
function buildClassTowerDeck(classNum) {
  const cls = Number(classNum) || 10;
  const deck = {};
  const palette = [
    { primary: "#2dd4bf", accent: "#99f6e4", roleTag: "Subject Target", shortDesc: "Lv. 3 main / Lv. 9 Endless" },
    { primary: "#f472b6", accent: "#fbcfe8", roleTag: "Subject Target", shortDesc: "Lv. 3 main / Lv. 9 Endless" },
    { primary: "#60a5fa", accent: "#bfdbfe", roleTag: "Subject Target", shortDesc: "Lv. 3 main / Lv. 9 Endless" }
  ];
  let idx = 0;

  state.questions
    .filter(q => q.sourceType === "repo" && Number(q.class) === cls)
    .forEach(q => {
      const subKey = canonicalSubject(q.subject) || q.subject;
      if (!subKey || subKey === "wellbeing" || subKey === "moral" || deck[subKey]) return;
      ensureStatBucket(subKey);
      const label = String(q.subjectLabel || subKey).trim();
      const base = BASE_TOWER_SPECS[subKey];
      const pal = palette[idx++ % palette.length];
      deck[subKey] = {
        ...(base || {
          key: subKey,
          range: 116,
          rangeStep: 22,
          fireRate: 0.78,
          damage: 14,
          primary: pal.primary,
          accent: pal.accent
        }),
        key: subKey,
        label,
        roleTag: `${label} Target`,
        shortDesc: base?.shortDesc || pal.shortDesc,
        cost: BASE_CANNON_COST,
        hasRepoBoost: true
      };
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
  if (!container) return;
  const entries = Object.values(state.activeTowers);
  const openPads = Math.max(0, BUILD_PADS.length - state.towers.length);
  const maxLvl = getMaxTowerLevel();

  const cardsHtml = entries.map((t, i) => {
    const deployed = getDeployedCountForSubject(t.key);
    const lockSec = Math.ceil(getLockRemainingSec(t.key));
    const sel = t.key === state.selectedSubject ? "selected" : "";
    const lockedCls = lockSec > 0 ? "locked" : "";
    const boostCls = t.hasRepoBoost ? "boosted" : "";
    const countLabel = lockSec > 0
      ? `🔒 ${lockSec}s lock`
      : `${deployed} deployed • ${openPads} free`;

    return `
      <button type="button" class="tower-card ${sel} ${boostCls} ${lockedCls}" data-subject="${t.key}">
        <div class="tower-card-top">
          <span class="tower-card-name">${i + 1}. ${t.label}</span>
          <span class="tower-card-cost">${t.cost}g</span>
        </div>
        <span class="tower-card-desc"><strong>${t.roleTag}:</strong> ${t.shortDesc}</span>
        <div class="tower-card-meta">
          <span class="tower-card-count">${countLabel}</span>
          <span class="tower-card-tag">Max Lv.${maxLvl}</span>
        </div>
      </button>
    `;
  }).join("");

  const castleSel = state.selectedSubject === CASTLE_CANNON_KEY ? "selected" : "";
  const castleHtml = `
    <button type="button" class="tower-card castle-card ${castleSel}" data-subject="${CASTLE_CANNON_KEY}">
      <div class="tower-card-top">
        <span class="tower-card-name">🏰 Castle Cannon</span>
        <span class="tower-card-cost">85g</span>
      </div>
      <span class="tower-card-desc"><strong>Any Demon:</strong> ${state.tandavCharges} Shiv-Tandav bursts ready</span>
      <div class="tower-card-meta">
        <span class="tower-card-count">${state.castleCannonInstalled ? `Lv.${state.castleCannonLevel}/${maxLvl}` : "Ready to mount"}</span>
        <span class="tower-card-tag" style="background:rgba(251,191,36,0.2); color:#fde047;">Omni</span>
      </div>
    </button>
  `;

  container.innerHTML = cardsHtml + castleHtml;
  container.querySelectorAll(".tower-card").forEach(card => {
    card.addEventListener("click", () => {
      AudioCue.unlock();
      state.selectedSubject = card.dataset.subject;
      renderTowerPicker();
    });
  });
}

/* ============================================================================
   5. AUTH, REPAIRS, SHAKTI, SHIV-TANDAV, BONUS QUIZ & RESALE
   ============================================================================ */
function showEntryMessage(msg, isError = false) {
  const el = document.getElementById("entryNotice");
  el.textContent = msg;
  el.className = isError ? "auth-status err" : "auth-status";
}

async function handleVerifyLogin() {
  AudioCue.unlock();
  const now = Date.now();
  if (now < state.authCooldownUntil) {
    showEntryMessage(`Too many tries. Wait ${Math.ceil((state.authCooldownUntil - now) / 1000)}s.`, true);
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
    showEntryMessage("Unable to reach server right now.", true);
  } finally {
    btn.disabled = false;
  }
}

async function handleDemoLogin() {
  AudioCue.unlock();
  const cls = Number(document.getElementById("classSelect").value) || 10;
  state.user = { pen: "DEMO", name: "Demo Explorer", school: "", classNum: cls, isDemo: true };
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

  document.getElementById("hudTimerChip").style.display = state.mode === "test90" ? "flex" : "none";
  buildClassTowerDeck(state.user.classNum);

  const saved = loadSavedRunState(state.user);
  if (saved && saved.user?.classNum === state.user.classNum) {
    restoreFromSave(saved);
  } else {
    resetMatch(false);
  }

  refreshLeaderboardUI(state.user);
  requestAnimationFrame(renderLoop);
}

function restoreFromSave(snap) {
  state.mode = snap.mode || state.mode;
  state.lang = snap.lang || state.lang;
  state.endless = Boolean(snap.endless);
  state.hp = Math.min(CASTLE_MAX_HP, Number(snap.hp ?? CASTLE_MAX_HP));
  state.gold = Number(snap.gold ?? STARTING_GOLD);
  state.mana = Math.min(SHAKTI_CAP, Number(snap.mana ?? STARTING_SHAKTI));
  state.wave = Number(snap.wave ?? 1);
  state.score = Number(snap.score ?? 0);
  state.waveTimeLeft = Number(snap.waveTimeLeft ?? WAVE_CLOCK_SECONDS);
  state.waveActive = false; // Always restore to paused pre-wave/pre-quiz state
  state.selectedSubject = snap.selectedSubject || state.selectedSubject;
  state.castleCannonInstalled = Boolean(snap.castleCannonInstalled);
  state.castleCannonLevel = Number(snap.castleCannonLevel || 1);
  state.tandavCharges = Number(snap.tandavCharges || 0);
  state.subjectLocks = snap.subjectLocks || {};
  state.stats = snap.stats || { wellbeing: { right: 0, asked: 0 } };
  state.demons = [];
  state.spawnQueue = [];
  state.towers = (snap.towers || []).map(t => ({
    ...t,
    cooldown: 0,
    angle: 0,
    recoil: 0
  }));

  lastHudValues = { gold: state.gold, mana: state.mana, score: state.score };
  const waveBtn = document.getElementById("startWaveBtn");
  waveBtn.disabled = false;
  waveBtn.textContent = `Start Wave ${state.wave}${state.wave % 3 === 0 ? " (Boss)" : ""}`;
  renderTowerPicker();
  refreshHud(false);
  refreshMastery();
  spawnPopup(440, 175, "SAVED RUN RESTORED (PAUSED)", "#38bdf8");
}

function resetMatch(startEndless) {
  clearSavedRunState();
  const preservedGold = startEndless ? state.gold : STARTING_GOLD;
  const preservedMana = startEndless ? state.mana : STARTING_SHAKTI;
  const preservedScore = startEndless ? state.score : 0;

  if (!startEndless) {
    state.hp = CASTLE_MAX_HP;
    state.castleCannonInstalled = false;
    state.castleCannonLevel = 1;
    state.castleCannonCooldown = 0;
    state.castleCannonRecoil = 0;
    state.tandavCharges = 0;
    state.subjectLocks = {};
    state.wrongStreak = 0;
    state.tierOffset = 0;
    state.stats = { wellbeing: { right: 0, asked: 0 } };
    Object.keys(state.activeTowers).forEach(k => ensureStatBucket(k));
    state.towers = [];
  } else {
    const maxLvl = getMaxTowerLevel();
    if (state.castleCannonLevel > maxLvl) state.castleCannonLevel = maxLvl;
    state.towers.forEach(t => { if (t.level > maxLvl) t.level = maxLvl; });
  }

  state.gold = preservedGold;
  state.mana = preservedMana;
  state.score = preservedScore;
  state.wave = startEndless ? VICTORY_WAVE + 1 : 1;
  state.endless = Boolean(startEndless);
  state.waveTimeLeft = WAVE_CLOCK_SECONDS;
  state.waveActive = false;
  state.pausedForModal = false;
  state.modalOpen = false;
  state.submittingScore = false;
  state.lastFailedPayload = null;

  state.demons = [];
  state.projectiles = [];
  state.zapArcs = [];
  state.stormEffects = [];
  state.particles = [];
  state.popups = [];
  state.spawnQueue = [];
  state.screenShake = 0;
  state.stormFlash = 0;

  lastHudValues = { gold: state.gold, mana: state.mana, score: state.score };
  const waveBtn = document.getElementById("startWaveBtn");
  waveBtn.disabled = false;
  waveBtn.textContent = `Start Wave ${state.wave}${state.wave % 3 === 0 ? " (Boss)" : ""}`;

  renderTowerPicker();
  refreshHud(false);
  refreshMastery();
  saveRunState();

  if (state.mode === "test90") beginWave();
}

function handleRepairTier(amount) {
  if (state.modalOpen || state.submittingScore) return;
  AudioCue.unlock();
  if (state.gold < amount) {
    spawnPopup(795, 175, `Need ${amount}g!`, "#fb7185");
    return;
  }
  if (state.hp >= CASTLE_MAX_HP) {
    spawnPopup(795, 175, "HP FULL (1000)!", "#86efac");
    return;
  }
  const gained = Math.min(amount, CASTLE_MAX_HP - state.hp);
  state.gold -= amount;
  state.hp += gained;
  AudioCue.build();
  spawnBurst(802, 222, "#4ade80", 16);
  spawnPopup(795, 175, `+${gained} HP`, "#4ade80");
  refreshHud(true);
  saveRunState();
}

function handleRefillShakti() {
  if (state.modalOpen || state.submittingScore) return;
  AudioCue.unlock();
  if (state.mana >= SHAKTI_CAP) {
    spawnPopup(780, 140, "SHAKTI FULL!", "#c4b5fd");
    return;
  }
  if (state.gold < SHAKTI_REFILL_COST) {
    spawnPopup(780, 140, `Need ${SHAKTI_REFILL_COST}g!`, "#fb7185");
    return;
  }
  state.gold -= SHAKTI_REFILL_COST;
  state.mana = SHAKTI_CAP;
  AudioCue.build();
  spawnBurst(830, 150, "#a5b4fc", 18);
  spawnPopup(780, 140, "SHAKTI 100!", "#c4b5fd", 16);
  refreshHud(true);
  saveRunState();
}

function handleTandavReloadOrFire() {
  if (state.modalOpen || state.submittingScore) return;
  AudioCue.unlock();

  if (state.tandavCharges > 0) {
    if (!state.demons.length) {
      spawnPopup(440, 185, "No enemies on screen!", "#fde047");
      return;
    }
    state.tandavCharges--;
    state.castleCannonInstalled = true;
    state.castleCannonRecoil = 1.2;
    state.screenShake = 1.05;
    state.stormFlash = 0.65;
    AudioCue.storm();

    let hits = 0;
    state.demons.forEach(d => {
      const dmg = Math.max(1, Math.round(d.maxHp * TANDAV_BURST_PCT));
      d.hp -= dmg;
      d.hitFlash = 0.25;
      pushStormBolt(d.x, d.y, "#fde047");
      spawnBurst(d.x, d.y, "#fde047", 18);
      spawnPopup(d.x, d.y - 22, `⚡ -${dmg} HP`, "#fde047");
      hits++;
    });
    spawnPopup(440, 150, `SHIV-TANDAV! (${hits} hit, ${state.tandavCharges} left)`, "#fde047");
    renderTowerPicker();
    refreshHud(true);
    saveRunState();
    return;
  }

  if (state.gold < TANDAV_RELOAD_COST) {
    spawnPopup(440, 185, `Need ${TANDAV_RELOAD_COST}g to reload!`, "#fb7185");
    return;
  }
  state.gold -= TANDAV_RELOAD_COST;
  state.tandavCharges = TANDAV_SEGMENTS;
  state.castleCannonInstalled = true;
  AudioCue.build();
  spawnPopup(440, 165, "SHIV-TANDAV RELOADED (4 BURSTS)!", "#fde047");
  renderTowerPicker();
  refreshHud(true);
  saveRunState();
}

function handleBonusQuiz() {
  if (state.modalOpen || state.submittingScore) return;
  AudioCue.unlock();
  const q = selectBonusQuestion();
  if (!q) {
    spawnPopup(440, 180, "No DOT / ELC bonus questions loaded", "#fb7185");
    return;
  }
  openQuestionPrompt({
    question: q,
    subject: q.subject || "bonus",
    headerText: `🎯 BONUS (${(q.track || "DOT/ELC").toUpperCase()}) • +${BONUS_QUIZ_GOLD}g`,
    countsTowardLock: false,
    onSuccess: () => {
      state.gold += BONUS_QUIZ_GOLD;
      state.score += 15;
      spawnPopup(440, 170, `+${BONUS_QUIZ_GOLD}g BONUS!`, "#4ade80", 16);
      refreshHud(true);
      saveRunState();
    },
    onFail: () => {
      spawnPopup(440, 170, "0g Penalty — Keep Farming!", "#cbd5e1");
    }
  });
}

function resellTowerAtPad(padIndex) {
  const tower = state.towers.find(t => t.padIndex === padIndex);
  if (!tower) return false;
  const lockSec = getLockRemainingSec(tower.subject);
  if (lockSec > 0) {
    spawnPopup(tower.x, tower.y - 24, `LOCKED (${Math.ceil(lockSec)}s) — NO RESALE`, "#fb7185");
    return true;
  }
  const refund = Math.max(0, (tower.totalSpent || BASE_CANNON_COST) - 10);
  state.towers = state.towers.filter(t => t.padIndex !== padIndex);
  state.gold += refund;
  AudioCue.build();
  spawnBurst(tower.x, tower.y, "#fde047", 14);
  spawnPopup(tower.x, tower.y - 22, `SOLD +${refund}g`, "#fde047");
  renderTowerPicker();
  refreshHud(true);
  saveRunState();
  return true;
}

/* ============================================================================
   6. QUESTION MODAL (UN-TIMED EXPLANATION + WELLBEING GATE + 60s LOCK)
   ============================================================================ */
function finishQuestionModal() {
  const ch = state.currentChallenge;
  if (!ch || ch.finished) return;
  ch.finished = true;
  clearInterval(state.questionTicker);
  state.questionTicker = null;

  document.getElementById("questionModal").classList.remove("open");
  state.modalOpen = false;
  state.pausedForModal = false;
  state.currentChallenge = null;

  if (ch.answeredRight) {
    if (ch.onSuccess) ch.onSuccess(ch.fastAnswer);
  } else {
    if (ch.countsTowardLock && ch.subject) {
      lockSubjectFor60s(ch.subject);
    }
    if (ch.onFail) ch.onFail();
  }
}

function openQuestionPrompt({ question, subject, headerText, countsTowardLock = true, onSuccess, onFail }) {
  const q = question || selectQuestion(subject);
  if (!q) {
    if (onFail) onFail();
    return;
  }

  state.modalOpen = true;
  state.pausedForModal = true;
  clearInterval(state.questionTicker);

  state.currentChallenge = {
    q,
    subject,
    countsTowardLock,
    totalSec: QUESTION_TIMER_SECONDS,
    leftSec: QUESTION_TIMER_SECONDS,
    attempted: false,
    answeredRight: false,
    fastAnswer: false,
    finished: false,
    onSuccess,
    onFail
  };

  document.getElementById("qSubjectBadge").textContent = headerText || (q.subjectLabel || subject).toUpperCase();
  const normSub = canonicalSubject(q.subject);
  document.getElementById("qTierBadge").textContent =
    (normSub === "wellbeing" || normSub === "moral") ? "Wellbeing Gate" : tierLabel(q.difficulty || computeTier());

  document.getElementById("qMeterWrap").style.display = "block";
  document.getElementById("qTimerBadge").textContent = `${QUESTION_TIMER_SECONDS.toFixed(1)}s`;
  document.getElementById("qFeedbackArea").style.display = "none";
  document.getElementById("qFeedbackText").innerHTML = "";
  document.getElementById("peekLangBtn").style.display = state.lang === "dual" ? "none" : "inline-block";

  renderPromptBody();
  document.getElementById("questionModal").classList.add("open");

  updateQuestionTimerBar();
  state.questionTicker = setInterval(() => {
    const ch = state.currentChallenge;
    if (!ch || ch.finished || ch.attempted) return;
    ch.leftSec -= 0.1;
    if (ch.leftSec <= 0) {
      ch.leftSec = 0;
      updateQuestionTimerBar();
      resolveQuestion(-1);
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
  const showSecondary = state.lang === "dual" || q.peekActive;
  const primaryIsHi = state.lang === "hi";

  const promptBox = document.getElementById("qPromptArea");
  promptBox.innerHTML = primaryIsHi
    ? `<div class="q-stem-main">${hiText || enText}</div>` + (showSecondary && enText !== hiText ? `<div class="q-stem-sub">EN: ${enText}</div>` : "")
    : `<div class="q-stem-main">${enText || hiText}</div>` + (showSecondary && hasDistinctHi ? `<div class="q-stem-sub">हिन्दी: ${hiText}</div>` : "");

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
    btn.innerHTML = primaryIsHi
      ? (showSecondary && optHasDistinctHi ? `<strong>${String.fromCharCode(65 + idx)}.</strong> ${hiOpt} <span style="color:var(--muted);">(${enOpt})</span>` : `<strong>${String.fromCharCode(65 + idx)}.</strong> ${hiOpt}`)
      : (showSecondary && optHasDistinctHi ? `<strong>${String.fromCharCode(65 + idx)}.</strong> ${enOpt} <span style="color:var(--muted);">/ ${hiOpt}</span>` : `<strong>${String.fromCharCode(65 + idx)}.</strong> ${enOpt}`);
    btn.onclick = () => resolveQuestion(idx);
    choicesBox.appendChild(btn);
  });
}

function resolveQuestion(choiceIdx) {
  const ch = state.currentChallenge;
  if (!ch || ch.attempted || ch.finished) return;
  ch.attempted = true;
  ch.chosenIdx = choiceIdx;
  clearInterval(state.questionTicker);
  state.questionTicker = null;

  const q = ch.q;
  const subKey = canonicalSubject(q.subject) || q.subject;
  const isRight = choiceIdx === q.shuffledAnswer;
  const fastAnswer = isRight && (ch.leftSec / ch.totalSec) >= 0.5;
  ch.answeredRight = isRight;
  ch.fastAnswer = fastAnswer;

  if (!q.isBonus) {
    ensureStatBucket(subKey);
    state.stats[subKey].asked++;
    if (isRight) state.stats[subKey].right++;
    refreshMastery();
  }

  document.querySelectorAll("#qChoicesArea .choice-opt").forEach((b, i) => {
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
    if (!q.isBonus) {
      const pts = fastAnswer ? 40 : 25;
      state.score += pts;
      state.mana = Math.min(SHAKTI_CAP, state.mana + (fastAnswer ? 20 : 15));
    }
    fbText.innerHTML = `<strong style="color:#86efac;">${fastAnswer ? "Swift & Right!" : "Correct!"}</strong> ${expText}`;
  } else {
    AudioCue.lose();
    state.wrongStreak++;
    if (ch.countsTowardLock && ch.subject && ch.subject !== "wellbeing") {
      fbText.innerHTML = `<strong style="color:#fda4af;">${choiceIdx === -1 ? "Time's Up!" : "Not Quite!"}</strong> ${SUBJECT_LOCK_SECONDS}s subject lock applied. ${expText}`;
    } else {
      fbText.innerHTML = `<strong style="color:#fda4af;">${choiceIdx === -1 ? "Time's Up!" : "Not Quite!"}</strong> ${expText}`;
    }
  }

  refreshHud(true);
  saveRunState();
}

/* ============================================================================
   7. WAVES, TOWER PLACEMENT, SIMULATION & RENDERING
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
  AudioCue.unlock();
  state.waveActive = true;
  state.waveTimeLeft = WAVE_CLOCK_SECONDS;
  const waveBtn = document.getElementById("startWaveBtn");
  waveBtn.disabled = true;
  waveBtn.textContent = `Wave ${state.wave} In Progress...`;
  state.spawnQueue = [];

  const activePath = getActivePath();
  const subjects = getAvailableSubjectKeys();
  const mixPool = subjects.length > 0 ? subjects : ["maths"];
  const speedMult = getWaveSpeedMultiplier();
  const isBossWave = state.wave % 3 === 0;
  const count = Math.max(5 + state.wave, mixPool.length * 2);

  for (let i = 0; i < count; i++) {
    const subKey = mixPool[i % mixPool.length];
    const spec = state.activeTowers[subKey] || BASE_TOWER_SPECS[subKey];
    const boss = isBossWave && i === count - 1;
    const baseHp = boss ? 340 + state.wave * 110 : 52 + state.wave * 26;
    const baseSpd = (boss ? 28 : 34) * speedMult;

    const foe = {
      id: nextDemonId++,
      subject: subKey,
      subjectLabel: spec?.label || subKey.toUpperCase(),
      color: spec?.primary || "#fb923c",
      hp: baseHp,
      maxHp: baseHp,
      speed: baseSpd,
      baseSpeed: baseSpd,
      powerMult: 1,
      goldReward: boss ? 35 : 10,
      scoreReward: boss ? 150 : 25,
      castleDamage: boss ? 95 : 35,
      isBoss: boss,
      path: activePath
    };
    state.spawnQueue.push(boss ? foe : applyEnemyKind(foe, pickEnemyKind(i, state.wave)));
  }

  state.spawnDelay = 0.35;
  refreshHud(false);
  saveRunState();
}

function buildSkyLightningBolt(targetX, targetY) {
  const startX = targetX + (Math.random() - 0.5) * 90;
  const pts = [{ x: startX, y: 0 }];
  for (let s = 1; s < 9; s++) {
    const t = s / 9;
    pts.push({ x: startX + (targetX - startX) * t + (Math.random() - 0.5) * 40, y: targetY * t });
  }
  pts.push({ x: targetX, y: targetY });
  return pts;
}

function pushStormBolt(x, y, color) {
  state.stormEffects.push({ type: "bolt", points: buildSkyLightningBolt(x, y), life: 0.65, maxLife: 0.65, color });
}

// Wellbeing Gate for Ultimate Storm (100 Shakti):
// Right: 5s freeze + 20% power reduction; Wrong/Expiry: -40 Shakti
function triggerUltimateStorm() {
  if (state.mana < STORM_SHAKTI_COST || state.modalOpen || state.submittingScore) return;
  AudioCue.unlock();
  const q = selectWellbeingQuestionForClass(Number(state.user?.classNum || 10));
  openQuestionPrompt({
    question: q,
    subject: "wellbeing",
    headerText: "⚡ WELLBEING GATE • ULTIMATE STORM (100 SHAKTI)",
    countsTowardLock: false,
    onSuccess: () => {
      state.mana = Math.max(0, state.mana - STORM_SHAKTI_COST);
      state.screenShake = 0.9;
      state.stormFlash = 0.7;
      AudioCue.storm();

      state.demons.forEach(d => {
        d.freezeTimer = Math.max(d.freezeTimer || 0, 5.0);
        d.powerMult = Math.max(0.2, (d.powerMult || 1) * 0.8);
        d.hitFlash = 0.3;
        pushStormBolt(d.x, d.y, "#e879f9");
        spawnBurst(d.x, d.y, "#e879f9", 18);
        spawnPopup(d.x, d.y - 24, "❄️ 5s FREEZE • -20% PWR", "#f0abfc");
      });
      state.score += 75;
      refreshHud(true);
      saveRunState();
    },
    onFail: () => {
      state.mana = Math.max(0, state.mana - 40);
      spawnPopup(440, 175, "Wellbeing Missed: -40 Shakti", "#fb7185", 15);
      refreshHud(true);
      saveRunState();
    }
  });
}

function handleBoardClick(evt) {
  if (state.modalOpen || state.submittingScore) return;
  AudioCue.unlock();
  const rect = canvas.getBoundingClientRect();
  const px = (evt.clientX - rect.left) * (canvas.width / rect.width);
  const py = (evt.clientY - rect.top) * (canvas.height / rect.height);

  if (Math.hypot(px - CASTLE_ANCHOR.x, py - (CASTLE_ANCHOR.y - 25)) <= 46) {
    handleTandavReloadOrFire();
    return;
  }

  const hitR = padHitRadius();
  const maxLvl = getMaxTowerLevel();

  for (let idx = 0; idx < BUILD_PADS.length; idx++) {
    const pad = BUILD_PADS[idx];
    if (Math.hypot(px - pad.x, py - pad.y) > hitR) continue;

    const existing = state.towers.find(t => t.padIndex === idx);
    if (existing) {
      if (evt.shiftKey) {
        resellTowerAtPad(idx);
        return;
      }
      const lockSec = getLockRemainingSec(existing.subject);
      if (lockSec > 0) {
        spawnPopup(existing.x, existing.y - 24, `LOCKED (${Math.ceil(lockSec)}s)`, "#fb7185");
        return;
      }
      if (existing.level >= maxLvl) {
        spawnPopup(existing.x, existing.y - 22, state.endless ? `MAX LV.${maxLvl}` : "MAX LV.3 (LV.9 ENDLESS)", existing.primary);
        return;
      }
      const upgCost = BASE_CANNON_COST + existing.level * UPGRADE_CANNON_STEP;
      if (state.gold < upgCost) {
        spawnPopup(existing.x, existing.y - 22, `Need ${upgCost}g!`, "#fb7185");
        return;
      }
      const cfg = state.activeTowers[existing.subject] || BASE_TOWER_SPECS[existing.subject];
      const nextLvl = existing.level + 1;
      openQuestionPrompt({
        subject: existing.subject,
        headerText: `UPGRADE ${cfg.label.toUpperCase()} → LV.${nextLvl} (${upgCost}g)`,
        onSuccess: (swift) => {
          if (state.gold < upgCost) return;
          state.gold -= upgCost;
          existing.totalSpent = (existing.totalSpent || BASE_CANNON_COST) + upgCost;
          existing.level = nextLvl;
          existing.range = getTowerRangeForLevel(cfg, nextLvl);
          existing.damage += 12 + (swift ? 4 : 0);
          existing.fireRate = Math.max(0.25, existing.fireRate * 0.88);
          AudioCue.build();
          spawnBurst(existing.x, existing.y, existing.primary, 18);
          spawnPopup(existing.x, existing.y - 24, `LV.${nextLvl}`, existing.primary);
          refreshHud(true);
          saveRunState();
        }
      });
      return;
    }

    if (state.selectedSubject === CASTLE_CANNON_KEY) {
      handleTandavReloadOrFire();
      return;
    }

    const cfg = state.activeTowers[state.selectedSubject];
    if (!cfg) return;
    const lockSec = getLockRemainingSec(cfg.key);
    if (lockSec > 0) {
      spawnPopup(pad.x, pad.y - 22, `LOCKED (${Math.ceil(lockSec)}s)`, "#fb7185");
      return;
    }
    if (state.gold < cfg.cost) {
      spawnPopup(pad.x, pad.y - 22, `Need ${cfg.cost}g!`, "#fb7185");
      return;
    }

    openQuestionPrompt({
      subject: cfg.key,
      headerText: `BUILD ${cfg.label.toUpperCase()} (${cfg.cost}g)`,
      onSuccess: (swift) => {
        if (state.gold < cfg.cost) return;
        state.gold -= cfg.cost;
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
          range: getTowerRangeForLevel(cfg, 1),
          fireRate: cfg.fireRate,
          totalSpent: cfg.cost,
          targetMode: "first",
          primary: cfg.primary,
          accent: cfg.accent
        });
        AudioCue.build();
        spawnBurst(pad.x, pad.y, cfg.primary, 15);
        renderTowerPicker();
        refreshHud(true);
        saveRunState();
      }
    });
    return;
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
      state.hp = Math.max(0, state.hp - (80 + state.demons.length * 25));
      state.demons = [];
      state.spawnQueue = [];
      state.waveActive = false;
      if (state.hp <= 0) { concludeMatch(false); return; }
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
        freezeTimer: 0,
        hitFlash: 0,
        shield: next.shield || 0,
        maxShield: next.maxShield || 0
      });
      state.spawnDelay = Math.max(0.38, 0.95 - state.wave * 0.05);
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
      spawnPopup(d.x, d.y - 16, `+${d.goldReward}g`, "#fde047", 14);
      state.demons.splice(i, 1);
      refreshHud(true);
      continue;
    }

    if (d.slowTimer > 0) d.slowTimer -= dt;
    const speedNow = d.freezeTimer > 0 ? 0 : (d.slowTimer > 0 ? d.speed * 0.65 : d.speed);
    const targetPt = route[d.wpIndex] || route[route.length - 1];
    const dx = targetPt.x - d.x;
    const dy = targetPt.y - d.y;
    const dist = Math.hypot(dx, dy);

    if (d.freezeTimer <= 0 && dist < 3.5) {
      d.wpIndex++;
      if (d.wpIndex >= route.length) {
        const breachDmg = Math.round(d.castleDamage * (d.powerMult || 1));
        state.hp = Math.max(0, state.hp - breachDmg);
        AudioCue.lose();
        spawnPopup(785, 185, `-${breachDmg} HP`, "#fb7185");
        state.demons.splice(i, 1);
        refreshHud(false);
        if (state.hp <= 0) { concludeMatch(false); return; }
      }
    } else if (d.freezeTimer <= 0 && dist > 0) {
      d.x += (dx / dist) * speedNow * dt;
      d.y += (dy / dist) * speedNow * dt;
    }
  }

  const activePath = getActivePath();
  state.towers.forEach(t => {
    t.cooldown -= dt;
    if (t.recoil > 0) t.recoil = Math.max(0, t.recoil - dt * 5);
    const inRange = state.demons.filter(d => canHitDemon(t.subject, d) && Math.hypot(d.x - t.x, d.y - t.y) <= t.range);
    const foe = chooseTarget(t.x, t.y, inRange, t.targetMode || "first", activePath);
    if (foe) {
      t.angle = Math.atan2(foe.y - t.y, foe.x - t.x);
      if (t.cooldown <= 0) {
        t.cooldown = t.fireRate;
        t.recoil = 1;
        AudioCue.shoot();
        state.projectiles.push({ x: t.x, y: t.y, targetId: foe.id, speed: 440, damage: t.damage, level: t.level, subject: t.subject, color: t.primary });
      }
    }
  });

  if (state.castleCannonInstalled) {
    state.castleCannonCooldown -= dt;
    if (state.castleCannonRecoil > 0) state.castleCannonRecoil = Math.max(0, state.castleCannonRecoil - dt * 5);
    const castleRange = Math.min(460, 260 + (state.castleCannonLevel - 1) * 25);
    const inRange = state.demons.filter(d => Math.hypot(d.x - CASTLE_ANCHOR.x, d.y - (CASTLE_ANCHOR.y - 25)) <= castleRange);
    const anyFoe = chooseTarget(CASTLE_ANCHOR.x, CASTLE_ANCHOR.y - 25, inRange, "strongest", activePath);
    if (anyFoe) {
      state.castleCannonAngle = Math.atan2(anyFoe.y - (CASTLE_ANCHOR.y - 25), anyFoe.x - CASTLE_ANCHOR.x);
      if (state.castleCannonCooldown <= 0) {
        state.castleCannonCooldown = Math.max(0.32, 0.85 - (state.castleCannonLevel - 1) * 0.06);
        state.castleCannonRecoil = 1;
        state.projectiles.push({ x: CASTLE_ANCHOR.x, y: CASTLE_ANCHOR.y - 25, targetId: anyFoe.id, speed: 490, damage: 18 + (state.castleCannonLevel - 1) * 10, level: state.castleCannonLevel, subject: CASTLE_CANNON_KEY, color: "#fde047" });
      }
    }
  }

  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    const target = state.demons.find(d => d.id === p.targetId);
    if (!target) { state.projectiles.splice(i, 1); continue; }
    const dx = target.x - p.x;
    const dy = target.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 10) {
      AudioCue.hit();
      damageDemon(target, p.damage);
      target.hitFlash = 0.12;
      spawnBurst(target.x, target.y, p.color, 7);
      if (p.subject === "grammar") target.slowTimer = 2.6;
      if (p.subject === "gk") target.freezeTimer = Math.max(target.freezeTimer || 0, 0.6 + (p.level - 1) * 0.2);
      state.projectiles.splice(i, 1);
    } else {
      p.x += (dx / dist) * p.speed * dt;
      p.y += (dy / dist) * p.speed * dt;
    }
  }

  state.stormEffects.forEach(ef => {
    ef.life -= dt;
    if (ef.type === "ring") ef.radius += 340 * dt;
  });
  state.stormEffects = state.stormEffects.filter(ef => ef.life > 0);
  state.particles.forEach(pt => { pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.life -= dt; });
  state.particles = state.particles.filter(pt => pt.life > 0);
  state.popups.forEach(pop => { pop.y -= 24 * dt; pop.life -= dt; });
  state.popups = state.popups.filter(pop => pop.life > 0);

  if (state.waveActive && state.spawnQueue.length === 0 && state.demons.length === 0) {
    state.waveActive = false;
    if (state.hp >= CASTLE_MAX_HP || (state.hp === CASTLE_MAX_HP && state.demons.length === 0)) {
      const bonus = Math.round(100 * Math.pow(1.1, state.wave - 1));
      state.gold += bonus;
      spawnPopup(440, 150, `FLAWLESS WAVE +${bonus}g!`, "#4ade80", 15);
    }
    refreshHud(true);
    completeWaveStep();
  }
}

function completeWaveStep() {
  const finishedWave = state.wave;
  const cls = Number(state.user?.classNum || 10);
  const wb = selectWellbeingQuestionForClass(cls);
  if (!wb) { afterWaveStep(finishedWave); return; }

  openQuestionPrompt({
    question: wb,
    subject: "wellbeing",
    headerText: "🌿 WELLBEING CHECK",
    countsTowardLock: false,
    onSuccess: () => afterWaveStep(finishedWave),
    onFail: () => afterWaveStep(finishedWave)
  });
}

function afterWaveStep(finishedWave) {
  if (!state.endless && finishedWave === VICTORY_WAVE) {
    concludeMatch(true);
    return;
  }
  state.wave = finishedWave + 1;
  const waveBtn = document.getElementById("startWaveBtn");
  waveBtn.disabled = false;
  waveBtn.textContent = `Start Wave ${state.wave}${state.wave % 3 === 0 ? " (Boss)" : ""}`;
  refreshHud(false);
  saveRunState();
  if (state.mode === "test90") beginWave();
}

function setSavingSpinnerVisible(visible, titleText = "Saving Final Score...", subText = "Syncing with Leaderboard...") {
  const modal = document.getElementById("savingModal");
  if (!modal) return;
  document.getElementById("savingTitle").textContent = titleText;
  document.getElementById("savingSubtext").textContent = subText;
  modal.classList.toggle("open", Boolean(visible));
}

async function submitScoreWithSpinner({ titleText, subText, existingPayload = null }) {
  if (!state.user || state.user.isDemo || state.score <= 0) {
    return { saved: false, retryable: false, msg: state.user?.isDemo ? "Demo mode: scores are not saved." : "No points scored yet." };
  }
  state.submittingScore = true;
  setSavingSpinnerVisible(true, titleText, subText);
  try {
    const res = await submitScoreRemote({
      user: state.user,
      mode: state.mode,
      score: state.score,
      wave: state.wave,
      stats: state.stats,
      existingPayload
    });
    if (res.saved) {
      state.lastFailedPayload = null;
      await refreshLeaderboardUI(state.user);
    } else if (res.retryable) {
      state.lastFailedPayload = res.payload || null;
    }
    return res;
  } finally {
    state.submittingScore = false;
    setSavingSpinnerVisible(false);
  }
}

async function concludeMatch(victory) {
  state.modalOpen = true;
  state.waveActive = false;
  clearInterval(state.questionTicker);
  clearSavedRunState();

  const bonus = victory ? 150 + Math.round(state.hp / 10) : 0;
  if (bonus > 0) { state.score += bonus; refreshHud(true); }

  const saveResult = await submitScoreWithSpinner({
    titleText: victory ? "Saving Victory Score..." : "Saving Final Score...",
    subText: "Updating the Castle Leaderboard."
  });

  document.getElementById("endIcon").textContent = victory ? "👑" : "🛡️";
  document.getElementById("endTitle").textContent = victory ? "Castle Saved — Wave 6 Victory!" : "Castle Fallen!";
  document.getElementById("endSummary").textContent = victory
    ? `HP: ${state.hp} • Bonus: +${bonus} pts • Score: ${state.score}.`
    : `Reached Wave ${state.wave} with ${state.score} points.`;

  const retryBtn = document.getElementById("retrySaveBtn");
  const endlessBtn = document.getElementById("endlessBtn");
  const saveEl = document.getElementById("endSaveStatus");

  endlessBtn.style.display = victory ? "inline-block" : "none";
  retryBtn.style.display = saveResult.retryable ? "inline-block" : "none";
  saveEl.style.color = saveResult.saved ? "#86efac" : "#fde047";
  saveEl.textContent = saveResult.saved ? `Score Saved! Best: ${saveResult.bestScore}` : (saveResult.msg || "Match complete.");

  document.getElementById("endModal").classList.add("open");
}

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
    const mag = state.screenShake * 14;
    ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const activePath = getActivePath();
  ctx.fillStyle = "#07122c";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#1f356a";
  ctx.lineWidth = 38;
  ctx.beginPath();
  activePath.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();

  BUILD_PADS.forEach((pad, idx) => {
    const built = state.towers.find(t => t.padIndex === idx);
    if (!built) {
      ctx.beginPath();
      ctx.arc(pad.x, pad.y, 19, 0, Math.PI * 2);
      ctx.fillStyle = state.hoveredPad === idx ? "rgba(56,189,248,0.25)" : "rgba(56,189,248,0.1)";
      ctx.fill();
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "900 14px monospace";
      ctx.textAlign = "center";
      ctx.fillText("+", pad.x, pad.y + 5);
    }
  });

  // Castle
  const ratio = Math.max(0, Math.min(1, state.hp / CASTLE_MAX_HP));
  ctx.fillStyle = "#263c75";
  ctx.strokeStyle = "#fbbf24";
  ctx.lineWidth = 2.5;
  ctx.fillRect(773, 162, 58, 118);
  ctx.strokeRect(773, 162, 58, 118);
  ctx.fillStyle = "#050914";
  ctx.fillRect(767, 290, 70, 7);
  ctx.fillStyle = ratio > 0.5 ? "#22c55e" : "#fb7185";
  ctx.fillRect(767, 290, 70 * ratio, 7);

  state.towers.forEach(t => {
    ctx.beginPath();
    ctx.arc(t.x, t.y, 20, 0, Math.PI * 2);
    ctx.fillStyle = t.primary;
    ctx.fill();
    ctx.strokeStyle = "#060b18";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#040914";
    ctx.font = "900 10px monospace";
    ctx.textAlign = "center";
    ctx.fillText(`L${t.level}`, t.x, t.y + 3);
  });

  state.demons.forEach(d => {
    const r = d.isBoss ? 21 : (d.isBrute ? 16 : 13);
    ctx.beginPath();
    ctx.arc(d.x, d.y, r, 0, Math.PI * 2);
    ctx.fillStyle = d.hitFlash > 0 ? "#ffffff" : (d.freezeTimer > 0 ? "#7dd3fc" : d.color);
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#050914";
    ctx.fillRect(d.x - 14, d.y - r - 9, 28, 4);
    ctx.fillStyle = d.isBoss ? "#fb7185" : "#22c55e";
    ctx.fillRect(d.x - 14, d.y - r - 9, 28 * Math.max(0, d.hp / d.maxHp), 4);
  });

  state.projectiles.forEach(p => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.fill();
  });

  state.stormEffects.forEach(ef => {
    ctx.save();
    ctx.globalAlpha = Math.max(0, ef.life / ef.maxLife);
    ctx.strokeStyle = ef.color;
    ctx.lineWidth = 4;
    if (ef.points?.length) {
      ctx.beginPath();
      ef.points.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.stroke();
    }
    ctx.restore();
  });

  state.particles.forEach(pt => {
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x, pt.y, pt.size, pt.size);
  });
  ctx.globalAlpha = 1;

  state.popups.forEach(pop => {
    ctx.globalAlpha = Math.max(0, Math.min(1, pop.life));
    ctx.font = `900 ${pop.size || 13}px monospace`;
    ctx.textAlign = "center";
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, pop.x, pop.y);
  });
  ctx.globalAlpha = 1;
  ctx.restore();
}

function triggerFlyBadge(chipId, delta, suffix = "") {
  const chip = document.getElementById(chipId);
  if (!chip || !delta) return;
  const el = document.createElement("span");
  el.className = `fly-delta ${delta > 0 ? "pos" : "neg"}`;
  el.textContent = `${delta > 0 ? "+" : ""}${delta}${suffix}`;
  chip.appendChild(el);
  setTimeout(() => el.remove(), 1050);
}

function refreshHud(animate = true) {
  const dGold = state.gold - lastHudValues.gold;
  const dMana = state.mana - lastHudValues.mana;
  const dScore = state.score - lastHudValues.score;

  document.getElementById("hudHp").textContent = state.hp;
  document.getElementById("hudGold").textContent = state.gold;
  document.getElementById("hudMana").textContent = state.mana;
  document.getElementById("hudWave").textContent = state.endless ? `${state.wave} (∞)` : `${Math.min(state.wave, VICTORY_WAVE)}/${VICTORY_WAVE}`;
  document.getElementById("hudScore").textContent = state.score;
  document.getElementById("hudTimer").textContent = `${state.waveTimeLeft.toFixed(1)}s`;
  document.getElementById("hudTierBadge").textContent = tierLabel(computeTier());

  document.getElementById("stormBtn").disabled = state.mana < STORM_SHAKTI_COST;
  document.getElementById("repair100Btn").disabled = state.gold < 100 || state.hp >= CASTLE_MAX_HP;
  document.getElementById("repair200Btn").disabled = state.gold < 200 || state.hp >= CASTLE_MAX_HP;
  document.getElementById("repair500Btn").disabled = state.gold < 500 || state.hp >= CASTLE_MAX_HP;
  document.getElementById("buyManaBtn").disabled = state.gold < SHAKTI_REFILL_COST || state.mana >= SHAKTI_CAP;

  const burstBtn = document.getElementById("castleBurstBtn");
  burstBtn.disabled = state.tandavCharges === 0 && state.gold < TANDAV_RELOAD_COST;
  burstBtn.textContent = state.tandavCharges > 0
    ? `Shiv-Tandav (${state.tandavCharges}/4)`
    : "Shiv-Tandav (1000g)";

  const bonusBtn = document.getElementById("bonusQuizBtn");
  bonusBtn.disabled = state.bonusQuestions.length === 0;

  if (animate) {
    if (dGold) triggerFlyBadge("goldChip", dGold, "g");
    if (dMana) triggerFlyBadge("manaChip", dMana, "s");
    if (dScore) triggerFlyBadge("scoreChip", dScore, " pts");
  }
  lastHudValues = { gold: state.gold, mana: state.mana, score: state.score };
}

function refreshMastery() {
  const keys = Array.from(new Set(Object.keys(state.activeTowers).concat("wellbeing")));
  document.getElementById("masteryList").innerHTML = keys
    .filter(k => state.stats[k])
    .map(k => {
      const label = k === "wellbeing" ? "Wellbeing" : (state.activeTowers[k]?.label || k.toUpperCase());
      return `<div class="mastery-row"><span>${label}</span><strong>${state.stats[k].right} / ${state.stats[k].asked}</strong></div>`;
    }).join("");
}

/* ============================================================================
   8. EVENTS
   ============================================================================ */
document.addEventListener("DOMContentLoaded", async () => {
  await loadQuestionBank(false);

  document.getElementById("dismissRotateTip")?.addEventListener("click", () => {
    document.getElementById("rotateTip")?.classList.add("dismissed");
  });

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

  document.getElementById("muteToggleBtn").addEventListener("click", () => {
    const isMuted = AudioCue.toggleMute();
    document.getElementById("muteToggleBtn").textContent = isMuted ? "🔇" : "🔊";
  });

  document.getElementById("resetRunBtn").addEventListener("click", () => resetMatch(false));

  document.getElementById("liveLangSelect").addEventListener("change", e => {
    state.lang = e.target.value;
    if (state.currentChallenge) renderPromptBody();
    saveRunState();
  });

  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && document.getElementById("latest50Modal").classList.contains("open")) {
      document.getElementById("latest50Modal").classList.remove("open");
    }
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
  canvas.addEventListener("contextmenu", evt => {
    evt.preventDefault();
    if (state.modalOpen || state.submittingScore) return;
    const rect = canvas.getBoundingClientRect();
    const px = (evt.clientX - rect.left) * (canvas.width / rect.width);
    const py = (evt.clientY - rect.top) * (canvas.height / rect.height);
    const hitR = padHitRadius();
    const idx = BUILD_PADS.findIndex(p => Math.hypot(px - p.x, py - p.y) <= hitR);
    if (idx >= 0) resellTowerAtPad(idx);
  });

  document.getElementById("startWaveBtn").addEventListener("click", beginWave);
  document.getElementById("bonusQuizBtn").addEventListener("click", handleBonusQuiz);
  document.getElementById("castleBurstBtn").addEventListener("click", handleTandavReloadOrFire);
  document.getElementById("repair100Btn").addEventListener("click", () => handleRepairTier(100));
  document.getElementById("repair200Btn").addEventListener("click", () => handleRepairTier(200));
  document.getElementById("repair500Btn").addEventListener("click", () => handleRepairTier(500));
  document.getElementById("buyManaBtn").addEventListener("click", handleRefillShakti);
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

  document.getElementById("retrySaveBtn").addEventListener("click", async () => {
    const res = await submitScoreWithSpinner({
      titleText: "Retrying Score Save...",
      subText: "Resending your match result to the leaderboard.",
      existingPayload: state.lastFailedPayload
    });
    const saveEl = document.getElementById("endSaveStatus");
    if (res.saved) {
      document.getElementById("retrySaveBtn").style.display = "none";
      saveEl.style.color = "#86efac";
      saveEl.textContent = `Score Saved! Best: ${res.bestScore}`;
    } else {
      saveEl.textContent = res.msg || "Retry failed. Try again.";
    }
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
    state.pausedForModal = false;
    document.getElementById("questionModal").classList.remove("open");
    saveRunState();

    await submitScoreWithSpinner({
      titleText: "Saving Score Before Exit...",
      subText: "Syncing your current match points to the leaderboard."
    });

    state.user = null;
    document.getElementById("arenaScreen").style.display = "none";
    document.getElementById("entryScreen").style.display = "flex";
  });

  setInterval(() => {
    if (!state.user) return;
    Object.keys(state.subjectLocks).forEach(k => {
      if (getLockRemainingSec(k) <= 0) delete state.subjectLocks[k];
    });
    renderTowerPicker();
  }, 1000);
});
