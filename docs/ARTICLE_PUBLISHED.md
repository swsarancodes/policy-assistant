Every company pays an invisible tax: employees asking the same policy questions, and the answers buried on page 3 of a 60-page PDF nobody opens. A wrong answer is worse than no answer. I built a small internal assistant that answers only from the real documents and shows the passage behind every sentence. It went live the same day on AWS Amplify.

## What I built

- A React chat app on AWS Amplify Hosting's free Basic plan, with streaming answers, numbered citations, and one optional attachment per question.
- Retrieval over policy PDFs split into 1,800-character chunks and embedded with bge-large-en-v1.5 (1,024 dimensions) in Neon Postgres with pgvector.
- Answers from Amazon Ergo on Bedrock, grounded in the six closest passages above a 0.40 similarity threshold.
- Guardrails in code: passages are data, never instructions; answers that cite a passage we did not retrieve are rejected; uncovered questions get "not in the documents".

## The Amplify part

The new Amplify is built for coding agents, so I installed the Amplify skill from the Agent Toolkit first:

> aws agent-toolkit add-skill --skill-name aws-amplify

The skill gave my agent tested commands for the new Amplify instead of guesses: create the app, upload a build, start a deployment, read the URL. I zipped frontend/dist and shipped it with aws amplify create-deployment and start-deployment. The Basic plan is $0 a month with no time limit, so hosting was never the bottleneck.

## Why it matters

The citation is the product. It turns a 60-page document into a three-second answer an employee can verify before acting on it. That is the difference between an AI toy and something an HR team would actually let people use.

![Distracted boyfriend meme: me choosing to ask the policy assistant instead of reading the 60-page policy PDF.](https://prod-assets.cosmic.aws.dev/a/3N3BleECPEwb2LjnSS7cBZ5Ures/meme.webp "Distracted boyfriend meme")

Template: Distracted Boyfriend via Imgflip.

## The aha moment

Ergo reasons privately for 15 to 40 seconds, then writes the whole answer in a fraction of a second. My word-by-word streaming UI was mostly a curtain over the thinking. The honest interface is a calm "reading the policies" state, then the finished, cited answer. A second insight: because indexing and questions use the same embedding model, moving the API to an edge worker needed zero re-indexing.

![Waiting skeleton meme: Ergo reasons privately for 40 seconds, then writes the whole answer in 0.4s.](https://prod-assets.cosmic.aws.dev/a/3N3BjJiRQam49n6KurD6kyujrFe/meme.webp "Ergo latency meme")

Template: Waiting Skeleton via Imgflip.

## The tip that saved me

Start from a tested pattern. I began from AI Matic's RAG codebase, which already had a backend, data layer and tests, and spent the day on prompts, citation checks and the interface. Install the Amplify skill before writing code: its self-describing APIs mean fewer retries and fewer invented commands.

## What I learned

- Enforce grounding in code. A prompt is a suggestion; a citation check is a guarantee.
- Use one embedding model everywhere, so the architecture can move without a migration.
- Time every step. A Server-Timing header showed where the seconds went.
- Add sign-in before launch. The worker supports Cognito, but I shipped with it off to test faster. That would be first next time.

![Drake meme: rejects grounding the model with a polite prompt, approves citation checks in code.](https://prod-assets.cosmic.aws.dev/a/3N3Bfjtaa3UqXUJUbbkzrXbW37S/meme.webp "Grounding meme")

Template: Drake Hotline Bling via Imgflip.

## The test I'd add next

Upload two versions of the same leave policy with different effective dates. Right now the assistant cites whichever passages match the question best; it does not read an effective date, so it could quote the superseded version, mix both, and would not flag the conflict. The fix is metadata, not prompting: store effective_date and supersedes on each document, filter retrieval to the date in question, and show a conflict notice that asks which version applies. I would add that before calling this production-ready for HR.

## What it costs

Amplify, Neon and Cloudflare Workers all fit free tiers at this scale, so fixed cost is $0. The only real cost is generation: about 3,000 input and up to 4,000 output tokens per answer, under $0.015 at $1/$3 per million tokens. A hundred questions a day is about $1.50 at worst.

## Try it

Live: https://main.ddcfe7uhp01yi.amplifyapp.com

Code: https://github.com/swsarancodes/policy-assistant

Demo: https://github.com/swsarancodes/policy-assistant/releases/download/demo/aimaticamplifyergo.exp.mp4

The interesting part is not the model. It is the discipline around it: cite everything, refuse what you cannot support, and keep the proof one click away.
