# Ironwake campaign: plan for the first piece

Written 2026-12-24 from it2's design document and answers: co-op from the start; you keep your design and pay part of the cost when a ship is lost; big builds only in port; survival mode stays; research starts you with basic parts, weapons and rounds; free build stays separate; cargo is real; players can own a port; land and air vehicles use the same building system.

Nothing here is built yet. Numbers are starting points, to be tuned by playing.

## What the first piece is

One region of sea, about 12 by 12 km. You start at a home island with a small boat, take contracts, bring back materials, research better parts, beat pirates, and buy your own port. Alone or with up to 4 players in one campaign.

Free build, single battles and survival stay as they are, with every part unlocked.

## 1. Co-op

- **The server runs the world.** The ship physics already runs without graphics, so the server can run the same code. Players send their steering, aim and fire; the server sends back where everything is. Nobody's computer is the host, so a campaign doesn't end when one player leaves.
- **Measured on this PC, Ironwake 1.11:** a battle of 12 ships takes 4.3 ms of the 16.7 ms there are per step, with a worst step of 15 ms. 2 against 2 takes 1.0 ms. So 4 players and about 8 enemies fighting at once fits. Ships with nobody near run a cheap version (a point that follows its route).
- **Its own program on the game server**, apart from Goblin Fields and the colony game, so trouble in one can't stop the others.
- Steering and aiming show at once on your own screen; the server corrects you if it disagrees. Tests run through the public address at a normal 80 ms.
- Join a campaign with a code. Shared by the team: money, port storage, research, contracts. Each player has their own ships and designs, and can lend a ship to a teammate.
- Up to 4 players at first. More once it has been measured with real players.
- Alone: the same program can run inside the browser, so the campaign also works offline.

## 2. The world

- Home island with a port, 1 trading island, 1 pirate island, 4 to 6 wreck sites, 3 kinds of deposits. The islands are solid ground in the shape code, so wheels can use them later.
- Your sensors matter: wrecks and ships show on the map only when found.
- Fog of the unknown on the map until you have been there; the team shares it.

## 3. Cargo and resources

- **Steel, Machinery, Chemicals.** Steel for hull and armour, machinery for engines, guns and computers, chemicals for shells and fuel.
- New block: **cargo hold**. Cargo has real weight: a loaded ship sits lower and is slower. Shoot the hold and cargo is lost.
- In port, cargo goes into one shared storage. From there it is just a number.
- Sources: wrecks, beaten ships, buying at the trading island, contract pay.

## 4. Contracts

Three open at a time at each port; new ones appear as you finish them.

| Contract | What you do | Pays |
| --- | --- | --- |
| Salvage | Find a wreck, load the cargo, bring it home | Part of the cargo, money |
| Delivery | Carry goods between ports before a time limit | Money |
| Bounty | Find and beat a named pirate ship | Money, research points, salvage |

## 5. Research

You start able to build: timber, light alloy, hull steel and their slopes; the basic engine parts; firing piece, normal barrel, autoloader, magazine, small ring; guns up to 80 mm; armour piercing and high explosive rounds; lookouts.

Research points come from bounties, wrecks and first finds. First tree, 5 branches of 3 steps:

- **Hull:** heavy armour, bigger ships, better pumps
- **Engines:** turbocharging, bigger crankcases, big propellers
- **Guns:** 200 mm and medium ring, rotary guns and drives, 400 mm and large ring
- **Shells:** HEAT and fuzes, darts and squash head, fire and EMP fillings
- **Sensors:** radar, computers and locking on, fire control settings

Parts you haven't researched show greyed out, with what unlocks them. Each step opens a new choice instead of a bigger number, and a small timber boat stays the cheapest way to scout and carry. Better pumps, bigger crankcases and big propellers are new parts.

## 6. Ports

- **Home port:** build, repair, refuel, load ammunition, store, take contracts.
- **At sea:** only repairs, from materials you carry.
- **Your own port:** buy a site on one of 3 islands (money and steel). It starts as a pier with storage and repairs, then takes a shipyard, a gun battery made of your own gun designs, and a fuel depot. Pirates can raid it, but never while nobody in the campaign is playing.

## 7. Losing a ship

- The design is always kept. A new one costs 40% of its value; the wreck stays where it sank, and salvaging it gives back up to half of the rest.
- You can never be stuck: a basic timber boat is always free.
- Teammates can tow or salvage your wreck.

## 8. Later: land and air

Same blocks, same guns, same damage. What has to be added:

- **Land:** wheels, tracks, suspension, and the ground pushing back on them. Ground is needed for the islands anyway.
- **Air:** propellers and jets that push air, wings and control surfaces, lift and drag from the shape, and an autopilot that keeps a blocky plane flyable.
- Land first, because it needs the least new physics. Then hover, then planes.

## Order of work

Each step is playable, tested, and shown to it2 before the next.

1. **Co-op battles.** The server program, join codes, 2 to 4 players in one battle with the ships we have now. This is the riskiest part, so it comes first.
2. **World and cargo.** Islands, ports, wrecks, the map, cargo holds, saving the campaign.
3. **Contracts and money.** The three kinds, pirates that sail about, the trading island.
4. **Research.** The starting parts, the tree, greyed-out parts.
5. **Your own port**, raids, and losing and salvaging ships.
6. A round of play-testing and tuning. Then land vehicles.

## Things to watch

- The physics uses random numbers and is not the same on every computer. That is fine here, because only the server's version counts.
- Ships can have thousands of blocks. A design is sent once when a ship appears; after that only changes and lost blocks are sent.
- Old ship codes must keep working.
- Campaign saves live on the server, are backed up, and can be exported.

## Changes from it2 (2026-12-24, second round)

- Step 1 covers co-op battles and co-op survival mode, not only the campaign.
- Besides pirates there is an **enemy faction** with its own ports and fleets. Defeating it in the end wins the campaign.
- Research costs **time and materials**, not only points.
- No always-on world: a game is an instance that exists while someone plays it. It opens when a player starts it and closes when the last one leaves. Campaign progress is saved.
- it2 said "Start on step 1".

## Step 3 as built (1.62, 2026-12-29)

Rules in `js/trade.js` (no graphics), the window in `js/tradeview.js`. Tests: `tests/trade.cjs`, `tests/trade-page.cjs`.

- Money is **crowns**. A new campaign starts with 300. The team shares crowns, research points and contracts. Research points are only counted for now; step 4 spends them.
- Every port (home, Trader's Rest, captured outposts) offers one contract of each kind. The team can run 3 at once.
- **Salvage:** the client gets 60% of the cargo, the ship keeps the rest. **Delivery:** crates take room in the hold and there is a time limit; losing the ship loses the crates. **Bounty:** a named pirate, paid as soon as it sinks.
- **Trader's Rest** buys and sells steel, machinery and chemicals, straight to and from the hold. It buys at about half its own price or less.
- **Pirates that sail about:** 3 bands, replaced 4 minutes after one is beaten. Stronger farther from home and as the team's ships get stronger. They stay away from home, Trader's Rest and captured outposts.
