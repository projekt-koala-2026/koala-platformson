import htmlToPdfmake from "html-to-pdfmake";
import pdfMake from "pdfmake/build/pdfmake";
import pdfFonts from "pdfmake/build/vfs_fonts";
import type { Content, TDocumentDefinitions } from "pdfmake/interfaces";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { resolveApiAssetUrl } from "./apiFetcher";
import { formatDate } from "./dateFormat";

pdfMake.addVirtualFileSystem(pdfFonts);

interface MarkdownPdfOptions {
    markdown: string;
    updatedAt?: string | null;
    draft?: boolean;
}

const documentUrl = (value?: string) => {
    if (!value) return undefined;
    try {
        return new URL(value, window.location.href).href;
    } catch {
        return undefined;
    }
};

export function markdownPdfDefinition({
    markdown,
    updatedAt,
    draft = false,
}: MarkdownPdfOptions): TDocumentDefinitions {
    const html = renderToStaticMarkup(
        <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
                img: ({ src, alt }) => {
                    const url = src ? documentUrl(resolveApiAssetUrl(src)) : undefined;
                    return url ? (
                        <img src={url} alt={alt ?? ""} loading="lazy" />
                    ) : (
                        <span>{alt}</span>
                    );
                },
                a: ({ href, children }) => <a href={documentUrl(href)}>{children}</a>,
                input: ({ checked }) => <span>{checked ? "[x] " : "[ ] "}</span>,
            }}
        >
            {markdown}
        </ReactMarkdown>
    );
    const converted = htmlToPdfmake(html, {
        window,
        imagesByReference: true,
        removeExtraBlanks: true,
        collapseMargins: true,
        defaultStyles: {
            h1: { fontSize: 19, bold: true, margin: [0, 14, 0, 8] },
            h2: { fontSize: 15, bold: true, margin: [0, 12, 0, 6] },
            h3: { fontSize: 12, bold: true, margin: [0, 10, 0, 5] },
            h4: { fontSize: 11, bold: true, margin: [0, 8, 0, 4] },
            p: { margin: [0, 0, 0, 8] },
            ul: { margin: [0, 0, 0, 8] },
            ol: { margin: [0, 0, 0, 8] },
            a: { color: "#155e75", decoration: "underline" },
        },
        customTag: ({ element, ret }) => {
            if (/^H[1-6]$/.test(element.nodeName)) ret.headlineLevel = Number(element.nodeName[1]);
            if (element.nodeName === "IMG") {
                ret.fit = [491, 300];
                delete ret.width;
                delete ret.height;
            }
            if (element.nodeName === "TABLE" && ret.table?.body?.length) {
                const columns = ret.table.body[0].reduce(
                    (count: number, cell: { colSpan?: number }) => count + (cell.colSpan ?? 1),
                    0
                );
                ret.table.widths = Array(columns).fill("*");
                ret.layout = "lightHorizontalLines";
                ret.fontSize = 9;
            }
            return ret;
        },
    });
    const date = updatedAt ? new Date(updatedAt) : null;
    const subtitle = draft
        ? "Wersja robocza - niezapisane zmiany"
        : date && Number.isFinite(date.getTime())
          ? `Ostatnia aktualizacja: ${formatDate(date)}`
          : "";
    return {
        pageSize: "A4",
        pageMargins: [52, 48, 52, 52],
        info: { title: "Regulamin konkursu KOALA", creator: "KOALA" },
        defaultStyle: { font: "Roboto", fontSize: 10.5, lineHeight: 1.25, color: "#111827" },
        content: [
            { text: "Regulamin konkursu KOALA", fontSize: 21, bold: true, margin: [0, 0, 0, 8] },
            ...(subtitle
                ? [
                      {
                          text: subtitle,
                          color: "#4b5563",
                          fontSize: 9,
                          margin: [0, 0, 0, 16],
                      } as Content,
                  ]
                : []),
            converted.content as Content,
        ],
        images: converted.images as TDocumentDefinitions["images"],
        footer: (page, pages) => ({
            text: `${page} / ${pages}`,
            alignment: "center",
            fontSize: 9,
            color: "#6b7280",
            margin: [0, 16, 0, 0],
        }),
        pageBreakBefore: (node, queries) =>
            Boolean(
                node.headlineLevel &&
                queries.getFollowingNodesOnPage().length === 0 &&
                queries.getNodesOnNextPage().length > 0
            ),
    };
}

export async function downloadMarkdownPdf(options: MarkdownPdfOptions) {
    await pdfMake
        .createPdf(markdownPdfDefinition(options))
        .download(options.draft ? "regulamin-koala-wersja-robocza.pdf" : "regulamin-koala.pdf");
}
