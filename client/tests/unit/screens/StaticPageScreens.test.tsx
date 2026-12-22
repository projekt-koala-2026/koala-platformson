import { screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import EditHistoryScreen from "../../../src/screens/admin/EditHistoryScreen";
import EditRuleScreen from "../../../src/screens/admin/EditRuleScreen";
import { renderWithRouter } from "../../helpers/renderWithRouter";

vi.mock("../../../src/components/StaticPageEditor", () => ({
    default: ({
        title,
        description,
        pageName,
    }: {
        title: string;
        description: string;
        pageName: string;
    }) => (
        <section aria-label={title}>
            <p>{description}</p>
            <output>{pageName}</output>
        </section>
    ),
}));

it("connects the history screen to the history page editor", () => {
    renderWithRouter(<EditHistoryScreen />);

    expect(screen.getByRole("region", { name: "Historia konkursu" })).toHaveTextContent(
        "HISTORY_PAGE"
    );
    expect(screen.getByText(/historii wyświetlany/)).toBeInTheDocument();
});

it("connects the rules screen to the rules page editor", () => {
    renderWithRouter(<EditRuleScreen />);

    expect(screen.getByRole("region", { name: "Regulamin" })).toHaveTextContent("RULES_PAGE");
    expect(screen.getByText(/regulamin publikowany/)).toBeInTheDocument();
});
