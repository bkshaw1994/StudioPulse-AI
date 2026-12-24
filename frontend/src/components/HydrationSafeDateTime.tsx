"use client";

import { useEffect, useState } from "react";

type DateTimeDisplay = "dateTime" | "time";

function formatDateTime(
  value: string,
  display: DateTimeDisplay,
  locale?: string,
  timeZone?: string
): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown date";

  const options: Intl.DateTimeFormatOptions =
    display === "time"
      ? { hour: "numeric", minute: "2-digit", second: "2-digit" }
      : {
          year: "numeric",
          month: "numeric",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          second: "2-digit",
        };

  return new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(date);
}

export function formatUtcDateTime(value: string, display: DateTimeDisplay = "dateTime"): string {
  return formatDateTime(value, display, "en-US", "UTC");
}

export function HydrationSafeDateTime({
  value,
  display = "dateTime",
  className,
}: {
  value: string;
  display?: DateTimeDisplay;
  className?: string;
}) {
  const [localText, setLocalText] = useState<string | null>(null);

  useEffect(() => {
    setLocalText(formatDateTime(value, display));
  }, [value, display]);

  const date = new Date(value);
  const dateTime = Number.isNaN(date.getTime()) ? undefined : date.toISOString();

  return (
    <time dateTime={dateTime} className={className}>
      {localText ?? formatUtcDateTime(value, display)}
    </time>
  );
}
