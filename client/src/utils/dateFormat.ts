const dateFormatter = new Intl.DateTimeFormat("pl-PL", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
});
const timeFormatter = new Intl.DateTimeFormat("pl-PL", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
});

const parseDate = (value?: string | Date | null): Date | null => {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    return Number.isFinite(date.getTime()) ? date : null;
};

// Display in the device's timezone; API payloads still use localDateTime.ts.
export const formatDate = (value?: string | Date | null): string => {
    const date = parseDate(value);
    return date ? dateFormatter.format(date) : "—";
};

export const formatDateTime = (value?: string | Date | null): string => {
    const date = parseDate(value);
    return date ? `${dateFormatter.format(date)}, ${timeFormatter.format(date)}` : "—";
};
