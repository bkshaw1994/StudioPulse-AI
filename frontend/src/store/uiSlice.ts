import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export type StudioTheme = "dusk" | "paper";

export interface UiState {
  theme: StudioTheme;
  sidebarCollapsed: boolean;
  preferredTimeZone: string;
  hydrated: boolean;
}

const initialState: UiState = {
  theme: "dusk",
  sidebarCollapsed: false,
  preferredTimeZone: "",
  hydrated: false,
};

const uiSlice = createSlice({
  name: "ui",
  initialState,
  reducers: {
    hydrateUiPrefs(
      state,
      action: PayloadAction<{
        theme?: StudioTheme;
        sidebarCollapsed?: boolean;
        preferredTimeZone?: string;
      }>
    ) {
      if (action.payload.theme === "paper" || action.payload.theme === "dusk") {
        state.theme = action.payload.theme;
      }
      if (typeof action.payload.sidebarCollapsed === "boolean") {
        state.sidebarCollapsed = action.payload.sidebarCollapsed;
      }
      if (typeof action.payload.preferredTimeZone === "string") {
        state.preferredTimeZone = action.payload.preferredTimeZone;
      }
      state.hydrated = true;
    },
    setTheme(state, action: PayloadAction<StudioTheme>) {
      state.theme = action.payload;
    },
    toggleTheme(state) {
      state.theme = state.theme === "dusk" ? "paper" : "dusk";
    },
    setSidebarCollapsed(state, action: PayloadAction<boolean>) {
      state.sidebarCollapsed = action.payload;
    },
    toggleSidebarCollapsed(state) {
      state.sidebarCollapsed = !state.sidebarCollapsed;
    },
    setPreferredTimeZone(state, action: PayloadAction<string>) {
      state.preferredTimeZone = action.payload;
    },
  },
});

export const {
  hydrateUiPrefs,
  setTheme,
  toggleTheme,
  setSidebarCollapsed,
  toggleSidebarCollapsed,
  setPreferredTimeZone,
} = uiSlice.actions;

export default uiSlice.reducer;
