import { beforeEach, describe, expect, it, vi } from "vitest";
import {
    applyTheme,
    getAppliedTheme,
    THEME_STORAGE_KEY,
    type AppTheme,
} from "../../../src/utils/themeService";

describe("themeService", () => {
    beforeEach(() => {
        localStorage.clear();
        document.documentElement.removeAttribute("data-theme");
    });

    it("applies and persists repeated theme changes while keeping the latest choice", () => {
        const themes: AppTheme[] = ["dark", "light", "dark"];
        themes.forEach((theme) => applyTheme(theme));

        expect(document.documentElement).toHaveAttribute("data-theme", "dark");
        expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
        expect(getAppliedTheme()).toBe("dark");
    });

    it("prefers the applied theme, then stored theme, then system preference", () => {
        vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: true }));
        try {
            expect(getAppliedTheme()).toBe("dark");
            localStorage.setItem(THEME_STORAGE_KEY, "light");
            expect(getAppliedTheme()).toBe("light");
            document.documentElement.dataset.theme = "dark";
            expect(getAppliedTheme()).toBe("dark");
        } finally {
            vi.unstubAllGlobals();
        }
    });
});
