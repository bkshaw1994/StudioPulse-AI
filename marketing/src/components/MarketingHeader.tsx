"use client";

import { useEffect, useState } from "react";

const THEME_KEY = "studiopulse_marketing_theme_v3";

interface MarketingHeaderProps {
  initialTheme: "paper" | "dusk";
  appBaseUrl: string;
}

export function MarketingHeader({
  initialTheme,
  appBaseUrl,
}: Readonly<MarketingHeaderProps>) {
  const [theme, setTheme] = useState<"paper" | "dusk">(initialTheme);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(THEME_KEY);
      if (saved === "paper" || saved === "dusk") {
        setTheme(saved);
        document.documentElement.setAttribute("data-theme", saved);
      }
    } catch {
      // Ignore storage failures
    }
  }, []);

  const toggleTheme = () => {
    const next = theme === "dusk" ? "paper" : "dusk";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", next === "dusk" ? "#0f172a" : "#f8fafc");
    }
    try {
      window.localStorage.setItem(THEME_KEY, next);
      document.cookie = `${THEME_KEY}=${next}; Path=/; SameSite=Lax; Max-Age=31536000`;
    } catch {
      // Ignore storage failures
    }
  };

  const closeMobile = () => setMobileOpen(false);

  return (
    <header className="site-header">
      <div className="container nav-row">
        <a href="#top" className="brand" aria-label="StudioPulse AI Home">
          <img src="/favicon.svg" alt="StudioPulse AI icon" width={32} height={32} />
          <span>StudioPulse AI</span>
          <span className="brand-pill">v2</span>
        </a>

        <nav className="nav-links" aria-label="Primary navigation">
          <a href="#features">Features</a>
          <a href="#showcase">Workflow</a>
          <a href="#tester">Live Demo</a>
          <a href="#engagement">Engagement</a>
          <a href="#creators">For Creators</a>
          <a href="#architecture">Security</a>
          <a href="#faq">FAQ</a>
        </nav>

        <div className="nav-actions">
          <button
            id="theme-toggle"
            type="button"
            className="icon-btn"
            onClick={toggleTheme}
            aria-label={theme === "dusk" ? "Switch to light theme" : "Switch to dark theme"}
          >
            {theme === "dusk" ? "☀" : "☾"}
          </button>
          <a href={`${appBaseUrl}/login`} className="btn btn-secondary desktop-cta">
            Sign In
          </a>
          <a href={`${appBaseUrl}/register`} className="btn btn-secondary desktop-cta">
            Sign Up
          </a>
          <a href={`${appBaseUrl}/dashboard`} className="btn btn-secondary desktop-cta">
            Launch App
          </a>
          <a href="#waitlist" className="btn btn-primary desktop-cta">
            Notify Me
          </a>
          <button
            id="mobile-menu-btn"
            type="button"
            className="icon-btn mobile-toggle"
            aria-expanded={mobileOpen}
            aria-controls="mobile-menu"
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            {mobileOpen ? "✕" : "☰"}
          </button>
        </div>
      </div>

      <div id="mobile-menu" className={`mobile-menu${mobileOpen ? " open" : ""}`}>
        <a href="#features" onClick={closeMobile}>Features</a>
        <a href="#showcase" onClick={closeMobile}>Workflow</a>
        <a href="#tester" onClick={closeMobile}>Live Title Checker</a>
        <a href="#engagement" onClick={closeMobile}>Engagement Growth</a>
        <a href="#creators" onClick={closeMobile}>For Creators</a>
        <a href="#architecture" onClick={closeMobile}>Security &amp; Stack</a>
        <a href="#faq" onClick={closeMobile}>FAQ</a>
        <a href="#waitlist" className="btn btn-primary" onClick={closeMobile}>
          Notify Me on Launch
        </a>
        <a href={`${appBaseUrl}/register`} className="btn btn-secondary" onClick={closeMobile}>
          Sign Up (Early Access)
        </a>
        <a href={`${appBaseUrl}/login`} className="btn btn-secondary" onClick={closeMobile}>
          Sign In
        </a>
        <a href={`${appBaseUrl}/dashboard`} className="btn btn-secondary" onClick={closeMobile}>
          Launch Preview App &rarr;
        </a>
      </div>
    </header>
  );
}
