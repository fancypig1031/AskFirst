# Deployment

## Node.js

Install Node.js 24 and run the following commands from the repository root.

```sh
npm ci
npm run build
npm start
```

The production process needs only Node.js, `server.mjs` and the built `dist/` directory. It binds to `127.0.0.1:4173` by default. Set `HOST` and `PORT` to change the listener. Use HTTPS when serving to another device. Clipboard access requires a secure browser context.

## Static host

Upload the contents of `dist/` to the root of an HTTPS site. No database or server-side rendering is required. Only direct provider connections are available unless the host also supplies a reverse proxy. The browser must be able to reach the provider. It must allow the app origin, POST, Content-Type and Authorization in its CORS policy.

## Docker

```sh
docker build -t askfirst .
docker run --rm -p 127.0.0.1:4173:4173 askfirst
```

Visit [the local app](http://127.0.0.1:4173). The image runs the production server as the Node user. To connect the relay to a host model on Docker Desktop, add `-e MODEL_BASE_URL=http://host.docker.internal:11434/v1` before the image name. The model server must be reachable from the container. Docker networking varies by host.

## Local models and the optional relay

For direct Ollama access, start a local chat model, for example with `ollama run qwen3:8b`. Select Ollama in Settings and enter the exact installed model ID. Direct requests use the browser's localhost. Use a model with enough context for the planner instructions and, during scoring, both responses.

If the endpoint rejects direct browser requests, the Node server can relay chat requests to one operator-configured upstream. For PowerShell, run

```powershell
$env:MODEL_BASE_URL = "http://127.0.0.1:11434/v1"
npm start
```

On Linux or macOS, run

```sh
MODEL_BASE_URL=http://127.0.0.1:11434/v1 npm start
```

In Settings choose **OpenAI compatible**, enter **/v1** as the base URL, supply a model ID, then test and save. The server forwards JSON POST requests for `/v1/chat/completions` to the fixed upstream and passes along the user's Authorization header if present. It rejects request bodies over 2 MB. The request timeout is 120 seconds. The relay is disabled when `MODEL_BASE_URL` is unset. The live-test key variable is never used by the server.

Keep the relay on a trusted network. It has no built-in user authentication or rate limit. Anyone able to call it may use the upstream model. Before exposing it to others, put access controls, TLS, request limits and rate limits in front of the server. Only configure upstreams you trust with prompts, outputs and credentials. Use HTTPS for remote upstreams and exclude sensitive data from proxy logs.

## Troubleshooting

- **HTTP 401** — Re-enter the API key after a reload or URL change.
- **HTTP 404** — Check that the base URL ends at the API root. Do not append the chat path yourself. For relative URLs use the production relay, not Vite.
- **Cannot reach model** — Check the server address, CORS and browser local-network permissions. Direct HTTP connections are limited to loopback addresses. Use the relay when necessary.
- **Unexpected model response** — Choose a model that reliably follows JSON instructions. Check context limits for long inputs. Retry with a shorter example. The application retains the previous successful draft on failure.
- **Storage full** — Copy important drafts first. Delete old history to free browser storage. A browser reset removes all sessions.
