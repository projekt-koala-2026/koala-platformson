import { fireEvent, screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import ImageHandlingScreen from "../../../src/screens/admin/ImageHandlingScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

it.each([
    [".png", "Nowy opis"],
    [".pdf", null],
])("zapisuje metadane pliku %s pod dotychczasowym adresem", async (type, description) => {
    const url = `${apiUrl}${apiEndpoints.publicFiles}`;
    let file = {
        id: "file",
        name: "Stara nazwa",
        description: "Stary opis" as string | null,
        path: `file${type}`,
        type,
        createdAt: "2026-01-01T12:00:00Z",
        version: 1,
    };
    const save = vi.fn();
    server.use(
        http.get(url, () => HttpResponse.json({ data: [file] })),
        http.put(`${url}/${file.id}`, async ({ request }) => {
            const metadata = (await request.json()) as Pick<typeof file, "name" | "description">;
            save(metadata);
            file = { ...file, ...metadata, version: 2 };
            return HttpResponse.json({ data: file });
        })
    );

    const { user } = renderWithRouter(<ImageHandlingScreen />);
    const originalLink = await screen.findByRole("link", { name: "Otwórz plik Stara nazwa" });
    const originalHref = originalLink.getAttribute("href");
    await user.click(screen.getByRole("button", { name: "Edytuj Stara nazwa" }));
    const dialog = within(screen.getByRole("dialog", { name: "Edytuj plik" }));
    const nameInput = dialog.getByRole("textbox", { name: /Nazwa w bibliotece/ });
    const descriptionInput = dialog.getByRole("textbox", { name: /Opis/ });
    expect(nameInput).toHaveValue("Stara nazwa");
    expect(descriptionInput).toHaveValue("Stary opis");
    fireEvent.change(nameInput, { target: { value: "Nowa nazwa" } });
    fireEvent.change(descriptionInput, { target: { value: description ?? "" } });
    await user.click(dialog.getByRole("button", { name: "Zapisz" }));

    expect(await screen.findByRole("link", { name: "Otwórz plik Nowa nazwa" })).toHaveAttribute(
        "href",
        originalHref
    );
    expect(save).toHaveBeenCalledExactlyOnceWith({ name: "Nowa nazwa", description });
    expect(screen.queryByRole("dialog", { name: "Edytuj plik" })).not.toBeInTheDocument();
});

it("rejects empty, oversized and mismatched uploads before posting", async () => {
    let posts = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.publicFiles}`, () => HttpResponse.json({ data: [] })),
        http.post(`${apiUrl}${apiEndpoints.publicFiles}`, () => {
            posts += 1;
            return HttpResponse.json({ data: {} });
        })
    );
    const { container } = renderWithRouter(<ImageHandlingScreen />);
    await screen.findByRole("heading", { name: /Przes/ });
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;

    fireEvent.change(input, {
        target: { files: [new File([], "empty.png", { type: "image/png" })] },
    });
    expect(await screen.findByText(/Wybrany plik jest pusty/)).toBeInTheDocument();
    fireEvent.change(input, {
        target: {
            files: [
                new File([new Uint8Array(10 * 1024 * 1024 + 1)], "large.png", {
                    type: "image/png",
                }),
            ],
        },
    });
    expect(await screen.findByText(/Plik przekracza maksymalny rozmiar 10 MB/)).toBeInTheDocument();
    fireEvent.change(input, {
        target: { files: [new File(["x"], "wrong.png", { type: "application/pdf" })] },
    });
    expect(await screen.findByText(/Typ pliku musi odpowiadać rozszerzeniu/)).toBeInTheDocument();
    expect(posts).toBe(0);
});

it("reports invalid metadata and an API error without closing the editor", async () => {
    const file = {
        id: "file-1",
        name: "grafika.png",
        description: null,
        path: "grafika.png",
        type: ".png",
        createdAt: "",
        version: 1,
    };
    server.use(
        http.get(`${apiUrl}${apiEndpoints.publicFiles}`, () => HttpResponse.json({ data: [file] })),
        http.put(`${apiUrl}${apiEndpoints.publicFiles}/${file.id}`, () =>
            HttpResponse.json({ detail: "save unavailable" }, { status: 503 })
        )
    );
    const { user } = renderWithRouter(<ImageHandlingScreen />);
    await user.click(await screen.findByRole("button", { name: "Edytuj grafika.png" }));
    const dialog = within(screen.getByRole("dialog", { name: "Edytuj plik" }));
    const name = dialog.getByRole("textbox", { name: /Nazwa w bibliotece/ });
    await user.clear(name);
    await user.type(name, "Nazwa 🐨");
    await user.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(await screen.findByText(/Usuń emoji z tego pola/)).toBeInTheDocument();

    await user.clear(name);
    await user.type(name, "Poprawna nazwa");
    await user.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(await screen.findByText("save unavailable")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Edytuj plik" })).toBeInTheDocument();
});

it("deletes a managed file after confirmation and refreshes the library", async () => {
    let files = [
        {
            id: "file-1",
            name: "grafika.png",
            description: null,
            path: "grafika.png",
            type: ".png",
            createdAt: "",
            version: 1,
        },
    ];
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    server.use(
        http.get(`${apiUrl}${apiEndpoints.publicFiles}`, () => HttpResponse.json({ data: files })),
        http.delete(`${apiUrl}${apiEndpoints.publicFiles}/file-1`, () => {
            files = [];
            return new HttpResponse(null, { status: 204 });
        })
    );
    const { user } = renderWithRouter(<ImageHandlingScreen />);
    await user.click(await screen.findByRole("button", { name: /Usu.*grafika.png/ }));
    expect(await screen.findByRole("status")).toHaveTextContent("Usunięto plik grafika.png.");
    expect(await screen.findByText("Brak plików w bibliotece.")).toBeInTheDocument();
    expect(confirm).toHaveBeenCalledOnce();
    confirm.mockRestore();
});

it("keeps an upload selected after a server error and supports canceling deletion", async () => {
    const file = {
        id: "file-1",
        name: "grafika.png",
        description: null,
        path: "grafika.png",
        type: ".png",
        createdAt: "",
        version: 1,
    };
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    let deleteRequests = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.publicFiles}`, () => HttpResponse.json({ data: [file] })),
        http.post(`${apiUrl}${apiEndpoints.publicFiles}`, () =>
            HttpResponse.json({ detail: "upload down" }, { status: 503 })
        ),
        http.delete(`${apiUrl}${apiEndpoints.publicFiles}/${file.id}`, () => {
            deleteRequests += 1;
            return new HttpResponse(null, { status: 204 });
        })
    );
    const { user, container } = renderWithRouter(<ImageHandlingScreen />);
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    await user.upload(input, new File(["png"], "new.png", { type: "image/png" }));
    await user.click(screen.getByRole("button", { name: "Dodaj plik" }));
    expect(await screen.findByText("upload down")).toBeInTheDocument();
    expect(screen.getByText(/Wybrany plik: new.png/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Usu.*grafika.png/ }));
    expect(confirm).toHaveBeenCalledOnce();
    expect(deleteRequests).toBe(0);
    expect(screen.getAllByText("grafika.png")).toHaveLength(2);
    confirm.mockRestore();
});
