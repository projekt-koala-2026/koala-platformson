import { fireEvent, screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import EmailsScreen from "../../../src/screens/admin/EmailsScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));

const chooseGroup = async (user: ReturnType<typeof renderWithRouter>["user"], label: string) => {
    await user.click(screen.getByRole("button", { name: "Grupa odbiorców" }));
    await user.click(screen.getByRole("option", { name: label }));
};

it("keeps the bulk-email form responsive and prevents empty submissions", async () => {
    const request = vi.fn();
    server.use(
        http.post(`${apiUrl}${apiEndpoints.bulkEmails("captains")}`, () => {
            request();
            return HttpResponse.json({ data: null });
        })
    );
    const { container } = renderWithRouter(<EmailsScreen />);

    const subject = screen.getByRole("textbox", { name: /Temat wiadomo/ });
    const body = screen.getByRole("textbox", { name: /Wiadomo/ });
    expect(container.querySelector("main section")).toHaveClass("max-w-4xl", "sm:p-6");
    expect(body).toHaveAttribute("rows", "12");
    expect(subject).toHaveClass("w-full");
    expect(screen.getByRole("button", { name: "Wyślij wiadomość" })).toBeDisabled();
    expect(request).not.toHaveBeenCalled();
});

it("trims captain email content and clears the form after the API accepts it", async () => {
    let payload: unknown;
    server.use(
        http.post(`${apiUrl}${apiEndpoints.bulkEmails("captains")}`, async ({ request }) => {
            payload = await request.json();
            return HttpResponse.json({ data: null }, { status: 202 });
        })
    );
    const { user } = renderWithRouter(<EmailsScreen />);
    const subject = screen.getByRole("textbox", { name: /Temat wiadomo/ });
    const body = screen.getByRole("textbox", { name: /Wiadomo/ });
    await user.type(subject, "  Mock subject  ");
    await user.type(body, "  Mock message body  ");
    await user.click(screen.getByRole("button", { name: "Wyślij wiadomość" }));

    expect(await screen.findByRole("status")).toHaveTextContent(/Kapitanowie/);
    expect(payload).toEqual({ messageSubject: "Mock subject", messageBody: "Mock message body" });
    expect(subject).toHaveValue("");
    expect(body).toHaveValue("");
});

it("routes a guardian message to the guardians endpoint", async () => {
    let payload: unknown;
    server.use(
        http.post(`${apiUrl}${apiEndpoints.bulkEmails("guardians")}`, async ({ request }) => {
            payload = await request.json();
            return HttpResponse.json({ data: null }, { status: 200 });
        })
    );
    const { user } = renderWithRouter(<EmailsScreen />);
    await chooseGroup(user, "Opiekunowie");
    await user.type(
        screen.getByRole("textbox", { name: /Temat wiadomo/ }),
        "Mock guardian subject"
    );
    await user.type(screen.getByRole("textbox", { name: /Wiadomo/ }), "Mock guardian message");
    await user.click(screen.getByRole("button", { name: "Wyślij wiadomość" }));

    expect(await screen.findByRole("status")).toHaveTextContent(/Opiekunowie/);
    expect(payload).toEqual({
        messageSubject: "Mock guardian subject",
        messageBody: "Mock guardian message",
    });
});

it("routes school notices to the schools endpoint and updates the group description", async () => {
    let payload: unknown;
    server.use(
        http.post(`${apiUrl}${apiEndpoints.bulkEmails("schools")}`, async ({ request }) => {
            payload = await request.json();
            return new HttpResponse(null, { status: 204 });
        })
    );
    const { user } = renderWithRouter(<EmailsScreen />);
    await chooseGroup(user, "Szkoły");
    expect(screen.getByText(/Wszystkie adresy e-mail szkół/)).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: /Temat wiadomo/ }), "Mock school notice");
    await user.type(screen.getByRole("textbox", { name: /Wiadomo/ }), "Mock school details");
    await user.click(screen.getByRole("button", { name: "Wyślij wiadomość" }));

    expect(await screen.findByRole("status")).toHaveTextContent(/Szkoły/);
    expect(payload).toEqual({
        messageSubject: "Mock school notice",
        messageBody: "Mock school details",
    });
});

