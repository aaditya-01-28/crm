"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, EyeOff, Mail, KeyRound, X, CheckCircle2, ArrowRight, ShieldAlert, ShieldCheck, UserCheck } from "lucide-react";
import { APP_VERSION } from "@/lib/version";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);

  // Forgot password modal state
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotNotes, setForgotNotes] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotMessage, setForgotMessage] = useState("");
  const [isRequestRaised, setIsRequestRaised] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  // Forced new permanent password modal state (when logging in with a temporary password)
  const [showSetNewPasswordModal, setShowSetNewPasswordModal] = useState(false);
  const [tempCreds, setTempCreds] = useState<{ email: string; password: string } | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [settingNewPassword, setSettingNewPassword] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("mustChangePassword") === "true") {
        setShowSetNewPasswordModal(true);
        toast.info("Please create your new permanent password before proceeding.");
      }
    }
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Login failed");
        return;
      }

      // Check if user is logging in with a temporary password and must set a new permanent password
      if (data.mustChangePassword) {
        setTempCreds({ email: email.trim(), password });
        setShowSetNewPasswordModal(true);
        toast.info("Temporary password verified. Please set your new permanent password.");
        return;
      }

      toast.success(`Welcome back, ${data.user.fullName}!`);
      router.push("/dashboard");
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSetNewPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!newPassword || newPassword.length < 12) {
      toast.error("New password must be at least 12 characters with uppercase, lowercase, and numbers/symbols");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }

    setSettingNewPassword(true);
    try {
      const res = await fetch("/api/auth/update-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newPassword,
          email: tempCreds?.email,
          temporaryPassword: tempCreds?.password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to update password");
        return;
      }

      toast.success("Permanent password created successfully! Welcome to Textora Engage.");
      setShowSetNewPasswordModal(false);
      router.push("/dashboard");
      router.refresh();
    } catch {
      toast.error("Network error while setting new password. Please try again.");
    } finally {
      setSettingNewPassword(false);
    }
  }

  async function handleForgotPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!forgotEmail.trim()) {
      toast.error("Please enter your registered email address");
      return;
    }

    setForgotLoading(true);
    setForgotMessage("");
    setIsRequestRaised(false);
    setIsSuperAdmin(false);

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: forgotEmail.trim(),
          notes: forgotNotes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to process request");
        return;
      }

      setForgotMessage(data.message || "Password reset request processed.");
      if (data.isRequestRaised) {
        setIsRequestRaised(true);
        toast.success("Request raised to Level 3 Super Admin!");
      } else if (data.isSuperAdmin) {
        setIsSuperAdmin(true);
        toast.success("Reset instructions dispatched to your email!");
      } else {
        setIsRequestRaised(true);
        toast.success(data.message || "Request processed. Check your email or administrator.");
      }
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setForgotLoading(false);
    }
  }

  function openForgotModal() {
    setForgotEmail(email || "");
    setForgotNotes("");
    setForgotMessage("");
    setIsRequestRaised(false);
    setIsSuperAdmin(false);
    setShowForgotModal(true);
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] grid lg:grid-cols-2">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex flex-col justify-between bg-[#0b0f17] text-white p-12 border-r border-white/10 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)",
            backgroundSize: "40px 40px",
          }}
        />
        <div className="relative z-10 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center">
            <img src="/icon.png" alt="Textora" className="h-6 w-6 object-contain" />
          </div>
          <div>
            <p className="font-semibold text-base tracking-tight">Textora Engage</p>
            <p className="text-xs text-slate-400">Cloud telephony &amp; sales CRM</p>
          </div>
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <h1 className="text-3xl font-semibold tracking-tight leading-snug text-white">
            Every call, follow-up, and deal in one fast workspace.
          </h1>
          <div className="space-y-3 text-sm text-slate-300">
            <div className="flex items-center gap-3">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />
              <span>Push-to-dial sync with Textora Dialer Android app</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />
              <span>Live pipeline tracking, GST quotes, and payment verification</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />
              <span>Real-time callback &amp; product demo reminders</span>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-slate-400 font-mono">
          <span>Textora Technologies Pvt Ltd</span>
          <span>v{APP_VERSION}</span>
        </div>
      </div>

      {/* Right Sign-in Panel */}
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          {/* Mobile Brand Header */}
          <div className="text-center mb-6 lg:hidden">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] mb-3">
              <img
                src="/icon.png"
                alt="Textora Technologies"
                className="h-7 w-7 object-contain"
              />
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              Textora Engage
            </h1>
            <p className="text-[var(--text-muted)] mt-1 text-xs">
              Sales &amp; follow-up CRM
            </p>
          </div>

          {/* Login Card */}
          <div className="bg-[var(--bg-surface-1)] rounded-2xl border border-[var(--border-hairline)] shadow-[0_4px_20px_rgba(15,23,42,0.06)] dark:shadow-none p-7 sm:p-8">
            <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-1">
              Sign in
            </h2>
            <p className="text-xs text-[var(--text-muted)] mb-6">
              Enter your Textora credentials to access your console
            </p>

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Work email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="Enter your work mail"
                  className="w-full px-3.5 py-2.5 border border-[var(--border-hairline)] rounded-lg text-sm bg-[var(--bg-surface-2)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] transition"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={openForgotModal}
                    className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPw ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 border border-[var(--border-hairline)] rounded-lg text-sm pr-10 bg-[var(--bg-surface-2)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw(!showPw)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {showPw ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-[var(--accent-fg)] font-medium py-2.5 rounded-lg transition text-sm flex items-center justify-center gap-2 mt-2 cursor-pointer"
              >
                {loading ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Signing in...
                  </>
                ) : (
                  "Sign in to console"
                )}
              </button>
            </form>

            <div className="mt-6 pt-4 border-t border-[var(--border-hairline)] text-center space-y-1">
              <div className="flex items-center justify-center gap-1.5 text-xs font-mono text-[var(--text-muted)]">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                <span>Textora Engage v{APP_VERSION}</span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Textora Technologies Pvt Ltd
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Forgot Password Modal */}
      {showForgotModal && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
          <div className="bg-[var(--bg-surface-1)] rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-[var(--border-hairline)]">
            <div className="bg-gradient-to-r from-slate-900 to-emerald-950 px-6 py-4 flex items-center justify-between text-white border-b border-emerald-500/20">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-emerald-400" />
                <h3 className="font-bold text-sm tracking-wide">
                  Account Password Assistance
                </h3>
              </div>
              <button
                onClick={() => setShowForgotModal(false)}
                className="text-[var(--text-muted)] hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6">
              {forgotMessage ? (
                <div className="space-y-4 text-center py-2">
                  {isRequestRaised ? (
                    <>
                      <div className="w-12 h-12 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center mx-auto shadow-xs">
                        <ShieldAlert className="w-6 h-6" />
                      </div>
                      <div>
                        <h4 className="font-bold text-[var(--text-primary)] text-base">
                          Request Forwarded to Super Admin
                        </h4>
                        <span className="inline-block mt-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
                          Level 1 & Level 2 Security Protocol
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed max-w-sm mx-auto">
                        {forgotMessage}
                      </p>
                      <div className="p-3 bg-[var(--bg-surface-2)] border border-[var(--border-hairline)] rounded-xl text-left text-xs space-y-1">
                        <span className="font-bold text-[var(--text-primary)] block flex items-center gap-1.5">
                          <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                          Next Step:
                        </span>
                        <p className="text-[var(--text-secondary)] text-[11px]">
                          Your organization&apos;s Level 3 Super Admin has been notified. They can set a new password for you from the <strong>Team Management</strong> console.
                        </p>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="w-12 h-12 rounded-full bg-emerald-100 text-[var(--accent)] flex items-center justify-center mx-auto shadow-xs">
                        <CheckCircle2 className="w-6 h-6" />
                      </div>
                      <div>
                        <h4 className="font-bold text-[var(--text-primary)] text-base">
                          Temporary Password Sent!
                        </h4>
                        <span className="inline-block mt-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                          Level 3 Super Admin Security
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed max-w-sm mx-auto">
                        {forgotMessage}
                      </p>
                      <div className="p-3.5 bg-emerald-50/70 border border-emerald-200/80 rounded-xl text-left text-xs space-y-1.5">
                        <span className="font-bold text-emerald-950 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                          Next Step:
                        </span>
                        <p className="text-emerald-800 text-[11px] leading-relaxed">
                          1. Open your email inbox to retrieve your temporary login password.<br />
                          2. Click <strong>&quot;Return to Sign In&quot;</strong> below and sign in using your temporary password.<br />
                          3. You will immediately be prompted to create your new permanent password.
                        </p>
                      </div>
                    </>
                  )}

                  <button
                    onClick={() => setShowForgotModal(false)}
                    className="w-full bg-slate-900 hover:bg-slate-800 text-white font-semibold py-2.5 rounded-xl transition text-xs shadow-xs cursor-pointer mt-2"
                  >
                    Return to Sign In
                  </button>
                </div>
              ) : (
                <form onSubmit={handleForgotPassword} className="space-y-4">
                  <div className="p-3 bg-emerald-50/70 border border-emerald-200/80 rounded-xl text-xs space-y-1">
                    <span className="font-bold text-emerald-950 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent)]" />
                      Role-Based Access Policy:
                    </span>
                    <p className="text-emerald-800 text-[11px] leading-relaxed">
                      Level 1 & Level 2 team members can submit a request here to be processed by a Level 3 Super Admin. Level 3 Super Admins will receive a direct reset link.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
                      Registered Work Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="email"
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        required
                        placeholder="aaditya@textorasms.com"
                        className="w-full pl-10 pr-3.5 py-2.5 border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--accent)] focus:border-transparent transition text-sm bg-[var(--bg-surface-2)]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
                      Note to Administrator (Optional)
                    </label>
                    <textarea
                      value={forgotNotes}
                      onChange={(e) => setForgotNotes(e.target.value)}
                      rows={2}
                      placeholder="e.g. Need password reset for new work device..."
                      className="w-full px-3.5 py-2 border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--accent)] focus:border-transparent transition text-xs bg-[var(--bg-surface-2)] resize-none text-[var(--text-primary)]"
                    />
                  </div>

                  <div className="flex gap-2 justify-end pt-2">
                    <button
                      type="button"
                      onClick={() => setShowForgotModal(false)}
                      className="px-4 py-2.5 text-xs text-[var(--text-secondary)] border border-[var(--border-hairline)] rounded-xl hover:bg-[var(--bg-surface-2)] font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={forgotLoading}
                      className="px-5 py-2.5 text-xs bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:bg-emerald-300 text-white font-semibold rounded-xl transition flex items-center gap-1.5 shadow-sm shadow-emerald-900/10 cursor-pointer"
                    >
                      {forgotLoading ? (
                        <>
                          <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          Processing...
                        </>
                      ) : (
                        <>
                          Submit Request / Send Link
                          <ArrowRight className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Forced Set New Permanent Password Modal */}
      {showSetNewPasswordModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
          <div className="bg-[var(--bg-surface-1)] rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-[var(--border-hairline)]">
            <div className="bg-gradient-to-r from-slate-900 to-emerald-950 px-6 py-5 text-white border-b border-emerald-500/20 text-center">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto mb-2 border border-emerald-500/30">
                <KeyRound className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-base tracking-wide">
                Set New Permanent Password
              </h3>
              <p className="text-xs text-emerald-300/80 mt-1">
                Temporary Password Verified · Account Access Setup
              </p>
            </div>

            <div className="p-6">
              <div className="p-3 bg-amber-50/80 border border-amber-200/80 rounded-xl text-xs space-y-1 mb-5">
                <span className="font-bold text-amber-950 flex items-center gap-1">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                  Mandatory Security Step:
                </span>
                <p className="text-amber-800 text-[11px] leading-relaxed">
                  You logged in with a temporary password. Before entering your console, please set a new permanent password of your choice.
                </p>
              </div>

              <form onSubmit={handleSetNewPassword} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
                    New Permanent Password
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPw ? "text" : "password"}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      minLength={12}
                      placeholder="Min 12 chars (upper, lower, number/symbol)"
                      className="w-full px-3.5 py-2.5 border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--accent)] transition text-sm pr-10 bg-[var(--bg-surface-2)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPw(!showNewPw)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] cursor-pointer"
                    >
                      {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
                    Confirm Permanent Password
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmPw ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      minLength={12}
                      placeholder="Re-enter new password"
                      className="w-full px-3.5 py-2.5 border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--accent)] transition text-sm pr-10 bg-[var(--bg-surface-2)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPw(!showConfirmPw)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] cursor-pointer"
                    >
                      {showConfirmPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={settingNewPassword}
                    className="w-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:bg-emerald-300 text-white font-semibold py-2.5 rounded-xl transition text-sm flex items-center justify-center gap-2 shadow-md shadow-emerald-900/20 cursor-pointer"
                  >
                    {settingNewPassword ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Saving New Password...
                      </>
                    ) : (
                      "Set Password & Enter Console"
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
