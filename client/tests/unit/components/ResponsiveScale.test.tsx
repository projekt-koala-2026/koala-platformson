import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import FooterLogoStrip from "../../../src/components/FooterLogoStrip";
import ImagePicker from "../../../src/components/ImagePicker";
import SchoolsTable from "../../../src/components/SchoolsTable";
import SelectListbox from "../../../src/components/SelectListbox";
import type { ApiPublicFile, School } from "../../../src/types/models";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { server } from "../../mocks/server";

const mockSchools = (count: number): School[] =>
    Array.from({ length: count }, (_, index) => ({
        rspo: index + 1,
        name: `Mock School ${String(index + 1).padStart(3, "0")}`,
        nameShort: `MS${index + 1}`,
        state: "Mazowieckie",
        city: `City ${index + 1}`,
        type: "Podstawowa",
        tier: "TIER_1",
        addres: `${index + 1} Testowa`,
        createdAt: "2026-01-01T12:00:00Z",
        updatedAt: "2026-01-02T12:00:00Z",
    }));

const mockImage = (index: number): ApiPublicFile => ({
    id: `image-${index}`,
    name: `Mock image ${String(index).padStart(3, "0")}`,
    type: ".png",
    path: `images/${index}`,
    createdAt: "2026-01-01T12:00:00Z",
    version: 1,
});

it("does not open a listbox with no available options", async () => {
    const user = userEvent.setup();
    render(
        <>
            <span id="empty-options-label">Wybór</span>
            <SelectListbox
                value=""
                options={[]}
                onChange={vi.fn()}
                ariaLabelledBy="empty-options-label"
            />
        </>
    );
    const trigger = screen.getByRole("button", { name: "Wybór" });
    expect(trigger).toBeDisabled();
    expect(trigger).toHaveTextContent("Brak dostępnych opcji");
    await user.click(trigger);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
});

it("keeps school results within their container without a wide scrolling table", () => {
    const { container } = render(<SchoolsTable schools={mockSchools(2)} compact />);
    const table = screen.getByRole("table");
    const scrollRegion = table.parentElement!;

    expect(scrollRegion).toHaveClass("overflow-x-hidden", "overflow-y-auto");
    expect(scrollRegion).toHaveClass("max-h-[clamp(10rem,35dvh,24rem)]");
    expect(table).toHaveClass("block", "w-full");
    expect(container.firstElementChild).toHaveClass(
        "school-directory",
        "min-w-0",
        "overflow-hidden"
    );
    const groups = screen.getAllByRole("group", { name: /Strony szkół/ });
    expect(groups).toHaveLength(2);
    groups.forEach((group) => expect(group).toHaveClass("flex-nowrap"));
});

it("paginates a large mocked school directory and shows the final page", async () => {
    const user = userEvent.setup();
    render(<SchoolsTable schools={mockSchools(123)} />);

    expect(screen.getByText("Mock School 001")).toBeInTheDocument();
    expect(screen.queryByText("Mock School 011")).not.toBeInTheDocument();
    expect(screen.getAllByText(/Wyniki: 1–10 z 123/)).toHaveLength(2);

    await user.click(
        within(screen.getByRole("navigation", { name: "Strony szkół — pod wynikami" })).getByRole(
            "button",
            { name: "Ostatnia strona" }
        )
    );
    expect(screen.getByText("Mock School 121")).toBeInTheDocument();
    expect(screen.getByText("Mock School 123")).toBeInTheDocument();
    expect(screen.queryByText("Mock School 100")).not.toBeInTheDocument();
});

it("renders a long mocked listbox as a bounded, scrollable panel and selects an option", async () => {
    const user = userEvent.setup();
    const options = Array.from({ length: 180 }, (_, index) => ({
        value: `option-${index}`,
        label: `Mock option ${String(index + 1).padStart(3, "0")}`,
    }));
    const onChange = vi.fn();
    render(
        <>
            <span id="mock-listbox-label">Mock choices</span>
            <SelectListbox
                value="option-0"
                options={options}
                onChange={onChange}
                ariaLabelledBy="mock-listbox-label"
            />
        </>
    );

    await user.click(screen.getByRole("button", { name: "Mock choices" }));
    const listbox = screen.getByRole("listbox");
    expect(listbox).toHaveClass("max-h-52", "overflow-auto", "absolute");
    expect(screen.getAllByRole("option")).toHaveLength(180);
    await user.click(screen.getByRole("option", { name: "Mock option 180" }));
    expect(onChange).toHaveBeenCalledWith("option-179");
});

