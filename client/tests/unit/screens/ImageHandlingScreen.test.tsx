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
