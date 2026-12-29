import { screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import CompleteRegistrationScreen from "../../../src/screens/public/CompleteRegistrationScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

const renderRegistration = () =>
    renderWithRouter(<CompleteRegistrationScreen />, {
        initialEntries: ["/complete-registration?token=%20invite-token%20"],
    });

const dismissOnboarding = async (user: ReturnType<typeof renderRegistration>["user"]) => {
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /formularza rejestracji/ }));
};

const fillRequiredFields = async (user: ReturnType<typeof renderRegistration>["user"]) => {
    await user.type(screen.getByLabelText(/Imi/), "Ada");
    await user.type(screen.getByLabelText(/Nazwisko/), "Nowak");
    await user.type(screen.getByLabelText(/^Hasło/), "StrongPass1!");
    await user.type(screen.getByLabelText("Powtórz hasło"), "StrongPass1!");
};

it("shows the onboarding steps and lets the user return to the registration form", async () => {
    const { user } = renderRegistration();

    expect(screen.queryByRole("banner", { hidden: true })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Poznaj zasady konkursu/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Przeczytaj regulamin konkursu/ })).toHaveAttribute(
        "href",
        "/rules"
    );
    await user.click(screen.getByRole("button", { name: "Dalej" }));
    expect(screen.getByRole("heading", { name: /Twoje dane i prywatno/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Przeczytaj polityk/ })).toHaveAttribute(
        "href",
        "/rules"
    );
    await user.click(screen.getByRole("button", { name: "Wstecz" }));
    expect(screen.getByRole("heading", { name: /Poznaj zasady konkursu/ })).toBeInTheDocument();
    await dismissOnboarding(user);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "regulamin konkursu" })).toHaveAttribute(
        "href",
        "/rules"
    );
    expect(screen.getByRole("link", { name: "regulamin konkursu" })).toHaveAttribute(
        "target",
        "_blank"
    );
    expect(screen.getByRole("button", { name: /Utw/ })).toBeInTheDocument();
});

