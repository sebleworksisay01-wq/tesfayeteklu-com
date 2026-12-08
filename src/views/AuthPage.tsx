import React, { useState, useEffect } from 'react';
import {
  Shield, Key, Eye, EyeOff, Lock, Mail, ArrowLeft,
  AlertCircle, CheckCircle2, RefreshCw, UserPlus,
  Send, User as UserIcon, Phone, Inbox, Check, ArrowRight,
} from 'lucide-react';
import { GlobalSiteIdentity } from '../types/cms';
import {
  loginWithFirebase,
  registerUserWithFirebase,
  sendUserPasswordReset,
  resendVerificationEmail,
  checkVerificationAndSignIn,
  handleEmailVerificationCode,
  validateStrongPassword,
  UnverifiedEmailError,
} from '../services/api';
import { UserProfile } from '../types';

interface AuthPageProps {
  initialMode?: 'login' | 'register';
  identity?: GlobalSiteIdentity;
  onLoginSuccess: (profile: UserProfile | null, isAdmin: boolean) => void;
  onReturnToSite: () => void;
  onOpenCustomPage?: (slug: string) => void;
  onSwitchRouteMode?: (mode: 'login' | 'register') => void;
  verificationCode?: string | null;
  authNotice?: string | null;
  preservedContext?: string | null;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  initialMode = 'login',
  identity,
  onLoginSuccess,
  onReturnToSite,
  onOpenCustomPage,
  onSwitchRouteMode,
  verificationCode,
  authNotice,
  preservedContext,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'verify-required'>(initialMode);

