const pad = (n: number) => String(n).padStart(2, '0');
const key = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const plus = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);

/** Easter Sunday (anonymous Gregorian algorithm). */
function easter(year: number) {
    const a = year % 19, b = Math.floor(year / 100), c = year % 100;
    const d = Math.floor(b / 4), e = b % 4, g = Math.floor((8 * b + 13) / 25);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const n = h + l - 7 * m + 114;
    return new Date(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}

/** Movable holidays (Ley 27.399): Tue/Wed go to the previous Monday, Thu/Fri to the next one. */
function moved(d: Date) {
    const shift: Record<number, number> = { 2: -1, 3: -2, 4: 4, 5: 3 };
    return plus(d, shift[d.getDay()] ?? 0);
}

const cache = new Map<number, Map<string, string>>();

/**
 * Argentine national holidays and non-working days of a year ("yyyy-MM-dd" → name).
 * Bridge days are decreed every year, so they are not here: the user adds them as days off.
 */
export function holidaysOf(year: number): Map<string, string> {
    const known = cache.get(year);
    if (known) return known;
    const e = easter(year);
    const day = (month: number, d: number) => new Date(year, month - 1, d);
    const list: [Date, string][] = [
        [day(1, 1), 'Año Nuevo'],
        [plus(e, -48), 'Carnaval'],
        [plus(e, -47), 'Carnaval'],
        [day(3, 24), 'Día de la Memoria'],
        [plus(e, -3), 'Jueves Santo'], // officially a non-working day, not a holiday
        [plus(e, -2), 'Viernes Santo'],
        [day(4, 2), 'Malvinas'],
        [day(5, 1), 'Día del Trabajador'],
        [day(5, 25), 'Revolución de Mayo'],
        [moved(day(6, 17)), 'Güemes'],
        [day(6, 20), 'Día de la Bandera'],
        [day(7, 9), 'Independencia'],
        [moved(day(8, 17)), 'San Martín'],
        [moved(day(10, 12)), 'Diversidad Cultural'],
        [moved(day(11, 20)), 'Soberanía Nacional'],
        [day(12, 8), 'Inmaculada Concepción'],
        [day(12, 25), 'Navidad'],
    ];
    const map = new Map(list.map(([d, name]) => [key(d), name]));
    cache.set(year, map);
    return map;
}

export const holidayName = (date: string) => holidaysOf(Number(date.slice(0, 4))).get(date) ?? null;

/** User exceptions by date: true = off, false = working even if it's a holiday. */
export type DaysOff = Record<string, boolean>;

export const isDayOff = (date: string, exceptions?: DaysOff) => exceptions?.[date] ?? holidayName(date) !== null;
