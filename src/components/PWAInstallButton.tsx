import { ChevronRight, Download, Share, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({
  variant = 'header',
}: {
  variant?: 'header' | 'sidebar' | 'row';
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [guideMode, setGuideMode] = useState<'ios' | 'desktop' | null>(null);

  if (isInstalled) {
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    if (isIOS) {
      setGuideMode('ios');
      return;
    }
    setGuideMode('desktop');
  };

  // Header & sidebar stay uncluttered: show automatically when native prompt is ready or on iOS Safari
  if (variant !== 'row' && !isInstallable && !isIOS) {
    return null;
  }

  const trigger =
    variant === 'row' ? (
      <button
        type="button"
        onClick={handleAction}
        className="w-full min-h-[54px] px-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
      >
        <span className="flex items-center gap-3 min-w-0">
          <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
            Install App
          </span>
        </span>
        <span className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {isInstallable ? 'Ready to install' : isIOS ? 'Add to Home' : 'Home / Desktop'}
          </span>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </span>
      </button>
    ) : variant === 'sidebar' ? (
      <button
        type="button"
        onClick={handleAction}
        className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{isIOS ? 'Add to Home Screen' : 'Install PennyWise'}</span>
      </button>
    ) : (
      <button
        type="button"
        onClick={handleAction}
        aria-label="Install PennyWise App"
        className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
      >
        <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
        <span>Install</span>
      </button>
    );

  return (
    <>
      {trigger}
      {guideMode && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          onClick={() => setGuideMode(null)}
        >
          <div
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto -mt-2" />
            <div className="flex items-center justify-between">
              <h3 id="pwa-guide-title" className="text-base font-semibold text-slate-900 dark:text-white">
                {guideMode === 'ios' ? 'Install on iPhone or iPad' : 'Install PennyWise App'}
              </h3>
              <button
                type="button"
                onClick={() => setGuideMode(null)}
                aria-label="Close install guide"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {guideMode === 'ios' ? (
              <ol className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    Tap the <strong className="inline-flex items-center gap-1 text-slate-900 dark:text-white"><Share className="w-3.5 h-3.5" /> Share</strong> button in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>
                    Scroll down and tap <strong className="text-slate-900 dark:text-white">Add to Home Screen</strong>.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    Open PennyWise directly in its own browser tab (not inside a preview frame) using Chrome, Edge, or Brave.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>
                    Click the <strong className="text-slate-900 dark:text-white">Install</strong> icon in the address bar or browser menu (<strong className="text-slate-900 dark:text-white">Add to Home screen / Install PennyWise</strong>).
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setGuideMode(null)}
              className="w-full min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