it("preserves a long message and displays the server error after a rejected send", async () => {
    server.use(
        http.post(`${apiUrl}${apiEndpoints.bulkEmails("captains")}`, () =>
            HttpResponse.json({ detail: "Mock mail service unavailable" }, { status: 503 })
        )
    );
    const { user } = renderWithRouter(<EmailsScreen />);
    const longBody = "Mock message section. ".repeat(40);
    const body = screen.getByRole("textbox", { name: /Wiadomo/ });
    await user.type(screen.getByRole("textbox", { name: /Temat wiadomo/ }), "Mock outage notice");
    fireEvent.change(body, { target: { value: longBody } });
    await user.click(screen.getByRole("button", { name: "Wyślij wiadomość" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Mock mail service unavailable");
    expect(body).toHaveValue(longBody);
    expect(body).toHaveClass("resize-y", "w-full");
});

it("keeps selected recipients across searches and sends only their account IDs", async () => {
    const send = vi.fn();
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}`, ({ request }) => {
            expect(new URL(request.url).searchParams.has("Verified")).toBe(false);
            return HttpResponse.json({
                data: [
                    { id: "ada", nameFirst: "Ada", nameLast: "Nowak", email: "ada@example.test" },
                    { id: "jan", nameFirst: "Jan", nameLast: "Lis", email: "jan@example.test" },
                    { id: "ewa", nameFirst: "Ewa", nameLast: "Wójcik", email: "ewa@example.test" },
                ],
            });
        }),
        http.post(`${apiUrl}${apiEndpoints.emailsToUsers}`, async ({ request }) => {
            send(await request.json());
            return HttpResponse.json({ data: null });
        })
    );
    const { user } = renderWithRouter(<EmailsScreen />);
    await chooseGroup(user, "Wybrane konta użytkowników");
    const search = await screen.findByRole("searchbox", { name: "Szukaj odbiorców" });
    expect(screen.getAllByRole("navigation", { name: /Strony odbiorców/ })).toHaveLength(2);
    const bottom = within(
        screen.getByRole("navigation", { name: "Strony odbiorców — pod wynikami" })
    );
    await user.click(bottom.getByRole("button", { name: "Na stronie" }));
    await user.click(screen.getByRole("option", { name: "20" }));
    expect(
        within(
            screen.getByRole("navigation", { name: "Strony odbiorców — nad wynikami" })
        ).getByRole("button", { name: "Na stronie" })
    ).toHaveTextContent("20");
    await user.type(screen.getByRole("textbox", { name: /Temat wiadomo/ }), " Ogłoszenie ");
    await user.type(screen.getByRole("textbox", { name: /Wiadomo/ }), " Treść ogłoszenia ");
    const submit = screen.getByRole("button", { name: "Wyślij wiadomość" });
    expect(submit).toBeDisabled();

    await user.type(search, "Nowak");
    await user.click(screen.getByRole("checkbox", { name: /ada@example.test/ }));
    await user.clear(search);
    await user.type(search, "jan@example.test");
    await user.click(screen.getByRole("checkbox", { name: /jan@example.test/ }));
    expect(
        within(screen.getByRole("list", { name: "Wybrani odbiorcy" })).getAllByRole("listitem")
    ).toHaveLength(2);
    await user.click(submit);

    expect(await screen.findByText(/Zlecono wysyłkę do wybranych kont \(2\)/)).toBeInTheDocument();
    expect(send).toHaveBeenCalledExactlyOnceWith({
        email: { messageSubject: "Ogłoszenie", messageBody: "Treść ogłoszenia" },
        users: ["ada", "jan"],
    });
    expect(screen.queryByRole("list", { name: "Wybrani odbiorcy" })).not.toBeInTheDocument();
});

it("loads additional recipient pages from the admin user list", async () => {
    const requestedPages: string[] = [];
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}`, ({ request }) => {
            const params = new URL(request.url).searchParams;
            expect(params.has("Verified")).toBe(false);
            expect(params.get("ShowCensored")).toBe("");
            const page = params.get("PageNumber")!;
            requestedPages.push(page);
            return HttpResponse.json({
                data: [{ id: `user-${page}`, email: `user-${page}@example.test` }],
                pagination: { pageNumber: Number(page), pageSize: 100, totalNumber: 2 },
            });
        })
    );

    const { user } = renderWithRouter(<EmailsScreen />);
    await chooseGroup(user, "Wybrane konta użytkowników");

    expect(await screen.findByRole("checkbox", { name: /user-1@example.test/ })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: /user-0@example.test/ })).toBeVisible();
    expect(requestedPages).toEqual(["0", "1"]);
});

it("disables form fields and duplicate sends while the bulk request is pending", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
        release = resolve;
    });
    let requestCount = 0;
    server.use(
        http.post(`${apiUrl}${apiEndpoints.bulkEmails("captains")}`, async () => {
            requestCount += 1;
            await gate;
            return HttpResponse.json({ data: null }, { status: 202 });
        })
    );
    const { user } = renderWithRouter(<EmailsScreen />);
    await user.type(screen.getByRole("textbox", { name: /Temat wiadomo/ }), "Mock subject");
    await user.type(screen.getByRole("textbox", { name: /Wiadomo/ }), "Mock body");
    await user.click(screen.getByRole("button", { name: "Wyślij wiadomość" }));

    const sending = await screen.findByRole("button", { name: "Zlecanie wysyłki…" });
    expect(sending).toBeDisabled();
    expect(screen.getByRole("textbox", { name: /Temat wiadomo/ })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: /Wiadomo/ })).toBeDisabled();
    await user.click(sending);
    expect(requestCount).toBe(1);

    release();
    expect(await screen.findByRole("status")).toHaveTextContent(/Kapitanowie/);
});
