"use client";

import { useEffect } from "react";

export function RevealObserver() {
  useEffect(() => {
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
      return () => observer.disconnect();
    }
    revealEls.forEach((el) => el.classList.add("revealed"));
    return undefined;
  }, []);

  return null;
}
