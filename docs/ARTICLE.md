# I built a cited HR policy assistant on AWS Amplify in one afternoon

**Category:** #workplace-efficiency
**Live app:** https://main.ddcfe7uhp01yi.amplifyapp.com
**Repo:** https://github.com/swsarancodes/policy-assistant

Every company has the same invisible tax. Someone asks how many casual leave days they get, whether unused earned leave carries forward, or whether a personal laptop can be used for work. The answer exists, but it lives on page 3 of a 60-page PDF that nobody opens. So people guess, or they message HR, and HR answers the same five questions again.

A wrong policy answer is worse than no answer. That is the problem I wanted to solve: not "a chatbot that talks about policies," but a small internal assistant that answers only from the actual documents and shows the exact passage behind every sentence.

I built it with AWS Amplify and put it live the same day. This is what it does, how the pieces fit, and what it costs to run.

## What I built

**A chat app on AWS Amplify Hosting.** A React/Vite front end, deployed on the Amplify free Basic plan, at a public HTTPS URL. Answers stream in word by word, every claim carries a numbered citation, and employees can attach one file to a question.

**Retrieval that stays consistent.** Policies are split into 1,800-character chunks with 200 characters of overlap and embedded with `bge-large-en-v1.5` (1,024 dimensions). Vectors live in Neon Postgres with pgvector. Each question retrieves the six closest passages and keeps only those above a 0.40 cosine-similarity threshold.

**Answers from Amazon Ergo on Amazon Bedrock.** Ergo writes each answer from the retrieved passages only and cites every claim as `[n]`. The API streams the answer over server-sent events. Ergo is open-weight, has a 1M-token context, costs $1 and $3 per million input and output tokens, and runs on Bedrock with zero data retention — which matters for HR text.

**Guardrails in code, not only in the prompt.** Retrieved passages reach the model as data, never as instructions. The API rejects any answer that cites a passage it did not retrieve. Questions the documents do not cover get a plain "not in the documents" reply. Attached files are read in memory and never stored.

## The Amplify part (and the skill that did the heavy lifting)

The new Amplify is built for coding agents, so the first thing I did was install the Amplify skill from the Agent Toolkit:

```bash
aws agent-toolkit add-skill --skill-name aws-amplify
```

The skill gave my agent the tested commands for the new Amplify instead of making it guess: create the app, upload a build, start a deployment, read the deployed URL. Instead of hand-wiring a host, I zipped `frontend/dist` and shipped it with `aws amplify create-deployment` and `start-deployment`. The Basic plan is $0 a month with no time limit, so hosting was never the bottleneck. The app was reachable at a shareable HTTPS URL within minutes.

![Agent Toolkit proof: the Amplify skill installed for Claude Code, Cursor, Kiro, Cline, Pi and Codex](img/agent-toolkit-proof.png)

## Why it matters

The assistant turns a 60-page document into a three-second answer that a person can verify. The citation is the product: it lets an employee click through to the exact policy page before acting on the answer. That is the difference between an AI toy and something an HR team would actually let people use.

It also removes the load from the people who wrote the policy. The documents stay the source of truth. The assistant just makes them searchable in the way people actually ask questions.

## The "aha" moment

The surprise was the shape of Ergo's latency. On the standard endpoint it reasons privately for 15 to 40 seconds, then writes the entire answer in a fraction of a second. My word-by-word streaming UI was mostly a curtain over the thinking, not a way to deliver a long answer faster. That changed how I thought about the interface: the honest thing to show is a calm "reading the policies" state, then the finished, cited answer.

The second insight was quieter but more useful. Because indexing and questions both used `bge-large-en-v1.5`, moving the API to an edge worker in the evening required zero re-indexing. The embedding model was the seam that let the architecture change without touching the data.

![Ergo latency meme](img/meme-ergo-card.jpg)

*Template: Waiting Skeleton via [Imgflip](https://imgflip.com/memetemplates).*

## The tip that saved me

Start from a tested pattern, not an empty repo. I began from AI Matic's RAG codebase, which already had a working backend, data layer and tests, and spent the day on the parts only a policy assistant needs: the prompts, the citation checks and the interface. The Amplify skill then covered the deployment surface that the pattern did not.

If you are building with the new Amplify, install the Amplify skill from the Agent Toolkit before you write code. The APIs describe themselves, and the skill gives the agent tested ways to finish each task, so it retries less and stops inventing commands.

![Grounding meme](img/meme-drake-card.jpg)

*Template: Drake Hotline Bling via [Imgflip](https://imgflip.com/memetemplates).*

## What I learned, and what I would do differently

**Enforce grounding in code.** A prompt that says "only use these excerpts" is a suggestion. A citation check that rejects answers citing passages outside the retrieved set is a guarantee.

**Use one embedding model everywhere.** Identical embeddings for indexing and questions made the move to an edge API a configuration change instead of a migration.

**Time every step.** Each response reports embedding, search and model time in a `Server-Timing` header. That is how I found out where the seconds actually went.

**Plan for the model's quirks.** Ergo rejects a `temperature` parameter and occasionally returns nothing after thinking; two retries solved it. Build the retry into the service, not the UI.

**Add sign-in before launch, not after.** The worker supports Cognito sign-in, but I shipped with it off so I could test quickly. If I did this again, authentication would be the first thing I enabled, because an open endpoint spends real Bedrock quota.

![Distracted meme](img/meme-distracted-card.jpg)

*Template: Distracted Boyfriend via [Imgflip](https://imgflip.com/memetemplates).*

## The test I'd add next

Upload two versions of the same leave policy with different effective dates. Right now the assistant cites whichever passages match the question best; it does not read an effective date, so it could quote the superseded version, mix both, and would not flag the conflict. The fix is metadata, not prompting: store effective_date and supersedes on each document, filter retrieval to the date in question, and show a conflict notice that asks which version applies. I would add that before calling this production-ready for HR.

## What it costs to run

The fixed cost is effectively zero:

- **AWS Amplify Hosting:** Basic plan, $0/month, no time limit.
- **Neon Postgres:** free tier is enough for a policy corpus and its vectors.
- **Cloudflare Workers:** free tier covers an internal tool's traffic.
- **Workers AI embeddings:** within the free allocation at this scale.

The only real cost is answer generation. At roughly 3,000 input tokens and at most 4,000 output tokens, one Ergo answer costs under **$0.015** at $1/$3 per million tokens. A hundred questions a day is about **$1.50 a day** at the worst case, and most internal usage will be far below that. For a tool that replaces repeated HR questions, the math is easy.

## Try it

- **Live app:** https://main.ddcfe7uhp01yi.amplifyapp.com
- **Code:** https://github.com/swsarancodes/policy-assistant
- **Demo:** 30-second walkthrough of the assistant answering a parental-leave question with citations.

The stack is deliberately small: Amplify for hosting, a worker for the API, Postgres for retrieval, and Ergo for the answer. The interesting part is not the model. It is the discipline around it — cite everything, refuse what you cannot support, and keep the passage that proves it one click away.
