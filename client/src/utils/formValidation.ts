import { isValidAssetUrl } from "./assetUrl";
import {
    containsEmoji,
    isValidEntityName,
    isValidPersonName,
    NAME_RULE_HINT,
} from "./textValidation";

export const VALIDATION_FEEDBACK_EVENT = "koala:validation-feedback";
export interface FieldIssue {
    field?: string;
    label: string;
    message: string;
    element?: HTMLElement;
}
export interface ApiValidationError {
    field: string;
    codes: string[];
}
const controls = "input, textarea, select, [data-validation]";
const previousAria = new WeakMap<
    HTMLElement,
    { invalid: string | null; description: string | null }
>();
const fieldLabels: Record<string, string> = {
    name: "Nazwa",
    namefirst: "Imię",
    namelast: "Nazwisko",
    namefull: "Pełna nazwa szkoły",
    nameshort: "Nazwa skrócona szkoły",
    email: "E-mail",
    password: "Hasło",
    subject: "Temat wiadomości",
    body: "Treść",
    contentjson: "Treść",
    description: "Opis",
    file: "Plik",
    version: "Wersja danych",
    editionid: "Edycja",
    schoolid: "Szkoła",
    teamname: "Nazwa drużyny",
    score: "Ocena",
    reviewer1id: "Recenzent 1",
    reviewer2id: "Recenzent 2",
    oldreviewer: "Zastępowany recenzent",
    newreviewer: "Nowy recenzent",
    answeropen: "Początek odpowiadania",
    answerclose: "Koniec odpowiadania",
    teamregisteropen: "Otwarcie rejestracji",
    teamregisterclose: "Zamknięcie rejestracji",
    acceptedrodo: "Zgoda na przetwarzanie danych",
    acceptedrules: "Akceptacja regulaminu",
    title: "Tytuł",
    websiteurl: "Adres strony",
    logourl: "Adres logo",
    profilepicture: "Adres zdjęcia",
    userroles: "Role",
    rodostate: "Status zgody",
    declaredatleast13: "Przedział wiekowy",
    declaredatleast18: "Przedział wiekowy",
};
export const fieldLabel = (field: string) => {
    const leaf = field.split(".").pop() ?? field;
    const index = field.match(/\[(\d+)\]/)?.[1];
    return `${index === undefined ? "" : `Pozycja ${Number(index) + 1} — `}${fieldLabels[leaf.toLowerCase()] ?? leaf}`;
};
export const controlLabel = (element: HTMLElement): string => {
    if (element.dataset.validationLabel) return element.dataset.validationLabel;
    const aria =
        element.getAttribute("aria-label") ??
        element
            .getAttribute("aria-labelledby")
            ?.split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
            .join(" ");
    if (aria) return aria;
    if (element instanceof HTMLInputElement && element.type === "radio") {
        const groupLabel = element
            .closest("fieldset")
            ?.querySelector("legend")
            ?.textContent?.trim();
        if (groupLabel) return groupLabel;
    }
    if (
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement ||
        element instanceof HTMLSelectElement
    ) {
        const label = element.labels?.[0]?.cloneNode(true) as HTMLElement | undefined;
        label
            ?.querySelectorAll("input, textarea, select, button, svg, .text-xs")
            .forEach((node) => node.remove());
        const text = label?.textContent?.replace(/\s+/g, " ").trim();
        if (text) return text.replace(/\s*\*\s*$/, "");
    }
    return fieldLabel(element.dataset.field ?? element.getAttribute("name") ?? "Pole formularza");
};
export const clearFieldError = (element: HTMLElement) => {
    delete element.dataset.validationError;
    const previous = previousAria.get(element);
    if (!previous) return;
    for (const [attribute, value] of [
        ["aria-invalid", previous.invalid],
        ["aria-description", previous.description],
    ]) {
        if (value === null) element.removeAttribute(attribute!);
        else element.setAttribute(attribute!, value!);
    }
    previousAria.delete(element);
};
export const markFieldError = (element: HTMLElement, message: string) => {
    if (!previousAria.has(element))
        previousAria.set(element, {
            invalid: element.getAttribute("aria-invalid"),
            description: element.getAttribute("aria-description"),
        });
    element.dataset.validationError = message;
    element.setAttribute("aria-invalid", "true");
    element.setAttribute("aria-description", message);
};
export const fieldMessage = (element: HTMLElement): string | null => {
    if (
        element.matches(":disabled") ||
        element.closest("fieldset:disabled") ||
        element.getAttribute("aria-disabled") === "true"
    )
        return null;
    const native =
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement ||
        element instanceof HTMLSelectElement;
    const value = native ? element.value : (element.dataset.validationValue ?? "");
    if (native) {
        if (!element.willValidate || (element instanceof HTMLInputElement && element.readOnly))
            return null;
        const v = element.validity;
        if (v.badInput) return "Wpisz poprawną liczbę.";
        if (v.valueMissing) {
            if (element instanceof HTMLInputElement && element.type === "radio")
                return "Wybierz jedną opcję.";
            if (element instanceof HTMLInputElement && element.type === "checkbox")
                return "Zaznacz wymaganą opcję.";
            return "Uzupełnij to pole.";
        }
        if (v.typeMismatch)
            return element instanceof HTMLInputElement && element.type === "email"
                ? "Wpisz poprawny adres e-mail, np. nazwa@domena.pl."
                : "Wpisz pełny adres strony, np. https://domena.pl.";
        if (v.rangeUnderflow) return `Minimalna wartość: ${(element as HTMLInputElement).min}.`;
        if (v.rangeOverflow) return `Maksymalna wartość: ${(element as HTMLInputElement).max}.`;
        if (v.stepMismatch)
            return `Dopuszczalny krok wartości: ${(element as HTMLInputElement).step || "1"}.`;
        if ("maxLength" in element && element.maxLength >= 0 && value.length > element.maxLength)
            return `Maksymalnie ${element.maxLength} znaków.`;
        if (
            "minLength" in element &&
            value &&
            element.minLength >= 0 &&
            value.length < element.minLength
        )
            return `Co najmniej ${element.minLength} znaków.`;
        if (v.patternMismatch)
            return element.dataset.validationHint ?? "Wartość ma nieprawidłowy format.";
        if (v.customError) return element.validationMessage;
        if (
            element.required &&
            !value.trim() &&
            !(element instanceof HTMLInputElement && element.type === "file")
        )
            return "Uzupełnij to pole.";
    }
    const rule = element.dataset.validation;
    if (rule === "asset-url" && value.trim() && !isValidAssetUrl(value.trim()))
        return "Podaj adres HTTP lub HTTPS albo wybierz plik z biblioteki.";
    if (
        ["entity-name", "person-name", "optional-person-name"].includes(rule ?? "") &&
        containsEmoji(value)
    )
        return "Usuń emoji z tego pola.";
    if (rule === "entity-name" && !isValidEntityName(value.trim())) return NAME_RULE_HINT;
    if (rule === "optional-person-name") {
        const row = element.closest("fieldset");
        if (
            row &&
            !Array.from(
                row.querySelectorAll<HTMLInputElement>("[data-validation='optional-person-name']")
            ).some((input) => input.value.trim())
        )
            return null;
    }
    if (
        (rule === "person-name" || rule === "optional-person-name") &&
        !isValidPersonName(value.trim())
    )
        return "Do 100 znaków: litery, spacje, łączniki i apostrofy, bez cyfr i emoji.";
    if (rule === "no-emoji" && containsEmoji(value)) return "Usuń emoji z tego pola.";
    if (rule === "http-url" && value.trim()) {
        try {
            const url = new URL(value);
            if (!["http:", "https:"].includes(url.protocol)) return "Podaj adres HTTP lub HTTPS.";
        } catch {
            return "Podaj poprawny adres HTTP lub HTTPS.";
        }
    }
    if (element.dataset.uniqueGroup && value.trim()) {
        const duplicate = Array.from(
            element.closest("form")?.querySelectorAll<HTMLInputElement>("[data-unique-group]") ?? []
        ).some(
            (other) =>
                other !== element &&
                other.dataset.uniqueGroup === element.dataset.uniqueGroup &&
                other.value.trim().toLocaleLowerCase() === value.trim().toLocaleLowerCase()
        );
        if (duplicate) return "Ta nazwa powtarza się. Nazwy podpunktów muszą się różnić.";
    }
    if (element.dataset.maxField && value.trim()) {
        const maximum = Array.from(
            element.closest("form")?.querySelectorAll<HTMLInputElement>("[data-field]") ?? []
        ).find((other) => other.dataset.field === element.dataset.maxField);
        if (maximum?.value.trim() && Number(value) > Number(maximum.value))
            return `Wartość nie może przekraczać pola „${controlLabel(maximum)}” (${maximum.value}).`;
    }
    if (rule === "required" && !value.trim()) return "Wybierz wartość.";
    if (rule === "required-content" && element.dataset.validationEmpty === "true")
        return "Treść nie może być pusta.";
    if (rule === "required-file" && element.dataset.validationEmpty === "true")
        return "Wybierz plik w dozwolonym formacie.";
    if (rule === "password") {
        if (value.length < 8 || value.length > 50) return "Hasło musi mieć od 8 do 50 znaków.";
        if (!/[A-Z]/.test(value)) return "Hasło musi zawierać wielką literę.";
        if (!/[a-z]/.test(value)) return "Hasło musi zawierać małą literę.";
        if (!/[0-9]/.test(value)) return "Hasło musi zawierać cyfrę.";
        if (!/[^a-zA-Z0-9]/.test(value)) return "Hasło musi zawierać znak specjalny.";
    }
    if (element.dataset.matchField) {
        const other = element
            .closest("form")
            ?.querySelector<HTMLInputElement>(`[data-field="${element.dataset.matchField}"]`);
        if (other && value !== other.value) return "Podane hasła muszą być identyczne.";
    }
    return null;
};
export const refreshFieldError = (element: HTMLElement) => {
    if (!element.hasAttribute("data-validation-error")) return;
    const message = fieldMessage(element);
    if (message) markFieldError(element, message);
    else clearFieldError(element);
};
export const showFieldIssues = (issues: FieldIssue[]) => {
    issues.forEach((issue) => {
        if (issue.element) markFieldError(issue.element, issue.message);
    });
    window.dispatchEvent(new CustomEvent(VALIDATION_FEEDBACK_EVENT, { detail: issues }));
};
export const validateFields = (scope: ParentNode | null): boolean => {
    if (!scope) return true;
    const issues: FieldIssue[] = [];
    scope.querySelectorAll<HTMLElement>(controls).forEach((element) => {
        const message = fieldMessage(element);
        const reportedRadioGroup =
            element instanceof HTMLInputElement &&
            element.type === "radio" &&
            element.name &&
            issues.some(
                ({ element: other }) =>
                    other instanceof HTMLInputElement &&
                    other.type === "radio" &&
                    other.form === element.form &&
                    other.name === element.name
            );
        if (message && !reportedRadioGroup)
            issues.push({ element, label: controlLabel(element), message });
        else clearFieldError(element);
    });
    showFieldIssues(issues);
    return issues.length === 0;
};
export const validationReason = (code: string, field: string): string => {
    if (code.includes("VERSION"))
        return "Dane zmieniły się od otwarcia formularza. Odśwież je i spróbuj ponownie.";
    if (code.includes("BODY_PL")) return "Treść nie może być pusta.";
    if (code.includes("TITLE_PL")) return "Tytuł nie może być pusty.";
    if (code.includes("URL")) return "Podaj poprawny adres HTTP lub HTTPS.";
    if (code.includes("TOO_LONG") || code.includes("TO_LONG")) {
        const limit = /email/i.test(field)
            ? 320
            : /password|role/i.test(field)
              ? 50
              : /rodostate/i.test(field)
                ? 20
                : /name/i.test(field)
                  ? 100
                  : null;
        return limit
            ? `Maksymalnie ${limit} znaków.`
            : "Wartość jest za długa. Skróć ją i spróbuj ponownie.";
    }
    if (code.includes("TOO_SHORT")) return "Co najmniej 8 znaków.";
    if (code.includes("INVALID_CHARACTER"))
        return /namefirst|namelast/i.test(field)
            ? "Dozwolone są litery, spacje, łączniki i apostrofy, bez emoji."
            : NAME_RULE_HINT;
    if (code.includes("LACKS_CAPITAL")) return "Dodaj wielką literę.";
    if (code.includes("LACKS_SMALL")) return "Dodaj małą literę.";
    if (code.includes("LACKS_NUMBER")) return "Dodaj cyfrę.";
    if (code.includes("LACKS_SPECIAL")) return "Dodaj znak specjalny.";
    if (code.includes("NOT_ACCEPTED") || code.includes("NOT_ACCPETED"))
        return "Zaznacz wymaganą zgodę.";
    if (code.endsWith("_EMPTY")) return "Uzupełnij to pole.";
    if (code.includes("EMAIL_INVALID")) return "Podaj poprawny adres e-mail.";
    if (code.includes("FILE_TO_LARGE")) return "Plik przekracza dozwolony rozmiar.";
    if (code.includes("FILE_INVALID_TYPE")) return "Wybierz plik w dozwolonym formacie.";
    if (/NotEmptyValidator|NotNullValidator|field is required/i.test(code))
        return "Uzupełnij to pole.";
    if (/EmailValidator/i.test(code)) return "Podaj poprawny adres e-mail.";
    if (/Validator$/.test(code)) return "Wartość nie spełnia wymagań tego pola.";
    if (!code.startsWith("KOALA_")) return code;
    return "Wartość jest nieprawidłowa. Sprawdź dane w tym polu.";
};
export const apiValidationIssues = (
    errors: ApiValidationError[],
    scope?: ParentNode | null
): FieldIssue[] =>
    errors.flatMap(({ field, codes }) => {
        return codes.map((code) => {
            const target = code.includes("TITLE_PL")
                ? "Title"
                : code.includes("SPONSOR_WEB_URL")
                  ? "WebsiteUrl"
                  : code.includes("SPONSOR_LOGO")
                    ? "LogoUrl"
                    : code.includes("PROFILE_IMAGE")
                      ? "ProfilePicture"
                      : field;
            const element = scope
                ? [
                      ...(scope instanceof HTMLElement ? [scope] : []),
                      ...scope.querySelectorAll<HTMLElement>("[data-field], [name]"),
                  ].find(
                      (e) =>
                          (e.dataset.field ?? e.getAttribute("name"))?.toLowerCase() ===
                          target.replace(/^\$\./, "").toLowerCase()
                  )
                : undefined;
            return {
                field,
                element,
                label: element
                    ? controlLabel(element)
                    : code.includes("TITLE_PL")
                      ? "Tytuł"
                      : code.includes("BODY_PL")
                        ? "Treść"
                        : fieldLabel(target),
                message: validationReason(code, field),
            };
        });
    });
export const formatFieldIssues = (issues: FieldIssue[]) =>
    [...new Set(issues.map((issue) => `${issue.label}: ${issue.message}`))].join("\n");

export const reportDateIssues = (scope: ParentNode, message: string) =>
    showFieldIssues(
        Array.from(scope.querySelectorAll<HTMLElement>("[data-validation-group='date-time']")).map(
            (element) => ({ element, label: controlLabel(element), message })
        )
    );
