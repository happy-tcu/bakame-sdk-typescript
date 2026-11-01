# bakame

TypeScript / Node client for the Bakame AI public API.

```bash
npm install bakame
```

```ts
import { Bakame } from "bakame";

const bakame = new Bakame({ apiKey: process.env.BAKAME_API_KEY! });

const agent = await bakame.agents.create({
  name: "Kinyarwanda tutor",
  system_prompt: "You are a patient teacher.",
  first_message: "Muraho! Reka dutangire kwiga.",
  stt_language: "rw",
});

const conv = await bakame.conversations.start(agent.id);
const reply = await bakame.conversations.send(conv.conversation_id, "Hello");
console.log(reply.message);
```

Env fallback: `BAKAME_API_KEY`, `BAKAME_BASE_URL`.

Full REST surface at <https://api.bakame.online/docs>.
