import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import NotificationProvider from "../../../src/components/NotificationProvider";
import { useNotifications } from "../../../src/contexts/NotificationContext";

const Controls = () => {
    const notify = useNotifications();
    return (
        <>
            <button onClick={() => notify({ tone: "success", message: "Gotowe" })}>Pokaż</button>
            <button onClick={() => notify({ tone: "error", message: "Błąd ważny" })}>
                Pokaż błąd
            </button>
            <button
                onClick={() =>
                    notify({ tone: "info", message: "Do wyczyszczenia", source: "form" })
                }
            >
                Pokaż źródło
            </button>
            <button onClick={() => notify({ tone: "info", message: "", source: "form" })}>
                Wyczyść źródło
            </button>
        </>
    );
};

it("pauses the success timer while hovered or focused and resumes it after leaving", () => {
    vi.useFakeTimers();
    render(
        <NotificationProvider>
            <Controls />
        </NotificationProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Pokaż" }));
    const card = screen.getByRole("status").closest("[data-notification]")!;

    fireEvent.mouseEnter(card);
    act(() => vi.advanceTimersByTime(6000));
    expect(screen.getByRole("status")).toHaveTextContent("Gotowe");
    fireEvent.mouseLeave(card);
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    vi.useRealTimers();
});

it("closes with Escape, restores the previous focus, and honors reduced motion", () => {
    vi.useFakeTimers();
    vi.stubGlobal(
        "matchMedia",
        vi.fn(() => ({ matches: true }))
    );
    render(
        <NotificationProvider>
            <Controls />
        </NotificationProvider>
    );
    const trigger = screen.getByRole("button", { name: "Pokaż" });
    trigger.focus();
    fireEvent.click(trigger);
    const card = screen.getByRole("status").closest("[data-notification]")!;
    const close = screen.getByRole("button", { name: "Zamknij powiadomienie" });
    fireEvent.focus(close, { relatedTarget: trigger });
    fireEvent.keyDown(card, { key: "Escape" });
    expect(card).toHaveAttribute("aria-hidden", "true");
    expect(card).toHaveAttribute("inert");
    act(() => vi.runOnlyPendingTimers());
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

it("clears notifications by source and deduplicates identical messages", () => {
    render(
        <NotificationProvider>
            <Controls />
        </NotificationProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Pokaż źródło" }));
    fireEvent.click(screen.getByRole("button", { name: "Pokaż źródło" }));
    expect(screen.getAllByText("Do wyczyszczenia")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Wyczyść źródło" }));
    expect(screen.queryByText("Do wyczyszczenia")).not.toBeInTheDocument();
});
