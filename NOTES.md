# NOTES.md — Decisions and learnings

**Project:** CSV Data Audit
**Author:** David Tarazona

The app was first built against another practice file, which is not in this repo. The sample here is invented (`scripts/make-sample.mjs`).

## AI tools used and how

- **Kilo Code (VS Code) as tutor/guide**: started on `deepseek/deepseek-v4-flash-0731`; switched to `qwen3.8-max` mid-session when the flash model stalled on the CORS/LLM debugging. Guided, step-by-step development. I validated the logic of every check in Python first (Jupyter/pandas) and then translated that logic to browser JS. `exploration.ipynb` repeats those checks on the sample in this repo. The agent taught each piece before writing it — it did not paste code blindly.
- **Vision models at bottlenecks**: when the text model couldn't read a browser screenshot (image-input error) or the network panel was ambiguous, I switched to **Qwen3.8 Max** / **minimax-m3** (vision) to interpret the capture. Screenshot + vision model was the unlock whenever "the app doesn't look right but the code seems fine".
- **Runtime LLM (OpenRouter)**: exactly one call per analysis. Translates engine findings into business language + 5 kickoff questions. Provider is configurable (base URL + model + key) to work with OpenRouter, Groq, Ollama, or Claude.
- **PapaParse**: CSV parsing in the browser. **Tailwind v4**: UI.

## What worked well

