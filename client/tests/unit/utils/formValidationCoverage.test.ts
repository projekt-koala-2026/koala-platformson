import { describe, expect, it, vi } from "vitest";
import {
    apiValidationIssues,
    clearFieldError,
    fieldLabel,
    fieldMessage,
    formatFieldIssues,
    markFieldError,
    refreshFieldError,
    reportDateIssues,
    validateFields,
    VALIDATION_FEEDBACK_EVENT,
    validationReason,
} from "../../../src/utils/formValidation";

describe("walidacja formularzy", () => {
    it("mapuje zagnieżdżone pola, etykiety, kody API i deduplikuje podsumowanie", () => {
        expect(fieldLabel("items[1].Name")).toContain("Pozycja 2");
        expect(fieldLabel("email")).toContain("E-mail");
        expect(validationReason("KOALA_TOO_LONG", "Email")).toContain("320");
        const issues = apiValidationIssues([
            { field: "$.Title", codes: ["TITLE_PL_EMPTY"] },
            { field: "$.Body", codes: ["BODY_PL_EMPTY"] },
        ]);
        expect(issues.map((issue) => issue.message)).toEqual([
            expect.stringContaining("Tytuł"),
            expect.stringContaining("Treść"),
        ]);
        expect(formatFieldIssues([issues[0], issues[0]])).toBe(
            `${issues[0].label}: ${issues[0].message}`
        );
    });

    it("oznacza błędy z dostępnością, przywraca poprzednie atrybuty i odświeża stan", () => {
        const input = document.createElement("input");
        input.setAttribute("aria-invalid", "grammar");
        input.dataset.validation = "required";
        markFieldError(input, "Wymagane");
        expect(input).toHaveAttribute("aria-invalid", "true");
        expect(fieldMessage(input)).toBe("Wybierz wartość.");
        input.value = "gotowe";
        refreshFieldError(input);
        expect(input).not.toHaveAttribute("data-validation-error");
        expect(input).toHaveAttribute("aria-invalid", "grammar");
        markFieldError(input, "serwer");
        clearFieldError(input);
        expect(input).not.toHaveAttribute("aria-description");
    });

    it("waliduje formularz, zgłasza pojedynczy błąd grupy radio i błędy dat", () => {
        const form = document.createElement("form");
        form.innerHTML =
            '<fieldset><legend>Wybór</legend><input type="radio" name="choice" required><input type="radio" name="choice" required></fieldset><input data-validation="required-content" data-validation-empty="true" aria-label="Treść">';
        const events: Event[] = [];
        window.addEventListener(VALIDATION_FEEDBACK_EVENT, (event) => events.push(event));
        expect(validateFields(form)).toBe(false);
        expect((events[0] as CustomEvent).detail).toHaveLength(2);
        reportDateIssues(form, "Niepoprawny przedział");
        window.removeEventListener(VALIDATION_FEEDBACK_EVENT, vi.fn());
        expect(validateFields(null)).toBe(true);
    });

    it("wiąże odpowiedź API z kontrolką i rozpoznaje duplikaty oraz limity", () => {
        const form = document.createElement("form");
        form.innerHTML =
            '<label>Tytuł<input data-field="Title" value=""></label><input data-unique-group="part" value="A"><input data-unique-group="part" value="a"><input data-field="max" aria-label="Maksimum" value="4"><input data-max-field="max" aria-label="Punkty" value="5">';
        const fields = form.querySelectorAll<HTMLInputElement>("input");
        expect(
            apiValidationIssues([{ field: "$.Title", codes: ["TITLE_PL_EMPTY"] }], form)[0].element
        ).toBe(fields[0]);
        expect(fieldMessage(fields[1])).toContain("powtarza");
        expect(fieldMessage(fields[4])).toContain("Maksimum");
        fields[0].value = "OK";
        expect(validateFields(form)).toBe(false);
    });

    it("obsługuje krok, wzorzec, URL i reguły wymaganych plików", () => {
        const step = document.createElement("input");
        step.type = "number";
        step.step = "2";
        step.value = "3";
        expect(fieldMessage(step)).toContain("Dopuszczalny krok wartości: 2");

        const pattern = document.createElement("input");
        pattern.pattern = "[A-Z]+";
        pattern.value = "lowercase";
        pattern.dataset.validationHint = "Wpisz wielkie litery.";
        expect(fieldMessage(pattern)).toBe("Wpisz wielkie litery.");

        const asset = document.createElement("div");
        asset.dataset.validation = "asset-url";
        asset.dataset.validationValue = "javascript:alert(1)";
        expect(fieldMessage(asset)).toContain("Podaj adres HTTP lub HTTPS");

        const url = document.createElement("div");
        url.dataset.validation = "http-url";
        url.dataset.validationValue = "not a url";
        expect(fieldMessage(url)).toContain("Podaj poprawny adres HTTP lub HTTPS");

        const file = document.createElement("div");
        file.dataset.validation = "required-file";
        file.dataset.validationEmpty = "true";
        expect(fieldMessage(file)).toContain("Wybierz plik");
    });

    it("mapuje dodatkowe kody błędów API i zachowuje nieznany komunikat serwera", () => {
        expect(validationReason("KOALA_VERSION_CONFLICT", "Name")).toContain("Dane zmieniły się");
        expect(validationReason("KOALA_TOO_SHORT", "Password")).toContain("Co najmniej 8");
        expect(validationReason("KOALA_LACKS_CAPITAL", "Password")).toContain(
            "Dodaj wielką literę"
        );
        expect(validationReason("KOALA_NOT_ACCEPTED", "AcceptedRules")).toContain(
            "Zaznacz wymaganą zgodę"
        );
        expect(validationReason("KOALA_FILE_TO_LARGE", "File")).toContain("Plik przekracza");
        expect(validationReason("KOALA_FILE_INVALID_TYPE", "File")).toContain("Wybierz plik");
        expect(validationReason("backend says no", "Name")).toBe("backend says no");
    });
});
