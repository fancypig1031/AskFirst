# Try AskFirst

## An adaptive writing task

Choose Offline mode, Standard and GPT. Paste the following request.

> Write a blog post about building a remote work culture.

1. Select **Beginners** when asked about readers.
2. Choose **Drive sign-ups** as the outcome.
3. Enter **Start a free trial** as the next action.

The third question follows from the sign-up goal. Repeat with **Explain a topic** to get a tone question instead. Open **Compare** to see what changed. Switch the destination to Claude to copy XML sections.

## Try the adaptive stop

Choose Offline mode and Standard. Paste this request.

> Write a formal email for users to promote tea. Include tax.

The remaining catch-all question scores 2.8 against a threshold of 8. AskFirst stops with a usable draft. Choose **Ask one more** to supply a detail anyway. On a new coding example, skip two questions in a row to try the pause after consecutive skips.

## Check one answer

In the writing example, open **Question value** and select the last answer. Expand **Preview both prompts** and check that only the second input includes “Start a free trial”. The other answers remain in both. If you connect a model and choose **Test answer**, inspect whether the call to action became more specific. The test sends three requests and may incur charges.

## Resolve a conflict in Chinese

Choose Quick and enter the following request.

> 写一篇介绍城市观鸟的文章，至少 900 字，不超过 500 字。

Pick the upper limit. The draft preserves the original request and adds the chosen constraint under the higher-priority requirements. A connected model can rewrite the instructions in more detail.

## Test output quality

Connect a model, choose Deep and paste this small self-contained example.

> Compare sign-ups and first-week activations for January (200, 84) and February (250, 90). Write a short update.

Supply the intended reader and any important constraints. Ask for activation rates and a distinction between observation and hypothesis. Open **Evaluate** and run the comparison. Inspect the actual numbers. Both counts increased, while activation fell from 42% to 36%, a decline of 6 percentage points. Check if the model avoids inventing a cause even when its score is high.