it("updates horizontal navigation as the mocked logo strip moves between narrow and wide widths", () => {
    render(
        <FooterLogoStrip title="Mock sponsors">
            {Array.from({ length: 24 }, (_, index) => (
                <span key={index}>Mock logo {index + 1}</span>
            ))}
        </FooterLogoStrip>
    );
    const viewport = screen.getByRole("region", { name: "Logotypy: Mock sponsors" });
    let width = 320;
    let offset = 0;
    Object.defineProperties(viewport, {
        clientWidth: { configurable: true, get: () => width },
        scrollWidth: { configurable: true, value: 2400 },
        scrollLeft: { configurable: true, get: () => offset },
    });

    act(() => window.dispatchEvent(new Event("resize")));
    expect(
        screen.getByRole("button", { name: "Przewiń w prawo: Mock sponsors" })
    ).toBeInTheDocument();
    offset = 500;
    fireEvent.scroll(viewport);
    expect(
        screen.getByRole("button", { name: "Przewiń w lewo: Mock sponsors" })
    ).toBeInTheDocument();

    width = 2500;
    offset = 0;
    act(() => window.dispatchEvent(new Event("resize")));
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

it("renders a large mocked image library in the responsive grid with lazy-loaded images", async () => {
    const user = userEvent.setup();
    const imagesUrl = `${apiUrl}${apiEndpoints.publicFiles}`;
    server.use(
        http.get(imagesUrl, () =>
            HttpResponse.json({ data: Array.from({ length: 80 }, (_, index) => mockImage(index)) })
        )
    );
    const { container } = render(<ImagePicker onSelect={vi.fn()} />);

    const buttons = await screen.findAllByRole("button", { name: /Wybierz obraz/ });
    expect(buttons).toHaveLength(10);
    const grid = buttons[0].parentElement!.parentElement!;
    expect(grid).toHaveClass("grid-cols-2", "sm:grid-cols-3", "lg:grid-cols-4");
    expect(container.querySelectorAll('img[loading="lazy"]')).toHaveLength(10);
    await user.click(
        within(
            screen.getByRole("navigation", { name: "Strony biblioteki — pod wynikami" })
        ).getByRole("button", { name: "Ostatnia" })
    );
    expect(screen.getAllByRole("button", { name: /Wybierz obraz/ })).toHaveLength(10);
    expect(
        screen.getByRole("button", { name: "Wybierz obraz Mock image 079" })
    ).toBeInTheDocument();
    const top = () =>
        within(screen.getByRole("navigation", { name: "Strony biblioteki — nad wynikami" }));
    const bottom = () =>
        within(screen.getByRole("navigation", { name: "Strony biblioteki — pod wynikami" }));
    await user.click(top().getByRole("button", { name: "Na stronie" }));
    await user.click(screen.getByRole("option", { name: "20" }));
    expect(screen.getAllByRole("button", { name: /Wybierz obraz/ })).toHaveLength(20);
    expect(
        screen.getByRole("button", { name: "Wybierz obraz Mock image 000" })
    ).toBeInTheDocument();
    await user.type(screen.getByRole("searchbox", { name: "Szukaj w bibliotece" }), "079");
    await user.click(bottom().getByRole("button", { name: "Na stronie" }));
    await user.click(screen.getByRole("option", { name: "30" }));
    expect(screen.getByRole("searchbox", { name: "Szukaj w bibliotece" })).toHaveValue("079");
    expect(screen.getAllByRole("button", { name: /Wybierz obraz/ })).toHaveLength(1);
    expect(top().getByRole("button", { name: "Na stronie" })).toHaveTextContent("30");
});
