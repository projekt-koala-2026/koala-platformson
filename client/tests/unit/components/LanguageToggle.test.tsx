import { fireEvent, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import PublicHeader from "../../../src/components/PublicHeader";
import { LANGUAGE_STORAGE_KEY, setLanguage } from "../../../src/utils/languageService";
import { renderWithRouter } from "../../helpers/renderWithRouter";

it("switches public navigation between Polish, English, and Ukrainian and persists the choice", () => {
    setLanguage("pl");
    renderWithRouter(<PublicHeader navigate={vi.fn()} />);
    const language = screen.getByRole("combobox", { name: "Język strony" });
    expect(screen.getByRole("button", { name: "Aktualności" })).toBeInTheDocument();

    fireEvent.change(language, { target: { value: "en" } });
    expect(screen.getByRole("button", { name: "News" })).toBeInTheDocument();
    expect(language).toHaveAccessibleName("Site language");
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("en");
    expect(document.documentElement).toHaveAttribute("lang", "en");

    fireEvent.change(language, { target: { value: "uk" } });
    expect(screen.getByRole("button", { name: "Новини" })).toBeInTheDocument();
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("uk");
});
