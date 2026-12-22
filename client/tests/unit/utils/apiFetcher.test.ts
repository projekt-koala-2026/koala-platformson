import { HttpResponse, http } from "msw";
import { describe, expect, it, vi } from "vitest";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import {
    apiFormRequest,
    apiListRequestResult,
    apiRequest,
    apiRequestResult,
    apiUrl,
    uploadFile,
} from "../../../src/utils/apiFetcher";
import { server } from "../../mocks/server";

const editionsUrl = `${apiUrl}${apiEndpoints.editions}`;

describe("apiRequestResult", () => {
    it("preserves validation fields, translates their reasons and marks the matching controls", async () => {
        const form = document.createElement("form");
        form.innerHTML =
            '<label>Nazwa robocza<input data-field="Name" /></label><label>Tytuł<input data-field="Title" /></label><textarea data-field="ContentJson"></textarea>';
        document.body.append(form);
        server.use(
            http.post(editionsUrl, () =>
                HttpResponse.json(
                    {
                        errorCode: "KOALA_VALIDATION_ERROR",
                        detail: "One or more validation errors occurred.",
                        errors: {
                            Name: ["KOALA_VALIDATION_NAME_TOO_LONG"],
                            ContentJson: ["KOALA_VALIDATION_CONTENT_JSON_TITLE_PL_FIELD_INVALID"],
                        },
                    },
                    { status: 400 }
                )
            )
        );
        try {
            const result = await apiRequestResult(
                apiEndpoints.editions,
                { name: "bad" },
                "POST",
                undefined,
                form
            );
            expect(result.error?.message).toContain("Nazwa robocza: Maksymalnie 100 znaków.");
            expect(result.error?.message).toContain("Tytuł: Tytuł nie może być pusty.");
            expect(result.error?.validationErrors).toHaveLength(2);
            expect(form.querySelector('[data-field="Name"]')).toHaveAttribute(
                "aria-invalid",
                "true"
            );
            expect(form.querySelector('[data-field="Title"]')).toHaveAttribute(
                "aria-invalid",
                "true"
            );
            expect(form.querySelector("textarea")).not.toHaveAttribute("aria-invalid");
        } finally {
            form.remove();
        }
    });
    it("unwraps API data envelopes and includes session credentials", async () => {
        const fetchSpy = vi.spyOn(globalThis, "fetch");
        server.use(
            http.get(editionsUrl, () => {
                return HttpResponse.json({ data: [{ id: "edition-1", name: "2026" }] });
            })
        );

        const result = await apiRequestResult<Array<{ id: string; name: string }>>(
            apiEndpoints.editions,
            null,
            "GET"
        );

        expect(result).toEqual({
            data: [{ id: "edition-1", name: "2026" }],
            status: 200,
        });
        expect(fetchSpy).toHaveBeenCalledWith(
            editionsUrl,
            expect.objectContaining({ credentials: "include", cache: "no-store" })
        );
    });

    it("serializes JSON bodies for modifying requests", async () => {
        const payload = { name: "Edycja testowa" };

        server.use(
            http.post(editionsUrl, async ({ request }) => {
                expect(request.headers.get("content-type")).toBe("application/json");
                expect(await request.json()).toEqual(payload);
                return HttpResponse.json(
                    { data: { id: "edition-2", ...payload } },
                    { status: 201 }
                );
            })
        );

        const result = await apiRequestResult<{ id: string; name: string }>(
            apiEndpoints.editions,
            payload,
            "POST"
        );

        expect(result.status).toBe(201);
        expect(result.data).toEqual({ id: "edition-2", name: "Edycja testowa" });
    });

    it("clears a stale session and redirects an unauthorized admin request", async () => {
        const navigate = vi.fn();
        localStorage.setItem("userId", "stale-user");
        localStorage.setItem("userRoles", JSON.stringify({ isAdmin: true }));
        window.history.replaceState({}, "", "/admin/posts");
        server.use(http.get(editionsUrl, () => new HttpResponse(null, { status: 401 })));

        const result = await apiRequestResult(apiEndpoints.editions, null, "GET", navigate);

        expect(result).toMatchObject({ data: null, status: 401 });
        expect(localStorage.getItem("userId")).toBeNull();
        expect(localStorage.getItem("userRoles")).toBeNull();
        expect(navigate).toHaveBeenCalledWith("/admin/login");
    });

    it("returns a null status when the network request fails", async () => {
        server.use(http.get(editionsUrl, () => HttpResponse.error()));

        await expect(apiRequestResult(apiEndpoints.editions, null, "GET")).resolves.toEqual({
            data: null,
            status: null,
        });
    });

    it("keeps a valid session on forbidden requests and preserves the server error", async () => {
        const navigate = vi.fn();
        localStorage.setItem("userId", "editor-1");
        window.history.replaceState({}, "", "/admin/posts");
        server.use(
            http.get(editionsUrl, () =>
                HttpResponse.json(
                    { errorCode: "KOALA_FORBIDDEN", detail: "Insufficient permissions" },
                    { status: 403 }
                )
            )
        );
        const result = await apiRequestResult(apiEndpoints.editions, null, "GET", navigate);
        expect(result.error).toEqual({
            code: "KOALA_FORBIDDEN",
            message: "Insufficient permissions",
        });
        expect(localStorage.getItem("userId")).toBe("editor-1");
        expect(navigate).not.toHaveBeenCalled();
    });

    it("loads subsequent pages while retaining repeated filters", async () => {
        server.use(
            http.get(editionsUrl, ({ request }) => {
                const url = new URL(request.url);
                expect(url.searchParams.getAll("States")).toEqual(["ACTIVE", "INACTIVE"]);
                const page = Number(url.searchParams.get("PageNumber"));
                return HttpResponse.json({
                    data: [{ id: `edition-${page}` }],
                    pagination: { pageNumber: page, pageSize: 1, totalNumber: 2 },
                });
            })
        );
        const result = await apiListRequestResult<{ id: string }>(
            `${apiEndpoints.editions}?PageSize=1&States=ACTIVE&States=INACTIVE`,
            null,
            "GET"
        );
        expect(result.data).toEqual([{ id: "edition-0" }, { id: "edition-1" }]);
    });

    it("does not report an incomplete list as success when a later page fails", async () => {
        server.use(
            http.get(editionsUrl, ({ request }) => {
                const page = Number(new URL(request.url).searchParams.get("PageNumber"));
                return page === 0
                    ? HttpResponse.json({
                          data: [{ id: "edition-0" }],
                          pagination: { pageNumber: 0, pageSize: 1, totalNumber: 2 },
                      })
                    : new HttpResponse(null, { status: 500 });
            })
        );
        const result = await apiListRequestResult(
            `${apiEndpoints.editions}?PageSize=1`,
            null,
            "GET"
        );
        expect(result).toMatchObject({ data: null, status: 500 });
    });

    it("retains custom filters while collecting all pages of a larger list", async () => {
        const requestedPages: number[] = [];
        server.use(
            http.get(editionsUrl, ({ request }) => {
                const url = new URL(request.url);
                requestedPages.push(Number(url.searchParams.get("PageNumber")));
                expect(url.searchParams.get("PageSize")).toBe("2");
                expect(url.searchParams.get("Search")).toBe("mock edition");
                expect(url.searchParams.getAll("States")).toEqual(["ACTIVE", "CLOSED"]);
                const page = Number(url.searchParams.get("PageNumber"));
                const data = page === 0 ? [{ id: "ed-1" }, { id: "ed-2" }] : [{ id: "ed-3" }];
                return HttpResponse.json({
                    data,
                    pagination: { pageNumber: page, pageSize: 2, totalNumber: 3 },
                });
            })
        );

        const result = await apiListRequestResult<{ id: string }>(
            `${apiEndpoints.editions}?PageSize=2&Search=mock+edition&States=ACTIVE&States=CLOSED`,
            null,
            "GET"
        );

        expect(result.data?.map(({ id }) => id)).toEqual(["ed-1", "ed-2", "ed-3"]);
        expect(requestedPages).toEqual([0, 1]);
    });

    it("returns true for a successful no-content write response", async () => {
        server.use(http.delete(editionsUrl, () => new HttpResponse(null, { status: 204 })));

        const result = await apiRequestResult<boolean>(apiEndpoints.editions, null, "DELETE");

        expect(result).toEqual({ data: true, status: 204 });
    });

    it("falls back to the HTTP status when an error response is not JSON", async () => {
        server.use(
            http.get(
                editionsUrl,
                () =>
                    new HttpResponse("upstream failure", {
                        status: 502,
                        headers: { "content-type": "text/plain" },
                    })
            )
        );

        const result = await apiRequestResult(apiEndpoints.editions, null, "GET");

        expect(result).toMatchObject({ data: null, status: 502, error: { message: "HTTP 502" } });
    });

    it("unwraps successful payloads through the convenience apiRequest helper", async () => {
        server.use(http.get(editionsUrl, () => HttpResponse.json({ data: [{ id: "ed-1" }] })));

        await expect(
            apiRequest<{ id: string }[]>(apiEndpoints.editions, null, "GET")
        ).resolves.toEqual([{ id: "ed-1" }]);
    });

    it("sends FormData through apiFormRequest without converting it to JSON", async () => {
        const formData = new FormData();
        formData.append("description", "Mock attachment");
        server.use(
            http.post(`${apiUrl}${apiEndpoints.publicFiles}`, async ({ request }) => {
                const received = await request.formData();
                expect(received.get("description")).toBe("Mock attachment");
                expect(request.headers.get("content-type")).toContain("multipart/form-data");
                return HttpResponse.json({ data: { id: "file-1" } });
            })
        );

        await expect(
            apiFormRequest<{ id: string }>(apiEndpoints.publicFiles, formData)
        ).resolves.toEqual({
            id: "file-1",
        });
    });

    it("uploads a file and adapts the returned asset metadata", async () => {
        const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
            HttpResponse.json({
                data: {
                    id: "uploaded-1",
                    name: "Mock upload",
                    path: "uploads/mock.pdf",
                    type: ".pdf",
                    description: "Mock description",
                    createdAt: "2026-01-01T00:00:00Z",
                    version: 1,
                },
            })
        );
        const file = new File(["mock pdf"], "mock.pdf", { type: "application/pdf" });

        const result = await uploadFile(
            file,
            "Mock upload",
            "ignored",
            undefined,
            " Mock description "
        );
        expect(result).toMatchObject({
            id: "uploaded-1",
            title: "Mock upload",
            filePath: "/api/koala/content/uploads/mock.pdf",
            description: "Mock description",
        });
        expect(fetchSpy).toHaveBeenCalledWith(
            `${apiUrl}${apiEndpoints.publicFiles}`,
            expect.objectContaining({ method: "POST", credentials: "include" })
        );
        const formData = fetchSpy.mock.calls[0]?.[1]?.body as FormData;
        expect(formData.get("Name")).toBe("Mock upload");
        expect(formData.get("Description")).toBe("Mock description");
        expect((formData.get("File") as File | null)?.name).toBe("mock.pdf");
    });

    it("clears a stale session and redirects when a file upload is unauthorized", async () => {
        localStorage.setItem("userId", "stale-user");
        localStorage.setItem("userRoles", JSON.stringify({ isAdmin: true }));
        window.history.replaceState({}, "", "/admin/files");
        const navigate = vi.fn();
        server.use(
            http.post(
                `${apiUrl}${apiEndpoints.publicFiles}`,
                () => new HttpResponse(null, { status: 401 })
            )
        );

        const result = await uploadFile(
            new File(["data"], "mock.png", { type: "image/png" }),
            "Mock image",
            "ignored",
            navigate
        );

        expect(result).toBeNull();
        expect(localStorage.getItem("userId")).toBeNull();
        expect(navigate).toHaveBeenCalledWith("/admin/login");
    });

    it("returns null when the multipart request fails at the network layer", async () => {
        server.use(http.post(`${apiUrl}${apiEndpoints.publicFiles}`, () => HttpResponse.error()));
        const formData = new FormData();

        await expect(apiFormRequest(apiEndpoints.publicFiles, formData)).resolves.toBeNull();
    });

    it("parses successful non-JSON responses without losing their text body", async () => {
        server.use(
            http.get(
                editionsUrl,
                () =>
                    new HttpResponse("mock health response", {
                        headers: { "content-type": "text/plain" },
                    })
            )
        );

        await expect(
            apiRequestResult(editionsUrl.replace(apiUrl, ""), null, "GET")
        ).resolves.toEqual({
            data: "mock health response",
            status: 200,
        });
    });
});
