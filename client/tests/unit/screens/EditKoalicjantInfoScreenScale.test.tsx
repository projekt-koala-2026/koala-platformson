import { screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import EditKoalicjantInfo from "../../../src/screens/admin/EditKoalicjantInfoScreen";
import type { ApiKoalicjant } from "../../../src/types/models";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));
vi.mock("../../../src/components/MarkdownEditor", () => ({
    default: ({ initialValue }: { initialValue: string }) => (
        <textarea aria-label="Opis Markdown" defaultValue={initialValue} />
    ),
}));

const person = (index: number, isVisible = true): ApiKoalicjant => ({
    id: `person-${index}`,
    nameFirst: index === 0 ? "Żółć i bardzo długie imię" : `Osoba${index}`,
    nameLast: `Koalicjant${index}`,
    contentJson: JSON.stringify({
        koalicjant_profile_image_url: `/people/${index}.png`,
        body_pl: `**Opis ${index}**\n\n${"Długi opis profilu. ".repeat(8)}`,
    }),
    isVisible,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    version: 1,
});

it("keeps a large mocked coalition directory readable and wraps long names", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.koalicjants}`, () =>
            HttpResponse.json({ data: Array.from({ length: 48 }, (_, index) => person(index)) })
        )
    );

    const { container } = renderWithRouter(<EditKoalicjantInfo />);
    const cards = await screen.findAllByRole("article");
    expect(cards).toHaveLength(48);
    expect(cards[0]).toHaveClass("min-h-56", "flex-col");
    expect(
        within(cards[0]).getByRole("heading", { name: /Żółć i bardzo długie imię/ })
    ).toHaveTextContent("Koalicjant0");
    expect(container.querySelector("main section")).toHaveClass("grid", "md:grid-cols-2");
    expect(within(cards[0]).getByText(/Opis 0/)).toBeInTheDocument();
});

it("publishes a hidden profile with its existing data and reflects the API response", async () => {
    const hidden = person(1, false);
    let sentPayload: Record<string, unknown> | undefined;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.koalicjants}`, () =>
            HttpResponse.json({ data: [hidden] })
        ),
        http.put(`${apiUrl}${apiEndpoints.koalicjants}/${hidden.id}`, async ({ request }) => {
            sentPayload = (await request.json()) as Record<string, unknown>;
            return HttpResponse.json({ data: { ...hidden, ...sentPayload } });
        })
    );

    const { user } = renderWithRouter(<EditKoalicjantInfo />);
    const card = (await screen.findByRole("heading", { name: "Osoba1 Koalicjant1" })).closest(
        "article"
    )!;
    await user.click(within(card).getByRole("button", { name: /Opublikuj/ }));

    await vi.waitFor(() => expect(sentPayload).toBeDefined());
    expect(sentPayload).toMatchObject({
        nameFirst: "Osoba1",
        nameLast: "Koalicjant1",
        isVisible: true,
        contentJson: hidden.contentJson,
    });
    expect(await within(card).findByRole("button", { name: /Ukryj/ })).toBeInTheDocument();
    expect(within(card).getByText("Widoczny")).toBeInTheDocument();
});

it("opens the Markdown editor for a profile without losing its saved description", async () => {
    const existing = person(2);
    server.use(
        http.get(`${apiUrl}${apiEndpoints.koalicjants}`, () =>
            HttpResponse.json({ data: [existing] })
        )
    );

    const { user } = renderWithRouter(<EditKoalicjantInfo />);
    const card = (await screen.findByRole("heading", { name: "Osoba2 Koalicjant2" })).closest(
        "article"
    )!;
    await user.click(within(card).getByRole("button", { name: /Edytuj/ }));

    expect(await screen.findByRole("dialog", { name: "Edytuj koalicjanta" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Opis Markdown" })).toHaveValue(
        JSON.parse(existing.contentJson).body_pl
    );
    await user.click(screen.getByRole("button", { name: /Wybierz z biblioteki/ }));
    expect(
        await screen.findByRole("dialog", { name: "Wybierz zdjęcie z biblioteki" })
    ).toBeInTheDocument();
});

it("deletes a profile after confirmation and reflects the empty state", async () => {
    const existing = person(3);
    let deleteCalls = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.koalicjants}`, () =>
            HttpResponse.json({ data: [existing] })
        ),
        http.delete(`${apiUrl}${apiEndpoints.koalicjants}/${existing.id}`, () => {
            deleteCalls += 1;
            return new HttpResponse(null, { status: 204 });
        })
    );
    const { user } = renderWithRouter(<EditKoalicjantInfo />);
    const card = (await screen.findByRole("heading", { name: "Osoba3 Koalicjant3" })).closest(
        "article"
    )!;
    await user.click(within(card).getByRole("button", { name: /Usuń/ }));
    const dialog = screen.getByRole("dialog", { name: "Usuń koalicjanta" });
    await user.click(within(dialog).getByRole("button", { name: "Usuń profil" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
        "Profil koalicjanta został usunięty."
    );
    expect(deleteCalls).toBe(1);
    expect(await screen.findByText("Brak koalicjantów")).toBeInTheDocument();
});
