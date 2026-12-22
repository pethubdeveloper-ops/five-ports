# Five Ports

A hidden-role party game for 5 to 10 players. Everyone plays on their own phone. A TV or laptop can show the shared map.

## Run it

Needs Node 18 or newer.

    npm install
    npm start

Then open http://localhost:5000. The port can be changed with the `PORT` environment variable.

`npm test` plays ten full games with simulated players and checks that no screen ever receives a secret it should not have.

## Free way 1: online with Render

1. Unzip this folder. Create a GitHub repository and upload everything inside the folder, so `package.json` is at the top level.
2. On render.com, create a new Web Service from that repository.
3. Settings: Runtime Node, Build Command `npm install`, Start Command `npm start`, Instance Type Free, Health Check Path `/health`. Pick the region closest to your players.
4. Open the onrender.com link about a minute before you play. A free app sleeps after 15 quiet minutes and needs about a minute to wake up.

While a room is open on any screen, the app sends a small message every 4 minutes so it does not fall asleep mid-game.

## Free way 2: on your own laptop

1. Install Node.js (LTS) from nodejs.org.
2. Windows: double-click `start-windows.bat`. Mac or Linux: run `npm install`, then `npm start`.
3. Open http://localhost:5000 on the laptop and create a room. Phones on the same Wi-Fi can scan the QR code.

If phones cannot connect, allow Node.js through the Windows firewall on private networks, and check that everyone is on the same Wi-Fi. Guest and public Wi-Fi often block phones from reaching a laptop.

## How it is built

| File | What it does |
|---|---|
| `game.js` | All rules and secrets. `view()` decides what each screen may know. |
| `server.js` | Web server, rooms, live connections, QR codes |
| `public/app.js` | Phone and big-screen interface |
| `public/style.css` | Look and layout |

## Good to know

- Roles, open votes and mission cards stay on the server. Loyal phones are never told who the spies are.
- If a phone locks, refreshes or loses signal, it returns to the same seat. The seat is remembered by that phone's browser.
- Rooms live in memory. Restarting, redeploying or a sleeping server ends games in progress. Empty rooms are removed after 3 hours.
- No accounts and no database. Only a nickname is asked for.
- Big screen: open the site on a TV or laptop, type the room code and choose "Show the map on a TV or laptop".

Fonts: Cabin and Libre Caslon Text, both under the SIL Open Font License (see `public/fonts`).
