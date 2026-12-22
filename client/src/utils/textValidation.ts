const emojiPattern =
    /\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\u20E3|\uFE0E|\uFE0F/u;

export const containsEmoji = (value: string): boolean => emojiPattern.test(value);

export const EMOJI_NAME_ERROR = "Emoji nie są dozwolone w tym polu. Usuń je, aby kontynuować.";

export const NAME_MAX_LENGTH = 100;
export const NAME_RULE_HINT =
    "Pole wymagane, maksymalnie 100 znaków. Dozwolone są litery, cyfry, spacje i znaki interpunkcyjne; emoji są niedozwolone.";

// Same character classes and exclusions as Name in the backend DTO validators.
export const isValidEntityName = (value: string): boolean =>
    value.trim().length > 0 &&
    value.length <= NAME_MAX_LENGTH &&
    !/[\uFE0E\uFE0F\u20E3\u203C\u2049\u3030\u303D]/u.test(value) &&
    !/[^\p{L}\p{M}\p{N}\p{P}\p{Zs}\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]/u.test(value);

// Matches the backend DTO rule for names of people.
export const isValidPersonName = (value: string): boolean =>
    value.trim().length > 0 &&
    value.length <= NAME_MAX_LENGTH &&
    !/[\uFE0E\uFE0F\u20E3\u203C\u2049\u3030\u303D]/u.test(value) &&
    !/[^\p{L}\p{M}\p{Zs}\p{Pd}'’]/u.test(value);
