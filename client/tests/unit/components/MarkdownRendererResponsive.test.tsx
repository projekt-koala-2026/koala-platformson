import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import MarkdownRenderer from "../../../src/components/MarkdownRenderer";

it("wraps a wide mocked Markdown table in a horizontally scrollable responsive container", () => {
    const columns = Array.from({ length: 24 }, (_, index) => `Column ${index + 1}`);
    const row = columns.map((_, index) => `Mock value ${index + 1}`);
    const markdown = [
        `| ${columns.join(" | ")} |`,
        `| ${columns.map(() => "---").join(" | ")} |`,
        `| ${row.join(" | ")} |`,
    ].join("\n");

    const { container } = render(<MarkdownRenderer content={markdown} />);
    const table = screen.getByRole("table");
    const scrollContainer = table.parentElement!;

    expect(scrollContainer).toHaveClass("max-w-full", "overflow-x-auto");
    expect(screen.getAllByRole("columnheader")).toHaveLength(24);
    expect(screen.getByRole("cell", { name: "Mock value 24" })).toBeInTheDocument();
    expect(container.firstElementChild).toHaveClass("markdown-body");
});

it("keeps a large mocked image collection within the Markdown content width", () => {
    const markdown = Array.from(
        { length: 64 },
        (_, index) => `![Mock image ${index + 1}](/uploads/mock-image-${index + 1}.png)`
    ).join("\n\n");
    const { container } = render(<MarkdownRenderer content={markdown} />);

    const images = screen.getAllByRole("img", { name: /^Mock image/ });
    expect(images).toHaveLength(64);
    expect(images[0]).toHaveClass("max-w-full", "max-h-80", "object-contain");
    expect(images[images.length - 1]).toHaveAttribute(
        "src",
        "http://localhost:8080/uploads/mock-image-64.png"
    );
    expect(container.firstElementChild).toHaveClass("markdown-body");
});
