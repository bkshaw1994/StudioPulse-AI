(function () {
  const THEME_KEY = "studiopulse_marketing_theme_v3";
  const DEFAULT_APP_URL = "http://localhost:3000";

  // Allow overriding the destination app URL via ?app=https://app.example.com or meta tag
  const params = new URLSearchParams(window.location.search);
  const queryApp = params.get("app");
  const metaApp = document
    .querySelector('meta[name="studiopulse-app-url"]')
    ?.getAttribute("content");
  const appBaseUrl = (queryApp || metaApp || DEFAULT_APP_URL).replace(/\/+$/, "");

  document.querySelectorAll("[data-app-route]").forEach((el) => {
    const route = el.getAttribute("data-app-route") || "/dashboard";
    el.setAttribute("href", `${appBaseUrl}${route}`);
  });

  // Theme Toggle (Dusk / Paper matching the StudioPulse workspace)
  const themeBtn = document.getElementById("theme-toggle");
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  const applyTheme = (theme) => {
    const safeTheme = theme === "paper" ? "paper" : "dusk";
    document.documentElement.setAttribute("data-theme", safeTheme);
    if (themeColorMeta) {
      themeColorMeta.setAttribute("content", safeTheme === "dusk" ? "#0f172a" : "#f8fafc");
    }
    if (themeBtn) {
      themeBtn.textContent = safeTheme === "dusk" ? "☀" : "☾";
      themeBtn.setAttribute(
        "aria-label",
        safeTheme === "dusk" ? "Switch to light theme" : "Switch to dark theme"
      );
    }
    try {
      window.localStorage.setItem(THEME_KEY, safeTheme);
    } catch {
      // ignore storage errors
    }
  };

  try {
    applyTheme(window.localStorage.getItem(THEME_KEY) || "paper");
  } catch {
    applyTheme("paper");
  }

  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme") || "dusk";
      applyTheme(current === "dusk" ? "paper" : "dusk");
    });
  }

  // Mobile Menu Drawer
  const mobileBtn = document.getElementById("mobile-menu-btn");
  const mobileMenu = document.getElementById("mobile-menu");
  if (mobileBtn && mobileMenu) {
    mobileBtn.addEventListener("click", () => {
      const nextOpen = !mobileMenu.classList.contains("open");
      mobileMenu.classList.toggle("open", nextOpen);
      mobileBtn.setAttribute("aria-expanded", String(nextOpen));
    });
    mobileMenu.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        mobileMenu.classList.remove("open");
        mobileBtn.setAttribute("aria-expanded", "false");
      });
    });
  }

  // Hero Before vs After Transformation Toggle
  const compareBtns = document.querySelectorAll("[data-compare-mode]");
  const heroMetricA = document.getElementById("hero-metric-a");
  const heroMetricASub = document.getElementById("hero-metric-a-sub");
  const heroMetricB = document.getElementById("hero-metric-b");
  const heroMetricBSub = document.getElementById("hero-metric-b-sub");
  const heroRow1 = document.getElementById("hero-row-1");
  const heroRow1Tag = document.getElementById("hero-row-1-tag");
  const heroRow2 = document.getElementById("hero-row-2");
  const heroRow2Tag = document.getElementById("hero-row-2-tag");
  const heroRow3 = document.getElementById("hero-row-3");
  const heroRow3Tag = document.getElementById("hero-row-3-tag");

  const COMPARE_STATES = {
    after: {
      metricA: "4,820 views",
      metricASub: "Long-Form <=60ch Crisp",
      metricAClass: "metric-sub",
      metricB: "18,450 views",
      metricBSub: "Shorts Hook <=50ch",
      metricBClass: "metric-sub",
      r1: "1. Extractor -> 00:00 Chapters & Key Facts",
      r1Tag: "READY",
      r1Cls: "pill-tag",
      r2: "2. Strategist -> Ranked SEO & Shorts Clips",
      r2Tag: "VALIDATED",
      r2Cls: "pill-tag emerald",
      r3: "3. Critic -> Next Best Upload: Fri 6:00 PM",
      r3Tag: "94 / 100",
      r3Cls: "pill-tag emerald",
    },
    before: {
      metricA: "1,190 views",
      metricASub: "72ch Title Clipped on Mobile",
      metricAClass: "metric-sub rose",
      metricB: "Mixed Avg",
      metricBSub: "Shorts Flagged by Long SEO Rules",
      metricBClass: "metric-sub rose",
      r1: "1. Description -> No 00:00 Chapters",
      r1Tag: "MISSING",
      r1Cls: "pill-tag rose",
      r2: "2. Thumbnail -> Text Duplicates Video Title",
      r2Tag: "CLUTTER",
      r2Cls: "pill-tag rose",
      r3: "3. Publish Time -> Guessed Random Hour",
      r3Tag: "42 / 100",
      r3Cls: "pill-tag rose",
    },
  };

  compareBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.getAttribute("data-compare-mode") === "before" ? "before" : "after";
      const s = COMPARE_STATES[mode];
      compareBtns.forEach((b) => {
        const isCurrent = b === btn;
        b.classList.toggle("active", isCurrent);
        b.setAttribute("aria-pressed", String(isCurrent));
      });
      if (heroMetricA) heroMetricA.textContent = s.metricA;
      if (heroMetricASub) {
        heroMetricASub.textContent = s.metricASub;
        heroMetricASub.className = s.metricAClass;
      }
      if (heroMetricB) heroMetricB.textContent = s.metricB;
      if (heroMetricBSub) {
        heroMetricBSub.textContent = s.metricBSub;
        heroMetricBSub.className = s.metricBClass;
      }
      if (heroRow1) heroRow1.textContent = s.r1;
      if (heroRow1Tag) {
        heroRow1Tag.textContent = s.r1Tag;
        heroRow1Tag.className = s.r1Cls;
      }
      if (heroRow2) heroRow2.textContent = s.r2;
      if (heroRow2Tag) {
        heroRow2Tag.textContent = s.r2Tag;
        heroRow2Tag.className = s.r2Cls;
      }
      if (heroRow3) heroRow3.textContent = s.r3;
      if (heroRow3Tag) {
        heroRow3Tag.textContent = s.r3Tag;
        heroRow3Tag.className = s.r3Cls;
      }
    });
  });

  // Interactive Feature Tabs
  const tabBtns = document.querySelectorAll("[data-tab-target]");
  const tabPanels = document.querySelectorAll("[data-tab-panel]");
  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.getAttribute("data-tab-target");
      tabBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      tabPanels.forEach((p) => {
        const isMatch = p.getAttribute("data-tab-panel") === target;
        p.classList.toggle("active", isMatch);
        if (isMatch) {
          p.removeAttribute("hidden");
        } else {
          p.setAttribute("hidden", "");
        }
      });
    });
  });

  // Live Long-Form vs Shorts Mobile Title Checker Demo
  const titleInput = document.getElementById("title-tester-input");
  const formatPills = document.querySelectorAll("[data-title-format]");
  const countEl = document.getElementById("title-tester-count");
  const statusEl = document.getElementById("title-tester-status");
  const fillEl = document.getElementById("title-tester-fill");
  const previewEl = document.getElementById("title-tester-preview");
  const bannerEl = document.getElementById("feed-thumb-banner");
  const formatBadgeEl = document.getElementById("feed-format-badge");
  const durationBadgeEl = document.getElementById("feed-duration-badge");
  let activeFormat = "long";

  const updateTitleChecker = () => {
    if (!titleInput) return;
    const text = titleInput.value || "";
    const isShort = activeFormat === "short";
    const limit = isShort ? 50 : 60;
    const len = text.length;
    const pct = Math.min(100, Math.round((len / limit) * 100));
    const over = len > limit;

    if (countEl) countEl.textContent = `${len} / ${limit} chars`;
    if (fillEl) {
      fillEl.style.width = `${pct}%`;
      fillEl.style.background = over ? "var(--rose)" : "var(--emerald)";
    }
    if (statusEl) {
      statusEl.textContent =
        len === 0
          ? "Type a title to test mobile feed cutoff."
          : over
          ? `Clipped on ${isShort ? "Shorts vertical player" : "mobile feed"} by ${len - limit} chars.`
          : `Crisp ${isShort ? "Shorts hook" : "mobile title"} — zero truncation.`;
      statusEl.style.color = over ? "var(--rose)" : "var(--emerald)";
    }
    if (previewEl) {
      previewEl.textContent = over
        ? `${text.slice(0, limit)}...`
        : text || "Your mobile feed preview appears here";
    }
    if (bannerEl) {
      bannerEl.classList.toggle("short-mode", isShort);
    }
    if (formatBadgeEl) {
      formatBadgeEl.textContent = isShort ? "SHORTS FEED (<=50ch)" : "LONG-FORM FEED (<=60ch)";
    }
    if (durationBadgeEl) {
      durationBadgeEl.textContent = isShort ? "0:34" : "14:22";
    }
  };

  formatPills.forEach((pill) => {
    pill.addEventListener("click", () => {
      activeFormat = pill.getAttribute("data-title-format") || "long";
      formatPills.forEach((p) => {
        const isCurrent = p === pill;
        p.classList.toggle("active", isCurrent);
        p.setAttribute("aria-pressed", String(isCurrent));
      });
      updateTitleChecker();
    });
  });

  if (titleInput) {
    titleInput.addEventListener("input", updateTitleChecker);
    updateTitleChecker();
  }

  // FAQ Accordion
  document.querySelectorAll(".faq-trigger").forEach((trigger) => {
    trigger.addEventListener("click", () => {
      const item = trigger.closest(".faq-item");
      if (!item) return;
      const isOpen = item.classList.toggle("open");
      trigger.setAttribute("aria-expanded", String(isOpen));
      const icon = trigger.querySelector(".faq-icon");
      if (icon) icon.textContent = isOpen ? "−" : "+";
    });
  });

  // Scroll Reveal Animation (progressive enhancement so crawlers & non-JS always see content)
  const revealEls = document.querySelectorAll("[data-reveal]");
  if ("IntersectionObserver" in window && revealEls.length > 0) {
    document.documentElement.classList.add("js-reveal-ready");
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("revealed");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    revealEls.forEach((el) => observer.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add("revealed"));
  }
})();
