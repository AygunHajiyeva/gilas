# Gilas

A personal stylist web app: your own wardrobe, daily outfits for the weather and the event, and "On me" pictures.

- `site/`: the landing page (`index.html`) and the app (`app.html`), plain HTML, CSS and JavaScript. Netlify serves this folder and updates it on every push to `main`.
- `supabase/functions/try-on/`: the server function that makes the "On me" pictures. Its keys are secrets in Supabase, never in this repository.

To run it on your computer, open `site/` with Live Server.
