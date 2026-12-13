import React, { useState } from 'react';
import { Hash, X } from 'lucide-react';
import { normalizeTags } from '../game/rules';
import { cn } from '../utils/cn';

/** Read-only tags shown on habit cards. */
export const TagChips: React.FC<{ tags: string[]; className?: string }> = ({ tags, className }) => {
    if (tags.length === 0) return null;
    return (
        <span className={cn('flex flex-wrap gap-1', className)}>
            {tags.map(tag => (
                <span key={tag} className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded-md">
                    #{tag}
                </span>
            ))}
        </span>
    );
};

interface TagInputProps {
    value: string[];
    onChange: (tags: string[]) => void;
    suggestions: string[];
}

/** Chip input: Enter or comma adds a tag, Backspace on empty removes the last one. */
export const TagInput: React.FC<TagInputProps> = ({ value, onChange, suggestions }) => {
    const [draft, setDraft] = useState('');

    const add = (raw: string) => {
        const next = normalizeTags([...value, ...raw.split(',')]);
        onChange(next);
        setDraft('');
    };
    const remove = (tag: string) => onChange(value.filter(t => t !== tag));
    const lower = value.map(t => t.toLowerCase());
    const available = suggestions
        .filter(s => !lower.includes(s.toLowerCase()))
        .filter(s => !draft || s.toLowerCase().includes(draft.replace(/^#/, '').toLowerCase()));

    return (
        <div>
            <div className="flex flex-wrap items-center gap-1.5 w-full px-3 py-2 rounded-xl border border-slate-200 focus-within:border-indigo-500 focus-within:ring-4 focus-within:ring-indigo-100 transition-all">
                {value.map(tag => (
                    <span key={tag} className="flex items-center gap-1 text-sm font-semibold text-indigo-700 bg-indigo-50 pl-2 pr-1 py-0.5 rounded-lg">
                        #{tag}
                        <button type="button" onClick={() => remove(tag)} className="p-0.5 text-indigo-400 hover:text-indigo-700" title={`Quitar #${tag}`}>
                            <X size={12} />
                        </button>
                    </span>
                ))}
                <input
                    type="text"
                    value={draft}
                    onChange={e => {
                        const v = e.target.value;
                        if (v.includes(',')) add(v);
                        else setDraft(v);
                    }}
                    onKeyDown={e => {
                        if (e.key === 'Enter') {
                            e.preventDefault();
                            if (draft.trim()) add(draft);
                        } else if (e.key === 'Backspace' && !draft && value.length > 0) {
                            remove(value[value.length - 1]);
                        }
                    }}
                    onBlur={() => draft.trim() && add(draft)}
                    placeholder={value.length ? 'Otra etiqueta…' : 'ej. salud, trabajo, mañana…'}
                    className="flex-1 min-w-[8rem] py-1 outline-none bg-transparent"
                />
            </div>
            {available.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                    {available.slice(0, 12).map(s => (
                        <button
                            key={s}
                            type="button"
                            onMouseDown={e => e.preventDefault()}
                            onClick={() => add(s)}
                            className="flex items-center gap-0.5 text-xs font-semibold text-slate-500 border border-dashed border-slate-300 hover:border-indigo-400 hover:text-indigo-600 px-2 py-0.5 rounded-lg"
                        >
                            <Hash size={11} />{s}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};
