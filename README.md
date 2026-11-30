# The Voice Construct

A local text-to-speech studio for long scripts and audiobooks. It uses React, TypeScript, Vite, and a Node.js server that runs Homebrew PTTS 0.8.0 with the Gradium Phonon-31M English Q8 model on the CPU.

## Run locally

Requires Node.js 24 and the existing PTTS executable at `/opt/homebrew/bin/ptts`. Set `PTTS_PATH` when using a different executable location.

```sh
cd ~/Desktop/the-voice-construct
npm install
npm run setup
npm run build
npm start
```

Open [The Voice Construct](http://127.0.0.1:4173). The server binds to loopback. Set `PORT` to use another port.

Setup copies the pinned model and the available English voice files from the local Hugging Face cache. If a file is missing, setup downloads it into `assets/`. After setup, the server uses only those local files. The voice selector includes the checkpoint's default voice and 37 English catalog voices.

## Recordings

Paste up to 500,000 characters, choose a voice, and generate audio. The studio splits long scripts at paragraph and sentence boundaries when possible and joins the segments into one 24 kHz, 16-bit mono WAV. Progress counts finished segments. Real-time factor is generation time divided by audio duration.

