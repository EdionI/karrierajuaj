const path = require("node:path");
const { extractDocxText } = require("./cvFileType");

const cvTextLimit = 12_000;

async function extractPdfText(buffer) {
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const pdfDirectory = path.dirname(require.resolve("pdfjs-dist/package.json"));
    const task = getDocument({
        data: Uint8Array.from(buffer),
        isEvalSupported: false,
        useSystemFonts: false,
        standardFontDataUrl: path.join(pdfDirectory, "standard_fonts").replaceAll("\\", "/") + "/",
        verbosity: 0
    });

    try {
        const document = await task.promise;
        let text = "";
        for (let index = 1; index <= Math.min(document.numPages, 25) && text.length < cvTextLimit; index += 1) {
            const page = await document.getPage(index);
            const { items } = await page.getTextContent();
            for (const item of items) {
                if (typeof item.str === "string") {
                    text += (item.str + (item.hasEOL ? "\n" : " ")).slice(0, cvTextLimit - text.length);
                }
                if (text.length >= cvTextLimit) break;
            }
            if (text.length < cvTextLimit) text += "\n";
            page.cleanup();
        }
        return text.trim();
    } finally {
        await task.destroy();
    }
}

async function extractCvText(buffer) {
    try {
        if (buffer.toString("latin1", 0, 5) === "%PDF-") return await extractPdfText(buffer);
        return await extractDocxText(buffer, cvTextLimit) || "";
    } catch {
        return "";
    }
}

module.exports = { cvTextLimit, extractCvText };
