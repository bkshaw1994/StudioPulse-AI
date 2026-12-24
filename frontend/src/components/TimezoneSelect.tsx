"use client";

import { Globe } from "lucide-react";
import { COMMON_TIMEZONES, TIMEZONE_STORAGE_KEY } from "@/lib/platformConfig";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { setPreferredTimeZone } from "@/store/uiSlice";

export function TimezoneSelect() {
  const dispatch = useAppDispatch();
  const selectedTz = useAppSelector((s) => s.ui.preferredTimeZone);

  const handleTzChange = (tz: string) => {
    dispatch(setPreferredTimeZone(tz));
    try {
      window.localStorage.setItem(TIMEZONE_STORAGE_KEY, tz);
    } catch {
      // ignore storage failure
    }
  };

  return (
    <div className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-2.5 py-1 text-xs">
      <Globe className="h-3.5 w-3.5 text-studio-pulse shrink-0" />
      <select
        aria-label="Schedule timezone"
        value={selectedTz}
        onChange={(e) => handleTzChange(e.target.value)}
        className="bg-transparent text-xs text-studio-ink focus:outline-none"
      >
        {COMMON_TIMEZONES.map((tz) => (
          <option key={tz.label} value={tz.value}>
            {tz.label}
          </option>
        ))}
      </select>
    </div>
  );
}
