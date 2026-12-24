# Socratic: frontend

React 19, TypeScript, Vite and Tailwind CSS v4. What the product does and how to run all of it is in the [main README](../README.md).

```bash
npm install
npm run dev      # http://localhost:5173, sends /api to the backend on port 8006
npm test         # unit tests
npm run lint
npm run build    # type-check and production build in dist/
```

## Good to know

- **Pages** are listed in `src/App.tsx` and load on demand. Titles are in `src/router.tsx`.
- **The board** is in `src/components/board/` ([how it works](../docs/board.md)), the interactive visuals in `src/components/viz/` ([how they work](../docs/visualizations.md)).
- **Styles that bring font files** (the site font, KaTeX) are imported in `src/main.tsx`. Imported from `index.css`, the build loses the files and the fonts only fail in production.
- **KaTeX** stays on the version `rehype-katex` uses. With two versions, the stylesheet fits only one of them and powers and fractions come out the wrong size.
- **Content security policy.** Production builds only run scripts from the site itself and never `eval`. After adding a library, check the console in `npm run build && npm run preview`, not only in `npm run dev`.
- **`VITE_SITE_URL`** (optional, at build time) is the site's full address, for link previews.
- **`public/serve.json`** sets security and cache headers when `dist/` is served with `npx serve`.
