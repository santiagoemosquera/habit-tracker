import React, { useEffect, useState } from 'react';
import { useHabits } from '../context/HabitContext';
import HabitCard from './HabitCard';
import BadHabitCard from './BadHabitCard';
import HabitTable from './HabitTable';
import DaysOffModal from './DaysOffModal';
import { CalendarOff, Check, Edit2, LayoutGrid, Skull, Table2, Trash2, X } from 'lucide-react';
import { habitTags, skipsDaysOff } from '../game/rules';
import { cn } from '../utils/cn';
import type { Habit } from '../types';

const NO_TAG = '__none__';
const FILTER_KEY = 'habitTagFilter';
const LAYOUT_KEY = 'habitLayoutV2'; // V2: the table became the default
type Layout = 'cards' | 'table';

const HabitList: React.FC = () => {
    const { habits, allTags, renameTag, removeTag, reorderHabits } = useHabits();
    const [filter, setFilter] = useState<string | null>(() => localStorage.getItem(FILTER_KEY));
    const [layout, setLayout] = useState<Layout>(() => (localStorage.getItem(LAYOUT_KEY) === 'cards' ? 'cards' : 'table'));
    const [showDaysOff, setShowDaysOff] = useState(false);
    const [renaming, setRenaming] = useState(false);
    const [renameValue, setRenameValue] = useState('');
    const [draggedId, setDraggedId] = useState<string | null>(null);
    const [dragOverId, setDragOverId] = useState<string | null>(null);

    // Forget a filter whose tag no longer exists
    useEffect(() => {
        if (filter && filter !== NO_TAG && habits.length > 0 && !allTags.includes(filter)) setFilter(null);
    }, [filter, allTags, habits.length]);

    useEffect(() => {
        if (filter) localStorage.setItem(FILTER_KEY, filter);
        else localStorage.removeItem(FILTER_KEY);
        setRenaming(false);
    }, [filter]);

    const changeLayout = (next: Layout) => {
        setLayout(next);
        localStorage.setItem(LAYOUT_KEY, next);
    };

    const byOrder = (a: Habit, b: Habit) => a.order - b.order;
    const goodHabits = habits.filter(h => !h.archived && h.kind !== 'bad').sort(byOrder);
    const badHabits = habits.filter(h => !h.archived && h.kind === 'bad').sort(byOrder);

    const matches = (h: Habit) => {
        if (!filter) return true;
        const tags = habitTags(h);
        return filter === NO_TAG ? tags.length === 0 : tags.includes(filter);
    };
    const visibleGood = goodHabits.filter(matches);
    const visibleBad = badHabits.filter(matches);
    const untaggedCount = [...goodHabits, ...badHabits].filter(h => habitTags(h).length === 0).length;
    const countFor = (tag: string) => [...goodHabits, ...badHabits].filter(h => habitTags(h).includes(tag)).length;

    const endDrag = () => {
        setDraggedId(null);
        setDragOverId(null);
    };

    // Reorders within the whole list (good or bad), so a filtered view keeps everyone else's position
    const handleDrop = (list: Habit[], targetId: string) => {
        if (!draggedId || draggedId === targetId) return endDrag();
        const ids = list.map(h => h.id);
        const from = ids.indexOf(draggedId);
        const to = ids.indexOf(targetId);
        if (from === -1 || to === -1) return endDrag();
        ids.splice(from, 1);
        ids.splice(to, 0, draggedId);
        reorderHabits(ids);
        endDrag();
    };

    const dragProps = (habit: Habit, list: Habit[]) => ({
        isDragOver: dragOverId === habit.id,
        onDragStart: (e: React.DragEvent) => {
            e.dataTransfer.effectAllowed = 'move';
            setDraggedId(habit.id);
        },
        onDragOver: (e: React.DragEvent) => {
            e.preventDefault();
            if (draggedId && draggedId !== habit.id) setDragOverId(habit.id);
        },
        onDrop: (e: React.DragEvent) => {
            e.preventDefault();
            handleDrop(list, habit.id);
        },
        onDragEnd: endDrag,
    });

    const saveRename = () => {
        const next = renameValue.trim().replace(/^#+/, '');
        if (filter && filter !== NO_TAG && next && next !== filter) {
            renameTag(filter, next);
            setFilter(next);
        }
        setRenaming(false);
    };

    const deleteTag = () => {
        if (!filter || filter === NO_TAG) return;
        if (!confirm(`¿Quitar la etiqueta #${filter} de ${countFor(filter)} hábito(s)? Los hábitos no se borran.`)) return;
        removeTag(filter);
        setFilter(null);
    };

    const chip = (key: string | null, label: string, count: number) => (
        <button
            key={key ?? 'all'}
            onClick={() => setFilter(key)}
            className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-bold transition-all whitespace-nowrap",
                filter === key
                    ? "bg-slate-900 text-white dark:bg-indigo-600"
                    : "bg-white dark:bg-zinc-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-zinc-800 hover:border-slate-300"
            )}
        >
            {label}
            <span className={cn("text-xs font-semibold", filter === key ? "text-white/70" : "text-slate-400")}>{count}</span>
        </button>
    );

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-3">
            <div className="flex w-fit bg-slate-100 dark:bg-zinc-800 rounded-xl p-1">
                {([['table', 'Tabla', Table2], ['cards', 'Tarjetas', LayoutGrid]] as const).map(([key, label, Icon]) => (
                    <button
                        key={key}
                        onClick={() => changeLayout(key)}
                        aria-pressed={layout === key}
                        className={cn(
                            "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-bold transition-colors",
                            layout === key ? "bg-white dark:bg-zinc-700 text-slate-900 dark:text-white shadow-sm" : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                        )}
                    >
                        <Icon size={16} /> {label}
                    </button>
                ))}
            </div>
            {goodHabits.some(h => skipsDaysOff(h.activeDays)) && (
                <button onClick={() => setShowDaysOff(true)} className="flex items-center gap-1.5 text-sm font-bold text-slate-500 hover:text-indigo-600">
                    <CalendarOff size={16} /> Días no laborables
                </button>
            )}
            </div>
            {showDaysOff && <DaysOffModal onClose={() => setShowDaysOff(false)} />}

            {/* Tag filters */}
            {(allTags.length > 0 || untaggedCount > 0) && (
                <div className="space-y-3">
                    <div className="flex flex-wrap gap-2">
                        {chip(null, 'Todas', goodHabits.length + badHabits.length)}
                        {allTags.map(tag => chip(tag, `#${tag}`, countFor(tag)))}
                        {untaggedCount > 0 && allTags.length > 0 && chip(NO_TAG, 'Sin etiqueta', untaggedCount)}
                    </div>

                    {filter && filter !== NO_TAG && (
                        <div className="flex items-center gap-2 px-1 text-sm">
                            {renaming ? (
                                <>
                                    <span className="text-slate-400">#</span>
                                    <input
                                        autoFocus
                                        value={renameValue}
                                        onChange={e => setRenameValue(e.target.value)}
                                        onKeyDown={e => {
                                            if (e.key === 'Enter') saveRename();
                                            if (e.key === 'Escape') setRenaming(false);
                                        }}
                                        className="font-bold text-slate-900 dark:text-white bg-transparent border-b-2 border-indigo-500 outline-none w-48"
                                    />
                                    <button onClick={saveRename} className="p-1 text-green-500 hover:bg-green-50 dark:hover:bg-green-900/20 rounded" title="Guardar">
                                        <Check size={16} />
                                    </button>
                                    <button onClick={() => setRenaming(false)} className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded" title="Cancelar">
                                        <X size={16} />
                                    </button>
                                </>
                            ) : (
                                <>
                                    <button
                                        onClick={() => { setRenameValue(filter); setRenaming(true); }}
                                        className="flex items-center gap-1 text-slate-400 hover:text-indigo-600"
                                    >
                                        <Edit2 size={13} /> Renombrar #{filter}
                                    </button>
                                    <span className="text-slate-300">·</span>
                                    <button onClick={deleteTag} className="flex items-center gap-1 text-slate-400 hover:text-red-500">
                                        <Trash2 size={13} /> Quitar etiqueta
                                    </button>
                                </>
                            )}
                        </div>
                    )}
                </div>
            )}

            {layout === 'table' && visibleGood.length + visibleBad.length > 0 && (
                <HabitTable habits={[...visibleGood, ...visibleBad]} />
            )}

            {layout === 'cards' && visibleGood.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {visibleGood.map(habit => (
                        <HabitCard key={habit.id} habit={habit} {...dragProps(habit, goodHabits)} />
                    ))}
                </div>
            )}

            {visibleGood.length === 0 && visibleBad.length === 0 && filter && (
                <p className="text-center text-slate-400 py-10">No hay hábitos con este filtro.</p>
            )}

            {layout === 'cards' && visibleBad.length > 0 && (
                <div>
                    <div className="flex items-center gap-2 mb-4 px-1">
                        <h3 className="text-xl font-bold text-rose-600 dark:text-rose-400 flex items-center gap-2">
                            <Skull size={20} /> Malos hábitos
                            <span className="text-xs font-normal text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">
                                {visibleBad.length}
                            </span>
                        </h3>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {visibleBad.map(habit => (
                            <BadHabitCard key={habit.id} habit={habit} {...dragProps(habit, badHabits)} />
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
};

export default HabitList;
