import React, { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

const DISMISS_KEY = 'mza_install_banner_dismissed_at';
const DISMISS_DAYS = 30;

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && 'ontouchend' in document);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return isIos && isSafari;
}

function wasRecentlyDismissed(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const ageDays = (Date.now() - Number(raw)) / 86400000;
    return Number.isFinite(ageDays) && ageDays < DISMISS_DAYS;
  } catch {
    return false;
  }
}

/**
 * Shows a small install prompt so the committee app can be added to the phone's
 * home screen (Android/Chrome: native prompt, iOS Safari: Share menu hint).
 */
export function InstallAppBanner() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [iosHint, setIosHint] = useState(false);

  useEffect(() => {
    if (isStandalone() || wasRecentlyDismissed()) return;

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
      setVisible(true);
    };
    const onInstalled = () => setVisible(false);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    // iOS never fires beforeinstallprompt, so show the manual instructions.
    let timer: number | undefined;
    if (isIosSafari()) {
      timer = window.setTimeout(() => {
        setIosHint(true);
        setVisible(true);
      }, 2500);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
  };

  const install = async () => {
    if (!promptEvent) return;
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === 'accepted') setVisible(false);
    setPromptEvent(null);
  };

  if (!visible) return null;

  return (
    <div className="no-print fixed bottom-3 inset-x-3 sm:inset-x-auto sm:right-4 sm:bottom-4 z-[60]">
      <div className="mx-auto max-w-md rounded-2xl bg-[#064E3B] text-white shadow-2xl ring-1 ring-white/15 px-4 py-3 flex items-start gap-3">
        <img
          src="/icons/icon-192.png"
          alt="MZA Umrah"
          className="w-10 h-10 rounded-xl shrink-0 shadow"
        />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold leading-tight">Install MZA Umrah App</p>
          {iosHint ? (
            <p className="text-[11px] text-emerald-100 mt-1 leading-snug">
              Tap <Share className="inline w-3 h-3 -mt-0.5" /> Share, then{' '}
              <span className="font-semibold">Add to Home Screen</span> to get the app icon.
            </p>
          ) : (
            <p className="text-[11px] text-emerald-100 mt-1 leading-snug">
              Add it to your home screen for one-tap access, just like any other app.
            </p>
          )}
        </div>
        {!iosHint && (
          <button
            type="button"
            onClick={install}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-white text-[#064E3B] px-3 py-2 text-xs font-bold hover:bg-emerald-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Install
          </button>
        )}
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss install banner"
          className="shrink-0 text-emerald-200 hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
