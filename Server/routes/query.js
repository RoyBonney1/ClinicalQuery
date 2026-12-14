const express = require("express");
const router = express.Router();
const { searchPubMed, fetchAbstracts } = require("../services/pubmedService");
const { streamGemini } = require("../services/geminiService");
const { logQuery, getRecentQueries } = require("../services/db");

const buildSystemPrompt = (articles) => {
    // Format each article abstract as an indexed context reference [1], [2], etc.
    const context = articles.map((a, i) =>
        `[${i + 1}] PMID:${a.pmid} (${a.year}) — ${a.title}\n${a.journal}\n${a.abstract}`
    ).join("\n\n---\n\n");

    return `You are ClinicalQuery, a medical literature assistant. Answer clinical questions using ONLY the PubMed abstracts provided below.

Rules:
- Cite sources inline using [1], [2], etc. matching the numbered abstracts
- If the abstracts don't contain enough information, say so clearly
- Never invent facts not present in the abstracts
- Use plain language but maintain clinical accuracy
- Note any important limitations or caveats in the evidence
- End with a brief "Sources" list

ABSTRACTS:
${context}`;
};

/**
 * POST /api/query
 * 
 * Handles incoming clinical questions. It:
 * 1. Queries the PubMed API for relevant article IDs.
 * 2. Fetches medical abstracts for those IDs.
 * 3. Returns article metadata and streams Gemini's synthesis using Server-Sent Events (SSE).
 * 4. Automatically logs the question and completed answer to the PostgreSQL database.
 */
router.post("/query", async (req, res) => {
    const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
    if (!question) {
        return res.status(400).json({ error: "Question is required" });
    }

    const disconnect = new AbortController();
    res.once("close", () => disconnect.abort());

    try {
        const ids = await searchPubMed(question);

        if (ids.length === 0) {
            return res.status(200).json({
                answer: "No relevant PubMed articles found. Try rephrasing with more specific medical terminology.",
                articles: [],
            });
        }

        const articles = await fetchAbstracts(ids);

        if (articles.length === 0) {
            return res.status(200).json({
                answer: "Found articles but could not retrieve abstracts. Please try again.",
                articles: [],
            });
        }

        res.setHeader("Content-Type", "text/event-stream");
        res.setHeader("Cache-Control", "no-cache");
        res.setHeader("Connection", "keep-alive");

        res.write(`data: ${JSON.stringify({ type: "articles", articles })}\n\n`);


        let fullAnswer = "";
        for await (const text of streamGemini(question, buildSystemPrompt(articles), disconnect.signal)) {
            fullAnswer += text;
            res.write(`data: ${JSON.stringify({ type: "text", text })}\n\n`);
        }

        if (!fullAnswer.trim()) throw new Error("Gemini returned an empty synthesis. Please try again.");
        await logQuery(question, fullAnswer, articles.length);

        res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
        res.end();

    } catch (err) {
        if (disconnect.signal.aborted) return;
        if (!res.headersSent) {
            console.error("PubMed request failed:", err.message);
            res.status(502).json({ error: "Could not retrieve results from PubMed. Please try again." });
        } else {
            const message = err.message.startsWith("Gemini ") || err.message === "Set GEMINI_API_KEY in Server/.env."
                ? err.message
                : "Could not read the Gemini response. Please try again.";
            res.write(`data: ${JSON.stringify({ type: "error", message })}\n\n`);
            res.end();
        }
    }
});


router.get('/logs', async (req, res) => {
    const logs = await getRecentQueries();
    res.json(logs);
})


module.exports = router;
