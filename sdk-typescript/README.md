# kivviq (TypeScript / Node)

    npm install kivviq

```ts
import { Kivviq, wrapAnthropic } from "kivviq";
import Anthropic from "@anthropic-ai/sdk";

const kivviq = new Kivviq({ apiKey: process.env.KIVVIQ_API_KEY });
const claude = wrapAnthropic(new Anthropic());

const agent = kivviq.trace("support-agent", async (q: string) => {
  const r = await claude.messages.create({ model: "claude-sonnet-4-5", max_tokens: 512,
    messages: [{ role: "user", content: q }] });
  return r;
});
await agent("Where is order A1?");
```

Wrappers: `wrapAnthropic`, `wrapOpenAI`, `wrapGemini` (`@google/genai`).
Telemetry failures never throw. Provider errors are recorded and re-thrown.
Set `KIVVIQ_BACKEND_URL` to your deployed API.

Verified: 6 tests against a mock backend and fake clients. Not yet run against the
real provider SDKs or your live backend.
