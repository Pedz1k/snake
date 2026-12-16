/* Змейка-автопилот: 3 скрипта, ест светящиеся кубики, растёт, начинает всё заново.
   Поле 14×12, за его пределы змейка не выходит. Новогоднее настроение: гирлянда,
   снег на фоне и праздничные искры при поедании кубиков. Змейка — цельная
   лента с плавными изгибами, глазами и мягким переливающимся RGB-свечением. */
(() => {
  'use strict';

  // ============================================================
  //  Поле
  // ============================================================

  const COLS = 14; // ширина
  const ROWS = 12; // высота; хотя бы одна сторона чётная — нужно для гамильтонова цикла
  const CELLS = COLS * ROWS;
  const START_LEN = 3;

  const DIRS = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];

  const at = (x, y) => y * COLS + x;
  const inside = (x, y) => x >= 0 && x < COLS && y >= 0 && y < ROWS;

  // палитра светящихся кубиков
  const FOOD_COLORS = [
    '#22d3ee', // циан
    '#a78bfa', // фиолет
    '#f472b6', // розовый
    '#fbbf24', // янтарь
    '#4ade80', // лайм
    '#60a5fa', // синий
    '#fb7185', // коралл
  ];

  // ============================================================
  //  Гамильтонов цикл (для скрипта «Идеальная»)
  // ============================================================

  function buildCycle() {
    const path = [];
    const seen = new Uint8Array(CELLS);
    const add = (x, y) => {
      const i = at(x, y);
      if (!seen[i]) {
        seen[i] = 1;
        path.push({ x, y });
      }
    };

    if (ROWS % 2 === 0) {
      // верхняя строка слева направо
      for (let x = 0; x < COLS; x++) add(x, 0);
      // змейка по строкам 1..ROWS-1, столбцы 1..COLS-1
      for (let y = 1; y < ROWS; y++) {
        if (y % 2 === 1) {
          for (let x = COLS - 1; x >= 1; x--) add(x, y);
        } else {
          for (let x = 1; x < COLS; x++) add(x, y);
        }
      }
      // возврат по нулевому столбцу снизу вверх
      for (let y = ROWS - 1; y >= 1; y--) add(0, y);
    } else {
      // нечётное число строк, зато чётное число столбцов (например, 14×11):
      // тот же маршрут, только повёрнутый на 90°
      for (let y = 0; y < ROWS; y++) add(0, y);
      for (let x = 1; x < COLS; x++) {
        if (x % 2 === 1) {
          for (let y = ROWS - 1; y >= 1; y--) add(x, y);
        } else {
          for (let y = 1; y < ROWS; y++) add(x, y);
        }
      }
      // возврат по верхней строке справа налево
      for (let x = COLS - 1; x >= 1; x--) add(x, 0);
    }

    return path;
  }

  const cycle = buildCycle();
  const cyclePos = new Int16Array(CELLS);
  cycle.forEach((c, i) => {
    cyclePos[at(c.x, c.y)] = i;
  });

  // ============================================================
  //  Скрипты поведения
  // ============================================================

  // цель у всех одна: съесть всё поле до последней клетки (длина = 168)
  const GOAL = CELLS - START_LEN;

  // три скрипта — три разных характера
  const MODES = [
    {
      id: 'greedy',
      name: 'Жадина',
      hint: 'срезает к кубику по кратчайшему пути',
      goal: GOAL,
      tick: 90,
      foodAhead: 5,
      color: '#8ef26a',
    },
    {
      id: 'chaos',
      name: 'Хаос',
      hint: 'то к кубику, то куда глаза глядят',
      goal: GOAL,
      tick: 90,
      foodAhead: 4,
      color: '#fbbf24',
    },
    {
      id: 'hamilton',
      name: 'Идеальная',
      hint: 'идеальный маршрут по всему полю',
      goal: GOAL,
      tick: 70,
      foodAhead: 1,
      color: '#ff7ab6',
    },
  ];

  // ручной режим: тот же движок, но рулит игрок
  const MANUAL_MODE = {
    id: 'manual',
    name: 'Вручную',
    hint: 'стрелки, WASD, свайп',
    goal: GOAL,
    tick: 150,
    color: '#7cf0c8',
  };

  // классика: в ручном режиме скорость растёт с каждыми LEVEL_STEP съеденными кубиками
  const LEVEL_STEP = 8;
  const LEVEL_SPEEDUP = 9;
  const MIN_MANUAL_TICK = 78;

  // золотой кубик: редкий бонус, даёт +3 очка вместо +1 и исчезает по таймеру
  const GOLDEN_CHANCE = 0.16;
  const GOLDEN_TTL = 8000;
  const GOLDEN_POINTS = 3;

  // сколько раз подряд скрипт может не заполнить поле, прежде чем уступит место следующему
  const MAX_FAILS = 3;

  // ============================================================
  //  Звуки (Web Audio, синтез 8-бит — без внешних файлов)
  // ============================================================

  const sfx = (() => {
    let ctx = null;
    let master = null;
    let enabled = true;
    try {
      enabled = localStorage.getItem('snake-sound') !== 'off';
    } catch (_) {
      enabled = true;
    }

    function ensure() {
      if (!enabled) return null;
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try {
          ctx = new AC();
          master = ctx.createGain();
          master.gain.value = 0.6;
          master.connect(ctx.destination);
        } catch (_) {
          ctx = null;
          return null;
        }
      }
      if (ctx.state === 'suspended') {
        try { ctx.resume(); } catch (_) { /* разбудит жест */ }
      }
      return ctx;
    }

    function tone(freq, start, dur, opt) {
      const c = ensure();
      if (!c) return;
      const o = opt || {};
      const t0 = c.currentTime + start;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = o.type || 'square';
      osc.frequency.setValueAtTime(freq, t0);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(30, o.to), t0 + dur);
      const vol = o.vol == null ? 0.3 : o.vol;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + (o.attack || 0.006));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    }

    function noise(start, dur, vol, from, to, kind) {
      const c = ensure();
      if (!c) return;
      const t0 = c.currentTime + start;
      const len = Math.max(1, Math.floor(c.sampleRate * dur));
      const buf = c.createBuffer(1, len, c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = c.createBufferSource();
      src.buffer = buf;
      const filt = c.createBiquadFilter();
      filt.type = kind || 'lowpass';
      filt.Q.value = kind === 'bandpass' ? 1.2 : 0.7;
      filt.frequency.setValueAtTime(from || 1800, t0);
      filt.frequency.exponentialRampToValueAtTime(to || 200, t0 + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filt);
      filt.connect(g);
      g.connect(master);
      src.start(t0);
      src.stop(t0 + dur + 0.02);
    }

    // пентатоника: каждый следующий кубик звучит выше — как сбор ноток
    const NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

    return {
      get enabled() {
        return enabled;
      },
      setEnabled(v) {
        enabled = !!v;
        try {
          localStorage.setItem('snake-sound', enabled ? 'on' : 'off');
        } catch (_) { /* приватный режим */ }
        if (enabled) ensure();
      },
      unlock() {
        if (enabled) ensure();
      },
      click() {
        tone(880, 0, 0.045, { type: 'triangle', vol: 0.18 });
      },
      turn() {
        tone(620, 0, 0.03, { type: 'triangle', vol: 0.08 });
      },
      start() {
        tone(523.25, 0, 0.08, { type: 'square', vol: 0.2 });
        tone(783.99, 0.08, 0.14, { type: 'square', vol: 0.22 });
      },
      // «хрум»: низкий глоток + короткий блип, нота растёт с каждым кубиком
      eat(n) {
        const f = NOTES[Math.max(0, n - START_LEN) % NOTES.length];
        tone(f * 0.5, 0, 0.06, { type: 'sine', vol: 0.16, to: f * 0.4 });
        tone(f, 0, 0.06, { type: 'square', vol: 0.24 });
        tone(f * 2, 0.025, 0.07, { type: 'triangle', vol: 0.1 });
        tone(f * 1.5, 0.06, 0.12, { type: 'square', vol: 0.2 });
        noise(0, 0.05, 0.07, 1600, 400);
      },
      bonus() {
        [1046.5, 1318.51, 1567.98, 2093].forEach((f, i) => {
          tone(f, i * 0.055, 0.14, { type: 'triangle', vol: 0.24 });
          tone(f, i * 0.055, 0.09, { type: 'square', vol: 0.09 });
        });
        tone(2637, 0.22, 0.5, { type: 'sine', vol: 0.16 });
        tone(2637, 0.22, 0.5, { type: 'triangle', vol: 0.07 });
        noise(0.05, 0.25, 0.05, 6000, 1500, 'highpass');
      },
      expire() {
        tone(440, 0, 0.12, { type: 'triangle', vol: 0.1, to: 220 });
      },
      level() {
        tone(659.25, 0, 0.09, { type: 'square', vol: 0.2 });
        tone(880, 0.09, 0.1, { type: 'square', vol: 0.2 });
        tone(1318.51, 0.19, 0.2, { type: 'square', vol: 0.22 });
      },
      pause() {
        tone(660, 0, 0.07, { type: 'triangle', vol: 0.18 });
        tone(440, 0.07, 0.1, { type: 'triangle', vol: 0.16 });
      },
      resume() {
        tone(440, 0, 0.07, { type: 'triangle', vol: 0.18 });
        tone(660, 0.07, 0.1, { type: 'triangle', vol: 0.16 });
      },
      // удар в стенку: глухой «бум» + металлический отзвук
      wall() {
        tone(150, 0, 0.16, { type: 'sine', vol: 0.34, to: 46 });
        tone(74, 0.02, 0.32, { type: 'triangle', vol: 0.26, to: 32 });
        noise(0, 0.24, 0.18, 1100, 90);
        tone(1180, 0.01, 0.14, { type: 'square', vol: 0.09, to: 420 });
      },
      // укус себя: электрический «вжик» и падение вниз
      self() {
        tone(880, 0, 0.09, { type: 'sawtooth', vol: 0.22, to: 120 });
        tone(1760, 0, 0.05, { type: 'square', vol: 0.08, to: 620 });
        tone(392, 0.07, 0.3, { type: 'square', vol: 0.2, to: 55 });
        noise(0, 0.3, 0.15, 3600, 240, 'bandpass');
      },
      win() {
        const seq = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
        seq.forEach((f, i) =>
          tone(f, i * 0.09, i === seq.length - 1 ? 0.42 : 0.16, { type: 'square', vol: 0.22 })
        );
        seq.forEach((f, i) => tone(f * 2, i * 0.09, 0.1, { type: 'triangle', vol: 0.09 }));
        [523.25, 659.25, 783.99, 1046.5].forEach((f) =>
          tone(f, 0.6, 0.6, { type: 'triangle', vol: 0.14 })
        );
        noise(0.5, 0.7, 0.05, 5000, 1000);
      },
    };
  })();

  // ============================================================
  //  Хелперы для ИИ
  // ============================================================

  function buildBlocked(snake, includeTail) {
    const blocked = new Uint8Array(CELLS);
    const n = includeTail ? snake.length : snake.length - 1;
    for (let i = 0; i < n; i++) blocked[at(snake[i].x, snake[i].y)] = 1;
    return blocked;
  }

  // Волна от еды: distance[cell] = сколько шагов до кубика
  function distanceField(food, blocked) {
    const dist = new Int16Array(CELLS).fill(-1);
    const start = at(food.x, food.y);
    dist[start] = 0;
    const queue = [start];

    for (let qi = 0; qi < queue.length; qi++) {
      const c = queue[qi];
      const x = c % COLS;
      const y = (c / COLS) | 0;
      const d = dist[c] + 1;

      for (const dir of DIRS) {
        const nx = x + dir.x;
        const ny = y + dir.y;
        if (!inside(nx, ny)) continue;
        const ni = ny * COLS + nx;
        if (dist[ni] !== -1 || blocked[ni]) continue;
        dist[ni] = d;
        queue.push(ni);
      }
    }
    return dist;
  }

  const distVal = (dist, ci) => (dist[ci] < 0 ? 1e6 : dist[ci]);

  // Ходы вдоль гамильтонова цикла: следующая клетка цикла или срезка внутрь
  // свободного коридора (до хвоста). Такие ходы не запирают змейку.
  function cycleMoves(snake) {
    const head = snake[0];
    const tail = snake[snake.length - 1];
    const h = cyclePos[at(head.x, head.y)];
    const t = cyclePos[at(tail.x, tail.y)];
    const gap = (t - h + CELLS) % CELLS;

    const body = new Uint8Array(CELLS);
    // хвост сегодня уйдёт, поэтому его не считаем препятствием
    for (let i = 0; i < snake.length - 1; i++) body[at(snake[i].x, snake[i].y)] = 1;

    const out = [];
    for (const dir of DIRS) {
      const nx = head.x + dir.x;
      const ny = head.y + dir.y;
      if (!inside(nx, ny)) continue; // за стенку нельзя — только по полю
      const ci = at(nx, ny);
      if (body[ci]) continue;

      const dd = (cyclePos[ci] - h + CELLS) % CELLS;
      if (dd === 1 || (dd > 1 && dd < gap)) {
        out.push({ dir, cell: { x: nx, y: ny }, ci, dd });
      }
    }
    return out;
  }

  function pickBest(pool, score) {
    let best = pool[0];
    let bestScore = score(best);
    for (let i = 1; i < pool.length; i++) {
      const v = score(pool[i]);
      if (v < bestScore) {
        bestScore = v;
        best = pool[i];
      }
    }
    return best;
  }

  // оставляем только срезки не длиннее cap (следующий шаг по циклу есть всегда)
  function limitTo(moves, cap) {
    const pool = moves.filter((m) => m.dd <= cap);
    return pool.length ? pool : moves;
  }

  // ============================================================
  //  Выбор хода
  // ============================================================

  function chooseMove(st) {
    const { snake, food, mode } = st;
    if (!food) return null;

    const h = cyclePos[at(snake[0].x, snake[0].y)];
    const fd = (cyclePos[at(food.x, food.y)] - h + CELLS) % CELLS;

    // только вперёд по циклу и не дальше кубика: голова всегда приближается
    // к еде по циклу и не может запереть сама себя
    const moves = cycleMoves(snake).filter((m) => m.dd <= fd);
    if (!moves.length) return null;

    if (mode.id === 'hamilton') {
      const step = moves.find((m) => m.dd === 1) || moves[0];
      return step.dir;
    }

    const dist = distanceField(food, buildBlocked(snake, false));
    const toFood = (m) => distVal(dist, m.ci) * 100 - m.dd;

    switch (mode.id) {
      // Жадина: самая длинная безопасная срезка в сторону кубика
      case 'greedy':
        return pickBest(limitTo(moves, 6), toFood).dir;

      // Хаос: то к кубику, то случайный безопасный поворот
      case 'chaos': {
        const pool = limitTo(moves, 5);
        if (Math.random() < 0.6) return pickBest(pool, toFood).dir;
        return pool[(Math.random() * pool.length) | 0].dir;
      }

      default: {
        const step = moves.find((m) => m.dd === 1) || moves[0];
        return step.dir;
      }
    }
  }

  // ============================================================
  //  Еда
  // ============================================================

  function placeFood(snake, mode, forceNormal) {
    const occupied = new Uint8Array(CELLS);
    for (const s of snake) occupied[at(s.x, s.y)] = 1;

    const free = [];
    for (let i = 0; i < CELLS; i++) if (!occupied[i]) free.push(i);
    if (!free.length) return null;

    // золотой кубик — редкий бонус (не первый и не после истечения)
    const golden = !forceNormal && snake.length > START_LEN && Math.random() < GOLDEN_CHANCE;
    const color = golden ? '#ffd54a' : FOOD_COLORS[(Math.random() * FOOD_COLORS.length) | 0];
    const seed = Math.random() * Math.PI * 2;
    let c;

    if (mode.id === 'manual') {
      // в ручном режиме кубик появляется в случайном месте поля
      c = free[(Math.random() * free.length) | 0];
    } else {
      // кубик появляется в коридоре впереди головы (до хвоста по циклу):
      // так змейка гарантированно доест всё поле до последней клетки
      const head = snake[0];
      const tail = snake[snake.length - 1];
      const h = cyclePos[at(head.x, head.y)];
      const t = cyclePos[at(tail.x, tail.y)];
      const gap = (t - h + CELLS) % CELLS;

      const corridor = [];
      for (const f of free) {
        const d = (cyclePos[f] - h + CELLS) % CELLS;
        if (d >= 1 && d < gap) corridor.push({ f, d });
      }

      if (corridor.length) {
        corridor.sort((a, b) => a.d - b.d);
        const pool = corridor.slice(0, Math.min(mode.foodAhead || 1, corridor.length));
        c = pool[(Math.random() * pool.length) | 0].f;
      } else {
        c = free[(Math.random() * free.length) | 0];
      }
    }

    return {
      x: c % COLS,
      y: (c / COLS) | 0,
      color,
      seed,
      golden,
      points: golden ? GOLDEN_POINTS : 1,
      ttl: golden ? GOLDEN_TTL : 0,
    };
  }

  // ============================================================
  //  Состояние игры
  // ============================================================

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const board = document.getElementById('board');
  const toast = document.getElementById('toast');

  const ui = {
    modeDot: document.getElementById('modeDot'),
    modeName: document.getElementById('modeName'),
    modeHint: document.getElementById('modeHint'),
    score: document.getElementById('score'),
    length: document.getElementById('length'),
    best: document.getElementById('best'),
    dots: document.getElementById('dots'),
    progressFill: document.getElementById('progressFill'),
    btnSpeed: document.getElementById('btnSpeed'),
    btnPause: document.getElementById('btnPause'),
    btnScript: document.getElementById('btnScript'),
    btnMode: document.getElementById('btnMode'),
    btnSound: document.getElementById('btnSound'),
    btnWake: document.getElementById('btnWake'),
    startTip: document.getElementById('startTip'),
    result: document.getElementById('result'),
    resultTitle: document.getElementById('resultTitle'),
    resultRows: document.getElementById('resultRows'),
    resultNote: document.getElementById('resultNote'),
  };

  // рекорды: отдельно для ручного режима и для каждого скрипта
  const RECORDS_KEY = 'snake-records-v1';

  function loadRecords() {
    try {
      const raw = JSON.parse(localStorage.getItem(RECORDS_KEY) || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch (_) {
      return {};
    }
  }

  function saveRecords() {
    try {
      localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
    } catch (_) { /* приватный режим */ }
  }

  function recordOf(id) {
    let rec = records[id];
    if (!rec) rec = records[id] = { score: 0, length: 0, time: 0 };
    return rec;
  }

  function fmtTime(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  let records = loadRecords();
  const view = { w: 0, h: 0, cell: 0 };
  let modeIndex = 0;
  let speed = 1;
  let gameMode = 'auto'; // 'auto' — змейкой управляют скрипты, 'manual' — игрок
  let failStreak = 0; // сколько раз подряд текущий скрипт не смог заполнить поле
  let state = null;
  let acc = 0;
  let lastTime = 0;

  // точки-индикаторы скриптов
  const dotEls = MODES.map((m) => {
    const el = document.createElement('span');
    el.className = 'dot';
    ui.dots.appendChild(el);
    return el;
  });

  function createState(mode) {
    // старт всегда по циклу: голова в cycle[3], тело позади
    const snake = [
      { ...cycle[3] },
      { ...cycle[2] },
      { ...cycle[1] },
    ];
    const manual = mode.id === 'manual';
    // стартовое направление — вдоль цикла от cycle[3] к cycle[4]
    const startDir = {
      x: Math.sign(cycle[4].x - cycle[3].x),
      y: Math.sign(cycle[4].y - cycle[3].y),
    };
    const st = {
      mode,
      snake,
      prev: snake.map((s) => ({ ...s })),
      dir: startDir,
      food: null,
      score: 0,
      status: 'run', // run | pause | win | dead
      t: 0,
      restartAt: 0,
      queue: [], // очередь поворотов для ручного режима
      waiting: manual, // ручной режим стартует с первого свайпа/стрелки
      level: 1, // уровень скорости в ручном режиме
      toastUntil: 0, // когда спрятать короткое сообщение (уровень и т.п.)
      particles: [], // праздничные искры при поедании кубиков
      rings: [], // расходящиеся кольца от еды и удара
      popups: [], // всплывающие «+1» / «+3»
      gulp: 0, // время последнего «глотка» — пульс головы
      crash: 0, // время столкновения — тряска и вспышка
      crashKind: '', // 'wall' | 'self'
      elapsed: 0, // время игры в мс (без пауз и ожидания старта)
      newRecord: false, // побит ли рекорд в этом забеге
      resultAt: 0, // когда показать карточку итогов
    };
    st.food = placeFood(st.snake, mode);
    return st;
  }

  function manualLevel(len) {
    return 1 + Math.floor(Math.max(0, len - START_LEN) / LEVEL_STEP);
  }

  function currentTick(st) {
    if (st.mode.id !== 'manual') return st.mode.tick;
    return Math.max(MIN_MANUAL_TICK, MANUAL_MODE.tick - (st.level - 1) * LEVEL_SPEEDUP);
  }

  function currentMode() {
    return gameMode === 'manual' ? MANUAL_MODE : MODES[modeIndex];
  }

  function hideResult() {
    ui.result.hidden = true;
  }

  function showResult(st) {
    const manual = st.mode.id === 'manual';
    if (st.status === 'win') {
      ui.resultTitle.textContent = manual ? 'Поле заполнено! 🏆' : 'Поле собрано! 🏆';
    } else {
      ui.resultTitle.textContent =
        st.crashKind === 'wall' ? 'Врезалась в стенку 💥' : 'Укусила себя 😵';
    }
    ui.resultRows.innerHTML =
      '<div class="result__row"><span>Время</span><b>' + fmtTime(st.elapsed) + '</b></div>' +
      '<div class="result__row"><span>Очки</span><b>' + st.score + '</b></div>' +
      '<div class="result__row"><span>Длина</span><b>' + st.snake.length + ' / ' + CELLS + '</b></div>';
    const nextHint = manual ? 'Нажми, чтобы продолжить' : 'Следующий скрипт…';
    ui.resultNote.textContent = st.newRecord ? '🏆 Новый рекорд! · ' + nextHint : nextHint;
    ui.resultNote.classList.toggle('is-record', !!st.newRecord);
    ui.result.hidden = false;
  }

  function restart() {
    state = createState(currentMode());
    acc = 0;
    hideToast();
    hideResult();
    updateModeUi();
    updateHud();
  }

  function nextMode() {
    modeIndex = (modeIndex + 1) % MODES.length;
    failStreak = 0;
    restart();
  }

  function setGameMode(mode) {
    if (gameMode === mode) return;
    gameMode = mode;
    failStreak = 0;
    restart();
  }

  function updateModeUi() {
    const manual = gameMode === 'manual';
    ui.dots.style.display = manual ? 'none' : '';
    ui.btnScript.textContent = manual ? 'Заново' : 'Скрипт →';
    ui.btnMode.textContent = manual ? 'Авто' : 'Играть';
    ui.btnMode.classList.toggle('is-on', manual);

    const paused = state && state.status === 'pause';
    ui.btnPause.textContent = paused ? 'Продолжить' : 'Пауза';
    ui.btnPause.classList.toggle('is-on', paused);

    // подсказка «старт» только в ручном режиме, пока змейка ждёт первого ввода
    const showTip = manual && state && state.waiting && state.status === 'run';
    ui.startTip.classList.toggle('show', !!showTip);
  }

  function updateHud() {
    const st = state;
    const mode = st.mode;
    const manual = mode.id === 'manual';

    ui.modeName.textContent = mode.name;
    ui.modeHint.textContent = manual ? 'Ур. ' + st.level + ' · ' + mode.hint : mode.hint;
    ui.modeDot.style.background = mode.color;
    ui.modeDot.style.color = mode.color;
    ui.score.textContent = String(st.score);
    ui.length.textContent = String(st.snake.length);
    const rec = records[mode.id];
    ui.best.textContent = String((rec && rec.score) || 0);

    // полоска прогресса до максимального размера
    ui.progressFill.style.width = Math.round((st.snake.length / CELLS) * 100) + '%';
    ui.progressFill.style.background = mode.color;

    ui.startTip.classList.toggle('show', manual && st.waiting && st.status === 'run');

    dotEls.forEach((el, i) => {
      const active = gameMode === 'auto' && i === modeIndex;
      el.classList.toggle('is-active', active);
      el.style.background = active ? mode.color : '';
    });
  }

  function showToast(text, tone) {
    toast.textContent = text;
    toast.className = 'toast show' + (tone ? ' ' + tone : '');
  }

  function hideToast() {
    toast.className = 'toast';
  }

  // ============================================================
  //  Один шаг змейки
  // ============================================================

  function die(kind, cx, cy) {
    const st = state;
    const manual = st.mode.id === 'manual';
    const now = performance.now();
    st.status = 'dead';
    st.t = 1;
    // в ручном режиме после смерти ждём тапа/клавиши по карточке итогов
    st.restartAt = manual ? 0 : now + 1500;
    st.resultAt = manual ? now + 420 : 0; // сначала даём разглядеть взрыв
    st.prev = st.snake.map((s) => ({ ...s }));
    st.toastUntil = 0;
    st.crash = now;
    st.crashKind = kind || 'self';

    // точка удара: у стенки — край поля, иначе клетка, куда хотела прийти голова
    const px = Math.max(-0.5, Math.min(COLS - 0.5, cx == null ? st.snake[0].x : cx));
    const py = Math.max(-0.5, Math.min(ROWS - 0.5, cy == null ? st.snake[0].y : cy));

    // взрыв: искры + два кольца
    burst(st, px, py, '#ff5a4d', 26);
    burst(st, px, py, '#ffb020', 12);
    st.rings.push({
      x: px + 0.5, y: py + 0.5, color: '#ff5a4d',
      born: now, life: 520, r0: 0.2, r1: 1.7, width: 0.2,
    });
    st.rings.push({
      x: px + 0.5, y: py + 0.5, color: '#ffd54a',
      born: now + 70, life: 640, r0: 0.15, r1: 2.4, width: 0.12,
    });

    if (st.crashKind === 'wall') sfx.wall();
    else sfx.self();

    if (manual) {
      // в ручном режиме итоги покажет карточка (см. showResult)
      hideToast();
    } else {
      failStreak++;
      showToast(
        failStreak >= MAX_FAILS ? 'Не вышло — пробуем другой скрипт' : 'Ой, застряла 💀',
        'bad'
      );
    }
    updateHud();
  }

  // праздничные искры/снежинки в клетке (координаты в долях клетки)
  function burst(st, cellX, cellY, color, count) {
    const now = performance.now();
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1.2 + Math.random() * 2.6; // клеток в секунду
      st.particles.push({
        x: cellX + 0.5,
        y: cellY + 0.5,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 0.8,
        size: 0.07 + Math.random() * 0.09,
        color: i % 3 === 0 ? '#ffffff' : color,
        born: now,
        life: 420 + Math.random() * 280,
        star: Math.random() < 0.4,
      });
    }
    if (st.particles.length > 120) st.particles.splice(0, st.particles.length - 120);
  }

  function win() {
    const st = state;
    const now = performance.now();
    const manual = st.mode.id === 'manual';
    st.status = 'win';
    st.t = 1;
    // в ручном режиме ждём тапа по карточке, в авто — через 3 с следующий скрипт
    st.restartAt = manual ? 0 : now + 3000;
    st.resultAt = now + 550; // салют успевает отгреметь до карточки
    st.prev = st.snake.map((s) => ({ ...s }));
    st.toastUntil = 0;
    hideToast();
    sfx.win();
    // разноцветный «салют» по полю
    for (let i = 0; i < 6; i++) {
      burst(
        st,
        (Math.random() * COLS) | 0,
        (Math.random() * ROWS) | 0,
        FOOD_COLORS[i % FOOD_COLORS.length],
        10
      );
    }

    // лучшее время сбора поля — для скриптов
    if (st.mode.id !== 'manual') {
      const rec = recordOf(st.mode.id);
      const time = Math.round(st.elapsed);
      if (!rec.time || time < rec.time) {
        rec.time = time;
        st.newRecord = true;
        saveRecords();
      }
    }
    updateHud();
  }

  // какой поворот выбрать в ручном режиме
  function nextManualDir(st) {
    while (st.queue.length) {
      const d = st.queue.shift();
      if (d.x === -st.dir.x && d.y === -st.dir.y) continue; // разворот на 180° нельзя
      return d;
    }
    return st.dir;
  }

  // поставить поворот в очередь (ручной режим)
  function pushDir(x, y) {
    if (gameMode !== 'manual') return;
    const st = state;
    if (st.status !== 'run' && st.status !== 'pause') return;

    const last = st.queue.length ? st.queue[st.queue.length - 1] : st.dir;
    if (x === -last.x && y === -last.y) return; // разворот на 180° нельзя
    const same = x === last.x && y === last.y;

    // до старта не запускаем ход, который сразу убьёт змейку (стенка или тело)
    if (st.waiting) {
      const head = st.snake[0];
      const nx = head.x + x;
      const ny = head.y + y;
      if (!inside(nx, ny)) return;
      for (let i = 0; i < st.snake.length - 1; i++) {
        if (st.snake[i].x === nx && st.snake[i].y === ny) return;
      }
    }

    if (same) {
      if (!st.waiting) return;
    } else if (st.queue.length >= 2) {
      return;
    } else {
      st.queue.push({ x, y });
    }

    const wasWaiting = st.waiting;
    st.waiting = false;

    if (wasWaiting) sfx.start();
    else sfx.turn();

    if (st.status === 'pause') ui.btnPause.click(); // первый поворот снимает паузу
    updateModeUi();
  }

  function tickOnce() {
    const st = state;
    const manual = st.mode.id === 'manual';
    if (manual && st.waiting) return; // ждём первый свайп/стрелку

    const dir = manual ? nextManualDir(st) : chooseMove(st);
    if (!dir) return die('self');

    const head = st.snake[0];
    const nx = head.x + dir.x;
    const ny = head.y + dir.y;
    if (!inside(nx, ny)) return die('wall', nx, ny); // в стену не выходим
    const cell = { x: nx, y: ny };
    const eating = !!st.food && cell.x === st.food.x && cell.y === st.food.y;

    // столкновение с телом (хвост не считается, если не едим)
    const limit = st.snake.length - (eating ? 0 : 1);
    for (let i = 0; i < limit; i++) {
      if (st.snake[i].x === cell.x && st.snake[i].y === cell.y) {
        return die('self', cell.x, cell.y);
      }
    }

    st.prev = st.snake.map((s) => ({ ...s }));
    st.snake.unshift(cell);
    st.dir = dir;

    if (!eating) {
      st.snake.pop();
      updateHud();
      return;
    }

    // съели кубик: обычный +1, золотой +3 очка
    const food = st.food;
    const golden = !!food.golden;
    st.score += golden ? GOLDEN_POINTS : 1;

    // рекорды: у каждого скрипта и у ручного режима свои
    const rec = recordOf(st.mode.id);
    if (st.score > rec.score) {
      rec.score = st.score;
      st.newRecord = true;
    }
    if (manual && st.snake.length > rec.length) {
      rec.length = st.snake.length;
      st.newRecord = true;
    }
    saveRecords();

    // следующая еда; если поле заполнено — кубика больше нет
    st.food = st.snake.length >= CELLS ? null : placeFood(st.snake, st.mode);
    if (!st.food) return win(); // win сам сыграет фанфару

    const nowEat = performance.now();
    st.gulp = nowEat;
    burst(st, food.x, food.y, food.color, golden ? 16 : 8);

    // кольцо-«поп» от съеденного кубика и всплывающие очки
    st.rings.push({
      x: food.x + 0.5,
      y: food.y + 0.5,
      color: golden ? '#ffd54a' : food.color,
      born: nowEat,
      life: golden ? 620 : 460,
      r0: 0.25,
      r1: golden ? 1.7 : 1.05,
      width: golden ? 0.18 : 0.14,
    });
    if (golden) {
      st.rings.push({
        x: food.x + 0.5, y: food.y + 0.5, color: '#fff1b8',
        born: nowEat + 90, life: 760, r0: 0.2, r1: 2.3, width: 0.1,
      });
    }
    st.popups.push({
      x: food.x + 0.5,
      y: food.y + 0.3,
      text: golden ? '+3' : '+1',
      color: golden ? '#ffe27a' : '#eafff5',
      accent: food.color,
      born: nowEat,
      life: 700,
    });
    if (st.rings.length > 20) st.rings.splice(0, st.rings.length - 20);
    if (st.popups.length > 12) st.popups.splice(0, st.popups.length - 12);

    if (golden) sfx.bonus();
    else sfx.eat(st.snake.length);

    if (manual) {
      const lvl = manualLevel(st.snake.length);
      if (lvl > st.level) {
        st.level = lvl;
        sfx.level();
        showToast('Уровень ' + lvl + ' ⚡', 'good');
        st.toastUntil = performance.now() + 750;
      }
    }
    updateHud();
  }

  // ============================================================
  //  Отрисовка
  // ============================================================

  function roundRect(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function resize() {
    // поле прямоугольное: вписываем сетку COLS×ROWS в свободную область
    const availW = Math.max(160, board.clientWidth);
    const availH = Math.max(100, board.clientHeight);

    let cell = Math.min(availW / COLS, availH / ROWS);
    cell = Math.max(4, Math.floor(cell * 2) / 2); // кратно половине пикселя

    const w = Math.round(cell * COLS);
    const h = Math.round(cell * ROWS);

    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    view.w = w;
    view.h = h;
    view.cell = cell;
  }

  function drawCube(now, cell) {
    const st = state;
    if (!st.food) return;

    const f = st.food;
    const golden = !!f.golden;
    const cx = (f.x + 0.5) * cell;
    const cy = (f.y + 0.5) * cell;

    // золотой кубик мигает перед исчезновением
    let alpha = 1;
    if (golden && f.ttl < 2500) {
      alpha = Math.sin(now / 70 + f.seed) > 0 ? 1 : 0.3;
    }

    const pulse = 1 + Math.sin(now / (golden ? 180 : 280) + f.seed) * 0.08;
    const size = cell * 0.62 * pulse;
    const angle = Math.PI / 4 + Math.sin(now / (golden ? 620 : 900) + f.seed) * 0.35;

    // искорки вокруг золотого кубика
    if (golden) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = '#fff3b0';
      const orbit = cell * 0.55;
      const s = cell * 0.075;
      const turns = now / 520 + f.seed;
      for (let i = 0; i < 4; i++) {
        const a = turns + (i * Math.PI) / 2;
        const sx = Math.cos(a) * orbit;
        const sy = Math.sin(a) * orbit;
        ctx.globalAlpha = alpha * (0.55 + 0.45 * Math.sin(now / 120 + i * 1.7));
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const r = k % 2 ? s * 0.38 : s;
          const ang = (k * Math.PI) / 4;
          const px = sx + Math.cos(ang) * r;
          const py = sy + Math.sin(ang) * r;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    // неоновое свечение кубика
    ctx.shadowColor = f.color;
    ctx.shadowBlur = cell * (golden ? 1.4 : 1.1);
    ctx.fillStyle = f.color;
    roundRect(-size / 2, -size / 2, size, size, size * 0.2);
    ctx.fill();

    // внутренняя грань
    ctx.shadowBlur = 0;
    ctx.fillStyle = golden ? 'rgba(255, 255, 255, 0.42)' : 'rgba(255, 255, 255, 0.26)';
    roundRect(-size * 0.28, -size * 0.28, size * 0.56, size * 0.56, size * 0.12);
    ctx.fill();

    // яркое ядро
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    roundRect(-size * 0.15, -size * 0.15, size * 0.3, size * 0.3, size * 0.08);
    ctx.fill();

    ctx.restore();
  }

  // оттенок «радуги» вдоль тела: плавно перетекает по змейке и по времени
  function snakeHue(i, now) {
    return (now * 0.05 + i * 7) % 360;
  }

  function drawSnake(now, cell) {
    const st = state;
    const t = st.status === 'run' ? st.t : 1;
    const len = st.snake.length;
    if (!len) return;
    const dead = st.status === 'dead';

    // позиции сегментов с интерполяцией между тиками
    const pts = new Array(len);
    for (let i = 0; i < len; i++) {
      const cur = st.snake[i];
      const prev = st.prev[i] || st.prev[st.prev.length - 1] || cur;

      let px = prev.x;
      let py = prev.y;
      if (Math.abs(cur.x - px) > 1) px = cur.x;
      if (Math.abs(cur.y - py) > 1) py = cur.y;

      pts[i] = {
        x: (px + (cur.x - px) * t + 0.5) * cell,
        y: (py + (cur.y - py) * t + 0.5) * cell,
      };
    }

    // толщина: голова чуть крупнее, хвост плавно сужается
    const widths = new Array(len);
    const taper = Math.min(7, Math.max(1, len - 1));
    for (let i = 0; i < len; i++) {
      let w = i === 0 ? 0.82 : 0.68;
      const fromTail = len - 1 - i;
      if (fromTail < taper) w *= 0.4 + 0.6 * (fromTail / taper);
      widths[i] = w * cell;
    }

    const mid = (i, j) => ({
      x: (pts[i].x + pts[j].x) / 2,
      y: (pts[i].y + pts[j].y) / 2,
    });

    // направление головы — по первому изгибу тела
    let dx = st.dir.x;
    let dy = st.dir.y;
    if (len > 1) {
      const ax = pts[0].x - pts[1].x;
      const ay = pts[0].y - pts[1].y;
      const d = Math.hypot(ax, ay);
      if (d > 0.001) {
        dx = ax / d;
        dy = ay / d;
      }
    }
    const snout = {
      x: pts[0].x + dx * cell * 0.16,
      y: pts[0].y + dy * cell * 0.16,
    };

    // плавный контур тела одной непрерывной кривой (без изломов на поворотах)
    function traceBody() {
      ctx.beginPath();
      ctx.moveTo(pts[len - 1].x, pts[len - 1].y);
      for (let i = len - 2; i >= 1; i--) {
        const m = mid(i, i - 1);
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, m.x, m.y);
      }
      ctx.quadraticCurveTo(pts[0].x, pts[0].y, snout.x, snout.y);
    }

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1) мягкое RGB-свечение: широкий ореол, оттенок которого медленно
    //    переливается по всему спектру (одна кривая — быстро и без «бусин»)
    const pulse = 0.86 + 0.14 * Math.sin(now / 260);
    // после удара ореол становится красным, тело — тусклым
    const gh = dead ? '352' : ((now * 0.03) % 360).toFixed(1);
    const baseW = cell * 0.68;
    const glows = dead ? [[2.4, 0.08], [1.7, 0.1], [1.25, 0.12]] : [
      [2.3, 0.045],
      [1.7, 0.075],
      [1.25, 0.11],
    ];
    traceBody();
    for (const [mul, alpha] of glows) {
      ctx.lineWidth = baseW * mul;
      ctx.strokeStyle = `hsla(${gh}, 100%, ${dead ? 54 : 62}%, ${(alpha * pulse).toFixed(3)})`;
      ctx.stroke();
    }

    // 2) тело: каждый кусочек ленты окрашен в свой оттенок радуги — от хвоста к голове
    for (let i = len - 1; i >= 1; i--) {
      const c = pts[i];
      const a = i === len - 1 ? c : mid(i, i + 1);
      const b = mid(i, i - 1);
      const h = snakeHue(i, now).toFixed(1);
      const light = 56 + (1 - i / Math.max(1, len - 1)) * 8;

      ctx.strokeStyle = dead
        ? `hsl(${h}, 18%, 34%)`
        : `hsl(${h}, 92%, ${light.toFixed(1)}%)`;
      ctx.lineWidth = widths[i];
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(c.x, c.y, b.x, b.y);
      ctx.stroke();
    }

    // 3) блик-«позвоночник» по центру ленты
    traceBody();
    ctx.lineWidth = cell * 0.14;
    ctx.strokeStyle = dead ? 'rgba(255, 255, 255, 0.12)' : 'rgba(255, 255, 255, 0.3)';
    ctx.stroke();

    // 4) голова: круг с неоновым ореолом и глазами; после «глотка» чуть пульсирует
    const h0 = snakeHue(0, now).toFixed(1);
    const gulpK = st.gulp ? Math.exp(-Math.max(0, now - st.gulp) / 170) : 0;
    const hr = cell * (0.44 + 0.11 * gulpK);
    ctx.save();
    ctx.shadowColor = dead ? 'hsl(352, 100%, 55%)' : `hsl(${h0}, 100%, 60%)`;
    ctx.shadowBlur = cell * (dead ? 1.1 : 0.85 + 0.5 * gulpK);
    ctx.fillStyle = dead ? 'hsl(352, 45%, 38%)' : `hsl(${h0}, 95%, 66%)`;
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, hr, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // блик на макушке
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.arc(pts[0].x - hr * 0.28, pts[0].y - hr * 0.3, hr * 0.42, 0, Math.PI * 2);
    ctx.fill();

    // сытое «ммм»: на миг расходятся тёплые дуги-волны от головы
    if (!dead && gulpK > 0.08) {
      ctx.strokeStyle = `hsla(${h0}, 100%, 75%, ${(0.5 * gulpK).toFixed(3)})`;
      ctx.lineWidth = cell * 0.06;
      const gr = cell * (0.55 + (1 - gulpK) * 0.55);
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, gr, 0, Math.PI * 2);
      ctx.stroke();
    }

    // глаза: белки и зрачки, смотрят по направлению движения; после удара — крестики
    const px = -dy;
    const py = dx;
    const ex = pts[0].x + dx * cell * 0.12;
    const ey = pts[0].y + dy * cell * 0.12;
    const side = cell * 0.2;
    const eyeR = cell * 0.125;
    const pupR = cell * 0.064;
    for (const s of [1, -1]) {
      const x = ex + px * side * s;
      const y = ey + py * side * s;
      if (dead) {
        const r = cell * 0.1;
        ctx.strokeStyle = '#ffe3e8';
        ctx.lineWidth = cell * 0.05;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x - r, y - r);
        ctx.lineTo(x + r, y + r);
        ctx.moveTo(x + r, y - r);
        ctx.lineTo(x - r, y + r);
        ctx.stroke();
        continue;
      }
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, y, eyeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#06131f';
      ctx.beginPath();
      ctx.arc(x + dx * cell * 0.04, y + dy * cell * 0.04, pupR, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawParticles(now, cell) {
    const st = state;
    const list = st.particles;
    if (!list || !list.length) return;

    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      const age = now - p.born;
      if (age >= p.life) {
        list.splice(i, 1);
        continue;
      }
      const k = age / p.life;
      const t = age / 1000;
      const x = (p.x + p.vx * t) * cell;
      const y = (p.y + p.vy * t + 2.4 * t * t) * cell;

      ctx.globalAlpha = (1 - k) * 0.95;
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = cell * 0.35;

      if (p.star) {
        // маленькая звёздочка/снежинка
        const s = p.size * cell * (1 - k * 0.35);
        ctx.beginPath();
        for (let j = 0; j < 8; j++) {
          const r = j % 2 ? s * 0.38 : s;
          const a = (j * Math.PI) / 4 + k * 2.4;
          const px = x + Math.cos(a) * r;
          const py = y + Math.sin(a) * r;
          if (j === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0.3, p.size * cell * (1 - k * 0.5)), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
  }

  // расходящиеся кольца: «поп» от съеденного кубика и ударная волна при столкновении
  function drawRings(now, cell) {
    const list = state.rings;
    if (!list || !list.length) return;
    ctx.lineCap = 'round';
    for (let i = list.length - 1; i >= 0; i--) {
      const r = list[i];
      const age = now - r.born;
      if (age < 0) continue;
      if (age >= r.life) {
        list.splice(i, 1);
        continue;
      }
      const k = age / r.life;
      const ease = 1 - Math.pow(1 - k, 3);
      const rad = (r.r0 + (r.r1 - r.r0) * ease) * cell;
      ctx.globalAlpha = Math.pow(1 - k, 1.4) * 0.9;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(0.6, r.width * cell * (1 - k) + 0.4);
      ctx.beginPath();
      ctx.arc(r.x * cell, r.y * cell, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // всплывающие «+1» / «+3»
  function drawPopups(now, cell) {
    const list = state.popups;
    if (!list || !list.length) return;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      const age = now - p.born;
      if (age >= p.life) {
        list.splice(i, 1);
        continue;
      }
      const k = age / p.life;
      const ease = 1 - Math.pow(1 - k, 2);
      const scale = 0.7 + Math.min(1, age / 120) * 0.35;
      ctx.save();
      ctx.globalAlpha = 1 - Math.pow(k, 2.2);
      ctx.translate(p.x * cell, (p.y - ease * 1.1) * cell);
      ctx.scale(scale, scale);
      ctx.font = `800 ${(cell * 0.5).toFixed(1)}px -apple-system, "Segoe UI", Arial, sans-serif`;
      ctx.shadowColor = p.accent;
      ctx.shadowBlur = cell * 0.5;
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, 0, 0);
      ctx.restore();
    }
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }

  function render(now) {
    const st = state;
    if (!st) return;

    const { w, h, cell } = view;
    if (!w || !h) return;

    ctx.clearRect(0, 0, w, h);

    // фон (чуть морозный новогодний оттенок)
    ctx.fillStyle = '#0b1424';
    ctx.fillRect(0, 0, w, h);

    // сетка
    ctx.strokeStyle = 'rgba(190, 220, 255, 0.045)';
    ctx.lineWidth = 1;
    for (let x = 1; x < COLS; x++) {
      ctx.beginPath();
      ctx.moveTo(x * cell, 0);
      ctx.lineTo(x * cell, h);
      ctx.stroke();
    }
    for (let y = 1; y < ROWS; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * cell);
      ctx.lineTo(w, y * cell);
      ctx.stroke();
    }

    // рамка поля, чтобы было видно границу
    ctx.strokeStyle = 'rgba(150, 195, 255, 0.2)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0.75, 0.75, w - 1.5, h - 1.5);

    // тряска после удара (затухающие колебания) и красная вспышка
    let shx = 0;
    let shy = 0;
    let flash = 0;
    if (st.status === 'dead' && st.crash) {
      const age = now - st.crash;
      if (age >= 0 && age < 520) {
        const k = 1 - age / 520;
        const amp = cell * 0.3 * k * k;
        shx = Math.sin(age * 0.085) * amp;
        shy = Math.cos(age * 0.11) * amp;
        flash = 0.24 * k;
      }
    }

    ctx.save();
    ctx.translate(shx, shy);
    drawCube(now, cell);
    drawSnake(now, cell);
    drawRings(now, cell);
    drawParticles(now, cell);
    drawPopups(now, cell);
    ctx.restore();

    if (flash > 0) {
      ctx.fillStyle = 'rgba(255, 66, 84, ' + flash.toFixed(3) + ')';
      ctx.fillRect(0, 0, w, h);
    }
  }

  // ============================================================
  //  Главный цикл
  // ============================================================

  function loop(now) {
    if (!lastTime) lastTime = now;
    let dt = now - lastTime;
    lastTime = now;
    if (dt > 250) dt = 250;

    const st = state;

    if (st.status === 'run' && st.waiting) {
      // ручной режим ждёт первого ввода — время и таймеры стоят
      acc = 0;
      st.t = 0;
    } else if (st.status === 'run') {
      st.elapsed += dt;
      // таймер золотого кубика: не успела съесть — он исчезает и появляется обычный
      if (st.food && st.food.golden) {
        st.food.ttl -= dt * speed;
        if (st.food.ttl <= 0) {
          st.food = placeFood(st.snake, st.mode, true);
          sfx.expire();
        }
      }
      if (st.toastUntil && now >= st.toastUntil) {
        st.toastUntil = 0;
        hideToast();
      }

      acc += dt * speed;
      const tick = currentTick(st);
      let guard = 0;
      while (acc >= tick && st.status === 'run' && guard++ < 16) {
        acc -= tick;
        tickOnce();
      }
      st.t = st.status === 'run' ? Math.min(acc / tick, 1) : 1;
    } else {
      acc = 0;
      if (st.resultAt && now >= st.resultAt) {
        st.resultAt = 0;
        showResult(st);
      }
      if (st.restartAt && (st.status === 'win' || st.status === 'dead') && now >= st.restartAt) {
        if (st.status === 'win') {
          if (gameMode === 'auto') nextMode();
          else restart();
        } else if (gameMode === 'auto' && failStreak >= MAX_FAILS) {
          nextMode();
        } else {
          restart();
        }
      }
    }

    render(now);
    requestAnimationFrame(loop);
  }

  // ============================================================
  //  Кнопки и события
  // ============================================================

  ui.btnSpeed.addEventListener('click', () => {
    speed = speed === 1 ? 2 : speed === 2 ? 4 : 1;
    ui.btnSpeed.textContent = '×' + speed;
    ui.btnSpeed.classList.toggle('is-on', speed > 1);
    sfx.click();
  });

  ui.btnPause.addEventListener('click', () => {
    const st = state;
    if (st.status === 'run') {
      st.status = 'pause';
      if (st.toastUntil) {
        st.toastUntil = 0;
        hideToast();
      }
      sfx.pause();
    } else if (st.status === 'pause') {
      st.status = 'run';
      sfx.resume();
    }
    updateModeUi();
  });

  ui.btnScript.addEventListener('click', () => {
    sfx.click();
    if (gameMode === 'manual') restart();
    else nextMode();
  });

  ui.btnMode.addEventListener('click', () => {
    sfx.click();
    setGameMode(gameMode === 'auto' ? 'manual' : 'auto');
  });

  function updateSoundUi() {
    ui.btnSound.textContent = sfx.enabled ? '🔊' : '🔇';
    ui.btnSound.classList.toggle('is-off', !sfx.enabled);
    ui.btnSound.setAttribute('aria-label', sfx.enabled ? 'Звук включён' : 'Звук выключен');
  }

  ui.btnSound.addEventListener('click', () => {
    sfx.setEnabled(!sfx.enabled);
    updateSoundUi();
    if (sfx.enabled) sfx.click();
  });

  // карточка итогов: тап — сразу продолжить
  ui.result.addEventListener('click', () => {
    const st = state;
    if (!st || (st.status !== 'dead' && st.status !== 'win')) return;
    sfx.click();
    if (st.status === 'win' && gameMode === 'auto') nextMode();
    else restart();
  });

  // не давать экрану гаснуть, пока идёт игра (Screen Wake Lock API)
  const wake = (() => {
    let sentinel = null;
    let wanted = false;
    try { wanted = localStorage.getItem('snake-awake') === 'on'; } catch (_) { /* ок */ }
    const supported = typeof navigator !== 'undefined' && !!navigator.wakeLock &&
      typeof navigator.wakeLock.request === 'function';

    function acquire() {
      if (!supported || !wanted || sentinel || document.hidden) return;
      try {
        navigator.wakeLock.request('screen').then((s) => {
          if (!wanted || document.hidden) {
            try { s.release(); } catch (_) { /* ок */ }
            return;
          }
          sentinel = s;
          s.addEventListener('release', () => { if (sentinel === s) sentinel = null; });
        }).catch(() => {});
      } catch (_) { /* не поддерживается */ }
    }

    function release() {
      if (!sentinel) return;
      const s = sentinel;
      sentinel = null;
      try { s.release(); } catch (_) { /* уже отпущен */ }
    }

    return {
      supported,
      get on() { return wanted; },
      set(v) {
        wanted = !!v;
        try { localStorage.setItem('snake-awake', wanted ? 'on' : 'off'); } catch (_) { /* ок */ }
        if (wanted) acquire(); else release();
      },
      acquire,
      release,
    };
  })();

  function updateWakeUi() {
    const label = wake.on ? 'Экран не гаснет' : 'Не гасить экран';
    ui.btnWake.textContent = wake.on ? '🔆' : '🌙';
    ui.btnWake.classList.toggle('is-on', wake.on);
    ui.btnWake.setAttribute('aria-label', label);
    ui.btnWake.title = label;
  }

  if (!wake.supported) {
    ui.btnWake.style.display = 'none';
  } else {
    ui.btnWake.addEventListener('click', () => {
      wake.set(!wake.on);
      updateWakeUi();
      sfx.click();
    });
  }
  updateWakeUi();

  // звук в iOS включается только после первого касания/клавиши;
  // там же просим Wake Lock, если он включён
  const unlockAudio = () => {
    sfx.unlock();
    wake.acquire();
  };
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('touchstart', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio);
  updateSoundUi();

  document.addEventListener('visibilitychange', () => {
    if (state && document.hidden && state.status === 'run') {
      state.status = 'pause';
      if (state.toastUntil) {
        state.toastUntil = 0;
        hideToast();
      }
      updateModeUi();
    }
    if (document.hidden) wake.release();
    else wake.acquire();
    lastTime = 0;
    acc = 0;
  });

  // клавиатура: стрелки / WASD (в том числе русская раскладка), пробел — пауза
  window.addEventListener('keydown', (e) => {
    const key = e.key;
    const map = {
      ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
      w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
      ц: [0, -1], ы: [0, 1], ф: [-1, 0], в: [1, 0],
    };
    const m = map[key] || map[String(key).toLowerCase()];

    if (m) {
      if (gameMode === 'manual') {
        e.preventDefault();
        // после финала карточка итогов ждёт: стрелка/WASD начинают заново
        if (state.status === 'dead' || state.status === 'win') {
          if (!ui.result.hidden) restart();
          return;
        }
        pushDir(m[0], m[1]);
      }
      return;
    }
    if (key === ' ' || key === 'Spacebar') {
      e.preventDefault();
      if (gameMode === 'manual' && (state.status === 'dead' || state.status === 'win')) {
        if (!ui.result.hidden) restart();
        return;
      }
      ui.btnPause.click();
    }
  });

  // пол: тап — пауза, свайп (в ручном режиме) — поворот
  let pointer = null;

  canvas.addEventListener('pointerdown', (e) => {
    pointer = { x: e.clientX, y: e.clientY, moved: false };
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* не критично */ }
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!pointer || pointer.moved) return;
    const dx = e.clientX - pointer.x;
    const dy = e.clientY - pointer.y;
    if (Math.hypot(dx, dy) < 24) return;
    pointer.moved = true;

    if (gameMode === 'manual') {
      if (Math.abs(dx) > Math.abs(dy)) pushDir(dx > 0 ? 1 : -1, 0);
      else pushDir(0, dy > 0 ? 1 : -1);
    }
  });

  const endPointer = () => {
    if (pointer && !pointer.moved) {
      if (gameMode === 'manual' && (state.status === 'dead' || state.status === 'win')) {
        if (!ui.result.hidden) { sfx.click(); restart(); }
      } else if (state.status === 'run' || state.status === 'pause') {
        ui.btnPause.click();
      }
    }
    pointer = null;
  };

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', () => { pointer = null; });

  if ('ResizeObserver' in window) {
    new ResizeObserver(resize).observe(board);
  }
  window.addEventListener('orientationchange', () => setTimeout(resize, 150));

  // ============================================================
  //  PWA: service worker (только https/localhost)
  // ============================================================

  if ('serviceWorker' in navigator) {
    const local = location.protocol === 'https:' ||
      location.hostname === 'localhost' ||
      location.hostname === '127.0.0.1';
    if (local) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      });
    }
  }

  // ============================================================
  //  Новогодний снег на фоне
  // ============================================================

  function initSnow() {
    const box = document.getElementById('snow');
    if (!box) return;
    const count = 26;
    for (let i = 0; i < count; i++) {
      const f = document.createElement('span');
      const isStar = Math.random() < 0.3;
      f.className = 'flake' + (isStar ? ' flake--star' : '');
      const size = isStar ? 10 + Math.random() * 10 : 2 + Math.random() * 3;
      if (isStar) {
        f.textContent = '❄';
        f.style.fontSize = size.toFixed(1) + 'px';
      } else {
        f.style.width = size.toFixed(1) + 'px';
        f.style.height = size.toFixed(1) + 'px';
      }
      f.style.left = (Math.random() * 100).toFixed(1) + '%';
      f.style.animationDuration = (9 + Math.random() * 11).toFixed(1) + 's';
      f.style.animationDelay = (-Math.random() * 20).toFixed(1) + 's';
      f.style.opacity = (0.25 + Math.random() * 0.45).toFixed(2);
      f.style.setProperty('--drift', (Math.random() * 90 - 45).toFixed(0) + 'px');
      box.appendChild(f);
    }
  }

  // ============================================================
  //  Подсказка для iPhone: как поставить игру на экран «Домой»
  // ============================================================

  function initA2hs() {
    const box = document.getElementById('a2hs');
    if (!box) return;
    const ua = navigator.userAgent || '';
    const ios = /iPad|iPhone|iPod/.test(ua);
    const standalone = navigator.standalone === true ||
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(display-mode: standalone)').matches);
    if (!ios || standalone) return;
    let dismissed = false;
    try { dismissed = localStorage.getItem('snake-a2hs') === '1'; } catch (_) { /* ок */ }
    if (dismissed) return;

    box.hidden = false;
    const close = document.getElementById('btnA2hs');
    if (close) {
      close.addEventListener('click', () => {
        box.hidden = true;
        try { localStorage.setItem('snake-a2hs', '1'); } catch (_) { /* ок */ }
      });
    }
  }

  // ============================================================
  //  Старт
  // ============================================================

  initA2hs();
  initSnow();
  resize();
  restart();
  requestAnimationFrame(loop);
})();
