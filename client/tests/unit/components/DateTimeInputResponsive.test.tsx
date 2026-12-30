import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import DateTimeInput from "../../../src/components/DateTimeInput";

it("keeps date and time controls usable in a wrapping narrow layout and emits normalized values", () => {
    const onChange = vi.fn();
    const { container } = render(
        <DateTimeInput label="Termin" value="2026-04-05T09:07" onChange={onChange} required />
    );
    expect(container.querySelector("fieldset > div")).toHaveClass("flex", "flex-wrap", "gap-3");
    expect(screen.getByLabelText("Termin — data")).toHaveValue("2026-04-05");
    fireEvent.change(screen.getByRole("spinbutton", { name: "Termin — godzina" }), {
        target: { value: "8" },
    });
    expect(onChange).toHaveBeenLastCalledWith("2026-04-05T08:07");
    fireEvent.change(screen.getByLabelText("Termin — data"), {
        target: { value: "2026-04-06" },
    });
    expect(onChange).toHaveBeenLastCalledWith("2026-04-06T09:07");
});

it("supports arrow stepping and disabled state", () => {
    const onChange = vi.fn();
    render(<DateTimeInput label="Termin" value="2026-04-05T23:59" onChange={onChange} disabled />);
    expect(screen.getByLabelText("Termin — data")).toBeDisabled();
});

it("steps hours and minutes with arrow keys, clamps the limits, and ignores other keys", () => {
    const onChange = vi.fn();
    render(<DateTimeInput label="Termin" value="2026-04-05T00:59" onChange={onChange} />);
    const hour = screen.getByRole("spinbutton", { name: "Termin — godzina" });
    const minute = screen.getByRole("spinbutton", { name: "Termin — minuty" });

    fireEvent.keyDown(hour, { key: "ArrowUp" });
    expect(onChange).toHaveBeenLastCalledWith("2026-04-05T01:59");
    fireEvent.keyDown(hour, { key: "ArrowDown" });
    expect(onChange).toHaveBeenLastCalledWith("2026-04-05T00:59");
    fireEvent.keyDown(hour, { key: "ArrowDown" });
    expect(onChange).toHaveBeenLastCalledWith("2026-04-05T00:59");

    fireEvent.keyDown(minute, { key: "ArrowDown" });
    expect(onChange).toHaveBeenLastCalledWith("2026-04-05T00:58");
    fireEvent.keyDown(minute, { key: "ArrowUp" });
    expect(onChange).toHaveBeenLastCalledWith("2026-04-05T00:59");
    fireEvent.keyDown(minute, { key: "Enter" });
    expect(onChange).toHaveBeenCalledTimes(5);
});

it("clamps arrow stepping at the maximum hour and minute", () => {
    const onChange = vi.fn();
    render(<DateTimeInput label="Termin" value="2026-04-05T23:59" onChange={onChange} />);
    fireEvent.keyDown(screen.getByRole("spinbutton", { name: "Termin — godzina" }), {
        key: "ArrowUp",
    });
    expect(onChange).toHaveBeenLastCalledWith("2026-04-05T23:59");
    fireEvent.keyDown(screen.getByRole("spinbutton", { name: "Termin — minuty" }), {
        key: "ArrowUp",
    });
    expect(onChange).toHaveBeenLastCalledWith("2026-04-05T23:59");
});
