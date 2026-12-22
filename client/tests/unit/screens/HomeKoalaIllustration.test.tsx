import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { Link, Route, Routes } from "react-router-dom";
import { expect, it, vi } from "vitest";
import EditPostScreen from "../../../src/screens/admin/EditPostScreen";
import HomeScreen from "../../../src/screens/public/HomeScreen";
import { defaultHomeKoalaSrc, homePageName } from "../../../src/utils/apiAdapters";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));
vi.mock("../../../src/components/PublicHeader", () => ({ default: () => null }));
vi.mock("../../../src/components/PublicFooter", () => ({ default: () => null }));

const pagesUrl = apiUrl + apiEndpoints.staticPages;
const koala = { id: "file-1", name: "Koala - Aktualności", type: ".webp", path: "koala.webp" };
const selectedPath = `/api/koala/content/${koala.path}`;

it("zapisuje wybraną ilustrację w CMS i pokazuje ją w Aktualnościach", async () => {
    const existing = { body_pl: "Tekst strony", version: "2", custom: { keep: true } };
    let page = {
        id: "home",
        name: homePageName,
        version: 4,
        contentJson: JSON.stringify(existing),
    };
    server.use(
        http.get(apiUrl + apiEndpoints.editions, () => HttpResponse.json({ data: [] })),
        http.get(apiUrl + apiEndpoints.posts, () => HttpResponse.json({ data: [] })),
        http.get(
            apiUrl + apiEndpoints.activeEdition,
            () => new HttpResponse(null, { status: 404 })
        ),
        http.get(apiUrl + apiEndpoints.publicFiles, () => HttpResponse.json({ data: [koala] })),
        http.get(pagesUrl, () => HttpResponse.json({ data: [page] })),
        http.put(`${pagesUrl}/${page.id}`, async ({ request }) => {
            const body = (await request.json()) as { contentJson: string; version: number };
            expect(body.version).toBe(4);
            expect(JSON.parse(body.contentJson)).toEqual({
                ...existing,
                koala_image_path: selectedPath,
            });
            page = { ...page, contentJson: body.contentJson, version: 5 };
            return HttpResponse.json({ data: page });
        })
    );
    const { user, container } = renderWithRouter(
        <Routes>
            <Route
                path="/admin/posts"
                element={
                    <>
                        <EditPostScreen />
                        <Link to="/">Pokaż Aktualności</Link>
                    </>
                }
            />
            <Route path="/" element={<HomeScreen />} />
        </Routes>,
        { initialEntries: ["/admin/posts"] }
    );

    const section = within(screen.getByRole("region", { name: "Ilustracja strony głównej" }));
    await user.click(section.getByRole("button", { name: "Zmień ilustrację" }));
    const modal = within(screen.getByRole("dialog", { name: "Ilustracja strony głównej" }));
    await user.click(await modal.findByRole("button", { name: `Wybierz obraz ${koala.name}` }));
    await user.click(modal.getByRole("button", { name: "Zapisz ilustrację" }));
    expect(await screen.findByText("Zapisano ilustrację strony głównej.")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Pokaż Aktualności" }));
    await waitFor(() =>
        expect(container.querySelector("main header img")).toHaveAttribute(
            "src",
            apiUrl + selectedPath
        )
    );

    const image = container.querySelector("main header img")!;
    fireEvent.error(image);
    expect(image).toHaveAttribute("src", defaultHomeKoalaSrc);
});

it("wyświetla domyślną koalę, gdy HOME_PAGE jest pusty", async () => {
    server.use(
        http.get(
            apiUrl + apiEndpoints.activeEdition,
            () => new HttpResponse(null, { status: 404 })
        ),
        http.get(pagesUrl, () =>
            HttpResponse.json({
                data: [{ id: "home", name: homePageName, version: 1, contentJson: "{}" }],
            })
        )
    );
    const { container } = renderWithRouter(<HomeScreen />);

    await screen.findByRole("heading", { name: "Brak aktualności" });
    expect(container.querySelector("main header img")).toHaveAttribute("src", defaultHomeKoalaSrc);
});
