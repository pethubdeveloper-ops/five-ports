# Five Ports

A hidden-role party game for 5 to 20 players. Everyone plays on their own phone. A TV or laptop can show the shared map.

## Run it

Needs Node 18 or newer.

    npm install
    npm start

Then open http://localhost:5000. The port can be changed with the `PORT` environment variable.

`npm test` plays 86 full games with simulated players, six of them with players who never respond, and checks that no screen ever receives a secret it should not have.

## What the host can set

- **Game mode.** Simple (crew and pirates only), Navigator (the Navigator knows the pirates, and the Pirate Captain gets one strike at the end) Full crew (adds the Lookout and the Smuggler), Shadows (adds the Forger, a pirate the Navigator cannot see, and with 10 or more players the Stowaway, a pirate who works alone) or Custom (choose the special roles).
- **Spyglass.** After rounds 2, 3 and 4, its holder secretly sees if one player is Crew or Pirate, then that player holds it.
- **Ready.** Every player taps *I'm ready* in the lobby before the host can start.
- **Time for each step.** *Thrill* gives 5 minutes in rounds 1 and 2, 3 minutes in rounds 3 and 4, and 1 minute in round 5. The host can choose 1, 3 or 5 minutes for every round instead. The last minute has its own music. The game moves on as soon as everyone has answered. If time runs out, the crew is filled at random, a missing vote counts as Approve, and a missing mission card counts as Help.
- **Sound.** On every phone, or on one device only for playing in the same room.
- **Voice chat.** On or off. Players start with their mic off and turn it on themselves. It needs an https link (the internet version or `play-online`), and is off when sound plays on one device.

## Secret Word mode

A voice game for 4 to 10 players, chosen in the lobby's mode list. Everyone gets the same word, except the spies: 1 spy with 4 or 5 players, 2 with 6 to 8, and 3 with 9 or 10. Each player describes the word for up to a minute, and only the speaker is heard. The host chooses 1 to 5 turns for each player before the vote. Then there is a 5-minute discussion with a vote. This repeats until every spy is out. One spy is the Captain Spy, who gets one guess at the word after being voted out. A right guess wins for the spies. The words are in `word.js`, under `TOPICS`; add your own there.

## Late friends and forgotten taps

Friends who join after the start watch as spectators and play in the next game. When the game waits for somebody, everyone else sees who it is and can press **Notify**: that phone rings, vibrates where it can, and shows what to tap.

## If somebody loses connection

Players who are offline can be voted out by more than half of the players who are here. Their missing mission card counts as Help, they can still watch, and they are back in the next game. Players who are online cannot be voted out.

## Numbers for each group size

| Players | Pirates | Who sails, rounds 1 to 5 | Sabotages needed |
|---|---|---|---|
| 5 | 2 | 2, 3, 2, 3, 3 | 1, 1, 1, 1, 1 |
| 6 | 2 | 2, 3, 4, 3, 4 | 1, 1, 1, 1, 1 |
| 7 | 3 | 2, 3, 3, 4, 4 | 1, 1, 1, 2, 1 |
| 8 | 3 | 3, 4, 4, 5, 5 | 1, 1, 1, 2, 1 |
| 9 | 3 | 3, 4, 4, 5, 5 | 1, 1, 1, 2, 1 |
| 10 | 4 | 3, 4, 4, 5, 5 | 1, 1, 1, 2, 1 |
| 11 | 4 | 4, 5, 5, 6, 6 | 1, 1, 2, 2, 2 |
| 12 | 5 | 4, 5, 5, 6, 6 | 1, 1, 2, 2, 2 |
| 13 | 5 | 4, 5, 6, 6, 7 | 1, 1, 2, 2, 2 |
| 14 | 5 | 4, 5, 6, 7, 7 | 1, 1, 2, 2, 2 |
| 15 | 6 | 5, 6, 6, 7, 8 | 1, 2, 2, 3, 3 |
| 16 | 6 | 5, 6, 7, 8, 9 | 1, 2, 2, 3, 3 |
| 17 | 6 | 5, 6, 7, 8, 9 | 1, 2, 2, 3, 3 |
| 18 | 7 | 5, 6, 7, 8, 9 | 1, 2, 2, 3, 3 |
| 19 | 7 | 5, 6, 7, 8, 9 | 1, 2, 2, 3, 3 |
| 20 | 8 | 5, 6, 7, 8, 9 | 1, 2, 2, 3, 3 |

