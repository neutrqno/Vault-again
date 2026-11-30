import { useState, type FormEvent } from "react";
import { AlertCircle, ExternalLink, Eye, EyeOff, Loader2, Lock, User } from "lucide-react";
import { AuthLayout } from "../components/AuthLayout";
import {
  AuthActionError,
  login,
  loginWithGoogle,
  type AuthUser,
} from "../services/authService";

import firebaseConfig from "../../../firebase-applet-config.json";

interface LoginScreenProps {
  apiOnline?: boolean;
  sessionNotice?: string | null;
  onSuccess: (user: AuthUser) => void;
  onNavigate: (path: "/register" | "/forgot-password") => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FIREBASE_PROVIDERS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

export function LoginScreen({
  apiOnline = true,
  sessionNotice = null,
  onSuccess,
  onNavigate,
}: LoginScreenProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberDevice, setRememberDevice] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formErrorCode, setFormErrorCode] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);

  const validate = (): boolean => {
    let valid = true;
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !EMAIL_RE.test(trimmedEmail)) {
      setEmailError("Please enter a valid email address.");
      valid = false;
    } else {
      setEmailError(null);
    }

    if (password.length < 8) {
      setPasswordError("Password must be at least 8 characters.");
      valid = false;
    } else {
      setPasswordError(null);
    }
    return valid;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormErrorCode(null);
    if (!validate()) return;

    setSubmitting(true);
    try {
      const user = await login(email, password, rememberDevice);
      onSuccess(user);
    } catch (err) {
      setFormErrorCode(err instanceof AuthActionError ? err.code : null);
      setFormError(
        err instanceof Error
          ? err.message
          : "Invalid credentials. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setFormError(null);
    setFormErrorCode(null);
    setGoogleSubmitting(true);
    try {
      const user = await loginWithGoogle(rememberDevice);
      onSuccess(user);
    } catch (err) {
      setFormErrorCode(err instanceof AuthActionError ? err.code : null);
      setFormError(
        err instanceof Error
          ? err.message
          : "Google sign-in failed. Please try again."
      );
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const busy = submitting || googleSubmitting;

  return (
    <AuthLayout apiOnline={apiOnline}>
      <div className="rounded-2xl bg-[#0A1F38]/45 backdrop-blur-md border border-sky-300/15 p-6 sm:p-8 shadow-[0_24px_64px_rgba(2,8,20,0.78)] ring-1 ring-inset ring-white/[0.06] space-y-6">
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#38BDF8]">
            Secure Access / Authentication
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Sign in to VAULT
          </h1>
          <p className="text-sm text-slate-300/85">
            Enter your credentials to access the operations center.
          </p>
        </div>

        {sessionNotice && !formError && (
          <div
            role="status"
            className="rounded-xl bg-amber-500/15 border border-amber-400/30 px-3.5 py-2.5 text-xs text-amber-200 flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" aria-hidden="true" />
            <span>{sessionNotice}</span>
          </div>
        )}

        {formError && (
          <div
            role="alert"
            className="rounded-xl bg-red-500/15 border border-red-400/30 px-3.5 py-3 text-xs text-red-100 flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-300" aria-hidden="true" />
            <span className="space-y-2 block">
              <span className="block leading-relaxed">{formError}</span>
              {formErrorCode === "auth/operation-not-allowed" && (
                <span className="flex flex-wrap items-center gap-3 pt-0.5">
                  <a
                    href={FIREBASE_PROVIDERS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#38BDF8] hover:text-sky-200 underline font-medium"
                  >
                    <span>Enable Email/Password in Firebase</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </span>
              )}
              {(formErrorCode === "auth/invalid-credential" ||
                formErrorCode === "auth/user-not-found") && (
                <button
                  type="button"
                  onClick={() => onNavigate("/register")}
                  className="text-[#38BDF8] hover:text-sky-200 underline font-medium cursor-pointer block"
                >
                  Need an account? Register here →
                </button>
              )}
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {/* Email or Username */}
          <div className="space-y-1.5">
            <label
              htmlFor="login-email"
              className="block text-xs font-medium text-slate-200"
            >
              Email or Username
            </label>
            <div className="relative">
              <User
                className="w-4 h-4 text-sky-300/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (emailError) setEmailError(null);
                }}
                placeholder="operator@domain.com"
                className={`auth-input w-full rounded-xl bg-[#061426]/65 border pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-slate-400/75 transition-all ${
                  emailError
                    ? "border-red-400/70"
                    : "border-sky-300/15 hover:border-sky-300/30"
                }`}
              />
            </div>
            {emailError && (
              <p className="text-xs text-red-300">{emailError}</p>
            )}
          </div>

          {/* Password */}
          <div className="space-y-1.5">
            <label
              htmlFor="login-password"
              className="block text-xs font-medium text-slate-200"
            >
              Password
            </label>
            <div className="relative">
              <Lock
                className="w-4 h-4 text-sky-300/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (passwordError) setPasswordError(null);
                }}
                placeholder="Enter your password"
                className={`auth-input w-full rounded-xl bg-[#061426]/65 border pl-10 pr-10 py-2.5 text-sm text-white placeholder:text-slate-400/75 transition-all ${
                  passwordError
                    ? "border-red-400/70"
                    : "border-sky-300/15 hover:border-sky-300/30"
                }`}
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-300/80 hover:text-white transition-colors cursor-pointer p-1"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {passwordError && (
              <p className="text-xs text-red-300">{passwordError}</p>
            )}
          </div>

          {/* Remember + Forgot Password */}
          <div className="flex items-center justify-between gap-3 text-xs pt-0.5">
            <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberDevice}
                onChange={(e) => setRememberDevice(e.target.checked)}
                className="w-4 h-4 rounded border-sky-300/25 bg-[#061426]/70 accent-[#38BDF8] cursor-pointer"
              />
              <span>Remember this device</span>
            </label>
            <button
              type="button"
              onClick={() => onNavigate("/forgot-password")}
              className="text-[#38BDF8] hover:text-sky-200 font-medium transition-colors cursor-pointer"
            >
              Forgot password?
            </button>
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#38BDF8]/90 hover:bg-[#38BDF8] disabled:opacity-50 disabled:cursor-not-allowed text-[#061426] font-semibold text-sm py-2.5 px-4 transition-all flex items-center justify-center gap-2 shadow-lg shadow-sky-950/50 hover:shadow-[0_0_24px_rgba(56,189,248,0.42)] cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Lock className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{submitting ? "Signing In..." : "Sign In"}</span>
          </button>
        </form>

        <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-slate-400">
          <div className="h-px flex-1 bg-sky-300/15" />
          <span>or</span>
          <div className="h-px flex-1 bg-sky-300/15" />
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={handleGoogleSignIn}
          className="w-full rounded-xl bg-[#061426]/55 hover:bg-[#061426]/80 border border-sky-300/20 hover:border-sky-300/40 disabled:opacity-50 disabled:cursor-not-allowed text-slate-100 font-medium text-sm py-2.5 px-4 transition-all flex items-center justify-center gap-2.5 cursor-pointer"
        >
          {googleSubmitting ? (
            <Loader2 className="w-4 h-4 animate-spin text-[#38BDF8]" aria-hidden="true" />
          ) : (
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
          )}
          <span>{googleSubmitting ? "Connecting Google..." : "Continue with Google"}</span>
        </button>

        <div className="pt-2 border-t border-sky-300/15 text-center text-xs text-slate-300/85">
          New to VAULT?{" "}
          <button
            type="button"
            onClick={() => onNavigate("/register")}
            className="text-[#38BDF8] hover:text-sky-200 font-medium transition-colors cursor-pointer"
          >
            Create account
          </button>
        </div>
      </div>
    </AuthLayout>
  );
}
