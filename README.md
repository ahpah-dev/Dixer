# Dixer

[Open Dixer](https://dixer.pages.dev/) · [Download the single HTML file](https://github.com/ahpah-dev/Dixer/raw/main/Dixer.html)

Dixer is a peer-to-peer chat app for the browser. Join Dixer Commons, or use **+** to create a room with your own channels, bots, and optional password. Share the room name with friends and send the password separately.

## Chat

- Hover over a message or tap it to reply or add an emoji. Click a reaction to add or remove your own. Select a quoted reply to jump to the original.
- Open **Direct Messages** or choose the message icon next to a member. Both people need to be online in the same room. You can send text, images, and reactions. *Delivered* means the recipient's browser acknowledged the message.
- Type `/` for built-in commands. Try `/roll 2d6`, `/coin`, `/choose red | blue`, `/8ball Will it rain?`, `/poll Meet when? | Friday | Saturday` or `/trivia`. Poll votes are visible to room participants. Trivia answers stay local.

## Make a bot

In a room you own, open **Bot Directory → Create bot**. Choose all channels or a single channel, give the bot a name and add triggers. Each trigger can be a keyword, a phrase or a command beginning with `!` or `/`. The first matching rule replies.

For example, use `!play` with the reply `{user} picked {args} in #{channel}.` When Sam types `!play chess` in general, the bot replies “Sam picked chess in #general.”

Edit rules in the directory. Use **Room Settings** to disable or remove bots, configure welcome messages and set moderation rules. Room bots run while the owner has the room open. Room members receive the bot configuration, so never put secrets in it. Bots do not receive DMs.

## How data moves

- The static site loads [Trystero](https://github.com/dmotz/trystero) at runtime. Nostr relays and BitTorrent trackers help browsers find peers. STUN helps establish WebRTC connections. Signaling and network services can observe connection metadata. Direct connections can reveal network addresses to peers.
- Channel messages travel over WebRTC. Peers exchange recent signed history when joining. History availability and poll totals depend on which messages a device has received. Open rooms are public to anyone who joins. Password rooms also use a shared AES-GCM key derived from the room name and password.
- Direct messages use a separate targeted connection action. Each room visit generates a temporary P-256 ECDH key pair. Account signatures authenticate the key offers. HKDF derives an AES-GCM key for each pair of accounts. Compare account IDs through a trusted channel when identity matters. Display names alone do not prove identity.
- DMs have no offline queue. Their history stays in a separate IndexedDB store for the local account and room. It is excluded from room sync and JSON backups. The browser stores history in plaintext on the device. Use **Settings → Clear this room locally** to remove the local copies, including DMs. Other participants keep their copies.
- The browser stores the account key locally. An optional account password protects this key. Keep exported backups private because they include account data. A hosted web app depends on the code delivered by its host and runtime dependencies.

## Build and test

Use Node.js 22 or later and a POSIX shell, such as Git Bash on Windows. No package install is required. From the repository root, run

```sh
sh build.sh
node --test tests/*.test.mjs
```

The build checks the combined JavaScript module and writes `Dixer.html` from `src/`. Open that file in a modern browser or serve it from localhost or HTTPS. An internet connection is needed to load Trystero and discover peers. To test messaging, open two different browser profiles and join a unique test room in both.

For static hosting, copy only `Dixer.html` to the deployment directory as `index.html`.

## License

Dixer is released under [The Unlicense](LICENSE). Third-party dependencies retain their own licenses.
