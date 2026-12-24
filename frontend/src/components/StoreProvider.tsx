"use client";

import { ReactNode, useEffect, useRef } from "react";
import { Provider } from "react-redux";
import { AppStore, makeStore } from "@/store";
import { hydrateUiPrefs, type UiState } from "@/store/uiSlice";
import type { WorkspaceState } from "@/store/workspaceSlice";

interface StoreProviderProps {
  children: ReactNode;
  initialUi?: UiState;
  initialWorkspace?: WorkspaceState;
}

export function StoreProvider({
  children,
  initialUi,
  initialWorkspace,
}: Readonly<StoreProviderProps>) {
  const storeRef = useRef<AppStore | null>(null);
  if (!storeRef.current) {
    storeRef.current = makeStore(undefined, {
      ui: initialUi,
      workspace: initialWorkspace,
    });
  }

  useEffect(() => {
    const store = storeRef.current;
    if (!store) return;
    try {
      const savedTheme = window.localStorage.getItem("studiopulse_theme");
      const theme = savedTheme === "paper" ? "paper" : "dusk";
      const sidebarCollapsed =
        window.localStorage.getItem("studiopulse_sidebar_collapsed") === "1";
      const preferredTimeZone = window.localStorage.getItem("studiopulse_timezone") || "";
      document.documentElement.setAttribute("data-theme", theme);
      store.dispatch(hydrateUiPrefs({ theme, sidebarCollapsed, preferredTimeZone }));
    } catch {
      document.documentElement.setAttribute("data-theme", "dusk");
    }
  }, []);

  return <Provider store={storeRef.current}>{children}</Provider>;
}
