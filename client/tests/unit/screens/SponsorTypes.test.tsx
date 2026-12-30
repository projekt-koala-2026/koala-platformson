import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import PublicFooter from "../../../src/components/PublicFooter";
import EditSponsorInfo from "../../../src/screens/admin/EditSponsorInfoScreen";
import { adaptSponsor } from "../../../src/utils/apiAdapters";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

const sponsor = (id: string, type?: string, isVisible = true) => ({
    id,
    name: `Firma ${id}`,
    isVisible,
    version: 2,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    contentJson: JSON.stringify({
        version: "1",
        sponsor_type: type,
        sponsor_web_url: "https://example.org",
        sponsor_logo_image_url: "https://example.org/logo.svg",
        body_pl: "Opis firmy",
    }),
});

it("wybiera logo z biblioteki i zachowuje dane edytowanego sponsora", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sponsors}`, () =>
            HttpResponse.json({ data: [sponsor("a")] })
        ),
        http.get(`${apiUrl}${apiEndpoints.publicFiles}`, () =>
            HttpResponse.json({
                data: [
                    {
                        id: "logo",
                        name: "Logo fundacji",
                        path: "logo.png",
                        type: ".png",
                        version: 1,
                    },
                ],
            })
        )
    );
    const { user } = renderWithRouter(<EditSponsorInfo />);
    await user.click(await screen.findByRole("button", { name: /Edytuj/ }));
    await user.click(screen.getAllByRole("button", { name: "Wybierz z biblioteki" })[0]);
    await user.click(await screen.findByRole("button", { name: /Logo fundacji/ }));
    expect(screen.getByLabelText("Logo — jasny motyw")).toHaveValue("/api/koala/content/logo.png");
    expect(screen.getByRole("textbox", { name: /Nazwa/ })).toHaveValue("Firma a");
});

it("klasyfikuje stare wpisy i nieznany typ jako sponsorów", () => {
    expect(adaptSponsor(sponsor("a")).type).toBe("sponsor");
    expect(adaptSponsor(sponsor("a", "unknown")).type).toBe("sponsor");
    expect(adaptSponsor(sponsor("a", "organizer")).type).toBe("organizer");
});

it("zapisuje stare względne logo razem z pełnym adresem drugiego wariantu i pokazuje oba podglądy", async () => {
    const old = {
        ...sponsor("legacy"),
        contentJson: JSON.stringify({
            version: "1",
            sponsor_logo_image_url: "/api/koala/content/logo.png",
            body_pl: "Opis firmy",
            sponsor_type: "organizer",
        }),
    };
    let payload: Record<string, unknown> | undefined;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sponsors}`, () => HttpResponse.json({ data: [old] })),
        http.put(`${apiUrl}${apiEndpoints.sponsors}/legacy`, async ({ request }) => {
            payload = (await request.json()) as Record<string, unknown>;
            return HttpResponse.json({ data: { ...old, ...payload, version: 3 } });
        })
    );
    const { user } = renderWithRouter(<EditSponsorInfo />);
    await user.click(await screen.findByRole("button", { name: /Edytuj/ }));
    expect(screen.getByRole("img", { name: "Podgląd logo — jasny motyw" })).toHaveAttribute(
        "src",
        `${apiUrl}/api/koala/content/logo.png`
    );
    await user.type(
        screen.getByRole("textbox", { name: "Logo — ciemny motyw" }),
        "https://example.org/dark.png"
    );
    expect(screen.getByRole("img", { name: "Podgląd logo — ciemny motyw" })).toHaveAttribute(
        "src",
        "https://example.org/dark.png"
    );
    await user.click(screen.getByRole("button", { name: "Zapisz" }));
    await waitFor(() => expect(payload).toBeDefined());
    expect(JSON.parse(payload!.contentJson as string)).toMatchObject({
        sponsor_logo_image_url_light_theme: "/api/koala/content/logo.png",
        sponsor_logo_image_url_dark_theme: "https://example.org/dark.png",
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

it("odczytuje nowe warianty logo, pozostawiając zgodność ze starym rekordem", () => {
    const modern = adaptSponsor({
        ...sponsor("a"),
        contentJson: JSON.stringify({
            sponsor_logo_image_url_light_theme: "https://example.org/light.svg",
            sponsor_logo_image_url_dark_theme: "https://example.org/dark.svg",
        }),
    });
    expect(modern.logoLightUrl).toBe("https://example.org/light.svg");
    expect(modern.logoDarkUrl).toBe("https://example.org/dark.svg");
    expect(adaptSponsor(sponsor("old")).logoUrl).toBe("https://example.org/logo.svg");
});

it("stopka panelu drużyny pomija sponsorów i nie pobiera ich listy", async () => {
    let requests = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sponsors}`, () => {
            requests += 1;
            return HttpResponse.json({ data: [sponsor("a")] });
        })
    );
    renderWithRouter(<PublicFooter showSponsors={false} />);
    expect(screen.getByRole("contentinfo")).toHaveTextContent("KOALA");
    expect(screen.queryByRole("region", { name: /Logotypy/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Sponsorzy" })).not.toBeInTheDocument();
    expect(requests).toBe(0);
});

it("dzieli stopkę na trzy grupy i pomija ukryte wpisy", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sponsors}`, () =>
            HttpResponse.json({
                data: [
                    sponsor("Organizator", "organizer"),
                    sponsor("Sponsor"),
                    sponsor("Patron", "patron"),
                    sponsor("Ukryty", "patron", false),
                ],
            })
        )
    );
    renderWithRouter(<PublicFooter />);
    for (const [title, name] of [
        ["Organizatorzy", "Firma Organizator"],
        ["Sponsorzy", "Firma Sponsor"],
        ["Patroni", "Firma Patron"],
    ]) {
        const region = await screen.findByRole("region", { name: title });
        expect(within(region).getByRole("img", { name })).toBeInTheDocument();
        expect(within(region).getAllByRole("link")).toHaveLength(1);
    }
    expect(screen.queryByRole("img", { name: "Firma Ukryty" })).not.toBeInTheDocument();
});

