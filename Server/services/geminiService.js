const { Readable } = require("node:stream");
const { createInterface } = require("node:readline");

const MODEL = "gemini-3.1-flash-lite";

async function* streamGemini(question, systemPrompt, signal) {
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key) throw new Error("Set GEMINI_API_KEY in Server/.env.");

    const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:streamGenerateContent?alt=sse`,
        {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": key },
            body: JSON.stringify({
                systemInstruction: { parts: [{ text: systemPrompt }] },
                contents: [{ role: "user", parts: [{ text: question }] }],
                generationConfig: { maxOutputTokens: 8192 },
            }),
            signal: AbortSignal.any([signal, AbortSignal.timeout(90_000)]),
        }
    );

    if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 402) throw new Error("Gemini rejected this project's request (HTTP 402). Check its free-tier access in Google AI Studio.");
        if (response.status === 429) throw new Error("Gemini quota or rate limit reached. Check your project's Gemini quota or try again later.");
        if ([400, 401, 403].includes(response.status)) {
            throw new Error(`Gemini rejected the request (HTTP ${response.status}). Check the API key and project access.`);
        }
        throw new Error(`Gemini is unavailable (HTTP ${response.status}). Try again later.`);
    }

    const input = Readable.fromWeb(response.body);
    const lines = createInterface({ input, crlfDelay: Infinity });
    let data = [];
    let finished = false;

    try {
        for await (const line of lines) {
            if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
            if (line !== "" || !data.length) continue;

            const event = JSON.parse(data.join("\n"));
            data = [];
            const candidate = event.candidates?.[0];
            if (event.error || event.promptFeedback?.blockReason ||
                (candidate?.finishReason && candidate.finishReason !== "STOP")) {
                throw new Error("Gemini could not complete the synthesis. Try rephrasing the question.");
            }
            for (const part of candidate?.content?.parts ?? []) {
                if (part.text && !part.thought) yield part.text;
            }
            if (candidate?.finishReason === "STOP") finished = true;
        }
        if (!finished) throw new Error("Gemini closed the response before finishing. Please try again.");
    } finally {
        lines.close();
        input.destroy();
    }
}

module.exports = { streamGemini };
