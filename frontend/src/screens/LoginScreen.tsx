import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlertCircle, ExternalLink, Eye, EyeOff, Loader2, Shield } from "lucide-react";
import { LiquidBackground } from "../components/LiquidBackground";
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
  const [isShaking, setIsShaking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const sheenRef = useRef<HTMLDivElement | null>(null);

  // Subtle 3D tilt (max ~3 deg) + specular surface sheen on desktop fine pointers
  useEffect(() => {
    const card = cardRef.current;
    const sheen = sheenRef.current;
    if (!card || !sheen) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finePointerQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
    if (motionQuery.matches || !finePointerQuery.matches) return;

    let targetRx = 0;
    let targetRy = 0;
    let currentRx = 0;
    let currentRy = 0;
    let targetSx = 50;
    let targetSy = 50;
    let currentSx = 50;
    let currentSy = 50;
    let targetOpacity = 0;
    let currentOpacity = 0;
    let rafId = 0;
    let running = false;

    const animate = () => {
      const ease = 0.08;
      currentRx += (targetRx - currentRx) * ease;
      currentRy += (targetRy - currentRy) * ease;
      currentSx += (targetSx - currentSx) * ease;
      currentSy += (targetSy - currentSy) * ease;
      currentOpacity += (targetOpacity - currentOpacity) * ease;

      card.style.transform = `perspective(1200px) rotateX(${currentRx.toFixed(3)}deg) rotateY(${currentRy.toFixed(3)}deg)`;
      sheen.style.opacity = currentOpacity.toFixed(3);
      sheen.style.background = `radial-gradient(380px circle at ${currentSx.toFixed(1)}% ${currentSy.toFixed(1)}%, rgba(59, 130, 246, 0.08), transparent 68%)`;

      const settled =
        Math.abs(targetRx - currentRx) < 0.01 &&
        Math.abs(targetRy - currentRy) < 0.01 &&
        Math.abs(targetSx - currentSx) < 0.05 &&
        Math.abs(targetSy - currentSy) < 0.05 &&
        Math.abs(targetOpacity - currentOpacity) < 0.005;

      if (!settled) {
        rafId = window.requestAnimationFrame(animate);
      } else {
        running = false;
      }
    };

    const ensureLoop = () => {
      if (!running && !motionQuery.matches) {
        running = true;
        rafId = window.requestAnimationFrame(animate);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const rect = card.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 2));
      const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * 2));

      // Very understated tilt (max 1.8deg) so it feels calm and grounded
      targetRx = -ny * 1.8;
      targetRy = nx * 1.8;
      targetSx = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
      targetSy = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
      targetOpacity = 1;
      ensureLoop();
    };

    const handlePointerLeave = () => {
      targetRx = 0;
      targetRy = 0;
      targetOpacity = 0;
      ensureLoop();
    };

    const handleMotionChange = () => {
      if (motionQuery.matches) {
        window.cancelAnimationFrame(rafId);
        running = false;
        card.style.transform = "";
        sheen.style.opacity = "0";
      }
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.addEventListener("mouseleave", handlePointerLeave);
    motionQuery.addEventListener("change", handleMotionChange);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("mouseleave", handlePointerLeave);
      motionQuery.removeEventListener("change", handleMotionChange);
      card.style.transform = "";
    };
  }, []);

  const triggerShake = () => {
    setIsShaking(false);
    window.requestAnimationFrame(() => {
      setIsShaking(true);
    });
  };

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
    if (!validate()) {
      triggerShake();
      return;
    }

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
      triggerShake();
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
      triggerShake();
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const busy = submitting || googleSubmitting;

  return (
    <div className="vault-login-shell relative min-h-screen w-full overflow-hidden flex items-center justify-center px-4 py-8 sm:px-6">
      <LiquidBackground />

      <main className="relative z-10 w-[90vw] max-w-[450px] vault-login-entrance">
        <div
          className={isShaking ? "vault-login-shake" : undefined}
          onAnimationEnd={() => setIsShaking(false)}
        >
          <div
            ref={cardRef}
            className="vault-glass-card relative overflow-hidden rounded-[28px] p-6 sm:p-8 transition-[box-shadow] duration-200 will-change-transform"
          >
            {/* Subtle cursor-following reflection layer */}
            <div
              ref={sheenRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-0"
            />

            <div className="relative z-10 space-y-6">
              {/* Brand header matching web app sidebar */}
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[#3B82F6]/15 border border-[#3B82F6]/30 flex items-center justify-center shrink-0">
                    <Shield className="w-4 h-4 text-[#60A5FA]" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[15px] font-semibold tracking-tight text-white leading-tight">
                      VAULT
                    </span>
                    <span className="block text-[10px] font-medium uppercase tracking-[0.16em] text-[#60A5FA] mt-0.5">
                      INTELLIGENT STEGANOGRAPHY
                    </span>
                  </div>
                </div>

                <h1 className="text-[28px] font-semibold tracking-tight text-white leading-tight">
                  Login
                </h1>
              </div>

              {sessionNotice && !formError && (
                <div
                  role="status"
                  className="rounded-2xl bg-[#3B82F6]/12 border border-[#3B82F6]/30 px-4 py-3 text-xs text-slate-200 flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#60A5FA]" aria-hidden="true" />
                  <span className="leading-relaxed">{sessionNotice}</span>
                </div>
              )}

              {formError && (
                <div
                  role="alert"
                  className="rounded-2xl bg-red-500/15 border border-red-400/35 px-4 py-3 text-xs text-red-100 flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-300" aria-hidden="true" />
                  <div className="space-y-2">
                    <p className="leading-relaxed">{formError}</p>
                    {formErrorCode === "auth/operation-not-allowed" && (
                      <a
                        href={FIREBASE_PROVIDERS_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#60A5FA] hover:text-white underline font-medium"
                      >
                        <span>Enable Email/Password in Firebase</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                    {(formErrorCode === "auth/invalid-credential" ||
                      formErrorCode === "auth/user-not-found") && (
                      <button
                        type="button"
                        onClick={() => onNavigate("/register")}
                        className="block text-[#60A5FA] hover:text-white underline font-medium cursor-pointer"
                      >
                        Register for free
                      </button>
                    )}
                  </div>
                </div>
              )}

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                {/* Email */}
                <div className="space-y-2">
                  <label
                    htmlFor="login-email"
                    className="block text-[13px] font-medium text-slate-200"
                  >
                    Email
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (emailError) setEmailError(null);
                    }}
                    placeholder="username@gmail.com"
                    aria-invalid={emailError ? "true" : "false"}
                    aria-describedby={emailError ? "login-email-error" : undefined}
                    className={`vault-login-input w-full rounded-[14px] px-4 py-3 text-sm ${
                      emailError ? "!border-red-400/75" : ""
                    }`}
                  />
                  {emailError && (
                    <p id="login-email-error" className="text-xs text-red-300">
                      {emailError}
                    </p>
                  )}
                </div>

                {/* Password */}
                <div className="space-y-2">
                  <label
                    htmlFor="login-password"
                    className="block text-[13px] font-medium text-slate-200"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (passwordError) setPasswordError(null);
                      }}
                      placeholder="Password"
                      aria-invalid={passwordError ? "true" : "false"}
                      aria-describedby={passwordError ? "login-password-error" : undefined}
                      className={`vault-login-input w-full rounded-[14px] pl-4 pr-11 py-3 text-sm ${
                        passwordError ? "!border-red-400/75" : ""
                      }`}
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {passwordError && (
                    <p id="login-password-error" className="text-xs text-red-300">
                      {passwordError}
                    </p>
                  )}
                </div>

                {/* Persistence + Forgot password */}
                <div className="flex items-center justify-between gap-3 pt-0.5 text-xs">
                  <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberDevice}
                      onChange={(e) => setRememberDevice(e.target.checked)}
                      className="w-4 h-4 rounded border-white/25 bg-[#0B0F1A] accent-[#3B82F6] cursor-pointer"
                    />
                    <span>Remember me</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => onNavigate("/forgot-password")}
                    className="text-[#60A5FA] hover:text-slate-100 font-medium transition-colors cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>

                {/* Primary Submit matching web app blue */}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-[14px] bg-[#2563EB] hover:bg-[#3B82F6] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.985] disabled:opacity-50 disabled:pointer-events-none text-white font-semibold text-sm py-3 px-4 transition-all duration-150 flex items-center justify-center gap-2 shadow-sm cursor-pointer mt-2"
                >
                  {submitting && (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  )}
                  <span>{submitting ? "Signing in..." : "Sign in"}</span>
                </button>
              </form>

              {/* Divider */}
              <div className="flex items-center gap-3 text-xs text-slate-400">
                <div className="h-px flex-1 bg-white/10" />
                <span>or continue with</span>
                <div className="h-px flex-1 bg-white/10" />
              </div>

              {/* Google Sign-In matching calm dark surface */}
              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleSignIn}
                className="w-full rounded-[14px] bg-[#0B0F1A]/85 hover:bg-[#161F33] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.985] disabled:opacity-50 disabled:pointer-events-none border border-white/15 hover:border-white/25 text-slate-100 font-medium text-sm py-3 px-4 transition-all duration-150 flex items-center justify-center gap-2.5 cursor-pointer"
              >
                {googleSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#60A5FA]" aria-hidden="true" />
                ) : (
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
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

              {/* Register link */}
              <p className="text-center text-xs text-slate-400">
                Don&apos;t have an account yet?{" "}
                <button
                  type="button"
                  onClick={() => onNavigate("/register")}
                  className="text-[#60A5FA] hover:text-white font-semibold underline underline-offset-2 transition-colors cursor-pointer"
                >
                  Register for free
                </button>
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
