import { HttpError } from "../shared/http-error";
import type { Workspace } from "./browser-storage";

export interface CloudIdentity {
  userId: string;
  epoch: number;
  accessToken: string;
}
export interface CloudPort {
  identify(): Promise<CloudIdentity>;
  isCurrent(identity: CloudIdentity): boolean;
  read(identity: CloudIdentity): Promise<{ version: number; state: Workspace }>;
  save(
    expected: number,
    state: Workspace,
    identity: CloudIdentity,
  ): Promise<unknown>;
}

export async function withCloudWorkspace<T>(
  write: boolean,
  run: (state: Workspace) => T,
  port: CloudPort,
): Promise<T> {
  const identity = await port.identify();
  const current = () => {
    if (!port.isCurrent(identity)) throw new HttpError(401, "SESSION_CHANGED");
  };
  current();
  const snapshot = await port.read(identity);
  current();
  const state = structuredClone(snapshot.state);
  const result = run(state);
  if (write) {
    current();
    await port.save(snapshot.version, state, identity);
    current();
  }
  return result;
}
