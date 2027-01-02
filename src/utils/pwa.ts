import { format } from 'date-fns';

interface InstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

// Chrome fires this once, early: keep it for the button in Configuración
let installPrompt: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const setPrompt = (e: InstallPromptEvent | null) => {
    installPrompt = e;
    listeners.forEach(l => l());
};

export const getInstallPrompt = () => installPrompt;
export const onInstallPromptChange = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};
export async function install() {
    const e = installPrompt;
    if (!e) return;
    await e.prompt();
    await e.userChoice;
    setPrompt(null); // it can only be used once
}

export const isInstalled = () =>
    window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

export const isIOS = () =>
    /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const STALE_MS = 60 * 60 * 1000;

/** An installed app stays open for days: come back to fresh data, the right day and the latest version. */
function reloadWhenStale() {
    let hiddenAt: { time: number; day: string } | null = null;
    const day = () => format(new Date(), 'yyyy-MM-dd');
    document.addEventListener('visibilitychange', e => {
        if (document.visibilityState === 'hidden') {
            hiddenAt = { time: Date.now(), day: day() };
            return;
        }
        const stale = hiddenAt && (hiddenAt.day !== day() || Date.now() - hiddenAt.time > STALE_MS);
        const writing = [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('form input[type="text"], form input:not([type]), form textarea')].some(i => i.value);
        if (!stale || writing || !navigator.onLine || location.pathname.includes('timer')) return;
        e.stopImmediatePropagation(); // the reloaded page judges the day, so its report isn't lost
        location.reload();
    });
}

/** Call before React mounts, so these listeners run first. */
export function setupPwa() {
    window.addEventListener('beforeinstallprompt', e => {
        e.preventDefault();
        setPrompt(e as InstallPromptEvent);
    });
    window.addEventListener('appinstalled', () => setPrompt(null));
    reloadWhenStale();
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('/sw.js').catch(err => console.error('Service worker', err));
        });
    }
}
