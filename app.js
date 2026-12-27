(() => {
  const PROFILES_KEY = "xtreamIptvProfiles_v1";
  const FAVS_KEY = "xtreamIptvFavs_v1";
  const PROGRESS_KEY = "xtreamIptvProgress_v1";

  const state = {
    server: "",
    username: "",
    password: "",
    useProxy: true,
    userInfo: null,
    serverInfo: null,
    mode: "live",
    categories: { live: [], vod: [], series: [] },
    items: { live: [], vod: [], series: [] },
    selectedCat: "all",
    search: "",
    currentItem: null,
    hls: null,
    mpegtsPlayer: null,
    favs: loadJson(FAVS_KEY, []),
    progress: loadJson(PROGRESS_KEY, {}),
    lastSavedAt: 0,
  };

  const els = {
    loginView: document.getElementById("loginView"),
    appView: document.getElementById("appView"),
    loginForm: document.getElementById("loginForm"),
    serverInput: document.getElementById("serverInput"),
    userInput: document.getElementById("userInput"),
    passInput: document.getElementById("passInput"),
    useProxyCheck: document.getElementById("useProxyCheck"),
    loginError: document.getElementById("loginError"),
    loginSubmitBtn: document.getElementById("loginSubmitBtn"),
    savedProfilesWrap: document.getElementById("savedProfilesWrap"),
    savedProfilesList: document.getElementById("savedProfilesList"),

    searchInput: document.getElementById("searchInput"),
    categoriesList: document.getElementById("categoriesList"),
    catCountBadge: document.getElementById("catCountBadge"),
    itemsTitle: document.getElementById("itemsTitle"),
    itemsCountBadge: document.getElementById("itemsCountBadge"),
    downloadAllBtn: document.getElementById("downloadAllBtn"),
    itemsGrid: document.getElementById("itemsGrid"),

    videoBox: document.getElementById("videoBox"),
    video: document.getElementById("videoPlayer"),
    customControls: document.getElementById("customControls"),
    playPauseBtn: document.getElementById("playPauseBtn"),
    back10Btn: document.getElementById("back10Btn"),
    fwd10Btn: document.getElementById("fwd10Btn"),
    skipIntroBtn: document.getElementById("skipIntroBtn"),
    skipIntroBarBtn: document.getElementById("skipIntroBarBtn"),
    seekBar: document.getElementById("seekBar"),
    timeLabel: document.getElementById("timeLabel"),
    muteCtrlBtn: document.getElementById("muteCtrlBtn"),
    volSlider: document.getElementById("volSlider"),
    subMenuBtn: document.getElementById("subMenuBtn"),
    fsCtrlBtn: document.getElementById("fsCtrlBtn"),
    placeholder: document.getElementById("playerPlaceholder"),
    nowTitle: document.getElementById("nowPlayingTitle"),
    nowSub: document.getElementById("nowPlayingSub"),
    formatSelect: document.getElementById("formatSelect"),
    directVodCheck: document.getElementById("directVodCheck"),
    downloadBtn: document.getElementById("downloadBtn"),
    loadSubBtn: document.getElementById("loadSubBtn"),
    subLangSelect: document.getElementById("subLangSelect"),
    subEarlierBtn: document.getElementById("subEarlierBtn"),
    subLaterBtn: document.getElementById("subLaterBtn"),
    subOffsetBadge: document.getElementById("subOffsetBadge"),
    subFileInput: document.getElementById("subFileInput"),
    copyUrlBtn: document.getElementById("copyUrlBtn"),
    favToggleBtn: document.getElementById("favToggleBtn"),
    retryStreamBtn: document.getElementById("retryStreamBtn"),
    playerError: document.getElementById("playerError"),

    accountInfoBtn: document.getElementById("accountInfoBtn"),
    logoutBtn: document.getElementById("logoutBtn"),
    modalBackdrop: document.getElementById("modalBackdrop"),
    modalTitle: document.getElementById("modalTitle"),
    modalBody: document.getElementById("modalBody"),
    modalCloseBtn: document.getElementById("modalCloseBtn"),
  };

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch { }
  }

  function normalizeServer(url) {
    return String(url || "").trim().replace(/\/+$/, "");
  }

  function wrapUrl(rawUrl) {
    if (state.useProxy && location.protocol.startsWith("http")) {
      return `/proxy?url=${encodeURIComponent(rawUrl)}`;
    }
    return rawUrl;
  }

  async function apiCall(params = {}) {
    const u = new URL(`${state.server}/player_api.php`);
    u.searchParams.set("username", state.username);
    u.searchParams.set("password", state.password);
    for (const [k, v] of Object.entries(params)) {
      u.searchParams.set(k, v);
    }
    const res = await fetch(wrapUrl(u.toString()));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  function renderSavedProfiles() {
    const list = loadJson(PROFILES_KEY, []);
    els.savedProfilesWrap.hidden = list.length === 0;
    els.savedProfilesList.innerHTML = "";
    list.forEach((p, idx) => {
      const row = document.createElement("div");
      row.className = "profile-chip";
      row.innerHTML = `
        <div>
          <strong>${escapeHtml(p.username)}</strong>
          <div class="muted" dir="ltr">${escapeHtml(p.server)}</div>
        </div>
        <button class="btn danger" type="button" data-del="${idx}">حذف</button>
      `;
      row.addEventListener("click", (e) => {
        if (e.target.dataset.del !== undefined) {
          list.splice(Number(e.target.dataset.del), 1);
          saveJson(PROFILES_KEY, list);
          // Custom Auto-Hiding Video Controls (hide immediately when mouse moves up)
          let idleCursorTimer = null;

          function fmtTime(sec) {
            if (!Number.isFinite(sec) || sec < 0) return "00:00";
            const s = Math.floor(sec);
            const h = Math.floor(s / 3600);
            const m = Math.floor((s % 3600) / 60);
            const rem = s % 60;
            const pad = (n) => String(n).padStart(2, "0");
            return h > 0 ? `${h}:${pad(m)}:${pad(rem)}` : `${pad(m)}:${pad(rem)}`;
          }

          function showControls(show) {
            if (!els.videoBox) return;
            els.videoBox.classList.toggle("show-controls", Boolean(show));
          }

          function handleVideoMouseMove(e) {
            if (!els.videoBox) return;
            els.videoBox.classList.remove("hide-cursor");
            clearTimeout(idleCursorTimer);
            const rect = els.videoBox.getBoundingClientRect();
            const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
            // Show controls only when pointer is in the bottom 22% of the player (or paused)
            const inBottomZone = relY >= 0.78 || els.video.paused;
            showControls(inBottomZone);
            idleCursorTimer = setTimeout(() => {
              if (!els.video.paused) {
                showControls(false);
                els.videoBox.classList.add("hide-cursor");
              }
            }, 1800);
          }

          els.videoBox.addEventListener("mousemove", handleVideoMouseMove);
          els.videoBox.addEventListener("mouseleave", () => {
            clearTimeout(idleCursorTimer);
            els.videoBox.classList.remove("hide-cursor");
            if (!els.video.paused) showControls(false);
          });
          els.videoBox.addEventListener("touchstart", () => {
            showControls(true);
            clearTimeout(idleCursorTimer);
            idleCursorTimer = setTimeout(() => {
              if (!els.video.paused) showControls(false);
            }, 3000);
          }, { passive: true });

          els.video.addEventListener("click", () => {
            if (els.video.paused) els.video.play().catch(() => { });
            else els.video.pause();
          });
          els.video.addEventListener("dblclick", () => els.fsCtrlBtn.click());
          els.video.addEventListener("waiting", () => {
    if (els.nowSub && state.currentItem) els.nowSub.textContent = "⏳ جاري التحميل...";
  });
  els.video.addEventListener("playing", () => {
    if (els.nowSub && state.currentItem) {
      els.nowSub.textContent = `${state.server} • ${(state.currentItem._mode || state.mode).toUpperCase()}`;
    }
  });
  els.video.addEventListener("play", () => {
            els.playPauseBtn.textContent = "⏸";
            showControls(false);
          });
          els.video.addEventListener("pause", () => {
            els.playPauseBtn.textContent = "▶";
            showControls(true);
            saveCurrentProgress(true);
          });
          els.video.addEventListener("ended", () => {
            const key = getProgressKey(state.currentItem);
            if (key && state.progress[key]) {
              delete state.progress[key];
              saveJson(PROGRESS_KEY, state.progress);
            }
          });
          window.addEventListener("pagehide", () => saveCurrentProgress(true));
          els.video.addEventListener("timeupdate", () => {
            const dur = els.video.duration;
            const cur = els.video.currentTime || 0;
            saveCurrentProgress(false);
            if (Number.isFinite(dur) && dur > 0) {
              els.seekBar.value = String((cur / dur) * 100);
              els.timeLabel.textContent = `${fmtTime(cur)} / ${fmtTime(dur)}`;
            } else {
              els.timeLabel.textContent = `${fmtTime(cur)} / LIVE`;
            }
          });
          els.playPauseBtn.addEventListener("click", () => {
            if (els.video.paused) els.video.play().catch(() => { });
            else els.video.pause();
          });
          els.back10Btn.addEventListener("click", () => {
            els.video.currentTime = Math.max(0, (els.video.currentTime || 0) - 10);
          });
          els.fwd10Btn.addEventListener("click", () => {
            els.video.currentTime = (els.video.currentTime || 0) + 10;
          });
          els.seekBar.addEventListener("input", () => {
            const dur = els.video.duration;
            if (Number.isFinite(dur) && dur > 0) {
              els.video.currentTime = (parseFloat(els.seekBar.value) / 100) * dur;
            }
          });
          els.volSlider.addEventListener("input", () => {
            els.video.volume = parseFloat(els.volSlider.value);
            els.video.muted = els.video.volume === 0;
            els.muteCtrlBtn.textContent = els.video.muted ? "🔇" : "🔊";
          });
          els.muteCtrlBtn.addEventListener("click", () => {
            els.video.muted = !els.video.muted;
            els.muteCtrlBtn.textContent = els.video.muted ? "🔇" : "🔊";
          });
          els.fsCtrlBtn.addEventListener("click", () => {
            if (document.fullscreenElement) {
              document.exitFullscreen().catch(() => { });
            } else {
              els.videoBox.requestFullscreen().catch(() => { });
            }
          });

          function srtToVtt(srtText) {
    const clean = String(srtText || "").replace(/\r+/g, "").trim();
    const body = clean
      .replace(/^\d+\s*\n/gm, "")
      .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
    return `WEBVTT\n\n${body}\n`;
  }

  function refreshSubtitleSelector() {
    if (!els.subLangSelect) return;
    const tracks = Array.from(els.video.textTracks || []);
    const prev = els.subLangSelect.value;
    els.subLangSelect.innerHTML = `<option value="off">كابشن: مغلق</option>`;
    tracks.forEach((tr, idx) => {
      const opt = document.createElement("option");
      opt.value = String(idx);
      const langTag = tr.language ? ` (${tr.language.toUpperCase()})` : "";
      opt.textContent = `💬 ${tr.label || `Track ${idx + 1}`}${langTag}`;
      els.subLangSelect.appendChild(opt);
    });
    if (prev !== "off" && tracks[Number(prev)]) {
      els.subLangSelect.value = prev;
    } else {
      const activeIdx = tracks.findIndex((t) => t.mode === "showing");
      els.subLangSelect.value = activeIdx >= 0 ? String(activeIdx) : "off";
    }
  }

  function setActiveSubtitleTrack(val) {
    const tracks = Array.from(els.video.textTracks || []);
    tracks.forEach((tr, idx) => {
      tr.mode = val !== "off" && String(idx) === String(val) ? "showing" : "disabled";
    });
  }

  function addSubtitleFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let text = String(reader.result || "");
      if (!text.trim().startsWith("WEBVTT")) {
        text = srtToVtt(text);
      }
      const blob = new Blob([text], { type: "text/vtt;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const isAr = /[\u0600-\u06FF]/.test(text);
      const trackEl = document.createElement("track");
      trackEl.kind = "subtitles";
      trackEl.label = isAr ? "عربي (ملف)" : "English (File)";
      trackEl.srclang = isAr ? "ar" : "en";
      trackEl.src = url;
      trackEl.default = true;
      els.video.appendChild(trackEl);
      setTimeout(() => {
        const tracks = Array.from(els.video.textTracks || []);
        const newIdx = tracks.length - 1;
        setActiveSubtitleTrack(String(newIdx));
        refreshSubtitleSelector();
      }, 60);
    };
    reader.readAsText(file, "utf-8");
  }

  if (els.loadSubBtn && els.subFileInput) {
    els.loadSubBtn.addEventListener("click", () => els.subFileInput.click());
  }
  if (els.subMenuBtn && els.subFileInput) {
    els.subMenuBtn.addEventListener("click", () => {
      const tracks = Array.from(els.video.textTracks || []);
      if (tracks.length === 0) {
        els.subFileInput.click();
      } else {
        const cur = els.subLangSelect.value;
        const next = cur === "off" ? "0" : String((Number(cur) + 1) >= tracks.length ? "off" : Number(cur) + 1);
        els.subLangSelect.value = next;
        setActiveSubtitleTrack(next);
      }
    });
  }
  if (els.subFileInput) {
    els.subFileInput.addEventListener("change", () => {
      if (els.subFileInput.files && els.subFileInput.files[0]) {
        addSubtitleFile(els.subFileInput.files[0]);
        els.subFileInput.value = "";
      }
    });
  }
  if (els.subLangSelect) {
    els.subLangSelect.addEventListener("change", () => {
      setActiveSubtitleTrack(els.subLangSelect.value);
    });
  }
  if (els.video.textTracks) {
    els.video.textTracks.addEventListener("addtrack", refreshSubtitleSelector);
  }

  renderSavedProfiles();
          return;
        }
        els.serverInput.value = p.server;
        els.userInput.value = p.username;
        els.passInput.value = p.password;
        els.loginForm.requestSubmit();
      });
      els.savedProfilesList.appendChild(row);
    });
  }

  function saveProfile(server, username, password) {
    const list = loadJson(PROFILES_KEY, []);
    const filtered = list.filter((x) => !(x.server === server && x.username === username));
    filtered.unshift({ server, username, password });
    saveJson(PROFILES_KEY, filtered.slice(0, 6));
  }

  async function handleLogin(e) {
    e.preventDefault();
    els.loginError.hidden = true;
    state.server = normalizeServer(els.serverInput.value);
    state.username = els.userInput.value.trim();
    state.password = els.passInput.value.trim();
    state.useProxy = Boolean(els.useProxyCheck.checked);

    els.loginSubmitBtn.disabled = true;
    els.loginSubmitBtn.textContent = "⏳ جاري الاتصال...";
    try {
      const data = await apiCall();
      if (!data || !data.user_info || Number(data.user_info.auth) !== 1) {
        throw new Error("بيانات الدخول غير صحيحة أو الاشتراك منتهي.");
      }
      state.userInfo = data.user_info;
      state.serverInfo = data.server_info || {};
      saveProfile(state.server, state.username, state.password);

      els.loginView.hidden = true;
      els.appView.hidden = false;
      await loadModeData("live");
    } catch (err) {
      els.loginError.textContent = `❌ فشل الاتصال: ${err.message}`;
      els.loginError.hidden = false;
    } finally {
      els.loginSubmitBtn.disabled = false;
      els.loginSubmitBtn.textContent = "🚀 تسجيل الدخول";
    }
  }

  const MARVEL_REGEX = /(marvel|avengers|iron\s*man|spider[\s-]*man|captain\s*america|thor\b|incredible\s*hulk|\bhulk\b|black\s*widow|hawkeye|guardians\s*of\s*the\s*galaxy|ant[\s-]*man|doctor\s*strange|dr\.?\s*strange|black\s*panther|captain\s*marvel|shang[\s-]*chi|eternals|deadpool|x[\s-]*men|wolverine|logan\b|venom|morbius|madame\s*web|kraven|fantastic\s*four|\bblade\b|punisher|daredevil|loki|wandavision|moon\s*knight|thunderbolts|ms\.?\s*marvel|she[\s-]*hulk|wakanda|quantumania|multiverse\s*of\s*madness|no\s*way\s*home|far\s*from\s*home|homecoming|endgame|infinity\s*war|age\s*of\s*ultron|civil\s*war|winter\s*soldier|ragnarok|love\s*and\s*thunder|مارفل|افنجرز|أفنجرز|سبايدر\s*مان|الرجل\s*العنكبوت|ايرون\s*مان|أيرون\s*مان|الرجل\s*الحديدي|كابتن\s*امريكا|كابتن\s*أمريكا|ثور|هالك|ديدبول|فينوم|دكتور\s*سترينج|بلاك\s*بانثر|حراس\s*المجرة|ولفرين|إكس\s*مان|لوكي)/i;

  const MARVEL_GROUPS = [
    { id: "doomsday", label: "🔥 مارفل قبل دومزداي", test: null },
    { id: "all", label: "🦸 كل أفلام مارفل", test: () => true },
    { id: "avengers", label: "🛡️ أفنجرز وأبطال MCU", test: (n) => /(avengers|iron\s*man|captain\s*america|thor|hulk|guardians|ant[\s-]*man|doctor\s*strange|black\s*panther|captain\s*marvel|black\s*widow|shang[\s-]*chi|eternals|thunderbolts|افنجرز|أفنجرز|ايرون|هالك|ثور|كابتن|دكتور\s*سترينج|بلاك\s*بانثر|حراس\s*المجرة)/i.test(n) },
    { id: "spider", label: "🕸️ سبايدر مان وفينوم", test: (n) => /(spider[\s-]*man|venom|morbius|madame\s*web|kraven|homecoming|far\s*from\s*home|no\s*way\s*home|سبايدر|العنكبوت|فينوم)/i.test(n) },
    { id: "xmen", label: "⚔️ إكس مان وديدبول", test: (n) => /(deadpool|x[\s-]*men|wolverine|logan|fantastic\s*four|blade|ديدبول|ولفرين|إكس\s*مان)/i.test(n) },
    { id: "series", label: "📺 مسلسلات مارفل", test: null },
  ];

  const BEFORE_DOOMSDAY_STEPS = [
    { order: 1, title: "1. Captain America: The First Avenger", type: "vod", match: /(captain\s*america.*first\s*avenger|first\s*avenger|كابتن\s*(امريكا|أمريكا).*(المنتقم\s*الأول|فيرست\s*افنجر))/i },
    { order: 2, title: "2. The Avengers", type: "vod", match: /(^(the\s+)?avengers(\s*\(\d{4}\)|\s*2012|\s*$)|ذا\s*افنجرز|المنتقمون\s*2012)/i, exclude: /(infinity|endgame|ultron|doomsday)/i },
    { order: 3, title: "3. Avengers: Infinity War", type: "vod", match: /(infinity\s*war|انفنتي\s*وور|إنفينيتي\s*وور|الحرب\s*اللانهائية)/i },
    { order: 4, title: "4. Avengers: Endgame (2019)", type: "vod", match: /(endgame|end\s*game|اند\s*جيم|إند\s*جيم|نهاية\s*اللعبة)/i, exclude: /(2025|2026|re-?release)/i },
    { order: 5, title: "5. Loki (الموسم 1 و 2)", type: "series", match: /(\bloki\b|لوكي)/i, exclude: /(project|بروجيكت|بروجكت)/i },
    { order: 6, title: "6. Shang-Chi", type: "vod", match: /(shang[\s-]*chi|شانغ\s*تشي|شانج\s*تشي)/i },
    { order: 7, title: "7. Spider-Man: No Way Home", type: "vod", match: /(no\s*way\s*home|نو\s*واي\s*هوم|لا\s*طريق\s*إلى\s*الديار)/i },
    { order: 8, title: "8. Doctor Strange (Multiverse of Madness)", type: "vod", match: /(doctor\s*strange|dr\.?\s*strange|دكتور\s*سترينج)/i },
    { order: 9, title: "9. Black Panther: Wakanda Forever", type: "vod", match: /(wakanda\s*forever|واكاندا\s*(فوريفر|للأبد))/i },
    { order: 10, title: "10. Deadpool & Wolverine", type: "vod", match: /(deadpool.*wolverine|wolverine.*deadpool|ديدبول.*ولفرين)/i },
    { order: 11, title: "11. Captain America: Brave New World (Sam Wilson)", type: "vod", match: /(brave\s*new\s*world|sam\s*wilson|عالم\s*جديد\s*شجاع|سام\s*ويلسون)/i },
    { order: 12, title: "12. Avengers: Endgame (الجديد)", type: "vod", match: /(endgame|end\s*game|اند\s*جيم|إند\s*جيم|نهاية\s*اللعبة).*(2025|2026|re-?release|extended|جديد)/i },
  ];

  function getBeforeDoomsdayList() {
    const out = [];
    const seenIds = new Set();
    for (const step of BEFORE_DOOMSDAY_STEPS) {
      const source = step.type === "series" ? (state.items.series || []) : (state.items.vod || []);
      const matches = source.filter((x) => {
        const id = `${step.type}_${x.stream_id || x.series_id}`;
        if (seenIds.has(id)) return false;
        const name = String(x.name || x.title || "");
        if (/trailer|اعلان|إعلان/i.test(name)) return false;
        if (!step.match.test(name)) return false;
        if (step.exclude && step.exclude.test(name)) return false;
        return true;
      });
      if (matches.length > 0) {
        // Pick the single best match (prefer Multiverse of Madness for step 8, or Arabic/FHD/1080p)
        matches.sort((a, b) => {
          const na = String(a.name || "");
          const nb = String(b.name || "");
          const score = (n) =>
            (/multiverse\s*of\s*madness/i.test(n) ? 10 : 0) +
            (/^([a-z]{2,4}\s*[-:|]\s*)?(loki|لوكي)(\s*\(?(2021|2023)\)?|\s*(s\d+|season\s*\d+))?$/i.test(n.trim()) ? 15 : 0) +
            (/1080|fhd|hd|مترجم|عربي/i.test(n) ? 2 : 0) -
            (/cam|ts\b/i.test(n) ? 5 : 0);
          return score(nb) - score(na);
        });
        const best = matches[0];
        seenIds.add(`${step.type}_${best.stream_id || best.series_id}`);
        out.push({ ...best, _mode: step.type, _badge: `#${step.order}` });
      }
    }
    return out;
  }

  const PRISON_BREAK_REGEX = /(prison\s*break|بريزون\s*بريك|الهروب\s*من\s*السجن)/i;
  const PRISON_BREAK_GROUPS = [
    { id: "all", label: "⛓️ كل أجزاء Prison Break" },
    { id: "series", label: "📺 المسلسل (المواسم 1–5)" },
    { id: "vod", label: "🎬 أفلام / حلقات خاصة" },
  ];

  function isMarvelItem(item) {
    const name = String(item && (item.name || item.title) || "");
    if (/(project\s*loki|بروجيكت\s*لوكي|بروجكت\s*لوكي)/i.test(name)) return false;
    if (MARVEL_REGEX.test(name)) return true;
    const catList = state.categories.vod || [];
    const cat = catList.find((c) => String(c.category_id) === String(item.category_id));
    return Boolean(cat && /marvel|مارفل/i.test(String(cat.category_name || "")));
  }

  async function loadModeData(mode) {
    state.mode = mode;
    state.selectedCat = "all";
    document.querySelectorAll(".tab-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.mode === mode);
    });

    if (mode === "fav") {
      renderCategories();
      renderItems();
      return;
    }

    if (mode === "marvel" || mode === "prisonbreak") {
      state.selectedCat = mode === "marvel" ? "doomsday" : "all";
      els.itemsGrid.innerHTML =
        mode === "marvel"
          ? `<div class="muted" style="padding:12px;">⏳ جاري جمع أفلام ومسلسلات مارفل...</div>`
          : `<div class="muted" style="padding:12px;">⏳ جاري جمع جميع أجزاء Prison Break...</div>`;
      const tasks = [];
      if (state.categories.vod.length === 0) {
        tasks.push(
          Promise.all([
            apiCall({ action: "get_vod_categories" }).catch(() => []),
            apiCall({ action: "get_vod_streams" }).catch(() => []),
          ]).then(([cats, items]) => {
            state.categories.vod = Array.isArray(cats) ? cats : [];
            state.items.vod = Array.isArray(items) ? items : [];
          })
        );
      }
      if (state.categories.series.length === 0) {
        tasks.push(
          Promise.all([
            apiCall({ action: "get_series_categories" }).catch(() => []),
            apiCall({ action: "get_series" }).catch(() => []),
          ]).then(([cats, items]) => {
            state.categories.series = Array.isArray(cats) ? cats : [];
            state.items.series = Array.isArray(items) ? items : [];
          })
        );
      }
      if (tasks.length > 0) await Promise.all(tasks);
      renderCategories();
      renderItems();
      return;
    }

    if (state.categories[mode].length === 0) {
      els.itemsGrid.innerHTML = `<div class="muted" style="padding:12px;">⏳ جاري تحميل القائمة...</div>`;
      const catAction =
        mode === "live"
          ? "get_live_categories"
          : mode === "vod"
            ? "get_vod_categories"
            : "get_series_categories";
      const streamAction =
        mode === "live"
          ? "get_live_streams"
          : mode === "vod"
            ? "get_vod_streams"
            : "get_series";
      const [cats, items] = await Promise.all([
        apiCall({ action: catAction }).catch(() => []),
        apiCall({ action: streamAction }).catch(() => []),
      ]);
      state.categories[mode] = Array.isArray(cats) ? cats : [];
      state.items[mode] = Array.isArray(items) ? items : [];
    }
    renderCategories();
    renderItems();
  }

  function renderCategories() {
    if (state.mode === "fav") {
      els.categoriesList.innerHTML = `<button class="cat-item active" type="button">⭐ كل المفضلة</button>`;
      els.catCountBadge.textContent = "1";
      return;
    }
    if (state.mode === "marvel") {
      els.catCountBadge.textContent = String(MARVEL_GROUPS.length);
      els.categoriesList.innerHTML = "";
      MARVEL_GROUPS.forEach((g) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `cat-item ${state.selectedCat === g.id ? "active" : ""}`;
        btn.textContent = g.label;
        btn.onclick = () => {
          state.selectedCat = g.id;
          renderCategories();
          renderItems();
        };
        els.categoriesList.appendChild(btn);
      });
      return;
    }
    if (state.mode === "prisonbreak") {
      els.catCountBadge.textContent = String(PRISON_BREAK_GROUPS.length);
      els.categoriesList.innerHTML = "";
      PRISON_BREAK_GROUPS.forEach((g) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `cat-item ${state.selectedCat === g.id ? "active" : ""}`;
        btn.textContent = g.label;
        btn.onclick = () => {
          state.selectedCat = g.id;
          renderCategories();
          renderItems();
        };
        els.categoriesList.appendChild(btn);
      });
      return;
    }
    const cats = state.categories[state.mode] || [];
    els.catCountBadge.textContent = String(cats.length);
    els.categoriesList.innerHTML = "";

    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = `cat-item ${state.selectedCat === "all" ? "active" : ""}`;
    allBtn.textContent = "🌐 الكل";
    allBtn.onclick = () => {
      state.selectedCat = "all";
      renderCategories();
      renderItems();
    };
    els.categoriesList.appendChild(allBtn);

    cats.forEach((c) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `cat-item ${String(state.selectedCat) === String(c.category_id) ? "active" : ""}`;
      btn.textContent = c.category_name;
      btn.onclick = () => {
        state.selectedCat = String(c.category_id);
        renderCategories();
        renderItems();
      };
      els.categoriesList.appendChild(btn);
    });
  }

  function getFilteredItems() {
    const q = state.search.trim().toLowerCase();
    let list;
    if (state.mode === "fav") {
      list = state.favs;
    } else if (state.mode === "marvel") {
      if (state.selectedCat === "doomsday") {
        list = getBeforeDoomsdayList();
      } else if (state.selectedCat === "series") {
        list = (state.items.series || [])
          .filter((x) => MARVEL_REGEX.test(String(x.name || "")))
          .map((x) => ({ ...x, _mode: "series" }));
      } else {
        const grp = MARVEL_GROUPS.find((g) => g.id === state.selectedCat) || MARVEL_GROUPS[0];
        list = (state.items.vod || [])
          .filter((x) => isMarvelItem(x) && grp.test(String(x.name || "")))
          .map((x) => ({ ...x, _mode: "vod" }));
      }
    } else if (state.mode === "prisonbreak") {
      const seriesList =
        state.selectedCat === "vod"
          ? []
          : (state.items.series || [])
              .filter((x) => PRISON_BREAK_REGEX.test(String(x.name || x.title || "")))
              .map((x) => ({ ...x, _mode: "series" }));
      const vodList =
        state.selectedCat === "series"
          ? []
          : (state.items.vod || [])
              .filter((x) => PRISON_BREAK_REGEX.test(String(x.name || x.title || "")))
              .map((x) => ({ ...x, _mode: "vod" }));
      list = [...seriesList, ...vodList];
    } else {
      list = (state.items[state.mode] || []).filter(
        (x) => state.selectedCat === "all" || String(x.category_id) === String(state.selectedCat)
      );
    }
    if (q) {
      list = list.filter((x) => String(x.name || "").toLowerCase().includes(q));
    }
    return list;
  }

  function renderItems() {
    const list = getFilteredItems();
    els.itemsCountBadge.textContent = String(list.length);
    if (els.downloadAllBtn) {
      const canBatch = state.mode === "vod" || state.mode === "marvel" || state.mode === "prisonbreak" || state.mode === "series" || state.mode === "fav";
      els.downloadAllBtn.hidden = !canBatch || list.length === 0;
    }
    els.itemsTitle.textContent =
      state.mode === "live"
        ? "القنوات المباشرة"
        : state.mode === "vod"
          ? "الأفلام"
          : state.mode === "marvel"
            ? "أفلام مارفل (Marvel)"
            : state.mode === "prisonbreak"
              ? "⛓️ Prison Break — جميع الأجزاء"
              : state.mode === "series"
                ? "المسلسلات"
                : "المفضلة";

    const cap = list.slice(0, 300);
    els.itemsGrid.innerHTML = "";
    if (cap.length === 0) {
      els.itemsGrid.innerHTML = `<div class="muted" style="padding:12px;">لا توجد نتائج.</div>`;
      return;
    }

    cap.forEach((item) => {
      const row = document.createElement("div");
      row.style.cssText = "display:flex;align-items:center;gap:4px;";
      const btn = document.createElement("button");
      btn.type = "button";
      const id = item.stream_id || item.series_id;
      const curId = state.currentItem && (state.currentItem.stream_id || state.currentItem.series_id);
      btn.className = `stream-item ${curId && String(curId) === String(id) ? "active" : ""}`;
      btn.style.flex = "1";
      btn.style.minWidth = "0";
      const icon = item.stream_icon || item.cover || "";
      const titleText = item._badge ? `${item._badge} • ${item.name || "Untitled"}` : (item.name || "Untitled");
      btn.innerHTML = `
        ${icon ? `<img class="stream-logo" src="${escapeHtml(icon)}" loading="lazy" onerror="this.style.display='none'" alt="" />` : `<span class="stream-logo" style="display:grid;place-items:center;">📺</span>`}
        <span class="stream-name">${escapeHtml(titleText)}</span>
      `;
      btn.onclick = () => onSelectItem(item);
      row.appendChild(btn);

      const itemMode = item._mode || state.mode;
      if (itemMode === "vod" || itemMode === "episode") {
        const dlBtn = document.createElement("button");
        dlBtn.type = "button";
        dlBtn.className = "item-dl-btn";
        dlBtn.textContent = "⬇️";
        dlBtn.title = "تحميل";
        dlBtn.onclick = (e) => {
          e.stopPropagation();
          downloadItem({ ...item, _mode: itemMode });
        };
        row.appendChild(dlBtn);
      }
      els.itemsGrid.appendChild(row);
    });
  }

  async function onSelectItem(item) {
    const itemType = item._mode || state.mode;
    if (itemType === "series") {
      await openSeriesModal(item);
      return;
    }
    state.currentItem = { ...item, _mode: itemType };
    renderItems();
    playItem(state.currentItem);
  }

  function destroyPlayers() {
    if (state.hls) {
      state.hls.destroy();
      state.hls = null;
    }
    if (state.mpegtsPlayer) {
      state.mpegtsPlayer.destroy();
      state.mpegtsPlayer = null;
    }
    els.video.querySelectorAll("track").forEach((t) => t.remove());
    els.video.removeAttribute("src");
    els.video.load();
    refreshSubtitleSelector();
  }

  function buildStreamUrl(item) {
    const itemType = item._mode || state.mode;
    if (itemType === "vod") {
      const ext = item.container_extension || "mp4";
      return `${state.server}/movie/${state.username}/${state.password}/${item.stream_id}.${ext}`;
    }
    if (itemType === "episode") {
      const ext = item.container_extension || "mp4";
      return `${state.server}/series/${state.username}/${state.password}/${item.id}.${ext}`;
    }
    const fmt = els.formatSelect.value || "m3u8";
    return `${state.server}/live/${state.username}/${state.password}/${item.stream_id}.${fmt}`;
  }

  function playItem(item) {
    destroyPlayers();
    els.playerError.hidden = true;
    els.placeholder.hidden = true;
    els.nowTitle.textContent = item.name || item.title || "بث مباشر";
    els.nowSub.textContent = `${state.server} • ${(item._mode || state.mode).toUpperCase()}`;
    els.retryStreamBtn.disabled = false;
    if (els.copyUrlBtn) els.copyUrlBtn.disabled = false;
    els.favToggleBtn.disabled = false;
    const itemMode = item._mode || state.mode;
    const canDownload = itemMode === "vod" || itemMode === "episode";
    els.downloadBtn.hidden = !canDownload;
    els.formatSelect.hidden = itemMode !== "live";
    syncFavBtn();

    const rawUrl = buildStreamUrl(item);
    const itemType = item._mode || state.mode;
    const useDirectVod = Boolean(
      els.directVodCheck && els.directVodCheck.checked && (itemType === "vod" || itemType === "episode") && location.protocol === "http:" && rawUrl.startsWith("http://")
    );
    const playUrl = useDirectVod ? rawUrl : wrapUrl(rawUrl);
    const fmt = els.formatSelect.value;

    if ((item._mode || state.mode) === "live" && fmt === "m3u8" && window.Hls && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: 20,
        maxMaxBufferLength: 30,
        maxBufferSize: 60 * 1000 * 1000,
        backBufferLength: 15,
        liveSyncDurationCount: 3,
        liveMaxLatencyDurationCount: 8,
        fragLoadingMaxRetry: 6,
        fragLoadingRetryDelay: 500,
        manifestLoadingMaxRetry: 4,
        levelLoadingMaxRetry: 4,
      });
      state.hls = hls;
      let mediaRecoverCount = 0;
      hls.loadSource(playUrl);
      hls.attachMedia(els.video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => els.video.play().catch(() => { }));
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          hls.startLoad();
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoverCount < 3) {
          mediaRecoverCount++;
          hls.recoverMediaError();
        } else {
          els.playerError.textContent = "⚠️ تعذر تشغيل البث بصيغة HLS — جرب التبديل إلى MPEG-TS (.ts) أو أعد المحاولة.";
          els.playerError.hidden = false;
        }
      });
    } else if ((item._mode || state.mode) === "live" && fmt === "ts" && window.mpegts && mpegts.getFeatureList().mseLivePlayback) {
      const player = mpegts.createPlayer(
        { type: "mpegts", isLive: true, url: playUrl },
        {
          enableWorker: true,
          enableStashBuffer: true,
          stashInitialSize: 512,
          liveBufferLatencyChasing: false,
          autoCleanupSourceBuffer: true,
          autoCleanupMaxBackwardDuration: 20,
          autoCleanupMinBackwardDuration: 10,
        }
      );
      state.mpegtsPlayer = player;
      player.attachMediaElement(els.video);
      player.load();
      player.play().catch(() => { });
    } else {
      els.video.onerror = null;
      els.video.src = playUrl;

      // Resume playback from saved position for VOD / Episodes
      const progKey = getProgressKey(item);
      const saved = progKey ? state.progress[progKey] : null;
      if (saved && saved.time > 10) {
        const onMeta = () => {
          els.video.removeEventListener("loadedmetadata", onMeta);
          const dur = els.video.duration;
          if (!Number.isFinite(dur) || saved.time < dur - 15) {
            els.video.currentTime = saved.time;
            els.nowSub.textContent = `▶ استكمال من ${fmtTime(saved.time)}`;
          }
        };
        els.video.addEventListener("loadedmetadata", onMeta);
      } else if (progKey) {
        const onFreshMeta = () => {
          els.video.removeEventListener("loadedmetadata", onFreshMeta);
          const dur = els.video.duration;
          if (Number.isFinite(dur) && dur > 240 && (els.video.currentTime || 0) < 15) {
            els.video.currentTime = 85;
            introSkippedForSrc = els.video.currentSrc || els.video.src || "1";
          }
        };
        els.video.addEventListener("loadedmetadata", onFreshMeta);
      }

      els.video.play().catch(() => { });
      autoLoadSubtitles(item);
    }
  }

  function cleanTitleForSubSearch(rawName) {
    return String(rawName || "")
      .replace(/^#\d+\s*•\s*/, "")
      .replace(/\s*—\s*.*$/, "")
      .replace(/\[[^\]]*\]|\([^)]*\)/g, " ")
      .replace(/\b(4k|2160p|1080p|720p|480p|fhd|hd|uhd|web-?dl|webrip|bluray|hdtv|x264|x265|hevc|ar|en|multi|sub|dub|مترجم|مدبلج)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  async function fetchAndAttachSubtitle(subUrl, label, srclang, activate = false) {
    try {
      const res = await fetch(`/proxy?url=${encodeURIComponent(subUrl)}`);
      if (!res.ok) return false;
      let text = await res.text();
      if (!text || text.length < 20) return false;
      if (!text.trim().startsWith("WEBVTT")) text = srtToVtt(text);
      const blob = new Blob([text], { type: "text/vtt;charset=utf-8" });
      const blobUrl = URL.createObjectURL(blob);
      const trackEl = document.createElement("track");
      trackEl.kind = "subtitles";
      trackEl.label = label;
      trackEl.srclang = srclang;
      trackEl.src = blobUrl;
      if (activate) trackEl.default = true;
      els.video.appendChild(trackEl);
      setTimeout(() => {
        const tracks = Array.from(els.video.textTracks || []);
        if (activate && tracks.length > 0) {
          setActiveSubtitleTrack(String(tracks.length - 1));
        }
        refreshSubtitleSelector();
      }, 60);
      return true;
    } catch {
      return false;
    }
  }

  async function autoLoadSubtitles(item) {
    if (!item || !location.protocol.startsWith("http")) return;
    const itemType = item._mode || state.mode;
    if (itemType !== "vod" && itemType !== "episode") return;
    const q = cleanTitleForSubSearch(item.name || item.title);
    if (!q) return;
    try {
      const params = new URLSearchParams({
        q,
        type: itemType === "episode" ? "series" : "movie",
      });
      if (itemType === "episode") {
        params.set("season", String(item.season || 1));
        params.set("episode", String(item.episode_num || 1));
      }
      const res = await fetch(`/auto-subs?${params.toString()}`);
      if (!res.ok) return;
      const data = await res.json();
      if (!data || !data.ok) return;
      if (state.currentItem !== item) return;
      if (data.eng && data.eng[0]) {
        await fetchAndAttachSubtitle(data.eng[0].url, "English (Auto)", "en", true);
      }
      if (data.ara && data.ara[0] && state.currentItem === item) {
        await fetchAndAttachSubtitle(data.ara[0].url, "عربي (Auto)", "ar", !(data.eng && data.eng[0]));
      }
    } catch {}
  }

  function getProgressKey(item) {
    if (!item) return null;
    const mode = item._mode || state.mode;
    if (mode === "vod" && item.stream_id) return `vod_${item.stream_id}`;
    if (mode === "episode" && item.id) return `ep_${item.id}`;
    return null;
  }

  function saveCurrentProgress(force = false) {
    const key = getProgressKey(state.currentItem);
    if (!key) return;
    const now = Date.now();
    if (!force && now - state.lastSavedAt < 4000) return;
    const cur = els.video.currentTime || 0;
    const dur = els.video.duration || 0;
    if (cur < 5) return;
    state.lastSavedAt = now;
    if (Number.isFinite(dur) && dur > 0 && cur >= dur - 15) {
      delete state.progress[key];
    } else {
      state.progress[key] = { time: Math.floor(cur), duration: Math.floor(dur || 0), updatedAt: now };
    }
    saveJson(PROGRESS_KEY, state.progress);
  }

  async function openSeriesModal(series) {
    els.modalTitle.textContent = series.name || "حلقات المسلسل";
    els.modalBody.innerHTML = `<div class="muted">⏳ جاري تحميل الحلقات...</div>`;
    els.modalBackdrop.hidden = false;
    try {
      const data = await apiCall({ action: "get_series_info", series_id: series.series_id });
      const seasons = data.episodes || {};
      const keys = Object.keys(seasons);
      if (keys.length === 0) {
        els.modalBody.innerHTML = `<div class="muted">لا توجد حلقات متاحة.</div>`;
        return;
      }
      els.modalBody.innerHTML = "";
      keys.forEach((sNum) => {
        const seasonEps = seasons[sNum] || [];
        const headRow = document.createElement("div");
        headRow.style.cssText = "display:flex;justify-content:space-between;align-items:center;margin:8px 0 4px;";
        const heading = document.createElement("h4");
        heading.style.margin = "0";
        heading.textContent = `الموسم ${sNum} (${seasonEps.length})`;
        const dlSeasonBtn = document.createElement("button");
        dlSeasonBtn.type = "button";
        dlSeasonBtn.className = "btn primary";
        dlSeasonBtn.style.cssText = "padding:4px 10px;font-size:0.78rem;";
        dlSeasonBtn.textContent = "⬇️ تحميل الموسم كله";
        dlSeasonBtn.onclick = () => {
          const epItems = seasonEps.map((ep) => ({
            ...ep,
            name: `${series.name} - S${sNum}E${ep.episode_num || ""} ${ep.title || ""}`.trim(),
            _mode: "episode",
          }));
          batchDownloadItems(epItems);
        };
        headRow.appendChild(heading);
        headRow.appendChild(dlSeasonBtn);
        els.modalBody.appendChild(headRow);

        seasonEps.forEach((ep) => {
          const row = document.createElement("div");
          row.style.cssText = "display:flex;gap:6px;align-items:center;";
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "stream-item";
          btn.style.flex = "1";
          btn.textContent = `▶ ${ep.title || `الحلقة ${ep.episode_num}`}`;
          btn.onclick = () => {
            els.modalBackdrop.hidden = true;
            state.currentItem = { ...ep, name: `${series.name} — ${ep.title || `E${ep.episode_num}`}`, _mode: "episode" };
            playItem(state.currentItem);
          };
          const dlBtn = document.createElement("button");
          dlBtn.type = "button";
          dlBtn.className = "btn ghost";
          dlBtn.textContent = "⬇️";
          dlBtn.title = "تحميل الحلقة";
          dlBtn.onclick = () => {
            downloadItem({ ...ep, name: `${series.name} - ${ep.title || `E${ep.episode_num}`}`, _mode: "episode" });
          };
          row.appendChild(btn);
          row.appendChild(dlBtn);
          els.modalBody.appendChild(row);
        });
      });
    } catch (err) {
      els.modalBody.innerHTML = `<div class="error-box">فشل تحميل الحلقات: ${escapeHtml(err.message)}</div>`;
    }
  }

  function downloadItem(item) {
    if (!item) return;
    const itemType = item._mode || state.mode;
    if (itemType !== "vod" && itemType !== "episode") return;
    const ext = item.container_extension || "mp4";
    const baseName = String(item.name || item.title || "movie")
      .replace(/[\\/:*?"<>|]+/g, "_")
      .trim();
    const filename = baseName.toLowerCase().endsWith(`.${ext.toLowerCase()}`)
      ? baseName
      : `${baseName}.${ext}`;
    const rawUrl = buildStreamUrl(item);
    const dlUrl = state.useProxy && location.protocol.startsWith("http")
      ? `/proxy?url=${encodeURIComponent(rawUrl)}&download=1&filename=${encodeURIComponent(filename)}`
      : rawUrl;
    const a = document.createElement("a");
    a.href = dlUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  let batchAbortCtrl = null;

  function stopBatchDownload() {
    if (batchAbortCtrl) {
      batchAbortCtrl.abort();
      batchAbortCtrl = null;
    }
    if (els.downloadAllBtn) {
      els.downloadAllBtn.textContent = "⬇️ تحميل الكل";
    }
  }

  async function batchDownloadItems(items) {
    stopBatchDownload();
    const playable = (items || []).filter((x) => {
      const m = x._mode || state.mode;
      return (m === "vod" || m === "episode") && (x.stream_id || x.id);
    });
    if (playable.length === 0) return;

    // Ask user to pick ONE folder for the whole batch
    let chosenDir = "";
    try {
      if (els.nowSub) els.nowSub.textContent = "📁 اختر مجلد الحفظ لجميع الملفات...";
      const pick = await fetch("/pick-folder").then((r) => r.json());
      if (!pick || pick.cancelled || !pick.dir) {
        if (els.nowSub) els.nowSub.textContent = "تم إلغاء التحميل.";
        return;
      }
      chosenDir = pick.dir;
    } catch (_) {
      return;
    }

    // Free the active Xtream connection before downloading
    destroyPlayers();

    let alreadyDownloaded = new Set();
    try {
      const dlInfo = await fetch(`/downloaded-list?dir=${encodeURIComponent(chosenDir)}`).then((r) => r.json());
      if (dlInfo && Array.isArray(dlInfo.files)) {
        alreadyDownloaded = new Set(dlInfo.files);
      }
    } catch (_) {}

    const remaining = playable.filter((it) => {
      const ext = it.container_extension || "mp4";
      const safeName = String(it.name || it.title || "video").replace(/[<>:"/\\|?*]+/g, "_");
      return !alreadyDownloaded.has(`${safeName}.${ext}`);
    });
    const skippedCount = playable.length - remaining.length;
    if (remaining.length === 0) {
      if (els.nowSub) {
        els.nowSub.textContent = `✅ كل الملفات (${playable.length}) محمّلة بالفعل في ${chosenDir}!`;
      }
      return;
    }

    const ctrl = new AbortController();
    batchAbortCtrl = ctrl;
    let doneCount = 0;
    let failCount = 0;
    let currentName = "";

    const statusTimer = setInterval(async () => {
      if (ctrl.signal.aborted || batchAbortCtrl !== ctrl) return;
      try {
        const st = await fetch("/download-status").then((r) => r.json());
        if (ctrl.signal.aborted || batchAbortCtrl !== ctrl) return;
        const sizeTxt =
          st.totalMb > 0
            ? `${st.mb} / ${st.totalMb} MB (${st.pct}%)`
            : `${st.mb || 0} MB`;
        if (els.downloadAllBtn) {
          els.downloadAllBtn.textContent = `⏹️ (${doneCount}/${remaining.length}) ${st.totalMb > 0 ? st.pct + "%" : st.mb + "MB"}`;
        }
        if (els.nowSub && st.active) {
          els.nowSub.textContent = `⬇️ (${doneCount + 1}/${remaining.length}) ${currentName}: ${sizeTxt} [تم تخطي ${skippedCount} محمّل]`;
        }
      } catch (_) {}
    }, 1000);

    if (els.downloadAllBtn) {
      els.downloadAllBtn.textContent = `⏹️ إيقاف (0/${remaining.length})`;
    }
    if (els.nowSub) {
      els.nowSub.textContent = `⬇️ متبقي ${remaining.length} من ${playable.length} في ${chosenDir} (تم تخطي ${skippedCount} محمّلة)...`;
    }

    for (const it of remaining) {
      if (ctrl.signal.aborted) break;
      const rawUrl = buildStreamUrl(it);
      const ext = it.container_extension || "mp4";
      const safeName = String(it.name || it.title || "video").replace(/[<>:"/\\|?*]+/g, "_");
      const filename = `${safeName}.${ext}`;
      currentName = safeName;
      if (els.nowSub && !ctrl.signal.aborted) {
        els.nowSub.textContent = `⬇️ جاري تنزيل (${doneCount + 1}/${remaining.length}): ${safeName}`;
      }
      try {
        const resp = await fetch(
          `/save-download?url=${encodeURIComponent(rawUrl)}&filename=${encodeURIComponent(filename)}&dir=${encodeURIComponent(chosenDir)}`,
          { signal: ctrl.signal }
        );
        const data = await resp.json().catch(() => ({ ok: false }));
        if (!resp.ok || !data.ok) {
          failCount += 1;
          if (els.nowSub && !ctrl.signal.aborted) {
            els.nowSub.textContent = `⚠️ تعذر تنزيل ${safeName} (${data.error || resp.status}) — جاري التالي...`;
          }
        }
      } catch (err) {
        if (err && err.name === "AbortError") break;
        failCount += 1;
      }
      doneCount += 1;
      if (els.downloadAllBtn && !ctrl.signal.aborted) {
        els.downloadAllBtn.textContent = `⏹️ إيقاف (${doneCount}/${remaining.length})`;
      }
    }

    clearInterval(statusTimer);

    if (batchAbortCtrl === ctrl) {
      batchAbortCtrl = null;
      if (els.downloadAllBtn) {
        els.downloadAllBtn.textContent = "⬇️ تحميل الكل";
      }
      if (els.nowSub && !ctrl.signal.aborted) {
        const okCount = doneCount - failCount;
        els.nowSub.textContent = failCount > 0
          ? `✅ تم تنزيل ${okCount} ملف في ${chosenDir} (وفشل ${failCount})`
          : `✅ تم تنزيل ${okCount} ملف في مجلد ${chosenDir}!`;
      }
    }
  }

  function exportAllMediaM3U(items) {
    const lines = ["#EXTM3U"];
    (items || []).forEach((it) => {
      const m = it._mode || state.mode;
      if (m !== "vod" && m !== "episode") return;
      const name = String(it.name || it.title || "Movie").replace(/[\r\n]+/g, " ");
      lines.push(`#EXTINF:-1,${name}`);
      lines.push(buildStreamUrl(it));
    });
    const blob = new Blob([lines.join("\n")], { type: "audio/x-mpegurl;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `osta-iptv-${state.mode}.m3u`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function openDownloadAllModal() {
    els.modalTitle.textContent = "⬇️ تحميل جميع الأفلام";
    els.modalBody.innerHTML = `<div class="muted">⏳ جاري تجهيز كل أفلام السيرفر...</div>`;
    els.modalBackdrop.hidden = false;

    if (state.items.vod.length === 0) {
      const items = await apiCall({ action: "get_vod_streams" }).catch(() => []);
      state.items.vod = Array.isArray(items) ? items : [];
    }

    const allVod = (state.items.vod || []).map((x) => ({ ...x, _mode: "vod" }));
    const list = getFilteredItems();
    const currentDl = list.filter((x) => {
      const m = x._mode || state.mode;
      return m === "vod" || m === "episode";
    });

    els.modalBody.innerHTML = `
      <p class="muted" style="margin-top:0;">إجمالي الأفلام على السيرفر بالكامل: <strong>${allVod.length}</strong> فيلم.</p>
      <button id="batchDlServerBtn" class="btn primary" type="button" ${allVod.length === 0 ? "disabled" : ""}>
        ⬇️ تحميل جميع أفلام السيرفر بالكامل (${allVod.length} فيلم)
      </button>
      <button id="batchDlNowBtn" class="btn ghost" type="button" ${currentDl.length === 0 ? "disabled" : ""}>
        ⬇️ تحميل القائمة الحالية فقط (${currentDl.length})
      </button>
      <button id="exportM3uNowBtn" class="btn ghost" type="button" ${allVod.length === 0 ? "disabled" : ""}>
        📄 تصدير جميع أفلام السيرفر كملف M3U (لـ VLC / IDM)
      </button>
    `;
    const sBtn = document.getElementById("batchDlServerBtn");
    const bBtn = document.getElementById("batchDlNowBtn");
    const mBtn = document.getElementById("exportM3uNowBtn");
    if (sBtn) {
      sBtn.onclick = () => {
        els.modalBackdrop.hidden = true;
        batchDownloadItems(allVod);
      };
    }
    if (bBtn) {
      bBtn.onclick = () => {
        els.modalBackdrop.hidden = true;
        batchDownloadItems(currentDl);
      };
    }
    if (mBtn) {
      mBtn.onclick = () => {
        els.modalBackdrop.hidden = true;
        exportAllMediaM3U(allVod);
      };
    }
  }

  function syncFavBtn() {
    if (!state.currentItem) return;
    const id = String(state.currentItem.stream_id || state.currentItem.series_id || state.currentItem.id);
    const exists = state.favs.some((f) => String(f.stream_id || f.series_id || f.id) === id);
    els.favToggleBtn.textContent = exists ? "★ في المفضلة" : "☆ أضف للمفضلة";
  }

  function toggleFav() {
    if (!state.currentItem) return;
    const id = String(state.currentItem.stream_id || state.currentItem.series_id || state.currentItem.id);
    const idx = state.favs.findIndex((f) => String(f.stream_id || f.series_id || f.id) === id);
    if (idx >= 0) state.favs.splice(idx, 1);
    else state.favs.unshift(state.currentItem);
    saveJson(FAVS_KEY, state.favs);
    syncFavBtn();
    if (state.mode === "fav") renderItems();
  }

  function showAccountInfo() {
    const u = state.userInfo || {};
    const exp = u.exp_date ? new Date(Number(u.exp_date) * 1000).toLocaleDateString("ar-EG") : "غير محدد";
    els.modalTitle.textContent = "معلومات الاشتراك";
    els.modalBody.innerHTML = `
      <div><strong>اسم المستخدم:</strong> ${escapeHtml(u.username || state.username)}</div>
      <div><strong>الحالة:</strong> ${escapeHtml(u.status || "Active")}</div>
      <div><strong>تاريخ الانتهاء:</strong> ${escapeHtml(exp)}</div>
      <div><strong>الاتصالات المتاحة:</strong> ${escapeHtml(u.max_connections || "1")}</div>
      <div><strong>السيرفر:</strong> <span dir="ltr">${escapeHtml(state.server)}</span></div>
    `;
    els.modalBackdrop.hidden = false;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // Event bindings
  els.loginForm.addEventListener("submit", handleLogin);
  document.querySelectorAll(".tab-btn").forEach((b) => {
    b.addEventListener("click", () => loadModeData(b.dataset.mode));
  });
  els.searchInput.addEventListener("input", () => {
    state.search = els.searchInput.value;
    renderItems();
  });
  els.formatSelect.addEventListener("change", () => {
    if (state.currentItem && state.currentItem._mode === "live") playItem(state.currentItem);
  });
  if (els.directVodCheck) {
    els.directVodCheck.addEventListener("change", () => {
      if (state.currentItem && (state.currentItem._mode === "vod" || state.currentItem._mode === "episode")) {
        saveCurrentProgress(true);
        playItem(state.currentItem);
      }
    });
  }
  els.retryStreamBtn.addEventListener("click", () => {
    if (state.currentItem) playItem(state.currentItem);
  });
  els.downloadBtn.addEventListener("click", () => {
    if (state.currentItem) downloadItem(state.currentItem);
  });
  if (els.downloadAllBtn) {
    els.downloadAllBtn.addEventListener("click", () => {
      if (batchTimerIds.length > 0) {
        stopBatchDownload();
        return;
      }
      openDownloadAllModal();
    });
  }
  if (els.copyUrlBtn) {
    els.copyUrlBtn.addEventListener("click", () => {
      if (!state.currentItem) return;
      const rawUrl = buildStreamUrl(state.currentItem);
      navigator.clipboard?.writeText(rawUrl).catch(() => {});
      const old = els.copyUrlBtn.textContent;
      els.copyUrlBtn.textContent = "✅ تم النسخ (VLC)";
      setTimeout(() => { els.copyUrlBtn.textContent = old; }, 1800);
    });
  }
  els.favToggleBtn.addEventListener("click", toggleFav);
  els.accountInfoBtn.addEventListener("click", showAccountInfo);
  els.modalCloseBtn.addEventListener("click", () => { els.modalBackdrop.hidden = true; });
  els.modalBackdrop.addEventListener("click", (e) => {
    if (e.target === els.modalBackdrop) els.modalBackdrop.hidden = true;
  });
  els.logoutBtn.addEventListener("click", () => {
    destroyPlayers();
    els.appView.hidden = true;
    els.loginView.hidden = false;
  });

  // Custom Auto-Hiding Video Controls (hide immediately when mouse moves up)
  let idleCursorTimer = null;

  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "00:00";
    const s = Math.floor(sec);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(rem)}` : `${pad(m)}:${pad(rem)}`;
  }

  function showControls(show) {
    if (!els.videoBox) return;
    els.videoBox.classList.toggle("show-controls", Boolean(show));
  }

  function handleVideoMouseMove(e) {
    if (!els.videoBox) return;
    els.videoBox.classList.remove("hide-cursor");
    clearTimeout(idleCursorTimer);
    const rect = els.videoBox.getBoundingClientRect();
    const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
    // Show controls only when pointer is in the bottom 22% of the player (or paused)
    const inBottomZone = relY >= 0.78 || els.video.paused;
    showControls(inBottomZone);
    idleCursorTimer = setTimeout(() => {
      if (!els.video.paused) {
        showControls(false);
        els.videoBox.classList.add("hide-cursor");
      }
    }, 1800);
  }

  els.videoBox.addEventListener("mousemove", handleVideoMouseMove);
  els.videoBox.addEventListener("mouseleave", () => {
    clearTimeout(idleCursorTimer);
    els.videoBox.classList.remove("hide-cursor");
    if (!els.video.paused) showControls(false);
  });
  els.videoBox.addEventListener("touchstart", () => {
    showControls(true);
    clearTimeout(idleCursorTimer);
    idleCursorTimer = setTimeout(() => {
      if (!els.video.paused) showControls(false);
    }, 3000);
  }, { passive: true });

  els.video.addEventListener("click", () => {
    if (els.video.paused) els.video.play().catch(() => { });
    else els.video.pause();
  });
  els.video.addEventListener("dblclick", () => els.fsCtrlBtn.click());
  els.video.addEventListener("waiting", () => {
    if (els.nowSub && state.currentItem) els.nowSub.textContent = "⏳ جاري التحميل...";
  });
  els.video.addEventListener("playing", () => {
    if (els.nowSub && state.currentItem) {
      els.nowSub.textContent = `${state.server} • ${(state.currentItem._mode || state.mode).toUpperCase()}`;
    }
  });
  els.video.addEventListener("play", () => {
    els.playPauseBtn.textContent = "⏸";
    showControls(false);
  });
  els.video.addEventListener("pause", () => {
    els.playPauseBtn.textContent = "▶";
    showControls(true);
    saveCurrentProgress(true);
  });
  els.video.addEventListener("ended", () => {
    const key = getProgressKey(state.currentItem);
    if (key && state.progress[key]) {
      delete state.progress[key];
      saveJson(PROGRESS_KEY, state.progress);
    }
  });
  window.addEventListener("pagehide", () => saveCurrentProgress(true));
  els.video.addEventListener("timeupdate", () => {
    const dur = els.video.duration;
    const cur = els.video.currentTime || 0;
    saveCurrentProgress(false);
    if (Number.isFinite(dur) && dur > 0) {
      els.seekBar.value = String((cur / dur) * 100);
      els.timeLabel.textContent = `${fmtTime(cur)} / ${fmtTime(dur)}`;
      if (els.skipIntroBtn) {
        const srcKey = els.video.currentSrc || els.video.src || "1";
        const shouldShow = dur > 180 && cur < 300 && introSkippedForSrc !== srcKey;
        if (els.skipIntroBtn.hidden === shouldShow) els.skipIntroBtn.hidden = !shouldShow;
      }
    } else {
      els.timeLabel.textContent = `${fmtTime(cur)} / LIVE`;
      if (els.skipIntroBtn && !els.skipIntroBtn.hidden) els.skipIntroBtn.hidden = true;
    }
  });
  els.playPauseBtn.addEventListener("click", () => {
    if (els.video.paused) els.video.play().catch(() => { });
    else els.video.pause();
  });
  els.back10Btn.addEventListener("click", () => {
    els.video.currentTime = Math.max(0, (els.video.currentTime || 0) - 10);
  });
  let introSkippedForSrc = "";
  function doSkipIntro() {
    const dur = els.video.duration;
    const cur = els.video.currentTime || 0;
    if (!Number.isFinite(dur) || dur <= 0) return;
    els.video.currentTime = Math.min(Math.max(0, dur - 2), cur + 85);
    introSkippedForSrc = els.video.currentSrc || els.video.src || "1";
    if (els.skipIntroBtn) els.skipIntroBtn.hidden = true;
  }
  if (els.skipIntroBtn) els.skipIntroBtn.addEventListener("click", doSkipIntro);
  if (els.skipIntroBarBtn) els.skipIntroBarBtn.addEventListener("click", doSkipIntro);
  let subOffsetSec = 0;

  function updateSubOffsetBadge() {
    if (els.subOffsetBadge) {
      const sign = subOffsetSec > 0 ? "+" : "";
      els.subOffsetBadge.textContent = `${sign}${subOffsetSec.toFixed(1)}s`;
    }
  }

  function shiftSubtitleTrackCues(track, deltaSec) {
    if (!track || !track.cues || !deltaSec) return;
    for (let i = 0; i < track.cues.length; i++) {
      const cue = track.cues[i];
      cue.startTime = Math.max(0, cue.startTime + deltaSec);
      cue.endTime = Math.max(cue.startTime + 0.1, cue.endTime + deltaSec);
    }
  }

  function shiftAllSubtitles(deltaSec) {
    subOffsetSec = Number((subOffsetSec + deltaSec).toFixed(2));
    updateSubOffsetBadge();
    const tracks = Array.from(els.video.textTracks || []);
    tracks.forEach((tr) => shiftSubtitleTrackCues(tr, deltaSec));
  }

  if (els.subEarlierBtn) {
    els.subEarlierBtn.addEventListener("click", () => shiftAllSubtitles(-0.5));
  }
  if (els.subLaterBtn) {
    els.subLaterBtn.addEventListener("click", () => shiftAllSubtitles(0.5));
  }

  els.video.addEventListener("loadedmetadata", () => {
    introSkippedForSrc = "";
    subOffsetSec = 0;
    updateSubOffsetBadge();
  });

  els.fwd10Btn.addEventListener("click", () => {
    els.video.currentTime = (els.video.currentTime || 0) + 10;
  });
  els.seekBar.addEventListener("input", () => {
    const dur = els.video.duration;
    if (Number.isFinite(dur) && dur > 0) {
      els.video.currentTime = (parseFloat(els.seekBar.value) / 100) * dur;
    }
  });
  els.volSlider.addEventListener("input", () => {
    els.video.volume = parseFloat(els.volSlider.value);
    els.video.muted = els.video.volume === 0;
    els.muteCtrlBtn.textContent = els.video.muted ? "🔇" : "🔊";
  });
  els.muteCtrlBtn.addEventListener("click", () => {
    els.video.muted = !els.video.muted;
    els.muteCtrlBtn.textContent = els.video.muted ? "🔇" : "🔊";
  });
  els.fsCtrlBtn.addEventListener("click", () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => { });
    } else {
      els.videoBox.requestFullscreen().catch(() => { });
    }
  });

  function srtToVtt(srtText) {
    const clean = String(srtText || "").replace(/\r+/g, "").trim();
    const body = clean
      .replace(/^\d+\s*\n/gm, "")
      .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
    return `WEBVTT\n\n${body}\n`;
  }

  function refreshSubtitleSelector() {
    if (!els.subLangSelect) return;
    const tracks = Array.from(els.video.textTracks || []);
    const prev = els.subLangSelect.value;
    els.subLangSelect.innerHTML = `<option value="off">كابشن: مغلق</option>`;
    tracks.forEach((tr, idx) => {
      const opt = document.createElement("option");
      opt.value = String(idx);
      const langTag = tr.language ? ` (${tr.language.toUpperCase()})` : "";
      opt.textContent = `💬 ${tr.label || `Track ${idx + 1}`}${langTag}`;
      els.subLangSelect.appendChild(opt);
    });
    if (prev !== "off" && tracks[Number(prev)]) {
      els.subLangSelect.value = prev;
    } else {
      const activeIdx = tracks.findIndex((t) => t.mode === "showing");
      els.subLangSelect.value = activeIdx >= 0 ? String(activeIdx) : "off";
    }
  }

  function setActiveSubtitleTrack(val) {
    const tracks = Array.from(els.video.textTracks || []);
    tracks.forEach((tr, idx) => {
      tr.mode = val !== "off" && String(idx) === String(val) ? "showing" : "disabled";
    });
  }

  function addSubtitleFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let text = String(reader.result || "");
      if (!text.trim().startsWith("WEBVTT")) {
        text = srtToVtt(text);
      }
      const blob = new Blob([text], { type: "text/vtt;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const isAr = /[\u0600-\u06FF]/.test(text);
      const trackEl = document.createElement("track");
      trackEl.kind = "subtitles";
      trackEl.label = isAr ? "عربي (ملف)" : "English (File)";
      trackEl.srclang = isAr ? "ar" : "en";
      trackEl.src = url;
      trackEl.default = true;
      els.video.appendChild(trackEl);
      setTimeout(() => {
        const tracks = Array.from(els.video.textTracks || []);
        const newIdx = tracks.length - 1;
        setActiveSubtitleTrack(String(newIdx));
        refreshSubtitleSelector();
      }, 60);
    };
    reader.readAsText(file, "utf-8");
  }

  if (els.loadSubBtn && els.subFileInput) {
    els.loadSubBtn.addEventListener("click", () => els.subFileInput.click());
  }
  if (els.subMenuBtn && els.subFileInput) {
    els.subMenuBtn.addEventListener("click", () => {
      const tracks = Array.from(els.video.textTracks || []);
      if (tracks.length === 0) {
        els.subFileInput.click();
      } else {
        const cur = els.subLangSelect.value;
        const next = cur === "off" ? "0" : String((Number(cur) + 1) >= tracks.length ? "off" : Number(cur) + 1);
        els.subLangSelect.value = next;
        setActiveSubtitleTrack(next);
      }
    });
  }
  if (els.subFileInput) {
    els.subFileInput.addEventListener("change", () => {
      if (els.subFileInput.files && els.subFileInput.files[0]) {
        addSubtitleFile(els.subFileInput.files[0]);
        els.subFileInput.value = "";
      }
    });
  }
  if (els.subLangSelect) {
    els.subLangSelect.addEventListener("change", () => {
      setActiveSubtitleTrack(els.subLangSelect.value);
    });
  }
  if (els.video.textTracks) {
    els.video.textTracks.addEventListener("addtrack", refreshSubtitleSelector);
  }

  // Recognize currently playing song / melody from video audio
  const recognizeSongBtn = document.getElementById("recognizeSongBtn");
  const songResultBox = document.getElementById("songResultBox");

  function showSongBox(html) {
    if (!songResultBox) return;
    songResultBox.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:start;gap:8px;">
      <div style="flex:1;">${html}</div>
      <button type="button" onclick="this.closest('#songResultBox').hidden=true" style="background:none;border:none;color:#94a3b8;font-size:1rem;cursor:pointer;padding:0;">✕</button>
    </div>`;
    songResultBox.hidden = false;
  }

  if (recognizeSongBtn) {
    recognizeSongBtn.addEventListener("click", async () => {
      if (!els.video || !els.video.src || els.video.paused) {
        showSongBox("⚠️ شغّل الفيديو أو المسلسل الأول عشان أقدر أسمع الصوت!");
        return;
      }
      const captureFn = els.video.captureStream || els.video.mozCaptureStream;
      if (typeof captureFn !== "function" || typeof window.MediaRecorder !== "function") {
        showSongBox("❌ المتصفح مش بيدعم التقاط الصوت من الفيديو.");
        return;
      }

      let audioStream;
      try {
        const fullStream = captureFn.call(els.video);
        const audioTracks = fullStream.getAudioTracks();
        if (!audioTracks || audioTracks.length === 0) {
          showSongBox("⚠️ مفيش صوت طالع من الفيديو حالياً (تأكد إن الصوت مش مكتوم).");
          return;
        }
        audioStream = new MediaStream(audioTracks);
      } catch (err) {
        showSongBox(`⚠️ تعذر الوصول لصوت الفيديو (جرب تشيل علامة '⚡ مباشر' لو متفعلة).`);
        return;
      }

      recognizeSongBtn.disabled = true;
      let secLeft = 6;
      showSongBox(`🎧 جاري الاستماع للأغنية / اللحن... (${secLeft}ث)`);
      const cdTimer = setInterval(() => {
        secLeft -= 1;
        if (secLeft > 0) showSongBox(`🎧 جاري الاستماع للأغنية / اللحن... (${secLeft}ث)`);
      }, 1000);

      try {
        const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : "audio/webm";
        const recorder = new MediaRecorder(audioStream, { mimeType });
        const chunks = [];
        recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };

        const blob = await new Promise((resolve) => {
          recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
          recorder.start();
          setTimeout(() => { if (recorder.state === "recording") recorder.stop(); }, 6000);
        });
        clearInterval(cdTimer);

        showSongBox("🔍 جاري البحث عن اسم الأغنية...");
        const b64 = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            const res = String(reader.result || "");
            resolve(res.includes(",") ? res.split(",")[1] : res);
          };
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });

        const resp = await fetch("/recognize-song", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ audioBase64: b64 }),
        });
        const data = await resp.json();
        const showTitle = (els.nowPlayingTitle && els.nowPlayingTitle.textContent) || "";
        const ytSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(showTitle + " soundtrack")}`;

        if (data && data.ok && data.result) {
          const r = data.result;
          const ytTrackUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent((r.artist || "") + " " + (r.title || ""))}`;
          showSongBox(
            `<div style="font-weight:800;color:#4ade80;margin-bottom:4px;">🎵 ${r.title || "أغنية معروفة"}</div>
             <div style="color:#cbd5e1;margin-bottom:6px;">👤 ${r.artist || "غير معروف"}${r.album ? " • " + r.album : ""}</div>
             <a href="${r.song_link || ytTrackUrl}" target="_blank" rel="noopener" style="color:#38bdf8;text-decoration:underline;font-weight:700;">▶ فتح الأغنية على يوتيوب / سبوتيفاي</a>`
          );
        } else {
          showSongBox(
            `<div style="font-weight:700;color:#fbbf24;margin-bottom:4px;">لم يتم التعرف تلقائياً على المقطع</div>
             <div style="font-size:0.78rem;color:#94a3b8;margin-bottom:6px;">(${data && data.error ? data.error : "الموسيقى التصويرية الهادئة ساعات مبتبقاش متسجلة"})</div>
             <a href="${ytSearchUrl}" target="_blank" rel="noopener" style="color:#38bdf8;text-decoration:underline;font-weight:700;">🔍 ابحث عن موسيقى "${showTitle}" على يوتيوب</a>`
          );
        }
      } catch (err) {
        clearInterval(cdTimer);
        showSongBox(`❌ حصل خطأ: ${err.message}`);
      } finally {
        recognizeSongBtn.disabled = false;
      }
    });
  }

  renderSavedProfiles();
})();
