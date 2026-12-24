import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import EditProblemsScreen from "../../../src/screens/admin/EditProblemsScreen";
import type { ProblemsByEdition } from "../../../src/types/models";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/utils/authService", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../../src/utils/authService")>()),
    isAdmin: () => true,
}));

const original = {
    id: "pdf",
    title: "Zadania pierwszej serii",
    description: "Stary opis",
    fileName: "pdf.pdf",
    url: "/api/koala/content/pdf.pdf",
};
const fileEndpoint = `${apiUrl}${apiEndpoints.publicFiles}/${original.id}`;
const pageEndpoint = `${apiUrl}${apiEndpoints.staticPages}`;

function setup(rejectFirstArchiveSave = false) {
    let data: ProblemsByEdition = { edition: { [original.title]: [original] } };
    let version = 1;
    let writes = 0;
    const page = () => ({
        id: "page",
        name: "TASKS_PAGE",
        version,
        contentJson: JSON.stringify({ version: "1", body_pl: JSON.stringify(data) }),
    });
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () =>
            HttpResponse.json({
                data: [{ id: "edition", name: "Edycja archiwalna", state: "CLOSED" }],
            })
        ),
        http.get(pageEndpoint, () => HttpResponse.json({ data: [page()] })),
        http.put(`${pageEndpoint}/page`, async ({ request }) => {
            writes++;
            if (rejectFirstArchiveSave && writes === 1) {
                version++;
                data.edition["Materiały dodatkowe"] = [
                    { ...original, id: "other", title: "Inny dokument" },
                ];
                return HttpResponse.json(
                    { errorCode: "KOALA_RESOURCE_VERSION_CONFLICT" },
                    { status: 409 }
                );
            }
            const body = (await request.json()) as { version: number; contentJson: string };
            expect(body.version).toBe(version);
            data = JSON.parse(JSON.parse(body.contentJson).body_pl);
            version++;
            return HttpResponse.json({ data: page() });
        })
    );
    return { getData: () => data, ...renderWithRouter(<EditProblemsScreen />) };
}

it("edytuje nazwę i usuwa opis w archiwum, zachowując istniejący PDF", async () => {
    const update = vi.fn();
    server.use(
        http.put(fileEndpoint, async ({ request }) => {
            update(await request.json());
            return HttpResponse.json({
                data: {
                    id: "pdf",
                    name: "Poprawiona nazwa",
                    description: null,
                    path: "pdf.pdf",
                    version: 2,
                },
            });
        })
    );
    const { user, getData } = setup();
    await user.click(await screen.findByRole("button", { name: `Edytuj ${original.title}` }));
    const dialog = within(screen.getByRole("dialog", { name: "Edytuj dokument" }));
    expect(dialog.getByRole("button", { name: "Grupa dokumentów" })).toHaveTextContent(
        original.title
    );
    fireEvent.change(dialog.getByRole("textbox", { name: "Nazwa dokumentu" }), {
        target: { value: "Poprawiona nazwa" },
    });
    await user.clear(dialog.getByRole("textbox", { name: "Opis dokumentu (opcjonalnie)" }));
    await user.click(dialog.getByRole("button", { name: "Zapisz zmiany" }));
    await screen.findByRole("link", { name: /Poprawiona nazwa/ });
    expect(update).toHaveBeenCalledWith({ name: "Poprawiona nazwa", description: null });
    expect(getData().edition[original.title][0]).toEqual({
        id: "pdf",
        title: "Poprawiona nazwa",
        fileName: "pdf.pdf",
        url: original.url,
    });
});

