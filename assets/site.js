(() => {
  const page = document.documentElement;
  const header = document.querySelector(".site-header");
  const navigation = document.getElementById("site-navigation");
  const menuToggle = document.querySelector("[data-menu-toggle]");
  const mobile = window.matchMedia("(max-width: 760px)");
  const cover = document.getElementById("about");
  const coverCanvas = document.querySelector("[data-torus-cover]");
  const assetBase = document.currentScript?.src;
  const languageToggle = document.querySelector("[data-language-toggle]");
  const music = document.querySelector("[data-background-music]");
  const musicToggle = document.querySelector("[data-music-toggle]");
  const musicStatus = document.querySelector("[data-music-status]");
  const initialLanguage = page.lang === "zh-CN" ? "zh" : "en";
  const otherLanguage = (lang) => lang === "en" ? "zh" : "en";
  const initialUrl = new URL(window.location.href);
  const filePreview = initialUrl.protocol === "file:";
  let language = initialLanguage;

  function homepageUrl(href) {
    const url = new URL(href);
    if (!filePreview) url.pathname = url.pathname.replace(/\/index\.html$/, "/");
    url.hash = "";
    url.search = "";
    return url;
  }

  const homepages = languageToggle && {
    [initialLanguage]: homepageUrl(initialUrl),
    [otherLanguage(initialLanguage)]: homepageUrl(languageToggle.href),
  };

  // Relative resources keep the initial page's base when the history path changes.
  // Resolve the audio source before starting playback so switching never reloads it.
  if (homepages && !filePreview) {
    for (const attr of ["href", "src"]) {
      for (const element of document.querySelectorAll(`[${attr}]`)) {
        const value = element.getAttribute(attr);
        if (value && !value.startsWith("#") && !/^[a-z][a-z\d+.-]*:/i.test(value)) {
          element.setAttribute(attr, new URL(value, initialUrl).href);
        }
      }
    }
  }

  const chineseFields = {
    "data-zh": "text", "data-zh-alt": "alt", "data-zh-content": "content",
    "data-zh-href": "href", "data-zh-hreflang": "hreflang",
    "data-zh-label": "aria-label", "data-zh-lang": "lang",
  };
  const translationSelector = initialLanguage === "zh" ? "[data-en]" :
    Object.keys(chineseFields).map((name) => `[${name}]`).join(",");
  const translations = [...document.querySelectorAll(translationSelector)].map((element) => {
    const translated = initialLanguage === "zh" ? JSON.parse(element.getAttribute("data-en")) : {};
    if (initialLanguage === "en") {
      for (const [name, field] of Object.entries(chineseFields)) {
        if (element.hasAttribute(name)) {
          const target = field === "text" && element.localName === "meta" ? "content" : field;
          translated[target] = element.getAttribute(name);
        }
      }
    }

    return [element, Object.entries(translated)
      .filter(([field]) => element !== languageToggle || field !== "href")
      .map(([field, value]) => [field, field === "text" ? element.textContent : element.getAttribute(field), value])];
  });

  function setLanguage(nextLanguage) {
    if (nextLanguage === language) return;

    for (const [element, values] of translations) {
      for (const [field, original, translated] of values) {
        const value = nextLanguage === initialLanguage ? original : translated;
        if (field === "text") element.textContent = value;
        else if (value === null) element.removeAttribute(field);
        else element.setAttribute(field, field === "href" ? new URL(value, homepages[nextLanguage]).href : value);
      }
    }
    language = nextLanguage;
    page.lang = language === "zh" ? "zh-CN" : "en";
    page.dispatchEvent(new Event("academic:languagechange"));
  }

  function languageAtLocation() {
    if (filePreview) {
      const lang = new URLSearchParams(window.location.search).get("lang");
      return lang === "zh" || lang === "en" ? lang : initialLanguage;
    }
    return homepageUrl(window.location.href).pathname === homepages.zh.pathname ? "zh" : "en";
  }

  if (homepages && translations.length) setLanguage(languageAtLocation());

  if (music && musicToggle && musicStatus) {
    const playbackKey = "academic-homepage-music";
    let hasPlayed = false;
    let pauseRequested = false;
    let lastSaved = 0;
    let touchStart;
    const touchListenerOptions = { capture: true, passive: true };
    const stopWaitingForInteraction = () => {
      document.removeEventListener("click", playOnPageInteraction, true);
      document.removeEventListener("touchstart", rememberTouchStart, true);
      document.removeEventListener("touchend", playOnTap, true);
      touchStart = undefined;
    };
    const syncMusicToggle = () => {
      musicToggle.setAttribute("aria-pressed", String(!music.paused && !music.error));
    };
    const showMusicPlayLabel = (show) => {
      musicToggle.toggleAttribute("data-autoplay-blocked", show);
      if (show) musicToggle.setAttribute("aria-labelledby", "music-play-label");
      else musicToggle.removeAttribute("aria-labelledby");
    };
    const reportMusicError = () => {
      stopWaitingForInteraction();
      showMusicPlayLabel(false);
      musicToggle.setAttribute("aria-pressed", "false");
      musicStatus.textContent = page.lang.startsWith("zh") ? "背景音乐暂时无法播放" : "Background music is temporarily unavailable.";
      musicToggle.title = musicStatus.textContent;
    };
    const playMusic = (automatic = false) => {
      music.play().catch((error) => {
        if (error.name === "AbortError") return;
        if (automatic && error.name === "NotAllowedError") {
          if (music.paused && !pauseRequested) showMusicPlayLabel(true);
          return;
        }
        reportMusicError();
      });
    };
    function playOnPageInteraction(event) {
      if (event.isTrusted && music.paused && !pauseRequested && !musicToggle.contains(event.target)) {
        playMusic(true);
      }
    }

    function rememberTouchStart(event) {
      touchStart = event.isTrusted && event.touches.length === 1 ? event.touches[0] : undefined;
    }

    function playOnTap(event) {
      const start = touchStart;
      const end = event.changedTouches[0];
      touchStart = undefined;
      if (!start || !end || event.touches.length || end.identifier !== start.identifier) return;
      if (Math.hypot(end.clientX - start.clientX, end.clientY - start.clientY) > 10) return;

      playOnPageInteraction(event);
    }

    function takePlayback() {
      try {
        const playback = JSON.parse(sessionStorage.getItem(playbackKey));
        sessionStorage.removeItem(playbackKey);
        if (playback?.language === otherLanguage(language) && Number.isFinite(playback.time) && playback.time >= 0) {
          return playback;
        }
      } catch {
        // Browsers may disable session storage in local previews or embedded pages.
      }
    }

    function rememberPlayback(paused = music.paused && (pauseRequested || hasPlayed)) {
      lastSaved = performance.now();
      try {
        sessionStorage.setItem(playbackKey, JSON.stringify({
          language,
          time: music.currentTime,
          paused,
        }));
      } catch {
        // The language button still preserves the live audio without storage.
      }
    }

    function startPlayback(playback) {
      if (playback) music.currentTime = playback.time;
      pauseRequested = playback?.paused === true;
      if (playback) rememberPlayback(pauseRequested);
      if (pauseRequested) {
        stopWaitingForInteraction();
        showMusicPlayLabel(false);
        music.pause();
        return;
      }

      // Mobile Safari may deliver a touch without a click on noninteractive content.
      document.addEventListener("click", playOnPageInteraction, true);
      document.addEventListener("touchstart", rememberTouchStart, touchListenerOptions);
      document.addEventListener("touchend", playOnTap, touchListenerOptions);
      playMusic(true);
    }

    music.addEventListener("play", () => {
      hasPlayed = true;
      stopWaitingForInteraction();
      showMusicPlayLabel(false);
      syncMusicToggle();
      rememberPlayback();
    });
    music.addEventListener("pause", () => {
      syncMusicToggle();
      rememberPlayback();
    });
    music.addEventListener("timeupdate", () => {
      if (!music.paused && performance.now() - lastSaved >= 1000) rememberPlayback();
    });
    music.addEventListener("ended", syncMusicToggle);
    music.addEventListener("error", reportMusicError);
    page.addEventListener("academic:languagechange", () => {
      if (musicStatus.textContent) reportMusicError();
      rememberPlayback();
    });
    musicToggle.addEventListener("click", () => {
      stopWaitingForInteraction();
      pauseRequested = !music.paused;
      if (pauseRequested) {
        music.pause();
        rememberPlayback();
        return;
      }

      musicStatus.textContent = "";
      musicToggle.removeAttribute("title");
      if (music.error) music.load();
      playMusic();
    });
    window.addEventListener("pagehide", () => rememberPlayback());
    window.addEventListener("pageshow", (event) => {
      if (!event.persisted) return;
      const playback = takePlayback();
      if (playback) startPlayback(playback);
    });
    syncMusicToggle();
    musicToggle.hidden = false;
    startPlayback(takePlayback());
  }

  const navigationSections = [...document.querySelectorAll("[data-nav-link], .header-contact")].map((link) => ({
    link,
    section: document.getElementById(link.hash.slice(1)),
  })).filter(({ section }) => section);
  let nextFrame;

  function currentLocation() {
    const readingEdge = (header?.offsetHeight ?? 0) + 32;
    let current;

    for (const entry of navigationSections) {
      if (entry.section.getBoundingClientRect().top > readingEdge) break;
      current = entry;
    }

    const reachedBottom = window.scrollY > 0 && window.scrollY + window.innerHeight >= page.scrollHeight - 1;
    if (reachedBottom) current = navigationSections.at(-1);

    return { current, readingEdge };
  }

  function syncLanguageLink(current, readingEdge) {
    if (!homepages) return;
    const languageDestination = new URL(homepages[otherLanguage(language)]);

    const section = current?.section ?? cover;
    const hash = window.location.hash;
    const linkedTarget = document.getElementById(hash.slice(1));
    let targetId = current?.section.id ?? (linkedTarget === cover ? cover?.id : "");
    if (linkedTarget && linkedTarget !== section && section?.contains(linkedTarget)) {
      const bounds = linkedTarget.getBoundingClientRect();
      if (bounds.top < window.innerHeight && bounds.bottom > readingEdge) targetId = linkedTarget.id;
    }

    if (current && targetId === section.id) {
      for (const anchor of section.querySelectorAll('[id][tabindex="-1"]')) {
        const bounds = anchor.getBoundingClientRect();
        if (bounds.top <= readingEdge && bounds.bottom > readingEdge) targetId = anchor.id;
      }
    }

    languageDestination.hash = targetId || "";
    if (languageToggle.href !== languageDestination.href) languageToggle.href = languageDestination.href;
  }

  function updateCurrentSection() {
    if (nextFrame !== undefined) return;

    nextFrame = window.requestAnimationFrame(() => {
      nextFrame = undefined;
      const { current, readingEdge } = currentLocation();

      for (const entry of navigationSections) {
        if (entry === current) {
          entry.link.setAttribute("aria-current", "location");
        } else {
          entry.link.removeAttribute("aria-current");
        }
      }
      syncLanguageLink(current, readingEdge);
    });
  }

  if (homepages && translations.length) {
    languageToggle.addEventListener("click", (event) => {
      const { current, readingEdge } = currentLocation();
      syncLanguageLink(current, readingEdge);
      if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

      const nextLanguage = otherLanguage(language);
      const destination = new URL(languageToggle.href);
      const anchor = document.getElementById(destination.hash.slice(1));
      const anchorTop = anchor?.getBoundingClientRect().top;
      const historyUrl = filePreview ? new URL(window.location.href) : destination;
      if (filePreview) {
        historyUrl.searchParams.set("lang", nextLanguage);
        historyUrl.hash = destination.hash;
      }
      event.preventDefault();
      try {
        window.history.pushState(null, "", historyUrl);
      } catch {
        // Keep the language switch in this document if the browser rejects the URL change.
      }

      setLanguage(nextLanguage);
      if (anchor) window.scrollBy(0, anchor.getBoundingClientRect().top - anchorTop);
      const updated = currentLocation();
      syncLanguageLink(updated.current, updated.readingEdge);
      updateCurrentSection();
    });
    window.addEventListener("popstate", () => {
      setLanguage(languageAtLocation());
      updateCurrentSection();
    });
  }

  if (header && navigation && menuToggle) {
    const setMenuOpen = (open) => {
      header.toggleAttribute("data-menu-open", open);
      menuToggle.setAttribute("aria-expanded", String(open));
      updateCurrentSection();
    };

    const syncMenu = () => {
      const focused = document.activeElement;
      setMenuOpen(false);
      menuToggle.hidden = !mobile.matches;

      if (mobile.matches && navigation.contains(focused)) {
        menuToggle.focus({ preventScroll: true });
      } else if (!mobile.matches && focused === menuToggle) {
        const nextLink = navigation.querySelector('[aria-current="location"]') ?? navigation.querySelector("a");
        nextLink?.focus({ preventScroll: true });
      }
    };

    const dismissMenu = (restoreFocus = false) => {
      if (!header.hasAttribute("data-menu-open")) return;

      const focusInNavigation = navigation.contains(document.activeElement);
      setMenuOpen(false);
      if (restoreFocus || focusInNavigation) menuToggle.focus({ preventScroll: true });
    };

    menuToggle.addEventListener("click", () => {
      if (mobile.matches) setMenuOpen(!header.hasAttribute("data-menu-open"));
    });

    header.addEventListener("click", (event) => {
      const link = event.target.closest("a[href^='#']");
      if (!link || !header.hasAttribute("data-menu-open")) return;
      if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

      setMenuOpen(false);
      document.getElementById(link.hash.slice(1))?.focus({ preventScroll: true });
    });

    header.addEventListener("focusout", (event) => {
      if (header.hasAttribute("data-menu-open") && event.relatedTarget && !header.contains(event.relatedTarget)) {
        setMenuOpen(false);
      }
    });

    document.addEventListener("click", (event) => {
      if (!header.contains(event.target)) dismissMenu();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || event.defaultPrevented || !header.hasAttribute("data-menu-open")) return;
      event.preventDefault();
      dismissMenu(true);
    });

    mobile.addEventListener("change", syncMenu);
    window.addEventListener("hashchange", () => dismissMenu());
    window.addEventListener("pageshow", () => dismissMenu());
    syncMenu();
  }

  if (cover && coverCanvas && assetBase) {
    const motionPreference = window.matchMedia("(prefers-reduced-motion: no-preference)");
    const minimumVisibleRatio = 0.16;
    let coverVisible = !("IntersectionObserver" in window);
    let pageLoaded = document.readyState === "complete";
    let loadQueued = false;
    let coverRequested = false;

    const canAnimate = () => motionPreference.matches && coverVisible && !document.hidden;

    function loadCover() {
      loadQueued = false;
      if (!canAnimate()) return;

      coverRequested = true;
      for (const asset of ["torus-transport-paths.js", "torus-cover.js"]) {
        const script = document.createElement("script");
        // Ordered classic scripts preserve the file:// preview and allow parallel downloads.
        script.async = false;
        script.src = new URL(asset, assetBase).href;
        script.addEventListener("error", () => cover.setAttribute("data-cover-unavailable", ""), { once: true });
        document.head.append(script);
      }
    }

    const syncCoverMotion = () => {
      const rendered = coverCanvas.hasAttribute("data-rendered");
      const canRun = canAnimate();
      cover.toggleAttribute("data-cover-running", canRun && rendered);

      if (!pageLoaded || !canRun || coverRequested || loadQueued) return;
      loadQueued = true;
      if ("requestIdleCallback" in window) window.requestIdleCallback(loadCover, { timeout: 800 });
      else window.setTimeout(loadCover, 120);
    };

    if ("IntersectionObserver" in window) {
      const coverObserver = new IntersectionObserver(([entry]) => {
        coverVisible = entry.intersectionRatio >= minimumVisibleRatio;
        syncCoverMotion();
      }, { threshold: minimumVisibleRatio });
      coverObserver.observe(coverCanvas.parentElement);
    }

    motionPreference.addEventListener("change", syncCoverMotion);
    document.addEventListener("visibilitychange", syncCoverMotion);
    window.addEventListener("load", () => {
      pageLoaded = true;
      syncCoverMotion();
    }, { once: true });
    new MutationObserver(syncCoverMotion).observe(coverCanvas, { attributeFilter: ["data-rendered"] });
    syncCoverMotion();
  }

  const transportPreview = document.querySelector(".transport-preview");
  if (typeof transportPreview?.showModal === "function") {
    const previewImage = transportPreview.querySelector("img");
    const previewCaption = transportPreview.querySelector(".transport-preview-caption");

    for (const link of document.querySelectorAll("[data-transport-image]")) {
      link.setAttribute("aria-haspopup", "dialog");
      link.addEventListener("click", (event) => {
        if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

        event.preventDefault();
        previewImage.src = link.href;
        previewImage.alt = link.querySelector("img").alt;
        const caption = link.nextElementSibling;
        previewCaption.replaceChildren(...Array.from(caption.children, (part) => part.cloneNode(true)));
        link.focus({ preventScroll: true });
        transportPreview.showModal();
      });
    }
  }

  function revealDisclosureTarget(hash) {
    const target = document.getElementById(hash.slice(1));
    const disclosure = target?.closest(".section-disclosure:not([open])");
    if (!disclosure) return;

    disclosure.open = true;
    return target;
  }

  function revealCurrentDisclosureTarget() {
    revealDisclosureTarget(window.location.hash)?.scrollIntoView();
  }

  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[href^='#']");
    if (!link || event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

    revealDisclosureTarget(link.hash);
  });
  window.addEventListener("hashchange", revealCurrentDisclosureTarget);
  window.addEventListener("pageshow", revealCurrentDisclosureTarget);
  revealCurrentDisclosureTarget();

  page.setAttribute("data-enhanced", "");
  window.addEventListener("scroll", updateCurrentSection, { passive: true });
  window.addEventListener("resize", updateCurrentSection);
  window.addEventListener("hashchange", updateCurrentSection);
  window.addEventListener("pageshow", updateCurrentSection);
  updateCurrentSection();
})();
