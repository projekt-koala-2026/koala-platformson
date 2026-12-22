import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import RecordDates from "../../../src/components/RecordDates";

it("labels matching timestamps as creation and supports compact badge presentation", () => {
    const { container } = render(
        <RecordDates
            createdAt="2026-03-04T12:00:00Z"
            updatedAt="2026-03-04T12:00:00Z"
            variant="badge"
            dateOnly
        />
    );
    expect(screen.getByText(/Ostatnia aktualizacja/)).toBeInTheDocument();
    expect(container.firstElementChild).toHaveClass("inline-flex", "max-w-full");
    expect(container.querySelector("time")).toHaveAttribute("datetime", "2026-03-04T12:00:00.000Z");
});

it("labels changed records as edited and hides missing or invalid dates", () => {
    const { rerender } = render(
        <RecordDates createdAt="2026-03-04T12:00:00Z" updatedAt="2026-03-05T12:00:00Z" />
    );
    expect(screen.getByText(/Edytowano/)).toBeInTheDocument();
    rerender(<RecordDates updatedAt="not-a-date" />);
    expect(screen.queryByRole("time")).not.toBeInTheDocument();
});
