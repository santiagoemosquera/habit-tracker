// Pure game rules shared by the API (server) and the UI (client).
// Keep this file free of runtime imports so it bundles cleanly on both sides.
import type {
    Attribute, BadSeverity, DifficultyMode, GoodDifficulty, LevelProgress, QuestSize,
} from '../types/game';
import { isDayOff, type DaysOff } from './holidays.js';

// Virtues the character trains (the "attributes" of the RPG)
export const ATTRIBUTES: Record<Attribute, { label: string; icon: string; color: string; hint: string }> = {
    wisdom: { label: 'Sabiduría', icon: '🦉', color: '#3b82f6', hint: 'Lectura, estudio, formación' },
    serenity: { label: 'Serenidad', icon: '🌊', color: '#06b6d4', hint: 'Meditación, caminatas, calma' },
    temperance: { label: 'Templanza', icon: '⚖️', color: '#10b981', hint: 'Alimentación, sueño, días sin recaídas' },
    courage: { label: 'Coraje', icon: '🦁', color: '#f59e0b', hint: 'Trabajo profundo, proyectos, salir de la zona de confort' },
    kindness: { label: 'Bondad', icon: '🤝', color: '#ec4899', hint: 'Familia, amigos, no criticar' },
};

export const ATTRIBUTE_KEYS = Object.keys(ATTRIBUTES) as Attribute[];

/** Default virtue when nothing else applies (quests, goals, untagged habits). */
export const DEFAULT_ATTRIBUTE: Attribute = 'courage';

// Attributes used before they became virtues
const LEGACY_ATTRIBUTES: Record<string, Attribute> = {
    intellect: 'wisdom', spirit: 'serenity', vitality: 'temperance', discipline: 'courage', charisma: 'kindness',
};

/** Maps any stored attribute (including legacy names) to a current virtue. */
export function toAttribute(value?: string | null): Attribute | null {
    if (!value) return null;
    if (value in ATTRIBUTES) return value as Attribute;
    return LEGACY_ATTRIBUTES[value] ?? null;
}

/** Cleans a list of stored virtues: maps legacy names, drops unknown values and duplicates. */
export function toAttributes(values: readonly (string | null | undefined)[] | null | undefined): Attribute[] {
    const out: Attribute[] = [];
    for (const v of values ?? []) {
        const a = toAttribute(v);
        if (a && !out.includes(a)) out.push(a);
    }
    return out;
}

const CATEGORY_KEYWORDS: Record<Attribute, string[]> = {
    wisdom: ['sabidur', 'wisdom', 'mente', 'mind', 'estudio', 'study', 'lectura', 'leer', 'read', 'aprend', 'learn', 'idioma', 'curso', 'formaci'],
    serenity: ['serenidad', 'calma', 'paz', 'bienestar', 'mindful', 'medit', 'journal', 'camin', 'respir'],
    temperance: ['templanza', 'salud', 'health', 'aliment', 'comida', 'comer', 'dieta', 'nutri', 'sueño', 'sleep', 'alcohol'],
    courage: ['coraje', 'valent', 'trabajo', 'work', 'producti', 'proyecto', 'project', 'foco', 'gym', 'deporte', 'ejercicio', 'fitness'],
    kindness: ['bondad', 'social', 'famil', 'amig', 'friend', 'pareja', 'network', 'relacion', 'critic', 'ayud'],
};

export const GOOD_PRESETS: Record<GoodDifficulty, { label: string; xp: number; gold: number; hp: number; hint: string }> = {
    trivial: { label: 'Trivial', xp: 5, gold: 2, hp: 2, hint: '< 5 min, casi automático' },
    easy: { label: 'Fácil', xp: 10, gold: 5, hp: 4, hint: '5–15 min' },
    medium: { label: 'Media', xp: 20, gold: 10, hp: 7, hint: '15–45 min o cuesta arrancar' },
    hard: { label: 'Difícil', xp: 35, gold: 18, hp: 10, hint: '> 45 min o mucha resistencia' },
};

export const BAD_PRESETS: Record<BadSeverity, { label: string; gold: number; hp: number; hint: string }> = {
    light: { label: 'Leve', gold: 5, hp: 5, hint: 'Redes de más, snack fuera de horario' },
    medium: { label: 'Media', gold: 15, hp: 10, hint: 'Comida chatarra, procrastinar 1h' },
    severe: { label: 'Grave', gold: 40, hp: 20, hint: 'Fumar, apostar, borrachera' },
};

