# Recipe Manager Web App Frontend

## Development

1.  Setup

        npm install

2.  Run

        npm run dev

    The dev server renders everything in the browser, as before.

## Server-side rendering

`npm run build` writes two bundles:

- `dist/client`: the browser app and the static files from `public/`.
- `dist/server`: `server.mjs`, a small Node server with no dependencies, and
  `entry-server.mjs`, the app bundled for rendering on the server.

The server renders each page with its data, so the first view needs no
loading round trips:

- It checks the visitor's gate cookie with the API.
- With the gate unlocked, it fetches the gallery listing or the recipe and
  renders it. The browser takes over that HTML (`src/index.jsx`).
- With the gate locked, it renders the gate page.
- On `/recipe/<id>` it always sets the page title and the `og:` link-preview
  tags from the public `recipe/preview/<id>` endpoint, which returns only the
  recipe's title and description.

Run the built server locally against a local API, serving `dist/client` too:

    npm run build
    API_INTERNAL=http://127.0.0.1:8000/ SERVE_STATIC=1 npm start

It listens on http://127.0.0.1:9082 (`HOST`, `PORT`). In production Caddy serves
`dist/client` and sends only page requests to this server.
