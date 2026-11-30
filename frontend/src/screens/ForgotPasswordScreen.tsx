import { useState, type FormEvent } from "react";
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, Mail } from "lucide-react";
import { AuthLayout } from "../components/AuthLayout";
import { sendPasswordReset } from "../services/authService";

interface ForgotPasswordScreenProps {
  apiOnline?: boolean;
  onNavigate: (path: "/login") => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ForgotPasswordScreen({
  apiOnline = true,
  onNavigate,
}: ForgotPasswordScreenProps) {
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSent(false);

    if (!EMAIL_RE.test(email.trim())) {
      setEmailError("Please enter a valid email address.");
      return;
    }
    setEmailError(null);

    setSubmitting(true);
    try {
      await sendPasswordReset(email);
      setSent(true);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Unable to send password reset email."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout apiOnline={apiOnline}>
      <div className="rounded-2xl bg-[#0A1F38]/45 backdrop-blur-md border border-sky-300/15 p-6 sm:p-8 shadow-[0_24px_64px_rgba(2,8,20,0.78)] ring-1 ring-inset ring-white/[0.06] space-y-6">
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#38BDF8]">
            Credential Recovery / Reset
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Forgot password?
          </h1>
          <p className="text-sm text-slate-300/85">
            Enter your account email and we will send a password reset link.
          </p>
        </div>

        {formError && (
          <div
            role="alert"
            className="rounded-xl bg-red-500/15 border border-red-400/30 px-3.5 py-2.5 text-xs text-red-100 flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-300" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        {sent && (
          <div
            role="status"
            className="rounded-xl bg-emerald-500/15 border border-emerald-400/30 px-3.5 py-3 text-xs text-emerald-100 flex items-start gap-2.5"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-300" aria-hidden="true" />
            <span>
              Password reset link sent to <strong>{email.trim()}</strong>. Check your
              inbox and spam folder to complete recovery.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="reset-email"
              className="block text-xs font-medium text-slate-200"
            >
              Email
            </label>
            <div className="relative">
              <Mail
                className="w-4 h-4 text-sky-300/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="reset-email"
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
            {emailError && <p className="text-xs text-red-300">{emailError}</p>}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-[#38BDF8]/90 hover:bg-[#38BDF8] disabled:opacity-50 disabled:cursor-not-allowed text-[#061426] font-semibold text-sm py-2.5 px-4 transition-all flex items-center justify-center gap-2 shadow-lg shadow-sky-950/50 hover:shadow-[0_0_24px_rgba(56,189,248,0.42)] cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Mail className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{submitting ? "Sending Reset Link..." : "Send Reset Link"}</span>
          </button>
        </form>

        <div className="pt-2 border-t border-sky-300/15 text-center">
          <button
            type="button"
            onClick={() => onNavigate("/login")}
            className="inline-flex items-center gap-1.5 text-xs text-[#38BDF8] hover:text-sky-200 font-medium transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Sign in</span>
          </button>
        </div>
      </div>
    </AuthLayout>
  );
}