it.each(["dodawanie", "edycja"])(
    "wybiera PDF z biblioteki i zapisuje grupę niezależnie (%s)",
    async (mode) => {
        const editing = mode === "edycja";
        const file = (id: string, name: string, type: string) => ({
            id,
            name,
            type,
            path: `${id}${type}`,
        });
        const mutateFile = vi.fn();
        server.use(
            http.get(`${apiUrl}${apiEndpoints.publicFiles}`, () =>
                HttpResponse.json({
                    data: [file("shared", "Zestaw PDF", ".pdf"), file("photo", "Zdjęcie", ".png")],
                })
            ),
            http.all(`${apiUrl}${apiEndpoints.publicFiles}/*`, () => {
                mutateFile();
                return new HttpResponse(null, { status: 500 });
            }),
            http.post(`${apiUrl}${apiEndpoints.publicFiles}`, () => {
                mutateFile();
                return new HttpResponse(null, { status: 500 });
            })
        );
        const { user, getData } = setup();
        await user.click(
            await screen.findByRole("button", {
                name: editing ? `Edytuj ${original.title}` : "Dodaj dokument",
            })
        );
        const modalName = editing ? "Edytuj dokument" : "Dodaj dokument";
        const form = within(screen.getByRole("dialog", { name: modalName }));
        await user.click(form.getByRole("button", { name: "Grupa dokumentów" }));
        expect(form.getByRole("option", { name: original.title })).toBeVisible();
        await user.click(form.getByRole("option", { name: "Utwórz nową grupę" }));
        fireEvent.change(form.getByRole("textbox", { name: "Nazwa nowej grupy" }), {
            target: { value: "Etap 1" },
        });
        fireEvent.change(form.getByRole("textbox", { name: "Nazwa dokumentu" }), {
            target: { value: "Zadania dla szkół" },
        });
        await user.click(form.getByRole("button", { name: "Wybierz PDF z biblioteki" }));
        const pdfOption = await screen.findByRole("button", { name: "Wybierz plik Zestaw PDF" });
        expect(
            screen.queryByRole("button", { name: "Wybierz obraz Zdjęcie" })
        ).not.toBeInTheDocument();
        await user.click(pdfOption);
        const restored = within(screen.getByRole("dialog", { name: modalName }));
        expect(restored.getByRole("textbox", { name: "Nazwa nowej grupy" })).toHaveValue("Etap 1");
        await user.click(
            restored.getByRole("button", { name: editing ? "Zapisz zmiany" : "Dodaj dokument" })
        );
        await screen.findByRole("link", { name: /Zadania dla szkół/ });
        expect(getData().edition["Etap 1"]).toEqual([
            expect.objectContaining({
                title: "Zadania dla szkół",
                libraryFileId: "shared",
                url: "/api/koala/content/shared.pdf",
            }),
        ]);
        expect(Boolean(getData().edition[original.title])).toBe(!editing);
        expect(mutateFile).not.toHaveBeenCalled();
        const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
        try {
            await user.click(screen.getByRole("button", { name: "Usuń Zadania dla szkół" }));
            await waitFor(() => expect(getData().edition["Etap 1"]).toBeUndefined());
            expect(mutateFile).not.toHaveBeenCalled();
        } finally {
            confirm.mockRestore();
        }
    }
);

it("podmienia PDF raz i ponawia zapis archiwum na aktualnej wersji po 409", async () => {
    const upload = vi.fn();
    const fetch = globalThis.fetch;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
        if (input !== `${fileEndpoint}/file`) return fetch(input, init);
        expect(init?.method).toBe("PUT");
        const form = init?.body as FormData;
        upload((form.get("File") as File).name, form.get("Name"), form.get("Description"));
        return HttpResponse.json({
            data: { id: "pdf", name: original.title, path: "pdf.pdf", version: 2 },
        });
    });
    try {
        const { user, getData } = setup(true);
        await user.click(await screen.findByRole("button", { name: `Edytuj ${original.title}` }));
        const modal = screen.getByRole("dialog", { name: "Edytuj dokument" });
        await user.upload(
            modal.querySelector<HTMLInputElement>('input[type="file"]')!,
            new File(["PDF"], "nowy.PDF", { type: "application/pdf" })
        );
        await user.click(within(modal).getByRole("button", { name: "Zapisz zmiany" }));
        await user.click(
            await within(modal).findByRole("button", { name: "Ponów zapis archiwum" })
        );
        await waitFor(() => expect(modal).not.toBeInTheDocument());
        expect(upload).toHaveBeenCalledExactlyOnceWith(
            "nowy.pdf",
            original.title,
            original.description
        );
        expect(getData().edition[original.title][0].url).toBe("/api/koala/content/pdf.pdf?v=2");
        expect(getData().edition["Materiały dodatkowe"]).toHaveLength(1);
    } finally {
        fetchSpy.mockRestore();
    }
});