## Play in the same room (free)

1. Install Node.js (LTS) from nodejs.org.
2. Windows: double-click `start-windows.bat`. Mac or Linux: run `npm install`, then `npm start`.
3. Create a room. Phones on the same Wi-Fi can scan the QR code.

If phones cannot connect, allow Node.js through the Windows firewall on private networks. Guest and public Wi-Fi often block phones from reaching a laptop, so use the online way below instead.

## Play online for free (no account, no card)

1. Install Node.js (LTS) from nodejs.org.
2. Windows: double-click `play-online-windows.bat`. The first time, it installs Cloudflare Tunnel (`cloudflared`) with winget. Mac: run `brew install cloudflared`, `npm install`, then `npm run online`.
3. Send the `trycloudflare.com` link to your friends, or let them scan the QR code in the lobby.

If the browser shows Cloudflare error 1033, the laptop is not connected to Cloudflare yet. Wait a few seconds and refresh. If it stays, use a phone hotspot or turn off any VPN, then start again.

The link is new each time and works only while the laptop is on and the window is open. It is a free Cloudflare testing service with no uptime promise. If winget is missing, download `cloudflared` for Windows from Cloudflare's downloads page, rename it `cloudflared.exe` and put it in this folder.

## Publish it on the internet (free, works with the laptop off)

1. Install Node.js (LTS) from nodejs.org.
2. Windows: double-click `publish-to-internet-windows.bat`. Mac or Linux: run `npm install`, then `npm run publish-online`.
3. Your browser opens. Sign in to Cloudflare or create a free account, confirm your email, and press Allow.
4. If it asks for a workers.dev name, type a short one. Your link is `https://five-ports.YOURNAME.workers.dev` and it never changes.

This repository is connected to Cloudflare, so every commit to `main` is published to the live link by itself. To publish by hand instead, double-click `update-and-publish-windows.bat`. It downloads the newest version from GitHub and publishes it to the same link. Games in progress are kept, but publish between games to be safe.

It runs on the Cloudflare Workers free plan (`worker.js`, `wrangler.jsonc`). If the free daily limit is ever reached, the game stops until 00:00 UTC. The free plan does not charge for extra use.

## How it is built

| File | What it does |
|---|---|
| `game.js` | All rules and secrets. `view()` decides what each screen may know. |
| `rooms.js` | Rooms and messages, shared by both servers |
| `server.js` | The laptop server |
| `worker.js` | The Cloudflare server |
| `public/app.js` | Phone and big-screen interface |
| `public/scene.js` | The painted sea, the ship and its damage, the explosion and the story film |
| `public/sound.js` | Music, sound effects and volume |
| `public/voice.js`, `public/voice-worklet.js` | Voice chat: microphone, compression, playback. Voices pass through the server to the same room and are never stored |
| `public/style.css` | Look and layout |

## Good to know

- Roles, open votes and mission cards stay on the server. Crew phones are never told who the pirates are.
- If a phone locks, refreshes or loses signal, it returns to the same seat. The seat is remembered by that phone's browser.
- On the laptop, rooms live in memory, so restarting ends games in progress. On Cloudflare they are saved. Empty lobbies are removed after 20 minutes and empty games after 3 hours.
- No accounts and no database. Only a nickname is asked for.
- Big screen: open the site on a TV or laptop, type the room code and choose "Show the map on a TV or laptop".

Fonts: Cabin and Libre Caslon Text, both under the SIL Open Font License (see `public/fonts`).

Music: original tunes written for this game, played with the FluidR3 GM sound bank by Frank Wen (MIT License, see `public/sound/FluidR3-LICENSE.txt`).