it("wczytuje i zapisuje zmianę typu w formularzu edycji", async () => {
    const existing = sponsor("Organizator", "organizer");
    let payload: Record<string, unknown> | undefined;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sponsors}`, () =>
            HttpResponse.json({ data: [existing] })
        ),
        http.put(`${apiUrl}${apiEndpoints.sponsors}/${existing.id}`, async ({ request }) => {
            payload = (await request.json()) as Record<string, unknown>;
            return HttpResponse.json({ data: { ...existing, ...payload, version: 3 } });
        })
    );
    const { user } = renderWithRouter(<EditSponsorInfo />);
    await user.click(await screen.findByRole("button", { name: /Edytuj/ }));
    const select = screen.getByRole("button", { name: "Typ sponsora *" });
    expect(select).toHaveTextContent("Organizator");
    const updatedName = "Sponsor nr 12 (2026) — ".padEnd(100, "x");
    const nameInput = screen.getByRole("textbox", { name: /Nazwa/ });
    expect(nameInput).toHaveAttribute("maxlength", "100");
    fireEvent.change(nameInput, { target: { value: updatedName } });
    await user.click(select);
    await user.click(screen.getByRole("option", { name: "Patron" }));
    await user.click(screen.getByRole("button", { name: "Zapisz" }));
    await waitFor(() => expect(payload).toBeDefined());
    expect(JSON.parse(payload!.contentJson as string).sponsor_type).toBe("patron");
    expect(payload!.version).toBe(2);
    expect(payload!.name).toBe(updatedName);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("Patron")).toBeInTheDocument();
});

it("tworzy wpis bez opcjonalnego adresu strony i logo, wysyłając jawne null", async () => {
    let payload: Record<string, unknown> | undefined;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sponsors}`, () => HttpResponse.json({ data: [] })),
        http.post(`${apiUrl}${apiEndpoints.sponsors}`, async ({ request }) => {
            payload = (await request.json()) as Record<string, unknown>;
            return HttpResponse.json(
                { data: { id: "new", ...payload, version: 1 } },
                { status: 201 }
            );
        })
    );
    const { user } = renderWithRouter(<EditSponsorInfo />);
    await user.click(await screen.findByRole("button", { name: "Dodaj sponsora" }));
    await user.type(screen.getByRole("textbox", { name: "Nazwa *" }), "Nowy sponsor");
    await user.type(screen.getByRole("textbox", { name: "Opis *" }), "Opis testowy");
    expect(screen.getByRole("textbox", { name: "Adres strony (opcjonalnie)" })).not.toBeRequired();
    expect(screen.getByRole("textbox", { name: "Logo — jasny motyw" })).not.toBeRequired();
    await user.click(screen.getByRole("button", { name: "Zapisz" }));
    await waitFor(() => expect(payload).toBeDefined());
    expect(JSON.parse(payload!.contentJson as string)).toMatchObject({
        sponsor_web_url: null,
        sponsor_logo_image_url_light_theme: null,
        sponsor_logo_image_url_dark_theme: null,
        sponsor_type: "sponsor",
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

it("brak strony i logo wyświetla jako nazwę bez pustego odnośnika", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sponsors}`, () =>
            HttpResponse.json({
                data: [
                    {
                        ...sponsor("Bez strony"),
                        contentJson: JSON.stringify({
                            version: "1",
                            sponsor_type: "sponsor",
                            sponsor_web_url: null,
                            sponsor_logo_image_url: null,
                            body_pl: "Opis",
                        }),
                    },
                ],
            })
        )
    );
    renderWithRouter(<PublicFooter />);
    expect(await screen.findByText("Firma Bez strony")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
});

it("filters the sponsor cards by type", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sponsors}`, () =>
            HttpResponse.json({ data: [sponsor("a", "organizer"), sponsor("b", "patron")] })
        )
    );
    const { user } = renderWithRouter(<EditSponsorInfo />);
    await screen.findByRole("heading", { name: "Firma a" });
    await user.click(screen.getByText("Wyświetl Wszystkich"));
    await user.click(screen.getByRole("option", { name: "Wyświetl Patronów" }));
    expect(screen.getByRole("heading", { name: "Firma b" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Firma a" })).not.toBeInTheDocument();
});

it("validates sponsor URLs and keeps the form open after a failed create", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sponsors}`, () => HttpResponse.json({ data: [] })),
        http.post(`${apiUrl}${apiEndpoints.sponsors}`, () =>
            HttpResponse.json({ detail: "unavailable" }, { status: 500 })
        )
    );
    const { user } = renderWithRouter(<EditSponsorInfo />);
    await user.click(await screen.findByRole("button", { name: "Dodaj sponsora" }));
    await user.type(screen.getByRole("textbox", { name: "Nazwa *" }), "Nowy sponsor");
    await user.type(
        screen.getByRole("textbox", { name: "Adres strony (opcjonalnie)" }),
        "ftp://example.org"
    );
    await user.type(screen.getByRole("textbox", { name: "Opis *" }), "Opis testowy");
    await user.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Podaj adres HTTP lub HTTPS");
    await user.clear(screen.getByRole("textbox", { name: "Adres strony (opcjonalnie)" }));
    await user.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się dodać sponsora");
    expect(screen.getByRole("dialog", { name: "Dodaj sponsora" })).toBeInTheDocument();
});

it("reports failed sponsor deletion and leaves the sponsor in the list", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sponsors}`, () =>
            HttpResponse.json({ data: [sponsor("a")] })
        ),
        http.delete(`${apiUrl}${apiEndpoints.sponsors}/a`, () =>
            HttpResponse.json({ detail: "still in use" }, { status: 409 })
        )
    );
    try {
        const { user } = renderWithRouter(<EditSponsorInfo />);
        const heading = await screen.findByRole("heading", { name: "Firma a" });
        await user.click(within(heading.closest("article")!).getByRole("button", { name: "Usuń" }));
        expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się usunąć sponsora");
        expect(screen.getByRole("heading", { name: "Firma a" })).toBeInTheDocument();
    } finally {
        confirm.mockRestore();
    }
});

it("keeps edited sponsor data when the update request fails", async () => {
    const existing = sponsor("a");
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sponsors}`, () =>
            HttpResponse.json({ data: [existing] })
        ),
        http.put(`${apiUrl}${apiEndpoints.sponsors}/a`, () =>
            HttpResponse.json({ detail: "update unavailable" }, { status: 500 })
        )
    );
    const { user } = renderWithRouter(<EditSponsorInfo />);
    await user.click(await screen.findByRole("button", { name: /Edytuj/ }));
    const name = screen.getByRole("textbox", { name: /Nazwa/ });
    await user.clear(name);
    await user.type(name, "Nowa nazwa");
    await user.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "Nie udało się zapisać danych sponsora"
    );
    expect(screen.getByRole("dialog", { name: "Edytuj sponsora" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Nazwa/ })).toHaveValue("Nowa nazwa");
});
