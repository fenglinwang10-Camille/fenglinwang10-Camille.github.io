# Rival Research

Compares 2 to 5 iPhone apps using live App Store reviews. Static files only: no server, build step or stored keys.

- `index.html` AI Arena shell, `studio.html` the comparison workspace
- `live.js` the routes the interface calls (reviews, AI analysis, PRD, evaluation, blind battles)
- `net.js` Apple's public feeds and the model providers (DeepSeek, Qwen, Gemini)
- `core.js` parsing and the evidence checks on model output
- `case.html` action camera case study

Tests: `node --test rival/test/*.mjs`
