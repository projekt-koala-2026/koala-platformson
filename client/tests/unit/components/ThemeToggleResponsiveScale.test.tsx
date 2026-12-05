import { fireEvent, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import ThemeToggle from "../../../src/components/ThemeToggle";
import { THEME_STORAGE_KEY } from "../../../src/utils/themeService";
import { renderWithRouter } from "../../helpers/renderWithRouter";

it("keeps the compact toggle reachable and applies repeated theme changes", async () => {
    const { user } = renderWithRouter(<ThemeToggle />);
    const toggle = screen.getByRole("button", { name: /ciemny motyw/ });
    expect(toggle).toHaveClass("h-10", "w-10", "shrink-0");

    for (let index = 0; index < 24; index += 1) {
        await user.click(toggle);
    }

    expect(document.documentElement).toHaveAttribute("data-theme", "light");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
    expect(toggle).toHaveAccessibleName(/ciemny motyw/);
});

it("syncs a valid cross-tab theme update but ignores unrelated storage keys", () => {
    renderWithRouter(<ThemeToggle />);
    const toggle = screen.getByRole("button", { name: /ciemny motyw/ });

    fireEvent(window, new StorageEvent("storage", { key: "other-setting", newValue: "dark" }));
    expect(toggle).toHaveAccessibleName(/ciemny motyw/);
    expect(document.documentElement).not.toHaveAttribute("data-theme");

    fireEvent(window, new StorageEvent("storage", { key: THEME_STORAGE_KEY, newValue: "dark" }));
    expect(toggle).toHaveAccessibleName(/jasny motyw/);
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
});