export const QUEST_PRESETS: Record<QuestSize, { label: string; xp: number; gold: number; hint: string }> = {
    small: { label: 'Pequeña', xp: 30, gold: 15, hint: 'Pagar una factura, llamar al médico' },
    medium: { label: 'Mediana', xp: 75, gold: 40, hint: 'Ordenar el placard, un trámite' },
    large: { label: 'Grande', xp: 200, gold: 100, hint: 'Terminar un curso, una mudanza' },
    epic: { label: 'Épica', xp: 500, gold: 250, hint: 'Lanzar un proyecto, una media maratón' },
};

export interface ModeConfig {
    label: string;
    description: string;
    reward: number;        // multiplier for XP / gold earned
    penalty: number;       // multiplier for gold / HP lost to bad habits
    missedDaily: number;   // multiplier for HP damage of missed dailies (0 = none)
    deathGoldPct: number;  // share of gold lost on defeat
    deathResetsCombo: boolean;
    deathLosesLevel: boolean;
}

export const MODES: Record<DifficultyMode, ModeConfig> = {
    relaxed: {
        label: 'Relajado', description: 'Castigos a la mitad y sin daño por dailies incumplidas.',
        reward: 1, penalty: 0.5, missedDaily: 0, deathGoldPct: 0.1, deathResetsCombo: false, deathLosesLevel: false,
    },
    normal: {
        label: 'Normal', description: 'Recomendado para empezar. Equilibrio entre premio y castigo.',
        reward: 1, penalty: 1, missedDaily: 1, deathGoldPct: 0.2, deathResetsCombo: true, deathLosesLevel: false,
    },
    hard: {
        label: 'Difícil', description: '+20% de premios, castigos ×1.5. Para cuando nunca bajás de 70% HP.',
        reward: 1.2, penalty: 1.5, missedDaily: 1.5, deathGoldPct: 0.3, deathResetsCombo: true, deathLosesLevel: false,
    },
    hardcore: {
        label: 'Hardcore', description: '+50% de premios, castigos ×2. Morir te quita un nivel.',
        reward: 1.5, penalty: 2, missedDaily: 2, deathGoldPct: 0.5, deathResetsCombo: true, deathLosesLevel: true,
    },
};

export const CRIT_CHANCE = 0.15;
export const DROP_CHANCE = 0.05;
export const DROP_MIN = 10;
export const DROP_MAX = 30;
export const PERFECT_DAY = { xp: 50, gold: 25, regen: 10 };
/** HP recovered on a good (≥80%) but not perfect day, so a solid week heals you. */
export const GOOD_DAY_REGEN = 5;
export const CLEAN_DAY_XP = 5;
export const QUEST_STEP_XP = 5;
export const QUEST_EARLY_BONUS = 0.25;
export const QUEST_OVERDUE_PCT = 0.1;
export const COMBO_THRESHOLD = 0.8;
// Going past a numeric target: +50% of the base reward per extra "target" done, up to +200% (x3 total)
export const OVERACHIEVE_RATE = 0.5;
export const OVERACHIEVE_CAP = 2;
export const MAX_JUDGED_DAYS = 30;

export const SHOP_ITEMS = {
    potion: { name: 'Poción', emoji: '🧪', cost: 30, hp: 25, note: '+25 HP' },
    shield: { name: 'Escudo de racha', emoji: '🛡️', cost: 80, max: 2, note: 'Protege tu combo un día (máx 2)' },
} as const;
export type ShopItem = keyof typeof SHOP_ITEMS;

export const LEVEL_TITLES: { level: number; title: string }[] = [
    { level: 40, title: 'Leyenda' },
    { level: 30, title: 'Maestro' },
    { level: 20, title: 'Héroe' },
    { level: 15, title: 'Veterano' },
    { level: 10, title: 'Aventurero' },
    { level: 5, title: 'Aprendiz' },
    { level: 1, title: 'Novato' },
];

// --- Progression ---

/** XP needed to go from level n to n+1. */
export const xpToNext = (level: number) => Math.round(100 * Math.pow(level, 1.5));

export function levelFromXp(totalXp: number): LevelProgress {
    let level = 1;
    let remaining = Math.max(0, totalXp);
    while (remaining >= xpToNext(level)) {
        remaining -= xpToNext(level);
        level++;
    }
    return { xp: totalXp, level, xpIntoLevel: remaining, xpForNext: xpToNext(level) };
}

