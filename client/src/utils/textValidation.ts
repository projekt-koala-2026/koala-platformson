const emojiPattern =
    /\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\u20E3|\uFE0E|\uFE0F/u;

export const containsEmoji = (value: string): boolean => emojiPattern.test(value);

export const EMOJI_NAME_ERROR = "Emoji nie są dozwolone w tym polu. Usuń je, aby kontynuować.";

// Matches the backend DTO rule for names of people.
export const isValidPersonName = (value: string): boolean =>
    !/[\uFE0E\uFE0F\u20E3\u203C\u2049\u3030\u303D]/u.test(value) &&
    /^[\p{L}\p{M}\p{Zs}\p{Pd}'’]+$/u.test(value);
