const defaultModel = "gemini-3.5-flash-lite";

class GeminiError extends Error {
    constructor(code, message, status) {
        super(message);
        this.code = code;
        this.status = status;
    }
}

async function generateText(prompt, generationConfig, { timeoutMs = 30_000 } = {}) {
    if (typeof prompt !== "string" || !prompt.trim()) {
        throw new TypeError("Gemini requires a nonempty text prompt");
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
        throw new GeminiError("GEMINI_CONFIG", "Set GEMINI_API_KEY in BACK/.env to use Gemini");
    }

    const model = process.env.GEMINI_MODEL?.trim() || defaultModel;
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    let data;
    let response;
    try {
        response = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig }),
            redirect: "error",
            signal: AbortSignal.timeout(timeoutMs)
        });
        data = await response.json();
    } catch (error) {
        if (error.name === "TimeoutError") {
            throw new GeminiError("GEMINI_TIMEOUT", "Gemini request timed out");
        }
        if (!response) {
            throw new GeminiError("GEMINI_NETWORK", "Could not reach Gemini");
        }
        if (response.ok) {
            throw new GeminiError("GEMINI_INVALID", "Gemini returned an invalid response");
        }
    }

    if (!response.ok) {
        const status = data?.error?.status;
        const label = typeof status === "string" && /^[A-Z_]{1,40}$/.test(status) ? ` ${status}` : "";
        throw new GeminiError("GEMINI_HTTP", `Gemini request failed (HTTP ${response.status}${label})`, response.status);
    }

    const candidate = data?.candidates?.[0];
    if (candidate?.finishReason && candidate.finishReason !== "STOP") {
        throw new GeminiError("GEMINI_INCOMPLETE", "Gemini did not complete the text response");
    }

    const parts = candidate?.content?.parts;
    const text = Array.isArray(parts) ? parts
        .filter(part => part && part.thought !== true && typeof part.text === "string")
        .map(part => part.text)
        .join("") : "";
    if (!text.trim()) {
        throw new GeminiError("GEMINI_EMPTY", "Gemini returned no text");
    }
    return text;
}

async function generateJson(prompt, schema, options) {
    const result = await generateText(prompt, {
        responseMimeType: "application/json",
        responseJsonSchema: schema,
        maxOutputTokens: 5000
    }, options);
    try {
        return JSON.parse(result);
    } catch {
        throw new GeminiError("GEMINI_INVALID_JSON", "Gemini returned invalid JSON");
    }
}

if (require.main === module) {
    const path = require("node:path");
    require("dotenv").config({ path: path.join(__dirname, "..", ".env"), quiet: true });

    generateText("Reply with the single word OK.").then(() => {
        console.log("Gemini connection OK");
    }).catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    });
}

module.exports = { generateText, generateJson };
