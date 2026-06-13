# Relic Lens

Relic Lens is a camera-first web app for identifying, researching, roughly valuing and cataloguing antiques and collectables.

## Current capabilities

- Opens the rear camera directly on supported phones
- Sends each photograph to a protected server-side AI endpoint
- Produces a different structured report for each object
- Shows identification confidence, suspected date and origin
- Gives historical context, visual evidence and suggested checks
- Provides a broad UK value estimate and rarity category
- Saves photographs and reports to a searchable local collection

AI results are research leads, not authentication or formal appraisals. The initial valuation is based on the model's general knowledge rather than live auction records.

## Required accounts

1. A GitHub account to hold the app source
2. A Cloudflare account to host the website and server function
3. An OpenAI API account with billing enabled

ChatGPT subscriptions and OpenAI API billing are separate.

## Deploy the real AI version

The earlier Cloudflare Direct Upload project cannot compile a `functions` folder. Create a new Git-integrated Pages project for this release.

### 1. Put the source on GitHub

1. Create a new private GitHub repository named `relic-lens`.
2. Upload the contents of the release ZIP, preserving the `functions/api/analyse.js` folders.
3. Commit the uploaded files to the repository's default branch.

### 2. Connect Cloudflare Pages

1. In Cloudflare, open **Workers & Pages**.
2. Select **Create application** and connect to Git.
3. Choose the `relic-lens` repository.
4. Use no framework preset and leave the build command empty.
5. Set the build output directory to `.`.
6. Deploy the project.

### 3. Add the private OpenAI key

1. Create an API key at <https://platform.openai.com/api-keys>.
2. In the new Cloudflare Pages project, open **Settings > Variables and Secrets**.
3. Add a secret named exactly `OPENAI_API_KEY`.
4. Paste the API key as the value and save it.
5. Redeploy the latest deployment so the secret is available.

Never place the key in `app.js`, GitHub, the ZIP, or a message. Cloudflare stores it on the server.

### 4. Control spending

Set a monthly project budget and usage alerts in the OpenAI Platform before sharing the site. For a public release, also add Cloudflare rate limiting or user sign-in to prevent strangers from consuming the API allowance.

## Local development

Create a `.dev.vars` file containing:

```text
OPENAI_API_KEY=your_private_key
```

Then run the project with Wrangler:

```bash
npx wrangler pages dev .
```

Do not commit `.dev.vars`; it is already ignored.

## Architecture

- `index.html`, `styles.css`, `app.js`: installable mobile web interface
- `functions/api/analyse.js`: Cloudflare Pages server endpoint
- OpenAI Responses API: image understanding and structured report generation
- Browser local storage: private on-device collection for this version

## Next production stages

1. Add sold-price retrieval from licensed auction data
2. Add multiple photographs per object, including marks and damage
3. Add accounts and encrypted cloud collection backup
4. Add Cloudflare rate limiting and abuse monitoring
5. Add expert escalation for high-value or low-confidence finds
