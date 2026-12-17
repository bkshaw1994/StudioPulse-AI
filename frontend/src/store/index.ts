import { configureStore } from "@reduxjs/toolkit";
import { api } from "@/lib/api";
import uiReducer from "@/store/uiSlice";
import workspaceReducer, { type WorkspaceApiDeps } from "@/store/workspaceSlice";

export function makeStore(customApi?: WorkspaceApiDeps) {
  return configureStore({
    reducer: {
      ui: uiReducer,
      workspace: workspaceReducer,
    },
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
