import { fireEvent, screen, waitFor, within } from "@testing-library/react";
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
    default: ({
        initialValue,
        onChange,
    }: {
        initialValue: string;
        onChange?: (value: string) => void;
    }) => (
        <textarea
            aria-label="Opis Markdown"
            defaultValue={initialValue}
            onChange={(event) => onChange?.(event.target.value)}
        />
    ),
}));
vi.mock("../../../src/components/ImagePicker", () => ({
    default: ({
        onSelect,
    }: {
        onSelect: (file: { title: string; type: string; filePath: string }) => void;
    }) => (
        <button
            type="button"
            onClick={() =>
                onSelect({
                    title: "Zdjęcie testowe",
                    type: ".png",
                    filePath: "/people/selected.png",
                })
            }
        >
            Wybierz obraz testowy
        </button>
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

it("keeps the profile form open and rejects missing required profile data", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.koalicjants}`, () => HttpResponse.json({ data: [] }))
    );
    const { user } = renderWithRouter(<EditKoalicjantInfo />);
    await user.click(await screen.findByRole("button", { name: /Dodaj koalicjanta/ }));
    const dialog = screen.getByRole("dialog", { name: "Dodaj koalicjanta" });
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Imię: Uzupełnij to pole");
    expect(screen.getByRole("dialog", { name: "Dodaj koalicjanta" })).toBeInTheDocument();
});

it("keeps visibility unchanged when the visibility update fails", async () => {
    const existing = person(4, true);
    server.use(
        http.get(`${apiUrl}${apiEndpoints.koalicjants}`, () =>
            HttpResponse.json({ data: [existing] })
        ),
        http.put(`${apiUrl}${apiEndpoints.koalicjants}/${existing.id}`, () =>
            HttpResponse.json({ detail: "Nie można zmienić widoczności." }, { status: 500 })
        )
    );
    const { user } = renderWithRouter(<EditKoalicjantInfo />);
    const card = (await screen.findByRole("heading", { name: "Osoba4 Koalicjant4" })).closest(
        "article"
    )!;
    await user.click(within(card).getByRole("button", { name: /Ukryj/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie można zmienić widoczności");
    expect(within(card).getByText("Widoczny")).toBeInTheDocument();
});

it("validates profile fields, updates the preview, and hides a broken profile image", async () => {
    const existing = person(12);
    server.use(
        http.get(`${apiUrl}${apiEndpoints.koalicjants}`, () =>
            HttpResponse.json({ data: [existing] })
        )
    );
    const { user } = renderWithRouter(<EditKoalicjantInfo />);
    const card = (await screen.findByRole("heading", { name: "Osoba12 Koalicjant12" })).closest(
        "article"
    )!;
    const image = within(card).getByRole("img", { name: "Osoba12 Koalicjant12" });
    fireEvent.error(image);
    expect(image).toHaveAttribute("hidden");

    await user.click(within(card).getByRole("button", { name: /Edytuj/ }));
    const dialog = screen.getByRole("dialog", { name: "Edytuj koalicjanta" });
    await user.clear(dialog.querySelector<HTMLInputElement>('input[data-field="NameFirst"]')!);
    await user.type(
        dialog.querySelector<HTMLInputElement>('input[data-field="NameFirst"]')!,
        "Ola"
    );
    await user.clear(dialog.querySelector<HTMLInputElement>('input[data-field="NameLast"]')!);
    await user.type(dialog.querySelector<HTMLInputElement>('input[data-field="NameLast"]')!, "Lis");
    await user.clear(within(dialog).getByRole("textbox", { name: "Opis Markdown" }));
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Opis koalicjanta jest wymagany.");

    const imageUrl = within(dialog).getByLabelText(/Adres zdj/);
    await user.clear(imageUrl);
    await user.type(imageUrl, "https://example.test/nowe.png");
    expect(within(dialog).getByRole("img", { name: /Podgl/ })).toHaveAttribute(
        "src",
        expect.stringContaining("https://example.test/nowe.png")
    );
});

it("keeps the profile editor open when profile saving fails", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.koalicjants}`, () => HttpResponse.json({ data: [] })),
        http.post(`${apiUrl}${apiEndpoints.koalicjants}`, () =>
            HttpResponse.json({ detail: "profile save unavailable" }, { status: 503 })
        )
    );
    const { user } = renderWithRouter(<EditKoalicjantInfo />);
    await user.click(await screen.findByRole("button", { name: /Dodaj koalicjanta/ }));
    const dialog = screen.getByRole("dialog", { name: "Dodaj koalicjanta" });
    await user.type(
        dialog.querySelector<HTMLInputElement>('input[data-field="NameFirst"]')!,
        "Ola"
    );
    await user.type(dialog.querySelector<HTMLInputElement>('input[data-field="NameLast"]')!, "Lis");
    await user.type(within(dialog).getByLabelText(/Adres zdj/), "https://example.test/ola.png");
    await user.type(within(dialog).getByRole("textbox", { name: "Opis Markdown" }), "Opis");
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("profile save unavailable");
    expect(screen.getByRole("dialog", { name: "Dodaj koalicjanta" })).toBeInTheDocument();
});

it("creates a profile with an image selected from the library and a Markdown description", async () => {
    let payload: Record<string, unknown> | undefined;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.koalicjants}`, () => HttpResponse.json({ data: [] })),
        http.post(`${apiUrl}${apiEndpoints.koalicjants}`, async ({ request }) => {
            payload = (await request.json()) as Record<string, unknown>;
            return HttpResponse.json(
                { data: { ...person(9), ...payload, id: "created" } },
                { status: 201 }
            );
        })
    );
    const { user } = renderWithRouter(<EditKoalicjantInfo />);
    await user.click(await screen.findByRole("button", { name: /Dodaj koalicjanta/ }));
    const dialog = screen.getByRole("dialog", { name: "Dodaj koalicjanta" });
    await user.type(
        dialog.querySelector<HTMLInputElement>('input[data-field="NameFirst"]')!,
        "Ola"
    );
    await user.type(dialog.querySelector<HTMLInputElement>('input[data-field="NameLast"]')!, "Lis");
    await user.click(within(dialog).getByRole("button", { name: /Wybierz z biblioteki/ }));
    await user.click(screen.getByRole("button", { name: "Wybierz obraz testowy" }));
    const restored = screen.getByRole("dialog", { name: "Dodaj koalicjanta" });
    await user.type(
        within(restored).getByRole("textbox", { name: "Opis Markdown" }),
        "Opis profilu"
    );
    await user.click(within(restored).getByRole("button", { name: "Zapisz" }));
    await waitFor(() => expect(payload).toBeDefined());
    expect(payload).toMatchObject({ nameFirst: "Ola", nameLast: "Lis", isVisible: true });
    expect(JSON.parse(String(payload?.contentJson))).toMatchObject({
        koalicjant_profile_image_url: expect.stringContaining("/people/selected.png"),
        body_pl: "Opis profilu",
    });
});
