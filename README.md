# Dixer

[Open Dixer](https://dixer.pages.dev/) · [Launch App](https://dixer.pages.dev/app) · [Download the single HTML file](https://github.com/ahpah-dev/Dixer/raw/main/Dixer.html)

Dixer is a **private, peer-to-peer chat app** for the browser — a free speech alternative to Discord. No servers store your messages. No algorithms decide what you can say. No corporate terms-of-service purges. Just you and your people, connected directly.

Join Dixer Commons, or use **+** to create a room with your own channels, bots, roles, and optional password. Share the room name with friends and send the password separately.

## Why Dixer?

| Feature | Dixer | Discord |
|---------|-------|---------|
| Message storage | Your browser only | Corporate servers |
| End-to-end encryption | ✓ Optional (password rooms) | ✗ Not available |
| Data mining & ads | ✓ None, ever | ✗ Extensive tracking |
| Censorship | ✓ Community-moderated | ✗ Corporate ToS enforcement |
| Custom bots per room | ✓ 25 bots, 50 triggers each | ✗ Limited, requires hosting |
| Account required | ✓ No email, no phone | ✗ Email required |
| Cost | ✓ Free forever | Free tier + Nitro upsells |
| Open source | ✓ The Unlicense | ✗ Proprietary |
| Works if the company disappears | ✓ Yes — P2P | ✗ No — server-dependent |

## Chat

- Hover over a message or tap it to reply or add an emoji. Click a reaction to add or remove your own. Select a quoted reply to jump to the original.
- Open **Direct Messages** or choose the message icon next to a member. Both people need to be online in the same room. You can send text, images, and reactions. *Delivered* means the recipient's browser acknowledged the message.
- Type `/` for built-in commands. Try `/roll 2d6`, `/coin`, `/choose red | blue`, `/8ball Will it rain?`, `/poll Meet when? | Friday | Saturday` or `/trivia`. Poll votes are visible to room participants. Trivia answers stay local.

## Profiles and roles

Select a name or avatar in chat, a DM or the member list to see a profile. Edit your **About me** in Settings. Your bio is shared with people in the current room. Your display name applies across rooms. **Last online** shows when this browser last saw someone connected to this room. It can be unknown if you only have their messages.

In a room you own, open **Room Settings → Roles**. Choose **Create role**, pick a color, set permissions and select members. You can also assign roles under **Manage roles** on a profile. Move roles up or down to set priority. The highest role determines the name color. You can group members separately in the member list.

Everyone starts with **@everyone** permissions. Other roles add permissions. For example, turn off **Send messages** for @everyone, then enable it for a Speaker role. Room permissions cover posts, attachments, reactions, polls and moderation. DMs are separate. Dixer Commons has no owner or custom roles.

The owner signs role changes. Moderators can delete posts or ban members below their highest role while the owner is connected to approve actions automatically. Rules rely on participating browsers running updated code. Refresh older tabs before using roles. These controls cannot prevent modified clients from retaining content.

## Make a bot

Dixer supports **8 bot types** with up to **25 bots per room** and **50 triggers per bot**:

| Bot Type | Description |
|----------|-------------|
| **DiceBot** | `!roll 2d6` · `!coin` · `!8ball` · `!choose a \| b` · `!help` |
| **Greeter** | Greets people the first time they show up |
| **HelperBot** | Custom trigger-reply pairs with template variables |
| **AutoMod** | Deletes messages containing blocked words |
| **QuizMaster** | Trivia games with up to 100 custom questions |
| **PollBot** | Instant polls with `!poll Question \| Option A \| Option B` |
| **WelcomeBot** | Rich welcome messages when someone joins |
| **UtilBot** | Utility commands: `!time`, `!members`, `!room`, `!ping` |

In a room you own, open **Bot Directory → Create bot** or **Room Settings → Bots**. Each bot can be customized with:

- **Name** (up to 32 characters)
- **Avatar color** (any hex color)
- **Command prefix** (`!`, `/`, `?`, `~`, etc.)
- **Channel scope** (all channels or a single channel)
- **Cooldown** (0–3600 seconds between responses)
- **Triggers and replies** (up to 50 per bot)

Template variables available in replies: `{user}`, `{channel}`, `{args}`, `{time}`, `{date}`, `{members}`, `{room}`.

For example, use `!play` with the reply `{user} picked {args} in #{channel} at {time}.` When Sam types `!play chess` in general, the bot replies "Sam picked chess in #general at 3:42 PM."

Room bots run while the owner has the room open. Room members receive the bot configuration, so never put secrets in it. Bots do not receive DMs.

## How data moves

- The static site loads [Trystero](https://github.com/dmotz/trystero) at runtime. Nostr relays and BitTorrent trackers help browsers find peers. STUN helps establish WebRTC connections. Signaling and network services can observe connection metadata. Direct connections can reveal network addresses to peers.
- Channel messages travel over WebRTC. Peers exchange recent signed history when joining. History availability and poll totals depend on which messages a device has received. Open rooms are public to anyone who joins. Password rooms also use a shared AES-GCM key derived from the room name and password.
- Direct messages use a separate targeted connection action. Each room visit generates a temporary P-256 ECDH key pair. Account signatures authenticate the key offers. HKDF derives an AES-GCM key for each pair of accounts. Compare account IDs through a trusted channel when identity matters. Display names alone do not prove identity.
- DMs have no offline queue. Their history stays in a separate IndexedDB store for the local account and room. It is excluded from room sync and JSON backups. The browser stores history in plaintext on the device. Use **Settings → Room and local data → Clear local history** to clear channel messages, DMs and remembered members on this device. Other participants keep their copies.
- The browser remembers up to 250 recent profiles and their last connection times per account and room. Last-seen times stay on this device. Role assignments are part of the room settings shared with members and included in backups.
- The browser stores the account key locally. An optional account password protects this key. Keep exported backups private because they include account data. A hosted web app depends on the code delivered by its host and runtime dependencies.

## Build and test

Use Node.js 22 or later and a POSIX shell, such as Git Bash on Windows. No package install is required. From the repository root, run

```sh
sh build.sh
node --test tests/*.test.mjs
```

The build checks the combined JavaScript module, writes `Dixer.html` from `src/`, and creates a `dist/` directory ready for static hosting:

```
dist/
├── index.html    ← Landing page
├── app.html      ← Dixer chat app
├── Dixer.html    ← Same as app.html (for direct download)
├── _headers      ← Security headers for Cloudflare Pages
└── _redirects    ← URL redirects
```

Open `Dixer.html` in a modern browser or serve it from localhost or HTTPS. An internet connection is needed to load Trystero and discover peers. To test messaging, open two different browser profiles and join a unique test room in both.

## Deploy to Cloudflare Pages

### Option A: Git-based deployment (recommended)

1. Push this repository to GitHub
2. Go to [Cloudflare Dashboard → Pages](https://dash.cloudflare.com/?to=/:account/pages)
3. Click **Create a project** → **Connect to Git**
4. Select the `Dixer` repository
5. Configure:
   - **Build command:** `sh build.sh`
   - **Build output directory:** `dist`
6. Click **Save and Deploy**
7. Set your custom domain to `dixer.pages.dev` in **Custom domains**

### Option B: Direct upload with Wrangler

```sh
# Install Wrangler
npm install -g wrangler

# Login to Cloudflare
wrangler login

# Build and deploy
sh deploy.sh dixer
```

### Option C: Manual upload

1. Run `sh build.sh`
2. Go to [Cloudflare Dashboard → Pages](https://dash.cloudflare.com/?to=/:account/pages)
3. Click **Create a project** → **Upload assets**
4. Drag the `dist/` folder
5. Set project name to `dixer`

Your site will be live at `https://dixer.pages.dev` with the landing page at `/` and the app at `/app`.

## License

Dixer is released under [The Unlicense](LICENSE). Third-party dependencies retain their own licenses.
