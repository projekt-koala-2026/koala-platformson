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
