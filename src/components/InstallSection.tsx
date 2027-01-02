import { useSyncExternalStore } from 'react';
import { Download } from 'lucide-react';
import { getInstallPrompt, install, isInstalled, isIOS, onInstallPromptChange } from '../utils/pwa';

/** How to put the app on the home screen; hidden once it runs installed. */
const InstallSection = () => {
    const prompt = useSyncExternalStore(onInstallPromptChange, getInstallPrompt);
    if (isInstalled()) return null;
    return (
        <section className="bg-white dark:bg-zinc-900 rounded-3xl border border-slate-200 dark:border-zinc-800 p-5">
            <h3 className="font-bold text-lg text-slate-900 dark:text-white">Instalar la app</h3>
            <p className="text-sm text-slate-500 mt-1">
                {prompt ? 'Queda con su propio ícono y se abre a pantalla completa, sin la barra del navegador.'
                    : isIOS() ? 'En Safari, tocá Compartir y después “Agregar a inicio”.'
                        : 'Abrí el menú del navegador (⋮) y elegí “Instalar app” o “Agregar a la pantalla principal”.'}
            </p>
            {prompt && (
                <button onClick={install} className="mt-4 flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm">
                    <Download size={16} /> Instalar
                </button>
            )}
        </section>
    );
};

export default InstallSection;
