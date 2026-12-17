import { configureStore } from "@reduxjs/toolkit";
import { api } from "@/lib/api";
import uiReducer, { type UiState } from "@/store/uiSlice";
import workspaceReducer, {
  type WorkspaceApiDeps,
  type WorkspaceState,
} from "@/store/workspaceSlice";

export interface StorePreloadedState {
  ui?: UiState;
  workspace?: WorkspaceState;
}

export function makeStore(
  customApi?: WorkspaceApiDeps,
  preloadedState?: StorePreloadedState
) {
  const resolvedPreloaded =
    preloadedState && (preloadedState.ui || preloadedState.workspace)
      ? {
          ui: preloadedState.ui ?? uiReducer(undefined, { type: "@@INIT" }),
          workspace:
            preloadedState.workspace ?? workspaceReducer(undefined, { type: "@@INIT" }),
        }
      : undefined;

  return configureStore({
    reducer: {
      ui: uiReducer,
      workspace: workspaceReducer,
    },
    preloadedState: resolvedPreloaded,
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({
        thunk: {
          extraArgument: {
            api: customApi ?? api,
          },
        },
        serializableCheck: false,
      }),
  });
}

export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore["getState"]>;
export type AppDispatch = AppStore["dispatch"];
