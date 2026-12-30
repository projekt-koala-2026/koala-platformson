import { fireEvent, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SubeditionsScreen from "../../../src/screens/admin/SubeditionsScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));

const edition = { id: "edition-1", name: "Edycja testowa", state: "ACTIVE" };
const subedition = {
    id: "sub-1",
    editionId: edition.id,
    name: "Etap szkolny",
    state: "INACTIVE",
    answerOpen: "2026-03-01T10:00:00Z",
    answerClose: "2026-03-03T10:00:00Z",
    version: 3,
};
const editionsUrl = `${apiUrl}${apiEndpoints.editions}`;
const subsUrl = `${apiUrl}${apiEndpoints.subeditions(edition.id)}`;

const fillDateTime = (label: string, value: string) => {
    const [date, time] = value.split("T");
    const [hour, minute] = time.split(":");
    fireEvent.change(screen.getByLabelText(`${label} — data`), { target: { value: date } });
    fireEvent.change(screen.getByLabelText(`${label} — godzina`), { target: { value: hour } });
    fireEvent.change(screen.getByLabelText(`${label} — minuty`), { target: { value: minute } });
};

describe("zarządzanie etapami", () => {
    beforeEach(() => {
        server.use(
            http.get(`${apiUrl}${apiEndpoints.autoCheckProgress(subedition.id)}`, () =>
                HttpResponse.json({
                    data: {
                        total: 0,
                        readyToCheck: 0,
                        missingKey: 0,
                        alreadyReviewedWithoutResult: 0,
                    },
                })
            )
        );
    });

    it("tworzy etap z terminami i pokazuje wynik", async () => {
        const requests: unknown[] = [];
        server.use(
            http.get(editionsUrl, () => HttpResponse.json({ data: [edition] })),
            http.get(subsUrl, () => HttpResponse.json({ data: [] })),
            http.post(subsUrl, async ({ request }) => {
                const body = await request.json();
                requests.push(body);
                return HttpResponse.json({ data: { ...subedition, ...(body as object) } });
            })
        );
        const { user } = renderWithRouter(<SubeditionsScreen />);
        await user.click(await screen.findByRole("button", { name: "Dodaj serię I etapu" }));
        await user.type(screen.getByLabelText("Nazwa"), "Etap szkolny");
        fillDateTime("Początek odpowiadania", "2026-03-01T10:00");
        fillDateTime("Koniec odpowiadania", "2026-03-03T10:00");
        await user.click(screen.getByRole("button", { name: "Zapisz" }));
        await waitFor(() => expect(requests).toHaveLength(1));
        expect(requests[0]).toEqual({
            name: "Etap szkolny",
            answerOpen: new Date("2026-03-01T10:00").toISOString(),
            answerClose: new Date("2026-03-03T10:00").toISOString(),
        });
        expect(await screen.findByText("Etap szkolny")).toBeInTheDocument();
    });

    it("nie wysyła niepoprawnego okresu", async () => {
        const post = vi.fn();
        server.use(
            http.get(editionsUrl, () => HttpResponse.json({ data: [edition] })),
            http.get(subsUrl, () => HttpResponse.json({ data: [] })),
            http.post(subsUrl, post)
        );
        const { user } = renderWithRouter(<SubeditionsScreen />);
        await user.click(await screen.findByRole("button", { name: "Dodaj serię I etapu" }));
        await user.type(screen.getByLabelText("Nazwa"), "Test");
        fillDateTime("Początek odpowiadania", "2026-03-03T10:00");
        fillDateTime("Koniec odpowiadania", "2026-03-01T10:00");
        await user.click(screen.getByRole("button", { name: "Zapisz" }));
        expect(screen.getByRole("alert")).toHaveTextContent("Data zakończenia musi być późniejsza");
        expect(
            screen.getByLabelText("Początek odpowiadania — data").closest("fieldset")
        ).toHaveAttribute("aria-invalid", "true");
        expect(
            screen.getByLabelText("Koniec odpowiadania — data").closest("fieldset")
        ).toHaveAttribute("aria-invalid", "true");
        expect(post).not.toHaveBeenCalled();
    });

    it("aktualizuje wersję edytowanego etapu", async () => {
        const put = vi.fn(async ({ request }: { request: Request }) => {
            const body = await request.json();
            return HttpResponse.json({ data: { ...subedition, ...(body as object), version: 4 } });
        });
        server.use(
            http.get(editionsUrl, () => HttpResponse.json({ data: [edition] })),
            http.get(subsUrl, () => HttpResponse.json({ data: [subedition] })),
            http.put(`${subsUrl}/${subedition.id}`, put)
        );
        const { user } = renderWithRouter(<SubeditionsScreen />);
        await user.click(await screen.findByRole("button", { name: "Edytuj" }));
        const name = screen.getByLabelText("Nazwa");
        await user.clear(name);
        await user.type(name, "Nowa nazwa");
        await user.click(screen.getByRole("button", { name: "Zapisz" }));
        expect(await screen.findByText("Nowa nazwa")).toBeInTheDocument();
        expect(put).toHaveBeenCalledOnce();
    });

    it("rejects an emoji name and lets the user cancel the form", async () => {
        const post = vi.fn();
        server.use(
            http.get(editionsUrl, () => HttpResponse.json({ data: [edition] })),
            http.get(subsUrl, () => HttpResponse.json({ data: [] })),
            http.post(subsUrl, post)
        );
        const { user } = renderWithRouter(<SubeditionsScreen />);
        await user.click(await screen.findByRole("button", { name: /Dodaj seri/ }));
        await user.type(screen.getByLabelText("Nazwa"), "Etap 🐨");
        await user.click(screen.getByRole("button", { name: "Zapisz" }));
        expect(await screen.findByRole("alert")).toBeInTheDocument();
        expect(post).not.toHaveBeenCalled();
        await user.click(screen.getByRole("button", { name: "Anuluj" }));
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("activates and deletes a series after confirmation", async () => {
        const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
        let activateCalls = 0;
        server.use(
            http.get(editionsUrl, () => HttpResponse.json({ data: [edition] })),
            http.get(subsUrl, () => HttpResponse.json({ data: [subedition] })),
            http.put(
                `${apiUrl}${apiEndpoints.subeditionAction(edition.id, subedition.id, "activate")}`,
                () => {
                    activateCalls += 1;
                    return HttpResponse.json({ data: { ...subedition, state: "ACTIVE" } });
                }
            )
        );
        const { user } = renderWithRouter(<SubeditionsScreen />);
        await screen.findByRole("article");
        await user.click(screen.getByRole("button", { name: "Aktywuj" }));
        expect(await screen.findByRole("status")).toHaveTextContent(
            "Zaktualizowano serię I etapu."
        );
        expect(activateCalls).toBe(1);
        confirm.mockRestore();
    });

    it("deletes a series after confirmation", async () => {
        const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
        let deleteCalls = 0;
        server.use(
            http.get(editionsUrl, () => HttpResponse.json({ data: [edition] })),
            http.get(subsUrl, () => HttpResponse.json({ data: [subedition] })),
            http.delete(`${subsUrl}/${subedition.id}`, () => {
                deleteCalls += 1;
                return new HttpResponse(null, { status: 204 });
            })
        );
        const { user } = renderWithRouter(<SubeditionsScreen />);
        await screen.findByRole("article");
        await user.click(screen.getByRole("button", { name: /Usu/ }));
        await waitFor(() => expect(deleteCalls).toBe(1));
        expect(await screen.findByText(/Brak serii I etapu/)).toBeInTheDocument();
        confirm.mockRestore();
    });

    it("reports that an active series cannot close before the deadline", async () => {
        const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
        const activeSeries = {
            ...subedition,
            state: "ACTIVE",
            answerClose: "2026-01-01T10:00:00Z",
        };
        server.use(
            http.get(editionsUrl, () => HttpResponse.json({ data: [edition] })),
            http.get(subsUrl, () => HttpResponse.json({ data: [activeSeries] })),
            http.put(
                `${apiUrl}${apiEndpoints.subeditionAction(edition.id, subedition.id, "close")}`,
                () => HttpResponse.json({ detail: "before the answer deadline" }, { status: 409 })
            )
        );
        const { user } = renderWithRouter(<SubeditionsScreen />);
        await user.click(await screen.findByRole("button", { name: /Zako/ }));
        expect(await screen.findByRole("alert")).toHaveTextContent(
            "Nie można zakończyć serii I etapu"
        );
        confirm.mockRestore();
    });

    it("keeps a large mocked edition picker and stage collection usable in a narrow layout", async () => {
        const editions = Array.from({ length: 28 }, (_, index) => ({
            id: `edition-${index}`,
            name: `Mock edition ${String(index).padStart(2, "0")}`,
            state: index === 0 ? "ACTIVE" : "CLOSED",
        }));
        const stages = Array.from({ length: 24 }, (_, index) => ({
            ...subedition,
            id: `stage-${index}`,
            editionId: "edition-0",
            name: `Mock stage ${String(index + 1).padStart(2, "0")}`,
            state: "ACTIVE",
            answerClose: "2099-01-01T10:00:00Z",
        }));
        server.use(
            http.get(editionsUrl, () => HttpResponse.json({ data: editions })),
            ...editions.map((item) =>
                http.get(`${apiUrl}${apiEndpoints.subeditions(item.id)}`, () =>
                    HttpResponse.json({ data: item.id === "edition-0" ? stages : [] })
                )
            )
        );

        const { user } = renderWithRouter(<SubeditionsScreen />);
        expect(await screen.findAllByRole("article")).toHaveLength(24);
        expect(screen.getByRole("heading", { name: "Mock stage 24" })).toBeInTheDocument();
        const firstCard = screen
            .getByRole("heading", { name: "Mock stage 01" })
            .closest("article")!;
        expect(firstCard).toHaveClass("p-5");
        expect(firstCard.querySelector("div.flex.flex-wrap")).toBeInTheDocument();

        await user.click(screen.getByRole("button", { name: "Edycja konkursu" }));
        const editionList = screen.getByRole("listbox", { name: "Edycja konkursu" });
        expect(editionList).toHaveClass("max-h-52", "overflow-auto");
        expect(screen.getAllByRole("option")).toHaveLength(28);
        await user.click(screen.getByRole("option", { name: "Mock edition 27" }));
        expect(await screen.findByText(/Brak serii I etapu/)).toBeInTheDocument();
        expect(screen.queryByRole("article")).not.toBeInTheDocument();
    });
});
