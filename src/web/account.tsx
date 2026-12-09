import {
  createContext,
  Fragment,
  useContext,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { cloudClient, cloudConfigurationError } from "./cloud-client";
import { ThemeMenu } from "./theme-menu";
import "./account.css";

const SessionContext = createContext<Session | null>(null);
const callbackUrl = () => window.location.origin + window.location.pathname;

function authError(error: unknown): string {
  const code =
    error && typeof error === "object" && "code" in error
      ? error.code
      : undefined;
  switch (code) {
    case "invalid_credentials":
      return "邮箱或密码不正确，请检查后重试。";
    case "email_not_confirmed":
      return "邮箱尚未验证，请查收验证邮件，或重新发送。";
    case "user_already_exists":
      return "该邮箱已注册，请登录或找回密码。";
    case "weak_password":
      return "密码强度不足，请使用更长且不易猜测的密码。";
    case "same_password":
      return "新密码不能与原密码相同。";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "请求过于频繁，请稍后再试。";
    case "otp_expired":
      return "邮件链接已失效，请重新发送邮件。";
    default:
      return "操作未完成，请检查网络后重试；若仍失败，请稍后再试。";
  }
}

export function AccountGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(cloudClient));
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [recovery, setRecovery] = useState(
    () =>
      new URLSearchParams(window.location.hash.slice(1)).get("type") ===
      "recovery",
  );
  useEffect(() => {
    if (!cloudClient) return;
    let active = true;
    let authVersion = 0;
    setLoading(true);
    setError("");
    const {
      data: { subscription },
    } = cloudClient.auth.onAuthStateChange((event, next) => {
      if (!active) return;
      authVersion++;
      setSession(next);
      setLoading(false);
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      if (event === "SIGNED_OUT") setRecovery(false);
    });
    const expired = () => {
      authVersion++;
      setSession(null);
      setRecovery(false);
      setLoading(false);
      void cloudClient!.auth.signOut({ scope: "local" }).catch(() => undefined);
    };
    window.addEventListener("workbench-sign-in", expired);
    const initialVersion = authVersion;
    void cloudClient.auth
      .getSession()
      .then(({ data, error: sessionError }) => {
        if (!active || authVersion !== initialVersion) return;
        setSession(sessionError ? null : data.session);
        setError(sessionError ? "暂时无法确认登录状态，请重试。" : "");
        setLoading(false);
      })
      .catch(() => {
        if (!active || authVersion !== initialVersion) return;
        setError("暂时无法确认登录状态，请检查网络后重试。");
        setLoading(false);
      });
    return () => {
      active = false;
      subscription.unsubscribe();
      window.removeEventListener("workbench-sign-in", expired);
    };
  }, [retry]);
  if (cloudConfigurationError)
    return (
      <AccountFrame>
        <p role="alert">{cloudConfigurationError}</p>
      </AccountFrame>
    );
  if (!cloudClient) return children;
  if (loading || error)
    return (
      <AccountFrame>
        <p role="status">{loading ? "正在确认登录状态…" : error}</p>
        {error && <button onClick={() => setRetry(retry + 1)}>重试</button>}
      </AccountFrame>
    );
  if (recovery)
    return (
      <AccountFrame>
        <AccountForm recovery onRecovered={() => setRecovery(false)} />
      </AccountFrame>
    );
  if (!session)
    return (
      <AccountFrame>
        <AccountForm />
      </AccountFrame>
    );
  return (
    <SessionContext.Provider value={session}>
      <Fragment key={session.user.id}>{children}</Fragment>
    </SessionContext.Provider>
  );
}

function AccountFrame({ children }: { children: ReactNode }) {
  return (
    <div className="workbench-shell account-shell">
      <header className="account-header">
        <span className="brand">工作台</span>
        <ThemeMenu />
      </header>
      <main className="account-card">
        <p className="account-eyebrow">你的日常工作空间</p>
        {children}
      </main>
    </div>
  );
}

