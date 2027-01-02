import { useSyncExternalStore } from 'react';
import { WifiOff } from 'lucide-react';

const subscribe = (cb: () => void) => {
    window.addEventListener('online', cb);
    window.addEventListener('offline', cb);
    return () => {
        window.removeEventListener('online', cb);
        window.removeEventListener('offline', cb);
    };
};

const OfflineBanner = () => {
    const online = useSyncExternalStore(subscribe, () => navigator.onLine);
    if (online) return null;
    return (
        <div role="status" className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 px-4 py-2 bg-amber-100 text-amber-950 text-sm font-semibold">
            <WifiOff size={16} /> Sin conexión: lo que cargues no se guarda.
            <button onClick={() => location.reload()} className="underline">Reintentar</button>
        </div>
    );
};

export default OfflineBanner;
