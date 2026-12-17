import { zodResolver } from '@hookform/resolvers/zod';
import {
  CheckCircle2,
  ChevronLeft,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Moon,
  Sun,
  User,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { getAuthRedirectUrl, getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import { resetPasswordSchema, signInSchema } from '../schemas/finance';
import { DEFAULT_LOCAL_USER_ID, ensureUserInitialized } from '../services/localDb';
import { pullFromSupabase } from '../services/syncEngine';
import { useAppStore } from '../stores/useAppStore';
import { BrandLogo } from './BrandLogo';

type OAuthProvider = 'google' | 'apple' | 'facebook';

function GoogleLogo() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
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
  );
}

function AppleLogo() {
  return (
    <svg className="w-5 h-5 shrink-0 fill-current text-slate-900 dark:text-white" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43Zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45Z" />
    </svg>
  );
}

function FacebookLogo() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#1877F2"
        d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.41c0-3.025 1.791-4.697 4.533-4.697 1.312 0 2.686.236 2.686.236v2.97h-1.513c-1.491 0-1.956.93-1.956 1.886v2.268h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073Z"
      />
    </svg>
  );
}

export type AuthModalMode = 'signin' | 'signup' | 'forgot' | 'verify' | 'update-password';

const signUpWithConfirmSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Enter your full name').max(80),
    email: z.string().trim().email('Enter a valid email address'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Z]/, 'Include at least one uppercase letter')
      .regex(/[0-9]/, 'Include at least one number'),
    confirmPassword: z.string().min(1, 'Confirm your password'),
  })
  .refine((vals) => vals.password === vals.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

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

const REMEMBER_EMAIL_KEY = 'pennywise_remember_email';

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

  const [rememberMe, setRememberMe] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(REMEMBER_EMAIL_KEY));
    } catch {
      return false;
    }
  });
  const [showSignInPw, setShowSignInPw] = useState(false);
  const [showSignUpPw, setShowSignUpPw] = useState(false);
  const [showSignUpConfirmPw, setShowSignUpConfirmPw] = useState(false);
  const [showUpdatePw, setShowUpdatePw] = useState(false);
  const [showUpdateConfirmPw, setShowUpdateConfirmPw] = useState(false);

  const oauthProviderRef = useRef<OAuthProvider>('google');
  const handledCallbackRef = useRef(false);

  const setUserSession = useAppStore((s) => s.setUserSession);
  const pushToast = useAppStore((s) => s.pushToast);

  const signInForm = useForm({
    resolver: zodResolver(signInSchema),
    defaultValues: {
      email: (() => {
        try {
          return localStorage.getItem(REMEMBER_EMAIL_KEY) ?? '';
        } catch {
          return '';
        }
      })(),
      password: '',
    },
  });
  const signUpForm = useForm({ resolver: zodResolver(signUpWithConfirmSchema) });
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
      try {
        if (rememberMe) {
          localStorage.setItem(REMEMBER_EMAIL_KEY, values.email.trim());
        } else {
          localStorage.removeItem(REMEMBER_EMAIL_KEY);
        }
      } catch {
        // Ignore storage errors
      }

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
          pushToast('success', 'Signed in successfully.');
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
          `Recovery email sent to ${values.email}. Please check your inbox and spam folder.`
        );
      } else {
        setInfoMsg(
          `Password reset preview for ${values.email}. Configure cloud auth keys to send live recovery emails.`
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
        throw new Error('Authentication service is not configured.');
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
          throw new Error('OAuth completed without a user session.');
        }

        const provider = oauthProviderRef.current;
        const providerLabel =
          provider === 'apple' ? 'Apple' : provider === 'facebook' ? 'Facebook' : 'Google';
        await ensureUserInitialized(sessionUser.id, {
          email: sessionUser.email ?? '',
          fullName:
            (sessionUser.user_metadata?.full_name as string) ||
            (sessionUser.user_metadata?.name as string) ||
            sessionUser.email?.split('@')[0] ||
            'PennyWise Member',
          avatarUrl:
            (sessionUser.user_metadata?.avatar_url as string) ||
            (sessionUser.user_metadata?.picture as string) ||
            null,
          provider,
          emailVerified: true,
        });
        await pullFromSupabase(sessionUser.id);
        localStorage.removeItem('pennywise_logged_out');
        setUserSession(sessionUser.id, true);
        await onAuthComplete();
        pushToast('success', `Signed in with ${providerLabel}.`);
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

  const handleOAuth = async (provider: OAuthProvider) => {
    setErrorMsg(null);
    setInfoMsg(null);
    oauthProviderRef.current = provider;
    handledCallbackRef.current = false;

    const providerLabel =
      provider === 'google' ? 'Google' : provider === 'apple' ? 'Apple' : 'Facebook';

    if (!supabase || !isSupabaseConfigured) {
      setErrorMsg(
        `${providerLabel} OAuth requires cloud authentication keys in your Secrets.`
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

  const switchMode = (nextMode: AuthModalMode) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setMode(nextMode);
  };

  const inputClass =
    'w-full min-h-[50px] pl-11 pr-4 rounded-full bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 shadow-[0_2px_10px_rgba(15,23,42,0.03)] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/35 focus:border-emerald-500 transition-all';

  const passwordInputClass =
    'w-full min-h-[50px] pl-11 pr-12 rounded-full bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 shadow-[0_2px_10px_rgba(15,23,42,0.03)] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/35 focus:border-emerald-500 transition-all';

  const heading =
    mode === 'signin'
      ? 'Log in'
      : mode === 'signup'
      ? 'Create Account'
      : mode === 'forgot'
      ? 'Forgot Password'
      : mode === 'verify'
      ? 'Verify Your Email'
      : 'Set New Password';

  const subtitle =
    mode === 'signin'
      ? 'Enter your email and password to securely access your account and manage your finances.'
      : mode === 'signup'
      ? 'Create a new account to get started and enjoy seamless tracking across your devices.'
      : mode === 'forgot'
      ? 'Enter your email address to receive a reset link and regain access to your account.'
      : mode === 'verify'
      ? 'Confirm the verification link sent to your inbox to activate cloud sync.'
      : 'Enter a strong new password for your PennyWise account.';

  return (
    <div
      className={
        isPage
          ? 'relative min-h-screen w-full flex flex-col items-center justify-center p-4 sm:p-6 bg-[#ECEFF3] dark:bg-[#060D1A]'
          : 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm'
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
          className="fixed top-4 right-4 z-10 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full border border-slate-200/80 dark:border-slate-700 bg-white/90 dark:bg-[#0D1A30] text-slate-600 dark:text-slate-300 shadow-sm hover:bg-white dark:hover:bg-slate-800 transition-colors"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
        </button>
      )}

      <div className="w-full max-w-[420px] rounded-[30px] bg-[#F9FAFB] dark:bg-[#0D1A30] border border-slate-200/80 dark:border-slate-800 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.12)] dark:shadow-2xl overflow-hidden">
        <div className="px-6 sm:px-8 pt-6 pb-8 space-y-6">
          {/* Minimalist Top Navigation Row */}
          <div className="flex items-center justify-between min-h-[40px]">
            {mode !== 'signin' ? (
              <button
                type="button"
                onClick={() => switchMode('signin')}
                aria-label="Back to Log in"
                className="w-10 h-10 rounded-full bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700 shadow-sm flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            ) : !isPage ? (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close authentication modal"
                className="w-10 h-10 rounded-full bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700 shadow-sm flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <span className="w-10" aria-hidden="true" />
            )}

            <div className="flex items-center gap-2">
              <BrandLogo size={32} />
              <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                PennyWise
              </span>
            </div>

            {!isPage && mode !== 'signin' ? (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close authentication modal"
                className="w-10 h-10 rounded-full bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700 shadow-sm flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <span className="w-10" aria-hidden="true" />
            )}
          </div>

          {/* Centered Title & Subtitle */}
          <div className="text-center space-y-2">
            <h2
              id="auth-modal-title"
              className="text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900 dark:text-white"
            >
              {heading}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-[300px] mx-auto">
              {subtitle}
            </p>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 text-center">
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed text-center">
              {infoMsg}
            </div>
          )}

          {mode === 'verify' && (
            <div className="text-center space-y-4 py-2">
              <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <Mail className="w-6 h-6" />
              </div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Verification link sent to {pendingEmail}
              </p>
              <button
                type="button"
                onClick={() => {
                  if (isPage) {
                    switchMode('signin');
                  } else {
                    onClose();
                  }
                }}
                className="w-full min-h-[50px] rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm shadow-emerald-500/20 transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                {isPage ? 'Back to Log in' : 'Continue to Workspace'}
              </button>
            </div>
          )}

          {mode === 'update-password' && (
            <form onSubmit={handleUpdatePassword} className="space-y-3.5">
              <div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showUpdatePw ? 'text' : 'password'}
                    {...updatePwForm.register('password')}
                    placeholder="New Password"
                    aria-label="New Password"
                    className={passwordInputClass}
                  />
                  <button
                    type="button"
                    onClick={() => setShowUpdatePw((v) => !v)}
                    aria-label={showUpdatePw ? 'Hide password' : 'Show password'}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showUpdatePw ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                </div>
                {updatePwForm.formState.errors.password && (
                  <p className="mt-1.5 pl-4 text-xs text-rose-600">
                    {updatePwForm.formState.errors.password.message}
                  </p>
                )}
              </div>

              <div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showUpdateConfirmPw ? 'text' : 'password'}
                    {...updatePwForm.register('confirmPassword')}
                    placeholder="Confirm New Password"
                    aria-label="Confirm New Password"
                    className={passwordInputClass}
                  />
                  <button
                    type="button"
                    onClick={() => setShowUpdateConfirmPw((v) => !v)}
                    aria-label={showUpdateConfirmPw ? 'Hide password' : 'Show password'}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showUpdateConfirmPw ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                </div>
                {updatePwForm.formState.errors.confirmPassword && (
                  <p className="mt-1.5 pl-4 text-xs text-rose-600">
                    {updatePwForm.formState.errors.confirmPassword.message}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[50px] rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-semibold shadow-sm shadow-emerald-500/20 transition-all disabled:opacity-60"
              >
                {busy ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          )}

          {mode === 'signin' && (
            <form onSubmit={handleSignIn} className="space-y-3.5">
              <div>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    {...signInForm.register('email')}
                    placeholder="Email address"
                    aria-label="Email address"
                    className={inputClass}
                  />
                </div>
                {signInForm.formState.errors.email && (
                  <p className="mt-1.5 pl-4 text-xs text-rose-600">
                    {signInForm.formState.errors.email.message}
                  </p>
                )}
              </div>

              <div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showSignInPw ? 'text' : 'password'}
                    {...signInForm.register('password')}
                    placeholder="Password"
                    aria-label="Password"
                    className={passwordInputClass}
                  />
                  <button
                    type="button"
                    onClick={() => setShowSignInPw((v) => !v)}
                    aria-label={showSignInPw ? 'Hide password' : 'Show password'}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showSignInPw ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                </div>
                {signInForm.formState.errors.password && (
                  <p className="mt-1.5 pl-4 text-xs text-rose-600">
                    {signInForm.formState.errors.password.message}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between px-1 pt-0.5 pb-1">
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-emerald-600"
                  />
                  <span>Remember me</span>
                </label>

                <button
                  type="button"
                  onClick={() => switchMode('forgot')}
                  className="text-xs font-medium text-slate-800 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                >
                  Forgot Password
                </button>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[50px] rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-semibold shadow-sm shadow-emerald-500/20 transition-all disabled:opacity-60"
              >
                {busy ? 'Signing in...' : 'Login'}
              </button>
            </form>
          )}

          {mode === 'signup' && (
            <form onSubmit={handleSignUp} className="space-y-3.5">
              <div>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    {...signUpForm.register('fullName')}
                    placeholder="Name"
                    aria-label="Full Name"
                    className={inputClass}
                  />
                </div>
                {signUpForm.formState.errors.fullName && (
                  <p className="mt-1.5 pl-4 text-xs text-rose-600">
                    {signUpForm.formState.errors.fullName.message}
                  </p>
                )}
              </div>

              <div>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    {...signUpForm.register('email')}
                    placeholder="Email address"
                    aria-label="Email address"
                    className={inputClass}
                  />
                </div>
                {signUpForm.formState.errors.email && (
                  <p className="mt-1.5 pl-4 text-xs text-rose-600">
                    {signUpForm.formState.errors.email.message}
                  </p>
                )}
              </div>

              <div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showSignUpPw ? 'text' : 'password'}
                    {...signUpForm.register('password')}
                    placeholder="Password (8+ chars, A-Z, 0-9)"
                    aria-label="Password"
                    className={passwordInputClass}
                  />
                  <button
                    type="button"
                    onClick={() => setShowSignUpPw((v) => !v)}
                    aria-label={showSignUpPw ? 'Hide password' : 'Show password'}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showSignUpPw ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                </div>
                {signUpForm.formState.errors.password && (
                  <p className="mt-1.5 pl-4 text-xs text-rose-600">
                    {signUpForm.formState.errors.password.message}
                  </p>
                )}
              </div>

              <div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showSignUpConfirmPw ? 'text' : 'password'}
                    {...signUpForm.register('confirmPassword')}
                    placeholder="Confirm Password"
                    aria-label="Confirm Password"
                    className={passwordInputClass}
                  />
                  <button
                    type="button"
                    onClick={() => setShowSignUpConfirmPw((v) => !v)}
                    aria-label={showSignUpConfirmPw ? 'Hide password' : 'Show password'}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showSignUpConfirmPw ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                </div>
                {signUpForm.formState.errors.confirmPassword && (
                  <p className="mt-1.5 pl-4 text-xs text-rose-600">
                    {signUpForm.formState.errors.confirmPassword.message}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[50px] rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-semibold shadow-sm shadow-emerald-500/20 transition-all disabled:opacity-60 mt-1"
              >
                {busy ? 'Creating account...' : 'Create Account'}
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    {...forgotForm.register('email')}
                    placeholder="Email address"
                    aria-label="Email address"
                    className={inputClass}
                  />
                </div>
                {forgotForm.formState.errors.email && (
                  <p className="mt-1.5 pl-4 text-xs text-rose-600">
                    {forgotForm.formState.errors.email.message}
                  </p>
                )}
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[50px] rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-semibold shadow-sm shadow-emerald-500/20 transition-all disabled:opacity-60"
              >
                {busy ? 'Sending...' : 'Continue'}
              </button>
            </form>
          )}

          {/* Switch Mode Link */}
          {(mode === 'signin' || mode === 'signup') && (
            <div className="text-center text-xs text-slate-600 dark:text-slate-400">
              {mode === 'signin' ? (
                <>
                  Don&apos;t have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    Sign Up here
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('signin')}
                    className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    Sign In here
                  </button>
                </>
              )}
            </div>
          )}

          {/* Circular Social OAuth Buttons */}
          {(mode === 'signin' || mode === 'signup') && (
            <div className="space-y-4 pt-1">
              <div className="relative flex items-center">
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                <span className="shrink mx-3 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Or Continue With Account
                </span>
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              </div>

              <div className="flex items-center justify-center gap-4">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleOAuth('facebook')}
                  aria-label="Continue with Facebook"
                  className="w-12 h-12 rounded-full bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700 shadow-[0_4px_14px_rgba(15,23,42,0.06)] hover:shadow-md hover:-translate-y-0.5 transition-all flex items-center justify-center disabled:opacity-60"
                >
                  <FacebookLogo />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleOAuth('google')}
                  aria-label="Continue with Google"
                  className="w-12 h-12 rounded-full bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700 shadow-[0_4px_14px_rgba(15,23,42,0.06)] hover:shadow-md hover:-translate-y-0.5 transition-all flex items-center justify-center disabled:opacity-60"
                >
                  <GoogleLogo />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleOAuth('apple')}
                  aria-label="Continue with Apple"
                  className="w-12 h-12 rounded-full bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700 shadow-[0_4px_14px_rgba(15,23,42,0.06)] hover:shadow-md hover:-translate-y-0.5 transition-all flex items-center justify-center disabled:opacity-60"
                >
                  <AppleLogo />
                </button>
              </div>
            </div>
          )}

          {(mode === 'signin' || mode === 'signup') && !isSupabaseConfigured && (
            <button
              type="button"
              disabled={busy}
              onClick={handleContinueLocalOffline}
              className="w-full min-h-[44px] rounded-full bg-slate-200/70 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
            >
              Continue in Offline Local Workspace
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
