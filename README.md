# The Voice Construct

A local text-to-speech studio for long scripts and audiobooks. It uses React, TypeScript, Vite, Tailwind CSS, and a Node.js server that runs PTTS 0.8.0 with Gradium's English 31M Q4K model on the CPU.

## Run locally

Requires Node.js 24. Setup downloads the PTTS 0.8.0 executable for your platform into `assets/bin/`. Set `PTTS_PATH` to use a different executable.

```sh
cd ~/Desktop/the-voice-construct
npm install
npm run setup
npm run build
npm start
```

Open [The Voice Construct](http://127.0.0.1:4173). The server binds to loopback. Set `PORT` to use another port.

Setup copies the pinned model and the available English voice files from the local Hugging Face cache. If a file is missing, setup downloads it into `assets/`. Setup also downloads the platform's PTTS 0.8.0 executable, verifies its checksum, and places it in `assets/bin/`. After setup, the server uses only those local files. The voice selector includes the checkpoint's default voice and 37 English catalog voices. Each voice has a human display name while synthesis continues to use its original voice ID. Use Preview to hear a short sample of the selected voice. Samples are generated locally on first use and cached in `assets/previews/`.

## Recordings

Paste up to 1,000,000 characters, choose a voice, and generate audio. The studio splits long scripts at paragraph and sentence boundaries when possible and joins the segments into one 24 kHz, 16-bit mono WAV. Progress counts finished segments. Generation speed is audio duration divided by generation time, so higher numbers mean faster synthesis.

Each completed recording is saved under `recordings/<id>/audio.wav` alongside its metadata. Its display title also becomes the suggested WAV download filename. Use Delete in the recordings list to remove a saved WAV and its metadata after confirmation. Cancelling generation discards the in-progress recording. The editor keeps its draft, title, voice selection, and theme in browser storage.

Use `npm run dev` to serve the frontend and backend during development.

## Deploy on a Linux VPS

This example uses a domain such as `studio.example.com` and Caddy as the HTTPS reverse proxy. Point the domain's DNS A record at the VPS and allow inbound TCP ports 80 and 443. Keep port 4173 private. The Node server stays bound to `127.0.0.1`.

1. Install Node.js 24. Setup downloads the PTTS 0.8.0 binary for the VPS architecture from the [PTTS 0.8.0 release](https://github.com/gradium-ai/xn-ptts/releases/tag/v0.8.0). On x86-64, its prebuilt binary requires glibc 2.35 or later and an x86-64-v3 CPU. Verify `assets/bin/ptts --version` on the VPS.
2. Copy this project to the VPS, including `assets/model/` and `assets/catalog/`. You can omit `node_modules/`, `dist/`, and local recordings. In the project directory on the VPS, run `npm ci` and `npm run build`. If you did not copy `assets/`, run `npm run setup` first to download the model and voices.
3. Start the server with `PUBLIC_ORIGIN=https://studio.example.com PTTS_PATH=/absolute/path/to/ptts npm start`. Replace the domain and executable path. Use a systemd service to keep this process running after logout and reboot. Set `WorkingDirectory` to the project path, `ExecStart` to the absolute path of `node server/index.js`, and include `PUBLIC_ORIGIN` and `PTTS_PATH` as environment variables. Run the service as a user that can write to `recordings/`.
4. Configure Caddy with the following Caddyfile, replacing the domain, username, and password hash. Create the hash with `caddy hash-password`. Install and run Caddy as a system service.

```caddyfile
studio.example.com {
    basic_auth {
        studio REPLACE_WITH_CADDY_PASSWORD_HASH
    }
    reverse_proxy 127.0.0.1:4173
}
```

Caddy obtains and renews the HTTPS certificate when the DNS record and ports are ready. The browser will ask for the configured username and password. Recordings remain on the VPS under `recordings/`, so include that directory in your VPS backups. The app allows one generation job at a time and stores recordings for every authorized visitor in one shared library.
