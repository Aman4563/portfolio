# Portfolio

Portfolio of Aman Yadav, AI Research Engineer: real projects, real data.

Static site built with Astro, React islands and Tailwind. Fonts are self-hosted.

## Development

Requires Node 26 (see `.nvmrc`).

```sh
npm ci
npm run dev       # local dev server
npm run build     # static build into dist/
npm run verify    # check + build + unit tests (some read dist/) + e2e
npm run lhci      # Lighthouse mobile, 3 runs, median run asserted (local gate)
npm run linkcheck # every link in dist/, external ones included
npm run og        # rebuild, then screenshot /og into public/og.png
npm run galaxy -- --lumen ../lumen-ai-notes   # rebuild public/galaxy.json
```

`npm run galaxy` embeds every Lumen lecture, finresearch experiment and architecture section, and the README
sections of the other listed repos (model `Xenova/bge-small-en-v1.5`), projects them to 3D with seeded UMAP and
writes `public/galaxy.json`. Re-running it at the same commits gives the same file.

## License

MIT