it("requires a strong password before submitting", async () => {
    const post = vi.fn();
    server.use(
        http.post(`${apiUrl}${apiEndpoints.links}/register/:token`, async ({ request }) => {
            post(await request.json());
            return HttpResponse.json({ data: null });
        })
    );
    const { user } = renderRegistration();
    await dismissOnboarding(user);
    await user.type(screen.getByLabelText(/Imi/), "Ada");
    await user.type(screen.getByLabelText(/Nazwisko/), "Nowak");
    await user.type(screen.getByLabelText(/^Hasło/), "weakpass");
    await user.type(screen.getByLabelText("Powtórz hasło"), "weakpass");
    await user.click(screen.getByRole("radio", { name: /co najmniej 18 lat/i }));
    await user.click(screen.getByLabelText(/regulamin konkursu/i));
    await user.click(screen.getByLabelText(/przetwarzanie danych osobowych/i));
    await user.click(screen.getByRole("button", { name: /Utw/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/Hasło.*wielką literę/);
    expect(screen.getByLabelText(/^Hasło/)).toHaveAttribute("aria-invalid", "true");
    expect(post).not.toHaveBeenCalled();
});

it("requires both consent checkboxes before sending the registration", async () => {
    const post = vi.fn();
    server.use(
        http.post(`${apiUrl}${apiEndpoints.links}/register/:token`, () => {
            post();
            return HttpResponse.json({ data: null });
        })
    );
    const { user } = renderRegistration();
    await dismissOnboarding(user);
    await fillRequiredFields(user);
    await user.click(screen.getByRole("radio", { name: /co najmniej 18 lat/i }));
    await user.click(screen.getByLabelText(/regulamin konkursu/i));
    await user.click(screen.getByRole("button", { name: /Utw/ }));

    expect(screen.getByLabelText(/regulamin konkursu/i)).toBeRequired();
    expect(screen.getByLabelText(/przetwarzanie danych osobowych/i)).toBeRequired();
    expect(screen.getByRole("button", { name: /Utw/ }).closest("form")?.checkValidity()).toBe(
        false
    );
    expect(post).not.toHaveBeenCalled();
});

it("requires the user to select an age declaration", async () => {
    const { user } = renderRegistration();
    await dismissOnboarding(user);
    await fillRequiredFields(user);
    await user.click(screen.getByLabelText(/regulamin konkursu/i));
    await user.click(screen.getByLabelText(/przetwarzanie danych osobowych/i));

    const submit = screen.getByRole("button", { name: /Utw/ });
    await user.click(submit);
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "Potwierdzenie wieku: Wybierz jedną opcję."
    );
    const younger = screen.getByRole("radio", { name: /od 13 do 17 lat/i });
    const adult = screen.getByRole("radio", { name: /co najmniej 18 lat/i });
    expect(younger).toHaveAttribute("aria-invalid", "true");
    expect(adult).not.toHaveAttribute("aria-invalid");

    await user.click(adult);
    expect(adult).toBeChecked();
    expect(younger).not.toBeChecked();
    expect(younger).not.toHaveAttribute("aria-invalid");
    expect(submit.closest("form")?.checkValidity()).toBe(true);
});

it("blocks mismatched passwords and sends the registration once corrected", async () => {
    const post = vi.fn();
    server.use(
        http.post(`${apiUrl}${apiEndpoints.links}/register/:token`, async ({ request, params }) => {
            post({ token: params.token, body: await request.json() });
            return HttpResponse.json({ data: null });
        })
    );
    const { user } = renderRegistration();
    await dismissOnboarding(user);
    await user.type(screen.getByLabelText(/Imi/), "  Ada  ");
    await user.type(screen.getByLabelText(/Nazwisko/), "  Nowak  ");
    await user.type(screen.getByLabelText(/^Hasło/), "StrongPass1!");
    const confirmation = screen.getByLabelText("Powtórz hasło");
    expect(confirmation).toBeRequired();
    await user.type(confirmation, "DifferentPass1!");
    await user.click(screen.getByRole("radio", { name: /co najmniej 18 lat/i }));
    await user.click(screen.getByLabelText(/regulamin konkursu/i));
    await user.click(screen.getByLabelText(/przetwarzanie danych osobowych/i));
    await user.click(screen.getByRole("button", { name: /Utw/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/Powtórz hasło.*identyczne/);
    expect(confirmation).toHaveAttribute("aria-invalid", "true");
    expect(post).not.toHaveBeenCalled();
    await user.clear(confirmation);
    await user.type(confirmation, "StrongPass1!");
    expect(confirmation).not.toHaveAttribute("aria-invalid");
    await user.click(screen.getByRole("button", { name: /Utw/ }));

    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post).toHaveBeenCalledWith({
        token: "invite-token",
        body: {
            nameFirst: "Ada",
            nameLast: "Nowak",
            password: "StrongPass1!",
            acceptedRodo: true,
            acceptedRules: true,
            declaredAtLeast13: false,
            declaredAtLeast18: true,
        },
    });
});

it("shows an expired-link error when the registration token is rejected", async () => {
    server.use(
        http.post(
            `${apiUrl}${apiEndpoints.links}/register/:token`,
            () => new HttpResponse(null, { status: 404 })
        )
    );
    const { user } = renderRegistration();
    await dismissOnboarding(user);
    await user.type(screen.getByLabelText(/Imi/), "Ada");
    await user.type(screen.getByLabelText(/Nazwisko/), "Nowak");
    await user.type(screen.getByLabelText(/^Hasło/), "StrongPass1!");
    await user.type(screen.getByLabelText("Powtórz hasło"), "StrongPass1!");
    await user.click(screen.getByRole("radio", { name: /co najmniej 18 lat/i }));
    await user.click(screen.getByLabelText(/regulamin konkursu/i));
    await user.click(screen.getByLabelText(/przetwarzanie danych osobowych/i));
    await user.click(screen.getByRole("button", { name: /Utw/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/Link rejestracyjny/);
});

it("shows a retry message when registration fails unexpectedly", async () => {
    server.use(
        http.post(
            `${apiUrl}${apiEndpoints.links}/register/:token`,
            () => new HttpResponse(null, { status: 500 })
        )
    );
    const { user } = renderRegistration();
    await dismissOnboarding(user);
    await fillRequiredFields(user);
    await user.click(screen.getByRole("radio", { name: /od 13 do 17 lat/i }));
    await user.click(screen.getByLabelText(/regulamin konkursu/i));
    await user.click(screen.getByLabelText(/przetwarzanie danych osobowych/i));
    await user.click(screen.getByRole("button", { name: /Utw/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/Spróbuj ponownie/);
});

it("shows a missing-token message without the registration form", () => {
    renderWithRouter(<CompleteRegistrationScreen />);

    expect(screen.getByRole("alert")).toHaveTextContent(/brakuje tokenu/);
    expect(screen.queryByRole("button", { name: /Utw/ })).not.toBeInTheDocument();
});

it("dismisses onboarding from its close button", async () => {
    renderRegistration();
    await screen.findByRole("dialog");
    await screen.getByRole("button", { name: "Zamknij wprowadzenie" }).click();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Utw/ })).toBeInTheDocument();
});

it("dismisses onboarding from the final step button", async () => {
    const { user } = renderRegistration();
    await user.click(screen.getByRole("button", { name: "Dalej" }));
    expect(screen.getByRole("heading", { name: /Twoje dane i prywatność/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Przejdź do formularza" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Utw/ })).toBeInTheDocument();
});

it("rejects emoji and unsupported characters in personal names before calling the API", async () => {
    const post = vi.fn();
    server.use(
        http.post(`${apiUrl}${apiEndpoints.links}/register/:token`, () => {
            post();
            return HttpResponse.json({ data: null });
        })
    );
    const { user } = renderRegistration();
    await dismissOnboarding(user);
    await user.type(screen.getByLabelText(/Imi/), "Ada🙂");
    await user.type(screen.getByLabelText(/Nazwisko/), "Nowak");
    await fillStrongPassword(user);
    await acceptRegistration(user);
    await user.click(screen.getByRole("button", { name: /Utw/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/emoji/i);
    expect(post).not.toHaveBeenCalled();
});

it("rejects a name with digits before calling the API", async () => {
    const post = vi.fn();
    server.use(
        http.post(`${apiUrl}${apiEndpoints.links}/register/:token`, () => {
            post();
            return HttpResponse.json({ data: null });
        })
    );
    const { user } = renderRegistration();
    await dismissOnboarding(user);
    await user.type(screen.getByLabelText(/Imi/), "Ada2");
    await user.type(screen.getByLabelText(/Nazwisko/), "Nowak");
    await fillStrongPassword(user);
    await acceptRegistration(user);
    await user.click(screen.getByRole("button", { name: /Utw/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/bez cyfr i emoji/);
    expect(post).not.toHaveBeenCalled();
});

const fillStrongPassword = async (user: ReturnType<typeof renderRegistration>["user"]) => {
    await user.type(screen.getByLabelText(/^Hasło/), "StrongPass1!");
    await user.type(screen.getByLabelText("Powtórz hasło"), "StrongPass1!");
};

const acceptRegistration = async (user: ReturnType<typeof renderRegistration>["user"]) => {
    await user.click(screen.getByRole("radio", { name: /co najmniej 18 lat/i }));
    await user.click(screen.getByLabelText(/regulamin konkursu/i));
    await user.click(screen.getByLabelText(/przetwarzanie danych osobowych/i));
};
