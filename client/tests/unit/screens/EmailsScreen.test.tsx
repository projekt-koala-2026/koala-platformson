import { fireEvent, screen } from "@testing-library/react";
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