export const titleForLevel = (level: number) =>
    (LEVEL_TITLES.find(t => level >= t.level) ?? LEVEL_TITLES[LEVEL_TITLES.length - 1]).title;

export const maxHp = (level: number) => 100 + 5 * (level - 1);

export const comboMultiplier = (combo: number) => 1 + 0.05 * Math.min(Math.max(combo, 0), 20);

// --- Habits ---

export interface GameHabit {
    id: string;
    name: string;
    category?: string | null;
    tags?: string[] | null;
    kind?: string | null;
    difficulty?: string | null;
    attribute?: string | null;
    customXp?: number | null;
    customGold?: number | null;
    customHp?: number | null;
    frequency: string;
    metricType: string;
    targetValue: number;
    unit?: string | null;
    goal: number;
    activeDays?: string | null;
    daysOff?: DaysOff;
    minValue?: number | null;
}

export function attributeForCategory(category?: string | null): Attribute {
    const c = (category || '').toLowerCase();
    for (const attr of ATTRIBUTE_KEYS) {
        if (CATEGORY_KEYWORDS[attr].some(k => c.includes(k))) return attr;
    }
    return DEFAULT_ATTRIBUTE;
}

export function attributeForHabit(habit: Pick<GameHabit, 'attribute' | 'category' | 'tags'>): Attribute {
    return toAttribute(habit.attribute) ?? attributeForTags(habitTags(habit));
}

// --- Tags ---

