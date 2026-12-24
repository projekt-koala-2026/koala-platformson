import { render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it } from "vitest";
import App from "../../src/App";
import NotificationProvider from "../../src/components/NotificationProvider";
import { apiEndpoints } from "../../src/utils/apiEndpoints";
import { apiUrl } from "../../src/utils/apiFetcher";
import { server } from "../mocks/server";

it("routes the root URL to the public home screen with mocked announcements", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.staticPages}`, () => HttpResponse.json({ data: [] })),
        http.get(`${apiUrl}${apiEndpoints.posts}`, () =>
            HttpResponse.json({
                data: [
                    {
                        id: "post-1",
                        name: "update-one",
                        contentJson: JSON.stringify({
                            title_pl: "Wiadomość testowa",
                            body_pl: "Treść",
                        }),
                        editionId: "edition-1",
                        isVisible: true,
                        createdAt: "2026-01-01T00:00:00Z",
                        updatedAt: "2026-01-02T00:00:00Z",
                        version: 1,
                    },
                ],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.activeEdition}`, () =>
            HttpResponse.json({
                data: {
                    id: "edition-1",
                    name: "Edycja testowa",
                    state: "ACTIVE",
                    teamRegisterOpen: "2026-01-01T00:00:00Z",
                    teamRegisterClose: "2026-02-01T00:00:00Z",
                    createdAt: "2026-01-01T00:00:00Z",
                    updatedAt: "2026-01-02T00:00:00Z",
                    version: 1,
                },
            })
        )
    );

    render(
        <NotificationProvider>
            <App />
        </NotificationProvider>
    );

    expect(
        await screen.findByRole("heading", { name: "Aktualności" }, { timeout: 10000 })
    ).toBeInTheDocument();
    expect(
        await screen.findByRole("heading", { name: "Wiadomość testowa" }, { timeout: 10000 })
    ).toBeInTheDocument();
});
