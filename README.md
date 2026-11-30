# The Voice Construct

A local text-to-speech studio for long scripts and audiobooks. It uses React, TypeScript, Vite, and a Node.js server that runs Homebrew PTTS 0.8.0 with the Gradium Phonon-31M English Q8 model on the CPU.

## Run locally

Requires Node.js 24 and the existing PTTS executable at `/opt/homebrew/bin/ptts`. Set `PTTS_PATH` when using a different executable location.

```sh
cd ~/Desktop/the-voice-construct
npm install
npm run setup
