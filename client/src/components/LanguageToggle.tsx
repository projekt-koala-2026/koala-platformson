import { useLanguage, type AppLanguage } from "../utils/languageService";

const options: { value: AppLanguage; label: string }[] = [
    { value: "pl", label: "Polski" },
    { value: "en", label: "English" },
    { value: "uk", label: "Українська" },
];

const LanguageToggle = () => {
    const { language, setLanguage, t } = useLanguage();
    return (
        <select
            id="public-language-select"
            aria-label={t("Język strony")}
            title={t("Wybierz język strony")}
            value={language}
            onChange={(event) => setLanguage(event.target.value as AppLanguage)}
            className="h-10 w-28 shrink-0 rounded-xl border border-line bg-surface px-2 text-sm font-semibold text-ink-strong shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-focus"
        >
            {options.map((option) => (
                <option key={option.value} value={option.value}>
                    {option.label}
                </option>
            ))}
        </select>
    );
};

export default LanguageToggle;