/** Cleans user-typed tags: trims, drops a leading "#", collapses spaces and removes duplicates (case-insensitive). */
export function normalizeTags(input: readonly string[] | null | undefined): string[] {
    const out: string[] = [];
    for (const raw of input ?? []) {
        const tag = raw.replace(/^#+/, '').replace(/\s+/g, ' ').trim();
        if (tag && !out.some(t => t.toLowerCase() === tag.toLowerCase())) out.push(tag);
    }
    return out;
}

/** A habit's tags; habits saved before tags existed fall back to their category. */
export function habitTags(habit: Pick<GameHabit, 'category' | 'tags'>): string[] {
    if (habit.tags && habit.tags.length > 0) return habit.tags;
    const c = habit.category?.trim();
    return c && c !== 'General' && c !== 'Other' ? [c] : [];
}

export function attributeForTags(tags: readonly string[]): Attribute {
    return attributeForCategory(tags.join(' '));
}

export const isBadHabit = (habit: Pick<GameHabit, 'kind'>) => habit.kind === 'bad';

export const WEEKDAYS = [
    { day: 1, short: 'L', label: 'Lun' },
    { day: 2, short: 'M', label: 'Mar' },
    { day: 3, short: 'X', label: 'Mié' },
    { day: 4, short: 'J', label: 'Jue' },
    { day: 5, short: 'V', label: 'Vie' },
    { day: 6, short: 'S', label: 'Sáb' },
    { day: 0, short: 'D', label: 'Dom' },
];
export const WORKDAYS = '1,2,3,4,5';
/** Mon–Fri except holidays and the user's days off. */
export const WORKING_DAYS = `${WORKDAYS},L`;
export const skipsDaysOff = (activeDays?: string | null) => !!activeDays && activeDays.split(',').includes('L');

/** Weekdays (0=Sun..6=Sat) a daily habit is due on; null = every day. */
export function parseActiveDays(activeDays?: string | null): number[] | null {
    if (!activeDays) return null;
    const days = activeDays.split(',').map(Number).filter(n => n >= 0 && n <= 6);
    return days.length === 0 || days.length === 7 ? null : days;
}

export function describeActiveDays(activeDays?: string | null) {
    const days = parseActiveDays(activeDays);
    if (!days) return 'Todos los días';
    if (activeDays === WORKING_DAYS) return 'Días laborables';
    if ([...days].sort().join(',') === WORKDAYS) return 'Lun–Vie';
    return WEEKDAYS.filter(w => days.includes(w.day)).map(w => w.label).join(', ');
}

const UNIT_ES: Record<string, string> = {
    minute: 'min', minutes: 'min', min: 'min', mins: 'min', minuto: 'min', minutos: 'min', times: 'veces', time: 'vez', pages: 'páginas', page: 'página',
    hours: 'h', hour: 'h', steps: 'pasos', glasses: 'vasos', liters: 'litros', km: 'km', 'kg (peso)': 'kg',
};

/** Short Spanish label for a habit unit ("minutes" → "min"). */
export const unitLabel = (unit?: string | null) => (unit ? UNIT_ES[unit.trim().toLowerCase()] ?? unit : '');

/** Unit of habits measured in hours and minutes: values are stored as minutes, shown and typed as "7:30". */
export const DURATION_UNIT = 'h:mm';
export const isDuration = (unit?: string | null) => unit === DURATION_UNIT;

/** Unit of body-weight habits: values are stored in 100 g steps (725 = 72,5 kg). Any weigh-in counts as done. */
export const WEIGHT_UNIT = 'kg (peso)';
export const WEIGHT_SCALE = 10;
export const isWeight = (unit?: string | null) => unit === WEIGHT_UNIT;
/** Values typed as text ("7:30", "72,5") instead of whole numbers. */
export const isTypedText = (unit?: string | null) => isDuration(unit) || isWeight(unit);

/** Editable text of a value: 450 → "7:30" for durations, 725 → "72,5" for weight, plain number otherwise. */
export const amountText = (value: number, unit?: string | null) =>
    isWeight(unit) ? String(value / WEIGHT_SCALE).replace('.', ',')
    : isDuration(unit) ? `${Math.floor(value / 60)}:${String(Math.round(value % 60)).padStart(2, '0')}` : String(value);

/** Reads what was typed: "7:30", "7.30", "730" or "7" (hours) for durations. Empty is 0; null if not understood. */
export function parseAmount(text: string, unit?: string | null): number | null {
    const t = text.trim();
    if (t === '') return 0;
    if (isWeight(unit)) {
        const kg = /^\d{1,3}([.,]\d+)?$/.test(t) ? Number(t.replace(',', '.')) : NaN;
        return kg === 0 ? 0 : kg >= 20 && kg <= 300 ? Math.round(kg * WEIGHT_SCALE) : null;
    }
    if (!isDuration(unit)) {
        const n = Math.round(Number(t.replace(',', '.')));
        return Number.isFinite(n) && n >= 0 ? n : null;
    }
    const m = t.match(/^(\d{1,2})(?:\s*[:.,h]?\s*(\d{2})\s*m?)?h?$/i);
    if (!m) return null;
    const total = Number(m[1]) * 60 + Number(m[2] ?? 0);
    return Number(m[2] ?? 0) < 60 && total <= 24 * 60 ? total : null;
}

/** "Lun–Vie · 15 min", "Todos los días", "3 veces por semana". */
export function describeHabit(habit: Pick<GameHabit, 'frequency' | 'metricType' | 'targetValue' | 'goal' | 'activeDays'> & { unit?: string | null; kind?: string | null }) {
    if (isLimit(habit)) return `Máximo ${amountText(habit.targetValue, habit.unit)} h por día`;
    const target = habit.metricType === 'boolean' || isWeight(habit.unit) ? ''
        : isDuration(habit.unit) ? `${amountText(habit.targetValue, habit.unit)} h` : `${habit.targetValue} ${unitLabel(habit.unit)}`.trim();
    if (habit.frequency === 'daily') {
        const days = describeActiveDays(habit.activeDays);
        return target ? `${days} · ${target}` : days;
    }
    const per = habit.frequency === 'weekly' ? 'semana' : 'mes';
    const times = `${habit.goal} ${habit.goal === 1 ? 'vez' : 'veces'} por ${per}`;
    return target ? `${times} · ${target} c/u` : times;
}

/** Whether a daily habit is due on a YYYY-MM-DD date (rest days don't count as misses). */
export function isActiveOn(habit: Pick<GameHabit, 'activeDays' | 'daysOff'>, date: string) {
    if (skipsDaysOff(habit.activeDays) && isDayOff(date, habit.daysOff)) return false;
    const days = parseActiveDays(habit.activeDays);
    if (!days) return true;
    const [y, m, d] = date.split('-').map(Number);
    return days.includes(new Date(y, m - 1, d).getDay());
}

/** Base values for a habit: its custom overrides, or the preset of its difficulty. */
export function resolveHabitValues(habit: GameHabit) {
    if (isBadHabit(habit)) {
        const preset = BAD_PRESETS[(habit.difficulty as BadSeverity)] ?? BAD_PRESETS.medium;
        return { xp: 0, gold: habit.customGold ?? preset.gold, hp: habit.customHp ?? preset.hp };
    }
    const preset = GOOD_PRESETS[(habit.difficulty as GoodDifficulty)] ?? GOOD_PRESETS.easy;
    return {
        xp: habit.customXp ?? preset.xp,
        gold: habit.customGold ?? preset.gold,
        hp: habit.customHp ?? preset.hp,
    };
}

/** Bad habit measured in time with a daily limit ("up to 3:00"): it is a relapse only past the limit. */
export const isLimit = (habit: Pick<GameHabit, 'kind' | 'unit'>) => isBadHabit(habit) && isDuration(habit.unit);

/** Relapses a logged value stands for: the count itself, or one when a limit is passed. */
export const slipsOf = (habit: Pick<GameHabit, 'kind' | 'unit' | 'targetValue'>, value: number) =>
    isLimit(habit) ? (value > habit.targetValue ? 1 : 0) : value;

/** Whether a single log value reaches the target (earns the reward), or stays within a limit. */
export function isLogCompleted(habit: Pick<GameHabit, 'metricType' | 'targetValue'> & { kind?: string | null; unit?: string | null }, value: number) {
    if (isLimit(habit)) return value > 0 && value <= habit.targetValue;
    if (habit.metricType === 'boolean') return value >= 1;
    return value >= (habit.targetValue || 1);
}

/**
 * How many of its N times a weekly/monthly habit got done, given the values logged in that week/month.
 * With several times each day must reach the target by itself; with one, the whole period adds up.
 */
export function timesDone(habit: Pick<GameHabit, 'metricType' | 'targetValue' | 'goal'>, values: number[]) {
    if (habit.metricType !== 'boolean' && (habit.goal || 1) === 1) {
        return Math.floor(values.reduce((a, b) => a + b, 0) / (habit.targetValue || 1));
    }
    return values.filter(v => isLogCompleted(habit, v)).length;
}

export type LogTier = 'none' | 'partial' | 'minimum' | 'full';

/** Minimum viable value of a numeric habit, if it has a valid one (below the target). */
export function minimumOf(habit: Pick<GameHabit, 'metricType' | 'targetValue' | 'minValue'>) {
    if (habit.metricType === 'boolean' || !habit.minValue || habit.minValue <= 0) return null;
    return habit.minValue < (habit.targetValue || 1) ? habit.minValue : null;
}

export function logTier(habit: Pick<GameHabit, 'metricType' | 'targetValue' | 'minValue' | 'kind' | 'unit'>, value: number): LogTier {
    if (value <= 0) return 'none';
    if (isLogCompleted(habit, value)) return 'full';
    const min = minimumOf(habit);
    return min !== null && value >= min ? 'minimum' : 'partial';
}

/** Minimum viable or better: no damage and the streak/combo holds, even without reward. */
export const isLogSatisfied = (habit: Pick<GameHabit, 'metricType' | 'targetValue' | 'minValue' | 'kind' | 'unit'>, value: number) => {
    const tier = logTier(habit, value);
    return tier === 'full' || tier === 'minimum';
};

/** Extra share of the base reward for going past the target (0..OVERACHIEVE_CAP). */
export function overachieveRatio(habit: Pick<GameHabit, 'metricType' | 'targetValue' | 'unit'>, value: number) {
    if (habit.metricType === 'boolean' || isWeight(habit.unit)) return 0;
    const target = habit.targetValue || 1;
    const extra = value - target;
    return extra > 0 ? Math.min(OVERACHIEVE_CAP, OVERACHIEVE_RATE * (extra / target)) : 0;
}

// Deterministic RNG so re-toggling a habit can't re-roll crits.
export function seededRandom(seed: string) {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
        h ^= seed.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    let a = h >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Reward for a logged value: nothing below the target, base (+crit/drop) at it, plus a bonus past it. */
export function computeHabitReward(habit: GameHabit, date: string, combo: number, mode: DifficultyMode, value = habit.targetValue || 1) {
    if (!isLogCompleted(habit, value)) return { xp: 0, gold: 0, crit: false, drop: 0, bonusXp: 0, bonusGold: 0 };
    const base = resolveHabitValues(habit);
    const mult = comboMultiplier(combo) * MODES[mode].reward;
    const rng = seededRandom(`${habit.id}:${date}`);
    const crit = rng() < CRIT_CHANCE;
    const dropRoll = rng() < DROP_CHANCE;
    const drop = dropRoll ? DROP_MIN + Math.floor(rng() * (DROP_MAX - DROP_MIN + 1)) : 0;
    const gold = Math.round(base.gold * mult) * (crit ? 2 : 1);
    const ratio = overachieveRatio(habit, value);
    const bonusXp = Math.round(base.xp * mult * ratio);
    const bonusGold = Math.round(base.gold * mult * ratio);
    return { xp: Math.round(base.xp * mult) + bonusXp, gold: gold + drop + bonusGold, crit, drop, bonusXp, bonusGold };
}

/** Reward a value is worth without luck (no crit/drop): used for previews on the cards. */
export function expectedHabitReward(habit: GameHabit, combo: number, mode: DifficultyMode, value: number) {
    if (!isLogCompleted(habit, value)) return { xp: 0, gold: 0 };
    const base = resolveHabitValues(habit);
    const mult = comboMultiplier(combo) * MODES[mode].reward;
    const ratio = overachieveRatio(habit, value);
    return {
        xp: Math.round(base.xp * mult) + Math.round(base.xp * mult * ratio),
        gold: Math.round(base.gold * mult) + Math.round(base.gold * mult * ratio),
    };
}

export function computeHabitGoalBonus(habit: GameHabit, mode: DifficultyMode) {
    const base = resolveHabitValues(habit);
    return { xp: Math.round(base.xp * MODES[mode].reward), gold: Math.round(base.gold * MODES[mode].reward) };
}

export function computeBadHabitPenalty(habit: GameHabit, mode: DifficultyMode) {
    const base = resolveHabitValues(habit);
    const mult = MODES[mode].penalty;
    return { gold: Math.round(base.gold * mult), hp: Math.round(base.hp * mult) };
}

export function computeMissedDailyDamage(habit: GameHabit, mode: DifficultyMode) {
    return Math.round(resolveHabitValues(habit).hp * MODES[mode].missedDaily);
}

// --- Quests ---

export interface GameQuest {
    size: string;
    customXp?: number | null;
    customGold?: number | null;
    deadline?: string | null;
}

export function resolveQuestValues(quest: GameQuest) {
    const preset = QUEST_PRESETS[quest.size as QuestSize] ?? QUEST_PRESETS.small;
    return { xp: quest.customXp ?? preset.xp, gold: quest.customGold ?? preset.gold };
}

export function computeQuestReward(quest: GameQuest, today: string, mode: DifficultyMode) {
    const base = resolveQuestValues(quest);
    const onTime = !!quest.deadline && today <= quest.deadline;
    const mult = MODES[mode].reward * (onTime ? 1 + QUEST_EARLY_BONUS : 1);
    return { xp: Math.round(base.xp * mult), gold: Math.round(base.gold * mult), onTime };
}

export const computeQuestStepXp = (mode: DifficultyMode) => Math.round(QUEST_STEP_XP * MODES[mode].reward);

export const computeQuestOverduePenalty = (quest: GameQuest, mode: DifficultyMode) =>
    Math.round(resolveQuestValues(quest).gold * QUEST_OVERDUE_PCT * MODES[mode].penalty);

// --- Yearly goals ---

/** Rewards for crossing each share of a yearly goal. Falling back below a threshold takes it back. */
export const GOAL_MILESTONES = [
    { pct: 25, xp: 100, gold: 50 },
    { pct: 50, xp: 150, gold: 75 },
    { pct: 75, xp: 200, gold: 100 },
    { pct: 100, xp: 500, gold: 250 },
] as const;

export function goalMilestoneReward(m: { xp: number; gold: number }, mode: DifficultyMode) {
    const r = MODES[mode].reward;
    return { xp: Math.round(m.xp * r), gold: Math.round(m.gold * r) };
}

/** 0..1 progress from start to target; works for decreasing targets too (e.g. weight 85 → 78). */
export function metricProgress(start: number, target: number | null | undefined, current: number) {
    if (target == null || !isFinite(target)) return 0;
    if (target === start) return current === target ? 1 : 0;
    return Math.max(0, Math.min(1, (current - start) / (target - start)));
}

export const average = (parts: number[]) => (parts.length === 0 ? 0 : parts.reduce((a, b) => a + b, 0) / parts.length);

/** Last day that counts for a goal: its deadline or the end of its year. */
export const goalEnd = (goal: { year: number; deadline?: string | null }) => goal.deadline ?? `${goal.year}-12-31`;

/** Share of the year (or of the time up to `lastDay`) already elapsed on a date (for "en ritmo / atrasado"). */
export function yearElapsed(year: number, today: Date, lastDay = `${year}-12-31`) {
    const start = new Date(year, 0, 1).getTime();
    const [y, m, d] = lastDay.split('-').map(Number);
    const end = new Date(y, m - 1, d + 1).getTime();
    return Math.max(0, Math.min(1, (today.getTime() - start) / (end - start)));
}
