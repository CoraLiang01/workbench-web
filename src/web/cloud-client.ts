import { createClient } from "@supabase/supabase-js";
import { HttpError } from "../shared/http-error";
import { withCloudWorkspace } from "./cloud-workspace";
import type { CloudPort } from "./cloud-workspace";
import type { Workspace } from "./browser-storage";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const cloudRequested = import.meta.env.MODE === "static" && (!!url || !!key);
export const cloudConfigurationError =
  cloudRequested && (!url || !key)
    ? "云端连接配置不完整，请联系站点维护者。"
    : "";
export const cloudEnabled = cloudRequested;
export const cloudClient =
  cloudEnabled && !cloudConfigurationError
    ? createClient(url!, key!, {
        auth: {
          flowType: "pkce",
          storageKey:
            "workbench-account:" +
            location.pathname.replace(/(?:index\.html)?\/?$/, "/"),
        },
      })
    : undefined;
let account: string | undefined;
let epoch = 0;
cloudClient?.auth.onAuthStateChange((_event, session) => {
  const next = session?.user.id;
  if (next !== account) {
    account = next;
    epoch++;
  }
});

function failure(
  error: { code?: string; message: string },
  identity: { userId: string; epoch: number },
) {
  if (identity.epoch !== epoch || identity.userId !== account)
    throw new HttpError(401, "SESSION_CHANGED");
  if (error.code === "40001") throw new HttpError(409, "SNAPSHOT_CHANGED");
  if (["PGRST301", "PGRST303", "42501"].includes(error.code ?? "")) {
    window.dispatchEvent(new Event("workbench-sign-in"));
    throw new HttpError(401, "SIGN_IN_REQUIRED");
  }
  throw new Error("无法连接云端工作区。请检查网络后重试。");
}
const port: CloudPort = {
  async identify() {
    const { data, error } = await cloudClient!.auth.getSession();
    if (error || !data.session) throw new HttpError(401, "SIGN_IN_REQUIRED");
    return {
      userId: data.session.user.id,
      epoch,
      accessToken: data.session.access_token,
    };
  },
  isCurrent(identity) {
    return identity.userId === account && identity.epoch === epoch;
  },
  async read(identity) {
    const { data, error } = await cloudClient!
      .rpc("workbench_read_workspace")
      .setHeader("Authorization", "Bearer " + identity.accessToken)
      .single();
    if (error) failure(error, identity);
    return data as unknown as { version: number; state: Workspace };
  },
  async save(expected, state, identity) {
    const { data, error } = await cloudClient!
      .rpc("workbench_save_workspace", {
        expected_version: expected,
        payload: state,
      })
      .setHeader("Authorization", "Bearer " + identity.accessToken)
      .single();
    if (error) failure(error, identity);
    return data;
  },
};
export function cloudWorkspace<T>(
  write: boolean,
  run: (state: Workspace) => T,
) {
  return withCloudWorkspace(write, run, port);
}
