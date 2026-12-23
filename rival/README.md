# Rival Research

Compares 2 to 5 iPhone apps using live App Store reviews. Static files only: no server, build step or stored keys.

- `index.html` AI Arena shell, `studio.html` the comparison workspace
- `live.js` the routes the interface calls (reviews, AI analysis, PRD, evaluation, blind battles)
- `net.js` Apple's public feeds and the model providers (DeepSeek, Qwen, Gemini)
- `core.js` parsing and the evidence checks on model output
- `case.html` action camera case study

Sample sizes: up to 500 reviews per app and market (Apple's cap). The AI analysis reads up to 100 per app: the newest 60, which alone set the sentiment split, plus up to 40 older 1-2 star reviews (or the next newest).

After changing a script, raise `?v=` in every import and in the iframe address: browsers keep old copies for ten minutes.

Tests: `node --test rival/test/*.mjs`