1. **The engine is generic** — no check knows the column names of a particular file. The detectors infer from behavior: date columns (≥80% of values parseable, year 1900–2100), record keys (≥90% unique values), totals (best math formula found in the data). Three of them also use part of the column name as a hint; the README lists which.
2. **One-purpose LLM translation** — executive summary in plain language + business consequences + "ask the client" per finding + kickoff questions. An assessment, not a chatbot.
3. **Sober UI** — inspired by the anti-AI-slop "Hallmark" design skill ([github.com/Nutlope/hallmark](https://github.com/Nutlope/hallmark)): editorial, no gradients, severity colors, left-aligned text.

## Where the AI got it wrong and how I noticed

These are the real corrections now encoded in `skill/SKILL.md`:

1. **Date false positives.** The first detector flagged a quantity column and a satisfaction score as dates — `Date.parse("250")` reads a bare number as a *year*. I noticed by comparing against the pandas analysis: counts didn't match. Fix: validate year within 1900–2100 + deterministic per-format parser.
2. **Inflated duplicates.** The first check reported hundreds of "duplicates" where pandas found about twenty. A product code repeats legitimately (same product across many orders) and I treated it as a row key. I noticed because the number was absurdly high. Fix: only columns ≥90% unique qualify as keys.
3. **Broken JSON from LLMs.** Free models prepend preamble ("User Safety: safe") or narrate their reasoning before the JSON. I noticed via the parse error in the console. Fix: extract JSON from the first `{` to the last `}`, strict retry, shape validation.
4. **Free-model rate limits.** OpenRouter returned 429 repeatedly (free and with paid credits, during peak usage). First fix: an automatic fallback chain across free models. I later removed it (see "What I cut") and kept a configurable model field.

## Debugging the "slow" LLM call with a HAR file

The app seemed stuck on "Generating..." — it wasn't. The HAR export from the browser network panel showed the full story (this was the version with the fallback chain):

| Time | Status | Duration | What happened |
|---|---|---|---|
| 00:35:57 | 200 | 25.3s | First attempt (mimo-v2.5) — responded fine |
| 00:36:22 | 200 | 16.4s | Strict JSON retry (first response wasn't parseable) |
| 00:36:38 | 429 | 0.3s | Rate-limited |
| 00:36:39 | 200 | 17.7s | Fallback rotated and the fourth model responded |

Real elapsed time: ~60s, not infinite. Each attempt takes 16–25s because the LLM is slow, not the app — and the 204s are normal CORS preflights (68ms).

## Provider support, verified by CORS preflight

The app runs entirely in the browser, so the LLM provider must allow cross-origin requests. I verified this empirically with `curl -X OPTIONS` preflights (2026-08-17) instead of assuming: OpenRouter, Anthropic, OpenAI, Groq, and Gemini all return `Access-Control-Allow-Origin` for a browser origin. Anthropic additionally requires the official `anthropic-dangerous-direct-browser-access: true` header for direct browser calls — the app sends it automatically when the endpoint is `anthropic.com`.

## Independent review loop: one AI audits, another fixes

After the app worked end-to-end, I had **Claude Code (Sonnet 5)** audit the code as an independent reviewer, then implemented its findings with **qwen3.8-max**. Using one model to critique another's output caught things the building model was blind to:

1. **Blank cells read as 0.** `numericValues()` ran `Number("")`, which is `0` in JS, so an empty salary became a phantom zero that poisoned outliers and the math check. Fixed with a two-line guard (check `MISSING_MARKERS`, then guard the empty string).
2. **`npm run lint` failed.** An unused variable in the math check and a missing `{ cause: err }` on the network error. Both one-liners; lint is now clean.
3. **`scripts/probe.mjs` had my machine's path hardcoded and crashed when a CSV had no duplicates.** Now takes the CSV as an argument (defaults to `data/`) and guards empty duplicate results.
4. **The UI showed nothing until the LLM call succeeded** — if the model rate-limited, you saw no analysis. Added a "What the code found" section that renders the engine's raw findings immediately on upload, so the code analysis stands alone.
5. **Date parser missed month-first names.** `parseDateValue` only handled "24 Mar 2024" (day-first), silently dropping "Mar 24, 2024" (month-first) rows from the temporal comparison. Added a month-first pattern before the day-first one.
6. **Percent scale.** `numericValues` turned "5%" into the number 5, so `(1 - 5) = -4` in the discount math. Fixed with a generic always-true rule: a value containing `%` is divided by 100.

Building the invented sample caught one more: each month name counted as its own date format, so a column with 5 styles was reported as having 16. Month names now count as one.

**Known limitations (deliberately not fixed):**
- **Casing check catches case-fold duplicates only.** `detectCasingInconsistencies` groups by `.toLowerCase()`, so it catches `US`/`us` but not different spellings of the same value (`US`/`USA`/`U.S.`/`United States`, `canceled`/`cancelled`). That needs normalization rules or an LLM pass per column — a fuzzy-matching hack would risk false positives on real CSVs.
- **No fuzzy identity matching.** Detecting "same person, two customer IDs" requires matching across a non-key column (name/email), which produces false positives on any CSV with common names.
- **10-digit numbers can look like dates.** A 10-digit numeric column is treated as UNIX epoch seconds; a column of 10-digit phone numbers could be misread as dates.

## What I cut and why

- **Automatic provider fallback chain (removed).** I first built a chain that rotated to other free models when the configured one hit a rate limit (429). I removed it. Why: a fallback model aimed at a foreign endpoint is meaningless — an OpenRouter free model sent to Anthropic's URL is a different protocol entirely — and silently swapping the model is worse than failing loudly. You should see exactly which model ran and a precise reason when it fails, not magic. Now: one configured model, clear per-code error messages (429, HTTP status, or invalid JSON). Trade-off: less robustness during OpenRouter peak-hour rate limits, better transparency and honesty.
- **Native Anthropic protocol (`/v1/messages`)**: a second adapter would add nothing, because Anthropic's OpenAI-compatible endpoint already covers it.
- **LLM column-meaning detector** (interpreting cryptic column names): the LLM already does this implicitly when translating findings.
- **Data correction**: the app is an auditor, not a cleaner. A consultant must not correct data without client authorization.

## What I'd do next

1. Post-generation factual verifier: extract numbers/dates from the LLM's final text and compare against the engine (so the model can't invent figures).
2. Novelty gate: embeddings of recent reports to avoid repeated angles.
3. Explicit discount heuristics — the engine reports how many totals miss the best formula; I'd also test why (for example, a discount that was never applied).
4. Golden suite: 10–15 curated CSVs to measure per-check accuracy.
