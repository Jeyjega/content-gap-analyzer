import Head from "next/head";
import Link from "next/link";
import { useEffect, useState } from "react";
import Layout from "@/components/Layout";
import { supabase } from "@/lib/supabaseClient";

function getUrlError() {
  if (typeof window === "undefined") return null;

  const searchParams = new URLSearchParams(window.location.search);
  const hashParams = window.location.hash
    ? new URLSearchParams(window.location.hash.substring(1))
    : new URLSearchParams();

  const errorCode =
    searchParams.get("error_code") || hashParams.get("error_code");
  const error = searchParams.get("error") || hashParams.get("error");
  const errorDescription =
    searchParams.get("error_description") ||
    hashParams.get("error_description");

  if (!errorCode && !error) return null;

  if (errorCode === "otp_expired") {
    return {
      title: "Reset Link Expired",
      message:
        "This password reset link has expired or has already been used. Please request a new reset link to continue.",
    };
  }

  return {
    title: "Invalid Reset Link",
    message: errorDescription
      ? decodeURIComponent(errorDescription.replace(/\+/g, " "))
      : "We could not verify this password reset link. Please request a new one and try again.",
  };
}

function hasRecoveryParamsInUrl() {
  if (typeof window === "undefined") return false;
  const search = window.location.search || "";
  const hash = window.location.hash || "";
  return (
    hash.includes("type=recovery") ||
    hash.includes("access_token=") ||
    search.includes("type=recovery") ||
    search.includes("code=")
  );
}

