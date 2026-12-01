const yauzl = require("yauzl");
const { SaxesParser } = require("saxes");

const pdf = { extension: "pdf", mime: "application/pdf" };
const docx = {
    extension: "docx",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
};
const contentTypesNamespace = "http://schemas.openxmlformats.org/package/2006/content-types";
const relationshipsNamespace = "http://schemas.openxmlformats.org/package/2006/relationships";
const officeDocumentRelationships = new Set([
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument",
    "http://purl.oclc.org/ooxml/officeDocument/relationships/officeDocument"
]);
const wordNamespaces = [
    "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "http://purl.oclc.org/ooxml/wordprocessingml/main"
];
const wordDocumentContentType = `${docx.mime}.main+xml`;
const maxMetadataSize = 256 * 1024;
const maxDocumentXmlSize = 32 * 1024 * 1024;
const maxZipEntries = 4096;
const maxXmlDepth = 128;

function packagePath(value) {
    const path = decodeURIComponent(value || "").replace(/^\//, "");
    const parts = path.split("/");
    return !/[\\\x00-\x1F:?#]/.test(path) && parts.every(part => part && part !== "." && part !== "..")
        ? path
        : null;
}

function xmlEncoding(buffer) {
    if ((buffer[0] === 0xFE && buffer[1] === 0xFF) || (buffer[0] === 0 && buffer[1] === 0x3C)) {
        return "utf-16be";
    }
    if ((buffer[0] === 0xFF && buffer[1] === 0xFE) || (buffer[0] === 0x3C && buffer[1] === 0)) {
        return "utf-16le";
    }
    return "utf-8";
}

async function readXml(zip, entry, maxSize, root, namespaces, onChild, content) {
    if (!entry || entry.uncompressedSize > maxSize) {
        throw new Error("Missing or oversized DOCX XML part");
    }

    const parser = new SaxesParser({ xmlns: true });
    let depth = 0;
    let rootNamespace;
    parser.on("doctype", () => { throw new Error("Unexpected DOCX document type declaration"); });
    parser.on("opentag", tag => {
        depth += 1;
        if (depth > maxXmlDepth) {
            throw new Error("DOCX XML nesting is too deep");
        }
        if (depth === 1) {
            if (tag.local !== root || !namespaces.includes(tag.uri)) {
                throw new Error("Unexpected DOCX XML root");
            }
            rootNamespace = tag.uri;
        }
        if (depth === 2 && tag.uri === rootNamespace) {
            onChild(tag.local, tag.attributes);
        }
        if (content && tag.uri === rootNamespace) content.open(tag.local);
    });
    parser.on("closetag", tag => {
        if (content && tag.uri === rootNamespace) content.close(tag.local);
        depth -= 1;
    });
    if (content) parser.on("text", content.text);

    const stream = await zip.openReadStreamPromise(entry);
    let decoder;
    let bytesRead = 0;
    for await (const chunk of stream) {
        bytesRead += chunk.length;
        if (bytesRead > maxSize) {
            throw new Error("Oversized DOCX XML part");
        }
        decoder ??= new TextDecoder(xmlEncoding(chunk), { fatal: true });
        parser.write(decoder.decode(chunk, { stream: true }));
    }
    parser.write(decoder?.decode() || "").close();
}

async function readDocx(buffer, textLimit = 0) {
    const zip = await yauzl.fromBufferPromise(buffer, { autoClose: false, strictFileNames: true });
    try {
        if (zip.entryCount > maxZipEntries) {
            return null;
        }
        const entries = new Map();
        for await (const entry of zip.eachEntry()) {
            if (entries.has(entry.fileName)) {
                return null;
            }
            entries.set(entry.fileName, entry);
        }

        let documentPath;
        await readXml(zip, entries.get("_rels/.rels"), maxMetadataSize,
            "Relationships", [relationshipsNamespace], (tag, attributes) => {
                if (tag !== "Relationship" || !officeDocumentRelationships.has(attributes.Type?.value)) {
                    return;
                }
                if (documentPath || (attributes.TargetMode && attributes.TargetMode.value !== "Internal")) {
                    throw new Error("Ambiguous or external DOCX document relationship");
                }
                documentPath = packagePath(attributes.Target?.value);
                if (!documentPath) {
                    throw new Error("Invalid DOCX document path");
                }
            });
        if (!documentPath || !entries.has(documentPath)) {
            return null;
        }

        let hasWordContentType = false;
        await readXml(zip, entries.get("[Content_Types].xml"), maxMetadataSize,
            "Types", [contentTypesNamespace], (tag, attributes) => {
                if (tag === "Override" && packagePath(attributes.PartName?.value) === documentPath) {
                    hasWordContentType = attributes.ContentType?.value === wordDocumentContentType;
                }
            });
        if (!hasWordContentType) {
            return null;
        }

        let hasBody = false;
        let inText = false;
        let text = "";
        const add = value => { text += value.slice(0, textLimit - text.length); };
        const content = textLimit ? {
            open(tag) {
                if (tag === "t") inText = true;
                if (tag === "tab") add(" ");
                if (tag === "br" || tag === "cr") add("\n");
            },
            close(tag) {
                if (tag === "t") inText = false;
                if (tag === "p") add("\n");
            },
            text(value) { if (inText) add(value); }
        } : undefined;
        await readXml(zip, entries.get(documentPath), maxDocumentXmlSize,
            "document", wordNamespaces, tag => { hasBody ||= tag === "body"; }, content);
        return hasBody ? text.trim() : null;
    } finally {
        zip.close();
    }
}

module.exports = async (buffer) => {
    const header = buffer.toString("latin1", 0, 9);
    if (/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(header)) {
        const trailer = buffer.subarray(-1024).toString("latin1");
        return /%%EOF[\t\n\f\r ]*$/.test(trailer) ? pdf : null;
    }
    if (!header.startsWith("PK\x03\x04")) {
        return null;
    }

    try {
        return await readDocx(buffer) !== null ? docx : null;
    } catch {
        return null;
    }
};

module.exports.extractDocxText = readDocx;
