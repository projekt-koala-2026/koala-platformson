namespace koala.src.Modules.Account.Tests.ValidationTests;

internal static class EmojiTestCases
{
    public static IEnumerable<object[]> All
    {
        get
        {
            string[] sequences =
            [
                "\u2600\uFE0F", "\u2764\uFE0F", "\u263A\uFE0F", "\U0001F600", "\U0001F62D",
                "\U0001F4BB", "\U0001F469\u200D\U0001F4BB",
                "\U0001F468\u200D\U0001F469\u200D\U0001F467\u200D\U0001F466",
                "\U0001F469\U0001F3FD\u200D\U0001F4BB", "\U0001F1FA\U0001F1F8",
                "1\uFE0F\u20E3", "#\uFE0F\u20E3", "\U0001F469\u200D\u2764\uFE0F\u200D\U0001F468",
                "\U0001F3F4\U000E0067\U000E0062\U000E0073\U000E0063\U000E0074\U000E007F",
                "\U0001F9D1\u200D\U0001F680", "\U0001F91D", "\U0001FAF1\U0001F3FB\u200D\U0001FAF2\U0001F3FF",
                "\u2708\uFE0F", "\u26BD", "\U0001F3C3\u200D\u2640\uFE0F", "\U0001F9D1\u200D\U0001F91D\u200D\U0001F9D1",
                "\u2600", "\u2764", "\u263A", "\u2764\uFE0E", "\u00A9", "\u00AE", "\u2122", "\u203C", "\u2049",
                "\U0001F3FB", "\U0001F3FF", "\U0001F1E8", "\U0001F1E8\U0001F1E6", "\U0001F3F4"
            ];

            foreach (var sequence in sequences)
                yield return [sequence];

            var seen = new HashSet<string>(sequences, StringComparer.Ordinal);
            var ranges = new (int Start, int End)[]
            {
                (0x1F300, 0x1F5FF),
                (0x1F600, 0x1F64F),
                (0x1F680, 0x1F6FF),
                (0x1F900, 0x1F9FF),
                (0x1FA70, 0x1FAFF)
            };

            var candidates = ranges
                .SelectMany(range => Enumerable.Range(range.Start, range.End - range.Start + 1))
                .Select(codePoint => char.ConvertFromUtf32(codePoint))
                .Where(value => !seen.Contains(value))
                .ToArray();

            for (var index = 0; index < 512; index++)
            {
                var candidateIndex = (int)((long)index * candidates.Length / 512);
                yield return [candidates[candidateIndex]];
            }
        }
    }
}
