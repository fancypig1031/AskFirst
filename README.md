# AskFirst

**Better questions, better prompts.**

AskFirst turns a rough request into a usable prompt through a short, adaptive interview. Each answer updates the draft. Compare versions, edit the result, then run both the original and the revision against a model and inspect their actual outputs.

![AskFirst desktop workspace](docs/askfirst.png)

## Run locally

Use Node.js 24 or Node.js 22.18+ and npm. From the project root run

```sh
npm ci
npm run build
npm start
```

Open [AskFirst on localhost](http://127.0.0.1:4173). For hot reload, use `npm run dev`. The development server supports direct model connections. The optional same-origin relay is available with `npm start`.

Start with **Writing** or paste a task, choose a question budget and press **Optimize**. Use Ctrl/⌘ + Enter to submit and Ctrl/⌘ + K for a fresh prompt. Use the top-right controls to switch between English and Simplified Chinese or light and dark themes. Prompt language follows the original request with a Chinese/English heuristic.

## Choose an engine

The first launch uses **Offline mode**, a local rule engine for writing, programming, analysis, planning and general tasks. It needs no key. It recognizes a limited set of patterns, checks some common conflicts and builds a structured draft. For semantic clarification, generative rewriting and output evaluation, open **Settings** or the engine selector at the top left.

| Provider | Base URL | What to enter |
| --- | --- | --- |
| OpenAI | `https://api.openai.com/v1` | Your API key and an available chat model ID |
| Ollama | `http://localhost:11434/v1` | A chat model installed on the local server |
| OpenAI compatible | Your provider's API root, usually ending in `/v1` | Model ID and key if required |
| Same-origin relay | `/v1` under OpenAI compatible | See [deployment](docs/deployment.md) |

The client appends `/chat/completions`. Choose a model that accepts system messages and returns JSON when instructed. Click **Test connection** for a small chat request, then **Save settings**. A connection check only validates that the model can reply. Direct requests require browser CORS support.

The separate **Universal**, **GPT**, **Claude**, **Gemini** and **Llama** options select formatting conventions for the *destination* prompt. They use plain sections, Markdown headings, XML, context before task, and compact numbered instructions respectively. Switching formats makes no model call. It rebuilds from the brief and analysis. Manual edits remain accessible in **Compare**.

## Intent map

Open **Intent map** above the current question. The overview identifies the task and distinguishes the interpreted goal from evidence supplied by the user.

| Section | What you can do |
| --- | --- |
| Confirmed | Inspect the original text, quoted details, answers and explicit decisions. Use **Edit original** or **Review answers** to correct the source. |
| Assumptions | Review who suggested a default and why. Accept, customize, dismiss or reset it. **Accept all** applies only to pending suggestions. |
| Unknowns | Fill in known details directly, even after finishing. Leave uncertain fields blank. |
| Conflicts | Choose a priority or enter a compromise. Skipping a conflict leaves it visible in the map. |

**Apply changes** saves a new version and replans the remaining questions. Each applied batch counts as one intent update in the cost summary, uses no interview turns and makes one planning request when connected. Closing the map discards unapplied edits. Explicit decisions persist across ordinary answers until you clear or reset them. They enter the next analysis, prompt and evaluation rubric. Dismissed defaults are sent to the planner as exclusions, never as confirmed requirements. The original request stays intact, with clarifications taking precedence. Review the draft for any model paraphrases of unwanted defaults.

Try **Quick** with “Build a fully offline web app with real-time cloud sync.” Open **Why this question?** to see why connectivity outranks the technology choice. Skip it, then resolve it through **Intent map**. Compare the updated prompt with V1. The earlier version flags the conflict and the new one records your decision.

## How clarification works

1. Extract the task category, goal and constraints. The model considers missing details, implied requirements and contradictions using the original request and all prior answers.
2. Prioritize unresolved conflicts. Filter answered, skipped or confirmed fields, including common field aliases, and suppress near-duplicate questions. **Why this question?** shows the estimated value, its components, the threshold and the next candidate. Ties follow planner order.
3. Show one question at a time. Answer with one choice, several choices or free text. Skip unknowns. Each round generates a complete draft and reconsiders the remaining questions.
4. Stop when no question clears the threshold, after two consecutive skips, or when you finish early. A new conflict overrides the score and skip rules. **Ask one more** offers the top remaining question after a soft stop. The hard limits are **Quick** (1), **Standard** (3) and **Deep** (6), including skips. Review unresolved conflicts in the intent map at any time.
5. Copy, edit or compare the draft against the original or any two saved versions. Restoring an older text creates a new version. Later answers create a fresh draft from the interview.

Local rules cover common incompatible length, language, dependency, detail and connectivity requirements. A connected model may also flag semantic conflicts with two supporting quotes. Evidence matching checks that quotes occur in the input. It cannot prove their interpretation or rule out missed conflicts. Older sessions without structured metadata gain the new analysis on the next refinement.

### How the planner decides

The score is a heuristic, not a calibrated prediction of quality. It is computed locally after every analysis, without extra requests.

```text
value = max(0, information gain × task impact × ease − effort − overlap penalty)
threshold = mode base + turns + recent skip penalty + confirmed choice adjustment
```

- Gain and impact range from 1 to 5. Optional model answerability (1–5) is divided by 5. Otherwise ease defaults to 1 for single choice, 0.9 for multiple choice and 0.8 for free text. Effort costs are 1, 1.5 and 2 respectively.
- Overlap costs up to 8 points based on the largest Dice similarity to earlier questions, using English content words or adjacent Chinese character pairs. Similarity of 0.85 or above suppresses an ordinary candidate. Paraphrases may still get through and related questions can look alike.
- Quick, Standard and Deep start at 13, 8 and 4. Each turn adds 1, the most recent skip adds 2 for the next turn, and each confirmed intent choice adds 0.5 up to 2. A score equal to the threshold qualifies.
- Try **Analyze the market** offline in Standard mode. Choose **Public sources** to get a question about the time window. Including a year in the request removes that follow-up.

## Revise and resume

- Open **Review answers** to change a response or revisit a skipped question, including after completion. Updating an answer keeps earlier responses and replaces later follow-ups with a fresh analysis. The previous draft remains in **Compare**. Cancel or retry a failed request without changing the saved interview.
- **Resume questions** reopens an interview finished early when questions remain. Search **History** by original request, task category, answer or latest draft.
- Reload the same tab to recover the current request, selected options, unsubmitted text and unsaved prompt edits. This temporary workspace uses session storage. Reloading makes no model calls and never restores an API key. Opening another session replaces the temporary workspace. Shared devices and browser session restore may expose unfinished work.

See [worked examples](examples/README.md) for English and Chinese inputs.

## Test the value of a question

After answering, open **Question value** and select a question. The saved estimate describes the decision at the time it was asked. Earlier sessions may have no estimate. Skipped questions have no answer to test.

**Test answer** makes three requests to the configured model and can incur charges. Preview the inputs first. Both use the same template with the original request and current clarifications. The first omits the selected question and answer. The second includes them. Generated instructions, target formatting and manual edits are excluded to avoid carrying the answer into the baseline. The judge sees the full intent and both anonymous outputs in random order. Positive changes favor keeping the answer.

This measures a single comparison under the current context. Other answers may indirectly reveal the omitted detail, and sampling or grading may vary. Review both outputs alongside the scores. Each question keeps its latest successful result locally until an answer or intent update changes the interview. Opening the panel or browsing a saved result is free of model requests.

## Evaluate actual outputs

**Evaluate** defaults to the original request and the latest prompt. Choose any two versions in its selectors, or pick them in **Compare** and click **Evaluate pair**. Identical prompts cannot be run against each other.

1. Check both prompts and the selected engine. **Run evaluation** makes three model requests, which may incur charges. The first two execute the selected texts independently. The third presents their outputs to the judge in random order.
2. Both outputs are scored against the same original task and the **current** clarifications, even if the selected prompts predate your edits. The judge rates quality and intent match from 1 to 5 and explains its reasons. The signed differences show the right score minus the left score. Read both outputs before accepting the result. Sampling noise, self-preference and instructions inside the outputs can bias the judge.
3. Open **Intent and cost at evaluation** to see the actual rubric inputs and cumulative interaction cost at that time. Counts exclude cancelled and failed attempts. The evaluation token total includes both output requests and the judge, only when all three supply usage. Latency includes network overhead. These figures are not a billing estimate.
4. **Saved runs** reopens past results without a model call, including in offline mode. Each session keeps its ten latest successful runs, plus legacy per-version results. Older formats did not capture the date or interview context. A failed or cancelled rerun leaves previous results intact.
5. **Export Markdown** downloads the selected report locally. It contains the two prompts, outputs, scores, costs and available intent snapshot. Review it for sensitive content before sharing. API settings and credentials are excluded.

To compare a manual edit fairly, save it as a new version, then compare it with the preceding version using the same interview. If you change the answers, run both versions again together to use the new criteria.

## Data handling

- The browser retains the latest 50 sessions, drafts, evaluation results, preferences, endpoint and model ID in local storage. Remove a session through **History**. If storage fills, the interface warns that changes are in memory.
- The API key stays in page memory. Re-enter it after a reload. Never put keys in URLs or committed files. Use a trusted device and provider.
- Offline refinement runs in the browser. Connected refinement sends the request, dialogue and intent decisions to the configured endpoint. Evaluation also sends generated text to the model. A configured relay forwards requests, including the bearer token, to its fixed upstream.
- No accounts, analytics or cloud history. See [deployment and privacy notes](docs/deployment.md) before hosting for others.

## Development

```sh
npm run format:check
npm test
npm run build
npx playwright install chromium
npm run test:ui
```

Unit and HTTP integration tests use Node's test runner. The Playwright suite serves the production build on a temporary loopback port and tests the desktop and mobile flows with simulated model responses. Screenshots go to `output/playwright/`.

For an opt-in end-to-end check against a real model, set `MODEL_BASE_URL`, `MODEL_ID` and optionally `MODEL_API_KEY` in your shell, then run `node tests/live.mjs`. This sends a sample invitation task, prints actual results and can incur charges for four or five requests. CI never calls a paid provider.

| File | Responsibility |
| --- | --- |
| `src/engine.ts` | Local question generation and target formatting |
| `src/intent.ts`, `src/IntentPanel.tsx` | Evidence, decision management, conflicts and clarification explanations |
| `src/planner.ts` | Question scoring, duplicate handling and adaptive stops |
| `src/impact.ts`, `src/ValuePanel.tsx` | Controlled per-answer comparisons and question value |
| `src/models.ts` | Chat transport, planner response validation and blind evaluation |
| `src/reports.ts` | Saved runs, version selection, score differences and Markdown export |
| `src/session.ts`, `src/interview.ts` | Version history, answer revisions, interaction costs and browser storage |
| `src/main.tsx`, `src/ui.tsx`, `src/Review.tsx` | Workspace, clarification, settings and comparison |
| `server.mjs` | Production static server and optional fixed relay |

Contributions are welcome. Include a reproducible example, cover changes with tests and update both UI languages. Run `npm run format` before submitting.

## License

[MIT](LICENSE). Bundled third-party packages and fonts retain their own licenses.