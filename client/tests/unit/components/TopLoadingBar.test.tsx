import { screen } from "@testing-library/react";
import { expect, it } from "vitest";
import TopLoadingBar from "../../../src/components/TopLoadingBar";
import { LoadingProvider, useLoading } from "../../../src/contexts/LoadingContext";
import { renderWithRouter } from "../../helpers/renderWithRouter";

const LoadingControls = () => {
    const { startLoading, stopLoading } = useLoading();
    return (
        <>
            <button onClick={startLoading}>Start</button>
            <button onClick={stopLoading}>Stop</button>
        </>
    );
};

it("keeps the loading indicator present but hidden while there are no active requests", () => {
    renderWithRouter(
        <LoadingProvider>
            <TopLoadingBar />
        </LoadingProvider>
    );

    expect(screen.getByRole("progressbar", { hidden: true })).toHaveAttribute(
        "aria-hidden",
        "true"
    );
    expect(screen.getByRole("progressbar", { hidden: true })).toHaveAttribute("aria-valuenow", "0");
});

it("shows the current request progress and hides after requests finish", async () => {
    const { user } = renderWithRouter(
        <LoadingProvider>
            <TopLoadingBar />
            <LoadingControls />
        </LoadingProvider>
    );

    await user.click(screen.getByRole("button", { name: "Start" }));
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "15");
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
});
