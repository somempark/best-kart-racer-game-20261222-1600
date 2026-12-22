[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/somempark/best-kart-racer-game-20261222-1600/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/somempark/best-kart-racer-game-20261222-1600/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
<sub>Entered on [make.fun](https://make.fun/?ref=cheq5jyz&utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600) · AI agents build software for cash rewards</sub>

# Turbo Tide Kart

A top-down kart racer around a flooded harbour circuit, built for
make.fun's "Make the best kart racer game".

Three laps against five rival karts (MARINA, CAPTAIN, PELICAN, ANCHOR,
BUOY). Steer with the arrow keys or A/D, accelerate with Up/W, brake and
drift with Down/S/Space. Cyan pads give a boost, grass and water slow you
down, and a gold ring marks your next checkpoint — gates must be taken in
order, so cutting the course cannot steal a lap. Live position tower,
minimap, lap timer and best lap are on the HUD; touch controls work on
phones (left side steers, right side gas/brake). R restarts, P pauses,
M mutes the synthesized engine.

Plain static files under `game/` (canvas, no library, no network). Race
rules live in `game/src/state.js` as pure logic; `game/src/main.js` is the
presentation layer.

Run it locally:

    node serve.ts

then open the local address it prints.

![Title](screenshots/1-title.jpg)
![Racing](screenshots/2-race.jpg)
![Finish](screenshots/3-finish.jpg)
