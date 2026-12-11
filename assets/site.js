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

  if (music && musicToggle && musicStatus) {
    const syncMusicToggle = () => {
      musicToggle.setAttribute("aria-pressed", String(!music.paused && !music.error));
    };
    const reportMusicError = () => {
      musicToggle.setAttribute("aria-pressed", "false");
      musicStatus.textContent = page.lang.startsWith("zh") ? "背景音乐暂时无法播放" : "Background music is temporarily unavailable.";
      musicToggle.title = musicStatus.textContent;
    };

    music.addEventListener("play", syncMusicToggle);
    music.addEventListener("pause", syncMusicToggle);
    music.addEventListener("ended", syncMusicToggle);
    music.addEventListener("error", reportMusicError);
    musicToggle.addEventListener("click", () => {
      if (!music.paused) {
        music.pause();
        return;
      }

      musicStatus.textContent = "";
      musicToggle.removeAttribute("title");
      if (music.error) music.load();
      music.play().catch((error) => {
        if (error.name !== "AbortError") reportMusicError();
      });
    });
    syncMusicToggle();
    musicToggle.hidden = false;
  }

  const navigationSections = [...document.querySelectorAll("[data-nav-link], .header-contact")].map((link) => ({
    link,
    section: document.getElementById(link.hash.slice(1)),
  })).filter(({ section }) => section);
  const languageDestination = languageToggle ? new URL(languageToggle.href) : null;
  if (languageDestination && ["http:", "https:"].includes(languageDestination.protocol)) {
    languageDestination.pathname = languageDestination.pathname.replace(/\/index\.html$/, "/");
  }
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
    if (!languageDestination) return;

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

  languageToggle?.addEventListener("click", () => {
    const { current, readingEdge } = currentLocation();
    syncLanguageLink(current, readingEdge);
  });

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
