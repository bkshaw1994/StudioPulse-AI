"use client";

import { ReactNode, useRef } from "react";
import { Provider } from "react-redux";
import { AppStore, makeStore } from "@/store";
import type { UiState } from "@/store/uiSlice";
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
  return <Provider store={storeRef.current}>{children}</Provider>;
}
