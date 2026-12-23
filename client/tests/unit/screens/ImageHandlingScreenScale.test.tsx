import { screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import ImageHandlingScreen from "../../../src/screens/admin/ImageHandlingScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));

it("keeps the public file library usable on narrow layouts and uploads a mocked image", async () => {
    let uploadReceived = false;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.publicFiles}`, () => HttpResponse.json({ data: [] })),
        http.post(`${apiUrl}${apiEndpoints.publicFiles}`, ({ request }) => {
            uploadReceived =
                request.headers.get("content-type")?.includes("multipart/form-data") ?? false;
            return HttpResponse.json({
                data: {
                    id: "file-1",
                    name: "logo.png",
                    path: "test/logo.png",
                    type: ".png",
                    createdAt: "2026-01-01T00:00:00Z",
                    version: 1,
                },
            });
        })
    );

    const { user, container } = renderWithRouter(<ImageHandlingScreen />);
    expect(container.querySelector("main")).toHaveClass("app-admin-page");
    expect(container.querySelector("section.rounded-2xl")).toHaveClass("sm:p-6");
    await screen.findByRole("heading", { name: "Przesłane pliki" });
    const file = new File(["png-data"], "logo.png", { type: "image/png" });
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    await user.upload(input, file);

    const name = screen.getByRole("textbox", { name: /Nazwa w bibliotece/ });
    expect(name).toHaveValue("logo.png");
    await user.click(screen.getByRole("button", { name: "Dodaj plik" }));
    await waitFor(() => expect(uploadReceived).toBe(true));
    expect(await screen.findByText(/Dodano plik logo.png/)).toBeInTheDocument();
});
