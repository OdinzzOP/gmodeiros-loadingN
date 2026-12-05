(function () {
  "use strict";
  var config = window.GMODEIROS_CONFIG || {};
  var state = { total: null, needed: null, progress: null, complete: false,
    status: "Conectando ao servidor…", filename: "", map: "", gamemode: "",
    server: config.serverName || "Gmodeiros", playerVolume: 1 };
  var ready = false;
  var inGame = /GMod\//i.test(navigator.userAgent);
  var shown = null;      // número exibido no percentual (animado)
  var shownTarget = null;
  var realData = false;   // vira true quando o GMod chama qualquer callback de verdade
  var demoActive = false; // prévia no navegador rodando
  var demoCall = false;   // true só enquanto a prévia chama os callbacks por conta própria

  function el(id) { return document.getElementById(id); }
  function text(id, value) { var node = el(id); if (node && node.textContent !== value) node.textContent = value; }
  function count(value) {
    if (typeof value !== "number" || !isFinite(value) || value < 0) return null;
    return Math.floor(value);
  }
  function clamp(value, low, high) { return Math.max(low, Math.min(high, value)); }

  function resetState() {
    state.total = null; state.needed = null; state.progress = null; state.complete = false;
    state.filename = ""; state.status = "Conectando ao servidor…"; state.map = ""; state.gamemode = "";
    shown = null; shownTarget = null;
  }
  // Dado real do GMod sempre ganha da prévia: se ela estiver rodando, é interrompida e limpa.
  function realCall() {
    if (demoCall || realData) return;
    realData = true;
    if (demoActive) { demoActive = false; resetState(); }
  }

  function calculateProgress() {
    if (state.complete) { state.progress = 100; return; }
    if (state.total !== null && state.total > 0 && state.needed !== null) {
      state.total = Math.max(state.total, state.needed);
      state.progress = clamp(Math.floor((state.total - state.needed) / state.total * 100), 0, 100);
    }
  }

  /* ---------- Render ---------- */
  function render() {
    if (!ready) return;
    text("map-name", state.map || "Aguardando…");
    text("gamemode-name", state.gamemode || "Aguardando…");
    text("loading-status", state.status);
    text("loading-detail", state.filename);
    el("loading-detail").hidden = !state.filename;
    document.body.className = state.complete ? "done" : "";
    document.title = state.server + " · " + (state.complete ? "Pronto" : "Conectando");
    var track = el("progress-track");
    if (state.progress === null) {
      track.className = "progress-track indeterminate";
      track.removeAttribute("aria-valuenow");
      shown = null; shownTarget = null;
      text("loading-percent", "—");
    } else {
      track.className = "progress-track";
      track.setAttribute("aria-valuenow", String(state.progress));
      el("progress-fill").style.width = state.progress + "%";
      shownTarget = state.progress;
      if (shown === null) shown = 0;
    }
  }

  // Percentual sobe "rolando" até o valor real
  function tickPercent() {
    if (shownTarget !== null && shown !== null && shown !== shownTarget) {
      var diff = shownTarget - shown;
      shown += Math.abs(diff) < 0.5 ? diff : diff * 0.12;
      text("loading-percent", Math.round(shown) + "%");
    } else if (shownTarget !== null) {
      text("loading-percent", Math.round(shownTarget) + "%");
    }
    window.requestAnimationFrame(tickPercent);
  }

  /* ---------- Callbacks do Garry's Mod ---------- */
  window.GameDetails = function (servername, serverurl, mapname, maxplayers, steamid, gamemode, musicVolume) {
    realCall();
    state.server = config.serverName || servername || "Gmodeiros";
    state.map = mapname || "";
    state.gamemode = gamemode || "";
    if (typeof musicVolume === "number" && isFinite(musicVolume)) { state.playerVolume = clamp(musicVolume, 0, 1); musicApply(); }
    render();
  };
  window.SetFilesTotal = function (total) {
    realCall();
    var value = count(total);
    if (value === null) return;
    state.total = value;
    calculateProgress();
    render();
  };
  window.SetFilesNeeded = function (needed) {
    realCall();
    var value = count(needed);
    if (value === null) return;
    if (state.total === null) state.total = value;
    state.needed = value;
    calculateProgress();
    render();
  };
  window.DownloadingFile = function (filename) {
    realCall();
    state.filename = String(filename || "");
    state.status = "Baixando conteúdo do servidor…";
    render();
  };
  window.SetStatusChanged = function (status) {
    realCall();
    var value = String(status || "");
    if (/Sending client info|Client info sent|Starting Lua|Connected!/i.test(value)) {
      state.complete = true;
      state.filename = "";
    }
    var translations = {
      "Retrieving server info...": "Recebendo informações do servidor…",
      "Sending client info...": "Finalizando sua conexão…",
      "Client info sent!": "Conexão pronta.",
      "Starting Lua...": "Iniciando o servidor para você…",
      "Downloading files...": "Baixando conteúdo do servidor…",
      "Mounting Addons": "Preparando os addons…",
      "Workshop Complete": "Conteúdo da Oficina pronto."
    };
    state.status = translations[value] || (/^Getting Addon #/.test(value) ? "Baixando addons da Oficina…" : value) || "Conectando ao servidor…";
    calculateProgress();
    render();
  };

  /* ---------- Frases que alternam ---------- */
  function initTaglines() {
    var lines = config.taglines;
    var stack = document.querySelector(".tag-stack");
    if (!stack) return;
    if (lines && lines.length) {
      stack.innerHTML = "";
      for (var i = 0; i < lines.length; i++) {
        var s = document.createElement("span");
        s.className = "tag" + (i === 0 ? " active" : "");
        s.textContent = lines[i];
        stack.appendChild(s);
      }
    }
    var tags = stack.querySelectorAll(".tag");
    if (tags.length < 2) return;
    var current = 0;
    var every = Math.max(2, config.taglineSeconds || 4) * 1000;
    window.setInterval(function () {
      var prev = tags[current];
      current = (current + 1) % tags.length;
      prev.className = "tag leaving";
      tags[current].className = "tag active";
      window.setTimeout(function () { prev.className = "tag"; }, 1500);
    }, every);
  }

  /* ---------- Partículas ---------- */
  function initParticles() {
    var canvas = el("particles");
    var amount = typeof config.particles === "number" ? config.particles : 60;
    if (!canvas || !canvas.getContext || amount <= 0) return;
    var ctx = canvas.getContext("2d");
    var w = 0, h = 0, list = [], last = 0;
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;

    function spawn(initial) {
      return {
        x: Math.random() * w,
        y: initial ? Math.random() * h : h + 10,
        r: 0.6 + Math.random() * 1.9,
        vy: 8 + Math.random() * 26,          // px por segundo, sobe
        sway: 8 + Math.random() * 22,
        speed: 0.3 + Math.random() * 0.9,
        phase: Math.random() * 6.28,
        alpha: 0.2 + Math.random() * 0.5
      };
    }
    function resize() {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
      var wanted = Math.round(amount * Math.max(0.6, Math.min(1.6, (w * h) / (1280 * 720))));
      while (list.length < wanted) list.push(spawn(true));
      list.length = Math.min(list.length, wanted);
    }
    function frame(now) {
      var dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      ctx.clearRect(0, 0, w, h);
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        p.y -= p.vy * dt;
        p.phase += p.speed * dt;
        var x = p.x + Math.sin(p.phase) * p.sway;
        if (p.y < -10) { list[i] = spawn(false); continue; }
        var fade = Math.min(1, Math.min(p.y, h - p.y) / (h * 0.18) + 0.15);
        var tw = 0.65 + 0.35 * Math.sin(p.phase * 3);
        var a = p.alpha * tw * Math.max(0, Math.min(1, fade));
        if (p.r > 1.5) {
          ctx.fillStyle = "rgba(190,225,255," + (a * 0.18).toFixed(3) + ")";
          ctx.beginPath(); ctx.arc(x, p.y, p.r * 4, 0, 6.2832); ctx.fill();
        }
        ctx.fillStyle = "rgba(235,246,255," + a.toFixed(3) + ")";
        ctx.beginPath(); ctx.arc(x, p.y, p.r, 0, 6.2832); ctx.fill();
      }
      window.requestAnimationFrame(frame);
    }
    resize();
    window.addEventListener("resize", resize);
    window.requestAnimationFrame(frame);
  }

  /* ---------- Prévia no navegador (fora do jogo) ---------- */
  function sim(fn) {
    var args = Array.prototype.slice.call(arguments, 1);
    demoCall = true;
    try { fn.apply(null, args); } finally { demoCall = false; }
  }
  function runDemo() {
    if (realData) return;
    demoActive = true;
    var files = ["materials/gmodeiros/logo.vmt", "models/props_c17/oildrum001.mdl", "sound/ambient/city.wav",
      "materials/models/police/car.vtf", "lua/autorun/gmodeiros.lua", "models/player/group01/male_07.mdl"];
    var total = 140, needed = total, step = 0, timer = null;
    function alive() { return demoActive && !realData; }
    function start() {
      if (!alive()) return;
      resetState();
      render();
      sim(window.GameDetails, "Gmodeiros", "", "gm_construct", 32, "", "darkrp");
      window.setTimeout(function () { if (alive()) sim(window.SetStatusChanged, "Retrieving server info..."); }, 1200);
      window.setTimeout(function () {
        if (!alive()) return;
        sim(window.SetFilesTotal, total);
        sim(window.SetFilesNeeded, total);
        needed = total; step = 0;
        timer = window.setInterval(function () {
          if (!alive()) { window.clearInterval(timer); return; }
          needed = Math.max(0, needed - (2 + Math.floor(Math.random() * 6)));
          sim(window.DownloadingFile, files[step++ % files.length]);
          sim(window.SetFilesNeeded, needed);
          if (needed <= 0) {
            window.clearInterval(timer);
            window.setTimeout(function () { if (alive()) sim(window.SetStatusChanged, "Client info sent!"); }, 500);
            window.setTimeout(start, 7000);
          }
        }, 380);
      }, 2800);
    }
    start();
  }

  /* ---------- Música de fundo ---------- */
  var music = { audio: null, muted: null, auto: false, playing: false, failed: false, title: "" };
  var musicBtn = null;
  function musicVol() {
    var v = typeof config.musicVolume === "number" ? config.musicVolume : 0.35;
    return clamp(v, 0, 1) * state.playerVolume;
  }
  function musicMuted() {
    if (musicVol() === 0) return true;
    return music.muted !== null ? music.muted : music.auto;
  }
  function musicRender() {
    if (!musicBtn) return;
    var m = musicMuted();
    musicBtn.className = "music" + (music.playing && !m ? " playing" : "") + (m ? " muted" : "") + (music.failed ? " failed" : "");
    musicBtn.setAttribute("aria-pressed", String(m));
    text("music-title", music.failed ? "Música indisponível" : musicVol() === 0 ? "Música desativada no jogo" :
      (m && music.auto && music.muted === null) ? "Toque para ativar o som" : (music.title || "Música de fundo"));
  }
  function musicApply() {
    try {
      var m = musicMuted(), v = musicVol();
      if (music.audio) { music.audio.volume = v; music.audio.muted = m; }
    } catch (e) {}
    musicRender();
  }
  function musicStart() {
    try {
      if (music.audio) {
        var p = music.audio.play();
        if (p && p.catch) p.catch(function () { music.auto = true; musicApply(); music.audio.play().catch(musicFail); });
      }
    } catch (e) {}
  }
  function musicFail() {
    music.failed = true;
    musicRender();
    window.setTimeout(function () { if (musicBtn) musicBtn.hidden = true; }, 6000);
  }
  function musicGesture() {
    if (music.auto && music.muted === null) { music.auto = false; musicApply(); musicStart(); }
  }
  function initMusic() {
    var file = config.musicFile;
    musicBtn = el("music");
    if (!musicBtn || !file) return;
    musicBtn.hidden = false;
    music.auto = !inGame; // navegador comum bloqueia som automático: começa mudo e liga no 1º clique
    musicBtn.addEventListener("click", function () { music.muted = !musicMuted(); musicApply(); musicStart(); });
    document.addEventListener("pointerdown", musicGesture);
    document.addEventListener("keydown", musicGesture);
    if (file) {
      music.audio = new Audio(file);
      music.audio.loop = true;
      music.title = config.musicTitle || "";
      music.audio.addEventListener("playing", function () { music.playing = true; musicRender(); });
      music.audio.addEventListener("error", musicFail);
      musicApply();
      musicStart();
      return;
    }
  }

  function init() {
    ready = true;
    if (config.background) document.querySelector(".backdrop").style.backgroundImage = 'url("' + String(config.background).replace(/["\\\n\r]/g, "") + '")';
    initTaglines();
    initParticles();
    try { initMusic(); } catch (e) {}
    render();
    window.requestAnimationFrame(tickPercent);
    if (!inGame && config.previewDemo) window.setTimeout(runDemo, 3000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
}());
