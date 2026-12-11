(function () {
  const THEME_KEY = "studiopulse_marketing_theme";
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
  const applyTheme = (theme) => {
    const safeTheme = theme === "paper" ? "paper" : "dusk";
    document.documentElement.setAttribute("data-theme", safeTheme);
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
    applyTheme(window.localStorage.getItem(THEME_KEY) || "dusk");
  } catch {
    applyTheme("dusk");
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

  // Interactive Feature Tabs
  const tabBtns = document.querySelectorAll("[data-tab-target]");
  const tabPanels = document.querySelectorAll("[data-tab-panel]");
  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.getAttribute("data-tab-target");
      tabBtns.forEach((b) => b.classList.toggle("active", b === btn));
      tabPanels.forEach((p) =>
        p.classList.toggle("active", p.getAttribute("data-tab-panel") === target)
      );
    });
  });

  // Live Long-Form vs Shorts Mobile Title Checker Demo
  const titleInput = document.getElementById("title-tester-input");
  const formatPills = document.querySelectorAll("[data-title-format]");
  const countEl = document.getElementById("title-tester-count");
  const statusEl = document.getElementById("title-tester-status");
  const fillEl = document.getElementById("title-tester-fill");
  const previewEl = document.getElementById("title-tester-preview");
  let activeFormat = "long";

  const updateTitleChecker = () => {
    if (!titleInput) return;
    const text = titleInput.value || "";
    const limit = activeFormat === "short" ? 50 : 60;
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
          ? `Clipped on ${activeFormat === "short" ? "Shorts vertical player" : "mobile feed"} by ${len - limit} chars.`
          : `Crisp ${activeFormat === "short" ? "Shorts hook" : "mobile title"} — no truncation.`;
      statusEl.style.color = over ? "var(--rose)" : "var(--emerald)";
    }
    if (previewEl) {
      previewEl.textContent = over ? `${text.slice(0, limit)}...` : text || "Your mobile feed preview appears here";
    }
  };

  formatPills.forEach((pill) => {
    pill.addEventListener("click", () => {
      activeFormat = pill.getAttribute("data-title-format") || "long";
      formatPills.forEach((p) => p.classList.toggle("active", p === pill));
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
})();
