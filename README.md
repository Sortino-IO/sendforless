# sendforless

Independent comparison site for newsletter platforms. Static [Astro](https://astro.build) site. Not the official MailCheap website.

## Develop

```bash
npm install
npm run dev
```

```bash
npm run build
npm run preview
```

The build writes a static `dist/` directory and is meant to deploy on Vercel. Do not treat a local build as a production release.

## Affiliate code

Every MailCheap affiliate URL is built from `AFFILIATE_CODE` in `src/lib/site.ts`. The current value is `analyst`.

- Pricing: `https://mailcheap.ai/pricing?via=analyst`
- Home: `https://mailcheap.ai/?via=analyst`

Citation links to MailCheap help pages do not add the parameter.

## Prices

List prices are documented in `src/lib/pricing.ts` and on [How we compare prices](https://sendforless.com/how-we-compare/). MailCheap hosted plans live in `src/data/mailcheap-pricing.json`. A daily GitHub Action fetches `https://mailcheap.ai/pricing` and `https://mailcheap.ai/help/plans`, validates the parsed plans, and commits the file only when the check passes. If the check fails, the last known values stay live and the Action opens an issue. Mailchimp mid-tier amounts are placeholders. Kit Creator bands above the published $39 starting price are a slider capture and are labeled.

## Editorial address

The contact address is assembled in the browser from encoded parts. The built HTML, JSON-LD, and `llms.txt` do not contain the address or a `mailto:` link. Without JavaScript, readers see `office [at] sortino [dot] io`.

## Security headers

`vercel.json` sends these on every route:

- Content-Security-Policy, with inline scripts allow-listed by sha256. `npm run build` checks the hashes against `dist/`.
- `X-Frame-Options: DENY` and `frame-ancestors 'none'`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- `Strict-Transport-Security: max-age=63072000; includeSubDomains`
- `Cross-Origin-Opener-Policy: same-origin`

Style attributes stay on `'unsafe-inline'` because the calculator sets bar widths from script.
