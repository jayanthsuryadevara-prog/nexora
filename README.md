# Nexora AI

An all-in-one AI workspace: chat, writing, summarization, code assistance, idea generation, translation, and AI image creation.

## Deploy on Render
1. In Render, choose **New → Blueprint** and connect this repository.
2. Render reads `render.yaml`; add your OpenAI API key when prompted for `OPENAI_API_KEY`.
3. Deploy. The service health endpoint is `/api/health`.

## Run locally
Install Node.js 18+, set `OPENAI_API_KEY` in your terminal (never in browser code or Git), then run `npm start` and open http://localhost:3000.

Optional: set `OPENAI_MODEL` (default `gpt-4.1-mini`). Image generation uses `gpt-image-1`.

## Security and costs
The API key stays server-side. Basic in-memory rate limiting is enabled; add authentication, persistent rate limiting, abuse monitoring, and spending limits before broad public use. OpenAI API usage incurs charges on your API account; access and billing depend on your account.
