import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  MailCheck,
  RefreshCw,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  getApiErrorMessage,
  resendVerificationOtp,
  verifyEmailOtp,
} from '../services/api.js';

function formatTimer(seconds) {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export default function VerifyEmailPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const initialState = location.state || {};

  const [challengeId, setChallengeId] = useState(initialState.challengeId || '');
  const [email] = useState(initialState.email || '');
  const [otp, setOtp] = useState('');
  const [expiresIn, setExpiresIn] = useState(initialState.expiresInSeconds ?? 300);
  const [resendCooldown, setResendCooldown] = useState(
    initialState.resendCooldownSeconds ?? 60
  );
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    if (!challengeId || (expiresIn <= 0 && resendCooldown <= 0)) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setExpiresIn((prev) => (prev > 0 ? prev - 1 : 0));
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [challengeId, expiresIn, resendCooldown]);

  if (!challengeId || !email) {
    return (
      <section className="mx-auto flex min-h-[calc(100vh-13rem)] max-w-md flex-col justify-center px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-border-subtle bg-bg-card p-6 text-center shadow-sm sm:p-8">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
            <AlertCircle className="h-6 w-6" />
          </span>
          <h1 className="mt-4 text-xl font-bold tracking-tight text-text-primary">
            No active verification session
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-text-secondary">
            Start registration again to receive a fresh 6-digit verification code.
          </p>
          <Link
            to="/register"
            className="mt-6 inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Registration
          </Link>
        </div>
      </section>
    );
  }

  const handleOtpChange = (event) => {
    const digitsOnly = event.target.value.replace(/\D/g, '').slice(0, 6);
    setOtp(digitsOnly);
  };

  const handleVerify = async (event) => {
    event.preventDefault();
    setFeedback(null);

    if (otp.length !== 6) {
      setFeedback({ type: 'error', text: 'Please enter the 6-digit verification code.' });
      return;
    }

    setIsVerifying(true);

    try {
      await verifyEmailOtp({ challengeId, email, otp });
      navigate('/login', {
        replace: true,
        state: { emailVerified: true, email },
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        text: getApiErrorMessage(error, 'Verification failed. Please try again.'),
      });
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResend = async () => {
    if (resendCooldown > 0 || isResending) {
      return;
    }

    setFeedback(null);
    setIsResending(true);

    try {
      const response = await resendVerificationOtp({ challengeId, email });
      const data = response.data || {};
      if (data.challengeId) {
        setChallengeId(data.challengeId);
      }
      setExpiresIn(data.expiresInSeconds ?? 300);
      setResendCooldown(data.resendCooldownSeconds ?? 60);
      setOtp('');
      setFeedback({
        type: 'success',
        text: 'A new 6-digit verification code has been sent to your email.',
      });
    } catch (error) {
      const retryAfter = error?.response?.data?.retryAfterSeconds;
      if (retryAfter) {
        setResendCooldown(Number(retryAfter));
      }
      setFeedback({
        type: 'error',
        text: getApiErrorMessage(error, 'Unable to resend code right now.'),
      });
    } finally {
      setIsResending(false);
    }
  };

  return (
    <section className="mx-auto flex min-h-[calc(100vh-13rem)] max-w-md flex-col justify-center px-4 py-12 sm:px-6">
      <div className="rounded-2xl border border-border-subtle bg-bg-card p-6 shadow-sm sm:p-8">
        <div className="text-center">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <MailCheck className="h-5 w-5" strokeWidth={2.2} />
          </span>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-text-primary">
            Verify your email
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">
            We sent a 6-digit code to{' '}
            <span className="font-medium text-text-primary break-all">{email}</span>
          </p>
        </div>

        {feedback && (
          <div
            role={feedback.type === 'error' ? 'alert' : 'status'}
            className={`mt-5 flex items-start gap-2.5 rounded-xl border p-3 text-xs leading-relaxed ${
              feedback.type === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200'
            }`}
          >
            {feedback.type === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <form onSubmit={handleVerify} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="otp-code"
              className="block text-sm font-medium text-text-primary"
            >
              6-digit verification code
            </label>
            <input
              id="otp-code"
              name="otp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              autoFocus
              value={otp}
              onChange={handleOtpChange}
              placeholder="000000"
              className="mt-1.5 h-13 w-full rounded-xl border border-border-subtle bg-bg-main text-center font-mono text-2xl font-bold tracking-[0.45em] text-text-primary placeholder:text-text-secondary/40 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
            <p className="mt-2 text-center text-xs text-text-secondary">
              {expiresIn > 0 ? (
                <>
                  Code expires in{' '}
                  <span className="font-semibold text-text-primary">
                    {formatTimer(expiresIn)}
                  </span>
                </>
              ) : (
                <span className="font-medium text-amber-600 dark:text-amber-400">
                  Code expired. Please request a new one below.
                </span>
              )}
            </p>
          </div>

          <button
            type="submit"
            disabled={isVerifying || otp.length !== 6 || expiresIn === 0}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg-card"
          >
            {isVerifying && <Loader2 className="h-4 w-4 animate-spin" />}
            {isVerifying ? 'Verifying...' : 'Verify Email'}
          </button>
        </form>

        <div className="mt-5 flex flex-col items-center gap-3 border-t border-border-subtle pt-5">
          <button
            type="button"
            onClick={handleResend}
            disabled={resendCooldown > 0 || isResending}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary transition-colors hover:underline disabled:cursor-not-allowed disabled:text-text-secondary disabled:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isResending ? 'animate-spin' : ''}`} />
            {resendCooldown > 0
              ? `Resend code in ${resendCooldown}s`
              : isResending
                ? 'Sending...'
                : 'Resend code'}
          </button>

          <Link
            to="/register"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Use a different email
          </Link>
        </div>
      </div>
    </section>
  );
}