type Mode = "login" | "signup" | "reset";
function AccountForm({
  recovery = false,
  onRecovered,
}: {
  recovery?: boolean;
  onRecovered?: () => void;
}) {
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const heading = recovery
    ? "设置新密码"
    : mode === "signup"
      ? "创建账号"
      : mode === "reset"
        ? "找回密码"
        : "登录工作台";
  const switchMode = (next: Mode) => {
    setMode(next);
    setError("");
    setNotice("");
  };
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!cloudClient || pending) return;
    setError("");
    setNotice("");
    if (recovery && password !== confirmation) {
      setError("两次输入的密码不一致。");
      return;
    }
    setPending(true);
    try {
      if (recovery) {
        const result = await cloudClient.auth.updateUser({ password });
        if (result.error) throw result.error;
        setPassword("");
        setConfirmation("");
        onRecovered?.();
      } else if (mode === "login") {
        const result = await cloudClient.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (result.error) throw result.error;
      } else if (mode === "signup") {
        const result = await cloudClient.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: callbackUrl() },
        });
        if (result.error) throw result.error;
        if (!result.data.session)
          setNotice(
            "如该邮箱可以注册，验证邮件将发送到你的邮箱。请检查收件箱和垃圾邮件，验证后再登录。",
          );
      } else {
        const result = await cloudClient.auth.resetPasswordForEmail(
          email.trim(),
          { redirectTo: callbackUrl() },
        );
        if (result.error) throw result.error;
        setNotice(
          "如果该邮箱有可用账号，你将收到重设密码邮件。请检查收件箱和垃圾邮件。",
        );
      }
    } catch (failure) {
      setError(authError(failure));
    } finally {
      setPending(false);
    }
  }
  async function resend() {
    if (!cloudClient || pending) return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      const result = await cloudClient.auth.resend({
        type: "signup",
        email: email.trim(),
        options: { emailRedirectTo: callbackUrl() },
      });
      if (result.error) throw result.error;
      setNotice("如果该邮箱需要验证，你将收到新的验证邮件，请稍后查收。");
    } catch (failure) {
      setError(authError(failure));
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <h1>{heading}</h1>
      <p className="account-intro">
        {recovery
          ? "完成密码重设后，再进入你的工作台。"
          : "登录后访问属于你的账号工作区。"}
      </p>
      <form onSubmit={submit} className="account-form" aria-busy={pending}>
        {!recovery && (
          <label htmlFor="account-email">
            邮箱
            <input
              id="account-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              disabled={pending}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
        )}
        {(recovery || mode !== "reset") && (
          <label htmlFor="account-password">
            {recovery ? "新密码" : "密码"}
            <input
              aria-label={recovery ? "新密码" : "密码"}
              aria-describedby={
                recovery || mode === "signup"
                  ? "account-password-hint"
                  : undefined
              }
              id="account-password"
              name="password"
              type="password"
              autoComplete={
                recovery || mode === "signup"
                  ? "new-password"
                  : "current-password"
              }
              required
              minLength={recovery || mode === "signup" ? 8 : undefined}
              value={password}
              disabled={pending}
              onChange={(event) => setPassword(event.target.value)}
            />
            {(recovery || mode === "signup") && (
              <small id="account-password-hint">
                至少 8 个字符，建议使用独有的长密码。
              </small>
            )}
          </label>
        )}
        {recovery && (
          <label htmlFor="account-confirmation">
            确认新密码
            <input
              id="account-confirmation"
              name="password-confirmation"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={confirmation}
              disabled={pending}
              onChange={(event) => setConfirmation(event.target.value)}
            />
          </label>
        )}
        {error && (
          <p className="account-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="account-notice" role="status">
            {notice}
          </p>
        )}
        <button type="submit" disabled={pending}>
          {pending
            ? "正在处理…"
            : recovery
              ? "保存新密码"
              : mode === "login"
                ? "登录"
                : mode === "signup"
                  ? "注册"
                  : "发送重设邮件"}
        </button>
        {!recovery && (
          <div className="account-actions">
            {mode !== "login" && (
              <button
                type="button"
                disabled={pending}
                onClick={() => switchMode("login")}
              >
                返回登录
              </button>
            )}
            {mode === "login" && (
              <>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => switchMode("signup")}
                >
                  注册账号
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => switchMode("reset")}
                >
                  忘记密码？
                </button>
              </>
            )}
            {mode !== "reset" && (
              <button
                type="button"
                disabled={pending || !email.trim()}
                onClick={() => {
                  if (
                    document
                      .querySelector<HTMLInputElement>("#account-email")
                      ?.reportValidity()
                  )
                    void resend();
                }}
              >
                重发验证邮件
              </button>
            )}
          </div>
        )}
      </form>
    </>
  );
}

export function AccountMenu() {
  const session = useContext(SessionContext);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  if (!cloudClient || !session) return null;
  async function logout() {
    if (!cloudClient || pending) return;
    setPending(true);
    setError("");
    try {
      const result = await cloudClient.auth.signOut();
      if (result.error) throw result.error;
    } catch {
      setError("退出未完成，请检查网络后重试。");
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="cloud-account-menu">
      <span title={session.user.email}>{session.user.email ?? "已登录"}</span>
      <button type="button" disabled={pending} onClick={() => void logout()}>
        {pending ? "正在退出…" : "退出登录"}
      </button>
      {error && (
        <p role="alert" className="account-error">
          {error}
        </p>
      )}
    </div>
  );
}
