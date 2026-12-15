import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, Mail, Moon, ShieldCheck, Sun, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { getAuthRedirectUrl, getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import { resetPasswordSchema, signInSchema, signUpSchema } from '../schemas/finance';
import { ensureUserInitialized, DEFAULT_LOCAL_USER_ID } from '../services/localDb';
import { pullFromSupabase } from '../services/syncEngine';
import { useAppStore } from '../stores/useAppStore';

export type AuthModalMode = 'signin' | 'signup' | 'forgot' | 'verify' | 'update-password';

const updatePasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Z]/, 'Include at least one uppercase letter')
      .regex(/[0-9]/, 'Include at least one number'),
    confirmPassword: z.string().min(8, 'Confirm your new password'),
  })
  .refine((vals) => vals.password === vals.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export function AuthModal({
  open,
  initialMode = 'signin',
  variant = 'modal',
  isDark = false,
  onToggleTheme,
  onClose,
  onAuthComplete,
}: {
  open: boolean;
  initialMode?: AuthModalMode;
  variant?: 'modal' | 'page';
  isDark?: boolean;
  onToggleTheme?: () => void;
  onClose: () => void;
  onAuthComplete: () => Promise<void>;
}) {
  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const oauthProviderRef = useRef<'google' | 'apple'>('google');
  const handledCallbackRef = useRef(false);

  const setUserSession = useAppStore((s) => s.setUserSession);
  const pushToast = useAppStore((s) => s.pushToast);

  const signInForm = useForm({ resolver: zodResolver(signInSchema) });
  const signUpForm = useForm({ resolver: zodResolver(signUpSchema) });
  const forgotForm = useForm({ resolver: zodResolver(resetPasswordSchema) });
  const updatePwForm = useForm({ resolver: zodResolver(updatePasswordSchema) });

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setErrorMsg(null);
      setInfoMsg(null);
      handledCallbackRef.current = false;
    }
  }, [open, initialMode]);

  const supabase = getSupabaseClient();
  const redirectOrigin = getAuthRedirectUrl();

  const handleSignIn = signInForm.handleSubmit(async (values) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      if (supabase && isSupabaseConfigured) {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: values.email,
          password: values.password,
        });
        if (error) throw error;
        if (data.user) {
          await ensureUserInitialized(data.user.id, {
            email: data.user.email ?? values.email,
            fullName: (data.user.user_metadata?.full_name as string) || values.email.split('@')[0],
            provider: 'email',
            emailVerified: Boolean(data.user.email_confirmed_at),
          });
          await pullFromSupabase(data.user.id);
          localStorage.removeItem('pennywise_logged_out');
          setUserSession(data.user.id, true);
          await onAuthComplete();
          pushToast('success', 'Signed in with Supabase Auth.');
          onClose();
        }
      } else {
        const localUid = `pw-${values.email.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
        await ensureUserInitialized(localUid, {
          email: values.email,
          fullName: values.email.split('@')[0],
          provider: 'email',
          emailVerified: true,
        });
        localStorage.removeItem('pennywise_logged_out');
        setUserSession(localUid, true);
        await onAuthComplete();
        pushToast('success', `Signed in as ${values.email}`);
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setBusy(false);
    }
  });

  const handleSignUp = signUpForm.handleSubmit(async (values) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      if (supabase && isSupabaseConfigured) {
        const { data, error } = await supabase.auth.signUp({
          email: values.email,
          password: values.password,
          options: {
            data: { full_name: values.fullName },
            emailRedirectTo: redirectOrigin,
          },
        });
        if (error) throw error;
        setPendingEmail(values.email);
          if (data.session && data.user) {
          await ensureUserInitialized(data.user.id, {
            email: values.email,
            fullName: values.fullName,
            provider: 'email',
            emailVerified: true,
          });
          localStorage.removeItem('pennywise_logged_out');
          setUserSession(data.user.id, true);
          await onAuthComplete();
          onClose();
        } else {
          setMode('verify');
        }
      } else {
        const localUid = `pw-${values.email.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
        await ensureUserInitialized(localUid, {
          email: values.email,
          fullName: values.fullName,
          provider: 'email',
          emailVerified: false,
        });
        localStorage.removeItem('pennywise_logged_out');
        setUserSession(localUid, true);
        setPendingEmail(values.email);
        await onAuthComplete();
        setMode('verify');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Account registration failed');
    } finally {
      setBusy(false);
    }
  });

  const handleForgotPassword = forgotForm.handleSubmit(async (values) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      if (supabase && isSupabaseConfigured) {
        const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
          redirectTo: redirectOrigin,
        });
        if (error) throw error;
        setInfoMsg(
          `Recovery email sent to ${values.email}. Ensure ${redirectOrigin} is added to Supabase → Authentication → URL Configuration → Redirect URLs so the link doesn't fall back to localhost.`
        );
      } else {
        setInfoMsg(
          `Password reset preview for ${values.email}. Configure Supabase keys in Secrets to send live recovery emails.`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send reset link');
    } finally {
      setBusy(false);
    }
  });

  const handleUpdatePassword = updatePwForm.handleSubmit(async (values) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      if (!supabase || !isSupabaseConfigured) {
        throw new Error('Supabase Auth is not configured.');
      }
      const { error } = await supabase.auth.updateUser({ password: values.password });
      if (error) throw error;
      pushToast('success', 'Your password has been updated.');
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update password');
    } finally {
      setBusy(false);
    }
  });

  useEffect(() => {
    if (!open) return;

    const processCallback = async (payload: { hash?: string; search?: string }) => {
      if (handledCallbackRef.current) return;
      handledCallbackRef.current = true;

      const client = getSupabaseClient();
      if (!client) return;

      setBusy(true);
      setErrorMsg(null);

      try {
        const searchParams = new URLSearchParams(payload.search || '');
        const hashParams = new URLSearchParams((payload.hash || '').replace(/^#/, ''));

        const oauthError =
          searchParams.get('error_description') ||
          hashParams.get('error_description') ||
          searchParams.get('error') ||
          hashParams.get('error');

        if (oauthError) {
          throw new Error(oauthError);
        }

        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        const code = searchParams.get('code');

        let sessionUser = null;

        if (accessToken && refreshToken) {
          const { data, error } = await client.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (error) throw error;
          sessionUser = data.user;
        } else if (code) {
          const { data, error } = await client.auth.exchangeCodeForSession(code);
          if (error) throw error;
          sessionUser = data.user;
        } else {
          const { data } = await client.auth.getSession();
          sessionUser = data.session?.user ?? null;
        }

        if (!sessionUser) {
          throw new Error(
            'OAuth completed without a user session. Ensure Redirect URLs in Supabase include this app URL.'
          );
        }

        const provider = oauthProviderRef.current;
        await ensureUserInitialized(sessionUser.id, {
          email: sessionUser.email ?? '',
          fullName:
            (sessionUser.user_metadata?.full_name as string) ||
            (sessionUser.user_metadata?.name as string) ||
            sessionUser.email?.split('@')[0] ||
            'PennyWise Member',
          avatarUrl: (sessionUser.user_metadata?.avatar_url as string) || null,
          provider,
          emailVerified: true,
        });
        await pullFromSupabase(sessionUser.id);
        localStorage.removeItem('pennywise_logged_out');
        setUserSession(sessionUser.id, true);
        await onAuthComplete();
        pushToast('success', `Signed in with ${provider === 'apple' ? 'Apple' : 'Google'}.`);
        onClose();
      } catch (err) {
        handledCallbackRef.current = false;
        setErrorMsg(err instanceof Error ? err.message : 'OAuth sign-in failed');
      } finally {
        setBusy(false);
      }
    };

    const handleMessage = (event: MessageEvent) => {
      const expectedOrigin = (() => {
        try {
          return new URL(getAuthRedirectUrl()).origin;
        } catch {
          return window.location.origin;
        }
      })();
      if (event.origin !== window.location.origin && event.origin !== expectedOrigin) return;
      if (event.data?.type === 'PENNYWISE_OAUTH_CALLBACK') {
        void processCallback(event.data);
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== 'pennywise_oauth_result' || !event.newValue) return;
      try {
        const parsed = JSON.parse(event.newValue) as { type?: string; hash?: string; search?: string };
        if (parsed.type === 'PENNYWISE_OAUTH_CALLBACK') {
          localStorage.removeItem('pennywise_oauth_result');
          void processCallback(parsed);
        }
      } catch {
        // Ignore malformed storage payload
      }
    };

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel('pennywise_oauth');
      bc.onmessage = (event) => {
        if (event.data?.type === 'PENNYWISE_OAUTH_CALLBACK') {
          void processCallback(event.data);
        }
      };
    }

    window.addEventListener('message', handleMessage);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('storage', handleStorage);
      bc?.close();
    };
  }, [open, onAuthComplete, onClose, pushToast, setUserSession]);

  const handleOAuth = async (provider: 'google' | 'apple') => {
    setErrorMsg(null);
    setInfoMsg(null);
    oauthProviderRef.current = provider;
    handledCallbackRef.current = false;

    if (!supabase || !isSupabaseConfigured) {
      setErrorMsg(
        `${provider === 'google' ? 'Google' : 'Apple'} OAuth requires VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your Secrets.`
      );
      return;
    }

    setBusy(true);
    try {
      const callbackUrl = `${redirectOrigin}/auth/callback`;
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: callbackUrl,
          skipBrowserRedirect: true,
          queryParams:
            provider === 'google'
              ? { access_type: 'offline', prompt: 'select_account' }
              : undefined,
        },
      });

      if (error) throw error;
      if (!data?.url) {
        throw new Error('Could not generate OAuth authorization URL.');
      }

      const width = 520;
      const height = 660;
      const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
      const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));

      const popup = window.open(
        data.url,
        'pennywise_oauth_popup',
        `width=${width},height=${height},left=${left},top=${top},popup=yes,resizable=yes,scrollbars=yes`
      );

      if (!popup) {
        throw new Error(
          'Popup was blocked by your browser. Please allow popups for this site and try again.'
        );
      }

      const closeWatcher = window.setInterval(() => {
        if (popup.closed) {
          window.clearInterval(closeWatcher);
          setBusy(false);
        }
      }, 500);
    } catch (err) {
      setBusy(false);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start OAuth sign-in');
    }
  };

  if (!open) return null;

  const isPage = variant === 'page';

  const handleContinueLocalOffline = async () => {
    setBusy(true);
    try {
      localStorage.removeItem('pennywise_logged_out');
      await ensureUserInitialized(DEFAULT_LOCAL_USER_ID);
      setUserSession(DEFAULT_LOCAL_USER_ID, true);
      await onAuthComplete();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={
        isPage
          ? 'relative min-h-screen w-full flex flex-col items-center justify-center p-4 bg-slate-50 dark:bg-[#060D1A]'
          : 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm'
      }
      role={isPage ? 'main' : 'dialog'}
      aria-modal={isPage ? undefined : 'true'}
      aria-labelledby="auth-modal-title"
    >
      {isPage && onToggleTheme && (
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="fixed top-4 right-4 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1A30] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
        </button>
      )}
      {isPage && (
        <div className="mb-6 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500 flex items-center justify-center text-[#061224] font-bold text-base">
            PW
          </div>
          <div>
            <p className="text-lg font-bold tracking-tight text-slate-900 dark:text-white leading-none">
              PennyWise
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Personal Ledger &amp; Budget Vault
            </p>
          </div>
        </div>
      )}

      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 bg-[#0B162C] text-white">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <h2 id="auth-modal-title" className="text-base font-semibold">
              {mode === 'signin' && 'Sign in to PennyWise'}
              {mode === 'signup' && 'Create PennyWise Account'}
              {mode === 'forgot' && 'Reset Password'}
              {mode === 'verify' && 'Verify Your Email'}
              {mode === 'update-password' && 'Set New Password'}
            </h2>
          </div>
          {!isPage && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close authentication modal"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="p-6 space-y-5">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed">
              {infoMsg}
            </div>
          )}

          {mode === 'verify' && (
            <div className="text-center space-y-4 py-2">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <Mail className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Verification link sent to {pendingEmail}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Confirm your inbox link to enable multi-device Supabase cloud sync.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (isPage) {
                    setMode('signin');
                  } else {
                    onClose();
                  }
                }}
                className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                {isPage ? 'Back to Sign In' : 'Continue to Workspace'}
              </button>
            </div>
          )}

          {mode === 'update-password' && (
            <form onSubmit={handleUpdatePassword} className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Enter a strong new password for your PennyWise account.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  New Password (8+ chars, 1 uppercase, 1 number)
                </label>
                <input
                  type="password"
                  {...updatePwForm.register('password')}
                  placeholder="••••••••"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm"
                />
                {updatePwForm.formState.errors.password && (
                  <p className="mt-1 text-xs text-rose-600">
                    {updatePwForm.formState.errors.password.message}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  {...updatePwForm.register('confirmPassword')}
                  placeholder="••••••••"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm"
                />
                {updatePwForm.formState.errors.confirmPassword && (
                  <p className="mt-1 text-xs text-rose-600">
                    {updatePwForm.formState.errors.confirmPassword.message}
                  </p>
                )}
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium"
              >
                {busy ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          )}

          {mode === 'signin' && (
            <form onSubmit={handleSignIn} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  {...signInForm.register('email')}
                  placeholder="you@example.com"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm"
                />
                {signInForm.formState.errors.email && (
                  <p className="mt-1 text-xs text-rose-600">{signInForm.formState.errors.email.message}</p>
                )}
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setMode('forgot')}
                    className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <input
                  type="password"
                  {...signInForm.register('password')}
                  placeholder="••••••••"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm"
                />
                {signInForm.formState.errors.password && (
                  <p className="mt-1 text-xs text-rose-600">{signInForm.formState.errors.password.message}</p>
                )}
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-colors"
              >
                {busy ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          )}

          {mode === 'signup' && (
            <form onSubmit={handleSignUp} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  {...signUpForm.register('fullName')}
                  placeholder="Alex Morgan"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm"
                />
                {signUpForm.formState.errors.fullName && (
                  <p className="mt-1 text-xs text-rose-600">{signUpForm.formState.errors.fullName.message}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  {...signUpForm.register('email')}
                  placeholder="you@example.com"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm"
                />
                {signUpForm.formState.errors.email && (
                  <p className="mt-1 text-xs text-rose-600">{signUpForm.formState.errors.email.message}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Password (8+ chars, 1 uppercase, 1 number)
                </label>
                <input
                  type="password"
                  {...signUpForm.register('password')}
                  placeholder="••••••••"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm"
                />
                {signUpForm.formState.errors.password && (
                  <p className="mt-1 text-xs text-rose-600">{signUpForm.formState.errors.password.message}</p>
                )}
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-colors"
              >
                {busy ? 'Creating account...' : 'Create Account'}
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Enter your account email and we will send a Supabase password recovery link back to{' '}
                <span className="font-mono text-[11px]">{redirectOrigin}</span>.
              </p>
              <div>
                <input
                  type="email"
                  {...forgotForm.register('email')}
                  placeholder="you@example.com"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm"
                />
                {forgotForm.formState.errors.email && (
                  <p className="mt-1 text-xs text-rose-600">{forgotForm.formState.errors.email.message}</p>
                )}
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium"
              >
                {busy ? 'Sending...' : 'Send Reset Link'}
              </button>
            </form>
          )}

          {(mode === 'signin' || mode === 'signup') && (
            <>
              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                <span className="shrink mx-3 text-xs text-slate-400">or continue with</span>
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleOAuth('google')}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  Google
                </button>
                <button
                  type="button"
                  onClick={() => handleOAuth('apple')}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  Apple
                </button>
              </div>
            </>
          )}

          {mode !== 'update-password' && (
            <div className="text-center text-xs text-slate-500 dark:text-slate-400 pt-1">
              {mode === 'signin' ? (
                <>
                  New to PennyWise?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setMode('signup');
                    }}
                    className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    Create an account
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setInfoMsg(null);
                    setMode('signin');
                  }}
                  className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  Back to Sign In
                </button>
              )}
            </div>
          )}
          {(mode === 'signin' || mode === 'signup') && !isSupabaseConfigured && (
            <button
              type="button"
              disabled={busy}
              onClick={handleContinueLocalOffline}
              className="w-full min-h-[42px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
            >
              Continue in Offline Local Workspace
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
