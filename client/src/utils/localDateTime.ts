export const toDateTimeLocal = (value?: string | null): string => {
    if (!value) return "";
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "";
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export const parseLocalDateTime = (value: string, original?: string | null): Date => {
    // Keep seconds and the original occurrence of a repeated autumn hour when unchanged.
    if (original && value && value === toDateTimeLocal(original)) return new Date(original);
    const date = new Date(value);
    if (!Number.isFinite(date.getTime()) || toDateTimeLocal(date.toISOString()) !== value) {
        throw new Error(
            "Podaj prawidłową datę i godzinę. Wybrana godzina może nie istnieć z powodu zmiany czasu."
        );
    }
    // A datetime-local field cannot distinguish the two occurrences of a repeated hour.
    for (const days of [-2, 2]) {
        const nearby = new Date(date.getTime() + days * 86_400_000);
        const difference = nearby.getTimezoneOffset() - date.getTimezoneOffset();
        if (
            difference !== 0 &&
            toDateTimeLocal(new Date(date.getTime() + difference * 60_000).toISOString()) === value
        ) {
            throw new Error(
                "Ta godzina występuje dwukrotnie podczas zmiany czasu. Wybierz godzinę poza powtarzającym się przedziałem."
            );
        }
    }
    return date;
};

export const localTimeHint = `Daty i godziny w strefie urządzenia: ${Intl.DateTimeFormat().resolvedOptions().timeZone}.`;
