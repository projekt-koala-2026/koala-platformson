const emojiPattern =
    /[\p{Extended_Pictographic}\p{Regional_Indicator}\u{1F1E6}-\u{1F1FF}\u{20E3}]/u;

export const containsEmoji = (value: string): boolean => emojiPattern.test(value);

export const EMOJI_NAME_ERROR = "Emoji nie są dozwolone w tym polu. Usuń je, aby kontynuować.";

// Matches the backend DTO rule for names of people.
export const isValidPersonName = (value: string): boolean => /^[\p{L}\s-]+$/u.test(value);
