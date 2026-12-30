import { NavLink } from 'react-router-dom';
import { LayoutList, Scroll, Settings, Store, Target, User } from 'lucide-react';
import { cn } from '../utils/cn';

const NAV_ITEMS = [
    { to: '/habits', label: 'Hábitos', icon: LayoutList },
    { to: '/objetivos', label: 'Objetivos', icon: Target },
    { to: '/misiones', label: 'Misiones', icon: Scroll },
    { to: '/tienda', label: 'Tienda', icon: Store },
    { to: '/personaje', label: 'Personaje', icon: User },
    { to: '/configuracion', label: 'Configuración', icon: Settings },
];

/** Tabs under the HUD on desktop; a bottom tab bar (thumb reach) on phones. */
const TopNav = () => (
    <nav className={cn(
        "z-40 md:static md:flex md:justify-center md:pt-4 md:pb-2 md:px-4",
        "fixed bottom-0 inset-x-0 bg-white/95 dark:bg-zinc-950/95 backdrop-blur border-t border-slate-200 dark:border-zinc-800 md:border-0 md:bg-transparent md:backdrop-blur-none",
        "pb-[env(safe-area-inset-bottom)]"
    )}>
        <div className="flex items-stretch md:items-center md:gap-1 md:bg-slate-100 md:dark:bg-zinc-900/50 md:p-1 md:rounded-2xl">
            {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
                <NavLink
                    key={to}
                    to={to}
                    className={({ isActive }) =>
                        cn(
                            "flex-auto md:flex-none flex flex-col md:flex-row items-center justify-center gap-0.5 md:gap-2 py-2 md:px-4 md:rounded-xl transition-all font-bold text-[11px] md:text-sm",
                            isActive
                                ? "text-indigo-600 dark:text-indigo-400 md:bg-white md:dark:bg-zinc-800 md:shadow-sm"
                                : "text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        )
                    }
                >
                    <Icon size={20} strokeWidth={2.3} className="md:w-[18px] md:h-[18px]" />
                    <span>{label}</span>
                </NavLink>
            ))}
        </div>
    </nav>
);

export default TopNav;