export default function ResetPasswordPage() {
  const [status, setStatus] = useState("checking"); // checking | ready | invalid | success
  const [linkError, setLinkError] = useState(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;

    const urlError = getUrlError();
    if (urlError) {
      setLinkError(urlError);
      setStatus("invalid");
      return;
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      if (event === "PASSWORD_RECOVERY" || (session && (event === "SIGNED_IN" || event === "INITIAL_SESSION"))) {
        setStatus((prev) => (prev === "success" ? prev : "ready"));
      }
    });

    const waitMs = hasRecoveryParamsInUrl() ? 4000 : 1200;
    const fallbackTimer = setTimeout(() => {
      if (!active) return;
      setStatus((prev) => {
        if (prev === "checking") {
          setLinkError({
            title: "Reset Link Expired or Missing",
            message:
              "We couldn't find an active password recovery session. Please request a new reset link from the sign-in page.",
          });
          return "invalid";
        }
        return prev;
      });
    }, waitMs);

    supabase.auth.getSession().then(({ data: { session }, error: sessionError }) => {
      if (!active) return;
      if (sessionError) {
        setLinkError({
          title: "Verification Failed",
          message:
            sessionError.message ||
            "Unable to verify your reset link. Please request a new one.",
        });
        setStatus("invalid");
        clearTimeout(fallbackTimer);
        return;
      }
      if (session) {
        setStatus((prev) => (prev === "success" ? prev : "ready"));
        clearTimeout(fallbackTimer);
      }
    });

    return () => {
      active = false;
      clearTimeout(fallbackTimer);
      subscription.unsubscribe();
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setIsLoading(true);

    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateError) throw updateError;

      if (typeof window !== "undefined") {
        sessionStorage.removeItem("supabase-auth-recovery");
      }

      setStatus("success");

      setTimeout(() => {
        window.location.href = "/dashboard";
      }, 2000);
    } catch (err) {
      setError(err?.message || "Failed to update password. Please try again.");
      setIsLoading(false);
    }
  };

  return (
    <Layout bgClass="bg-[#080809]" headerVariant="dark">
      <Head>
        <title>Reset Password | GapGens</title>
        <meta name="description" content="Set a new password for your GapGens account." />
      </Head>

      <div className="relative min-h-[calc(100vh-8rem)] flex items-center justify-center px-4 py-16 overflow-hidden">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-[#10B981]/10 rounded-full blur-[120px] pointer-events-none" />
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-emerald-500/5 rounded-full blur-[120px] pointer-events-none" />

        <div className="w-full max-w-md relative z-10">
          {status === "checking" && (
            <div className="bg-[#0D1117] border border-white/10 rounded-none p-8 md:p-10 text-center">
              <div className="w-10 h-10 border-2 border-white/15 border-t-[#10B981] rounded-none animate-spin mx-auto mb-5" />
              <p className="font-mono text-xs uppercase tracking-widest text-slate-400">
                Verifying reset link...
              </p>
            </div>
          )}

          {status === "invalid" && (
            <div className="bg-[#0D1117] border border-red-500/30 rounded-none p-8 md:p-10 text-center">
              <div className="w-12 h-12 bg-red-500/10 border border-red-500/40 rounded-none flex items-center justify-center mx-auto mb-5">
                <svg
                  className="w-6 h-6 text-red-400"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                  />
                </svg>
              </div>
              <h1 className="font-display text-2xl font-bold text-white uppercase tracking-tight mb-3">
                {linkError?.title || "Invalid Reset Link"}
              </h1>
              <p className="text-sm text-slate-400 leading-relaxed mb-8">
                {linkError?.message ||
                  "This link is no longer valid. Please request a new password reset email."}
              </p>
              <Link
                href="/login"
                className="inline-flex w-full items-center justify-center bg-[#10B981] text-[#080809] hover:bg-[#059669] border border-[#10B981] font-mono text-xs font-bold uppercase tracking-widest py-3 px-6 rounded-none transition-colors"
              >
                Request New Reset Link
              </Link>
            </div>
          )}

          {status === "success" && (
            <div className="bg-[#0D1117] border border-[#10B981]/40 rounded-none p-8 md:p-10 text-center">
              <div className="w-12 h-12 bg-[#10B981]/10 border border-[#10B981] rounded-none flex items-center justify-center mx-auto mb-5">
                <svg
                  className="w-6 h-6 text-[#10B981]"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M5 13l4 4L19 7"
                  />
                </svg>
              </div>
              <h1 className="font-display text-2xl font-bold text-white uppercase tracking-tight mb-2">
                Password Updated
              </h1>
              <p className="text-sm text-slate-400 mb-6">
                Your password has been changed successfully.
              </p>
              <p className="font-mono text-[11px] uppercase tracking-widest text-[#10B981] animate-pulse mb-6">
                Redirecting to dashboard...
              </p>
              <a
                href="/dashboard"
                className="inline-flex w-full items-center justify-center bg-transparent text-white hover:border-[#10B981] hover:text-[#10B981] border border-white/20 font-mono text-xs uppercase tracking-widest py-3 px-6 rounded-none transition-colors"
              >
                Go to Dashboard
              </a>
            </div>
          )}

          {status === "ready" && (
            <div>
              <div className="text-center mb-8">
                <span className="inline-block font-mono text-[10px] uppercase tracking-[0.2em] text-[#10B981] bg-[#10B981]/10 border border-[#10B981]/30 px-3 py-1 mb-4">
                  Account Recovery
                </span>
                <h1 className="font-display text-3xl font-bold text-white uppercase tracking-tight">
                  Set New Password
                </h1>
                <p className="text-sm text-slate-400 mt-2">
                  Choose a strong password of at least 8 characters.
                </p>
              </div>

              <div className="bg-[#0D1117] border border-white/10 rounded-none p-6 md:p-8 shadow-2xl">
                <form onSubmit={handleSubmit} className="space-y-5">
                  <div>
                    <label
                      htmlFor="newPassword"
                      className="block font-mono text-[11px] uppercase tracking-widest text-slate-300 mb-2"
                    >
                      New Password
                    </label>
                    <input
                      id="newPassword"
                      type="password"
                      name="newPassword"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      className="w-full px-4 py-3 rounded-none bg-[#080809] border border-white/10 text-white font-mono text-sm placeholder-slate-600 focus:outline-none focus:border-[#10B981] focus:ring-0 transition-all"
                      placeholder="Minimum 8 characters"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="confirmPassword"
                      className="block font-mono text-[11px] uppercase tracking-widest text-slate-300 mb-2"
                    >
                      Confirm Password
                    </label>
                    <input
                      id="confirmPassword"
                      type="password"
                      name="confirmPassword"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      className="w-full px-4 py-3 rounded-none bg-[#080809] border border-white/10 text-white font-mono text-sm placeholder-slate-600 focus:outline-none focus:border-[#10B981] focus:ring-0 transition-all"
                      placeholder="Re-enter new password"
                    />
                  </div>

                  {error && (
                    <div className="p-3 bg-red-500/10 border border-red-500/50 rounded-none text-xs font-mono text-red-400 uppercase tracking-widest">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full bg-[#10B981] text-[#080809] hover:bg-[#059669] border border-[#10B981] font-mono text-xs font-bold uppercase tracking-widest py-3 px-6 rounded-none transition-colors disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center"
                  >
                    {isLoading ? (
                      <div className="w-5 h-5 border-2 border-[#080809]/30 border-t-[#080809] rounded-none animate-spin" />
                    ) : (
                      "Update Password"
                    )}
                  </button>

                  <div className="text-center pt-1">
                    <Link
                      href="/login"
                      className="font-mono text-[11px] uppercase tracking-widest text-slate-500 hover:text-white transition-colors"
                    >
                      Back to Sign In
                    </Link>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
