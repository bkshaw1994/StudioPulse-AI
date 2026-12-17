"use client";

import { useEffect, useRef } from "react";
import { subscribeToAutoRefresh, type AutoRefreshSource } from "@/lib/autoRefresh";

export function useAutoRefreshRequest(
  handler: (source: AutoRefreshSource) => void | Promise<void>
): void {
  const handlerRef = useRef(handler);
  const inFlightRef = useRef(false);

  useEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  useEffect(() => {
    return subscribeToAutoRefresh(window, (source) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      void (async () => {
        try {
          await handlerRef.current(source);
        } finally {
          inFlightRef.current = false;
        }
      })();
    });
  }, []);
}