  // Sync mode when route changes externally (/login vs /register)
  useEffect(() => {
    if (mode !== 'verify-required') {
      setMode(initialMode);
    }
  }, [initialMode]);

  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Verification-required & unverified handling state (kept in memory only)
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [pendingPassword, setPendingPassword] = useState<string>('');
  const [resendCooldown, setResendCooldown] = useState<number>(0);
  const [resendLoading, setResendLoading] = useState(false);
  const [checkStatusLoading, setCheckStatusLoading] = useState(false);
  const [verificationFeedback, setVerificationFeedback] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  // Registration form state
  const [regFullName, setRegFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirmPassword, setShowRegConfirmPassword] = useState(false);
  const [regLoading, setRegLoading] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);

  // Forgot password modal
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);
  const [forgotCooldown, setForgotCooldown] = useState<number>(0);

  // In-app Email Verification Code processing
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [verificationResult, setVerificationResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);

  // Countdown timer for resend verification email cooldown
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  // Countdown timer for forgot password cooldown
  useEffect(() => {
    if (forgotCooldown <= 0) return;
    const timer = setInterval(() => {
      setForgotCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [forgotCooldown]);

  // Process verification link parameters if present in URL
  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const code = verificationCode || searchParams.get('oobCode');
    const action = searchParams.get('mode');
    const verifiedFlag = searchParams.get('verified');

    if (code && (action === 'verifyEmail' || !action)) {
      handleVerifyAction(code);
    } else if (verifiedFlag === 'true') {
      setVerificationResult({
        success: true,
        message: 'Email verification link completed. Please sign in below to access your User Dashboard.',
      });
    }
  }, [verificationCode]);

  const handleVerifyAction = async (code: string) => {
    setVerifyingCode(true);
    setVerificationResult(null);
    try {
      const res = await handleEmailVerificationCode(code);
      setVerificationResult({
        success: true,
        message: res.message || 'Your email address has been verified successfully! You can now sign in.',
      });
      setMode('login');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Your verification link has expired or has already been used.';
      setVerificationResult({
        success: false,
        message: msg,
      });
    } finally {
      setVerifyingCode(false);
    }
  };

  const validateEmail = (val: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());

  const switchMode = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setLoginError(null);
    setRegError(null);
    setVerificationFeedback(null);
    onSwitchRouteMode?.(nextMode);
  };

  // ---------------------------------------------------------------------------
  // Login Handler
  // ---------------------------------------------------------------------------
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setVerificationFeedback(null);

    const cleanEmail = loginEmail.trim().toLowerCase();
    if (!cleanEmail || !validateEmail(cleanEmail)) {
      setLoginError('Please enter a valid email address.');
      return;
    }
    if (!loginPassword) {
      setLoginError('Please enter your account password.');
      return;
    }

    setLoginLoading(true);

    try {
      const authResult = await loginWithFirebase(cleanEmail, loginPassword, rememberMe);
      onLoginSuccess(authResult.profile, authResult.isAdmin);
    } catch (err: unknown) {
      if (err instanceof UnverifiedEmailError) {
        setPendingEmail(cleanEmail);
        setPendingPassword(loginPassword);
        setLoginError('Your email address is not verified. Please verify your email before logging in.');
      } else {
        const msg = err instanceof Error ? err.message : 'Invalid email or password.';
        if (msg.toLowerCase().includes('not verified') || msg.toLowerCase().includes('unverified')) {
          setPendingEmail(cleanEmail);
          setPendingPassword(loginPassword);
          setLoginError('Your email address is not verified. Please verify your email before logging in.');
        } else {
          setLoginError(msg);
        }
      }
    } finally {
      setLoginLoading(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Resend Verification Email with 60-Second Cooldown
  // ---------------------------------------------------------------------------
  const handleResendVerification = async () => {
    if (resendCooldown > 0) return;
    const targetEmail = pendingEmail || loginEmail.trim().toLowerCase() || regEmail.trim().toLowerCase();
    const targetPassword = pendingPassword || loginPassword || regPassword;

    if (!targetEmail || !validateEmail(targetEmail)) {
      setVerificationFeedback({
        type: 'error',
        text: 'Please enter a valid email address first.',
      });
      return;
    }

    setResendLoading(true);
    setVerificationFeedback(null);

    try {
      const res = await resendVerificationEmail(targetEmail, targetPassword);
      if (res.alreadyVerified) {
        setVerificationFeedback({ type: 'success', text: res.message });
      } else {
        setVerificationFeedback({ type: 'success', text: res.message });
        setResendCooldown(60);
      }
    } catch (err: unknown) {
      setVerificationFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to resend verification email.',
      });
    } finally {
      setResendLoading(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Check Verification Status Button Handler
  // ---------------------------------------------------------------------------
  const handleCheckVerificationStatus = async () => {
    const targetEmail = pendingEmail || loginEmail.trim().toLowerCase();
    const targetPassword = pendingPassword || loginPassword;
    if (!targetEmail) return;

    setCheckStatusLoading(true);
    setVerificationFeedback(null);

    try {
      const result = await checkVerificationAndSignIn(targetEmail, targetPassword, rememberMe);
      if (result.verified && result.authResult) {
        setVerificationFeedback({ type: 'success', text: result.message });
        onLoginSuccess(result.authResult.profile, result.authResult.isAdmin);
      } else {
        setVerificationFeedback({ type: 'info', text: result.message });
      }
    } catch (err: unknown) {
      setVerificationFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not check verification status right now.',
      });
    } finally {
      setCheckStatusLoading(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Registration Handler
  // ---------------------------------------------------------------------------
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    setVerificationFeedback(null);

    const cleanName = regFullName.trim();
    const cleanEmail = regEmail.trim().toLowerCase();
    const cleanPhone = regPhone.trim();

    if (!cleanName || cleanName.length < 2) {
      setRegError('Please provide your full name (at least 2 characters).');
      return;
    }

    if (!cleanEmail || !validateEmail(cleanEmail)) {
      setRegError('Please enter a valid email address.');
      return;
    }

    if (!cleanPhone || cleanPhone.replace(/[^\d]/g, '').length < 7) {
      setRegError('Please enter a valid phone number.');
      return;
    }

    const pwdCheck = validateStrongPassword(regPassword);
    if (!pwdCheck.valid) {
      setRegError(`Please meet all password requirements: ${pwdCheck.errors.join(', ')}.`);
      return;
    }

    if (regPassword !== regConfirmPassword) {
      setRegError('Passwords do not match. Please re-enter your password.');
      return;
    }

    if (!agreeTerms) {
      setRegError('You must agree to the Terms and Conditions and Privacy Policy to register.');
      return;
    }

    setRegLoading(true);

    try {
      const res = await registerUserWithFirebase(cleanName, cleanEmail, cleanPhone, regPassword);
      setPendingEmail(cleanEmail);
      setPendingPassword(regPassword);
      setLoginEmail(cleanEmail);
      setVerificationFeedback({
        type: 'success',
        text: res.message,
      });
      setResendCooldown(60);
      setMode('verify-required');
    } catch (err: unknown) {
      setRegError(err instanceof Error ? err.message : 'Registration failed. Please try again.');
    } finally {
      setRegLoading(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Forgot Password Handler
  // ---------------------------------------------------------------------------
  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotSuccess(null);

    const cleanEmail = forgotEmail.trim().toLowerCase();
    if (!cleanEmail || !validateEmail(cleanEmail)) {
      setForgotError('Please enter a valid email address.');
      return;
    }

    setForgotLoading(true);

    try {
      const res = await sendUserPasswordReset(cleanEmail);
      setForgotSuccess(res.message || 'Password reset link dispatched.');
      setForgotCooldown(60);
    } catch (err: unknown) {
      setForgotError(err instanceof Error ? err.message : 'Unable to dispatch reset email.');
    } finally {
      setForgotLoading(false);
    }
  };

  const companyName = identity?.companyName || 'TesfayeTech';
  const logoText = identity?.logoText || 'TesfayeTech';

  const pwdValidation = validateStrongPassword(regPassword);
  const strengthScore = Object.values(pwdValidation.checks).filter(Boolean).length;
  const strengthMeta =
    strengthScore <= 1
      ? { label: 'Weak', color: 'bg-red-500' }
      : strengthScore === 2
      ? { label: 'Fair', color: 'bg-amber-500' }
      : strengthScore === 3
      ? { label: 'Good', color: 'bg-blue-500' }
      : { label: 'Strong', color: 'bg-emerald-500' };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between text-slate-900 selection:bg-blue-600 selection:text-white">
      {/* Top Header Bar */}
      <header className="w-full px-4 sm:px-6 py-4 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onReturnToSite}
            className="flex items-center gap-2 text-left focus:outline-none cursor-pointer"
          >
            {identity?.logoUrl ? (
              <img
                src={identity.logoUrl}
                alt={companyName}
                referrerPolicy="no-referrer"
                className="h-8 w-auto object-contain"
              />
            ) : (
              <span className="text-xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap">
                {logoText.includes('Tech') ? (
                  <>
                    {logoText.replace('Tech', '')}
                    <span className="text-blue-600">Tech</span>
                  </>
                ) : (
                  logoText
                )}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onReturnToSite}
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-600 hover:text-blue-600 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Website</span>
          </button>
        </div>
      </header>

      {/* Main Form Container */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 my-auto">
        <div className="w-full max-w-[480px]">

          {/* Required Auth Redirect Banner (e.g. from Request a Project) */}
          {authNotice && mode !== 'verify-required' && (
            <div className="mb-4 p-4 rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 text-xs flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold text-slate-900">{authNotice}</div>
                {preservedContext && (
                  <p className="text-2xs text-slate-600 leading-relaxed">
                    Selected scope preserved: <strong className="text-slate-900">{preservedContext}</strong>. After signing in with a verified email, you will continue directly to the project request form.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* In-App Verification Code Banner */}
          {verifyingCode && (
            <div className="mb-4 p-4 rounded-2xl bg-blue-50 border border-blue-200 text-blue-800 text-xs flex items-center gap-3">
              <RefreshCw className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
              <span>Verifying your email verification link with Firebase...</span>
            </div>
          )}

          {verificationResult && (
            <div
              className={`mb-4 p-4 rounded-2xl border text-xs flex items-start gap-3 ${
                verificationResult.success
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              {verificationResult.success ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1.5 flex-1">
                <div className="font-semibold">{verificationResult.message}</div>
              </div>
            </div>
          )}

          {/* Card Wrapper */}
          <div className="bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden">

            {/* ================================================================= */}
            {/* VERIFICATION REQUIRED SCREEN                                      */}
            {/* ================================================================= */}
            {mode === 'verify-required' && (
              <div className="p-6 sm:p-8 space-y-6">
                <div className="text-center space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center mx-auto">
                    <Inbox className="w-7 h-7" />
                  </div>
                  <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
                    Verify Your Email Address
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    We sent a verification link to{' '}
                    <strong className="text-slate-900">{pendingEmail || regEmail}</strong>.
                    You must verify your email address before signing in to your User Dashboard.
                  </p>
                </div>

                {verificationFeedback && (
                  <div
                    className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                      verificationFeedback.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : verificationFeedback.type === 'error'
                        ? 'bg-red-50 border-red-200 text-red-800'
                        : 'bg-blue-50 border-blue-200 text-blue-800'
                    }`}
                  >
                    {verificationFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span className="flex-1 leading-relaxed">{verificationFeedback.text}</span>
                  </div>
                )}

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs text-slate-600">
                  <div className="font-bold text-slate-900">Next steps to activate your account:</div>
                  <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                    <li>Open your email inbox for <strong>{pendingEmail || regEmail}</strong>.</li>
                    <li>Check your <strong>Spam or Junk folder</strong> if you do not see the message within a minute.</li>
                    <li>Click the verification link in the email.</li>
                    <li>Return here and click <strong>Check Verification Status</strong> below.</li>
                  </ol>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={handleCheckVerificationStatus}
                    disabled={checkStatusLoading}
                    className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-xs sm:text-sm font-semibold rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {checkStatusLoading ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Checking Verification Status...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Check Verification Status</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleResendVerification}
                    disabled={resendCooldown > 0 || resendLoading}
                    className="w-full py-2.5 px-4 bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-60 text-slate-700 text-xs sm:text-sm font-semibold rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {resendLoading ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4 text-blue-600" />
                    )}
                    <span>
                      {resendCooldown > 0
                        ? `Resend Verification Email (${resendCooldown}s)`
                        : 'Resend Verification Email'}
                    </span>
                  </button>
                </div>

                <div className="pt-2 border-t border-slate-100 text-center">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-700 underline cursor-pointer"
                  >
                    Return to Sign In
                  </button>
                </div>
              </div>
            )}

            {/* ================================================================= */}
            {/* HEADER + MODE TABS (LOGIN / REGISTER)                             */}
            {/* ================================================================= */}
            {mode !== 'verify-required' && (
              <div className="p-6 sm:p-8 pb-5 text-center border-b border-slate-100 bg-slate-50/60">
                <div className="w-12 h-12 rounded-2xl bg-blue-600 flex items-center justify-center text-white shadow-sm mx-auto mb-3">
                  <Shield className="w-6 h-6" />
                </div>

                <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
                  {mode === 'login' ? 'Sign In to Your Account' : 'Create Your Account'}
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 mt-1 leading-relaxed">
                  {mode === 'login'
                    ? 'Access your verified TesfayeTech User Dashboard and profile.'
                    : 'Register a verified account to access your TesfayeTech client dashboard.'}
                </p>

                {/* Mode Toggle Tabs */}
                <div className="mt-5 grid grid-cols-2 p-1 bg-slate-200/70 rounded-xl">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                      mode === 'login'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                      mode === 'register'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Register
                  </button>
                </div>
              </div>
            )}

            {/* ================================================================= */}
            {/* LOGIN TAB FORM                                                    */}
            {/* ================================================================= */}
            {mode === 'login' && (
              <div className="p-6 sm:p-8 space-y-5">
                {loginError && (
                  <div
                    className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                      pendingEmail
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-red-50 border-red-200 text-red-800'
                    }`}
                  >
                    <AlertCircle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        pendingEmail ? 'text-amber-600' : 'text-red-600'
                      }`}
                    />
                    <div className="flex-1 leading-normal space-y-2">
                      <div className="font-semibold">{loginError}</div>

                      {pendingEmail && (
                        <div className="pt-2 border-t border-amber-200/70 space-y-2">
                          <p className="text-2xs text-amber-800">
                            Check your inbox and spam folder for the verification email sent to{' '}
                            <strong>{pendingEmail}</strong>.
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={handleResendVerification}
                              disabled={resendCooldown > 0 || resendLoading}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 disabled:text-slate-600 text-white text-2xs font-semibold rounded-lg transition cursor-pointer"
                            >
                              {resendLoading ? (
                                <RefreshCw className="w-3 h-3 animate-spin" />
                              ) : (
                                <Send className="w-3 h-3" />
                              )}
                              <span>
                                {resendCooldown > 0
                                  ? `Resend (${resendCooldown}s)`
                                  : 'Resend Verification Email'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setMode('verify-required')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 text-2xs font-semibold rounded-lg transition cursor-pointer"
                            >
                              <span>Verification Help</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>

                          {verificationFeedback && (
                            <p
                              className={`text-2xs font-medium ${
                                verificationFeedback.type === 'error'
                                  ? 'text-red-700'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {verificationFeedback.text}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  {/* Email Field */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      Email Address
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Mail className="w-4 h-4" />
                      </div>
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={loginEmail}
                        onChange={(e) => {
                          setLoginEmail(e.target.value);
                          if (loginError) setLoginError(null);
                          if (pendingEmail) setPendingEmail(null);
                        }}
                        placeholder="you@domain.com"
                        className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all"
                      />
                    </div>
                  </div>

                  {/* Password Field */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-semibold text-slate-700">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setShowForgotModal(true);
                          setForgotEmail(loginEmail);
                          setForgotError(null);
                          setForgotSuccess(null);
                        }}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-700 transition-colors cursor-pointer"
                      >
                        Forgot Password?
                      </button>
                    </div>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Lock className="w-4 h-4" />
                      </div>
                      <input
                        type={showLoginPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => {
                          setLoginPassword(e.target.value);
                          if (loginError) setLoginError(null);
                        }}
                        placeholder="Enter your password"
                        className="w-full pl-10 pr-11 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPassword(!showLoginPassword)}
                        aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                      >
                        {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Remember Me */}
                  <div className="flex items-center justify-between pt-1">
                    <label className="flex items-center gap-2.5 text-xs text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500/30 transition"
                      />
                      <span>Remember me</span>
                    </label>
                  </div>

                  {/* Sign In Button */}
                  <button
                    type="submit"
                    disabled={loginLoading}
                    className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-xs sm:text-sm font-semibold rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer mt-2"
                  >
                    {loginLoading ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Signing In...</span>
                      </>
                    ) : (
                      <>
                        <Key className="w-4 h-4" />
                        <span>Sign In</span>
                      </>
                    )}
                  </button>

                  {/* Link to Registration Page */}
                  <div className="pt-3 text-center text-xs text-slate-600 border-t border-slate-100">
                    Don&apos;t have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('register')}
                      className="text-blue-600 hover:text-blue-700 font-semibold underline cursor-pointer ml-1"
                    >
                      Register for an Account
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* ================================================================= */}
            {/* REGISTER TAB FORM                                                 */}
            {/* ================================================================= */}
            {mode === 'register' && (
              <div className="p-6 sm:p-8 space-y-5">
                {regError && (
                  <div className="p-3.5 bg-red-50 border border-red-200 text-red-800 text-xs rounded-xl flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{regError}</span>
                  </div>
                )}

                <form onSubmit={handleRegisterSubmit} className="space-y-4">
                  {/* Full Name */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      Full Name
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <UserIcon className="w-4 h-4" />
                      </div>
                      <input
                        type="text"
                        required
                        autoComplete="name"
                        value={regFullName}
                        onChange={(e) => setRegFullName(e.target.value)}
                        placeholder="Abebe Kebede"
                        className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all"
                      />
                    </div>
                  </div>

                  {/* Email Address */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      Email Address
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Mail className="w-4 h-4" />
                      </div>
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="you@domain.com"
                        className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all"
                      />
                    </div>
                  </div>

                  {/* Phone Number */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      Phone Number
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Phone className="w-4 h-4" />
                      </div>
                      <input
                        type="tel"
                        required
                        autoComplete="tel"
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="+251 911 234 567"
                        className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all"
                      />
                    </div>
                  </div>

                  {/* Password Field */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      Password
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Lock className="w-4 h-4" />
                      </div>
                      <input
                        type={showRegPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Create a strong password"
                        className="w-full pl-10 pr-11 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword(!showRegPassword)}
                        aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>

                    {/* Password Strength & Requirements Checklist */}
                    {regPassword && (
                      <div className="pt-1.5 space-y-2">
                        <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden flex gap-1">
                          <div className={`h-full flex-1 ${strengthScore >= 1 ? strengthMeta.color : 'bg-slate-200'}`} />
                          <div className={`h-full flex-1 ${strengthScore >= 2 ? strengthMeta.color : 'bg-slate-200'}`} />
                          <div className={`h-full flex-1 ${strengthScore >= 3 ? strengthMeta.color : 'bg-slate-200'}`} />
                          <div className={`h-full flex-1 ${strengthScore >= 4 ? strengthMeta.color : 'bg-slate-200'}`} />
                        </div>
                        <div className="flex justify-between text-2xs text-slate-500">
                          <span>
                            Strength: <strong className="text-slate-800">{strengthMeta.label}</strong>
                          </span>
                          <span>All 4 rules required</span>
                        </div>
                        <div className="grid grid-cols-2 gap-1 text-2xs">
                          <span className={`flex items-center gap-1 ${pwdValidation.checks.minLength ? 'text-emerald-600' : 'text-slate-400'}`}>
                            <Check className="w-3 h-3" /> 8+ characters
                          </span>
                          <span className={`flex items-center gap-1 ${pwdValidation.checks.hasUppercase ? 'text-emerald-600' : 'text-slate-400'}`}>
                            <Check className="w-3 h-3" /> Uppercase letter
                          </span>
                          <span className={`flex items-center gap-1 ${pwdValidation.checks.hasLowercase ? 'text-emerald-600' : 'text-slate-400'}`}>
                            <Check className="w-3 h-3" /> Lowercase letter
                          </span>
                          <span className={`flex items-center gap-1 ${pwdValidation.checks.hasNumber ? 'text-emerald-600' : 'text-slate-400'}`}>
                            <Check className="w-3 h-3" /> Number (0-9)
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Confirm Password Field */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      Confirm Password
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Lock className="w-4 h-4" />
                      </div>
                      <input
                        type={showRegConfirmPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={regConfirmPassword}
                        onChange={(e) => setRegConfirmPassword(e.target.value)}
                        placeholder="Re-enter your password"
                        className="w-full pl-10 pr-11 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegConfirmPassword(!showRegConfirmPassword)}
                        aria-label={showRegConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showRegConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Terms and Conditions Checkbox */}
                  <div className="pt-1">
                    <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={agreeTerms}
                        onChange={(e) => setAgreeTerms(e.target.checked)}
                        className="w-4 h-4 mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500/30 transition shrink-0"
                      />
                      <span className="leading-relaxed">
                        I agree to the{' '}
                        <button
                          type="button"
                          onClick={() => onOpenCustomPage?.('terms-of-service')}
                          className="text-blue-600 hover:underline font-semibold cursor-pointer"
                        >
                          Terms and Conditions
                        </button>{' '}
                        and{' '}
                        <button
                          type="button"
                          onClick={() => onOpenCustomPage?.('privacy-policy')}
                          className="text-blue-600 hover:underline font-semibold cursor-pointer"
                        >
                          Privacy Policy
                        </button>
                        .
                      </span>
                    </label>
                  </div>

                  {/* Submit Button */}
                  <button
                    type="submit"
                    disabled={regLoading}
                    className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-xs sm:text-sm font-semibold rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer mt-2"
                  >
                    {regLoading ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Creating Account &amp; Sending Verification...</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" />
                        <span>Create Account</span>
                      </>
                    )}
                  </button>

                  {/* Bottom Switcher */}
                  <div className="pt-3 text-center text-xs text-slate-600 border-t border-slate-100">
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="text-blue-600 hover:text-blue-700 font-semibold underline cursor-pointer ml-1"
                    >
                      Sign In
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full py-5 text-center text-xs text-slate-500 max-w-7xl mx-auto px-6">
        <p>© {new Date().getFullYear()} {companyName}. All rights reserved.</p>
      </footer>

      {/* ========================================================================= */}
      {/* Forgot Password Modal Dialog                                              */}
      {/* ========================================================================= */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 shadow-xl relative text-left">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100">
                  <Key className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Reset Your Password</h3>
                  <p className="text-2xs text-slate-500">Receive a password recovery link by email</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowForgotModal(false);
                  setForgotError(null);
                  setForgotSuccess(null);
                }}
                aria-label="Close modal"
                className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            {forgotError && (
              <div className="mt-4 p-3 bg-red-50 border border-red-200 text-xs text-red-800 rounded-xl flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span className="flex-1">{forgotError}</span>
              </div>
            )}

            {forgotSuccess && (
              <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 rounded-xl flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span className="flex-1">{forgotSuccess}</span>
              </div>
            )}

            <form onSubmit={handleForgotSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Account Email Address
                </label>
                <input
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="you@domain.com"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                />
                <p className="text-2xs text-slate-500 mt-1.5">
                  We will send a secure Firebase password reset link to this address.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForgotModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={forgotLoading || forgotCooldown > 0}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  {forgotLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>{forgotCooldown > 0 ? `Wait ${forgotCooldown}s` : 'Send Reset Link'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
