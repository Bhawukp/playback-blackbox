# Your own Black Box server

A small program on Cloudflare that stores reports and gives them back. You don't need to know backend work to run it: you copy
seven commands, once. It takes about ten minutes and costs nothing. No card is needed.

**What the words mean**

| Word | Meaning |
|---|---|
| Worker | A JavaScript file that Cloudflare runs whenever a request comes in. Ours is [src/index.js](./src/index.js) |
| D1 | A database. Think of one big table with a row for each report |
| Wrangler | Cloudflare's command line tool. It comes with this repo |
| Public key | Goes in your website's code. It can only **add** reports, so it's fine that everybody can see it |
| Admin key | For you only. It opens the inbox. The server stores only a fingerprint (hash) of it, so nobody can read it there |

## Set it up

You need [Node 24](https://nodejs.org), a copy of this repo with `npm install` done, and a free
[Cloudflare account](https://dash.cloudflare.com/sign-up). Run every command in this folder:

```bash
cd apps/server
```

**1. Sign in.** Your browser opens. Choose "Allow".

```bash
npx wrangler login
```

**2. Make the database.** If it offers to add the database to your config file, say **no**.

```bash
npx wrangler d1 create playback-blackbox
```

It prints a `database_id`. Open [wrangler.jsonc](./wrangler.jsonc) and put that id in place of `PUT-YOUR-DATABASE-ID-HERE`. The id isn't
a secret, so you can commit it.

**3. Make the tables.**

```bash
npm run migrate
```

**4. Put the server online.** The first time, Cloudflare asks you to choose a name for your `workers.dev` address.

```bash
npm run deploy
```

It prints your address, such as `https://playback-blackbox.your-name.workers.dev`. If it complains about `ratelimits`, delete that line from
`wrangler.jsonc` and run it again. The daily limits still protect you.

**5. Make your keys.**

```bash
npm run keys
```

It shows both keys **once**. Put the admin key in a password manager. Never commit it or send it to anyone.

**6. Check it.** Open your address with `/health` at the end. You should see `{"ok":true,"ready":true}`.

**7. Measure it** (optional). This stores 25 test reports, reads them and deletes them again.

```bash
npm run load -- https://YOUR-ADDRESS YOUR-PUBLIC-KEY YOUR-ADMIN-KEY
```

## Use it

In your app:

```js
const box = createBlackbox({ server: "https://YOUR-ADDRESS", key: "YOUR-PUBLIC-KEY" });
```

Then open `/inbox` on the website, and fill in your address and your **admin** key.

To make this repo's own test page (`/lab`, a Bug Zoo that isn't linked anywhere) send to your server, create `apps/web/.env.local` and start the website again. On Vercel, add the
same two as environment variables and deploy again.

```bash
NEXT_PUBLIC_BLACKBOX_SERVER=https://YOUR-ADDRESS
NEXT_PUBLIC_BLACKBOX_KEY=YOUR-PUBLIC-KEY
```

Never put the admin key there. Everything that starts with `NEXT_PUBLIC_` can be read by every visitor.

## Try it without an account

```bash
cp .dev.vars.example .dev.vars
npm run dev
```

The server now runs on your computer at `http://localhost:8787`, with a database in a local folder. The keys are in `.dev.vars.example`.

## Good to know

| | |
|---|---|
| Limits | 1 MB per report, 1,000 reports and 20 MB a day, 30 a minute from one address. Change them at the top of `src/index.js` |
| Deleting | Every night, reports older than 14 days are deleted. Change `KEEP_DAYS` in `wrangler.jsonc` and deploy again |
| Privacy | No IP addresses, cookies or names are stored. Cloudflare itself sees the IP address, as every host does |
| Links | Anyone who has the link to a report can read it. The link can't be guessed. Deleting the report ends it, but a browser that opened it may keep a copy for an hour |
| Somebody misuses the public key | They can only add junk, up to the daily limit. Run `npm run keys` again to replace both keys, and put the new public key in your app |
| Something is wrong | `npx wrangler tail` shows live what the server does |
| Several projects | Run one server for each: give it another `name` and another database |
