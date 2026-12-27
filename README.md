# CSV Data Audit

A React web app for consultants: drop in any CSV and get an honest first read before a client kickoff — what the data contains, what looks wrong, and what to ask the client.

The app runs **entirely in the browser**. No backend, no database, no deployment. The analysis engine is plain JavaScript. One optional LLM call, with your own API key, translates the findings into plain language for a non-technical client. Your rows never leave the browser: the model only receives the findings: column names, counts and a few example values (which can include a name, if the same name is typed in two different casings).

![The app's first read of the sample file: rows, columns and a list of problems](screenshot.png)

*The first read of the sample file in this repo, before any model is called.*

## How it works

1. **Upload** — you drop a CSV in the browser (PapaParse reads it).
2. **Analyze** — 7 generic checks run in pure JS, none of them written for a specific file:
   - Column completeness (missing values, including disguised blanks like `"n/a"`)
   - Mixed date formats (ISO, US, EU, epoch, month-name)
   - Temporal impossibilities (e.g. shipped before ordered)
   - Math reconciliation (does a "total" column match its factors?)
   - Duplicate rows and repeated record keys
   - Outliers (IQR)
   - Inconsistent casing of the same value
3. **Summarize** (optional) — one LLM call turns the findings into an executive summary, per-finding consequences with severity, and 5 kickoff questions.
4. **Present** — a sober, editorial assessment UI (no table dump), inspired by the anti-AI-slop "Hallmark" design system ([github.com/Nutlope/hallmark](https://github.com/Nutlope/hallmark)).

## Install & run

Requires **Node 20.19+ or 22.12+** (Vite 8 + React 19).

```bash
git clone https://github.com/Davidtar12/csv-data-audit.git
cd csv-data-audit
npm install
npm run dev
```

Open `http://localhost:5173` and upload `data/bike_workshop_sample.csv`, or any CSV of yours.

## The sample data

`data/bike_workshop_sample.csv` has 612 repair tickets from a bike workshop that does not exist. `node scripts/make-sample.mjs` writes it and prints the problems it plants. `node scripts/probe.mjs` prints what the engine finds:

| Problem | Planted | Found |
|---|---|---|
| Missing cells (24 of them written `n/a`) | 462 | 462 |
| Date styles in one column | 5 | 5 |
| Bikes returned before they were received | 17 | 17 |
| Totals that don't add up | 37 | 37 |
| Exact copies of a row | 12 | 12 |
| Repeated ticket ids | 16 | 16 |
| Hours typed as minutes | 6 | 6 |
| Columns with mixed casing | 2 | 2 |

The file was made for these checks, so the table shows that they work, not how they will do on your data. `exploration.ipynb` counts the same things in pandas, as a second opinion.

## Model credentials

You only need this for the summary. The app speaks the OpenAI-compatible protocol (`POST {base}/chat/completions`), which every major provider exposes. At the top of the page set:

- **API endpoint (Base URL)** — e.g. `https://openrouter.ai/api/v1`, `https://api.anthropic.com/v1`, `https://api.openai.com/v1`, `https://api.groq.com/openai/v1`, or a local Ollama server.
- **Model** — cheap ones are enough: `openai/gpt-4o-mini`, `anthropic/claude-haiku-5.5`, `deepseek/deepseek-chat-v3-0324`, `google/gemini-3.5-flash-lite`. Free: `openrouter/free`. All of them were on OpenRouter's list on 2026-12-27; browse the current one at [openrouter.ai/models](https://openrouter.ai/models). Avoid heavy reasoning models (`*-pro`, `*-reasoning`): they can spend all output tokens thinking and return empty content. The app gives them headroom and says so clearly if it happens.
- **API Key** — yours. It lives only in React state: it is never written to disk and only goes to the endpoint you set.

The provider must allow calls from a browser. Checked with CORS preflights on 2026-08-17: OpenRouter, Anthropic (with its official `anthropic-dangerous-direct-browser-access` header, sent automatically), OpenAI, Groq and Gemini all do.

The exact model you configure is the model that runs. If it fails, the app says why (rate limit, HTTP error, or invalid JSON); it never silently swaps providers.

## What doesn't work yet

- Three checks use column names as a hint. Totals need `total`, `amount`, `sum` or `revenue` in the name. Record keys must end in `id`. Two date columns are compared only if their names end the same way (`received_date` and `returned_date`).
- Slash dates are read as US (month/day) and dash dates as EU (day-month). The report does not warn you when a count depends on that choice.
- The math check picks the best matching formula among numeric columns: a product, with or without a discount. If a dataset uses another formula (e.g. a sum), rows may show as non-matching.
- The casing check catches `US`/`us` but not different spellings of the same value (`US`/`USA`/`U.S.`, `canceled`/`cancelled`). That would need normalization rules or an LLM pass per column; see NOTES.md.
- A 10-digit numeric column is treated as UNIX epoch seconds when detecting date columns. A column of 10-digit phone numbers or long IDs could be misread as dates if it also falls in a plausible year range. Mitigated by the ≥80% date-like threshold, but not eliminated.
- Free OpenRouter models are rate-limited during peak hours; a key with credits is more reliable.
- Claude works direct (through Anthropic's OpenAI-compatible endpoint) and via OpenRouter. The native `/v1/messages` protocol is not implemented, because the compatible endpoint covers it.

## Project structure

```
├── README.md
├── NOTES.md            # decisions, and where the AI got it wrong
├── exploration.ipynb   # the same checks in pandas, to compare the counts
├── src/
│   ├── components/     # FileUpload, SettingsPanel
│   └── lib/            # analysis.js (engine), llm.js (one call)
├── scripts/            # make-sample.mjs (writes the sample), probe.mjs (runs the engine on any CSV)
├── skill/              # SKILL.md — reusable CSV data-quality audit skill
└── data/               # bike_workshop_sample.csv, test_ventas.csv (a tiny one in Spanish)
```

## The skill

`skill/SKILL.md` is a reusable Claude skill with what this project had to correct more than once: checks tied to fixed column names, false positives from numeric parsers, and broken JSON from the model. See `skill/SKILL.md` for install instructions.

## License

[MIT](LICENSE)
