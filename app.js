(() => {
  const canvas = document.getElementById('hourglassCanvas');
  const ctx = canvas.getContext('2d');

  // UI elements
  const toggleBtn = document.getElementById('toggleBtn');
  const toggleIcon = document.getElementById('toggleIcon');
  const toggleLabel = document.getElementById('toggleLabel');
  const flipBtn = document.getElementById('flipBtn');
  const resetBtn = document.getElementById('resetBtn');

  const soundModeBtn = document.getElementById('soundModeBtn');
  const soundModeLabel = document.getElementById('soundModeLabel');
  const soundIconOn = document.getElementById('soundIconOn');
  const soundIconOff = document.getElementById('soundIconOff');

  const themeBtn = document.getElementById('themeBtn');
  const themeLabel = document.getElementById('themeLabel');
  const themeIconSun = document.getElementById('themeIconSun');
  const themeIconMoon = document.getElementById('themeIconMoon');
  const fullscreenBtn = document.getElementById('fullscreenBtn');

  const timeDisplay = document.getElementById('timeDisplay');
  const progressTrack = document.getElementById('progressTrack');
  const progressBar = document.getElementById('progressBar');
  const percentText = document.getElementById('percentText');
  const elapsedText = document.getElementById('elapsedText');
  const statusDot = document.getElementById('statusDot');
  const statusText = document.getElementById('statusText');
  const sessionCounter = document.getElementById('sessionCounter');

  const presetButtons = Array.from(document.querySelectorAll('.preset-btn'));
  const swatchButtons = Array.from(document.querySelectorAll('.swatch-btn'));
  const customTimeForm = document.getElementById('customTimeForm');
  const customMinutesInput = document.getElementById('customMinutes');
  const customSecondsInput = document.getElementById('customSeconds');

  // Logical canvas geometry (high-resolution, never clips during 180 deg spin)
  const W = 300;
  const H = 382;
  const CX = W / 2; // 150
  const CY = H / 2; // 191
  const BULB_H = 128;
  const NECK_W = 4.2;
  const MAX_W = 61;
  const GLASS_THICKNESS = 4.8;
  const CAP_W = 176;
  const CAP_H = 17;

  function setupCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  setupCanvas();

  // Analytical glass inner half-width at distance dy [0..BULB_H] from the waist
  function innerHalfWidth(dy) {
    const u = Math.max(0, Math.min(1, dy / BULB_H));
    const s = Math.pow(Math.sin(Math.min(1, u * 1.13) * Math.PI * 0.5), 1.62);
    const capTaper = u > 0.86 ? 1 - 0.09 * Math.pow((u - 0.86) / 0.14, 2) : 1;
    return NECK_W + (MAX_W - NECK_W) * s * capTaper;
  }

  // Exact cumulative 2D area lookup table for volume-conserving sand physics
  const STEPS = 256;
  const dStep = BULB_H / STEPS;
  const cumArea = new Float64Array(STEPS + 1);
  for (let i = 1; i <= STEPS; i++) {
    const w0 = innerHalfWidth((i - 1) * dStep);
    const w1 = innerHalfWidth(i * dStep);
    cumArea[i] = cumArea[i - 1] + (w0 + w1) * dStep;
  }
  const TOTAL_BULB_AREA = cumArea[STEPS];
  const MAX_SAND_AREA = TOTAL_BULB_AREA * 0.79;

  function dyForUpperArea(targetArea) {
    if (targetArea <= 0) return 0;
    if (targetArea >= TOTAL_BULB_AREA) return BULB_H;
    let lo = 0;
    let hi = STEPS;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cumArea[mid] < targetArea) lo = mid + 1;
      else hi = mid;
    }
    const i = Math.max(1, lo);
    const a0 = cumArea[i - 1];
    const a1 = cumArea[i];
    const frac = a1 > a0 ? (targetArea - a0) / (a1 - a0) : 0;
    return ((i - 1) + frac) * dStep;
  }

  // Lower cone mound area for a given peak distance from neck
  const REPOSE_SLOPE = 0.72;
  function lowerMoundArea(dyPeak) {
    if (dyPeak >= BULB_H) return 0;
    let area = 0;
    const startI = Math.max(0, Math.floor(dyPeak / dStep));
    for (let i = startI; i < STEPS; i++) {
      const dy = (i + 0.5) * dStep;
      if (dy <= dyPeak) continue;
      const w = Math.min(innerHalfWidth(dy), (dy - dyPeak) / REPOSE_SLOPE);
      area += 2 * w * dStep;
    }
    return area;
  }

  function dyPeakForLowerArea(targetArea) {
    if (targetArea <= 0.001) return BULB_H;
    let lo = 6;
    let hi = BULB_H;
    for (let iter = 0; iter < 16; iter++) {
      const mid = (lo + hi) * 0.5;
      if (lowerMoundArea(mid) > targetArea) lo = mid;
      else hi = mid;
    }
    return (lo + hi) * 0.5;
  }

  // Deterministic granular texture points for natural mineral sand depth
  const sandTexture = [];
  let seed = 8731;
  function rand() {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  }
  for (let i = 0; i < 320; i++) {
    sandTexture.push({
      nx: rand() * 2 - 1,
      ny: rand(),
      r: 0.75 + rand() * 1.15,
      light: rand() > 0.44,
      alpha: 0.16 + rand() * 0.28,
    });
  }

  // Curated natural sand & brass/wood palettes
  const MATERIALS = {
    amber: {
      accentLight: 'hsl(33, 76%, 44%)',
      accentHoverLight: 'hsl(33, 80%, 38%)',
      accentSoftLight: 'hsla(33, 76%, 44%, 0.12)',
      accentDark: 'hsl(38, 86%, 56%)',
      accentHoverDark: 'hsl(38, 92%, 62%)',
      accentSoftDark: 'hsla(38, 86%, 56%, 0.14)',
      sandTop: '#ffd166',
      sandMid: '#e69b24',
      sandBot: '#b5680d',
      sandLightDot: '#fff1bd',
      sandDarkDot: '#8a4b06',
      streamColor: '#f3ae34',
      glow: '#f59e0b',
      frame: {
        capTop: '#9c6c3b',
        capMid: '#724a24',
        capBot: '#4a2e14',
        capEdge: '#d4ab6a',
        pillarLight: '#ebd08f',
        pillarMid: '#b5893d',
        pillarDark: '#704f1c',
      },
    },
    terracotta: {
      accentLight: 'hsl(16, 66%, 46%)',
      accentHoverLight: 'hsl(16, 70%, 40%)',
      accentSoftLight: 'hsla(16, 66%, 46%, 0.12)',
      accentDark: 'hsl(18, 76%, 60%)',
      accentHoverDark: 'hsl(18, 82%, 66%)',
      accentSoftDark: 'hsla(18, 76%, 60%, 0.15)',
      sandTop: '#f4a984',
      sandMid: '#d56c42',
      sandBot: '#993d1f',
      sandLightDot: '#ffdcc8',
      sandDarkDot: '#6e2812',
      streamColor: '#e37e54',
      glow: '#e06d44',
      frame: {
        capTop: '#6b4738',
        capMid: '#4c3025',
        capBot: '#301d16',
        capEdge: '#c49178',
        pillarLight: '#d1a38a',
        pillarMid: '#996a53',
        pillarDark: '#593b2d',
      },
    },
    slate: {
      accentLight: 'hsl(214, 24%, 42%)',
      accentHoverLight: 'hsl(214, 28%, 35%)',
      accentSoftLight: 'hsla(214, 24%, 42%, 0.12)',
      accentDark: 'hsl(212, 30%, 66%)',
      accentHoverDark: 'hsl(212, 34%, 72%)',
      accentSoftDark: 'hsla(212, 30%, 66%, 0.15)',
      sandTop: '#dce4ee',
      sandMid: '#93a3b8',
      sandBot: '#5c6b7f',
      sandLightDot: '#f8fafc',
      sandDarkDot: '#3e4a5c',
      streamColor: '#b0becf',
      glow: '#94a3b8',
      frame: {
        capTop: '#56616e',
        capMid: '#3a424d',
        capBot: '#242a32',
        capEdge: '#adb9c7',
        pillarLight: '#d2dbe6',
        pillarMid: '#8a96a6',
        pillarDark: '#4a5461',
      },
    },
    jade: {
      accentLight: 'hsl(158, 44%, 36%)',
      accentHoverLight: 'hsl(158, 48%, 30%)',
      accentSoftLight: 'hsla(158, 44%, 36%, 0.12)',
      accentDark: 'hsl(156, 52%, 54%)',
      accentHoverDark: 'hsl(156, 56%, 60%)',
      accentSoftDark: 'hsla(156, 52%, 54%, 0.15)',
      sandTop: '#9ee0c4',
      sandMid: '#4ca683',
      sandBot: '#296e54',
      sandLightDot: '#d8f7e8',
      sandDarkDot: '#1b4d3a',
      streamColor: '#66bc99',
      glow: '#3ea37e',
      frame: {
        capTop: '#7c6244',
        capMid: '#58432d',
        capBot: '#392a1b',
        capEdge: '#c9b086',
        pillarLight: '#d9c498',
        pillarMid: '#9e875c',
        pillarDark: '#5d4d32',
      },
    },
  };

  // Persistent state helpers
  function loadStorage(key, fallback) {
    try {
      const val = localStorage.getItem(key);
      return val !== null ? val : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveStorage(key, val) {
    try {
      localStorage.setItem(key, String(val));
    } catch (_) {
      // Ignore storage quota or private mode errors
    }
  }

  // Application state
  let durationMs = 60_000;
  let remainingMs = durationMs;
  let running = true;
  let finished = false;
  let completedTurns = Number(loadStorage('hourglass_turns', '0')) || 0;

  let currentMaterial = loadStorage('hourglass_material', 'amber');
  if (!MATERIALS[currentMaterial]) currentMaterial = 'amber';

  // Sound modes: 'chime' | 'ambient' | 'mute'
  const SOUND_MODES = ['chime', 'ambient', 'mute'];
  const SOUND_LABELS = { chime: 'Campana', ambient: 'Arena + campana', mute: 'Silencio' };
  let soundMode = loadStorage('hourglass_sound', 'chime');
  if (!SOUND_MODES.includes(soundMode)) soundMode = 'chime';

  // Theme initialization
  const savedTheme = loadStorage('hourglass_theme', '');
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  let theme = savedTheme || (prefersDark ? 'dark' : 'light');

  // Flip & visual FX state
  let flipping = false;
  let flipStart = 0;
  const FLIP_DURATION = 560;
  let flipAngle = 0;
  let finishGlow = 0;

  const fallingGrains = [];
  const splashGrains = [];

  // Build active canvas palette from theme + material
  function getPalette() {
    const mat = MATERIALS[currentMaterial];
    const isDark = theme === 'dark';
    return {
      isDark,
      ...mat,
      glassFill: isDark ? 'rgba(210, 226, 244, 0.075)' : 'rgba(194, 218, 238, 0.17)',
      glassSheen: isDark ? 'rgba(235, 242, 250, 0.04)' : 'rgba(255, 255, 255, 0.09)',
      glassStroke: isDark ? 'rgba(230, 224, 214, 0.34)' : 'rgba(72, 62, 52, 0.34)',
      glassInner: isDark ? 'rgba(255, 250, 242, 0.14)' : 'rgba(92, 78, 66, 0.16)',
      specular: isDark ? 'rgba(255, 252, 245, 0.52)' : 'rgba(255, 255, 255, 0.86)',
      specularSoft: isDark ? 'rgba(255, 252, 245, 0.2)' : 'rgba(255, 255, 255, 0.44)',
      shadow: isDark ? 'rgba(0, 0, 0, 0.48)' : 'rgba(42, 30, 18, 0.16)',
    };
  }
  let palette = getPalette();

  function applyThemeAndMaterial() {
    document.documentElement.setAttribute('data-theme', theme);
    const mat = MATERIALS[currentMaterial];
    const isDark = theme === 'dark';
    const accentColor = isDark ? mat.accentDark : mat.accentLight;
    const accentHover = isDark ? mat.accentHoverDark : mat.accentHoverLight;
    const accentSoft = isDark ? mat.accentSoftDark : mat.accentSoftLight;
    document.documentElement.style.setProperty('--accent', accentColor);
    document.documentElement.style.setProperty('--accent-hover', accentHover);
    document.documentElement.style.setProperty('--accent-soft', accentSoft);
    document.documentElement.style.setProperty('--state-running', accentColor);

    themeIconSun.hidden = !isDark;
    themeIconMoon.hidden = isDark;
    themeLabel.textContent = isDark ? 'Claro' : 'Oscuro';

    swatchButtons.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.material === currentMaterial));
    });

    palette = getPalette();
  }

  // Web Audio engine (gentle bell chime + optional subtle filtered sand whisper)
  let audioCtx = null;
  let sandGainNode = null;
  let sandNoiseStarted = false;

  function ensureAudioContext() {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    if (!audioCtx) audioCtx = new AudioCtor();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function ensureSandWhisper() {
    if (sandNoiseStarted) return;
    const ac = ensureAudioContext();
    if (!ac) return;
    try {
      const bufferSize = ac.sampleRate * 2;
      const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.45;
      }

      const noise = ac.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;

      const bandpass = ac.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.value = 3400;
      bandpass.Q.value = 1.4;

      const gain = ac.createGain();
      gain.gain.value = 0.0001;

      noise.connect(bandpass);
      bandpass.connect(gain);
      gain.connect(ac.destination);
      noise.start();

      sandGainNode = gain;
      sandNoiseStarted = true;
    } catch (_) {
      // Ignore if audio context cannot start yet
    }
  }

  function updateSandAudio(isFlowing) {
    if (soundMode !== 'ambient') {
      if (sandGainNode && audioCtx) {
        sandGainNode.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.08);
      }
      return;
    }
    if (isFlowing) {
      ensureSandWhisper();
      if (sandGainNode && audioCtx && audioCtx.state === 'running') {
        sandGainNode.gain.setTargetAtTime(0.018, audioCtx.currentTime, 0.14);
      }
    } else if (sandGainNode && audioCtx) {
      sandGainNode.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.08);
    }
  }

  function playChime() {
    if (soundMode === 'mute') return;
    const ac = ensureAudioContext();
    if (!ac) return;
    try {
      const now = ac.currentTime;
      const notes = [587.33, 880, 1174.66]; // D5 - A5 - D6 warm harmonic chime
      notes.forEach((freq, idx) => {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.14);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.14);
        gain.gain.exponentialRampToValueAtTime(idx === 2 ? 0.08 : 0.13, now + idx * 0.14 + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 1.4);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(now + idx * 0.14);
        osc.stop(now + idx * 0.14 + 1.45);
      });
    } catch (_) {
      // Ignore autoplay blocks
    }
  }

  function updateSoundUI() {
    const muted = soundMode === 'mute';
    soundIconOn.hidden = muted;
    soundIconOff.hidden = !muted;
    soundModeLabel.textContent = SOUND_LABELS[soundMode];
    soundModeBtn.classList.toggle('is-active', !muted);
  }

  // Formatting helpers
  function formatTime(ms, showTenths) {
    const clamped = Math.max(0, ms);
    if (showTenths && clamped > 0 && clamped < 10_000) {
      const secs = Math.floor(clamped / 1000);
      const tenths = Math.floor((clamped % 1000) / 100);
      return `00:0${secs}.${tenths}`;
    }
    const totalSec = Math.ceil(clamped / 1000);
    const hours = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (hours > 0) {
      return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function syncPresetHighlight() {
    const targetSec = Math.round(durationMs / 1000);
    presetButtons.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(Number(btn.dataset.seconds) === targetSec));
    });
    customMinutesInput.value = String(Math.floor(targetSec / 60));
    customSecondsInput.value = String(targetSec % 60);
  }

  function updateUI() {
    const frac = durationMs > 0 ? Math.max(0, Math.min(1, remainingMs / durationMs)) : 0;
    const pct = Math.round(frac * 100);
    const elapsedMs = Math.max(0, durationMs - remainingMs);
    const formatted = formatTime(remainingMs, running && !finished);

    timeDisplay.textContent = formatted;
    progressBar.style.width = `${(frac * 100).toFixed(2)}%`;
    progressTrack.setAttribute('aria-valuenow', String(pct));
    percentText.textContent = `${pct}% restante`;
    elapsedText.textContent = `${formatTime(elapsedMs, false)} transcurrido`;

    const turnLabel = completedTurns === 1 ? '1 vuelta completada' : `${completedTurns} vueltas completadas`;
    sessionCounter.textContent = turnLabel;

    if (finished) {
      statusText.textContent = 'Tiempo cumplido';
      statusDot.className = 'status-dot is-done';
      toggleLabel.textContent = 'Voltear e iniciar';
      toggleIcon.innerHTML = '<polygon points="6 4 20 12 6 20 6 4"></polygon>';
      document.title = '¡Tiempo cumplido! · Reloj de Arena';
    } else if (flipping) {
      statusText.textContent = 'Volteando...';
      statusDot.className = 'status-dot';
    } else if (running) {
      statusText.textContent = 'En curso';
      statusDot.className = 'status-dot';
      toggleLabel.textContent = 'Pausar';
      toggleIcon.innerHTML = '<rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect>';
      document.title = `${formatTime(remainingMs, false)} · Reloj de Arena`;
    } else {
      statusText.textContent = 'En pausa';
      statusDot.className = 'status-dot is-paused';
      toggleLabel.textContent = 'Reanudar';
      toggleIcon.innerHTML = '<polygon points="6 4 20 12 6 20 6 4"></polygon>';
      document.title = `En pausa (${formatTime(remainingMs, false)}) · Reloj de Arena`;
    }
  }

  // Canvas path builders
  function traceBulbPath(dir, pad = 0) {
    ctx.beginPath();
    const neckW = NECK_W + pad;
    ctx.moveTo(CX - neckW, CY);
    for (let i = 1; i <= 56; i++) {
      const dy = (i / 56) * BULB_H;
      ctx.lineTo(CX - (innerHalfWidth(dy) + pad), CY + dir * dy);
    }
    const capW = innerHalfWidth(BULB_H) + pad;
    ctx.lineTo(CX + capW, CY + dir * BULB_H);
    for (let i = 56; i >= 0; i--) {
      const dy = (i / 56) * BULB_H;
      ctx.lineTo(CX + (innerHalfWidth(dy) + pad), CY + dir * dy);
    }
    ctx.closePath();
  }

  function traceFullGlassPath(pad) {
    ctx.beginPath();
    const topW = innerHalfWidth(BULB_H) + pad;
    ctx.moveTo(CX - topW, CY - BULB_H);
    for (let i = 56; i >= 0; i--) {
      const dy = (i / 56) * BULB_H;
      ctx.lineTo(CX - (innerHalfWidth(dy) + pad), CY - dy);
    }
    for (let i = 1; i <= 56; i++) {
      const dy = (i / 56) * BULB_H;
      ctx.lineTo(CX - (innerHalfWidth(dy) + pad), CY + dy);
    }
    ctx.lineTo(CX + topW, CY + BULB_H);
    for (let i = 56; i >= 0; i--) {
      const dy = (i / 56) * BULB_H;
      ctx.lineTo(CX + (innerHalfWidth(dy) + pad), CY + dy);
    }
    for (let i = 1; i <= 56; i++) {
      const dy = (i / 56) * BULB_H;
      ctx.lineTo(CX + (innerHalfWidth(dy) + pad), CY - dy);
    }
    ctx.closePath();
  }

  function drawGroundShadow(flipSin) {
    const botY = CY + BULB_H + CAP_H;
    const shrink = 1 - 0.34 * flipSin;
    ctx.save();
    ctx.fillStyle = palette.shadow;
    ctx.globalAlpha = 1 - 0.48 * flipSin;
    ctx.beginPath();
    ctx.ellipse(CX, botY + 8, 78 * shrink, 6.5 * shrink, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawFrame() {
    const f = palette.frame;
    const capX = CX - CAP_W / 2;
    const topY = CY - BULB_H - CAP_H;
    const botY = CY + BULB_H;

    // Two slender turned brass/metal pillars
    [CX - 72, CX + 72].forEach((px) => {
      const pGrad = ctx.createLinearGradient(px - 3.5, 0, px + 3.5, 0);
      pGrad.addColorStop(0, f.pillarDark);
      pGrad.addColorStop(0.36, f.pillarLight);
      pGrad.addColorStop(0.74, f.pillarMid);
      pGrad.addColorStop(1, f.pillarDark);
      ctx.fillStyle = pGrad;
      ctx.fillRect(px - 3.1, topY + CAP_H - 1, 6.2, BULB_H * 2 + 2);

      // Decorative collars near caps and subtle center bead
      [topY + CAP_H + 6, botY - 6].forEach((ry) => {
        ctx.fillStyle = f.capEdge;
        ctx.beginPath();
        ctx.roundRect(px - 5.2, ry - 2.6, 10.4, 5.2, 2.2);
        ctx.fill();
      });

      // Small mid-pillar finial ring
      ctx.fillStyle = f.pillarLight;
      ctx.beginPath();
      ctx.roundRect(px - 4.4, CY - 2.4, 8.8, 4.8, 2.2);
      ctx.fill();
    });

    // Top and bottom walnut/bronze caps
    [topY, botY].forEach((cyPos, idx) => {
      const grad = ctx.createLinearGradient(0, cyPos, 0, cyPos + CAP_H);
      grad.addColorStop(0, f.capTop);
      grad.addColorStop(0.55, f.capMid);
      grad.addColorStop(1, f.capBot);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(capX, cyPos, CAP_W, CAP_H, 6);
      ctx.fill();

      // Inner stepped collar cradling the glass bulb
      const lipW = 132;
      const lipY = idx === 0 ? cyPos + CAP_H - 1 : cyPos - 4.5;
      ctx.fillStyle = f.capMid;
      ctx.beginPath();
      ctx.roundRect(CX - lipW / 2, lipY, lipW, 5.5, 2.5);
      ctx.fill();

      // Specular bevel highlight on cap edge
      ctx.strokeStyle = f.capEdge;
      ctx.globalAlpha = 0.48;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(capX + 10, cyPos + 2.8);
      ctx.lineTo(capX + CAP_W - 10, cyPos + 2.8);
      ctx.stroke();
      ctx.globalAlpha = 1;
    });
  }

  function drawSandTexture(yMin, yMax, driftOffset) {
    const span = Math.max(1, yMax - yMin);
    for (let i = 0; i < sandTexture.length; i++) {
      const g = sandTexture[i];
      const py = yMin + ((g.ny + driftOffset) % 1) * span;
      const px = CX + g.nx * (MAX_W - 2);
      ctx.fillStyle = g.light ? palette.sandLightDot : palette.sandDarkDot;
      ctx.globalAlpha = g.alpha;
      ctx.beginPath();
      ctx.arc(px, py, g.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawUpperSand(frac, isFlowing, nowSec) {
    if (frac <= 0.0004) return;
    const area = frac * MAX_SAND_AREA;
    const dyTop = dyForUpperArea(area);
    const ySurface = CY - dyTop;
    const halfW = innerHalfWidth(dyTop);
    const funnelMax = isFlowing
      ? Math.min(13, dyTop * 0.34, halfW * 0.26)
      : Math.min(3.5, dyTop * 0.14);

    ctx.save();
    traceBulbPath(-1, -0.4);
    ctx.clip();

    const grad = ctx.createLinearGradient(CX - MAX_W, ySurface, CX + MAX_W, CY);
    grad.addColorStop(0, palette.sandTop);
    grad.addColorStop(0.55, palette.sandMid);
    grad.addColorStop(1, palette.sandBot);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(CX - MAX_W - 8, CY + 2);
    ctx.lineTo(CX - MAX_W - 8, ySurface);
    ctx.lineTo(CX - halfW, ySurface);
    ctx.quadraticCurveTo(CX - halfW * 0.34, ySurface + funnelMax * 0.24, CX, ySurface + funnelMax);
    ctx.quadraticCurveTo(CX + halfW * 0.34, ySurface + funnelMax * 0.24, CX + halfW, ySurface);
    ctx.lineTo(CX + MAX_W + 8, ySurface);
    ctx.lineTo(CX + MAX_W + 8, CY + 2);
    ctx.closePath();
    ctx.fill();

    // Soft sunlit ridge at the upper sand meniscus
    ctx.strokeStyle = palette.sandLightDot;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(CX - halfW, ySurface + 0.6);
    ctx.quadraticCurveTo(CX - halfW * 0.34, ySurface + funnelMax * 0.24 + 0.6, CX, ySurface + funnelMax + 0.6);
    ctx.quadraticCurveTo(CX + halfW * 0.34, ySurface + funnelMax * 0.24 + 0.6, CX + halfW, ySurface + 0.6);
    ctx.stroke();
    ctx.globalAlpha = 1;

    const drift = isFlowing ? (nowSec * 0.1) % 1 : 0;
    drawSandTexture(ySurface, CY, drift);
    ctx.restore();
  }

  function drawLowerSand(bottomFrac) {
    if (bottomFrac <= 0.0004) return { apexY: CY + BULB_H };
    const area = bottomFrac * MAX_SAND_AREA;
    const dyPeak = dyPeakForLowerArea(area);
    const apexY = CY + dyPeak;
    const baseY = CY + BULB_H + 3;

    ctx.save();
    traceBulbPath(1, -0.4);
    ctx.clip();

    if (finishGlow > 0.01) {
      ctx.shadowColor = palette.glow;
      ctx.shadowBlur = 24 * finishGlow;
    }

    const grad = ctx.createLinearGradient(CX - MAX_W, apexY, CX + MAX_W, baseY);
    grad.addColorStop(0, palette.sandTop);
    grad.addColorStop(0.52, palette.sandMid);
    grad.addColorStop(1, palette.sandBot);

    const halfSpan = MAX_W + 10;
    const sideDrop = halfSpan * REPOSE_SLOPE;
    const apexRound = Math.min(7, (BULB_H - dyPeak) * 0.32 + 2.2);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(CX - halfSpan, baseY);
    ctx.lineTo(CX - halfSpan, apexY + sideDrop);
    ctx.lineTo(CX - apexRound, apexY + apexRound * REPOSE_SLOPE);
    ctx.quadraticCurveTo(CX, apexY - 0.8, CX + apexRound, apexY + apexRound * REPOSE_SLOPE);
    ctx.lineTo(CX + halfSpan, apexY + sideDrop);
    ctx.lineTo(CX + halfSpan, baseY);
    ctx.closePath();
    ctx.fill();

    ctx.shadowBlur = 0;

    // Gentle light edge along cone slopes
    ctx.strokeStyle = palette.sandLightDot;
    ctx.globalAlpha = 0.44;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(CX - halfSpan * 0.78, apexY + halfSpan * 0.78 * REPOSE_SLOPE);
    ctx.quadraticCurveTo(CX, apexY - 0.5, CX + halfSpan * 0.78, apexY + halfSpan * 0.78 * REPOSE_SLOPE);
    ctx.stroke();
    ctx.globalAlpha = 1;

    drawSandTexture(apexY, CY + BULB_H, 0.22);
    ctx.restore();
    return { apexY };
  }

  function updateAndDrawStream(dt, isFlowing, apexY) {
    if (isFlowing) {
      const spawnCount = Math.max(1, Math.round(dt * 120));
      for (let i = 0; i < spawnCount && fallingGrains.length < 64; i++) {
        fallingGrains.push({
          x: CX + (Math.random() - 0.5) * 2.5,
          y: CY + Math.random() * 4,
          vy: 56 + Math.random() * 38,
          r: 0.9 + Math.random() * 0.9,
          light: Math.random() > 0.36,
        });
      }
    }

    if (isFlowing && apexY > CY + 2) {
      ctx.save();
      const sGrad = ctx.createLinearGradient(CX, CY, CX, apexY);
      sGrad.addColorStop(0, palette.sandTop);
      sGrad.addColorStop(0.5, palette.streamColor);
      sGrad.addColorStop(1, palette.sandMid);
      ctx.strokeStyle = sGrad;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.86;
      ctx.beginPath();
      ctx.moveTo(CX, CY - 1);
      ctx.lineTo(CX, apexY + 1.5);
      ctx.stroke();
      ctx.restore();
    }

    for (let i = fallingGrains.length - 1; i >= 0; i--) {
      const p = fallingGrains[i];
      p.vy += 520 * dt;
      p.y += p.vy * dt;
      if (p.y >= apexY) {
        if (splashGrains.length < 34 && Math.random() > 0.4) {
          const side = Math.random() > 0.5 ? 1 : -1;
          splashGrains.push({
            x: CX + side * (0.8 + Math.random() * 2.2),
            y: apexY,
            vx: side * (18 + Math.random() * 28),
            vy: -(10 + Math.random() * 22),
            life: 0.25 + Math.random() * 0.26,
            maxLife: 0.51,
            r: 0.85 + Math.random() * 0.7,
          });
        }
        fallingGrains.splice(i, 1);
        continue;
      }
      ctx.fillStyle = p.light ? palette.sandLightDot : palette.sandMid;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (splashGrains.length > 0) {
      ctx.save();
      traceBulbPath(1, -0.6);
      ctx.clip();
      for (let i = splashGrains.length - 1; i >= 0; i--) {
        const sp = splashGrains[i];
        sp.life -= dt;
        if (sp.life <= 0) {
          splashGrains.splice(i, 1);
          continue;
        }
        sp.vy += 320 * dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife) * 0.92;
        ctx.fillStyle = palette.sandLightDot;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawGlassOverlay() {
    ctx.save();
    traceFullGlassPath(GLASS_THICKNESS);
    ctx.fillStyle = palette.glassSheen;
    ctx.fill();

    ctx.strokeStyle = palette.glassStroke;
    ctx.lineWidth = 2.0;
    ctx.stroke();

    traceFullGlassPath(0.2);
    ctx.strokeStyle = palette.glassInner;
    ctx.lineWidth = 1.0;
    ctx.stroke();

    const drawHighlight = (dir) => {
      ctx.beginPath();
      for (let i = 10; i <= 48; i++) {
        const dy = (i / 56) * BULB_H;
        const w = innerHalfWidth(dy) - 6.5;
        const x = CX - Math.max(4, w);
        const y = CY + dir * dy;
        if (i === 10) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = palette.specular;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.beginPath();
      for (let i = 20; i <= 46; i++) {
        const dy = (i / 56) * BULB_H;
        const w = innerHalfWidth(dy) - 5.5;
        const x = CX + Math.max(4, w);
        const y = CY + dir * dy;
        if (i === 20) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = palette.specularSoft;
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.stroke();
    };

    drawHighlight(-1);
    drawHighlight(1);
    ctx.restore();
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function render(nowMs, dt) {
    ctx.clearRect(0, 0, W, H);
    const nowSec = nowMs / 1000;

    if (flipping) {
      const elapsed = nowMs - flipStart;
      const t = Math.min(1, elapsed / FLIP_DURATION);
      flipAngle = easeInOutCubic(t) * Math.PI;
      if (t >= 1) {
        flipping = false;
        flipAngle = 0;
        const newRemaining = Math.max(0, durationMs - remainingMs);
        remainingMs = newRemaining > 50 ? newRemaining : durationMs;
        finished = false;
        running = true;
        fallingGrains.length = 0;
        splashGrains.length = 0;
        updateUI();
      }
    }

    if (finishGlow > 0) {
      finishGlow = Math.max(0, finishGlow - dt * 0.55);
    }

    const frac = durationMs > 0 ? Math.max(0, Math.min(1, remainingMs / durationMs)) : 0;
    const bottomFrac = 1 - frac;
    const isFlowing = running && !flipping && !finished && frac > 0;
    const flipSin = flipping ? Math.sin(flipAngle) : 0;

    updateSandAudio(isFlowing);
    drawGroundShadow(flipSin);

    ctx.save();
    if (flipping) {
      const flipScale = 1 - 0.16 * flipSin;
      ctx.translate(CX, CY - 5 * flipSin);
      ctx.rotate(flipAngle);
      ctx.scale(flipScale, flipScale);
      ctx.translate(-CX, -CY);
    }

    traceFullGlassPath(GLASS_THICKNESS);
    ctx.fillStyle = palette.glassFill;
    ctx.fill();

    drawUpperSand(frac, isFlowing, nowSec);
    const { apexY } = drawLowerSand(bottomFrac);
    if (!flipping) {
      updateAndDrawStream(dt, isFlowing, apexY);
    }

    drawGlassOverlay();
    drawFrame();
    ctx.restore();
  }

  // Main animation loop (accurate wall-clock elapsed time even when tab throttles)
  let lastTime = performance.now();
  let lastUiUpdate = 0;

  function tick(now) {
    const rawDt = Math.max(0, (now - lastTime) / 1000);
    const animDt = Math.min(0.05, rawDt);
    lastTime = now;

    if (running && !flipping && !finished) {
      remainingMs = Math.max(0, remainingMs - rawDt * 1000);
      if (remainingMs <= 0) {
        remainingMs = 0;
        running = false;
        finished = true;
        finishGlow = 1;
        completedTurns += 1;
        saveStorage('hourglass_turns', completedTurns);
        playChime();
        updateUI();
      }
    }

    render(now, animDt);

    if (now - lastUiUpdate >= 60) {
      updateUI();
      lastUiUpdate = now;
    }
    requestAnimationFrame(tick);
  }

  // Actions
  function triggerFlip() {
    ensureAudioContext();
    if (flipping) return;
    flipping = true;
    flipStart = performance.now();
    fallingGrains.length = 0;
    splashGrains.length = 0;
    updateUI();
  }

  function toggleRun() {
    ensureAudioContext();
    if (flipping) return;
    if (finished) {
      triggerFlip();
      return;
    }
    running = !running;
    updateUI();
  }

  function resetTimer(autoStart = true) {
    ensureAudioContext();
    flipping = false;
    flipAngle = 0;
    remainingMs = durationMs;
    finished = false;
    running = autoStart;
    finishGlow = 0;
    fallingGrains.length = 0;
    splashGrains.length = 0;
    updateUI();
  }

  function setDurationSeconds(secs) {
    const clamped = Math.max(1, Math.min(180 * 60 + 59, Math.round(secs)));
    durationMs = clamped * 1000;
    syncPresetHighlight();
    resetTimer(true);
  }

  function cycleSoundMode() {
    ensureAudioContext();
    const idx = SOUND_MODES.indexOf(soundMode);
    soundMode = SOUND_MODES[(idx + 1) % SOUND_MODES.length];
    saveStorage('hourglass_sound', soundMode);
    updateSoundUI();
    if (soundMode !== 'mute') playChime();
  }

  function toggleTheme() {
    theme = theme === 'dark' ? 'light' : 'dark';
    saveStorage('hourglass_theme', theme);
    applyThemeAndMaterial();
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  // Event bindings
  toggleBtn.addEventListener('click', toggleRun);
  flipBtn.addEventListener('click', triggerFlip);
  resetBtn.addEventListener('click', () => resetTimer(true));
  soundModeBtn.addEventListener('click', cycleSoundMode);
  themeBtn.addEventListener('click', toggleTheme);
  fullscreenBtn.addEventListener('click', toggleFullscreen);

  canvas.addEventListener('click', triggerFlip);
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      triggerFlip();
    }
  });

  presetButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      setDurationSeconds(Number(btn.dataset.seconds) || 60);
    });
  });

  customTimeForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const mins = Math.max(0, Math.min(180, Number(customMinutesInput.value) || 0));
    const secs = Math.max(0, Math.min(59, Number(customSecondsInput.value) || 0));
    const total = mins * 60 + secs;
    if (total > 0) {
      setDurationSeconds(total);
    }
  });

  swatchButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mat = btn.dataset.material;
      if (!MATERIALS[mat]) return;
      currentMaterial = mat;
      saveStorage('hourglass_material', currentMaterial);
      applyThemeAndMaterial();
    });
  });

  window.addEventListener('keydown', (e) => {
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.code === 'Space') {
      e.preventDefault();
      toggleRun();
    } else if (e.key === 'f' || e.key === 'F') {
      triggerFlip();
    } else if (e.key === 'r' || e.key === 'R') {
      resetTimer(true);
    } else if (e.key === 'm' || e.key === 'M') {
      cycleSoundMode();
    } else if (e.key === 'p' || e.key === 'P') {
      toggleFullscreen();
    }
  });

  window.addEventListener('resize', setupCanvas);

  // Initialize UI & start animation
  applyThemeAndMaterial();
  updateSoundUI();
  syncPresetHighlight();
  updateUI();
  requestAnimationFrame(tick);
})();
