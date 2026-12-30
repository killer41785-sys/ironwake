/* Ironwake simulation core. No graphics in here: it runs in the page and in plain Node.
   Units are metres, kilograms, seconds. One block is a 1 m cube. Ship forward is +z, up is +y, port is +x. */
(function (G) {
'use strict';
const IW = G.IW = G.IW || {};
const GRAV = 9.81, RHO = 1025, AIR = 1.22;

/* ---------- grid ---------- */
const GX = 61, GY = 40, GZ = 181, OX = 30, OZ = 90, NCELL = GX * GY * GZ;
const inGrid = (x, y, z) => x >= -OX && x <= OX && y >= 0 && y < GY && z >= -OZ && z <= OZ;
const cid = (x, y, z) => (x + OX) + y * GX + (z + OZ) * GX * GY;
// 0 forward, 1 port, 2 aft, 3 starboard, 4 up, 5 down
const DIRS = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
const UV = [[[1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 1, 0]], [[0, 0, 1], [0, 1, 0]], [[1, 0, 0], [0, 0, -1]], [[1, 0, 0], [0, 0, 1]]]; // a launcher's own right and up, for each way it can point
// a wedge is solid toward two neighbouring directions and sloped away from both
const WEDGES = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 5], [1, 5], [2, 5], [3, 5], [0, 4], [1, 4], [2, 4], [3, 4]];
const wedgeRot = (a, b) => WEDGES.findIndex(w => (w[0] === a && w[1] === b) || (w[0] === b && w[1] === a));

/* ---------- block catalogue ---------- */
const T = {};
const def = (id, key, name, cat, mass, armor, hp, cost, desc, o) => { T[id] = T[key] = Object.assign({ id, key, name, cat, mass, armor, hp, cost, desc, vol: 1, rots: 1 }, o); T[id].wall = T[id].vol > .3 || !!T[id].wedge; /* keeps the water out */ };
def(1, 'wood', 'Timber', 'Hull', 250, 15, 45, 2, 'Light and floats well. Stops very little.');
def(2, 'alloy', 'Light alloy', 'Hull', 300, 40, 75, 6, 'Good for fast boats and upper works.');
def(3, 'steel', 'Hull steel', 'Hull', 800, 100, 140, 10, 'A 100 mm plate. The standard hull block.');
def(4, 'armor', 'Heavy armour', 'Hull', 2400, 300, 400, 30, 'A 300 mm plate. Very heavy, so save it for belts and turrets.');
def(5, 'woodW', 'Timber slope', 'Hull', 125, 15, 30, 1, 'Half block with a sloped face.', { wedge: 1, vol: .5, rots: 12 });
def(6, 'alloyW', 'Alloy slope', 'Hull', 150, 40, 50, 3, 'Half block with a sloped face.', { wedge: 1, vol: .5, rots: 12 });
def(7, 'steelW', 'Steel slope', 'Hull', 400, 100, 95, 6, 'Slopes cut drag at the bow and make shells glance off.', { wedge: 1, vol: .5, rots: 12 });
def(8, 'armorW', 'Armour slope', 'Hull', 1200, 300, 280, 18, 'Sloped 300 mm plate. Shallow hits ricochet.', { wedge: 1, vol: .5, rots: 12 });
def(9, 'cork', 'Cork float', 'Hull', 120, 4, 25, 3, 'Keeps its buoyancy even after the hull is holed.');
def(78, 'rubber', 'Rubber block', 'Hull', 500, 8, 60, 12, 'Stops EMP. Put it all the way round your electronics. Keeps water out, but stops no shells.');
def(17, 'cabin', 'Deckhouse', 'Hull', 200, 20, 50, 3, 'Light superstructure with portholes.');
def(19, 'magaz', 'Ammo storage', 'Machinery', 3000, 20, 80, 60, 'Holds 3 tonnes of ammunition for every gun on the ship and tops up their racks. In survival it turns materials into ammunition. Detonates when destroyed.');
def(18, 'mast', 'Mast', 'Hull', 90, 5, 25, 1, 'Thin mast section. For looks.', { vol: 0, thin: 1 });

def(10, 'bridge', 'Command bridge', 'Machinery', 1500, 120, 800, 50, 'The ship is lost if every bridge is destroyed. Armour it.', { rots: 4 });
def(11, 'engine', 'Diesel engine', 'Machinery', 4000, 30, 120, 60, 'A whole 1 MW engine in one block, from older ships.', { old: 1 });
def(12, 'fuel', 'Fuel tank', 'Engine', 900, 15, 55, 12, 'One tank feeds 4 MW of engines and holds 3 tonnes of fuel. In survival engines burn it, and materials turn into more. Explodes when destroyed.');
def(13, 'funnel', 'Funnel', 'Engine', 400, 15, 60, 10, 'The end of an exhaust. Join it to exhaust pipes with nothing above it, and it clears 16 MW.');
def(14, 'prop', 'Electric propeller', 'Engine', 1500, 30, 110, 40, 'Turns up to 2.5 MW into thrust. Works anywhere under water, without a shaft. The arrow shows the push. Upright (press X) it raises or lowers the bow, if the ship has a manoeuvre computer.', { rots: 5, vol: .4 });
def(15, 'rudder', 'Rudder', 'Machinery', 800, 20, 80, 20, 'Steers using water flow, so it works best far aft and near a propeller.', { vol: .2, thin: 1 });
def(16, 'pump', 'Bilge pump', 'Machinery', 900, 15, 60, 20, 'Pumps 0.4 m³ of flood water a second while the engines run.');

def(20, 'breech', 'Firing piece', 'Guns', 1000, 60, 170, 80, 'The heart of a gun. Sets calibre, charge and shell. Put barrels in front of it. Takes up to 120 mm by itself. One breech block makes that 200 mm, and each one after adds 80 mm.', { rots: 4, gun: 1 });
def(21, 'barrel', 'Barrel', 'Guns', 60, 40, 130, 15, '1 m of barrel, up to 400 mm. Longer means faster, flatter, more accurate shells.', { gunBarrel: 1, max: 400, vol: 0, thin: 1, rots: 4 });
def(22, 'brake', 'Muzzle brake', 'Guns', 120, 40, 110, 25, 'Goes on the end of the barrel. Cuts recoil by 40%.', { gunBarrel: 1, vol: 0, thin: 1, rots: 4 });
def(23, 'loader', 'Autoloader', 'Guns', 1500, 20, 80, 50, 'Each one speeds up reloading. Big shells need several.', { gun: 1 });
def(24, 'ammo', 'Magazine', 'Guns', 4500, 20, 70, 30, 'Holds 4 tonnes of shells and powder. Detonates when destroyed.', { gun: 1 });
def(25, 'vent', 'Cooling vent', 'Guns', 500, 15, 60, 25, 'Sheds barrel heat. Works at 40% if no face is open to the air.', { gun: 1 });
def(26, 'recoil', 'Recoil buffer', 'Guns', 1200, 30, 110, 30, 'Absorbs kick so the gun stays on target between shots.', { gun: 1 });
def(27, 'fcs', 'Rangefinder', 'Guns', 800, 20, 60, 70, 'Tightens the gun it touches, and leads moving targets for the whole ship.', { gun: 1 });
def(28, 'ringS', 'Turret ring 3×3', 'Guns', 2000, 80, 220, 40, 'Everything resting on it within 3×3 turns with it. X and Z put it on a wall or under a deck.', { ring: 1 });
def(29, 'ringM', 'Turret ring 5×5', 'Guns', 5000, 120, 380, 90, 'Everything resting on it within 5×5 turns with it. X and Z put it on a wall or under a deck.', { ring: 2 });
def(30, 'ringL', 'Turret ring 7×7', 'Guns', 9000, 160, 650, 180, 'Everything resting on it within 7×7 turns with it. X and Z put it on a wall or under a deck.', { ring: 3 });
const BAR = { gunBarrel: 1, vol: 0, thin: 1, rots: 4 };
def(45, 'light', 'Light barrel', 'Guns', 30, 20, 70, 10, '1 m of thin barrel, up to 130 mm. Half the weight and cools faster, but it heats up faster and spreads more.', { ...BAR, max: 130, bore: .5 });
def(46, 'heavy', 'Heavy barrel', 'Guns', 120, 90, 300, 40, '1 m of thick barrel, up to 1,000 mm. Soaks up heat, kicks less and shoots straighter. Heavy, and slow to cool.', { ...BAR, max: 1000, bore: 1.7 });
def(47, 'jacket', 'Water-cooled barrel', 'Guns', 150, 25, 100, 30, '1 m of barrel in a water jacket, up to 300 mm. A whole barrel of it cools 3 times as fast.', { ...BAR, max: 300, bore: 1.3 });
def(48, 'evac', 'Barrel evacuator', 'Guns', 90, 35, 110, 35, 'Goes anywhere in the barrel. Pulls the gases out through the muzzle. Without one they blow back into the firing piece and slow the loading. Fires 8% faster and kicks 8% less.', { ...BAR, max: 1000 });
def(49, 'boost', 'Muzzle booster', 'Guns', 110, 40, 110, 40, 'Goes on the end of the barrel instead of a brake. Shells leave 8% faster, but the gun kicks 25% more.', { ...BAR, max: 1000 });
def(50, 'rotary', 'Rotary drum', 'Guns', 700, 40, 150, 140, 'Put it between the firing piece and the barrels. Makes 2 to 8 turning barrels, 6 to start with: more barrels fire faster and stay cooler. Six give 5 times the rate of fire. Heavier, spreads a little more, and needs a moment to spin up.', { ...BAR, max: 1000 });
def(51, 'chamber', 'Breech block', 'Guns', 2500, 120, 260, 60, 'Every gun above 120 mm needs these. One gives 200 mm and each one after adds 80 mm, so 3 give 360 mm, 6 give 600 mm and 11 give 1,000 mm. A gun with more barrels needs more of them, but a rotary drum feeds up to 6 barrels without extra. Linked guns share them.', { gun: 1 });
def(52, 'drive', 'Loader drive', 'Guns', 1400, 20, 80, 70, 'A motor for the autoloaders. Each one makes them 40% faster. Needs an autoloader for every drive.', { gun: 1 });
def(53, 'motor', 'Turning motor', 'Guns', 1100, 25, 90, 45, 'The gun turns and raises 35% faster for each one, up to 3 times as fast. Good for heavy turrets.', { gun: 1 });
def(54, 'shop', 'Shell workshop', 'Machinery', 1800, 30, 110, 100, 'Lets every gun on the ship fire customized rounds. One is enough, and it can go anywhere. Without it guns load the nearest standard shell, and railguns solid slugs.');
/* Engines are put together from parts that touch each other, like guns */
const E = 'Engine';
def(39, 'crank', 'Crankcase', E, 3000, 40, 160, 30, 'The heart of an engine. Cylinders must touch it. Line several up for a longer engine.', { eng: 1 });
def(40, 'cyl', 'Cylinder', E, 1400, 25, 80, 20, 'Makes 0.67 MW when it touches a crankcase, has fuel from an injector and stays cool.', { eng: 1 });
def(41, 'inj', 'Fuel injector', E, 500, 15, 50, 15, 'Feeds 4 cylinders of its engine. Cylinders without one give half power and waste fuel. One, two or three for every cylinder give 35%, 60% or 80% more power, and burn 60%, 120% or 180% more fuel.', { eng: 1 });
def(42, 'turbo', 'Turbocharger', E, 800, 15, 50, 60, 'Gives 4 cylinders 50% more power from the same fuel, but they run hotter. One, two or three for every cylinder give 90%, 120% or 140% more power, and make a lot more heat.', { eng: 1 });
def(43, 'rad', 'Radiator', E, 1000, 15, 50, 20, 'Cools 4 cylinders. Works at 40% if no side is free. A hot engine loses power.', { eng: 1 });
def(44, 'pipe', 'Exhaust pipe', E, 300, 15, 60, 8, 'Start it at a cylinder or turbocharger and run it out of the ship. An open end outside clears 8 MW, a funnel on it 16 MW. Cylinders and turbochargers that touch pass their exhaust on, so one pipe does for a whole row. It goes through decks without leaking. It bends by itself to meet other pipes; press R to set it straight one way.', { port: 1, rots: 4 });
def(55, 'elbow', 'Corner pipe', E, 300, 15, 60, 10, 'An exhaust pipe with a bend. It turns to meet the pipes around it; press R, X or Z to turn it yourself. Only its two openings carry exhaust.', { port: 1, rots: 12 });
def(56, 'tee', 'T pipe', E, 400, 15, 70, 12, 'An exhaust pipe with three openings: join two engines into one pipe, or split one pipe in two. Press R, X or Z to turn it. Every open end outside clears 8 MW.', { port: 1, rots: 12 });
def(198, 'cross', '4-way pipe', E, 500, 15, 80, 14, 'An exhaust pipe with four openings in a cross. Joins the pipes of four engines, or splits one pipe three ways. It turns to meet the pipes around it; press R, X or Z to turn it yourself. Every open end outside clears 8 MW.', { port: 1, rots: 3 });
def(73, 'hullpipe', 'Hull exhaust pipe', E, 900, 100, 140, 18, 'A full block of hull steel with an exhaust pipe through it. Exhaust gets out, water stays out: put it in the side of the hull or in a deck. It turns to meet the pipe behind it; press R, X or Z to turn it yourself. An open end above the water clears 8 MW.', { port: 1, rots: 3 });
/* Steam: fireboxes heat boilers, pipes carry the steam, and turbines or steam engines turn it into power. More power for the space and less fuel than diesels, but heavier and dearer */
const STEAM = { fire: 6, boil: 3, turb: 12, pist: 3, cond: 12, waste: .6, burn: .5, smoke: 2 / 3 }; // MW one firebox heats, one boiler makes, one turbine and one steam engine can use and one condenser cools; the share of the power that is left without a condenser; fuel for a MW compared with a plain diesel, and how much exhaust it needs
def(235, 'fbox', 'Firebox', E, 2500, 40, 150, 85, 'Burns fuel to heat boilers. One heats 6 MW of steam, on half the fuel of a plain diesel. It must touch a boiler, and an exhaust pipe has to take its smoke out of the ship.', { stm: 1 });
def(236, 'boiler', 'Boiler', E, 3000, 30, 120, 75, 'Makes 3 MW of steam. It must touch a firebox or another hot boiler. Bursts when it is destroyed, so keep it behind armour.', { stm: 1 });
def(237, 'spipe', 'Steam pipe', E, 250, 15, 60, 6, 'Carries steam from a boiler to turbines, steam engines and condensers. It joins to everything steam it touches. Goes through decks without leaking.', { stm: 1 });
def(238, 'sturb', 'Steam turbine', E, 4000, 35, 140, 340, 'Turns up to 12 MW of steam into power. Put a shaft, transmission or generator on any side of it. Without a shaft it feeds the electric propellers.', { stm: 1 });
def(239, 'spist', 'Steam engine', E, 2000, 30, 130, 65, 'Pistons and a crankshaft. Turns up to 3 MW of steam into power. Weaker than a turbine but cheap, and it goes astern without a transmission.', { stm: 1 });
def(240, 'cond', 'Condenser', E, 2500, 20, 90, 95, 'Turns used steam back into water, for 12 MW of steam. Without enough of them a steam plant gives only 60% of its power.', { stm: 1 });
/* Shafts and electricity. A shaft joins what touches its two ends; a transmission and a generator join on every side */
def(57, 'shaft', 'Drive shaft', E, 350, 40, 120, 8, 'Carries engine power in a straight line. One end goes on a crankcase, turbine, steam engine, transmission or generator, the other on a shaft propeller. Press R, X or Z to turn it, also upright.', { rots: 5 });
def(58, 'gear', 'Transmission', E, 1800, 35, 130, 60, 'Joins shafts on every side, so power can turn a corner, climb or be shared. Lets shaft propellers go astern. Takes 4% of the power.');
def(59, 'gen', 'Generator', E, 2200, 25, 90, 70, 'Makes electricity from up to 3 MW of engine power. Put it on a crankcase, turbine, steam engine, shaft or transmission. It charges batteries, and gets what the shaft propellers leave over.');
def(60, 'batt', 'Battery', E, 2600, 15, 70, 60, 'Stores 150 MJ from the generators. Turns the electric propellers slowly when the engines or the fuel are gone. Burns when destroyed.');
def(61, 'screw', 'Shaft propeller', E, 2400, 40, 160, 70, 'Turns up to 5 MW into thrust, with 25% more push for the power than an electric one. Must be underwater, with a shaft, transmission or crankcase right in front of it. The arrow shows the push. Upright, with its shaft above it, it raises or lowers the bow, if the ship has a manoeuvre computer.', { rots: 5, vol: .4 });
/* Wheels, tracks and what carries them. r = the way the wheel sticks out of the vehicle. The ids after the long pieces (80 to 151) */
const L = 'Land';
def(156, 'susp', 'Suspension', L, 500, 40, 160, 30, 'Goes between the vehicle and a wheel, and lets it move up and down over bumps. Passes engine power through to the wheel. Press Inspect and click it to set stiffness, height and travel. R, X and Z turn it: the arm points at the wheel.', { rots: 4, vol: .3 });
def(152, 'wheelD', 'Drive wheel', L, 450, 25, 140, 25, 'Pushes the vehicle when engine power reaches it from its inner side: from a drive shaft, a transmission or a suspension. Has its own brake. Press Inspect and click it to change its size.', { rots: 4, vol: .2 });
def(153, 'wheelS', 'Steering wheel', L, 450, 25, 140, 25, 'Turns when you steer: put these at the front, at the back, or both. Also drives if engine power reaches it. Has its own brake.', { rots: 4, vol: .2 });
def(154, 'sprock', 'Track drive wheel', L, 700, 60, 200, 45, 'Turns a track. Put road wheels in line with it on the same side, then press Inspect and Make tracks. Needs engine power from its inner side. Has its own brake.', { rots: 4, vol: .3 });
def(155, 'roadw', 'Road wheel', L, 450, 40, 160, 20, 'Carries a track. Put a row of them in line with a track drive wheel, then press Inspect and Make tracks. More of them spread the weight, so the vehicle sinks in less.', { rots: 4, vol: .3 });
const AI = 'Aircraft';
def(157, 'wing', 'Wing', AI, 260, 20, 90, 14, 'One metre of wing. Put them side by side: a long wing lifts best. Z stands it upright, as a tail fin. Press Inspect and click it to set how deep it is from front to back, and its angle.', { rots: 2, vol: .2 });
def(158, 'flapw', 'Control flap', AI, 300, 20, 90, 22, 'A piece of wing that moves to steer. At the wing tips it rolls, on the tail it lifts the nose, and upright on the tail it turns.', { rots: 2, vol: .2 });
def(159, 'aprop', 'Aircraft propeller', AI, 350, 20, 100, 40, 'Pulls the aircraft along. Join the engine to its back with a drive shaft. Works only in the air.', { rots: 4, vol: .3 });
def(160, 'rotor', 'Main rotor', AI, 900, 30, 180, 90, 'Lifts a helicopter. Join the engine to its underside. The body wants to turn the other way, so add a tail rotor, or a second rotor that turns the other way.', { vol: .3 });
def(161, 'trotor', 'Tail rotor', AI, 250, 20, 80, 30, 'Keeps a helicopter from spinning under its rotor, and turns it. Needs engine power from its inner side.', { rots: 4, vol: .2 });
def(162, 'jet', 'Jet engine', AI, 1600, 30, 150, 140, 'Pushes without shafts or a propeller, and gets very fast. Needs a fuel tank.', { rots: 4 });
def(163, 'fassist', 'Flight assist computer', AI, 400, 20, 60, 90, 'Keeps an aircraft level when you let go, stops the wings from stalling, and holds a helicopter still in the air.');
def(246, 'gascell', 'Gas cell', AI, 100, 5, 60, 15, 'Lighter than air: each one carries 300 kg, and up to a quarter more or less as the pilot warms or cools the gas. Fill the envelope of an airship with them and hang the rest below. Rotors hold the height, aircraft propellers push it along. A cell that is shot through stops lifting.');
def(247, 'lsight', 'Laser sight', 'Guns', 300, 10, 40, 90, 'Bolt it to a gun. While you look through the scope a red mark shows where that gun\'s round will come down with the barrel as it points now, and how long it takes to get there.', { gun: 1 });
def(248, 'tacq', 'Target acquisition module', 'Guns', 900, 20, 60, 170, 'Bolt it to a gun. While you look through the scope a green ring shows where to put the crosshair to hit a moving target: it works out the distance, both ships\' speed and the flight of the round. Swing the crosshair onto the ring and fire.', { gun: 1 });
/* Missiles and torpedoes */
const M = 'Missiles';
def(62, 'launch', 'Launcher', M, 1200, 40, 150, 160, 'Fires missiles or torpedoes. Put launch tubes in front of it, in a straight line. Press R, X or Z to turn it, also straight up. Choose what it fires with the missile customizer.', { rots: 5, mis: 1 });
def(63, 'mtube', 'Launch tube', M, 350, 40, 120, 25, '1 m of tube, up to 8 in a row. Each one makes room for 2 sections of missile or torpedo.', { rots: 5, tube: 1 });
T[62].lau = { tube: 63, lo: 200, hi: 600 };
def(242, 'launch4', 'Small launcher', M, 1200, 40, 150, 180, 'Four small tubes in one block. Holds 4 small missiles (100 to 200 mm) and fires them quickly one after another, then reloads all four. Put small launch tubes in front of it. Racks give it many more spare missiles.', { rots: 5, mis: 1, lau: { tube: 243, lo: 100, hi: 200, four: 1 } });
def(243, 'mtube4', 'Small launch tubes', M, 350, 40, 120, 30, '1 m of four small tubes, up to 8 in a row in front of a small launcher. Each one makes room for 2 sections.', { rots: 5, tube: 1 });
def(244, 'launchB', 'Large launcher', M, 1500, 60, 220, 260, 'Fires one very big missile or torpedo (600 to 1200 mm). Each click places a full 2x2 square. Put large launch tubes in front of it. It reloads slowly, and losing any of its four blocks stops it.', { rots: 5, mis: 1, quad: 1, lau: { tube: 245, lo: 600, hi: 1200, big: 1 } });
def(245, 'mtubeB', 'Large launch tube', M, 450, 50, 160, 40, '1 m of large tube, up to 8 in a row in front of a large launcher. Each click places a full 2x2 square, and each metre makes room for 2 sections.', { rots: 5, tube: 1, quad: 1 });
def(64, 'mrack', 'Missile rack', M, 2200, 20, 70, 90, 'Spares for the launchers it touches, up to 3 tonnes of them, and faster loading. Ammo storage tops it up. Detonates when destroyed.', { mis: 1 });
def(164, 'bmount', 'Bomb mount', M, 180, 40, 120, 60, 'Goes under a wing or the hull and holds one bomb, missile or torpedo, up to 2.5 tonnes. Its cell below has to stay free. Choose what hangs on it with the bomb customizer.', { rots: 4, hang: 1, vol: .2 });
def(165, 'bbay', 'Bomb bay', M, 420, 30, 130, 90, 'Holds bombs inside, behind doors that open by themselves. Put several in a row: together they are one bay, as long as the bomb or longer. Keep the space below the doors free.', { rots: 4, hang: 1 });
/* Mines and grapple hooks: how they work is in mines.js. dev = which kind of device, big = for ships only */
def(292, 'mineB', 'Naval mine layer', M, 3200, 30, 160, 260, 'For ships. Carries 6 big mines and drops them behind you with the comma key. On water they float and wait for an enemy hull. Ammo storage makes new ones. Its rails point astern: press R, X or Z to turn it.', { rots: 4, dev: 'mine', big: 1 });
def(293, 'mineS', 'Small mine layer', M, 600, 25, 100, 110, 'For land vehicles, aircraft and small boats. Carries 10 small mines and drops them behind you, or under an aircraft, with the comma key. They are sea mines on water and landmines on land. Press R, X or Z to turn it.', { rots: 4, dev: 'mine' });
def(294, 'hook', 'Grapple hook', M, 700, 30, 140, 120, 'Shoots a hook on a cable at the enemy under your crosshair, or the nearest one, up to 80 m away, with the full stop key. Its winch then pulls the enemy to you. Press again to let go. It must touch a winch and needs a clear view.', { dev: 'hook' });
def(295, 'winch', 'Winch', M, 1600, 40, 180, 90, 'Pulls the cable of the grapple hook it touches. Up to 3 winches on one hook, and each one adds the same pull again.', { rots: 4, winch: 1 });
/* Special weapons: how they work is in arms.js */
def(296, 'coil', 'Storm Coil', M, 2600, 30, 150, 420, 'Press / with an enemy near. It charges for a moment, then lightning strikes the enemy under your crosshair, or the nearest one, up to 180 m away, and jumps on to up to 4 more ships close by, weaker each time. Armour does not stop it and electronics fail for a moment. Then it needs 16 seconds.', { dev: 'coil' });
def(297, 'hog', 'Hedgehog', M, 2400, 30, 150, 280, 'For ships. The ; key throws a ring of 12 depth charges 45 to 110 m ahead, towards your crosshair. They sink and blow up below the waterline, under the armour belt. Any that land on a deck roll off over the side. Carries 3 throws, and ammo storage makes new ones. It throws where the block points: press R, X or Z to turn it.', { rots: 4, dev: 'hog' });
def(298, 'rack', 'Rocket rack', M, 1800, 25, 130, 300, "The ' key fires 24 unguided rockets in 3 seconds, 200 to 1,800 m, at your crosshair. They scatter widely, so aim at groups and big ships. Ammo storage loads it again, in half a minute. Turns 40 degrees to each side: press R, X or Z to choose where it points.", { rots: 4, dev: 'rack' });
def(299, 'flame', 'Flamethrower', M, 900, 25, 120, 170, 'Hold the [ key to spray burning fuel up to 60 m at your crosshair. Timber and light parts catch fire, and the fire spreads for a while. Weak against steel, and nearly useless on heavy armour. Lasts 12 seconds, and ammo storage fills it up. Turns 60 degrees to each side: press R, X or Z to choose where it points.', { rots: 4, dev: 'flame' });
def(300, 'mort', 'Mortar', M, 3400, 30, 170, 340, 'The ] key throws a 280 mm shell in a high arc, 120 to 900 m, at your crosshair. It comes down on the deck, over the side armour, goes through a steel deck and bursts inside. A heavy armour deck stops it. A shell flies 7 to 20 seconds and does not lead, so it misses ships that move. Needs open sky. Carries 12, and ammo storage makes new ones.', { dev: 'mort' });
def(301, 'ram', 'Ram spike', M, 2800, 300, 900, 160, 'A steel spike for the bow. Run it into something at 8 knots (15 km/h) or more and it tears a deep hole. From about 20 knots it goes through heavy armour too. More speed and more weight make it worse, and your own ship is hurt less in the crash. No key and no ammunition. It only works where it points, so leave the space in front of it free: press R, X or Z to turn it.', { rots: 4, ram: 1 });
def(302, 'smoke', 'Smoke launcher', M, 900, 25, 110, 150, 'The \\ key makes thick smoke with metal flakes for 12 seconds, and each cloud lasts 22 more. Enemies lose sight, sensors and locks on whatever is behind it, but you cannot find them through it either. Closer than 60 m it hides nobody. Long ships need more than one: hold the key. Carries 3, and ammo storage makes new ones.', { dev: 'smoke' });
/* Lasers: a firing piece with nothing but laser tubes in front of it. How they work is in laser.js */
def(303, 'ltube', 'Laser tube', 'Guns', 260, 50, 150, 70, '1 m of laser, up to 400 mm. Makes a laser: use only these in front of a firing piece, and touch it with laser pumps. Hold the fire button and keep the beam on one spot: it glows, and burns through faster and faster. It needs no ammunition but a lot of battery power. More tubes keep the beam sharp farther out.', { ...BAR, max: 400 });
def(304, 'lpump', 'Laser pump', 'Guns', 1700, 15, 70, 150, 'Drives a laser it touches with 4 MW from the batteries. A laser uses one for each 40 mm of its calibre: 3 at 120 mm, 5 at 200 mm. More pumps burn faster, heat it up more and empty the batteries sooner. Cooling vents keep it going.', { gun: 1 });
def(305, 'llens', 'Focusing lens', 'Guns', 180, 15, 60, 120, 'Goes on the end of the laser tubes. The beam stays sharp 35% farther. Glass, so it breaks easily.', { ...BAR, max: 400 });
def(306, 'clus', 'Cluster dispenser', M, 700, 25, 110, 260, 'For aircraft. The - key drops a container that opens 90 m up and lays 64 small bombs in a strip along your flight path. Each one burns through a steel deck. For ships from above and rows of land vehicles. A cluster bomb from the Bomb customizer covers one round patch instead, without armour-piercing charges. Carries 4.', { dev: 'clus' });
def(307, 'drone', 'Drone launcher', M, 2200, 25, 130, 380, 'The = key sends out 4 small drones at the enemy under your crosshair, the locked one, or the nearest you can see, up to 2,000 m away. They circle it and shoot until they are shot down or their minute of fuel is gone. Good against light parts and guns, weak against armour. Carries 8.', { dev: 'drone' });
def(65, 'glaser', 'Guidance laser', M, 500, 15, 70, 150, 'Points the way for laser guided missiles, out to 4.5 km. It follows your crosshair, or stays on the locked ship: L switches. Needs at least two open sides.');
/* Railguns: a firing piece with nothing but rail barrels in front of it. Capacitors hold the power for one shot, filled from the ship's batteries */
def(66, 'rail', 'Rail barrel', 'Guns', 220, 60, 160, 60, 'Makes a railgun: use only these in front of a firing piece, up to 1,000 mm. It throws a slug, or a round you customized, with electricity from the batteries instead of powder. Longer rails get more speed out of the same power, and bigger slugs need more of it.', { ...BAR, max: 1000 });
def(67, 'capac', 'Capacitor', 'Guns', 1600, 15, 70, 110, 'Holds 8 MJ for a railgun it touches. More of them make every shot faster and harder, and use more battery power. Bursts when destroyed while charged.', { gun: 1 });
def(68, 'pulse', 'Pulse charger', 'Guns', 1300, 20, 70, 130, 'Fills the capacitors of a railgun from the batteries with 6 MW, so it is ready sooner. Without one it only gets 1.5 MW.', { gun: 1 });
/* Stopping missiles and torpedoes: a computer on a gun or launcher makes it do that by itself, one for the whole ship makes them all see farther and share the work */
def(69, 'dcomp', 'Defence computer', 'Detection', 2600, 30, 120, 320, 'For the whole ship. It reacts faster, and shares out missiles, torpedoes and shells between all your defence guns and launchers. With a defence radar it sees them farther away than anything else, with a sonar torpedoes at 1.2 km. One is enough.');
def(70, 'cwis', 'Point defence computer', 'Detection', 700, 20, 70, 140, 'Attach it to a gun and that gun becomes a defence gun: it only shoots at missiles, shells and torpedoes that come at you, all by itself. You choose their size and speed. Attach it to a launcher and its missiles go after missiles, its torpedoes after torpedoes. Fast small guns work best. Without a radar it sees them late.', { gun: 1, mis: 1 });
def(71, 'dradar', 'Defence radar', 'Detection', 1400, 30, 90, 190, 'Only for defence guns and launchers. Spots missiles and shells much sooner, small ones too, and better still with a defence computer. It does not find ships. Needs two open sides.');
def(72, 'nav', 'Manoeuvre computer', 'Detection', 1200, 20, 80, 160, 'Steers the ship by itself around the ships you have detected: broadside at 1,000 m, circle, keep away, run and more. Choose what it does with C, Fire control. In battle N turns it on and off.');
def(74, 'radio', 'Radio computer', 'Detection', 900, 15, 70, 180, 'For Survival. Calls in one enemy ship each time you press J. Click it with Inspect to choose whether enemies also turn up by themselves.');
/* Blocks that work by themselves in Survival, and use the ship's materials */
def(75, 'mkammo', 'Ammo converter', 'Machinery', 2400, 25, 90, 90, 'For Survival. Turns materials into ammunition by itself, 3 tonnes a minute, for 100 materials a tonne. Needs an ammo storage. Click it with Inspect to set how many materials it must leave you.');
def(76, 'mkfuel', 'Fuel converter', 'Machinery', 2400, 25, 90, 90, 'For Survival. Turns materials into fuel by itself, 3 tonnes a minute, for 50 materials a tonne. Needs a fuel tank. Click it with Inspect to set how many materials it must leave you.');
def(77, 'weld', "Welder's quarters", 'Machinery', 1600, 25, 100, 150, 'For Survival. A welder comes out, walks to the damage and repairs it slowly, also in the middle of a fight. Holes and bad damage come first. The repairs cost 15% more materials than your own. More quarters, more welders.');
/* What a block can be told to do with Inspect: three bytes, b.opt. Only kept when it is not the usual.
   propellers: what for (0 drive and turn, 1 only turn, 2 only drive), 1 = reversed, share of the power in %. radio: 1 = enemies only come when called.
   converters and welder: how many hundreds of materials to leave (low byte, high byte), and how full the storages may get in % */
const OPT0 = { 14: [0, 0, 100], 61: [0, 0, 100], 74: [0, 0, 0], 75: [10, 0, 100], 76: [10, 0, 100], 77: [0, 0, 0], 58: [4, 60, 0], 152: [12, 0, 0], 153: [12, 35, 0], 154: [9, 0, 0], 155: [9, 0, 0], 157: [30, 13, 0], 158: [30, 10, 0], 159: [40, 0, 0], 160: [160, 0, 0], 161: [30, 0, 0], 162: [10, 0, 0] /* air: depth in dm and angle (10 = level); width in dm; rotor width in dm, turns the other way; size */, 156: [0, 20, 40] /* land: gears and top speed in km/h; size in dm and how far it steers in degrees; stiffness (0 = fits the weight), height and travel in cm */ }, OPTMIN = { 58: [1, 15], 152: [6], 153: [6, 10], 154: [6], 155: [6], 157: [10], 158: [10], 159: [15], 160: [40], 161: [10], 162: [5] }, OPTMAX = { 157: [80, 20, 0], 158: [80, 20, 0], 159: [80, 0, 0], 160: [250, 1, 0], 161: [60, 0, 0], 162: [30, 0, 0], 58: [8, 150, 0], 152: [24, 99, 0], 153: [24, 50, 0], 154: [16, 99, 0], 155: [16, 99, 0] /* the second one: the number of the track it is in */, 156: [40, 100, 100], 14: [2, 1, 100], 61: [2, 1, 100], 74: [1, 0, 0], 75: [255, 255, 100], 76: [255, 255, 100], 77: [255, 255, 0] };
const optOf = b => { const D = OPT0[b.t], o = b.opt; return !D ? null : Array.isArray(o) && o.length === 3 ? D.map((d, i) => Number.isFinite(o[i]) ? clamp(Math.round(o[i]), i === 2 && OPTMAX[b.t][2] ? 10 : (OPTMIN[b.t] || [])[i] || 0, OPTMAX[b.t][i]) : d) : D.slice(); }, optIs = b => optOf(b).join() !== OPT0[b.t].join(), leaveOf = b => { const o = optOf(b); return (o[0] + o[1] * 256) * 100; };
const pushes = b => b.r > 3 ? b.r : b.r & 3, lifts = b => (b.t === 14 || b.t === 61) && b.r > 3; // which of DIRS a propeller pushes towards. An upright one only raises or lowers its end of the ship
const turnsOnly = (b, o = optOf(b)) => !lifts(b) && (o[0] === 1 || o[0] === 0 && !!DIRS[b.r & 3][0]); // a propeller that points sideways can only turn the ship, unless it is told to drive
/* Long pieces: beams and long slopes of 2 to 4 m in one part. Every metre is a block of its own in the grid, but the metres of a piece share their strength and are lost together.
   part = which metre this is, len = how many there are, first = the id of the first metre. A beam runs the way DIRS[r] points. A long slope rises towards the first of LONGW[r] and stands on the second, part 0 is its thin end. LONG[id][len] = the id of the piece made from a plain block or slope */
const LONG = {}, LONGW = WEDGES.concat(WEDGES.map(([a, b]) => [b, a])), LENMAX = 4; for (let i = 1; i < 9; i++) T[i].mat = T[i > 4 ? i - 4 : i].key; T.cork.mat = 'cork'; T.cabin.mat = 'cabin'; T.rubber.mat = 'rubber'; T.gascell.mat = 'fabric';
{ let id = 80; for (let i = 1; i < 9; i++) { const q = T[i]; LONG[i] = { 1: i }; for (let n = 2; n <= LENMAX; n++) { LONG[i][n] = id; const first = id, hp = Math.round(q.hp * n * (.9 + .1 * n)); for (let k = 0; k < n; k++) { const vol = q.wedge ? (2 * k + 1) / (2 * n) : 1, m = T[q.mat]; def(id++, q.key + n + '_' + k, q.name + ' 1×' + n, 'Hull', m.mass * vol, q.armor, hp, q.wedge ? Math.max(1, Math.round(m.cost * vol)) : q.cost, (q.wedge ? 'A slope that takes ' + n + ' m to rise, in one piece.' : n + ' m of hull in one piece.') + ' The whole piece shares its strength: ' + hp + ', against ' + q.hp + ' for a single block. When that is gone, all of it is.', { vol, rots: q.wedge ? 24 : 6, len: n, part: k, first, mat: q.mat, base: i, ...(q.wedge ? { wedge: 1 } : {}) }); } } } }
/* ---------- building shapes: corners, half blocks and points ----------
   Each shape is written down once, as one or more convex pieces: planes [a, b, c, d], solid where ax + by + cz <= d, inside the block (-.5 to .5). Its base is down and its full side towards +x and +z.
   Everything else comes out of that: what it weighs and floats, which sides it covers, how the water runs past, what shells hit, and the drawing. */
/* an outside corner of 2, 3 or 4 m: its long side takes that many metres to rise (towards +z), the short one a single metre (towards +x). LC[name] = [metres, which of them] */
const LC = {}; for (let n = 2; n < 5; n++) for (let i = 0; i < n; i++) LC['c' + n + i] = [n, i], LC['n' + n + i] = [n, i, 1];
const RND = { round: 1, cap: 1, cone: 1 }, SHAPES3 = ['outer', 'inner', 'half', 'quart', 'round', 'cap', 'pyr', 'cone'];
const shapeOf = (k, n) => { // n = into how many flats a round side is cut
  const P = Math.PI / 2, near = L => L.map(v => Math.abs(v) < 1e-9 ? 0 : v); if (LC[k]) { const [n, i, inn] = LC[k], u = [0, 1, -1 / n, (i + .5) / n - .5], w = [-1, 1, 0, 0]; return inn ? [[u], [w]] : [[u, w]]; } if (k === 'outer') return [[[0, 1, -1, 0], [-1, 1, 0, 0]]]; if (k === 'inner') return [[[0, 1, -1, 0]], [[-1, 1, 0, 0]]]; if (k === 'half') return [[[0, 1, 0, 0]]]; if (k === 'quart') return [[[0, 1, 0, 0], [0, 0, -1, 0]]]; if (k === 'pyr') return [[[2, 1, 0, .5], [-2, 1, 0, .5], [0, 1, 2, .5], [0, 1, -2, .5]]];
  if (k === 'round') return [Array.from({ length: n }, (_, i) => { const a = (i + .5) * P / n, x = -Math.cos(a), z = -Math.sin(a); return near([x, 0, z, Math.cos(P / n / 2) + .5 * (x + z)]); })]; // a quarter of a round tower
  if (k === 'cone') return [Array.from({ length: n * 4 }, (_, i) => { const a = (i + .5) * P / n, c = Math.cos(P / n / 2); return near([2 * Math.cos(a), c, 2 * Math.sin(a), .5 * c]); })];
  const L = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const p = (a, e) => [-Math.cos(a) * Math.cos(e), Math.sin(e), -Math.sin(a) * Math.cos(e)], q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([u, v]) => p(u * P / n, v * P / n)), u = [0, 1, 2].map(m => q[2][m] - q[0][m]), v = [0, 1, 2].map(m => q[3][m] - q[1][m]); let N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const h = Math.hypot(...N) * (N[1] < 0 || N[0] > 0 ? -1 : 1); N = N.map(c => c / h); L.push([...N, Math.max(...q.map(r => r[0] * N[0] + r[1] * N[1] + r[2] * N[2])) + .5 * N[0] - .5 * N[1] + .5 * N[2]]); } return [L]; /* an eighth of a ball, for where three round sides meet */ };
const CUBE6 = DIRS.map(d => [...d, .5]), sd = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2] - q[3];
const cutPoly = (L, q, keep) => { const o = []; for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length], u = keep * sd(a, q), v = keep * sd(b, q); if (u <= 1e-7) o.push(a); if (u > 1e-7 && v < -1e-7 || u < -1e-7 && v > 1e-7) o.push(a.map((c, m) => c + (b[m] - c) * u / (u - v))); } return o; };
const polyArea = L => { let x = 0, y = 0, z = 0; for (let i = 1; i < L.length - 1; i++) { const u = L[i].map((c, m) => c - L[0][m]), v = L[i + 1].map((c, m) => c - L[0][m]); x += u[1] * v[2] - u[2] * v[1]; y += u[2] * v[0] - u[0] * v[2]; z += u[0] * v[1] - u[1] * v[0]; } return [x / 2, y / 2, z / 2]; };
/* the outside of a shape as flat pieces: { p: corners, n: outwards, A: size, side: which of DIRS it lies against, or -1 } */
const shapeSkin = (k, n) => { const C = shapeOf(k, n), out = []; C.forEach((pc, ci) => { const all = [...CUBE6, ...pc]; all.forEach((q, qi) => { const l = Math.hypot(q[0], q[1], q[2]), N = [q[0] / l, q[1] / l, q[2] / l], u = Math.abs(N[1]) < .9 ? [N[2], 0, -N[0]] : [1, 0, 0], uh = Math.hypot(...u), U = u.map(v => v / uh), V = [N[1] * U[2] - N[2] * U[1], N[2] * U[0] - N[0] * U[2], N[0] * U[1] - N[1] * U[0]], o = N.map(v => v * q[3] / l); if (Math.abs(N[1]) >= .9) { const d = U[0] * N[0] + U[1] * N[1] + U[2] * N[2]; for (let m = 0; m < 3; m++) U[m] -= N[m] * d; const h = Math.hypot(...U); for (let m = 0; m < 3; m++) U[m] /= h; V.splice(0, 3, N[1] * U[2] - N[2] * U[1], N[2] * U[0] - N[0] * U[2], N[0] * U[1] - N[1] * U[0]); }
  let L = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => o.map((c, m) => c + 3 * (a * U[m] + b * V[m]))); all.forEach((w, wi) => { if (wi !== qi && L.length) L = cutPoly(L, w, 1); }); let parts = [L]; C.forEach((other, oi) => { if (oi === ci) return; const pl = [...CUBE6, ...other], same = pl.some(w => { const h = Math.hypot(w[0], w[1], w[2]); return Math.abs(w[3] / h - q[3] / l) < 1e-6 && (w[0] * N[0] + w[1] * N[1] + w[2] * N[2]) / h > 1 - 1e-6; }); if (same && oi > ci) return; const next = []; for (let R of parts) for (const w of pl) { const outer = cutPoly(R, w, -1); if (outer.length > 2 && outer.some(p => sd(p, w) > 1e-6)) next.push(outer); R = cutPoly(R, w, 1); if (R.length < 3) break; } parts = next; });
  for (const p of parts) if (p.length > 2) { const a = polyArea(p), A = Math.hypot(...a); if (A < 1e-6) continue; out.push({ p: a[0] * N[0] + a[1] * N[1] + a[2] * N[2] < 0 ? p.slice().reverse() : p, n: N.map(v => Math.abs(v) < 1e-9 ? 0 : v), A, side: DIRS.findIndex(d => d[0] * N[0] + d[1] * N[1] + d[2] * N[2] > 1 - 1e-6 && Math.abs(q[3] / l - .5) < 1e-6), round: qi > 5 && !!RND[k] }); } }); }); return out; };
const ROT24 = []; for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) if ((a < 4 ? (a + 2) % 4 : 9 - a) !== b && a !== b) { const y = DIRS[a].map(v => -v || 0), z = DIRS[b], x = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]]; ROT24.push([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]].map(v => v || 0)); } // a = where its base points, b = where its +z goes
ROT24.sort((p, q) => q[4] - p[4]); const turnV = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]].map(v => v || 0);
/* SHP[k]: skin (to draw), R (its different positions), V[r] = { pc: planes for shells, side: how much of each of the six sides it covers, slant: what the water meets, 7 numbers as in hullFaces }, vol */
const ROT48 = [...ROT24, ...ROT24.map(q => q.map((v, i) => i % 3 ? v : -v || 0))]; // the long corner also comes left-handed: those are the last 24
const SHP = {}; for (const k of [...SHAPES3, ...Object.keys(LC)]) { const skin = shapeSkin(k, 6), low = shapeSkin(k, 2), pcs = shapeOf(k, 6), pts = []; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) for (let m = 0; m < 6; m++) pts.push([i, j, m].map(v => (v + .5) / 6 - .5)); const vol = skin.reduce((a, f) => a + f.A * sd([0, 0, 0], [...f.n, sd(f.p[0], [...f.n, 0])]) * -1 / 3, 0);
  const inside = p => pcs.some(L => L.every(q => sd(p, q) <= 1e-6)), sig = (R, m = 1) => pts.map(p => inside([R[0] * p[0] * m + R[3] * p[1] + R[6] * p[2], R[1] * p[0] * m + R[4] * p[1] + R[7] * p[2], R[2] * p[0] * m + R[5] * p[1] + R[8] * p[2]]) ? 1 : 0).join(''), sigs = [], R = LC[k] ? ROT48 : []; if (!LC[k]) for (const q of ROT24) { const s = sig(q); if (!sigs.includes(s)) { sigs.push(s); R.push(q); } }
  const same = (Q, m = 1) => R.findIndex(q => q.every((v, i) => v === (i < 3 ? Q[i] * m : Q[i]) + 0)), find = LC[k] ? same : (Q, m) => Math.max(0, sigs.indexOf(sig(Q, m))), spin = R.map(q => find([q[6], q[7], q[8], q[3], q[4], q[5], -q[0], -q[1], -q[2]])), // a quarter turn from forward to port
    tip = R.map(q => find([q[0], q[1], q[2], q[6], q[7], q[8], -q[3], -q[4], -q[5]])), lean = R.map(q => find([q[3], q[4], q[5], -q[0], -q[1], -q[2], q[6], q[7], q[8]])); // from forward to up, and from up to port
  SHP[k] = { skin, vol, R, mir: R.map(q => find(q, -1)), spin, tip, lean, V: R.map(q => { const side = [0, 0, 0, 0, 0, 0], slant = [], sum = new Map(); for (const f of low) { const n = turnV(q, f.n), c = turnV(q, f.p.reduce((a, p) => a.map((v, i) => v + p[i] / f.p.length), [0, 0, 0])); if (f.side >= 0) side[DIRS.findIndex(d => d[0] === Math.round(n[0]) && d[1] === Math.round(n[1]) && d[2] === Math.round(n[2]))] += f.A; else { const key = n.map(v => Math.round(v * 1e4)).join(), o = sum.get(key); if (o) { o.c = o.c.map((v, i) => (v * o.A + c[i] * f.A) / (o.A + f.A)); o.A += f.A; } else sum.set(key, { n, c, A: f.A }); } } for (const o of sum.values()) slant.push([...o.c, ...o.n, o.A]); return { pc: pcs.map(L => L.map(w => [...turnV(q, w), w[3]])), side, slant }; }) }; }
{ const N = { outer: ['outside corner', 'Where two slopes meet at an outside corner.'], inner: ['inside corner', 'Where two slopes meet at an inside corner.'], half: ['half block', 'Half as thick as a block.'], quart: ['quarter block', 'A bar along one edge, a quarter of a block.'], round: ['round corner', 'A quarter of a round tower. Four of them make a round one.'], cap: ['round cap', 'Closes the top where round corners meet.'], pyr: ['pyramid', 'A square base and a point.'], cone: ['cone', 'A round base and a point.'] }; let id = 166;
  for (const k of SHAPES3) for (let i = 1; i < 5; i++) { const m = T[i], v = SHP[k].vol; def(id++, m.key + '_' + k, (i === 2 ? 'Alloy' : i === 3 ? 'Steel' : i === 4 ? 'Armour' : 'Timber') + ' ' + N[k][0], 'Hull', Math.round(m.mass * v), m.armor, Math.round(m.hp * (.35 + .65 * v)), Math.max(1, Math.round(m.cost * v)), N[k][1] + (k === 'quart' || k === 'pyr' || k === 'cone' ? ' Too small to keep water out.' : ''), { vol: v, rots: SHP[k].R.length, shp: k, mat: m.key, base: i }); T[id - 1].wall = !(k === 'quart' || k === 'pyr' || k === 'cone'); }
  for (const inn of [0, 1]) { id = inn ? 256 : 199; /* past 255: see pack */ for (let i = 1; i < 5; i++) { const q = T[(inn ? 169 : 165) + i], m = T[i]; LONG[q.id] = { 1: q.id }; for (let n = 2; n <= LENMAX; n++) { LONG[q.id][n] = id; const first = id, hp = Math.round(q.hp * n * (.9 + .1 * n)); for (let k = 0; k < n; k++) { const s = (inn ? 'n' : 'c') + n + k, v = SHP[s].vol; def(id++, q.key + n + '_' + k, q.name + ' 1×' + n, 'Hull', Math.round(m.mass * v), m.armor, hp, Math.max(1, Math.round(m.cost * v)), (inn ? 'An inside' : 'An outside') + ' corner that takes ' + n + ' m to rise on its long side and 1 m on the other, in one piece. It ' + (inn ? 'leads a row of ' + n + ' m slopes into a wall or round an inside corner.' : 'closes the end of a row of ' + n + ' m slopes.') + ' R turns it, and after a full turn it changes hands.', { vol: v, rots: 48, shp: s, mat: m.key, base: q.id, len: n, part: k, first }); T[id - 1].wall = true; } } } } }
/* the position of a long corner: a = the side its long slope rises to, b = the full side next to it, c = the side it stands on */
const cornerRot = (a, b, c) => ROT48.findIndex(R => [[turnV(R, [0, 0, 1]), a], [turnV(R, [1, 0, 0]), b], [turnV(R, [0, -1, 0]), c]].every(([v, d]) => v.every((q, i) => q === DIRS[d][i]))), cornerSides = r => [[0, 0, 1], [1, 0, 0], [0, -1, 0]].map(v => { const w = turnV(ROT48[r], v); return DIRS.findIndex(d => d.every((q, i) => q === w[i])); });
/* which position a shape takes by itself: its base against the block you point at, its full sides towards the blocks beside it, else away from you */
const shapeFor = (k, back, near, look) => { const S = SHP[k]; let best = 0, bs = -1e9; S.R.forEach((R, r) => { const down = turnV(R, [0, -1, 0]), V = S.V[r].side; let s = down.every((v, i) => v === DIRS[back][i]) ? 2 : 0; for (let i = 0; i < 6; i++) s += V[i] * (i === back ? 1 : (near[i] ? 1 : -.05) + .2 * (DIRS[i][0] * look[0] + DIRS[i][1] * look[1] + DIRS[i][2] * look[2])); if (s > bs + 1e-6) { bs = s; best = r; } }); return best; };
const sidesOf = b => T[b.t].len ? LONGW[b.r || 0] : WEDGES[b.r || 0], alongOf = b => T[b.t].shp ? turnV(ROT48[b.r || 0], [0, 0, 1]) : DIRS[T[b.t].wedge ? sidesOf(b)[0] : b.r || 0]; // which two sides of a slope are solid; which way a long piece runs
const pieceCells = b => { const t = T[b.t], d = alongOf(b), L = []; for (let k = 0; k < t.len; k++) { const o = k - t.part; L.push({ ...b, t: t.first + k, x: b.x + d[0] * o, y: b.y + d[1] * o, z: b.z + d[2] * o }); } return L; }; // every metre of the piece this block belongs to
const pieceOf = (B, grid, i) => T[B[i].t].len ? pieceCells(B[i]).map(c => at(grid, c.x, c.y, c.z) >= 0 ? at(grid, c.x, c.y, c.z) : -1).filter((j, k) => j >= 0 && B[j].t === T[B[i].t].first + k && (B[j].r || 0) === (B[i].r || 0)) : [i];
const wholes = L => { if (!L.some(b => T[b.t].len)) return L; const by = new Map(L.map(b => [cid(b.x, b.y, b.z), b])); return L.filter(b => !T[b.t].len || pieceCells(b).every(c => { const q = inGrid(c.x, c.y, c.z) && by.get(cid(c.x, c.y, c.z)); return q && q.t === c.t && (q.r || 0) === (c.r || 0); })); }; // leaves out pieces that are not all there
const CAPJ = 8e6, PULSEW = 6e6, SLOWW = 1.5e6, RAILV = 3000; // joules in a capacitor, watts of a charger and without one, the fastest a slug can go
const PIPEMW = 8, FUNMW = 16; // MW of engine that one open pipe end and one funnel can clear
const HUB = t => t === 39 || t === 238 || t === 239; // what a drive shaft can take power from
const HOT = t => t === 40 || t === 42 || t === 235, FLUE = t => t === 44 || t === 13 || t === 55 || t === 56 || t === 73 || t === 198; // what exhaust comes out of, and what carries it
/* Which sides a pipe opens to, one bit for each of DIRS. A plain pipe that nobody turned (r 0) opens wherever it is joined; a pipe that was turned, a corner and a T keep their shape */
const bits = L => L.reduce((m, i) => m | 1 << i, 0), OPP = [2, 3, 0, 1, 5, 4], TEES = []; for (const [a, b] of [[4, 5], [0, 2], [1, 3]]) for (let i = 0; i < 6; i++) if (i !== a && i !== b) TEES.push(bits([a, b, i]));
const PORTS = { 44: [63, bits([0, 2]), bits([1, 3]), bits([4, 5])], 55: WEDGES.map(bits), 56: TEES, 198: [bits([0, 2, 4, 5]), bits([1, 3, 4, 5]), bits([0, 1, 2, 3])], 73: [bits([0, 2]), bits([1, 3]), bits([4, 5])] }, openOf = b => PORTS[b.t] ? PORTS[b.t][b.r || 0] : 63, fixedPipe = b => !!PORTS[b.t] && (b.t !== 44 || b.r > 0);
const meet = (a, b, i) => !!(openOf(a) >> i & 1) && !!(openOf(b) >> OPP[i] & 1); // does an opening of a face one of b, which lies in direction i?
/* Detection. rng = how far it sees an average ship (m), err = how far off its fix is (metres per metre of range), load = computing it needs */
const D = 'Detection';
def(31, 'look', 'Lookout post', D, 400, 15, 60, 40, 'Sailors with binoculars. Sees 1.8 km in good weather. A rough fix, but it needs little computing.', { sens: 1, load: 2 });
def(32, 'radar', 'Search radar', D, 1800, 15, 90, 220, 'Sees 4.5 km all round. A fair fix. Heavy seas shorten its range. Put it up high.', { sens: 1, load: 8 });
def(241, 'cargo', 'Cargo hold', 'Machinery', 220, 15, 60, 4, 'Room for 25 materials in the campaign. A full one weighs 1.4 tonnes more, so a loaded ship lies deeper and sails slower. Shoot it away and what is in it floats off.', { vol: 1 });
def(33, 'track', 'Tracking radar', D, 2200, 20, 90, 380, 'Follows ships out to 3 km with the best fix of all. Needs a lot of computing.', { sens: 1, load: 12 });
def(34, 'ir', 'Thermal sight', D, 700, 15, 70, 160, 'Sees heat out to 2.2 km. Works better on ships with running engines and hot guns. A fair fix.', { sens: 1, load: 4 });
def(35, 'sonar', 'Sonar', D, 1500, 40, 120, 140, 'Goes below the waterline. Hears ships within 1.4 km, fast ones from farther away. A poor fix.', { sens: 1, load: 5 });
def(36, 'gcomp', 'Gun computer', D, 600, 20, 70, 90, 'Attach it to a gun. Only guns with one can follow the ship you have locked on to.', { gun: 1, load: 2 });
def(37, 'central', 'Central computer', D, 3000, 30, 140, 300, 'Needed to lock on. Gives 20 computing power. Keep it behind armour.');
def(38, 'bank', 'Processor bank', D, 1200, 20, 80, 120, 'Adds 10 computing power when joined to a central computer.');
const BATT = 150e6, CREEP = 1e6, GEN = 3e6, SCREW = 5e6, THRUST = .85 /* how much of the power a propeller turns into push */, EPROP = 2.5e6, STORE = 3000, TANK = 3000, BURN = 100 / 60, CARRY = 60; // kg in an ammo storage, kg in a fuel tank, kg one engine burns a second at full power, kg a storage hands to the guns a second
const SENS = { 31: { n: 'Lookouts', rng: 1800, err: .018 }, 32: { n: 'Search radar', rng: 4500, err: .012 }, 33: { n: 'Tracking radar', rng: 3000, err: .005 }, 34: { n: 'Thermal sight', rng: 2200, err: .012 }, 35: { n: 'Sonar', rng: 1400, err: .035 } };
/* Fire control: what the guns and computers do by themselves. Saved with the ship.
   far 1 = shoot even when the shell can't get there. share 0 = all guns on the lock, 1 = each gun its best target, 2 = main guns on the lock, light guns their own.
   auto = lock on by itself: 0 no, 1 nearest, 2 biggest, 3 most damaged. from = only within this many hundred metres (0 = any). wait 1 = computer guns hold fire until locked. trig 1 = locked guns fire by themselves. */
const FC = { far: 1, share: 0, auto: 0, from: 0, wait: 0, trig: 0, mv: 0, md: 10, job: 0, gd: 4, alt: 6 }, FCMAX = { far: 1, share: 2, auto: 3, from: 60, wait: 1, trig: 1, mv: 7, md: 60, job: 3, gd: 40, alt: 60 };
/* What the manoeuvre computer does. mv = which of these, md = the distance it keeps, in hundreds of metres */
const MOVES = [
  { n: 'Broadside', d: 1, desc: 'Gets to the distance, then turns its side to the enemy so every gun can fire.' },
  { n: 'Circle', d: 1, desc: 'Goes round the enemy at full speed, at the distance. Hard to hit.' },
  { n: 'Face it', d: 1, desc: 'Keeps the bow on the enemy, the smallest target, and goes ahead or astern to keep the distance.' },
  { n: 'Face away', d: 1, desc: 'Keeps the stern to the enemy and stays at the distance. For ships with guns aft.' },
  { n: 'Weave', d: 1, desc: 'Keeps the distance and swings from side to side, so shells and torpedoes miss.' },
  { n: 'Run away', d: 0, desc: 'Turns its stern to the enemy and goes at full speed.' },
  { n: 'Close in', d: 0, desc: 'Goes straight for the enemy at full speed, to where it is going to be. It will ram.' },
  { n: 'Keep off', d: 1, desc: 'Sails wherever you point it by itself, but turns away from any enemy that comes closer than the distance.' }];
const fcOf = f => { const o = {}; for (const k in FC) o[k] = clamp(Math.round(f && isFinite(f[k]) ? +f[k] : FC[k]), 0, FCMAX[k]); return o; }, fcId = f => Object.values(fcOf(f)).join();
const EYES = { rng: 1600, err: .022 }; // every bridge has a pair of eyes: enough to see a ship, never enough to lock on
const RING = { 1: { rate: 50, cap: 18e3 }, 2: { rate: 30, cap: 75e3 }, 3: { rate: 15, cap: 330e3 } };
const SHELLS = [
  { key: 'AP', name: 'Armour piercing', m: 1, tnt: 0, pen: 1, desc: 'Solid shot. Best penetration, no explosion.' },
  { key: 'APHE', name: 'AP explosive', m: .95, tnt: .035, pen: .86, desc: 'Punches in, then bursts inside the hull.' },
  { key: 'HE', name: 'High explosive', m: .85, tnt: .15, pen: .22, desc: 'Bursts on contact. Wrecks light structure, weak against armour.' },
  { key: 'HEAT', name: 'Shaped charge', m: .75, tnt: .05, pen: .2, desc: 'A jet that ignores range. Beaten by gaps between plates.' }];
/* Any shell is a body, a filling, a fuze and extras. SHELLS above are the four quick ones; the workshop makes the rest.
   spec: b body, f fuze, v what the fuze is set to, fill % of the shell's weight, he / inc / emp = how the filling is shared out,
   len % of the usual length, x = extras (bits), n = pellets or bomblets, name */
/* w = width as a share of the calibre, l = length next to a usual shell, s = how much of that is solid when there is no filling, dm = base damage: what it does at 13 kg and 900 m/s (see dmgOf) */
const BODIES = [
  { key: 'AP', w: 1, l: 1, s: 1, dm: 80, name: 'Solid', max: 8, desc: 'A hard steel shot. Goes through armour by weight and speed. A little filling makes it burst inside, but weakens it.' },
  { key: 'HE', w: 1, l: 1, s: 1, dm: 100, name: 'Thin shell', max: 40, desc: 'Thin walls and a lot of room for filling. Poor against armour.' },
  { key: 'HEAT', w: 1, l: 1, s: 0.75, dm: 60, name: 'Shaped charge (HEAT)', max: 30, desc: 'Shoots a jet of metal through armour on contact. Range makes no difference. Gaps between plates weaken the jet.' },
  { key: 'HESH', w: 1, l: 1, s: 1, dm: 100, name: 'Squash head (HESH)', max: 50, desc: 'Flattens on the plate, then blows bits off the inside of it. Sloped armour does not help, but a gap behind the plate does.' },
  { key: 'APFSDS', w: 0.45, l: 1.5, s: 1, dm: 80, name: 'Dart (APFSDS)', max: 2, desc: 'A thin heavy dart in a sleeve that falls away. Very fast, flies flat and goes through the most armour and keeps its speed the longest. It is light, so up close a solid shot of the same size does more damage; far away the dart does.' },
  { key: 'CAN', w: 1, l: 1, s: 0.9, dm: 100, name: 'Canister', max: 15, desc: 'Full of steel pellets. With a contact fuze it opens at the muzzle like a shotgun. With a timer or proximity fuze it opens near the target.' },
  { key: 'CLUSTER', w: 1, l: 1, s: 1.1, dm: 100, name: 'Cluster', max: 40, desc: 'Carries bomblets that share the filling. With a timer or proximity fuze they rain down on the target.' }];
/* A stacked round (spec.st): up to 4 stages from the nose to the tail, each { k kind, l its length in % of a usual shell, d how many metres it waits after the stage before it (0 = by itself; only behind a point or dart) }. The order says when each goes
   off: a charge in front of the first point or dart goes off on contact, one behind it travels with it and goes off inside. The round is as long as
   its nose and stages together (STNOSE, STLEN), so more stages make it longer, heavier and slower to load.
   m weight per length, pk how well it pierces, ke = goes through by speed, fw the share of its weight the filling leaves, tnt / inc / emp share of the weight, min shortest length */
/* The weight of a round next to a solid shot of its calibre: width x width x length, less for the room the filling takes. EMP is the lightest filling, then incendiary, then explosive */
const fillMix = (Q, h, i, e) => 1 / (1 + Q.fill / 100 * (h * Q.he + i * Q.inc + e * Q.emp) / (Q.he + Q.inc + Q.emp || 1));
const fillLeft = Q => fillMix(Q, .5, 1, 1.6);   // the share of its weight a round keeps when some of it is filling
const roundW = Q => { const B = BODIES[Q.b]; return B.w * B.w * B.l * B.s * Q.len / 100 * fillLeft(Q); };
/* Damage of a hit = base damage x weight x speed. Twice the speed is twice the damage, twice the weight is one and a half times (or a 300 mm would do 1,000 times what a 30 mm does) */
const dmgOf = (g, sp) => g.dm * Math.pow(g.m / 13, .6) * sp / 900;
const STAGES = [
  { key: 'AP', name: 'Solid point', b: 0, ke: 1, m: 1, pk: 1, min: 25, desc: 'Goes through by weight and speed. Longer is better.' },
  { key: 'APHE', name: 'Solid point with explosive', b: 0, ke: 1, m: .98, fw: .98, pk: .86, tnt: .034, min: 30, desc: 'Goes through, then bursts inside.' },
  { key: 'APFSDS', name: 'Dart', b: 4, ke: 1, m: .35, pk: 2.8, min: 50, desc: 'Goes through the most armour and keeps its speed, but it is light, so it does less damage up close.' },
  { key: 'APHEFSDS', name: 'Dart with explosive', b: 4, ke: 1, m: .36, pk: 2.6, tnt: .06, min: 55, desc: 'A dart with a small charge that bursts inside.' },
  { key: 'HE', name: 'Explosive', b: 1, m: .87, fw: .87, tnt: .276, min: 20, desc: 'A blast.' },
  { key: 'HEAT', name: 'Shaped charge', b: 2, m: .75, tnt: .05, min: 35, desc: 'A jet of metal that goes through armour at any range. Opens the way for what follows.' },
  { key: 'HESH', name: 'Squash head', b: 3, m: .89, fw: .89, tnt: .225, min: 30, desc: 'Flattens on the plate and blows bits off the inside. Inside a ship it is only a blast.' },
  { key: 'INC', name: 'Fire', b: 1, m: .77, fw: .77, inc: .323, min: 20, desc: 'Sets things on fire.' },
  { key: 'EMP', name: 'EMP', b: 1, m: .69, fw: .69, emp: .391, min: 20, desc: 'Knocks out electronics.' },
  { key: 'CAN', name: 'Pellets', b: 5, m: .85, n: 24, min: 25, desc: 'A cone of steel pellets.' },
  { key: 'CL', name: 'Bomblets', b: 6, m: .8, tnt: .2, n: 12, min: 30, desc: 'Scatters small bombs.' }], STNOSE = 15, STLEN = 240, STMAX = 4;
const stageList = L => { const o = L.slice(0, STMAX).map(q => { const k = lim(q && q.k, 0, STAGES.length - 1, 0) | 0; return { k, l: Math.round(lim(q && q.l, STAGES[k].min, 120, STAGES[k].min)), d: Math.round(lim(q && q.d, 0, 20, 0) * 2) / 2 }; }); let over = STNOSE + o.reduce((a, q) => a + q.l, 0) - STLEN; for (let i = o.length - 1; i >= 0 && over > 0; i--) { const cut = Math.min(over, o[i].l - STAGES[o[i].k].min); o[i].l -= cut; over -= cut; } return o; };
const FUZES = [
  { key: 'contact', name: 'Contact', desc: 'Goes off when it hits something.' },
  { key: 'delay', name: 'Delay', unit: 'm', min: 0, max: 20, step: .5, desc: 'Goes off this far inside the ship. 0 picks a distance to suit the calibre.' },
  { key: 'depth', name: 'Penetration depth', unit: 'plates', min: 1, max: 8, step: 1, desc: 'Counts the blocks it goes through and goes off after this many.' },
  { key: 'timed', name: 'Timed', unit: 's', min: 0, max: 30, step: .1, desc: 'Goes off this long after firing. 0 lets the gun set it to the range you aim at, for flak.' },
  { key: 'prox', name: 'Proximity', unit: 'm', min: 1, max: 10, step: .5, desc: 'Goes off this close to an enemy ship, without touching it.' }];
const EXTRAS = [
  { bit: 1, name: 'Hard cap', desc: 'Bites into sloped armour instead of bouncing off. A little more drag.' },
  { bit: 2, name: 'Streamlined nose', desc: 'Less drag, so it keeps its speed. Slightly less penetration.' },
  { bit: 4, name: 'Base bleed', desc: 'Much less drag. Takes a tenth of the filling.' },
  { bit: 8, name: 'Rocket motor', desc: 'Speeds up for 2 seconds after firing. Less accurate, and takes a third of the filling.' },
  { bit: 16, name: 'Splinter sleeve', desc: 'Bursts into steel splinters. Takes a quarter of the filling.' },
  { bit: 32, name: 'Second charge', desc: 'For shaped charges: a second jet follows the first through the hole. Takes a fifth of the filling.' }];
const PRESPEC = [{ b: 0, f: 1 }, { b: 0, f: 1, fill: 3.5 }, { b: 1, f: 0, fill: 15 }, { b: 2, f: 0, fill: 5 }];
const RECIPES = [['Armour piercing', 0], ['AP explosive', 1], ['High explosive', 2], ['Shaped charge (HEAT)', 3], ['Tandem HEAT', { b: 2, fill: 15, x: 32 }], ['Squash head (HESH)', { b: 3, fill: 40 }], ['Dart (APFSDS)', { b: 4, f: 1, x: 2 }], ['Canister', { b: 5, n: 24 }], ['Shrapnel, timed', { b: 5, f: 3, n: 30 }], ['Flak, proximity', { b: 1, f: 4, v: 3, fill: 18, x: 16 }], ['Bunker buster', { b: 0, f: 2, v: 3, fill: 8, len: 130, x: 1 }], ['Cluster', { b: 6, f: 4, v: 8, fill: 35, n: 16 }], ['Incendiary', { b: 1, fill: 30, he: 2, inc: 8 }], ['EMP burst', { b: 1, f: 4, v: 4, fill: 30, he: 0, emp: 10 }], ['Rocket shell', { b: 1, fill: 30, x: 10 }], ['Jet, then dart', { x: 3, st: [{ k: 5, l: 45 }, { k: 2, l: 60 }] }], ['APHEFSDSHEATHECBC', { x: 3, st: [{ k: 4, l: 25 }, { k: 5, l: 45 }, { k: 3, l: 65 }] }]].map(([name, sh]) => ({ name, sh: typeof sh === 'number' ? sh : { name, ...sh } }));
const TRACERS = ['Standard', 'Red', 'Orange', 'Green', 'Blue', 'Violet', 'Pink', 'White'], trOf = sh => sh.tr ? { tr: lim(sh.tr, 0, TRACERS.length - 1, 0) | 0 } : {}; // the colour of the streak a round leaves
const lim = (v, a, b, d) => { v = +v; return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
function shellSpec(sh) { // a full, checked spec from a quick shell's number or from what a player made
  if (typeof sh === 'number' || !sh) sh = PRESPEC[sh | 0] || PRESPEC[0]; else if (sh.ok) return sh;
  const st = Array.isArray(sh.st) && sh.st.length ? stageList(sh.st) : null; if (st) { const f = sh.f > 2 ? lim(sh.f, 0, 4, 0) | 0 : 0, F = FUZES[f]; return { ok: 1, b: 7, f, v: F.unit ? lim(sh.v, F.min, F.max, F.min) : 0, fill: 0, he: 10, inc: 0, emp: 0, len: STNOSE + st.reduce((a, q) => a + q.l, 0), x: lim(sh.x, 0, 63, 0) & 31, n: 20, name: String(sh.name || '').replace(/[<>&"]/g, '').slice(0, 24), st, ...trOf(sh) }; }
  const b = lim(sh.b, 0, 6, 0) | 0, f = lim(sh.f, 0, 4, 0) | 0, F = FUZES[f], x = lim(sh.x, 0, 63, 0) | 0, s = { ok: 1, b, f, v: F.unit ? lim(sh.v, F.min, F.max, F.min) : 0, fill: lim(sh.fill, 0, BODIES[b].max, 0), he: lim(sh.he, 0, 10, sh.inc || sh.emp ? 0 : 10), inc: lim(sh.inc, 0, 10, 0), emp: lim(sh.emp, 0, 10, 0), len: lim(sh.len, 60, 160, 100), x: b === 2 ? x : x & 31, n: Math.round(lim(sh.n, 4, 60, 20)), name: String(sh.name || '').replace(/[<>&"]/g, '').slice(0, 24), ...trOf(sh) };
  if (!(s.he + s.inc + s.emp)) s.he = 10; return s;
}
const stackName = s => s.st.map(q => STAGES[q.k].key).reverse().join('') + (s.x & 1 ? 'C' : '') + (s.x & 2 ? 'BC' : ''); // tail first, the way real ones are named
const shellAuto = s => { if (s.st) return stackName(s); const w = s.fill > 0 ? s.inc > s.he && s.inc >= s.emp ? ' fire' : s.emp > s.he ? ' EMP' : s.b === 0 ? 'HE' : '' : ''; return BODIES[s.b].key + w + ({ 2: ', depth', 3: ', timed', 4: ', proximity' }[s.f] || ''); };
const shellTag = sh => typeof sh === 'number' ? SHELLS[sh].key : shellSpec(sh).name || shellAuto(shellSpec(sh)); // short name for lists
const shellId = sh => typeof sh === 'number' ? 'q' + sh : JSON.stringify(shellSpec(sh));
const shellDesc = sh => { if (typeof sh === 'number') return SHELLS[sh].desc; const s = shellSpec(sh); if (s.st) return s.st.map(q => STAGES[q.k].name).join(', then ') + '. ' + s.len + '% of the usual length.'; return BODIES[s.b].name + ', ' + FUZES[s.f].name.toLowerCase() + ' fuze' + (s.f && s.v ? ' at ' + s.v + ' ' + FUZES[s.f].unit : '') + (s.fill ? ', ' + s.fill + '% filling' : ', no filling') + '.'; };
const PAINTS = [null, '#6f7a80', '#3f4a50', '#9aa39c', '#7c2f27', '#2e4a57', '#5f6242', '#c9c4b4', '#1f2326'];

const valueOf = b => b.t === 20 ? Math.max(20, Math.round(80 * Math.pow((b.cal || 120) / 120, 1.5))) : T[b.t].cost; // a block's worth in materials: bigger guns cost more
const blockMass = b => {
  const t = T[b.t], c = (b.real || b.cal || 100) / 1000;
  if (t.hang) return t.mass + (b.kg || 0); if (b.t === 20) return t.mass + 40000 * c * c;
  if (t.gunBarrel) return t.mass + 13800 * c * c * (t.bore || 1) * (b.many || 1);
  return t.mass;
};

/* ---------- gun maths ---------- */
const penOf = (g, v) => v * Math.sqrt(g.m) / (2400 * Math.sqrt(g.cal / 100)) * 100 * g.pk; // Krupp formula, mm
const turnRate = (t, mass, g) => { const r = RING[t.R]; return Math.max(2.5, r.rate * Math.min(1, r.cap / (mass + 1))) * (g ? g.s.aim : 1); }; // degrees a second
/* A load order: a list of { sh, n } on the firing piece, fired from the top and then again. One shell only = no list, just sh. */
const MAGL = 8, MAGN = 20;
function magOf(b) { const L = Array.isArray(b.mag) ? b.mag.slice(0, MAGL).map(q => ({ sh: q.sh, n: clamp(Math.round(q.n) || 1, 1, MAGN) })) : []; return L.length ? L : [{ sh: b.sh || 0, n: 1 }]; }
function setMag(b, L) { L = magOf({ mag: L }); b.sh = L[0].sh; if (L.length > 1) b.mag = L; else delete b.mag; return b; }
const magId = b => magOf(b).map(q => q.n + 'x' + shellId(q.sh)).join('+'), magTag = b => { const L = magOf(b); return L.map(q => (L.length > 1 && q.n > 1 ? q.n + ' ' : '') + shellTag(q.sh)).join(', '); };
const plain = sh => { if (typeof sh === 'number' || !sh) return sh || 0; const s = shellSpec(sh); if (s.st) return s.st.some(q => STAGES[q.k].ke) ? 1 : s.st[0].k === 5 ? 3 : 2; return s.b === 2 ? 3 : s.b === 0 || s.b === 4 ? (s.fill > 0 ? 1 : 0) : 2; }; // the standard shell nearest to a customized one
const hasShop = blocks => blocks.some(b => b.t === 54 && b.alive !== false), custom = b => magOf(b).some(q => typeof q.sh === 'object');
function loadGun(g, shop) { // work out every shell in the list; g.s is always the one in the barrel now
  g.L = (g.p.laser ? [{ sh: 0, n: 1 }] : magOf(g.p)).map(q => { const own = shop && typeof q.sh === 'object', sh = g.p.rail ? own ? q.sh : slug() : shop ? q.sh : plain(q.sh); return { sh, n: q.n, s: gunStats({ ...g.p, sh }) }; }); g.seq = []; g.L.forEach((q, i) => { for (let k = 0; k < q.n; k++) g.seq.push(i); });
  g.kg = g.p.laser ? .001 : g.seq.reduce((a, i) => a + g.L[i].s.m + g.L[i].s.mp, 0) / g.seq.length; if (g.L.length > 1) { const r = Math.max(3, Math.floor((400 + 4000 * g.p.ammo) / g.kg)); for (const q of g.L) q.s.rounds = r; } g.k = 0; g.s = g.L[0].s;
}
const MB = 1; // the most barrels a gun without a rotary drum can have
const nbOf = (b, rot) => rot ? (b.nb > 1 ? clamp(b.nb, 2, 8) : 6) : b.nb > 1 && b.nb <= MB ? b.nb : 1; // a gun that lost its drum goes back to one
const breechShare = p => p.rot ? Math.max(1, p.nb / 6) : p.nb; // how many barrels' worth of breech a gun needs: a rotary drum feeds up to 6 from one
const breechHold = n => 120 + 80 * n; // the calibre a firing piece holds with n breech blocks: 120 mm by itself, 200 mm with one, 80 mm more for each one after
const needBlocks = (cal, share, guns = 1) => Math.max(0, Math.ceil(((cal * Math.sqrt(share) - 120) / 80) * guns - 1e-6)); // breech blocks for that many barrels of that calibre
const GAS = .16; // how much of the firing piece one shot fills with gas
const railShot = (p, k) => { const m = Math.max(.6, k) /* k: the weight of the round next to a solid slug. A light one rides in a carrier, which has to be thrown too */ * Math.min(13 * Math.pow(p.cal / 100, 3), 22.5 * Math.pow(p.cal / 120, 1.5)) /* the real weight up to 120 mm. Above that the power a shot needs grows with the calibre, but not as fast as the weight, or no ship could carry a big one */, eff = .9 * (1 - Math.exp(-Math.max(.5, p.n) / 5)), E = Math.min(Math.max(1e6, (p.capac || 0) * CAPJ * p.ch), .5 * m * RAILV * RAILV / eff); return { E, v: Math.sqrt(2 * E * eff / m), t: E / (SLOWW + PULSEW * (p.pulse || 0)) }; };
let SLUG = null; const slug = () => SLUG || (SLUG = shellSpec({ b: 0, f: 0, fill: 0, name: 'Solid slug' }));
function gunStats(p) {
  if (p.laser) return IW.laserStats(p, gunStats({ ...p, laser: false, sh: 0, rot: false, nb: 1 }));
  if (p.rail) p = { ...p, sh: typeof p.sh === 'object' && p.sh ? p.sh : slug(), rot: false, brake: false, boost: false, evac: true };
  const six = p.rot ? p.nb || 6 : 1, mb = p.rot ? 1 : clamp(p.nb || 1, 1, MB), fL = p.fL || 0, fH = p.fH || 0, fJ = p.fJ || 0, drive = Math.min(p.drive || 0, p.load);
  const cal = p.cal / 1000, A = Math.PI * cal * cal / 4, Q = shellSpec(p.sh), len = Q.len / 100, x = Q.x, on = b => !!(x & b);
  const fill = Q.fill / 100 * (on(4) ? .9 : 1) * (on(8) ? .67 : 1) * (on(16) ? .75 : 1) * (on(32) ? .8 : 1), S = Q.st ? { m: .1 + Q.st.reduce((a, q) => a + STAGES[q.k].m * q.l / 100, 0), pen: 1 } : { m: roundW(Q), pen: [1 - .04 * Q.fill, .25 - .002 * Q.fill, .2, .1, 2.8 - .1 * Q.fill, .1, .1][Q.b] * (on(2) ? .96 : 1) };
  const m = 13 * Math.pow(p.cal / 100, 3) * S.m, mp = p.rail ? 0 : .35 * p.ch * 13 * Math.pow(p.cal / 100, 3), rs = p.rail ? railShot(p, S.m) : null;
  const L = Math.max(.5, p.n), Vc = mp / 700;
  const eff = 1 - Math.pow(Vc / (Vc + A * L), .25);            // gas expands down the bore
  const v0 = rs ? rs.v : Math.sqrt(2 * mp * 4e6 * eff / (m + mp / 3)) * (p.boost ? 1.08 : 1);
  const dart = Q.st ? Q.st.every(q => STAGES[q.k].b === 4) : Q.b === 4; // a stacked round is a dart only if there is nothing thicker in it
  const left = Q.st ? Q.st.reduce((a, q) => a + (STAGES[q.k].fw || 1) * q.l, 0) / Q.st.reduce((a, q) => a + q.l, 0) : fillLeft(Q);   // a light round loses its speed sooner
  const g = { cal: p.cal, sh: p.sh, nb: p.rot ? six : mb, n: p.n, m, mp, v0, k: .5 * AIR * .3 * A / (dart ? m : 13 * Math.pow(p.cal / 100, 3) * left) /* every round but a dart slows like a solid shot of its calibre, and sooner the lighter its filling makes it */ * (dart ? .12 : 1) * (on(1) ? 1.08 : 1) * (on(2) ? .8 : 1) * (on(4) ? .7 : 1) * (rs ? dart ? .45 : 1.5 : 1) /* out of a railgun: a long thin dart cuts through the air, a short thick slug that fast pushes a wall of it */, A, b: Q.b, f: Q.f, v: Q.v, pk: S.pen, cap: on(1), tandem: on(32), dm: Q.st ? 100 : BODIES[Q.b].dm, ra: on(8) ? 120 : 0, spec: Q };
  if (rs) { g.rail = 1; g.E = rs.E; if (Q.b === 0 || Q.b === 4) g.pk *= 1.5; }
  g.impulse = (m * v0 + mp * 1300) * (p.brake ? .6 : 1) * (p.boost ? 1.25 : 1) * (p.evac ? .92 : 1);
  g.reload = Math.max(p.rot ? Math.max(1 / 60, .12 / six) : .12 / mb, 3 * Math.pow(p.cal / 100, 1.6) * Math.sqrt(len) * Math.max(1, len / 1.6) /* longer than an ordinary shell can be: awkward to handle */ * (.75 + .25 * p.ch) / (1 + .6 * p.load * Math.min(1, 120 / p.cal)) / (1 + .4 * drive) / (p.rot ? six * 5 / 6 : 1 + .6 * (mb - 1)) /* barrels fire in turn while the others load */ / (p.evac ? 1.08 : 1)); if (rs) { g.fill = rs.t; g.reload = Math.max(g.reload * .5, rs.t); } /* no powder to handle, but the capacitors have to fill */
  g.rounds = Math.max(3, Math.floor((400 + 4000 * p.ammo) / (m + mp)));
  g.heat = 42 * p.ch * Math.pow(p.cal / 120, .55) * Math.sqrt(5 / (p.n + 3)) * (1 + .2 * fL - .35 * fH) / (p.rot ? six * 4 / 6 : 1 + .6 * (mb - 1));
  if (rs) g.heat *= 1.4;
  g.coolK = (.012 + .02 * p.vent) * Math.pow(120 / p.cal, .3) * (1 + .4 * fL - .2 * fH + 2 * fJ);
  g.buffer = 9e3 + 9e4 * p.recoil;
  g.kick = 2.2 * g.impulse / (g.impulse * .35 + g.buffer) * (1 - .15 * fH);       // extra spread per shot, mrad
  const cals = p.n * 1000 / p.cal;
  g.spread = (1.1 + 26 / (cals + 6)) * (1 + .2 * fL - .15 * fH) * (p.rot ? 1.15 : 1 + .05 * (mb - 1)) * (1 + .35 * Math.max(0, len - 1)) * (on(8) ? 1.25 : 1) / (1 + .35 * Math.min(4, p.fcs));
  g.push = g.impulse * (1 - .5 * g.buffer / (g.buffer + g.impulse));   // buffers soak up part of the shove on the ship
  g.clear = Math.exp(-g.reload / (6 / (1 + .6 * p.vent))); g.gas = p.evac ? 0 : GAS / (1 - (1 - GAS) * g.clear); g.evac = !!p.evac; g.rot = !!p.rot; g.aim = Math.min(3, 1 + .35 * (p.trav || 0));
  { const L = m / fillLeft(Q) * fillMix(Q, 1.35, 1, .5) * fill /* how much goes in is not how light it is */, w = Q.he + Q.inc + Q.emp; g.tnt = L * Q.he / w; g.inc = L * Q.inc / w; g.emp = L * Q.emp / w; g.frag = 0; if (on(16) && (Q.b === 1 || Q.b === 0 || Q.b === 3)) sleeve(g, m); g.load = g.tnt + g.inc + g.emp > 0 || g.frag > 0; }
  if (Q.st) stackStats(g, Q, on); else if (Q.b > 4) { const n = Q.n, cm = m * (Q.b === 5 ? .75 : .65) / n; g.kid = kidOf(cm, Q.b === 5 ? 1 : .1, Q.b === 5 ? .8 : 1, { tnt: g.tnt / n, inc: g.inc / n, emp: g.emp / n }); g.kids = n; }
  g.jet = Q.b === 2 ? 4.4 * p.cal * (1 - 1.2 * Math.max(0, Q.fill / 100 - .05)) : 0; g.spall = Q.b === 3 ? 1.4 * p.cal * Math.min(1, .4 + Q.fill / 50) : 0;
  g.pen = penAt(g, v0); const flat = !g.st && (g.jet || g.spall);
  const t1 = rangeTable(g); g.v1k = t1.v1k; g.pen1k = flat || penAt(g, t1.v1k); g.maxRange = t1.r[t1.r.length - 1];
  const dT = g.heat / (g.reload * (1 + .3 * g.gas)) / g.coolK; g.steady = 20 + dT;     // temperature if you hold the trigger
  return g;
}
const penAt = (g, v) => g.st ? Math.max(0, ...g.st.map(a => a.jet || a.spall || (a.ke ? penOf(a, v) : 0))) : g.jet || g.spall || penOf(g, v); // the most any part of it goes through
/* every stage of a stacked round gets figures of its own, as if it were a shell: World.stack hands them the hit one after the other */
function stackStats(g, Q, on) {
  const W = 13 * Math.pow(g.cal / 100, 3), room = (on(4) ? .9 : 1) * (on(8) ? .67 : 1) * (on(16) ? .75 : 1); g.tnt = g.inc = g.emp = 0;
  g.st = Q.st.map(q => { const K = STAGES[q.k], m = W * K.m * q.l / 100, a = { cal: g.cal, A: g.A, k: g.k, m, b: K.b, ke: K.ke || 0, key: K.key, f: K.ke ? 1 : 0, v: 0, d: q.d, pk: (K.pk || .2) * (on(2) ? .96 : 1), dm: BODIES[K.b].dm, cap: g.cap, tnt: m * (K.tnt || 0) * room, inc: m * (K.inc || 0) * room, emp: m * (K.emp || 0) * room, frag: 0, jet: 0, spall: 0 };
    if (g.rail && K.ke) { a.rail = 1; a.pk *= 1.5; } a.load = a.tnt + a.inc + a.emp > 0; const big = clamp(.6 + .4 * q.l / 60, .6, 1.2);
    if (K.key === 'HEAT') a.jet = 4.4 * g.cal * big; if (K.key === 'HESH') a.spall = 1.4 * g.cal * Math.min(1, big); if (on(16) && K.key === 'HE') sleeve(a, m);
    if (K.n) { a.kids = K.n; a.kid = kidOf(m * (K.b === 5 ? .75 : .65) / K.n, K.b === 5 ? 1 : .1, K.b === 5 ? .8 : 1, { tnt: a.tnt / K.n, inc: 0, emp: 0 }); }
    g.tnt += a.tnt; g.inc += a.inc; g.emp += a.emp; g.frag = Math.max(g.frag, a.frag); if (a.frag) g.kid = a.kid; return a; });
  g.load = g.tnt + g.inc + g.emp > 0;
}
// a pellet, a splinter or a bomblet: a small shell of its own
function kidOf(m, pk, df, load) { const cal = 130 * Math.cbrt(m / 13), c = cal / 1000, A = Math.PI * c * c / 4, has = load.tnt + load.inc + load.emp > 0; return { cal, m, mp: 0, A, k: .5 * AIR * .45 * A / m, b: has ? 1 : 0, f: 0, v: 0, pk, dm: 160 * df, tnt: load.tnt || 0, inc: load.inc || 0, emp: load.emp || 0, load: has, kid: null, small: true }; }
const RT = new Map();
function rangeTable(g) {
  if (g.laser) return { e: [0, 0], r: [0, g.maxRange], t: [0, 0], v1k: g.v0 };
  const key = Math.round(g.v0) + '|' + Math.round(g.k * 1e8) + '|' + (g.ra || 0);
  let t = RT.get(key); if (t) return t;
  t = { e: [], r: [], t: [], v1k: g.v0 };
  const DT = 1 / 60; let last = 0;
  for (let i = 0; i < 34; i++) {
    const e = i === 0 ? 0 : .0012 * Math.pow(1.2, i); if (e > .62) break;
    let x = 0, y = 0, vx = g.v0 * Math.cos(e), vy = g.v0 * Math.sin(e), tt = 0, py = 0, px = 0;
    if (e > 0) do {
      const v = Math.hypot(vx, vy), a = g.k * v - (g.ra && tt < 2 ? g.ra / v : 0); vx -= vx * a * DT; vy -= vy * a * DT + GRAV * DT;
      px = x; py = y; x += vx * DT; y += vy * DT; tt += DT;
      if (px < 1000 && x >= 1000) t.v1k = Math.hypot(vx, vy);
    } while (y > 0 && tt < 90);
    const f = e > 0 && py > y ? py / (py - y) : 1, r = e > 0 ? px + (x - px) * f : 0;
    if (i && r <= last) break; last = r;
    t.e.push(e); t.r.push(r); t.t.push(Math.max(0, tt - DT * (1 - f)));
  }
  if (RT.size > 400) RT.clear();
  RT.set(key, t); return t;
}
function elevFor(g, R) {
  const t = rangeTable(g), n = t.r.length; if (R >= t.r[n - 1]) return null;
  let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; t.r[m] <= R ? a = m : b = m; }
  const f = (R - t.r[a]) / (t.r[b] - t.r[a]);
  return { e: t.e[a] + (t.e[b] - t.e[a]) * f, t: t.t[a] + (t.t[b] - t.t[a]) * f };
}

/* ---------- missiles and torpedoes ----------
   One system: a launcher, a line of launch tubes in front of it, and racks with spares. What it fires is put together from half-metre sections, like the shells:
   k 0 missile, 1 torpedo; d width in mm; g guidance; dep how deep a torpedo runs; len its length in half metres, 0 = as long as its sections; then how many sections of each part */
const GUIDE = [
  { key: 'none', name: 'Straight', desc: 'No guidance. It turns to where you aimed when it left, then goes straight on. Cheap and short.' },
  { key: 'seek', name: 'Homing', desc: 'Finds its own way to the ship you locked on to, or to the first enemy it sees. A missile needs a radar or thermal sight on your ship, a torpedo a sonar.' },
  { key: 'wire', name: 'Steered', desc: 'Goes where you point the crosshair, all the way in. Keep aiming until it hits.' },
  { key: 'laser', name: 'Laser guided', desc: 'Goes to the spot of a guidance laser on your ship. The laser follows your crosshair, or stays on the locked ship (L switches). Missiles only.' }];
const MPARTS = [
  { k: 'he', name: 'Explosive', desc: 'A big blast.' }, { k: 'ap', name: 'Shaped charge', desc: 'A jet through armour, and a small blast. More of them, or a wider body, go through more.' }, { k: 'inc', name: 'Incendiary', desc: 'Sets the ship on fire.' }, { k: 'emp', name: 'EMP', desc: 'Knocks out electronics.' },
  { k: 'fuel', name: 'Fuel', desc: 'Faster and farther.' }, { k: 'fin', name: 'Steering fins', desc: 'Turns quicker.' }, { k: 'arm', name: 'Armoured skin', desc: 'Harder to shoot down.' }];
const MRECIPES = [['Rocket', { k: 0, g: 0, d: 300, he: 1, fuel: 1 }], ['Sea skimmer', { k: 0, g: 1, d: 350, he: 2, fuel: 2, fin: 1 }], ['Laser missile', { k: 0, g: 3, d: 350, ap: 1, he: 1, fuel: 2, fin: 1 }], ['Steered missile', { k: 0, g: 2, d: 350, ap: 1, he: 1, fuel: 2, fin: 1 }], ['EMP missile', { k: 0, g: 1, d: 350, emp: 2, fuel: 2, fin: 1 }], ['Fire missile', { k: 0, g: 1, d: 350, inc: 2, fuel: 2, fin: 1 }], ['Torpedo', { k: 1, g: 0, d: 500, he: 3, fuel: 2 }], ['Homing torpedo', { k: 1, g: 1, d: 500, he: 2, fuel: 3, fin: 1 }], ['Steered torpedo', { k: 1, g: 2, d: 500, he: 2, fuel: 3, fin: 1 }],
  ['Small homing missile', { k: 0, g: 1, d: 150, he: 1, fuel: 1, fin: 1 }], ['Heavy missile', { k: 0, g: 1, d: 900, he: 2, fuel: 2, fin: 1 }], ['Heavy torpedo', { k: 1, g: 1, d: 900, he: 2, fuel: 3 }]].map(([name, m]) => ({ name, m }));
function misSpec(m) { if (m && m.ok) return m; if (m && +m.k === 2) return IW.bombSpec(m); m = m || MRECIPES[1].m; const n = k => Math.round(lim(m[k], 0, 12, 0)), k = +m.k === 1 ? 1 : 0; let g = Math.round(lim(m.g, 0, 3, 0)); if (k && g === 3) g = 2; const s = { ok: 1, k, g, d: Math.round(lim(m.d, 100, 1200, 350) / 10) * 10, dep: Math.round(lim(m.dep, 1, 10, 2)), len: +m.len ? Math.round(lim(m.len, 2, 16, 0)) : 0, name: String(m.name || '').replace(/[<>&"]/g, '').slice(0, 24) }; for (const p of MPARTS) s[p.k] = n(p.k); s.fuel = Math.max(1, s.fuel); return s; }
const misParts = m => { const s = misSpec(m); return 1 + (s.g ? 1 : 0) + MPARTS.reduce((a, p) => a + s[p.k], 0); }, misSize = m => misSpec(m).len || misParts(m), misId = m => JSON.stringify(misSpec(m));
const misTag = m => { const s = misSpec(m); if (s.name) return s.name; if (s.k === 2) return IW.bombTag(s); const r = MRECIPES.find(q => misId(q.m) === misId({ ...s, ok: 0, dep: 2 })); return r ? r.name : (['Straight', 'Homing', 'Steered', 'Laser'][s.g] + (s.emp > s.he + s.ap ? ' EMP' : s.inc > s.he + s.ap ? ' fire' : s.ap > s.he ? ' armour-piercing' : '') + (s.k ? ' torpedo' : ' missile')); };
const MST = new Map();
function misStats(m) {
  const s = misSpec(m); if (s.k === 2) return IW.bombStats(s); const id = misId(s), o = MST.get(id); if (o) return o; const n = misSize(s), n0 = misParts(s), fx = s.g ? 2 : 1, fix = n < n0 ? Math.min(fx, n * Math.max(.5, fx / n0)) : fx, q = (n - fix) / (n0 - fx); /* q: how much of each section there is room for. The motor and the seeker keep their size until there is hardly any space left */
  const a = {}; for (const p of MPARTS) a[p.k] = s[p.k] * q; const r = s.d / 2000, sec = Math.PI * r * r * .5 * 1500, mass = sec * (n + a.arm), f = a.fuel / n, g = { s, k: s.k, n, n0, fix, q, arm: a.arm, len: n / 2, cal: s.d, m: mass, b: 1, f: 0, v: 0, df: 1, load: true, small: false, kid: null };
  g.kg = Math.round(mass + [0, 120, 40, 40][s.g] * Math.min(1, (s.d / 200) ** 2)); g.tnt = sec * (.35 * a.he + .1 * a.ap); g.inc = sec * .5 * a.inc; g.emp = sec * .4 * a.emp; g.jet = a.ap ? 2.6 * s.d * Math.sqrt(a.ap) : 0; g.tnt = g.tnt || (g.inc || g.emp ? 0 : 1);
  if (s.k) { g.sp = 14 + 22 * Math.pow(f, .7); g.time = 40 + 200 * f; g.turn = Math.min(36, 8 + 7 * a.fin); } else { g.sp = 110 + 240 * Math.pow(f, .7); g.time = 8 + 40 * f; g.turn = Math.min(75, 18 + 14 * a.fin); }
  g.range = g.sp * g.time * .95; g.hp = Math.round((s.k ? 90 : 25) * (s.d / 350) + 45 * a.arm); g.reload = 8 + (s.d > 600 ? 40 + g.kg / 80 : g.kg / 25); if (MST.size > 300) MST.clear(); MST.set(id, g); return g;
}
const isLau = t => !!(T[t] && T[t].lau);
function misFor(t, m) { // a missile made to fit this kind of launcher (or rail)
  const L = T[t] && T[t].lau, bomb = m && +m.k === 2; if (bomb && !L) return misSpec(m); const o = L || T[62].lau, s = misSpec(bomb || !m ? L && (L.four || L.big) ? MRECIPES.find(r => r.name === (L.four ? 'Small homing missile' : 'Heavy missile')).m : null : m), d = clamp(s.d, o.lo, o.hi); return d === s.d ? s : misSpec({ ...s, ok: 0, d }); }
function quadsOf(blocks, grid) { // the 2x2 squares of large launchers. b.q = 1 to 4 which quarter it is, + 8 = settled for the rest of the battle
  const by = new Map(), half = [], L = []; blocks.forEach((b, i) => { if (!T[b.t].quad) return; if (b.alive === undefined || !b.q) b.q = 0; if (b.t === 244 && b.alive !== false) L.push(i); });
  const dot = (b, v) => b.x * v[0] + b.y * v[1] + b.z * v[2], uv = b => UV[b.r] || UV[0];
  L.sort((i, j) => dot(blocks[i], uv(blocks[i])[1]) - dot(blocks[j], uv(blocks[j])[1]) || dot(blocks[i], uv(blocks[i])[0]) - dot(blocks[j], uv(blocks[j])[0]) || i - j);
  const used = new Set(); for (const i of L) { const b = blocks[i]; if (used.has(i) || b.q & 8 && (b.q & 7) !== 1) continue; const [U, V] = uv(b), c = [0, 1, 2, 3].map(q => at(grid, b.x + U[0] * (q & 1) + V[0] * (q >> 1), b.y + U[1] * (q & 1) + V[1] * (q >> 1), b.z + U[2] * (q & 1) + V[2] * (q >> 1)));
    if (!c.every((j, q) => j >= 0 && blocks[j].t === 244 && blocks[j].alive !== false && blocks[j].r === b.r && blocks[j].grp === b.grp && !used.has(j) && (b.q & 8 ? blocks[j].q === q + 9 : !(blocks[j].q & 8)))) continue;
    c.forEach((j, q) => { used.add(j); blocks[j].q = q + 1 + (b.alive === undefined ? 0 : 8); }); by.set(i, c); }
  for (const i of L) if (!used.has(i)) half.push(i); return { by, half }; }
function findLaunchers(blocks, grid) { // each launcher with its tubes and its share of the racks it touches
  const out = [], vis = new Map(), Q = quadsOf(blocks, grid); blocks.forEach((b, i) => { const K = T[b.t].lau; if (!K || b.alive === false || K.big && !Q.by.has(i)) return; const d = DIRS[b.r] || DIRS[0], cells = K.big ? Q.by.get(i) : null, tubes = []; let n = 8;
    (cells || [i]).forEach((ci, q) => { const o = blocks[ci]; let m = 0; for (let k = 1; k <= 8; k++) { const j = at(grid, o.x + d[0] * k, o.y + d[1] * k, o.z + d[2] * k); if (j < 0 || blocks[j].t !== K.tube || blocks[j].grp !== b.grp) break; blocks[j].r = b.r; if (cells) blocks[j].q = q + 1; tubes.push(j); m++; } n = Math.min(n, m); });
    let c = vis.get(i); if (!c) { c = { n: 0, racks: 0, ciws: 0, parts: [] }; const st = [i], seen = new Set(st); while (st.length) { const q = st.pop(), u = blocks[q]; c.parts.push(q); if (isLau(u.t)) { if (!T[u.t].quad || Q.by.has(q)) { c.n++; vis.set(q, c); } } else if (u.t === 64) c.racks++; else if (u.t === 70 && !u.out) c.ciws++; for (const e of N6) { const j = at(grid, u.x + e[0], u.y + e[1], u.z + e[2]); if (j < 0 || seen.has(j) || !T[blocks[j].t].mis || blocks[j].grp !== b.grp) continue; seen.add(j); st.push(j); } } }
    const g = misStats(misFor(b.t, b.ms)), num = b.num || 0, td = tdOf(b.td), per = clamp(Math.floor(3000 / g.kg), 1, K.four ? 48 : 12), [U, V] = UV[b.r] || UV[0], h = K.big ? .5 : 0; out.push({ bi: i, t: b.t, four: K.four, big: K.big, cells, num, td, grp: b.grp, dir: b.r || 0, x: b.x + (U[0] + V[0]) * h, y: b.y + (U[1] + V[1]) * h, z: b.z + (U[2] + V[2]) * h, n, tubes, c, g, max: (K.four ? 4 : 1) + Math.floor(per * c.racks / c.n), reload: Math.max(4, g.reload / (1 + .6 * c.racks / c.n)), long: g.n > n * 2 }); }); const all = IW.findHangs ? out.concat(IW.findHangs(blocks, grid)) : out; all.half = Q.half; return all;
}
const lasersOf = (blocks, grid) => blocks.filter(b => b.t === 65 && b.alive !== false && !b.out && DIRS.slice(0, 5).filter(e => at(grid, b.x + e[0], b.y + e[1], b.z + e[2]) < 0).length > 1).length;
const steer = (d, u, a) => { const l = Math.hypot(...u) || 1; u = u.map(v => v / l); const c = clamp(d[0] * u[0] + d[1] * u[1] + d[2] * u[2], -1, 1), t = Math.acos(c); if (t <= a) return u; if (t > 3.1) u = [u[0] + u[2] * .1, u[1], u[2] - u[0] * .1]; const f = Math.sin(a) / Math.sin(t), e = Math.sin(t - a) / Math.sin(t), o = d.map((v, i) => v * e + u[i] * f), n = Math.hypot(...o) || 1; return o.map(v => v / n); };

/* ---------- layout analysis, shared by the shipyard and by live ships ---------- */
const N6 = DIRS;
function makeGrid(blocks) { const g = new Int32Array(NCELL).fill(-1); blocks.forEach((b, i) => { if (b.alive !== false) g[cid(b.x, b.y, b.z)] = i; }); return g; }
function at(grid, x, y, z) { return inGrid(x, y, z) ? grid[cid(x, y, z)] : -1; }

/* Gun numbers: the player gives a gun a number from 1 to 9 and picks in battle which numbers fire. Without one, main guns are 1 and light guns 2.
   A gun or launcher with a point defence computer and no number is there for defence alone. */
/* ---------- which way a part is turned ----------
   ORI = the 24 ways a cube can stand, each a rotation whose columns are where its own port, top and front go. The first six point the front the way DIRS[r] goes (so r means what it always meant), the others also roll it.
   T[t].turn says how b.r is read:
   'dir'  = 6 ways, r is the way it points: guns, barrels, launchers, propellers, wheels ...
   'ring' = 6 ways, r = 0 stands on the deck, RUP[r] is the way its top points: turret rings and the main rotor
   'free' = all 24. 'auto' = engine parts: 0 turns to its neighbours by itself, 1 to 23 as ORI, 24 = kept as built
   'wing' = all 24, but r 1 is a wing stood upright, as it always was. T[t].rots0 = how many ways there were before 1.76, for old ship codes */
const mkM = (y, z) => [y[1] * z[2] - y[2] * z[1], y[0], z[0], y[2] * z[0] - y[0] * z[2], y[1], z[1], y[0] * z[1] - y[1] * z[0], y[2], z[2]].map(v => v || 0), colOf = (M, i) => [M[i], M[i + 3], M[i + 6]], dirIx = v => DIRS.findIndex(d => d[0] === v[0] && d[1] === v[1] && d[2] === v[2]), sameM = (A, B) => A.every((v, i) => v === B[i]);
const ORI = [0, 1, 2, 3].map(d => mkM(DIRS[4], DIRS[d])).concat([mkM(DIRS[2], DIRS[4]), mkM(DIRS[0], DIRS[5])]); for (let z = 0; z < 6; z++) for (let y = 0; y < 6; y++) { if (DIRS[y].some((v, i) => v && DIRS[z][i])) continue; const M = mkM(DIRS[y], DIRS[z]); if (!ORI.some(q => sameM(q, M))) ORI.push(M); }
const RUP = [4, 0, 1, 2, 3, 5], RORI = RUP.map(u => mkM(DIRS[u], DIRS[u === 0 ? 5 : u === 2 ? 4 : 0])), AORI = [...ORI, ORI[0]], WUP = [0, -1, 0, 1, 0, 0, 0, 0, 1], WORI = [ORI[0], WUP, ...ORI.filter((M, i) => i && !sameM(M, WUP))], WAYS = { dir: ORI.slice(0, 6), ring: RORI, free: ORI, auto: AORI, wing: WORI };
for (const [k, L] of Object.entries({ dir: [14, 61, 62, 63, 242, 243, 244, 245, 20, 21, 22, 45, 46, 47, 48, 49, 50, 66, 303, 305, 301, 152, 153, 154, 155, 156, 159, 161, 162], ring: [28, 29, 30, 160], wing: [157, 158] })) for (const i of L) T[i].turn = k;
for (let i = 1; i < 400; i++) { const t = T[i]; if (!t) continue; t.rots0 = t.rots; if (!t.turn && !t.port && !t.wedge && !t.shp && !t.len && ![1, 2, 3, 4, 9, 57, 78, 237, 246].includes(i)) t.turn = t.eng || t.stm || i === 59 || i === 12 ? 'auto' : 'free'; if (t.turn) t.rots = WAYS[t.turn].length; } /* plain cubes and steam pipes are the same from every side, and a shaft has two equal ends */
const oriOf = b => { const L = WAYS[T[b.t].turn]; return L ? L[b.r || 0] || L[0] : ORI[0]; }, facing = b => T[b.t].turn === 'dir' ? DIRS[b.r || 0] || DIRS[0] : colOf(oriOf(b), 2), topOf = b => colOf(oriOf(b), 1);
/* the number of the way M among those a kind of block has. was = the one it comes from: a part that turns by itself goes on doing so */
const wayOf = (t, M) => { const k = T[t].turn, L = WAYS[k], i = L.findIndex(q => k === 'dir' ? [2, 5, 8].every(j => q[j] === M[j]) : k === 'ring' ? [1, 4, 7].every(j => q[j] === M[j]) : sameM(q, M)); return k === 'auto' && !i ? 24 : Math.max(0, i); };
const mulM = (A, B) => [0, 1, 2].flatMap(i => [0, 1, 2].map(j => A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j] || 0));
const YAW4 = [0, 1, 2, 3].map(d => ORI[d]), yawPart = (b, q) => { const r = b.r || 0; return !T[b.t].turn || T[b.t].turn === 'auto' && !r ? r : wayOf(b.t, mulM(YAW4[q & 3], oriOf(b))); }; // after q quarter turns to port
const mirPart = b => { const r = b.r || 0; if (!T[b.t].turn || T[b.t].turn === 'auto' && !r) return r; const M = oriOf(b); return wayOf(b.t, M.map((v, i) => (i < 3 ? -1 : 1) * (i % 3 ? 1 : -1) * v || 0)); }; // on the other side of the ship
/* A turret ring that does not stand on the deck, and a gun that points up or down, work out their aim in a frame of their own: X, Y, Z in ship coordinates, Y the axis it turns round. None = the ordinary one */
const frameOf = M => ({ X: colOf(M, 0), Y: colOf(M, 1), Z: colOf(M, 2) }), UPF = frameOf(ORI[0]), dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], intoF = (F, v) => [dot3(v, F.X), dot3(v, F.Y), dot3(v, F.Z)], outF = (F, v) => [0, 1, 2].map(i => F.X[i] * v[0] + F.Y[i] * v[1] + F.Z[i] * v[2]);
const ringF = r => r.ring !== undefined ? r.F || null : T[r.t].ring && r.r ? frameOf(oriOf(r)) : null; // r = a ring block or a turret
/* where a place lies seen from a ring: [across, above it, along]. For a ring on the deck that is x, y, z */
const fromRing = (r, x, y, z) => { const F = ringF(r); return F ? intoF(F, [x - r.x, y - r.y, z - r.z]) : [x - r.x, y - r.y, z - r.z]; }, inRing = (r, b, R = T[r.t] ? T[r.t].ring : r.R) => { const q = fromRing(r, b.x, b.y, b.z); return Math.abs(q[0]) <= R && Math.abs(q[2]) <= R; }, aboveRing = (r, b) => fromRing(r, b.x, b.y, b.z)[1] > 0;
const spinAbout = (A, v, a) => { const c = Math.cos(a), s = Math.sin(a), k = dot3(A, v) * (1 - c); return [v[0] * c + (A[1] * v[2] - A[2] * v[1]) * s + A[0] * k, v[1] * c + (A[2] * v[0] - A[0] * v[2]) * s + A[1] * k, v[2] * c + (A[0] * v[1] - A[1] * v[0]) * s + A[2] * k]; };
const onAxis = (dir, t) => Math.abs(dot3(DIRS[dir], t.F ? t.F.Y : DIRS[4])) > .5; // it points along the axis of its turret
function gunFrame(dir, t) { if (!t) return dir < 4 ? null : frameOf(ORI[dir]); if (!t.F && dir < 4) return null; const F = t.F || UPF, Z = DIRS[dir], ax = onAxis(dir, t), f = frameOf(mkM(ax ? F.Z : F.Y, Z)); f.ax = ax; return f; }
/* how far a turret has to turn from straight for a gun or launcher that points to dir to look along l (ship coordinates) */
function turnWant(t, dir, l) { const d = DIRS[dir]; if (!t.F && dir < 4) return wrap(Math.atan2(l[0], l[2]) - Math.atan2(d[0], d[2])); const F = t.F || UPF, L = intoF(F, l), D = intoF(F, d); return Math.abs(D[1]) > .5 ? Math.atan2(L[0], L[2]) : wrap(Math.atan2(L[0], L[2]) - Math.atan2(D[0], D[2])); }
/* A way round in which a part has no use. '' = it works */
function idleWay(b) { const r = b.r || 0; if (!r || !T[b.t].turn) return ''; const t = b.t, M = oriOf(b);
  if (t >= 152 && t < 157) return r > 3 ? 'A wheel or suspension has to stick out sideways to reach the ground.' : ''; if (t === 161) return r > 3 ? 'A tail rotor has to push sideways.' : ''; if (t === 15) return Math.abs(M[0]) < 1 ? 'A rudder has to stand upright, along the ship.' : ''; if (t === 157 || t === 158) return Math.abs(M[8]) < 1 ? 'A wing has to lie along the way you fly.' : '';
  if (t === 300 || t === 164 || t === 165) return M[4] < 1 ? t === 300 ? 'A mortar has to stand on its base.' : 'Bombs fall down, so a bomb mount or bay has to face down.' : ''; if (t === 292 || t === 293) return M[5] < 0 ? 'The rails of a mine layer cannot point straight up.' : ''; return ''; }
/* Hull inside a ring's square that is really the deck round it: it joins hull of the ship outside that square, level with it, or hangs under such a piece.
   Gives the numbers of the blocks, for the ring at r with half width R */
function deckIn(B, grid, r, R) {
  const F = ringF(r), low = F ? dirIx(F.Y.map(v => -v || 0)) : 5, side = [0, 1, 2, 3, 4, 5].filter(i => !dot3(DIRS[i], DIRS[low])), inn = b => inRing(r, b, R), under = b => !aboveRing(r, b), hull = b => T[b.t].cat === 'Hull' && b.alive !== false, out = new Set(), st = [];
  for (let i = 0; i < B.length; i++) { const b = B[i]; if (under(b) || b.fr || !inn(b) || !hull(b)) continue; for (const d of side) { const j = at(grid, b.x + DIRS[d][0], b.y + DIRS[d][1], b.z + DIRS[d][2]); if (j < 0 || inn(B[j]) || !hull(B[j]) || B[j].fr === 1 || B[j].grp >= 0) continue; out.add(i); st.push(i); break; } }
  while (st.length) { const u = B[st.pop()]; for (const d of [...side, low]) { const j = at(grid, u.x + DIRS[d][0], u.y + DIRS[d][1], u.z + DIRS[d][2]); if (j < 0 || out.has(j)) continue; const b = B[j]; if (under(b) || b.fr || !inn(b) || !hull(b)) continue; out.add(j); st.push(j); } }
  return out; }
/* new rings among the blocks L that go on the ship B: the deck that is already there stays with the ship */
function keepDeck(B, grid, L) { const all = new Set(); for (const r of L) { if (!T[r.t].ring) continue; for (const i of deckIn(B.map(b => b.grp >= 0 ? { ...b, fr: 1 } : b), grid, r, T[r.t].ring)) all.add(i); } return all; }
/* The way a part points after a quarter turn. ax: 'y' spins it on the deck, 'x' tips it over its front or back, 'z' over its side. The same number back = that turn changes nothing */
const ABOUT = { y: [1, 2, 3, 0, 4, 5], x: [4, 1, 5, 3, 2, 0], z: [0, 5, 2, 4, 1, 3] };
function turnAbout(t, r, ax) {
  const Q = T[t], M = ABOUT[ax]; if (Q.port) { let m = 0; const o = PORTS[t][r]; if (o === 63) return PORTS[t].findIndex((v, i) => i && v === (ax === 'y' ? bits([1, 3]) : ax === 'x' ? bits([4, 5]) : bits([0, 2]))); for (let i = 0; i < 6; i++) if (o >> i & 1) m |= 1 << M[i]; return Math.max(0, PORTS[t].indexOf(m)); }
  if (Q.shp) { const S = SHP[Q.shp]; if (!Q.len || ax !== 'y') return S[{ y: 'spin', x: 'tip', z: 'lean' }[ax]][r]; const v = S.spin[r], o = [r]; while (o.length < 4) o.push(S.spin[o[o.length - 1]]); return v === Math.min(...o) ? (v + 24) % 48 : v; } /* a long corner changes hands after a full turn */
  if (Q.len) return Q.wedge ? LONGW.findIndex(w => w[0] === M[LONGW[r][0]] && w[1] === M[LONGW[r][1]]) : M[r];
  if (Q.wedge) return wedgeRot(M[WEDGES[r][0]], M[WEDGES[r][1]]);
  if (Q.turn) return wayOf(t, mulM(mkM(DIRS[M[4]], DIRS[M[0]]), oriOf({ t, r })));
  if (Q.rots === 5) { if (ax === 'y') return r === 4 ? 4 : M[r]; let v = M[r]; if (v === 5) v = M[v]; return v; } if (Q.rots === 4) return ax === 'y' ? r + 1 & 3 : r; return ax === 'y' ? (r + 1) % Q.rots : r; }
const guard = g => !g.num && !!(g.p ? g.p.cw : g.c.ciws), gunNum = (g, main) => g.num || (guard(g) ? 0 : g.s.cal >= main * .75 ? 1 : 2);
/* How well a defence gun stops something, after it2's reference. d = its diameter in mm, v = its speed.
   It can be shot at from min(range of the gun, K * sqrt(d)) metres until 200 m away. Stopping it takes: react and turn + spread / d + armour * d seconds.
   As much time as that is an even chance, 1.3 times as much nearly always works, .72 times hardly ever does. The figures fit the 20 mm point defence gun with a basic radar. */
const defK_ = { bare: 110, basic: 220, best: 320 }, radarK = (det, dc) => { const D = det.types; return det.dr ? dc ? defK_.best : defK_.basic : dc && (D[32] || D[33] || D[34]) ? defK_.basic : defK_.bare; }, defRange = s => Math.min(s.maxRange * .8, 1800 * Math.pow(s.cal / 20, .35));
const workTime = (s, d, arm = 0) => 18 * s.spread * Math.pow(s.reload / .02, .75) / (s.f === 4 && !s.small ? 3 : 1) / d + .0018 * (20 / s.cal) * Math.sqrt(s.reload / .02) * d * (1 + arm / 2), slewTime = (rate, a, dc) => (dc ? .3 : .45) + a / rate;
const chanceOf = x => 1 / (1 + Math.exp(-10 * (x - 1))), luck = () => { const r = clamp(Math.random(), .003, .997); return 1 + Math.log(r / (1 - r)) / 10; }; // luck: how many times the usual effort this one will take
const defChance = (s, K, d, v, R, rate, a, dc) => chanceOf((Math.min(R, defRange(s), K * Math.sqrt(d)) - 200) / v / (slewTime(rate, a, dc) + workTime(s, d)));
const TD0 = [40, 1000, 0, 3000], tdOf = t => { const L = Array.isArray(t) && t.length === 4 ? t.map((v, i) => i < 2 ? clamp(Math.round(v / 10) * 10 || 10, 10, 1000) : clamp(Math.round(v / 50) * 50 || 0, 0, 3000)) : TD0.slice(); if (L[1] < L[0]) L[1] = L[0]; if (L[3] < L[2]) L[3] = L[2]; return L; }; // which targets a defence weapon takes: smallest and largest diameter, slowest and fastest
const wanted = (t, d, v) => d >= t[0] && (d <= t[1] || t[1] >= 1000) && v >= t[2] && (v <= t[3] || t[3] >= 3000);
/* How far a turret can turn before a part that sticks out runs into the ship. The base turns inside its own ring, so only what reaches over the edge counts:
   barrels, arms, tubes. Masts give way, and so do the overhanging parts of other turrets. null = all the way round, else { lo, hi, at } in radians from straight as built */
function arcOf(blocks, grid, turrets, t) {
  const C = new Map(); let far = 0; for (const m of t.members) { const b = blocks[m]; if (b.alive === false || b.t === 18) continue; const [x, y, z] = fromRing(t, b.x, b.y, b.z); if (Math.max(Math.abs(x), Math.abs(z)) <= t.R) continue; C.set(cid(b.x, b.y, b.z), [x, t.F ? y : b.y, z]); far = Math.max(far, Math.hypot(x, z)); }
  if (!C.size) return null; const L = [...C.values()].sort((a, b) => Math.hypot(b[0], b[2]) - Math.hypot(a[0], a[2])), st = Math.min(.035, .3 / far), TURN = Math.PI * 2;
  const hit = a => { const c = Math.cos(a), s = Math.sin(a); for (const [x, y, z] of L) { const X = (t.F ? 0 : t.x) + x * c + z * s, Z = (t.F ? 0 : t.z) - x * s + z * c, i = Math.round(X), k = Math.round(Z); if (Math.abs(X - i) > .38 || Math.abs(Z - k) > .38) continue; let j; if (t.F) { const q = outF(t.F, [i, y, k]); j = at(grid, t.x + q[0], t.y + q[1], t.z + q[2]); } else j = at(grid, i, y, k); if (j < 0) continue; const b = blocks[j]; if (b.alive === false || b.t === 18) continue; if (b.grp >= 0) { const o = turrets[b.grp]; if (o === t || !inRing(o, b)) continue; } return j; } return -1; };
  const go = d => { for (let a = st; a < TURN; a += st) { const j = hit(d * a); if (j >= 0) return [d * (a - st), j]; } return null; };
  const p = go(1); if (!p) return null; const n = go(-1) || [0, p[1]]; return { lo: n[0], hi: p[0], at: [n[1], p[1]] }; }
/* the way from where a turret points to where it should: [how far to turn, does it get there]. It goes round the free way, even if that is the long way */
function swingTo(t, want) {
  const A = t.arc; if (!A) return [wrap(want - t.yaw), true]; let e = null; for (let k = -1; k < 2; k++) { const w = wrap(want) + k * Math.PI * 2; if (w >= A.lo - .004 && w <= A.hi + .004 && (e === null || Math.abs(w - t.yaw) < Math.abs(e))) e = w - t.yaw; } if (e !== null) return [e, true];
  return [(Math.abs(wrap(want - A.lo)) < Math.abs(wrap(want - A.hi)) ? A.lo : A.hi) - t.yaw, false]; }
function turnTo(t, dt) { const [e, ok] = swingTo(t, t.want), m = clamp(e, -t.rate * dt, t.rate * dt); t.err = ok ? e : wrap(t.want - t.yaw); t.shut = !ok; t.yaw = t.arc ? t.yaw + m : wrap(t.yaw + m); }
function findTurrets(blocks, grid) {
  for (const b of blocks) b.grp = -1;
  const out = [], rings = blocks.map((b, i) => i).filter(i => T[blocks[i].t].ring).sort((a, b) => blocks[a].y - blocks[b].y);
  const fits = (b, r, R) => inRing(r, b, R) && aboveRing(r, b);
  for (const ri of rings) {
    const r = blocks[ri]; if (r.grp >= 0) continue;
    const R = T[r.t].ring, id = out.length, F = ringF(r), A = F ? F.Y : DIRS[4], members = [], st = [[r.x + A[0], r.y + A[1], r.z + A[2]]];
    while (st.length) {
      const [x, y, z] = st.pop(); if (F ? !aboveRing(r, { x, y, z }) : y <= r.y) continue;
      const i = at(grid, x, y, z); if (i < 0) continue; const b = blocks[i]; if (b.grp >= 0) continue;
      const inside = T[b.t].len ? pieceCells(b).every(c => fits(c, r, R)) : inRing(r, b, R); // a long piece turns with it as a whole, or not at all
      if (b.fr === 2 || !inside && b.fr !== 1 && !T[b.t].gunBarrel && !T[b.t].tube) continue; // fr: the builder said where it belongs. 1 = to the turret it touches, however far out, 2 = to the ship
      b.grp = id; members.push(i); for (const d of N6) st.push([x + d[0], y + d[1], z + d[2]]);
    }
    out.push({ ring: ri, members, x: r.x, z: r.z, y: r.y, R, yaw: 0, want: 0, F });
  }
  return out;
}
/* Recoil: every shot loads the turret (or a fixed gun and what is linked to it) with its kick, the mount takes it in at a steady rate, and at its limit no gun on it fires until most of it is gone. */
const RCBASE = 2e4, RCBUF = 1.5e5, RCMAX0 = 1e5, RCMAX = 2e6, RCGO = .3; // newtons taken in without and by each buffer (a heavy turret takes in some by itself), newton seconds it can hold, and the share it has to fall to
const mounts = (guns, blocks, turrets) => { const M = new Map(); for (const g of guns) { const k = g.grp >= 0 ? g.grp : g.cluster; let m = M.get(k); if (!m) M.set(k, m = { rc: 0, lock: false, rate: RCBASE, max: RCMAX0, load: 0, n: 0 }); if (!g.mt && !m.n) { const kg = (g.grp >= 0 ? turrets[g.grp].members : g.cluster.parts).reduce((a, i) => a + (blocks[i].m || T[blocks[i].t].mass), 0); m.rate += kg * .5; m.max += kg * 5; } g.mt = m; m.n++; m.rate += RCBUF * g.p.recoil; m.max += RCMAX * g.p.recoil; m.load += g.s.impulse / g.s.reload; } return M; };
/* What holds back a gun when the trigger stays down: { k: 'load' | 'floor' | 'recoil' | 'heat' | 'charge' | 'power', t: seconds between shots } */
const gunLimit = (g, guns, pow) => { if (g.s.laser) return { k: g.s.steady > 520 ? 'heat' : 'load', t: g.s.reload }; const s = g.s, gas = 1 + .3 * g.s.gas, L = [[s.rail ? 'charge' : s.reload <= g.floor * 1.001 ? 'floor' : 'load', s.reload * gas]]; if (s.rail && s.reload > s.fill * 1.001) L[0][0] = 'load'; const m = g.mt; if (m && m.load > m.rate * gas) L.push(['recoil', s.reload * m.load / m.rate]);
  if (s.steady > 520) L.push(['heat', s.heat * (1 + .15 * s.gas) / (s.coolK * 430)]); if (s.rail && pow) { const want = guns.filter(q => q.s.rail && q.p.capac).reduce((a, q) => a + q.s.E / q.s.reload, 0), have = pow.gens ? driveOf(pow, 0, 1, 0).spare : 0; if (want > have) L.push(['power', have > 0 ? s.reload * want / have : Infinity]); } L.sort((a, b) => b[1] - a[1]); return { k: L[0][0], t: L[0][1] }; };
function findGuns(blocks, grid, turrets) {
  const guns = [], seen = new Map(), shop = hasShop(blocks);
  const linked = (a, b) => { // same frame, or through the turret ring
    if (a.grp === b.grp) return true;
    const up = a.grp >= 0 ? a : b, lo = a.grp >= 0 ? b : a;
    return lo.grp < 0 && !!T[lo.t].ring && blocks[turrets[up.grp].ring] === lo;
  };
  blocks.forEach((b, i) => {
    if (b.t !== 20 || b.alive === false) return;
    const dir = b.r || 0, d = DIRS[dir]; let n = 0, rl = 0, brake = false, boost = false, evac = false, rot = false, lt = 0, lens = false, max = 1000, L = 0, H = 0, J = 0; const barrels = [];
    for (let k = 1; k < 40; k++) {
      const j = at(grid, b.x + d[0] * k, b.y + d[1] * k, b.z + d[2] * k); if (j < 0) break;
      const t = blocks[j].t; if (!T[t].gunBarrel || blocks[j].grp !== b.grp) break;
      n++; barrels.push(j); blocks[j].r = b.r; max = Math.min(max, T[t].max || 1000); if (t === 66) rl++; else if (t === 303) lt++; else if (t === 305) { lens = true; break; } else if (t === 45) L++; else if (t === 46) H++; else if (t === 47) J++; else if (t === 48) evac = true; else if (t === 50) rot = nbOf(b, true); if (t === 22) { brake = true; break; } if (t === 49) { boost = true; break; }
    }
    let c = seen.get(i);
    if (!c) {
      c = { breeches: 0, load: 0, ammo: 0, vent: 0, recoil: 0, fcs: 0, comp: 0, chamber: 0, drive: 0, motor: 0, capac: 0, pulse: 0, lpump: 0, cwis: 0, las: 0, tacq: 0, parts: [] };
      const st = [i], vis = new Set(st);
      while (st.length) {
        const q = st.pop(), u = blocks[q]; c.parts.push(q);
        if (u.t === 20) { c.breeches++; seen.set(q, c); }
        else if (u.t === 23) c.load++; else if (u.t === 24) c.ammo++; else if (u.t === 26) c.recoil++; else if (u.out) ; else if (u.t === 27) c.fcs++; else if (u.t === 36) c.comp++; else if (u.t === 51) c.chamber++; else if (u.t === 52) c.drive++; else if (u.t === 53) c.motor++; else if (u.t === 67) c.capac++; else if (u.t === 68) c.pulse++; else if (u.t === 304) c.lpump++; else if (u.t === 70) c.cwis++; else if (u.t === 247) c.las++; else if (u.t === 248) c.tacq++;
        else if (u.t === 25) c.vent += N6.some(e => at(grid, u.x + e[0], u.y + e[1], u.z + e[2]) < 0) ? 1 : .4;
        for (const e of N6) {
          const j = at(grid, u.x + e[0], u.y + e[1], u.z + e[2]); if (j < 0 || vis.has(j)) continue;
          const w = blocks[j]; if (!(T[w.t].gun || T[w.t].ring) || !linked(u, w)) continue; vis.add(j); st.push(j);
        }
      }
    }
    const s = c.breeches || 1;
    guns.push({ bi: i, grp: b.grp, dir, f: gunFrame(dir, b.grp >= 0 ? turrets[b.grp] : null), barrels, cluster: c, x: b.x, y: b.y, z: b.z,
      p: { cal: b.cal, want: b.cal, bar: max, ch: b.ch, sh: b.sh, mag: b.mag, n, brake, boost, evac, rail: n > 0 && rl === n, mixed: rl > 0 && rl < n, laser: lt > 0 && lt + (lens ? 1 : 0) === n, lens, lmix: (lt > 0 || lens) && !(lt > 0 && lt + (lens ? 1 : 0) === n), rot: !!rot, nb: rot || nbOf(b), fL: n ? L / n : 0, fH: n ? H / n : 0, fJ: n ? J / n : 0, load: c.load / s, ammo: c.ammo / s, vent: c.vent / s, recoil: c.recoil / s, fcs: c.fcs, comp: c.comp, las: c.las, tacq: c.tacq } });
  });
  for (const g of guns) { const c = g.cluster; let k = 0; for (const i of c.parts) if (blocks[i].t === 20) k++; const s = Math.max(1, k), p = g.p;
    p.load = c.load / s; p.ammo = c.ammo / s; p.vent = c.vent / s; p.recoil = c.recoil / s; p.drive = c.drive / s; p.trav = c.motor / s; p.capac = c.capac / s; p.pulse = c.pulse / s; p.lpump = c.lpump / s; p.cw = p.laser ? 0 : c.cwis; if (p.laser) { p.rot = false; p.nb = 1; }
    p.hold = Math.min(1000, Math.max(10, Math.floor(breechHold(c.chamber / s) / Math.sqrt(breechShare(p)) / 5 + 1e-6) * 5)) /* more barrels share the same breech */; p.max = Math.min(p.bar, p.hold); p.cal = Math.min(p.want, p.max); // the weakest part sets the largest calibre
    g.num = blocks[g.bi].num || 0; g.td = tdOf(blocks[g.bi].td); g.floor = p.rail ? 0 : p.rot ? Math.max(1 / 60, .12 / (p.nb || 6)) : .12 / clamp(p.nb || 1, 1, MB); blocks[g.bi].real = p.cal; for (const i of g.barrels) { blocks[i].cal = p.cal; blocks[i].many = p.rot ? p.nb * 2.5 / 6 : p.nb; } loadGun(g, shop); }
  mounts(guns, blocks, turrets); return guns;
}
/* Air spaces. Water spreads sideways and upward from outside but never down, so an open-topped
   hull still holds air until a wave comes over the side. */
function findAir(blocks, grid) {
  const comp = new Int16Array(NCELL).fill(-1);                    // -1 not visited, 0 outside, >0 compartment, -2 solid
  let x0 = 99, x1 = -99, y1 = 0, z0 = 99, z1 = -99;
  blocks.forEach(b => { if (b.alive === false) return; x0 = Math.min(x0, b.x); x1 = Math.max(x1, b.x); y1 = Math.max(y1, b.y); z0 = Math.min(z0, b.z); z1 = Math.max(z1, b.z);
    if (b.grp < 0 && T[b.t].wall) comp[cid(b.x, b.y, b.z)] = -2; });
  const comps = []; if (x0 > x1) return { comp, comps };
  const st = [], seed = (x, y, z) => { const c = cid(x, y, z); if (comp[c] === -1) { comp[c] = 0; st.push(x, y, z); } };
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { seed(x, y1, z); seed(x, 0, z); }
  for (let y = 0; y <= y1; y++) { for (let x = x0; x <= x1; x++) { seed(x, y, z0); seed(x, y, z1); } for (let z = z0; z <= z1; z++) { seed(x0, y, z); seed(x1, y, z); } }
  const inb = (x, y, z) => x >= x0 && x <= x1 && y >= 0 && y <= y1 && z >= z0 && z <= z1;
  while (st.length) { const z = st.pop(), y = st.pop(), x = st.pop(); for (let d = 0; d < 5; d++) { const e = N6[d], a = x + e[0], b = y + e[1], c = z + e[2]; if (inb(a, b, c)) seed(a, b, c); } }
  for (let z = z0; z <= z1; z++) for (let y = 0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (comp[cid(x, y, z)] !== -1) continue;
    const id = comps.length + 1, c = { id, cells: [], tops: [], holes: [], water: 0, level: -1e9, cx: 0, cy: 0, cz: 0 }; const q = [x, y, z]; comp[cid(x, y, z)] = id;
    while (q.length) { const c2 = q.pop(), b2 = q.pop(), a2 = q.pop(); c.cells.push([a2, b2, c2]);
      for (const e of N6) { const a = a2 + e[0], b = b2 + e[1], d = c2 + e[2]; if (!inb(a, b, d)) continue; const k = cid(a, b, d);
        if (comp[k] === -1) { comp[k] = id; q.push(a, b, d); } else if (comp[k] === 0) c.tops.push([a2, b2 + .5, c2]); } }
    comps.push(c);
  }
  return { comp, comps };
}
function massProps(blocks) {
  let m = 0, x = 0, y = 0, z = 0;
  for (const b of blocks) { if (b.alive === false) continue; const w = b.m = blockMass(b); m += w; x += w * b.x; y += w * b.y; z += w * b.z; }
  if (!m) return { m: 1, c: [0, 0, 0], I: [1, 1, 1] };
  x /= m; y /= m; z /= m; let ix = 0, iy = 0, iz = 0;
  for (const b of blocks) { if (b.alive === false) continue; const a = b.x - x, e = b.y - y, f = b.z - z, w = b.m; ix += w * (e * e + f * f + 1 / 6); iy += w * (a * a + f * f + 1 / 6); iz += w * (a * a + e * e + 1 / 6); }
  return { m, c: [x, y, z], I: [ix, iy, iz] };
}
const CYL = 2 / 3; // MW from one well-fed cylinder
function findEngines(blocks, grid) { // each group of touching engine parts with a crankcase in it is one engine
  const out = [], vis = new Set(); blocks.forEach((b, i) => {
    if (b.t !== 39 || b.alive === false || vis.has(i)) return; const e = { crank: 0, cyl: 0, idle: 0, inj: 0, turbo: 0, rad: 0, parts: [] }, st = [i]; vis.add(i); let cool = 0;
    while (st.length) { const q = st.pop(), u = blocks[q]; e.parts.push(q); let hub = false, open = false;
      for (const d of N6) { const j = at(grid, u.x + d[0], u.y + d[1], u.z + d[2]); if (j < 0) { open = true; continue; } const w = blocks[j]; if (!T[w.t].eng || w.grp !== u.grp) continue; if (w.t === 39) hub = true; if (!vis.has(j)) { vis.add(j); st.push(j); } }
      if (u.t === 39) e.crank++; else if (u.t === 40) hub ? e.cyl++ : e.idle++; else if (u.t === 41) e.inj++; else if (u.t === 42) e.turbo++; else if (u.t === 43) { e.rad++; cool += open ? 4 : 1.6; } }
    const n = e.cyl, fed = Math.min(n, e.inj * 4), sets = Math.ceil(n / 4), each = c => !n || c <= sets ? 0 : c <= n ? (c - sets) / (n - sets) : Math.min(3, c / n), tu = each(e.turbo), ri = each(e.inj), step = (v, a, b, c) => a * Math.min(1, v) + b * clamp(v - 1, 0, 1) + c * clamp(v - 2, 0, 1), bo = n ? 1 + .5 * Math.min(1, e.turbo * 4 / n) + step(tu, .4, .3, .2) : 1, rich = 1 + step(ri, .35, .25, .2); /* one for 4 cylinders is the least, up to three for each cylinder, every step adding a little less */ e.need = n * bo * (1 + .12 * tu) * rich; e.cool = n ? Math.min(1, cool / e.need) : 1; const raw = CYL * bo * rich * (fed + .5 * (n - fed)); // the heat costs power, not fuel
    e.mw = raw * (.4 + .6 * e.cool); e.burn = CYL * (fed + .75 * (n - fed)) * (1 + .6 * ri); /* a turbocharger gets more out of the same fuel, an injector puts more fuel in */ e.most = n > 0 && (e.turbo > n * 3 || e.inj > n * 3); e.short = n - fed; out.push(e); }); return out;
}
function findSteam(blocks, grid, out) { // everything that carries steam and touches is one plant. It counts as one engine
  const vis = new Set(); blocks.forEach((b, i) => {
    if (b.t !== 235 || b.alive === false || vis.has(i)) return; const e = { steam: 1, crank: 0, cyl: 0, idle: 0, inj: 0, turbo: 0, rad: 0, parts: [], need: 0, cool: 1, short: 0, most: false, fire: 0, boil: 0, turb: 0, pist: 0, cond: 0 }, st = [i], hot = [], warm = new Set(); vis.add(i); const next = (q, f) => { const u = blocks[q]; for (const d of N6) { const j = at(grid, u.x + d[0], u.y + d[1], u.z + d[2]); if (j >= 0 && T[blocks[j].t].stm && blocks[j].grp === u.grp && blocks[j].alive !== false) f(j); } };
    while (st.length) { const q = st.pop(), t = blocks[q].t; e.parts.push(q); if (t === 235) { e.fire++; hot.push(q); } else if (t === 236) e.boil++; else if (t === 238) e.turb++; else if (t === 239) e.pist++; else if (t === 240) e.cond++; next(q, j => { if (!vis.has(j)) { vis.add(j); st.push(j); } }); }
    while (hot.length) next(hot.pop(), j => { if (blocks[j].t === 236 && !warm.has(j)) { warm.add(j); hot.push(j); } }); e.cold = e.boil - warm.size; // the heat goes from boiler to boiler, but not along a pipe
    e.made = Math.min(e.fire * STEAM.fire, warm.size * STEAM.boil); e.can = e.turb * STEAM.turb + e.pist * STEAM.pist; const use = Math.min(e.made, e.can); e.wet = use ? Math.min(1, e.cond * STEAM.cond / use) : 1; e.mw = use * (STEAM.waste + (1 - STEAM.waste) * e.wet); e.burn = use * STEAM.burn; out.push(e); }); return out;
}
function findFlues(blocks, grid, wl, list) { // runs of exhaust pipes and funnels: where they come out and which engines feed them
  const runs = [], vis = new Set(), of = new Map(); list.forEach(e => { e.vent = 0; e.runs = []; for (const i of e.parts) of.set(i, e); });
  const dry = (b, up) => wl == null || b.y + (up ? .5 : 0) > wl; /* an opening that points up is at the top of the block, the others in the middle of a side */ const clear = (b, d) => { for (let k = 1; ; k++) { const x = b.x + d[0] * k, y = b.y + d[1] * k, z = b.z + d[2] * k; if (!inGrid(x, y, z)) return true; if (grid[cid(x, y, z)] >= 0) return false; } };
  blocks.forEach((b, i) => { if (!FLUE(b.t) || b.alive === false || vis.has(i)) return; const r = { cap: 0, outs: [], wet: [], shut: [], parts: [], eng: new Set() }, st = [i]; vis.add(i); /* wet = would be open, but under water. shut = funnels with something above them */
    while (st.length) { const q = st.pop(), u = blocks[q]; r.parts.push(q); const from = []; let used = 0; for (let i = 0; i < 6; i++) { const d = DIRS[i], j = at(grid, u.x + d[0], u.y + d[1], u.z + d[2]); if (j < 0 || blocks[j].grp !== u.grp || !meet(u, blocks[j], i)) continue; const w = blocks[j]; if (FLUE(w.t) || HOT(w.t)) used |= 1 << i; if (FLUE(w.t) || HOT(w.t)) from.push(d); if (FLUE(w.t)) { if (!vis.has(j)) { vis.add(j); st.push(j); } } else if (HOT(w.t) && of.has(j)) r.eng.add(of.get(j)); }
      if (fixedPipe(u)) { let n = 0, low = 0; for (let i = 0; i < 5; i++) if (openOf(u) >> i & 1 && !(used >> i & 1) && clear(u, DIRS[i])) dry(u, i === 4) ? n++ : low++; if (n) { r.outs.push(q); r.cap += PIPEMW * n; } else if (low) r.wet.push(q); } /* every free opening that isn't blocked and doesn't point down */
      else if (u.t === 13 ? clear(u, topOf(u)) : from.length === 1 && from[0][1] !== 1 && clear(u, from[0].map(v => -v)) /* a pipe with one joint is open at the other end */) { if (dry(u, u.t === 13 ? topOf(u)[1] > 0 : from[0][1] === -1)) { r.outs.push(q); r.cap += u.t === 13 ? FUNMW : PIPEMW; } else r.wet.push(q); } else if (u.t === 13) r.shut.push(q); }
    r.left = r.cap; for (const e of r.eng) e.runs.push(r); runs.push(r); });
  for (const e of list.slice().sort((a, b) => a.runs.length - b.runs.length)) { const all = e.mw * (e.steam ? STEAM.smoke : 1); let need = all; for (const r of e.runs) { const v = Math.min(need, r.left); r.left -= v; need -= v; } e.vent = e.mw > 0 ? 1 - need / all : 1; if (e.vent > .98) e.vent = 1; }
  return runs;
}
/* Do two touching parts really work together? Used to show the player what a new part is bolted to. */
function joins(blocks, turrets, a, b) {
  const A = T[a.t], B = T[b.t]; if (a.grp !== b.grp) { const up = a.grp >= 0 ? a : b, lo = a.grp >= 0 ? b : a; return lo.grp < 0 && !!T[lo.t].ring && blocks[turrets[up.grp].ring] === lo && (!!T[up.t].gun || fromRing(lo, up.x, up.y, up.z)[1] === 1); }
  if (A.stm && B.stm) return true; if (A.eng && B.eng) return !(a.t === 40 && b.t === 40); if (FLUE(a.t) || FLUE(b.t)) return (FLUE(a.t) || HOT(a.t)) && (FLUE(b.t) || HOT(b.t)) && meet(a, b, DIRS.findIndex(d => a.x + d[0] === b.x && a.y + d[1] === b.y && a.z + d[2] === b.z));
  if (A.gunBarrel || B.gunBarrel) { const s = A.gunBarrel ? b : a, e = A.gunBarrel ? a : b, d = DIRS[s.r || 0], ok = (s, e) => { const d = DIRS[s.r || 0]; return e.x === s.x + d[0] && e.y === s.y + d[1] && e.z === s.z + d[2]; }; return a.t === 20 || b.t === 20 ? ok(s, e) : !!(A.gunBarrel && B.gunBarrel) && !!d && (ok(a, b) || ok(b, a)); }
  if (A.tube || B.tube) { const ok = (s, e) => { const d = DIRS[s.r]; return !!d && e.x === s.x + d[0] && e.y === s.y + d[1] && e.z === s.z + d[2]; }; return A.tube && B.tube ? a.t === b.t && (ok(a, b) || ok(b, a) || !!A.quad && a.r === b.r) : A.lau ? A.lau.tube === b.t && ok(a, b) : !!B.lau && B.lau.tube === a.t && ok(b, a); } if (A.mis && B.mis) return true;
  if (lineOf(a) && lineOf(b)) { const d = DIRS.findIndex(d => a.x + d[0] === b.x && a.y + d[1] === b.y && a.z + d[2] === b.z); return !!(lineOf(a) >> d & 1 && lineOf(b) >> OPP[d] & 1); }
  if (A.winch && B.dev === 'hook' || B.winch && A.dev === 'hook') return true;
  if (A.gun && B.gun) return true; return (a.t === 37 || a.t === 38) && (b.t === 37 || b.t === 38);
}
const NEEDS = { 304: 'A laser pump must touch a firing piece or another gun part.', 305: 'A focusing lens goes on the end of laser tubes, in a straight line.', 294: 'A grapple hook must touch a winch.', 295: 'A winch must touch a grapple hook.', 247: 'must touch a gun', 248: 'must touch a gun', 243: 'Small launch tubes go right in front of a small launcher, in a straight line.', 245: 'Large launch tubes go right in front of a large launcher, in a straight line.', 63: 'A launch tube goes right in front of a launcher, in a straight line.', 64: 'A missile rack must touch a launcher.', 57: 'A shaft joins at its two ends. Press R, X or Z to turn it.', 59: 'A generator must touch a crankcase, a transmission or the end of a shaft.', 61: 'A shaft propeller needs a shaft right in front of it.', 40: 'A cylinder must touch a crankcase.', 41: 'A fuel injector must touch the engine.', 42: 'A turbocharger must touch the engine.', 43: 'A radiator must touch the engine.', 44: 'An exhaust pipe must touch a cylinder, a turbocharger or another pipe, with an opening on that side.', 55: 'No opening of this corner meets a pipe or cylinder. Press R, X or Z to turn it.', 56: 'No opening of this T meets a pipe or cylinder. Press R, X or Z to turn it.', 198: 'No opening of this pipe meets a pipe or cylinder. Press R, X or Z to turn it.', 21: 'A barrel goes in front of a firing piece.', 45: 'A barrel goes in front of a firing piece.', 46: 'A barrel goes in front of a firing piece.', 47: 'A barrel goes in front of a firing piece.', 22: 'A muzzle brake goes on the end of a barrel.', 48: 'A barrel evacuator goes in the barrel.', 49: 'A muzzle booster goes on the end of a barrel.', 50: 'A rotary drum goes in front of a firing piece.', 51: 'A breech block must touch the gun.', 66: 'A rail barrel goes in front of a firing piece.', 67: 'A capacitor must touch the gun.', 68: 'A pulse charger must touch the gun.', 70: 'A point defence computer must touch a gun or launcher.', 52: 'A loader drive must touch the gun.', 53: 'A turning motor must touch the gun.', 38: 'A processor bank must touch a central computer.', 235: 'A firebox must touch a boiler.', 236: 'A boiler must touch a firebox or another boiler.', 237: 'A steam pipe must touch a boiler, a turbine or another steam part.', 238: 'A steam turbine must touch a boiler or a steam pipe.', 239: 'A steam engine must touch a boiler or a steam pipe.', 240: 'A condenser must touch a turbine, a steam engine or a steam pipe.' };
const fitters = kg => clamp(Math.floor(kg / 1e5), 1, 10); // how many welder's quarters, ammo converters and fuel converters a ship can use, of each: one for every 100 tonnes, ten at most
function linksOf(blocks, grid, turrets, i) { // -> {to: [touching parts it works with], no: what is wrong}
  const b = blocks[i], to = []; for (const d of N6) { const j = at(grid, b.x + d[0], b.y + d[1], b.z + d[2]); if (j >= 0 && joins(blocks, turrets, b, blocks[j])) to.push(j); }
  const bad = NEEDS[b.t] && (!to.length || b.t === 40 && !to.some(j => blocks[j].t === 39)); return { to: bad ? [] : to, no: bad ? NEEDS[b.t] : '' };
}
/* Which sides a part of a shaft line joins on, one bit for each of DIRS */
const lineOf = b => HUB(b.t) || b.t === 58 || b.t === 59 ? 63 : b.t === 57 ? (b.r === 4 ? 48 : b.r & 1 ? 10 : 5) : b.t === 61 ? 1 << pushes(b) : b.t === 156 ? (b.r > 3 ? 48 : b.r & 1 ? 10 : 5) : b.t >= 152 && b.t < 156 || b.t === 159 || b.t === 161 ? 1 << OPP[b.r || 0] : b.t === 160 ? 1 << OPP[RUP[b.r || 0]] : 0;
/* How engine parts stand, for the drawing only: they turn to whatever they are joined to by themselves. near(d) = the block on side d, or null.
   Gives [way, side]: 'base' = its foot points to that side, 'back' = its flat back does, 'axis' = its axle lies along that side. null = as it is */
const LINKS = { 39: [39, 57, 58, 59, 156], 59: [39, 57, 58, 59, 238, 239], 12: [12], 238: [57, 58, 59, 61, 238, 156], 239: [57, 58, 59, 61, 239, 156], 236: [236] };
function faceDir(t, near) {
  const has = L => { for (const d of [5, 0, 1, 2, 3, 4]) { const w = near(d); if (w && L.includes(w.t)) return d; } return -1; };
  if (LINKS[t]) { const n = [0, 0, 0]; for (let d = 0; d < 6; d++) { const w = near(d); if (w && LINKS[t].includes(w.t) && (t === 12 || t === 236 || lineOf(w) >> OPP[d] & 1)) n[d > 3 ? 2 : d & 1]++; } const m = Math.max(...n); return !m || n[0] === m ? null : ['axis', n[1] === m ? 1 : 4]; }
  if (t === 40) { const d = has([39]); return d < 0 || d === 5 ? null : ['base', d]; }
  if (t === 41 || t === 42) { let d = -1; for (const L of [[39], [40], [41, 42, 43]]) if ((d = has(L)) >= 0) break; return d < 0 || d === 5 ? null : ['base', d]; }
  if (t === 43) { let d = -1; for (const L of [[40], [39], [42, 41]]) if ((d = has(L)) >= 0) break; return d < 0 || d > 3 ? null : ['back', d]; } return null; }
/* the way a new shaft or shaft propeller goes to join what is there. first = the side of the block that was clicked. -1 = nothing to join */
function autoShaft(t, near, first) { const L = [first, 0, 2, 1, 3, 5, 4]; for (const d of L) { if (d < 0) continue; const w = near(d); if (w && lineOf(w) >> OPP[d] & 1) return t === 61 ? d : d > 3 ? 4 : d & 1; } return -1; }
function findShafts(blocks, grid, list) { // shaft lines -> [{eng, gens, screws, gear, parts, load}]. Everything on one line shares its engines
  const of = new Map(), vis = new Set(), out = []; list.forEach(e => { for (const i of e.parts) if (HUB(blocks[i].t)) of.set(i, e); });
  blocks.forEach((b, i) => { if (b.alive === false || vis.has(i) || HUB(b.t) || !lineOf(b)) return; const n = { eng: new Set(), gens: 0, screws: [], gear: 0, parts: [], wheels: [], airs: [], gb: null }, st = [i]; vis.add(i);
    while (st.length) { const q = st.pop(), u = blocks[q], m = lineOf(u); if (!HUB(u.t)) n.parts.push(q); if (u.t === 58) { n.gear++; if (!n.gb) n.gb = optOf(u); } else if (u.t >= 152 && u.t < 155) n.wheels.push(q); else if (u.t >= 159 && u.t < 162) n.airs.push(q); else if (u.t === 59) n.gens++; else if (u.t === 61) n.screws.push(q); else if (HUB(u.t)) { const e = of.get(q); if (e && !n.eng.has(e)) { n.eng.add(e); if (e.pist) n.gear++; /* steam engines go astern by themselves */ for (const j of e.parts) if (HUB(blocks[j].t) && !vis.has(j)) { vis.add(j); st.push(j); } } }
      for (let d = 0; d < 6; d++) { if (!(m >> d & 1)) continue; const e = DIRS[d], j = at(grid, u.x + e[0], u.y + e[1], u.z + e[2]); if (j < 0 || vis.has(j) || blocks[j].grp !== u.grp || !(lineOf(blocks[j]) >> OPP[d] & 1) || HUB(u.t) && HUB(blocks[j].t)) continue; vis.add(j); st.push(j); } }
    n.load = n.gens > 0 || n.screws.length > 0; out.push(n); });
  return out;
}
/* Where the power goes. pw = powerOf(), t = throttle -1 to 1, k = share of the engines' power there is, r = rudder, for the propellers that only turn the ship, h = the same for the upright ones, which raise or lower the bow -> watts: each electric propeller, each screw per line (at 100% of its share), what the generators have left for batteries, what the propellers use.
   pd and sd = how many propellers drive, pt and st = how many only turn, pv and sv = how many stand upright, each counted by its share of the power */
function driveOf(pw, t, k = 1, r = 0, h = 0) {
  const a = Math.abs(t), out = { each: 0, screw: [], spare: 0, used: 0, turn: 0 }; r = Math.abs(r); h = Math.abs(h); let G = 0; for (const n of pw.lines) { const P = n.W * k * (n.gear ? .96 : 1), sd = t < 0 && !n.gear ? 0 : n.sd, S = sd + n.st * r + n.sv * h, w = S > 0 ? Math.min(SCREW, P / S) : 0, use = w * (sd * a + n.st * r + n.sv * h); out.screw.push(w); out.used += use; out.turn += w * (n.st * r + n.sv * h); G += Math.min(Math.max(0, P - use), n.gens * GEN) * .95; }
  const D = pw.direct * k, S = pw.pd + pw.pt * r + pw.pv * h; if (S > 0) out.each = Math.min(EPROP, (D + G) / S); const use = out.each * (pw.pd * a + pw.pt * r + pw.pv * h); out.used += use; out.turn += out.each * (pw.pt * r + pw.pv * h); out.spare = Math.max(0, G - Math.max(0, use - D)); return out;
}
function powerOf(blocks, grid, wl) { // engines = MW they could give, W = what fuel tanks and funnels let through
  let e = 0, burn = 0, f = 0, u = 0, props = 0, batts = 0, gens = 0; for (const b of blocks) { if (b.alive === false) continue; if (b.t === 11) e++; else if (b.t === 12) f++; else if (b.t === 13) u++; else if (b.t === 14) props++; else if (b.t === 60) batts++; else if (b.t === 59) gens++; } burn = e;
  const list = findSteam(blocks, grid, findEngines(blocks, grid)); for (const g of list) { e += g.mw; burn += g.burn; }
  const old = e - list.reduce((a, g) => a + g.mw, 0), runs = findFlues(blocks, grid, wl, list), fed = e ? Math.min(1, f * 4 / e) : 0, vented = Math.min(old, u * 4); // the old one-block engines only count funnels
  const W = fed * (vented + (old - vented) * .6 + list.reduce((a, g) => a + g.mw * (.4 + .6 * g.vent), 0));
  for (const g of list) g.W = fed * g.mw * (.4 + .6 * g.vent) * 1e6; const lines = findShafts(blocks, grid, list); let direct = W * 1e6, pd = 0, pt = 0, pv = 0; for (const b of blocks) if (b.t === 14 && b.alive !== false) { const o = optOf(b); lifts(b) ? pv += o[2] / 100 : turnsOnly(b, o) ? pt += o[2] / 100 : pd += o[2] / 100; } for (const n of lines) { n.sd = n.st = n.sv = 0; for (const j of n.screws) { const o = optOf(blocks[j]); lifts(blocks[j]) ? n.sv += o[2] / 100 : turnsOnly(blocks[j], o) ? n.st += o[2] / 100 : n.sd += o[2] / 100; } n.W = 0; n.P = 0; for (const g of n.eng) n.P += g.W; /* P = all there is, for wheels */ if (n.load) for (const g of n.eng) n.W += g.W; direct -= n.W; } // an engine with a loaded shaft gives nothing by itself any more
  return { lines, direct: Math.max(0, direct), pd, pt, pv, batts, gens, engines: e, old, list, runs, outs: runs.filter(r => r.eng.size).flatMap(r => r.outs), burn: burn * fed, fuel: f, funnels: u, props, W: W * 1e6 };
}
/* What a ship can detect with, and how well its computers keep up. wl = waterline height on the grid. */
function detectOf(blocks, grid, wl, guns) {
  const d = { types: {}, dr: 0, blind: 0, dry: 0, need: 0, power: 0, central: 0, loose: 0, gcomp: 0, gunsWith: 0, guns: guns.length }, vis = new Set(), free = (b, e) => at(grid, b.x + e[0], b.y + e[1], b.z + e[2]) < 0;
  blocks.forEach((b, i) => {
    if (b.alive === false || b.out) return; const t = T[b.t];
    if (t.sens) {
      if (b.t === 35) { if (wl === null || b.y > wl - .5) { d.dry++; return; } } else if (DIRS.slice(0, 4).filter(e => free(b, e)).length < 2) { d.blind++; return; }
      const q = d.types[b.t] || (d.types[b.t] = { n: 0, h: 0 }); q.n++; q.h = Math.max(q.h, b.y - (wl || 0)); d.need += t.load;
    } else if (b.t === 71) { if (DIRS.slice(0, 4).filter(e => free(b, e)).length < 2) d.blind++; else d.dr++; } else if (b.t === 36) { d.gcomp++; d.need += t.load; }
    else if (b.t === 37) { d.central++; if (vis.has(i)) return; let p = 0; const st = [i]; vis.add(i); while (st.length) { const u = blocks[st.pop()]; p += u.t === 37 ? 20 : 10; for (const e of N6) { const j = at(grid, u.x + e[0], u.y + e[1], u.z + e[2]); if (j >= 0 && !vis.has(j) && (blocks[j].t === 37 || blocks[j].t === 38) && !blocks[j].out && blocks[j].grp === u.grp) { vis.add(j); st.push(j); } } } d.power = Math.max(d.power, p); } // separate computers don't add up: the best one works, the others are spares
  });
  blocks.forEach((b, i) => { if (b.t === 38 && b.alive !== false && !b.out && !vis.has(i)) d.loose++; });
  d.gunsWith = guns.filter(g => g.p.comp).length; d.over = d.power ? d.need / d.power : 0;
  d.mul = d.power ? clamp(Math.pow(Math.max(.01, d.over), .7), .5, 2.5) : 1.5; // too little computing makes the fix worse, plenty makes it better
  d.lockTime = d.power ? clamp(1 + 2.5 * d.over, 1.2, 6) : 0; d.lockShow = d.lockTime * KINDLOCK[Math.min(5, Object.keys(d.types).length)]; return d;
}
const typeErr = (t, n) => SENS[t].err / Math.sqrt(Math.min(4, n)); // more of the same sensor helps, up to four
const typeRange = (t, q) => SENS[t].rng * (t === 35 ? 1 : clamp(.75 + .035 * q.h, .75, 1.35)); // height helps everything but sonar
/* Different kinds of sensor check each other: with one kind on a target the fix is poor, with four or five it is far better, and the computer locks on sooner. */
const KINDERR = [1.5, 1.5, 1, .75, .6, .5], KINDLOCK = [1.5, 1.5, 1, .8, .65, .55], RANGED = 15; // RANGED = seconds a lock takes to settle once it is on
const lockErr = (L, c) => c.err * (1 + 1.2 * (1 - L.z)), fixOf = L => L ? clamp(.4 + L.err * 110, .45, 2.8) : 1;
const joinErr = L => 1 / Math.sqrt(L.reduce((a, e) => a + 1 / (e * e), 0));
/* How a face meets the water. n = how much it points along the ship: 1 is a flat bow or stern, .7 a slope, which slips through and has half the drag for the same width, 0 a side. */
const slip = n => n * n > .3 ? 0 : 1 - n * n;
/* The faces of the hull that touch the sea, 7 numbers each: middle (from c), direction, size. */
function hullFaces(b, grid, comp, c) {
  const pan = [], open = (x, y, z) => { if (!inGrid(x, y, z)) return true; const q = cid(x, y, z), j = grid[q]; if (comp[q] > 0 || j >= 0 && b[j].t < 5 && b[j].grp < 0) return false; if (j >= 0 && b[j].grp < 0 && T[b[j].t].wall) return false; return comp[q] <= 0; };
  for (const k of b) { const t = T[k.t]; if (k.alive === false || k.grp >= 0 || !t.wall) continue; const x = k.x - c[0], y = k.y - c[1], z = k.z - c[2], w = t.wedge ? sidesOf(k) : null, n = t.len || 1; let slope = !w;
    if (t.shp) { const V = SHP[t.shp].V[k.r || 0], op = DIRS.map(e => open(k.x + e[0], k.y + e[1], k.z + e[2])); for (let d = 0; d < 6; d++) if (op[d] && V.side[d] > .01) pan.push(x + DIRS[d][0] * .5, y + DIRS[d][1] * .5, z + DIRS[d][2] * .5, ...DIRS[d], V.side[d]); for (const s of V.slant) if (DIRS.some((e, d) => op[d] && e[0] * s[3] + e[1] * s[4] + e[2] * s[5] > .3)) pan.push(x + s[0], y + s[1], z + s[2], s[3], s[4], s[5], s[6]); continue; }
    for (let d = 0; d < 6; d++) { const e = DIRS[d]; if (!open(k.x + e[0], k.y + e[1], k.z + e[2])) continue; if (w) { if (d === (w[0] + 2) % 4 && w[0] < 4 || (w[1] < 4 ? d === (w[1] + 2) % 4 : d === 9 - w[1])) { slope = true; continue; } if (d !== w[0] && d !== w[1]) continue; }
      pan.push(x + e[0] * .5, y + e[1] * .5, z + e[2] * .5, e[0], e[1], e[2], w && n > 1 && d !== w[0] && d !== w[1] ? t.vol : 1); }
    if (w && slope) { const a = DIRS[w[0]], c = DIRS[w[1]], l = Math.hypot(1, 1 / n), s = -1 / l; pan.push(x, y, z, (a[0] / n + c[0]) * s, (a[1] / n + c[1]) * s, (a[2] / n + c[2]) * s, l); } }
  return pan;
}
/* Top speed in still water, with the same drag as Ship.forces: the speed where the propellers only just beat the water. */
function topSpeed(blocks, r) {
  const c = r.com, P = hullFaces(blocks, r.grid, r.air.comp, c), a = clamp(r.trim || 0, -8, 8) / 57.3, sn = Math.sin(a), cs = Math.cos(a), wy = r.waterline - c[1], under = (y, z) => y * cs - z * sn < wy; // trim > 0: the bow (+z) sits deeper
  const props = blocks.filter(b => b.t === 14 && b.alive !== false), dr = driveOf(r.power, 1); let push = 0; const way = b => { const o = optOf(b); return lifts(b) || turnsOnly(b, o) || !under(b.y - c[1], b.z - c[2]) ? 0 : DIRS[b.r & 3][2] * (o[1] ? -1 : 1) * o[2] / 100; }; for (const b of props) push += way(b) * dr.each * THRUST; r.power.lines.forEach((n, i) => { for (const j of n.screws) push += way(blocks[j]) * dr.screw[i] * THRUST * 1.25; });
  let quad = 0, lin = 0, wet = 0; const H = [0, 0, 0, 0], S = [0, 0, 0, 0]; /* where the water pushes: H going ahead, S when pushed sideways */ for (let i = 0; i < P.length; i += 7) { const f = clamp(wy - (P[i + 1] * cs - P[i + 2] * sn) + .5, 0, 1); if (!f) continue; const n = P[i + 5], A = P[i + 6] * f, flat = slip(n); wet += A; const q = A * .5 * RHO * (n > 0 ? .24 + .76 * flat : .08 + .3 * flat) * Math.abs(n * n * n), k = A * (700 + 1500 * flat) * n * n; quad += q; lin += k; H[0] += q * P[i]; H[1] += k * P[i]; H[2] += q * P[i + 1]; H[3] += k * P[i + 1];
    const l = Math.abs(P[i + 3]); if (l) { const sq = A * .5 * RHO * (.32 + 1.06 * flat) * l * l * l, sk = 2 * A * (700 + 1500 * flat) * l * l; S[0] += sq; S[1] += sk; S[2] += sq * P[i + 2]; S[3] += sk * P[i + 2]; } }
  quad += .5 * RHO * .0032 * wet; S[0] += RHO * .0032 * wet; r.cod = null;
  const drag = v => { const F = quad * v + lin, Q = S[0] * 3 + S[1]; if (F > 0 && Q > 0) r.cod = [c[0] + (H[0] * v + H[1]) / F, c[1] + (H[2] * v + H[3]) / F, c[2] + (S[2] * 3 + S[3]) / Q]; }; /* centre of drag: height and side from going ahead, fore and aft from being pushed sideways at 3 m/s, which is what turns a ship */
  if (push <= 0) { drag(5); return 0; }
  let lo = 0, hi = 60; for (let i = 0; i < 40; i++) { const v = (lo + hi) / 2; quad * v * v + lin * v < push / Math.max(v, 5) ? lo = v : hi = v; } drag(Math.max(lo, 1)); return lo;
}
/* Everything the shipyard shows about a design. */
function report(blocks) {
  const grid = makeGrid(blocks), turrets = findTurrets(blocks, grid); if (IW.loadHangs) IW.loadHangs(blocks, grid); const guns = findGuns(blocks, grid, turrets), air = findAir(blocks, grid), mp = massProps(blocks);
  const layers = new Array(GY).fill(0), sx = new Array(GY).fill(0), sz = new Array(GY).fill(0); let cost = 0, airVol = 0;
  const wid = Array.from({ length: GY }, () => []);
  for (const b of blocks) { cost += valueOf(b); const v = T[b.t].vol; if (b.grp < 0) { layers[b.y] += v; sx[b.y] += v * b.x; sz[b.y] += v * b.z; if (T[b.t].wall) wid[b.y].push(b.x, v); } }
  for (const c of air.comps) for (const [x, y, z] of c.cells) { layers[y]++; sx[y] += x; sz[y] += z; wid[y].push(x, 1); airVol++; }
  let V = mp.m / RHO, acc = 0, wl = null, mx = 0, my = 0, mz = 0;
  for (let y = 0; y < GY; y++) { if (acc + layers[y] >= V && layers[y]) { const f = (V - acc) / layers[y]; wl = y - .5 + f; mx += sx[y] * f; mz += sz[y] * f; my += layers[y] * f * (y - .5 + f / 2); break; } acc += layers[y]; mx += sx[y]; mz += sz[y]; my += layers[y] * y; }
  for (const t of turrets) t.arc = arcOf(blocks, grid, turrets, t);
  const aloft = blocks.reduce((a, b) => a + (b.t === 246 ? 400 : 0), 0) > .4 * mp.m; // an airship hangs in the air: nothing on it is under water
  const pw = powerOf(blocks, grid, aloft ? null : wl), total = layers.reduce((a, b) => a + b, 0), r = { grid, turrets, guns, air, mass: mp.m, com: mp.c, power: pw, cost, airVol, waterline: wl, reserve: total * RHO / mp.m - 1, n: blocks.length };
  if (wl === null && acc) r.cob = [mx / acc, my / acc, mz / acc]; /* it sinks: all of it is under */
  if (wl !== null) {
    r.cob = [mx / V, my / V, mz / V]; const L = Math.min(GY - 1, Math.max(0, Math.round(wl))); let I = 0, IL = 0; const w = wid[L]; for (const b of blocks) if (b.grp < 0 && b.y === L && T[b.t].wall) IL += (b.z - r.cob[2]) ** 2; for (const c of air.comps) for (const p of c.cells) if (p[1] === L) IL += (p[2] - r.cob[2]) ** 2; for (let i = 0; i < w.length; i += 2) I += w[i + 1] * (w[i] * w[i] + 1 / 12);
    r.gm = r.cob[1] + I / V - mp.c[1]; r.trim = Math.atan((mp.c[2] - r.cob[2]) / Math.max(1, IL / V)) * 57.3; r.list = Math.atan((mp.c[0] - r.cob[0]) / Math.max(.2, r.gm)) * 57.3;
    r.speed = topSpeed(blocks, r);
  }
  r.det = detectOf(blocks, grid, wl, guns); { const k = Object.entries(r.det.types); r.det.range = k.length ? Math.max(...k.map(([t, q]) => typeRange(t, q))) : 0; r.det.err = k.length ? joinErr(k.map(([t, q]) => typeErr(t, q.n))) * r.det.mul * KINDERR[k.length] : 0;
    const N = r.det.notes = []; if (!k.length) N.push('No working sensors. The crew only sees what is close.'); if (!r.det.central) N.push('No central computer, so it cannot lock on.'); else if (r.det.over > 1.05) N.push('The computers are overloaded, which spoils the fix. Add processor banks.'); if (r.det.loose) N.push('A processor bank is not joined to a central computer.');
    if (r.det.blind) N.push('A sensor is boxed in. It needs at least two open sides.'); if (r.det.dry) N.push('Sonar only works below the waterline.'); if (guns.length && !r.det.gunsWith) N.push('No gun has a gun computer, so none will follow a lock.'); else if (r.det.gunsWith < guns.length) N.push((guns.length - r.det.gunsWith) + ' of ' + guns.length + ' guns have no gun computer.'); }
  if (blocks.some(b => b.t >= 152 && b.t < 156 && !(b.r > 3)) && IW.landReport) r.land = IW.landReport(blocks, r);
  if (IW.airReport && blocks.some(b => b.t >= 157 && b.t < 163)) r.fly = IW.airReport(blocks, r);
  const W = r.warn = [], LV = (r.land || r.fly) && !blocks.some(b => b.t === 14 || b.t === 61 || b.t === 15); // a land vehicle does not have to float
  if (!blocks.some(b => b.t === 10)) W.push('No command bridge. The ship cannot be launched without one.');
  if (LV) W.push(...(r.land && !r.fly ? r.land.warn : []), ...(r.fly ? r.fly.warn : []));
  else if (wl === null && blocks.length) W.push('Too heavy to float. Add hull volume or lighter blocks.');
  else if (r.gm < .15 && blocks.length > 1) W.push('Top-heavy: it will roll over. Add beam, or put weight low.');
  if (r.land && !LV) W.push(...r.land.warn); if (r.fly && !LV) W.push(...r.fly.warn);
  if (!LV && Math.abs(r.trim || 0) > 2.5) W.push('Weight is too far ' + (r.trim > 0 ? 'forward' : 'aft') + '. It will float nose-' + (r.trim > 0 ? 'down.' : 'up.'));
  if (!LV && Math.abs(r.list || 0) > 3) W.push('Weight is off centre. It will lean to one side.');
  const screws = pw.lines.reduce((a, n) => a + n.screws.length, 0), notes = pw.notes = [];
  if (pw.lines.some(n => n.screws.length && !n.eng.size)) W.push('A shaft propeller is not joined to an engine. Run a straight shaft from a crankcase, turbine or steam engine to it.'); if (pw.lines.some(n => n.gens && !n.eng.size)) W.push('A generator is not joined to an engine.');
  if (pw.props && pw.engines && pw.direct < 1 && !pw.lines.some(n => n.gens && n.eng.size)) W.push('The electric propellers get no power: every engine turns a shaft. Add a generator to it.'); if (pw.batts && !pw.lines.some(n => n.gens && n.eng.size)) W.push('Nothing charges the batteries. Put a generator on an engine.');
  if (pw.lines.some(n => n.screws.length && n.eng.size && !n.gear)) notes.push('Without a transmission, shaft propellers cannot go astern.'); if (pw.lines.some(n => n.eng.size && n.screws.length && n.W > SCREW * n.screws.length + n.gens * GEN)) notes.push('A shaft line has more engine power than it can use. Add a propeller or a generator.');
  if (LV) ; else if (!pw.props && !screws) W.push('No propeller.'); else if (!pw.pd && !pw.lines.some(n => n.sd)) W.push('Every propeller only turns ' + (pw.pv || pw.lines.some(n => n.sv) ? 'or tilts ' : '') + 'the ship. Nothing drives it.'); else if (!pw.engines) W.push(pw.list.some(e => !e.steam) ? 'The engine has no cylinder touching its crankcase.' : pw.list.length ? 'The steam plant makes no power yet.' : 'No engine to turn the propeller.');
  if (pw.list.some(e => e.short)) W.push('An engine needs more fuel injectors.'); if (pw.list.some(e => e.cool < .98)) W.push('An engine overheats and loses power. Add radiators.'); if (pw.list.some(e => e.most)) W.push('An engine has more than 3 turbochargers or fuel injectors for each cylinder. The extra ones do nothing.'); if (pw.list.some(e => e.idle)) W.push('A cylinder does not touch a crankcase.');
  { const P = pw.list.filter(e => e.steam); if (P.some(e => !e.boil)) W.push('A firebox has no boiler to heat.'); else if (P.some(e => !e.can)) W.push('A steam plant has no turbine or steam engine. Join one to a boiler, or run a steam pipe to it.'); if (P.some(e => e.cold)) W.push('A boiler stays cold. It must touch a firebox or a hot boiler.');
    if (P.some(e => e.can && e.boil && e.wet < .99)) W.push('A steam plant needs more condensers. Without them it gives 60% of its power.'); if (P.some(e => e.can && e.boil * STEAM.boil > e.fire * STEAM.fire + .01)) notes.push('A firebox heats 2 boilers. More fireboxes would make more steam.'); if (P.some(e => e.can > 0 && e.made > e.can + .01)) notes.push('A steam plant makes more steam than its turbines and steam engines can use.'); if (blocks.some(b => T[b.t].stm) && !P.length) W.push('Steam parts need a firebox.'); }
  if (blocks.some(b => T[b.t].eng) && !pw.list.some(e => !e.steam)) W.push('Engine parts need a crankcase.');
  if (pw.engines > pw.fuel * 4.08) W.push('Not enough fuel tanks for the engines.'); if (pw.old > pw.funnels * 4.08) W.push('Not enough funnels. Some engines run at 60%.');
  if (pw.list.some(e => e.mw > 0 && e.vent < 1)) W.push(pw.list.some(e => e.mw > 0 && e.vent < .01) ? (pw.list.some(e => e.vent < .01 && e.runs.some(q => q.wet.length)) ? 'An engine has no exhaust to the outside: a pipe or funnel opens under water. Raise it above the waterline.' : pw.list.some(e => e.vent < .01 && e.runs.some(q => q.shut.length)) ? 'An engine has no exhaust to the outside: a funnel has blocks above it. Leave the space over it free.' : 'An engine has no exhaust to the outside. Run exhaust pipes from a cylinder, turbocharger or firebox out of the ship.') : 'An engine needs more exhaust. An open pipe end clears 8 MW and a funnel 16 MW.');
  if (wl !== null) for (const b of blocks) if ((b.t === 14 || b.t === 61) && b.y > wl) { W.push('A propeller is above the waterline.'); break; }
  if (!LV && !blocks.some(b => b.t === 15) && !pw.pt && !pw.lines.some(n => n.st)) W.push('No rudder. It will hardly turn.');
  if ((pw.pv || pw.lines.some(n => n.sv)) && !blocks.some(b => b.t === 72)) W.push('An upright propeller does nothing without a manoeuvre computer.');
  { const most = fitters(r.mass), many = t => blocks.reduce((n, b) => n + (b.t === t), 0); for (const [t, n] of [[77, "Too many welder's quarters: "], [75, 'Too many ammo converters: '], [76, 'Too many fuel converters: ']]) { const k = many(t); if (k > most) W.push(n + 'a ship of ' + Math.round(r.mass / 1000) + ' t can use ' + most + ', and this has ' + k + '. The extra ones only work when others are lost.'); } }
  { const N = t => blocks.some(b => b.t === t); if (N(75) && !N(19)) W.push('The ammo converter needs an ammo storage.'); if (N(76) && !N(12)) W.push('The fuel converter needs a fuel tank.'); }
  r.launchers = findLaunchers(blocks, grid); r.lasers = lasersOf(blocks, grid); { const L = r.launchers, D = r.det.types; if (L.some(l => !l.n)) W.push('A launcher has no launch tube in front of it.'); if (L.half.length) W.push('A large launcher needs a full 2x2 square of four blocks.'); const g = L.find(l => l.n && l.long && !l.hang); if (L.some(l => l.hang)) { const H = L.filter(l => l.hang); if (H.some(l => l.heavy)) W.push('A bomb mount holds ' + IW.HANGMAX / 1000 + ' tonnes, and this is heavier. Make the bomb smaller, or use a bomb bay.'); if (H.some(l => l.bay && l.long)) W.push('A bomb bay is too short for what it holds. Add bomb bays in a row, or make the bomb shorter or thinner.'); if (H.some(l => l.under.some(q => at(grid, ...q) >= 0))) W.push('Something is in the way under a bomb mount or bomb bay.'); } if (g) W.push('A ' + misTag(g.g.s).toLowerCase() + ' of ' + g.g.len + ' m does not fit its ' + g.n + ' m tube. Add tubes, or make it shorter in the missile customizer.'); if (L.some(l => l.g.k && l.dir === 4)) W.push('Torpedoes cannot be launched straight up.');
    if (L.some(l => l.g.s.g === 1 && !l.g.k) && !D[32] && !D[33] && !D[34]) W.push('Homing missiles and bombs need a radar or a thermal sight.'); if (L.some(l => l.g.s.g === 1 && l.g.k) && !D[35]) W.push('Homing torpedoes need a sonar below the waterline.'); if (L.some(l => l.g.s.g === 3) && !r.lasers) W.push('Laser guided missiles and bombs need a guidance laser with a clear view.'); if (wl !== null && L.some(l => !l.hang && !l.g.k && l.grp < 0 && l.y + (l.dir === 4 ? l.n : l.dir === 5 ? -l.n : 0) < wl)) W.push('A missile launcher opens below the waterline.'); }
  { const g = guns.filter(g => g.p.cw).length, l = r.launchers.filter(l => l.c.ciws).length, dc = blocks.filter(b => b.t === 69).length, D = r.det.types; r.def = { dc, guns: g, laun: l }; r.def.dr = r.det.dr; if (r.det.dr && !g && !l && !dc) W.push('The defence radar has nothing to work with. Attach a point defence computer to a gun or launcher.'); if (dc && !g && !l) W.push('The defence computer has nothing to work with. Attach a point defence computer to a gun or launcher.'); if (dc && (g || l) && !r.det.dr && !D[32] && !D[33] && !D[34] && !D[35]) W.push('The defence computer needs a defence radar to spot missiles, or a sonar for torpedoes.'); }
  r.devs = blocks.filter(b => T[b.t].dev); if (r.devs.some(b => T[b.t].big) && IW.notBoat && IW.notBoat(blocks)) W.push('A naval mine layer only works on a ship. Use the small one here.'); if (r.devs.some(b => T[b.t].dev === 'hook' && !N6.some(d => { const j = at(grid, b.x + d[0], b.y + d[1], b.z + d[2]); return j >= 0 && T[blocks[j].t].winch && blocks[j].grp === b.grp; }))) W.push('A grapple hook has no winch. Put one right beside it.');
  if (r.devs.some(b => T[b.t].dev === 'hog') && IW.notBoat && IW.notBoat(blocks)) W.push('A hedgehog only works on a ship.'); if (r.devs.some(b => T[b.t].dev === 'clus') && IW.canDo && !IW.canDo({ blocks }).fly) W.push('A cluster dispenser only works on an aircraft.'); { const S = blocks.filter(b => T[b.t].ram); r.rams = S; if (S.some(b => { const d = DIRS[b.r || 0], j = at(grid, b.x + d[0], b.y + d[1], b.z + d[2]); return j >= 0; })) W.push('A ram spike has a block in front of it, so it hits nothing.'); } if (!guns.length && !r.launchers.length && !r.rams.length && !r.devs.some(b => T[b.t].dev !== 'smoke') && !LV) W.push('No guns.'); r.shop = hasShop(blocks); if (!r.shop && guns.some(g => custom(g.p))) W.push('No shell workshop, so guns with customized rounds load standard ones.');
  for (const g of guns) { if (!g.p.n) { W.push('A firing piece has no barrel in front of it.'); break; } } r.store = blocks.filter(b => b.t === 19).length; for (const g of guns) if (!g.p.ammo) { W.push('A gun has no magazine touching it.'); break; }
  if (guns.some(g => g.p.mixed)) W.push('A railgun needs rail barrels all the way. With other barrels in between it fires as a normal gun.');
  { const R = guns.filter(g => g.p.laser); if (guns.some(g => g.p.lmix)) W.push('A laser needs laser tubes all the way, and at most a focusing lens on the end. With other barrels in between it fires as a normal gun.'); if (R.some(g => !g.p.lpump)) W.push('A laser has no laser pump touching it.'); if (R.length && !pw.batts) W.push('A laser needs batteries. They are under Engine.'); if (R.some(g => g.p.lpump > g.s.pumps && g.p.lpump)) W.push('A laser has more pumps than it can use. It takes one for each 40 mm of its calibre.'); if (R.some(g => g.cluster.cwis)) W.push('A laser cannot work with a point defence computer.'); }
  { const R = guns.filter(g => g.p.rail); if (R.length) { if (R.some(g => !g.p.capac)) W.push('A railgun has no capacitor touching it.'); if (!pw.batts) W.push('A railgun needs batteries. They are under Engine.'); } }
  const held = guns.find(g => g.p.want > g.p.cal); if (held) W.push('A ' + held.p.want + ' mm gun is held to ' + held.p.cal + ' mm. ' + (held.p.bar < held.p.want ? 'Use heavier barrels' : '') + (held.p.bar < held.p.want && held.p.hold < held.p.want ? ' and add breech blocks.' : held.p.hold < held.p.want ? 'Add breech blocks.' : '.')); if (guns.some(g => g.cluster.drive > g.cluster.load)) W.push('A gun has more loader drives than autoloaders.');
  for (const w of new Set(blocks.map(idleWay))) if (w) W.push('Turned the wrong way: ' + w[0].toLowerCase() + w.slice(1)); if (blocks.length && looseBlocks(blocks, grid, turrets).length) W.push('Some blocks are not attached to the ship. They will fall off.');
  return r;
}
function looseBlocks(blocks, grid, turrets) { // everything not joined to the largest piece of the ship
  const vis = new Uint8Array(blocks.length); let best = [], all = [];
  for (let s = 0; s < blocks.length; s++) {
    if (vis[s] || blocks[s].alive === false) continue; const part = [s], st = [s]; vis[s] = 1;
    while (st.length) { const b = blocks[st.pop()]; for (const e of N6) { const j = at(grid, b.x + e[0], b.y + e[1], b.z + e[2]); if (j < 0 || vis[j]) continue; const c = blocks[j];
      if (c.grp !== b.grp) { const up = c.grp >= 0 ? c : b, lo = c.grp >= 0 ? b : c; if (lo.grp >= 0 || blocks[turrets[up.grp].ring] !== lo) continue; } vis[j] = 1; st.push(j); part.push(j); } }
    all.push(part); if (part.length > best.length) best = part;
  }
  return all.filter(p => p !== best).flat();
}

function mayBreak(s, L) { // could losing these blocks have cut something off? No, if everything around each hole still hangs together close by. Much faster than going over the whole ship
  const { b, grid, turrets } = s, lost = new Set(L.map(i => cid(b[i].x, b[i].y, b[i].z))), done = new Set(); if (L.length > 4000) return true;
  for (const i of L) { const c0 = cid(b[i].x, b[i].y, b[i].z); if (done.has(c0)) continue; done.add(c0); const st = [[b[i].x, b[i].y, b[i].z]], edge = new Set(), B = [99, 99, 99, -99, -99, -99];
    while (st.length) { const p = st.pop(); for (let k = 0; k < 3; k++) { B[k] = Math.min(B[k], p[k] - 3); B[k + 3] = Math.max(B[k + 3], p[k] + 3); } for (const e of N6) { const x = p[0] + e[0], y = p[1] + e[1], z = p[2] + e[2]; if (!inGrid(x, y, z)) continue; const c = cid(x, y, z), j = grid[c]; if (j >= 0) edge.add(j); else if (lost.has(c) && !done.has(c)) { done.add(c); st.push([x, y, z]); } } }
    if (edge.size < 2) { if (edge.size) { const o = b[[...edge][0]]; if (!N6.some(e => at(grid, o.x + e[0], o.y + e[1], o.z + e[2]) >= 0)) return true; } continue; } const first = edge.values().next().value, vis = new Set([first]), q = [first]; edge.delete(first);
    while (q.length && edge.size) { const u = b[q.pop()]; for (const e of N6) { const x = u.x + e[0], y = u.y + e[1], z = u.z + e[2]; if (x < B[0] || y < B[1] || z < B[2] || x > B[3] || y > B[4] || z > B[5]) continue; const j = at(grid, x, y, z); if (j < 0 || vis.has(j)) continue; const w = b[j]; if (w.grp !== u.grp) { const up = w.grp >= 0 ? w : u, lo = w.grp >= 0 ? u : w; if (lo.grp >= 0 || b[turrets[up.grp].ring] !== lo) continue; } vis.add(j); edge.delete(j); q.push(j); } }
    if (edge.size) return true; }
  return false;
}
/* ---------- small maths ---------- */
function qmat(q, m) { const [x, y, z, w] = q; m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y - z * w); m[2] = 2 * (x * z + y * w); m[3] = 2 * (x * y + z * w); m[4] = 1 - 2 * (x * x + z * z); m[5] = 2 * (y * z - x * w); m[6] = 2 * (x * z - y * w); m[7] = 2 * (y * z + x * w); m[8] = 1 - 2 * (x * x + y * y); }
const gauss = () => { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2831853 * Math.random()); };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; };

/* ---------- sea ---------- */
const WAVES = [[118, .52, .35, .3], [71, .3, -.55, 1.7], [37, .15, 1.1, 4.1], [19, .06, -1.5, 2.2]].map(([L, a, th, ph]) => { const k = 2 * Math.PI / L; return { kx: k * Math.sin(th), kz: k * Math.cos(th), a, w: Math.sqrt(GRAV * k), ph }; });

/* ---------- ship ---------- */
let nextId = 1;
class Ship {
  constructor(world, design, o = {}) {
    this.world = world; this.id = nextId++; this.name = design.name; this.team = o.team || 0; this.isPlayer = !!o.player; this.fc = fcOf(design.fc || (o.player ? null : { ...FC, far: 0 })); this.locks = new Map(); this.free = 1; /* 0 = the player let go, so no automatic lock */
    this.b = design.blocks.map(b => ({ t: b.t, x: b.x, y: b.y, z: b.z, r: b.r || 0, c: b.c || 0, cal: b.cal, ch: b.ch, sh: b.sh, mag: b.mag, nb: b.nb, num: b.num, td: b.td, ms: b.ms, opt: b.opt, fr: b.fr, hp: T[b.t].hp, alive: true }));
    this.grid = makeGrid(this.b); this.turrets = findTurrets(this.b, this.grid);
    const air = findAir(this.b, this.grid); this.comp = air.comp; this.comps = air.comps; this.links = [];
    this.n0 = this.b.length; this.cost = this.b.reduce((s, b) => s + valueOf(b), 0);
    this.pos = [0, 0, 0]; this.vel = [0, 0, 0]; this.q = [0, 0, 0, 1]; this.w = [0, 0, 0]; this.R = new Float64Array(9); this.com = [0, 0, 0];
    this.ctrl = { throttle: 0, rudder: 0, fire: false, aim: null, aimVel: null, group: 0 }; this.rud = 0; this.thr = 0;
    this.dead = false; this.why = ''; this.wet = 0; this.over = 0; this.idle = 0; this.water = 0; this.dmgDone = 0; this.kills = 0; this.dirty = false; this.lastRebuild = -9; this.guns = []; this.launchers = []; this.lasers = 0; this.spot = null; this.con = new Map(); this.seek = new Map(); this.last = new Map(); this.lock = null; this.wl0 = null; this.supply = false; this.charge = 0; this.ammo = 0; this.fuel = 0; this.stores = 0; this.tanks = 0;
    const h = o.heading || 0; this.q = [0, Math.sin(h / 2), 0, Math.cos(h / 2)]; qmat(this.q, this.R);
    this.refresh(true); this.ammo = this.stores * STORE; this.fuel = this.tanks * TANK; this.charge = this.pow.batts * BATT;
    const rep = o.rep || report(design.blocks); this.pos = [o.x || 0, rep.waterline === null ? this.com[1] : this.com[1] - rep.waterline, o.z || 0];
    this.wl0 = rep.waterline; this.pow = powerOf(this.b, this.grid, this.wl0); this.det = detectOf(this.b, this.grid, this.wl0, this.guns);
    this.pref = 900; if (this.guns.length) { const c = Math.max(...this.guns.map(g => g.s.cal)); this.pref = clamp(280 + c * 3.6, 350, 1500); }
    this.ai = { t: Math.random(), q: 0, err: [0, 0, 0], next: 0, side: Math.random() < .5 ? 1 : -1 };
  }
  // grid point -> world
  toWorld(x, y, z, o = [0, 0, 0]) { const R = this.R, a = x - this.com[0], b = y - this.com[1], c = z - this.com[2]; o[0] = this.pos[0] + R[0] * a + R[1] * b + R[2] * c; o[1] = this.pos[1] + R[3] * a + R[4] * b + R[5] * c; o[2] = this.pos[2] + R[6] * a + R[7] * b + R[8] * c; return o; }
  toLocal(p, o = [0, 0, 0]) { const R = this.R, a = p[0] - this.pos[0], b = p[1] - this.pos[1], c = p[2] - this.pos[2]; o[0] = R[0] * a + R[3] * b + R[6] * c + this.com[0]; o[1] = R[1] * a + R[4] * b + R[7] * c + this.com[1]; o[2] = R[2] * a + R[5] * b + R[8] * c + this.com[2]; return o; }
  dirW(v) { const R = this.R; return [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]]; }
  dirL(v) { const R = this.R; return [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]]; }
  velAt(p) { const x = p[0] - this.pos[0], y = p[1] - this.pos[1], z = p[2] - this.pos[2], w = this.w; return [this.vel[0] + w[1] * z - w[2] * y, this.vel[1] + w[2] * x - w[0] * z, this.vel[2] + w[0] * y - w[1] * x]; }
  impulse(p, J) { // instant change of momentum at a world point
    const M = this.mass + this.water * RHO; for (let i = 0; i < 3; i++) this.vel[i] += J[i] / M;
    const x = p[0] - this.pos[0], y = p[1] - this.pos[1], z = p[2] - this.pos[2]; const t = this.dirL([y * J[2] - z * J[1], z * J[0] - x * J[2], x * J[1] - y * J[0]]);
    const a = this.dirW([t[0] / this.I[0], t[1] / this.I[1], t[2] / this.I[2]]); for (let i = 0; i < 3; i++) this.w[i] += a[i];
  }
  // block in a turret: where it really is after the turret has turned (grid coordinates)
  turn(ti, x, z, s = 1) { const t = this.turrets[ti], c = Math.cos(t.yaw * s), n = Math.sin(t.yaw * s), a = x - t.x, b = z - t.z; return [t.x + a * c + b * n, t.z - a * n + b * c]; }
  // the same for a turret whose ring may stand any way: a place, and a direction. s = -1: back again
  turnP(ti, x, y, z, s = 1) { const t = this.turrets[ti]; if (!t.F) { const q = this.turn(ti, x, z, s); return [q[0], y, q[1]]; } const v = spinAbout(t.F.Y, [x - t.x, y - t.y, z - t.z], t.yaw * s); return [t.x + v[0], t.y + v[1], t.z + v[2]]; }
  turnD(ti, v, s = 1) { const t = this.turrets[ti]; return spinAbout(t.F ? t.F.Y : DIRS[4], v, t.yaw * s); }
  blockWorld(i) { const b = this.b[i]; if (b.grp < 0) return this.toWorld(b.x, b.y, b.z); return this.toWorld(...this.turnP(b.grp, b.x, b.y, b.z)); }

  refresh(first) { // after building or damage: weights, panels, guns, power
    const b = this.b; if (IW.devsOf) this.devs = IW.devsOf(this); this.rams = this.b.filter(b => b.alive && T[b.t].ram); if (IW.loadHangs) IW.loadHangs(b, this.grid, this.launchers, this.supply); const old = this.com, guns = findGuns(b, this.grid, this.turrets), mp = massProps(b);
    if (!first) { const p = this.toWorld(mp.c[0], mp.c[1], mp.c[2]); this.vel = this.velAt(p); this.pos = p; }
    this.chassis = null; this.com = mp.c; this.mass = mp.m; this.I = mp.I; this.pow = powerOf(b, this.grid, this.wl0);
    let nc = b.length, ci = 0; for (const c of this.comps) nc += c.cells.length; const cells = new Float32Array(nc * 4), cell = (x, y, z, v) => { cells[ci] = x; cells[ci + 1] = y; cells[ci + 2] = z; cells[ci + 3] = v; ci += 4; }, pan = hullFaces(b, this.grid, this.comp, mp.c); let rad = 0; this.props = []; this.rudders = []; this.pumps = 0; this.fcs = 0; this.stores = 0; this.holds = 0; this.holdAt = [0, 0, 0]; this.tanks = 0; this.bridges = 0; this.nav = 0; this.radio = 0; this.quiet = 0; this.makers = []; this.beds = []; const most = fitters(this.heft = Math.max(this.heft || 0, mp.m)), room = { 75: most, 76: most, 77: most }; this.brs = []; this.nAlive = 0; const lay = [];
    b.forEach((k, i) => {
      if (!k.alive) return; this.nAlive++; const t = T[k.t], x = k.x - mp.c[0], y = k.y - mp.c[1], z = k.z - mp.c[2]; rad = Math.max(rad, x * x + y * y + z * z);
      if (k.t > 9) { if (k.t === 10) this.brs.push(k); if (k.t === 14) this.props.push(i); else if (k.t === 15) this.rudders.push(i); else if (k.t === 16) this.pumps++; else if (k.t === 27) this.fcs += k.out ? 0 : 1; else if (k.t === 19) this.stores++; else if (k.t === 241) { this.holds++; for (let a = 0; a < 3; a++) this.holdAt[a] += [k.x, k.y, k.z][a]; } else if (k.t === 12) this.tanks++; else if (k.t === 10) this.bridges++; else if (k.t === 72 && !k.out) this.nav++; else if (k.t === 74 && !k.out) { this.radio++; this.quiet += optOf(k)[0]; } else if (k.t === 75 || k.t === 76) { if (room[k.t]-- > 0) this.makers.push(k); else k.on = 0; } else if (k.t === 77 && room[77]-- > 0) this.beds.push(k); if (k.t === 14 || k.t === 61) { const o = optOf(k); k.duty = { lift: lifts(k), turn: turnsOnly(k, o), only: o[0] === 2, back: o[1] ? -1 : 1, k: o[2] / 100 }; } }
      if (t.vol) cell(x, y, z, t.vol); if (t.wall && k.grp < 0) { const l = lay[k.y] || (lay[k.y] = [k.x, k.x, k.z, k.z]); if (k.x < l[0]) l[0] = k.x; else if (k.x > l[1]) l[1] = k.x; if (k.z < l[2]) l[2] = k.z; else if (k.z > l[3]) l[3] = k.z; }
    });
    { const area = l => l ? (l[1] - l[0] + 1) * (l[3] - l[2] + 1) : 0; let most = 0; for (const l of lay) most = Math.max(most, area(l)); this.deck = 0; for (let y = lay.length - 1; y >= 0; y--) if (area(lay[y]) >= most / 2) { this.deck = y; break; } } // the top of the hull itself, without masts and towers
    for (const c of this.comps) for (const p of c.cells) cell(p[0] - mp.c[0], p[1] - mp.c[1], p[2] - mp.c[2], 1);
    this.nearMap = null; this.warm = false; this.cells = cells.subarray(0, ci); this.pan = new Float32Array(pan); this.radius = Math.sqrt(rad) + 1;
    const keep = new Map(this.guns.map(g => [g.bi, g])); for (const g of guns) { const o = keep.get(g.bi); if (o && o.mt && !g.mt.rc) { g.mt.rc = o.mt.rc; g.mt.lock = o.mt.lock; } }
    for (const g of guns) { const o = keep.get(g.bi); g.best = g.L.map((q, i) => Math.min(q.s.reload, o && o.p.want === g.p.want && o.best && o.best[i] || 1e9)); /* how fast it loaded before it was damaged */ if (o) { Object.assign(g, { pitch: o.pitch, yaw: o.yaw, temp: o.temp, cd: o.cd, kick: o.kick, gas: o.gas, spin: o.spin, hot: o.hot, cap: Math.min(o.cap || 0, g.s.E || 0), anim: o.anim, state: o.state, tof: o.tof, tg: o.tg, bad: o.bad, k: o.k < g.seq.length ? o.k : 0 }); g.s = g.L[g.seq[g.k]].s; if (g.cd > 0 && g.s.reload < o.s.reload) g.cd *= g.s.reload / o.s.reload; /* a gun that got smaller also finishes the load it is on sooner */ const full = g.s.rounds; g.max = o.max; g.left = Math.min(o.left, full); } else { g.pitch = .03; g.yaw = 0; g.temp = 20; g.cd = Math.random() * .3; g.kick = 0; g.gas = 0; g.spin = 0; g.hot = false; g.cap = 0; g.anim = 0; g.max = g.s.rounds; g.left = this.supply ? 0 : g.max; g.state = 'idle'; } }
    { const was = new Map(this.launchers.map(l => [l.bi, l])); this.launchers = findLaunchers(b, this.grid); this.lasers = lasersOf(b, this.grid); for (const l of this.launchers) { const o = was.get(l.bi); l.left = o ? Math.min(o.left, l.max) : this.supply ? 0 : l.max; l.cd = o ? Math.min(o.cd, l.reload) : 0; l.up = l.four ? o ? o.up : 4 : 0; l.at = o ? o.at : 0; l.fill = o ? o.fill : 0; l.state = o ? o.state : 'ready'; if (o && l.bay) { l.door = o.door; l.openT = o.openT; l.want = o.want; } } }
    this.ammo = Math.min(this.ammo, this.stores * STORE); this.fuel = Math.min(this.fuel, this.tanks * TANK); this.charge = Math.min(this.charge, this.pow.batts * BATT); this.guns = guns; this.turrets.forEach((t, i) => { t.alive = b[t.ring].alive; t.mass = 0; for (const m of t.members) if (b[m].alive) t.mass += b[m].m; t.guns = guns.filter(g => g.grp === i); t.laun = this.launchers.filter(l => l.grp === i && !onAxis(l.dir, t)); t.mix = new Set(t.guns.flatMap(g => g.L.map(q => shellId(q.sh)))).size > 1; t.rate = turnRate(t, t.mass, t.guns[0]) * Math.PI / 180; });
    this.dc = b.some(k => k.t === 69 && k.alive && !k.out); this.pdOn = guns.some(g => g.p.cw) || this.launchers.some(l => l.c.ciws); if (!this.pdOn) for (const g of guns) g.pd = null;
    { let top = 0; for (const q of b) if (q.alive !== false && q.y > top) top = q.y; this.peak = top + .5 - mp.c[1]; } // the masthead, which looks over the land
    this.det = detectOf(b, this.grid, this.wl0, guns); this.mainCal = guns.length ? Math.max(...guns.map(g => g.s.cal)) : 0;
    let x0 = 99, x1 = -99, y0 = 99, y1 = -99, z0 = 99, z1 = -99; for (const k of b) if (k.alive && k.grp < 0) { x0 = Math.min(x0, k.x); x1 = Math.max(x1, k.x); y0 = Math.min(y0, k.y); y1 = Math.max(y1, k.y); z0 = Math.min(z0, k.z); z1 = Math.max(z1, k.z); } this.box = [x0 - .5, y0 - .5, z0 - .5, x1 + .5, y1 + .5, z1 + .5];
    for (const t of this.turrets) { let a = 0, h = 0; for (const m of t.members) if (b[m].alive) { const q = fromRing(t, b[m].x, b[m].y, b[m].z); a = Math.max(a, Math.hypot(q[0], q[2])); h = Math.max(h, q[1]); } const r = t.reach = a + 1; h += .5; if (!t.F) t.box = [t.x - r, t.y + .5, t.z - r, t.x + r, t.y + h, t.z + r]; else { const p = [t.x, t.y, t.z], A = t.F.Y; t.box = [...p.map((c, i) => A[i] ? c + (A[i] > 0 ? .5 : -h) : c - r), ...p.map((c, i) => A[i] ? c + (A[i] > 0 ? h : -.5) : c + r)]; } t.arc = arcOf(b, this.grid, this.turrets, t); if (!t.arc) t.yaw = wrap(t.yaw); }
  }
  kill(i) { if (this.god) return;
    const b = this.b[i]; if (!b.alive) return; b.alive = false; b.hp = 0; b.gt = this.world.time; this.grid[cid(b.x, b.y, b.z)] = -1; this.dirty = true; (this.gone_ || (this.gone_ = [])).push(i);
    const p = this.blockWorld(i), W = this.world; W.events.push({ k: 'break', ship: this, i, p, t: b.t }); if (b.t === 10 && this.isPlayer) this.lastBr = { C: W.rec && W.rec.ship === this && W.rec.blow ? W.rec : null, by: b.by, src: W.rec && W.rec.ship === this && W.rec.blow || W.src === 'fire' ? W.src || '' : '' };
    if (b.t === 24) { const g = this.guns.find(g => g.cluster.parts.includes(i)), f = g ? g.left / Math.max(1, g.max) : 1; if (f > .02 && !(g && g.s.laser) && !(g && g.s.rail && !g.L.some(q => q.s.load))) /* slugs do not burn, but rounds with a filling do */ W.queue.push({ at: W.time + .04 + Math.random() * .25, p, tnt: 6 + 26 * f, by: b.by, mag: true, rec: W.rec }); }
    else if (b.t === 19) { const n = Math.max(1, this.stores), f = this.ammo / (n * STORE); this.ammo *= 1 - 1 / n; this.stores = n - 1; if (f > .02) W.queue.push({ at: W.time + .04 + Math.random() * .25, p, tnt: 5 + 20 * f, by: b.by, mag: true, rec: W.rec }); }
    else if (b.t === 12) { const n = Math.max(1, this.tanks); this.fuel *= 1 - 1 / n; this.tanks = n - 1; W.queue.push({ at: W.time + .03 + Math.random() * .2, p, tnt: this.supply && this.fuel < 50 ? 1.5 : 7, by: b.by, fuel: true, rec: W.rec }); }
    else if (b.t === 236) { const e = this.pow.list.find(e => e.steam && e.parts.includes(i)); if (e && e.made > 0 && !this.dead && !(this.supply && this.fuel <= 0)) W.queue.push({ at: W.time + .03 + Math.random() * .15, p, tnt: 6, by: b.by, fuel: true, rec: W.rec }); } /* the steam gets out all at once */
    else if (T[b.t].dev === 'mine') { if (b.dv && b.dv.left >= 1) W.queue.push({ at: W.time + .05 + Math.random() * .25, p, tnt: Math.min(45, 4 + b.dv.left * (T[b.t].big ? 6 : 2)), by: b.by, mag: true, rec: W.rec }); if (b.dv) b.dv.left = 0; }
    else if (T[b.t].dev && b.dv && b.dv.left > 0 && IW.armBang) { W.queue.push({ at: W.time + .05 + Math.random() * .25, p, tnt: IW.armBang(T[b.t].dev, b.dv.left), by: b.by, mag: true, rec: W.rec }); b.dv.left = 0; }
    else if (isLau(b.t) || b.t === 64 || T[b.t].hang) { const own = isLau(b.t), l = this.launchers.find(l => l.bi === i || l.cells && l.cells.includes(i) || !own && l.c.parts.includes(i)); if (l && l.left >= 1) { const n = !own ? Math.max(1, l.left) : l.four ? Math.min(4, l.left) : 1; if (!own) l.left = Math.min(l.left, l.four ? 4 : 1); W.queue.push({ at: W.time + .05 + Math.random() * .25, p, tnt: Math.min(45, 4 + n * l.g.tnt * .12), by: b.by, mag: true, rec: W.rec }); } }
    else if (b.t === 67) { const g = this.guns.find(g => g.cluster.parts.includes(i)); if (g && g.cap > 1e6) W.queue.push({ at: W.time + .03 + Math.random() * .1, p, tnt: 1 + g.cap / 2e7, by: b.by, fuel: true, rec: W.rec }); }
    else if (b.t === 60) { const n = Math.max(1, this.pow.batts), f = this.charge / (n * BATT); this.charge *= 1 - 1 / n; this.pow.batts = n - 1; if (f > .05) W.queue.push({ at: W.time + .03 + Math.random() * .2, p, tnt: 1 + 2 * f, by: b.by, fuel: true, rec: W.rec }); }
  }
  // how many blocks away the nearest part of the ship is, for proximity fuzes (up to 12)
  nearAt(p) {
    if (!this.nearMap) { const N = this.nearMap = new Uint8Array(NCELL).fill(13); let q = []; this.b.forEach(b => { if (b.alive) { const c = cid(b.x, b.y, b.z); N[c] = 0; q.push(b.x, b.y, b.z); } }); for (let d = 1; d < 13 && q.length; d++) { const w = []; for (let i = 0; i < q.length; i += 3) for (const e of N6) { const x = q[i] + e[0], y = q[i + 1] + e[1], z = q[i + 2] + e[2]; if (!inGrid(x, y, z)) continue; const c = cid(x, y, z); if (N[c] > d) { N[c] = d; w.push(x, y, z); } } q = w; } }
    const l = this.toLocal(p), x = clamp(Math.round(l[0]), -OX, OX), y = clamp(Math.round(l[1]), 0, GY - 1), z = clamp(Math.round(l[2]), -OZ, OZ); return this.nearMap[cid(x, y, z)] * .8 + Math.hypot(l[0] - x, l[1] - y, l[2] - z) - .3;
  }
  burn(dt) { // fires eat the block they are on, creep to what burns well, and go out under water
    if (!this.fires || !this.fires.length) return; const W = this.world, out = new Set();
    for (const f of this.fires.slice()) { const b = this.b[f.i], p = this.blockWorld(f.i); if (!b.alive || (f.t -= dt) <= 0 || p[1] < W.waveH(p[0], p[2]) - .2) { b.lit = false; out.add(f); continue; }
      W.rec = f.rec || null; W.src = 'fire'; this.hurt(f.i, (f.sp ? 6 : 16) * burnOf(b.t) * dt, f.by); if (Math.random() < (f.sp ? f.t > 2 ? 1.3 : 0 : .3) * dt) { const e = N6[Math.random() * 6 | 0], j = at(this.grid, b.x + e[0], b.y + e[1], b.z + e[2]); if (j >= 0 && burnOf(this.b[j].t) >= .8) this.light(j, f.t * .8, f.by, f.sp); } W.rec = null; W.src = ''; }
    this.fires = this.fires.filter(f => !out.has(f));
  }
  light(i, t, by, sp) { /* sp = burning fuel: it creeps on much faster */ if (this.god) return false; const b = this.b[i], L = this.fires || (this.fires = []); if (!b.alive || b.lit || L.length > 70) return false; b.lit = true; const C = this.world.rec; L.push({ i, t, by, sp: sp ? 1 : 0, rec: C && C.ship === this && C.blow ? C : null }); return true; }
  jam(list, until) { if (this.god) return 0; let n = 0; for (const i of list) { const b = this.b[i]; if (!b.alive) continue; if (!b.out) n++; b.out = true; b.back = Math.max(b.back || 0, until); } if (n) { this.jams = 1; this.refresh(); this.world.events.push({ k: 'jam', ship: this, n, secs: until - this.world.time }); } return n; }
  unjam() { if (!this.jams) return; let left = 0, n = 0; for (const b of this.b) if (b.out) { if (b.back <= this.world.time) { b.out = false; n++; } else left++; } if (n) this.refresh(); if (!left) { this.jams = 0; if (n) this.world.events.push({ k: 'unjam', ship: this }); } }
  hurt(i, d, by) { if (this.god) return; const b = this.b[i]; if (!b.alive || d <= 0) return; if (this.tough) d *= this.tough; /* the ships you guard in Survival take less */ const q = Math.min(b.hp, d), P = T[b.t].len ? pieceOf(this.b, this.grid, i) : [i]; for (const j of P) { this.b[j].hp -= d; this.b[j].by = by; } if (by && by.team !== this.team) this.fought = by.fought = this.world.time; if (by && by !== this && by.team !== this.team) by.dmgDone += q; const C = this.world.rec; if (C && C.ship === this) C.dmg.set(i, 1); if (b.hp <= 0) for (const j of P) { if (C && C.ship === this) C.gone.push(j); this.kill(j); } }
  rebuild() {
    this.dirty = false; this.lastRebuild = this.world.time;
    const L = this.gone_; this.gone_ = null; const loose = L && !this.cutAll && !mayBreak(this, L) ? [] : looseBlocks(this.b, this.grid, this.turrets), shot = loose.some(i => this.b[i].t === 10), big = loose.length > this.nAlive * .25;
    if (loose.length) { this.world.events.push({ k: 'loose', ship: this, blocks: loose.map(i => ({ i, p: this.blockWorld(i) })), v: this.vel.slice() }); for (const i of loose) { const b = this.b[i]; b.alive = false; b.gt = this.world.time; this.grid[cid(b.x, b.y, b.z)] = -1; } }
    this.cutAll = false; this.findHoles(); if (this.b.length > 30000) { this.late = [big, shot]; return; } /* a giant ship takes the second half in the next step */ this.rest(big, shot);
  }
  rest(big, shot) {
    this.late = null; this.refresh();
    if (!this.bridges && !this.dead) this.die(big ? 'broken in two' : shot ? 'bridge shot away' : 'bridge destroyed');
  }
  findHoles() { // follow shot-away cells from the sea into each compartment
    for (const c of this.comps) c.holes = []; this.links = []; const vis = new Set();
    for (const b of this.b) {
      if (b.alive || b.grp >= 0 || !T[b.t].wall) continue; const s = cid(b.x, b.y, b.z); if (vis.has(s)) continue; vis.add(s);
      const st = [[b.x, b.y, b.z]], touch = []; let sea = 0;
      while (st.length) { const [x, y, z] = st.pop(); for (const e of N6) { const a = x + e[0], h = y + e[1], c = z + e[2]; if (!inGrid(a, h, c)) { sea++; continue; } const k = cid(a, h, c), v = this.comp[k]; if (v === 0) sea++; else if (v > 0) touch.push([v, x, y, z]); else if (v === -2 && this.grid[k] < 0) { if (!vis.has(k)) { vis.add(k); st.push([a, h, c]); } } else if (v === -1) sea++; } }
      if (sea) for (const t of touch) this.comps[t[0] - 1].holes.push([t[1], t[2], t[3]]);
      const ids = [...new Set(touch.map(t => t[0]))]; for (let i = 1; i < ids.length; i++) this.links.push([ids[0] - 1, ids[i] - 1]);
    }
  }
  die(why) { if (this.dead || this.god) return; this.dead = true; this.why = why; this.ctrl.fire = false; this.ctrl.throttle = 0; const how = this.how = this.isPlayer ? this.howLost(why) : null; this.world.events.push(how ? { k: 'dead', ship: this, why, how } : { k: 'dead', ship: this, why }); }
  /* What sank a player's ship: the one hit that did it (World.blow keeps them), as something that can be shown again, also on another computer */
  howLost(why) {
    const T1 = this.world.time, L = this.blows || [], most = (Q, f) => Q.reduce((a, c) => { const v = f(c); return v > 0 && (!a || v >= a.v) ? { c, v } : a; }, null), H = new Set(); let C = null, by = null, src = '', holes = 0;
    if (/^b/.test(why)) { const q = this.lastBr; if (why === 'bridge destroyed' && q) { C = q.C; by = q.by; src = q.src; } if (!C && !by) { const m = most(L.filter(c => T1 - c.last < 3), c => c.gone.length); C = m && m.c; } }
    else { for (const c of this.comps) if (c.water > .3) for (const h of c.holes) H.add(cid(...h)); const wet = c => { let n = 0; for (const i of c.gone) { const b = this.b[i]; if (H.has(cid(b.x, b.y, b.z))) n++; } return n; }, m = most(L, wet); C = m && m.c; holes = L.filter(c => c !== C && wet(c)).length; }
    if (C) by = C.by; const r = (v, k = 100) => Math.round(v * k) / k, how = { why, src, t: r(T1), by: by ? by.id : 0, name: by ? by.name : '', team: by ? by.team : -1, me: by === this ? 1 : 0, kind: '' }; if (!C) return how;
    const D = [], first = C.gone.filter(i => { const b = this.b[i]; return b.t > 9 || H.has(cid(b.x, b.y, b.z)); }), B = [...new Set([...first, ...C.gone])].slice(0, 500), lost = {}, far = this.radius + 16; for (const i of C.gone) { const t = this.b[i].t; if (t > 9) lost[t] = (lost[t] || 0) + 1; } for (const i of [...C.dmg.keys()].slice(0, 300)) { const b = this.b[i]; if (b && b.alive) D.push(i, Math.round(b.hp / T[b.t].hp * 100)); }
    const P = C.P.map(p => p.filter((q, i) => i < 2 || Math.hypot(q[0] - this.com[0], q[1] - this.com[1], q[2] - this.com[2]) < far).slice(0, 24).map(q => q.map(v => r(v, 10)))), F = C.from;
    return Object.assign(how, { kind: C.kind, tag: C.tag, cal: C.cal, rail: C.rail, n: C.n, r: C.r, mag: C.mag, at: r(C.at, 1000), ago: r(T1 - C.last, 10), holes, lost, hull: C.gone.length, P, D, B, o: C.o.map(v => r(v)), q: C.q.map(v => r(v, 1e5)), yaw: C.yaw, v: C.v && C.v.map(v => r(v, 10)), len: C.len, from: F ? { p: F.p.map(v => r(v)), v: F.v.map(v => r(v, 10)), o: F.o.map(v => r(v)), q: F.q.map(v => r(v, 1e5)) } : null, dist: F ? Math.round(Math.hypot(F.p[0] - C.p[0], F.p[2] - C.p[2])) : 0 });
  }


  stock() { // god mode: everything is always full
    for (const g of this.guns) g.left = g.s.rounds; for (const l of this.launchers) if (l.left < l.max) { l.left = l.max; if (l.hang) this.dirty = true; } this.ammo = this.stores * STORE; this.fuel = this.tanks * TANK; }
  running(dt) { if (this.god) this.stock(); // hand ammunition from the storages to the guns, and burn fuel
    if (this.dead) return; if (this.stores && this.ammo > 0) { let can = CARRY * this.stores * dt + (this.hand || 0); const want = this.guns.filter(g => g.left < g.s.rounds).sort((a, b) => a.left / a.s.rounds - b.left / b.s.rounds); this.hand = want.length ? Math.min(can, Math.max(700, ...want.map(g => g.kg * 1.1))) : 0;
      for (const g of want) { const kg = g.kg, n = Math.min(Math.floor(g.s.rounds - g.left), Math.floor(Math.min(this.hand, this.ammo) / kg)); if (n < 1) continue; g.left += n; this.ammo -= n * kg; this.hand -= n * kg; } }
    if (this.stores && this.ammo > 0) for (const l of this.launchers) { if (l.left >= l.max || l.long || !l.n || this.ammo < l.g.kg) { l.fill = 0; continue; } l.fill = (l.fill || 0) + CARRY * this.stores * dt; if (l.fill >= l.g.kg) { l.fill = 0; l.left++; this.ammo -= l.g.kg; if (l.hang) this.dirty = true; } }
    const pw = this.pow, cap = pw.batts * BATT, k = this.supply && this.fuel <= 0 ? .15 : 1, dr = this.drive = driveOf(pw, this.thr, k, this.rud, this.bow); if (this.world.land) dr.used = this.landW || 0; let load = Math.min(1, Math.abs(this.thr) + dr.turn / Math.max(1, pw.W)), fill = 0;
    if (cap && this.charge < cap && dr.spare > 0) { const c = Math.min(dr.spare * dt, cap - this.charge); this.charge += c; fill = c / dt; load = Math.min(1, load + c / dt / Math.max(1, pw.W)); }
    if (pw.props && this.charge > 0 && (pw.W < 1 || this.supply && this.fuel <= 0)) { dr.each = CREEP; dr.used = CREEP * (pw.pd * Math.abs(this.thr) + pw.pt * Math.abs(this.rud) + pw.pv * Math.abs(this.bow || 0)); this.charge = Math.max(0, this.charge - dr.used * dt); fill = -dr.used; } // no engine or fuel left: the batteries turn the electric propellers
    { const p = this.pwr || (this.pwr = { max: pw.W * k, run: dr.used, fill, gun: 0 }), f = Math.min(1, dt * 3), g = (this.gunE || 0) / dt; this.gunE = 0; p.max = pw.W * k; p.run += (dr.used - p.run) * f; p.fill += (fill - p.fill) * f; p.gun += (g - p.gun) * f; } // for the power display: what the engines can give, what the propellers use, what goes into the batteries and what the railguns draw from them, in watts
    if (this.supply) this.fuel = Math.max(0, this.fuel - pw.burn * BURN * (.08 + .92 * load) * dt);
  }
  power() { return this.pow.W * (this.supply && this.fuel <= 0 ? .15 : 1); } // without fuel the engines only limp along
  flood(dt) {
    const W = this.world, R = this.R; let tot = 0; const working = this.pow.W > 0 && !this.dead, wet = this.comps.filter(c => c.water > .01).length, pump = working && wet ? .4 * this.pumps / wet : 0;
    for (const c of this.comps) {
      const n = c.cells.length;
      if (c.water > .01) { // settle the water in the lowest cells, so a rolling ship feels it slosh
        const ys = c.cells.map(p => [p[0] * R[3] + p[1] * R[4] + p[2] * R[5], p]).sort((a, b) => a[0] - b[0]); let v = c.water, sx = 0, sy = 0, sz = 0; const m = Math.min(n, Math.ceil(v)); for (let i = 0; i < m; i++) { const p = ys[i][1]; sx += p[0]; sy += p[1]; sz += p[2]; }
        c.cx = sx / m; c.cy = sy / m; c.cz = sz / m; c.level = ys[m - 1][0] + this.pos[1] - (this.com[0] * R[3] + this.com[1] * R[4] + this.com[2] * R[5]) + .5;
      } else c.level = -1e9;
      const flow = (h) => { const p = this.toWorld(h[0], h[1], h[2]), sea = W.waveH(p[0], p[2]); const head = sea - Math.max(c.level, p[1]); if (head > 0) c.water += .3 * Math.sqrt(2 * GRAV * head) * dt; else if (c.level > p[1] && c.level > sea) c.water -= .3 * Math.sqrt(2 * GRAV * Math.min(c.level - p[1], c.level - sea)) * dt; };
      for (const h of c.holes) flow(h); if (c.tops.length) for (const h of c.tops) flow(h);
      c.water = clamp(c.water - pump * dt, 0, n); tot += c.water;
    }
    for (const [a, b] of this.links) { const A = this.comps[a], B = this.comps[b], fa = A.water / A.cells.length, fb = B.water / B.cells.length, d = clamp((fa - fb) * 6 * dt, -3, 3); A.water = clamp(A.water - d, 0, A.cells.length); B.water = clamp(B.water + d, 0, B.cells.length); }
    this.water = tot;
  }
  forces(dt) {
    const W = this.world, R = this.R, C = this.cells, P = this.pan, px = this.pos[0], py = this.pos[1], pz = this.pos[2], vx = this.vel[0], vy = this.vel[1], vz = this.vel[2], w = this.w;
    let fx = 0, fy = -this.mass * GRAV, fz = 0, tx = 0, ty = 0, tz = 0, sub = 0, vol = 0;
    const far = this.pos[1] < -40, heavy = C.length > 9000, K = this.hold || (this.hold = [0, 0, 0, 0, 0, 0, 0]), reuse = heavy && this.warm && ((W.tick + this.id) & 1); // big hulls sample the sea every other step
    if (!reuse) { const top = W.sea * CREST - py + .5, low = -top - 2 * py, H = C.length > 40000 ? W.patch(this) : null; // above every crest and below every trough no wave has to be worked out, and giant hulls share samples
    for (let i = 0; i < C.length; i += 4) { const a = C[i], b = C[i + 1], c = C[i + 2], rx = R[0] * a + R[1] * b + R[2] * c, ry = R[3] * a + R[4] * b + R[5] * c, rz = R[6] * a + R[7] * b + R[8] * c; if (ry > top) continue; let f = far || ry < low ? 1 : (H ? H(px + rx, pz + rz) : W.waveH(px + rx, pz + rz)) - (py + ry) + .5; if (f <= 0) continue; if (f > 1) f = 1; const F = f * C[i + 3] * RHO * GRAV; fy += F; tx -= rz * F; tz += rx * F; }
    let wetA = 0;
    for (let i = 0; i < P.length; i += 7) {
      const a = P[i], b = P[i + 1], c = P[i + 2], rx = R[0] * a + R[1] * b + R[2] * c, ry = R[3] * a + R[4] * b + R[5] * c, rz = R[6] * a + R[7] * b + R[8] * c; if (ry > top) continue; let f = far || ry < low ? 1 : (H ? H(px + rx, pz + rz) : W.waveH(px + rx, pz + rz)) - (py + ry) + .5; if (f <= 0) continue; if (f > 1) f = 1;
      const l = P[i + 3], m = P[i + 4], n = P[i + 5], nx = R[0] * l + R[1] * m + R[2] * n, ny = R[3] * l + R[4] * m + R[5] * n, nz = R[6] * l + R[7] * m + R[8] * n, A = P[i + 6] * f; wetA += A;
      const un = (vx + w[1] * rz - w[2] * ry) * nx + (vy + w[2] * rx - w[0] * rz) * ny + (vz + w[0] * ry - w[1] * rx) * nz;
      const flat = slip(n), cd = un > 0 ? .24 + .76 * flat : .08 + .3 * flat, F = -A * (.5 * RHO * cd * un * Math.abs(un) + (700 + 1500 * flat) * un), X = F * nx, Y = F * ny, Z = F * nz;
      fx += X; fy += Y; fz += Z; tx += ry * Z - rz * Y; ty += rz * X - rx * Z; tz += rx * Y - ry * X;
    }
    K[0] = fx; K[1] = fy; K[2] = fz; K[3] = tx; K[4] = ty; K[5] = tz; K[6] = wetA; this.warm = true; } else [fx, fy, fz, tx, ty, tz] = K;
    const wetA = K[6], v2 = Math.hypot(vx, vy, vz), sf = -.5 * RHO * .0032 * wetA * v2; fx += sf * vx; fy += sf * vy; fz += sf * vz; this.wetA = wetA;
    const add = (p, F) => { const rx = p[0] - px, ry = p[1] - py, rz = p[2] - pz; fx += F[0]; fy += F[1]; fz += F[2]; tx += ry * F[2] - rz * F[1]; ty += rz * F[0] - rx * F[2]; tz += rx * F[1] - ry * F[0]; };
    for (const c of this.comps) if (c.water > .01) add(this.toWorld(c.cx, c.cy, c.cz), [0, -c.water * RHO * GRAV, 0]);
    // engines and steering
    const k = this.ctrl, off = this.dead; const tr = dt * (W.land ? 2.5 : .5); this.thr += clamp((off || this.dock ? 0 : k.throttle) - this.thr, -tr, tr); this.rud += clamp((off || this.dock ? 0 : k.rudder) - this.rud, -dt * 1.4, dt * 1.4);
    { const can = !off && this.nav && !this.craft && (this.pow.pv || this.pow.lines.some(n => n.sv)), v = !can ? 0 : k.bow || clamp(-R[5] * 12 + this.dirL(w)[0] * 6, -1, 1); this.bow = (this.bow || 0) + clamp(v - (this.bow || 0), -dt * 1.2, dt * 1.2); } /* upright propellers: the manoeuvre computer keeps the ship level, or lifts or lowers the bow when told to */
    const dr = off ? null : this.drive || driveOf(this.pow, this.thr); let wash = 0; const fwd = R[2] * vx + R[5] * vy + R[8] * vz; this.fwd = fwd;
    const go = Math.abs(this.thr) > .01, swing = Math.abs(this.rud) > .01, tip = Math.abs(this.bow) > .01; if (dr && (go || swing || tip)) for (const [L, each, gear] of [[this.props, dr.each, 1], ...this.pow.lines.map((n, j) => [n.screws, (dr.screw[j] || 0) * 1.25, n.gear])]) if (each) for (const i of L) { const b = this.b[i], q = b.duty; if (!b.alive || !(q.lift ? tip : q.turn ? swing : go)) continue; const p = this.toWorld(b.x, b.y, b.z); if (p[1] > W.waveH(p[0], p[2])) continue;
      if (q.lift) { const c = clamp((b.z - this.com[2]) * .4, -1, 1) * this.bow * (b.r === 5 ? -1 : 1); if (!gear && c < 0) continue; const u = this.dirW(DIRS[b.r]), F = THRUST * each * q.k * c / Math.max(2, Math.abs(vx * u[0] + vy * u[1] + vz * u[2])) * (c < 0 ? .6 : 1); add(p, u.map(v => v * F)); continue; }
      const e = DIRS[b.r & 3], d = q.back < 0 ? [-e[0], 0, -e[2]] : e, u = this.dirW(d), side = q.only ? 0 : clamp(((b.x - this.com[0]) * d[2] - (b.z - this.com[2]) * d[0]) * .4, -1, 1) * this.rud /* which way it helps the turn: by how far it is off to the side, or ahead or astern */, v = Math.abs(vx * u[0] + vy * u[1] + vz * u[2]), thr = q.turn ? side * q.back : clamp(this.thr + side * .5, -1, 1); if (!gear && (q.turn ? thr : this.thr) < 0) continue; /* no way astern without a transmission */
      const T0 = THRUST * each * q.k * thr / Math.max(v, 5) * (thr < 0 ? .6 : 1); add(p, [u[0] * T0, u[1] * T0, u[2] * T0]); if (!d[0]) wash = Math.max(wash, thr * q.k); }
    for (const i of this.rudders) { const b = this.b[i]; if (b.r && idleWay(b)) continue; const p = this.toWorld(b.x, b.y, b.z); if (p[1] > W.waveH(p[0], p[2])) continue; const vl = this.dirL(this.velAt(p)), u = vl[2] + wash * 3.5, ang = clamp(this.rud * .6 - Math.atan2(vl[0], Math.abs(u) + 1.5) * .8 * Math.sign(u || 1), -.6, .6), F = .5 * RHO * 4.5 * u * Math.abs(u) * 2.2 * ang; add(p, this.dirW([F, 0, -Math.abs(F) * .25 * Math.sign(u)])); }
    if (W.land) IW.landForces(this, dt, add); else if (W.isles) IW.aground(this, dt, add); if (this.haul) { const w = (this.haul[0] + this.haul[1] + this.haul[2] + (this.crates || []).reduce((a, q) => a + q[1], 0)) * IW.HEAVY; if (w > 1) { const H = this.holds ? this.holdAt.map(v => v / this.holds) : this.com; add(this.toWorld(H[0], H[1], H[2]), [0, -w * GRAV, 0]); } } if (IW.airForces) IW.airForces(this, dt, add);
    const M = this.mass + this.water * RHO, mf = M / this.mass; this.vel[0] += fx / M * dt; this.vel[1] += fy / M * dt; this.vel[2] += fz / M * dt;
    const t = this.dirL([tx, ty, tz]), wl = this.dirL(w), I = this.I, Ix = I[0] * mf, Iy = I[1] * mf, Iz = I[2] * mf;
    const al = [(t[0] - (Iz - Iy) * wl[1] * wl[2]) / Ix, (t[1] - (Ix - Iz) * wl[2] * wl[0]) / Iy, (t[2] - (Iy - Ix) * wl[0] * wl[1]) / Iz], aw = this.dirW(al);
    for (let i = 0; i < 3; i++) { w[i] = clamp(w[i] + aw[i] * dt, -3, 3); this.pos[i] += this.vel[i] * dt; }
    if (this.pos[1] < -160) { this.pos[1] = -160; this.gone = true; }
    const q = this.q, hx = w[0] * dt / 2, hy = w[1] * dt / 2, hz = w[2] * dt / 2, [x, y, z, s] = q; q[0] += hx * s + hy * z - hz * y; q[1] += hy * s + hz * x - hx * z; q[2] += hz * s + hx * y - hy * x; q[3] += -hx * x - hy * y - hz * z; const l = 1 / Math.hypot(q[0], q[1], q[2], q[3]); for (let i = 0; i < 4; i++) q[i] *= l; qmat(q, R);
  }
  muzzle(g) { // breech pivot, bore direction and muzzle in world space
    if (g.f) { const f = g.f, c = Math.cos(g.pitch), k = [c * Math.sin(g.yaw), Math.sin(g.pitch), c * Math.cos(g.yaw)], l = outF(f, k), loc = g.grp >= 0 ? this.turnD(g.grp, l) : l, [x, y, z] = g.grp >= 0 ? this.turnP(g.grp, g.x, g.y, g.z) : [g.x, g.y, g.z], L = g.p.n + .55, q = [x + loc[0] * L, y + loc[1] * L, z + loc[2] * L]; return { piv: this.toWorld(x, y, z), dir: this.dirW(loc), loc, lx: q[0], ly: q[1], lz: q[2], tip: this.toWorld(...q), base: Math.atan2(loc[0], loc[2]) }; }
    const d = DIRS[g.dir], base = Math.atan2(d[0], d[2]) + (g.grp >= 0 ? this.turrets[g.grp].yaw : 0) + g.yaw, cp = Math.cos(g.pitch), loc = [Math.sin(base) * cp, Math.sin(g.pitch), Math.cos(base) * cp];
    let x = g.x, z = g.z; if (g.grp >= 0) [x, z] = this.turn(g.grp, x, z); const L = g.p.n + .55;
    return { piv: this.toWorld(x, g.y, z), dir: this.dirW(loc), loc, lx: x + loc[0] * L, ly: g.y + loc[1] * L, lz: z + loc[2] * L, tip: this.toWorld(x + loc[0] * L, g.y + loc[1] * L, z + loc[2] * L), base };
  }
  /* ---------- detection and locking on ---------- */
  sees(s) { return s.team === this.team || this.con.has(s.id); }
  top() { return [this.pos[0], Math.max(1.5, this.pos[1] + (this.peak || 1)), this.pos[2]]; }
  clear(s) { const G = this.world.land || this.world.isles; return !G || G.hit(this.top(), s.top()) > 1; } // no land between the two mastheads
  known(e, tip = true) { // where this captain believes a ship is. sure: 2 = own sensors have it, 1 = a friend's do, 0 = only a guess
    const W = this.world; if (this.con.has(e.id)) return { pos: e.pos, vel: e.vel, sure: 2 }; if (W.ships.some(s => s !== this && s.team === this.team && !s.dead && !s.gone && s.con.has(e.id))) return { pos: e.pos, vel: e.vel, sure: 1 };
    let q = this.last.get(e.id); if (!q || W.time - q.t > 75) { if (!tip) return null; const j = Math.min(400, .35 * Math.hypot(e.pos[0] - this.pos[0], e.pos[2] - this.pos[2])); q = { p: [e.pos[0] + gauss() * j, e.pos[2] + gauss() * j], v: [0, 0], acc: 0, t: W.time - 35 }; this.last.set(e.id, q); } // a rough report, so a battle never stands still
    const a = W.time - q.t, m = Math.min(a, 20), r = Math.max(0, a - 20) * 9, w = a * .09 * this.ai.side; return { pos: [q.p[0] + q.v[0] * m + Math.sin(w) * r, 0, q.p[1] + q.v[1] * m + Math.cos(w) * r], vel: [0, 0, 0], sure: 0 }; // on along its last course, then round and round, wider each time
  }
  scan(dt) { // four times a second: who can we detect, with what, and how good is the fix
    const W = this.world, eyes = this.bridges > 0; if (this.dead) { this.con.clear(); this.seek.clear(); this.last.clear(); this.lock = null; this.locks.clear(); return; }
    for (const s of W.ships) { if (s === this || s.team === this.team) continue; const old = this.con.get(s.id); if (s.dead || s.gone) { this.con.delete(s.id); this.seek.delete(s.id); this.last.delete(s.id); continue; }
      const dist = Math.hypot(s.pos[0] - this.pos[0], s.pos[2] - this.pos[2]), size = clamp(Math.sqrt(s.radius / 25), .55, 1.45), fog = clamp(1 - .1 * W.sea, .6, 1), errs = []; let by = [], rate = 0; const see = r => { rate = Math.max(rate, .06 + .35 * (1 - dist / r)) + (rate ? .04 : 0); };
      for (const k in this.det.types) { const q = this.det.types[k], t = +k; let r = typeRange(t, q); if (t === 31 || t === 32) r *= fog * size; else if (t === 33) r *= size; else if (t === 34) r *= size * (s.pow.W > 0 ? .75 + .4 * Math.abs(s.thr) : .5) * (s.guns.some(g => g.temp > 200) ? 1.2 : 1); else r *= .6 + Math.hypot(s.vel[0], s.vel[2]) * .07; if (dist <= r) { by.push(t); errs.push(typeErr(t, q.n)); see(r); } }
      let near = eyes && dist < EYES.rng * fog * size; if (near) see(EYES.rng * fog * size); if ((near || by.length) && (!this.clear(s) || W.smokes.length && IW.smoked(W, this, s))) { near = false; by = []; } // land and smoke hide a ship from everything
      const was = this.seek.get(s.id) || 0; if (!by.length && !near) { if (was > 0) this.seek.set(s.id, Math.max(0, was - dt / 20)); if (old && (old.lost += dt) > 2) this.con.delete(s.id); continue; }
      const sp = Math.hypot(s.vel[0], s.vel[2]); if (!old) { const p = was + dt * rate * size * (.6 + Math.min(.8, sp * .05)) * (W.time - (s.fought ?? -99) < 3 ? 3 : 1) * (dist < 350 ? 4 : 1); this.seek.set(s.id, Math.min(1, p)); if (p < 1) continue; } // being found takes a moment
      { const q = this.last.get(s.id), n = { p: [s.pos[0], s.pos[2]], v: [s.vel[0], s.vel[2]], t: W.time, acc: 0 }; if (q && old && W.time > q.t) n.acc = q.acc + (Math.hypot(n.v[0] - q.v[0], n.v[1] - q.v[1]) / (W.time - q.t) - q.acc) * .3; this.last.set(s.id, n); } // acc = how hard it turns
      const err = by.length ? joinErr(errs) * this.det.mul * KINDERR[by.length] : EYES.err * 1.5; this.con.set(s.id, { s, by, err, dist, lost: 0 }); }
    const L = this.lock; if (L) { const c = this.con.get(L.s.id); if (!c || !this.det.power) { this.lock = null; W.events.push({ k: 'unlock', ship: this, s: L.s, why: !this.det.power ? 'central computer lost' : L.s.dead ? 'target lost' : 'contact lost' }); } else { L.blind = !c.by.length; L.err = lockErr(L, c); L.by = c.by; } }
    this.pickTargets();
  }
  pickTargets() { // the fire control settings: lock on by itself, and share out targets
    const F = this.fc, far = F.from ? F.from * 100 : 1e9, on = this.det.power > 0, cand = on ? [...this.con.values()].filter(c => c.by.length && c.dist <= far && (!c.s.calm /* the crew starts no wars */ || this.lock && this.lock.s === c.s)) : [];
    if (F.auto && this.free && !this.lock && cand.length) { const v = c => F.auto === 1 ? c.dist : F.auto === 2 ? -c.s.nAlive : c.s.nAlive / c.s.n0; this.lockOn(cand.reduce((a, b) => v(b) < v(a) ? b : a).s); }
    if (!F.share || !on) { this.locks.clear(); for (const g of this.guns) g.tg = null; return; }
    for (const [id, L] of this.locks) { const c = this.con.get(id); if (!c || (c.dist > far || c.s.calm) && L !== this.lock) { this.locks.delete(id); continue; } L.blind = !c.by.length; L.err = lockErr(L, c); L.by = c.by; }
    for (const c of cand) if (!this.locks.has(c.s.id)) this.locks.set(c.s.id, this.lock && this.lock.s === c.s ? this.lock : this.newLock(c)); if (this.lock) this.locks.set(this.lock.s.id, this.lock);
    const T0 = this.world.time, L = [...this.locks.values()].filter(q => q.p >= 1 && !q.s.dead); // a turret turns as one, so its guns share a target
    const units = this.turrets.map(t => t.guns).concat(this.guns.filter(g => g.grp < 0).map(g => [g])); for (const G of units) { const g = G[0]; if (!g) continue; if (F.share === 2 && g.s.cal >= this.mainCal * .75) { for (const q of G) q.tg = null; continue; }
      if (g.state === 'masked' || g.state === 'arc') g.bad = { id: g.tg, t: T0 + 6 }; let best = null, bs = 0; for (const q of L) { let s = this.chance(g, q); if (g.bad && g.bad.id === q.s.id && g.bad.t > T0) s *= .02; if (q.s.id === g.tg) s *= 1.35; if (s > bs) { bs = s; best = q; } } for (const q of G) q.tg = best ? best.s.id : null; }
  }
  // what a gun with a frame of its own has to do to point along l: [sideways, up], from where its turret stands now
  bear(g, l) { const v = intoF(g.f, g.grp >= 0 ? this.turnD(g.grp, l, -1) : l); return [Math.atan2(v[0], v[2]), Math.asin(clamp(v[1], -1, 1)), v[2]]; }
  off(g, l) { if (g.f) { const n = Math.hypot(...l) || 1; l = l.map(c => c / n); if (g.grp < 0) { const [w, p, c] = this.bear(g, l); return [Math.acos(clamp(c, -1, 1)), Math.abs(w) <= .2 && Math.abs(p) <= .62]; } const t = this.turrets[g.grp], [e, ok] = swingTo(t, turnWant(t, g.dir, l)), h = dot3(l, (t.F || UPF).Y), p = g.f.ax ? Math.acos(clamp(h * dot3(g.f.Z, (t.F || UPF).Y), -1, 1)) : Math.asin(clamp(h, -1, 1)); return [Math.abs(e) * (g.f.ax ? Math.min(1, p) : 1), ok && p > -.2 && p < .66]; }
    const d = DIRS[g.dir], w = wrap(Math.atan2(l[0], l[2]) - Math.atan2(d[0], d[2])); if (g.grp < 0) return [Math.abs(w), Math.abs(w) <= .2]; const [e, ok] = swingTo(this.turrets[g.grp], w); return [Math.abs(e), ok]; } // how far a gun has to turn to point along l, and whether it can
  bore(g, l, el) { // the gun's bore if it pointed along l, for a look at what is in the way
    if (g.f) { const n = Math.hypot(...l) || 1, loc = l.map(c => c / n), L = g.p.n + .55, t = this.turrets[g.grp]; let q = [g.x, g.y, g.z]; if (t) { const y = t.yaw; t.yaw = turnWant(t, g.dir, l); q = this.turnP(g.grp, ...q); t.yaw = y; } return { loc, lx: q[0] + loc[0] * L, ly: q[1] + loc[1] * L, lz: q[2] + loc[2] * L }; }
    let x = g.x, z = g.z; const w = Math.atan2(l[0], l[2]), c = Math.cos(el), loc = [Math.sin(w) * c, Math.sin(el), Math.cos(w) * c], L = g.p.n + .55; if (g.grp >= 0) { const t = this.turrets[g.grp], d = DIRS[g.dir], y = t.yaw; t.yaw = w - Math.atan2(d[0], d[2]); [x, z] = this.turn(g.grp, x, z); t.yaw = y; }
    return { loc, lx: x + loc[0] * L, ly: g.y + loc[1] * L, lz: z + loc[2] * L };
  }
  chance(g, L) { // how good is this gun's shot at that ship? bigger = better, 0 = pointless
    const e = L.s, dx = e.pos[0] - this.pos[0], dz = e.pos[2] - this.pos[2], R = Math.hypot(dx, dz), s = elevFor(g.s, R), l = this.dirL(g.f ? [dx, e.pos[1] - this.pos[1], dz] : [dx / R, 0, dz / R]), [a, can] = this.off(g, l);
    if (!can || this.masked(g, this.bore(g, l, s ? s.e : .3))) return 0; const tof = s ? s.t : 30, off = R * L.err + g.s.spread * R / 1000 + Math.hypot(e.vel[0], e.vel[2]) * tof * .08 + 1; return Math.min(1, e.radius / off) / (1 + tof * .15) / (1 + (g.grp < 0 ? 0 : a * .5)) * (s ? 1 : .01);
  }
  canLock(s) { const c = this.con.get(s.id); return !this.det.power ? 'Locking on needs a central computer.' : !c ? 'That ship is not detected.' : !c.by.length ? 'Your sensors cannot find it. The crew can only see it.' : ''; }
  lockOn(s) { const no = this.canLock(s); if (no) return no; const c = this.con.get(s.id); this.lock = this.locks.get(s.id) || this.newLock(c); this.free = 1; return ''; }
  newLock(c) { return { s: c.s, p: 0, z: 0, err: c.err * 2.2, by: c.by, n: [gauss(), gauss(), gauss()], aim: c.s.pos.slice(), vel: c.s.vel }; }
  track(dt) { // keep the lock's aim point on the target, off by as much as the fix is off
    const A = new Set(this.locks.values()); if (this.lock) A.add(this.lock); const n = 1 + .35 * Math.max(0, A.size - 1); for (const L of A) this.track1(L, dt, n); }
  track1(L, dt, n) { // more locks at once share the computer, so each takes longer
    if (!L.blind) { const was = L.p; L.p = Math.min(1, L.p + dt / (this.det.lockTime * KINDLOCK[Math.min(5, L.by.length)]) / n); const q = this.last.get(L.s.id); L.z = clamp((L.z || 0) + (L.p >= 1 ? dt / RANGED : 0) - (q ? Math.max(0, q.acc - .3) * .15 * dt : 0), 0, 1); if (was < 1 && L.p >= 1 && L === this.lock) this.world.events.push({ k: 'locked', ship: this, s: L.s }); } else L.z = Math.max(0, (L.z || 0) - .15 * dt);
    const e = L.s, d = Math.hypot(e.pos[0] - this.pos[0], e.pos[2] - this.pos[2]), j = d * L.err, a = dt / 2.5, b = Math.sqrt(2 * a); for (let i = 0; i < 3; i++) L.n[i] += gauss() * b - L.n[i] * a;
    L.aim = [e.pos[0] + L.n[0] * j, Math.max(.5, e.pos[1] + .5) + L.n[1] * j * .35, e.pos[2] + L.n[2] * j]; L.vel = e.vel;
  }
  byHand(g) { // the player holds the fire button while the ship aims or fires by itself: these guns follow the crosshair until they let go (ctrl.hand: 1 = fire button down, 2 = and the gun crews had the guns)
    const k = this.ctrl; return !(!k.hand || k.hand < 2 && !this.fc.auto && !this.fc.trig) && this.picked(g); }
  picked(g) { const n = gunNum(g, this.mainCal), k = this.ctrl.group; return n > 0 && !this.byCrew(g) && (!k || !!(k >> (n - 1) & 1)); } // does this gun fire when the player does? ctrl.group = the chosen numbers as bits, 0 = all
  /* ---------- point defence ---------- */
  defend() { // ten times a second: which missiles, torpedoes and shells are coming, and which weapon takes which
    this.threats = []; const TH = this.threats, G0 = this.guns; for (const g of G0) if (g.pd && g.pd.gone) g.pd = null; if (!this.pdOn || this.dead) { for (const g of G0) g.pd = null; return; } const W = this.world, D = this.det.types, K = this.defK = radarK(this.det, this.dc), sub = this.dc && D[35] ? 1200 : 500, X = this.pos[0], Z = this.pos[2];
    for (const m of W.missiles) { if (m.by.team === this.team || m.gone) continue; const x = X - m.p[0], z = Z - m.p[2], R = Math.hypot(x, z), h = Math.hypot(m.d[0], m.d[2]) || 1, c = (x * m.d[0] + z * m.d[2]) / (R * h || 1); if (R > (m.g.k ? sub : Math.min(4500, K * Math.sqrt(m.g.cal))) || c < -.2 && R > this.radius + 60) continue; const mine = m.tgt === this || R * Math.sqrt(Math.max(0, 1 - c * c)) < this.radius + 60; TH.push({ m, R, v: m.sp, tor: !!m.g.k, t: R / Math.max(10, m.sp) * (mine ? 1 : 2.5), n: 0 }); }
    const least = Math.min(...G0.filter(g => g.p.cw).map(g => g.td[0])); for (const s of W.shells) { // only the shells that are going to hit this ship, or nearly
      if (s.by.team === this.team || s.g.cal < least || s.wet || s.passed || s.gone) continue; const x = X - s.p[0], z = Z - s.p[2], R = Math.hypot(x, z); if (R < 200 || R > 4500 || R > K * Math.sqrt(s.g.cal)) continue; const h = Math.hypot(s.v[0], s.v[2]), c = (x * s.v[0] + z * s.v[2]) / (R * h || 1); if (c <= 0 || R * Math.sqrt(Math.max(0, 1 - c * c)) > this.radius + 12) continue; const t = R / h * 1.1, y = s.p[1] + s.v[1] * t + GRAV / 2 * t * t; if (y > 45 + R * .06 || y < -15 - R * .06) continue; TH.push({ m: s, R, v: Math.hypot(...s.v), shell: 1, t, n: 0 }); }
    const T0 = W.time, units = this.turrets.map(t => t.guns).concat(G0.filter(g => g.grp < 0).map(g => [g])); for (const G of units) { const g = G.find(g => g.p.cw); if (!g) continue; let best = null, bs = 1e9, ba = 0; if (g.left >= 1 && !g.hot) for (const q of TH) { const cal = q.m.g.cal; if (!wanted(g.td, cal, q.v) || q.R > (q.tor ? 500 : defRange(g.s)) || q.tor && q.m.wet && q.m.p[1] < -5 || q.R < (q.tor ? 40 : 200) || g.pbad && g.pbad.m === q.m && g.pbad.t > T0) continue;
        const l = this.dirL([q.m.p[0] - X, g.f ? q.m.p[1] - this.pos[1] : 0, q.m.p[2] - Z]), [a, can] = this.off(g, l); if (!can) continue; let s = q.t + a * 1.5; if (!q.tor && g.pd !== q.m && defChance(g.s, K, cal, q.v, q.R, this.turnOf(g), a, this.dc) < .04) s = s * 3 + 5; /* no hope of stopping that one */ if (this.dc) s *= 1 + .3 * q.n; if (g.pd === q.m) s *= .45; if (s < bs) { bs = s; best = q; ba = a; } } if (best) best.n++; for (const q of G) { const m = best && q.p.cw ? best.m : null; if (m) { q.pdT = T0; if (m !== q.pd) { q.pdAt = T0; q.pdS = slewTime(this.turnOf(g), ba, this.dc); } } q.pd = m; } }
  }
  turnOf(g) { return g.grp >= 0 ? this.turrets[g.grp].rate || .5 : .3 * g.s.aim; }
  intercept(dt) { // launchers with a point defence computer
    if (!this.pdOn || this.dead || !this.threats || !this.threats.length || (this.pcd = Math.max(0, (this.pcd || 0) - dt)) > 0) return; const W = this.world; for (const q of this.threats.slice().sort((a, b) => a.t - b.t)) { const top = q.m.g.k ? 1200 : 3000; if (q.shell || q.m.gone || q.R < 180 || q.R > top || W.missiles.some(m => m.pd === q.m)) continue; const l = this.launchers.find(l => l.c.ciws && wanted(l.td, q.m.g.cal, q.v) && l.g.k === q.m.g.k && l.state === 'ready'); if (!l) continue; const A = this.ai.ms, m = this.launch(l); this.ai.ms = A; m.pd = q.m; m.tgt = null; this.pcd = .4; return; }
  }
  pdLock(g) { const m = g.pd, L = g.pdL || (g.pdL = { p: 1, err: .001, by: [], blind: false, pd: 1, s: { id: 0, dead: false } }); const T0 = this.world.time; if (!L.off || T0 > L.next || L.m !== m) { L.m = m; L.next = T0 + .35; L.off = [gauss(), gauss() * .7, gauss()]; } /* it aims a little off, more so far away. A defence computer aims better */ const e = Math.hypot(m.p[0] - this.pos[0], m.p[2] - this.pos[2]) * (this.dc ? .0035 : .005), v = m.v || m.d.map(c => c * m.sp), tor = !m.v && m.g.k; L.sp = Math.hypot(...v); L.aim = tor ? [m.p[0] + L.off[0] * e, 0, m.p[2] + L.off[2] * e] : m.p.map((c, i) => c + L.off[i] * e); L.vel = [v[0], tor ? 0 : v[1], v[2]]; return L; }
  aimOf(g) { if (g.pd && !g.pd.gone) return this.pdLock(g); if (guard(g) || this.ctrl.hand && this.byHand(g)) return null; const L = g.tg && this.locks.get(g.tg) || this.lock; return L && L.p >= 1 && g.p.comp ? L : null; } // the lock, if this gun follows it
  lob(g) { const t = rangeTable(g.s); let i = t.e.length - 1; while (i > 1 && t.e[i] > .55) i--; return { e: t.e[i], t: t.t[i] }; } // as far as it goes
  solve(g, from) { // where must this gun point to hit the aim point?
    const L = this.aimOf(g), C = this.byCrew(g) ? this.kai || {} : this.ctrl, a = L ? L.aim : guard(g) ? null : C.aim; if (!a) return null; const tv = (L ? L.vel : C.aimVel) || [0, 0, 0], sv = this.vel; let tof = 0, s = null, dx = 0, dy = 0, dz = 0;
    for (let i = 0; i < 3; i++) { dx = a[0] + (tv[0] - sv[0]) * tof - from[0]; dy = a[1] + ((L && L.pd ? tv[1] : 0) - (this.craft ? sv[1] : 0)) * tof - from[1]; dz = a[2] + (tv[2] - sv[2]) * tof - from[2]; s = elevFor(g.s, g.f ? Math.hypot(dx, dy, dz) : Math.hypot(dx, dz)); if (!s && !this.fc.far) return null; if (!s) { s = this.lob(g); s.short = true; } tof = L && L.pd ? Math.min(s.t, Math.hypot(dx, dz) / (g.s.v0 * .7 + L.sp)) : s.t; }
    const h = Math.hypot(dx, dz) || 1e-6, e = s.short ? s.e : s.e * (g.f ? h / Math.hypot(h, dy) : 1) /* steeply up or down there is less to make up for */ + Math.atan2(dy, h), c = Math.cos(e); return { u: [dx / h * c, Math.sin(e), dz / h * c], tof, range: h, short: !!s.short };
  }
  /* ---------- launching missiles and torpedoes ---------- */
  tubeEnd(l) { if (l.hang) return IW.hangEnd(this, l); let d = DIRS[l.dir], x = l.x, y = l.y, z = l.z; if (l.four) { const [U, V] = UV[l.dir], a = l.up & 1 ? .23 : -.23, c = l.up & 2 ? .23 : -.23; x += U[0] * a + V[0] * c; y += U[1] * a + V[1] * c; z += U[2] * a + V[2] * c; } if (l.grp >= 0 && (this.turrets[l.grp].F || l.dir > 3)) { [x, y, z] = this.turnP(l.grp, x, y, z); d = this.turnD(l.grp, d); } else if (l.grp >= 0) { const w = Math.atan2(d[0], d[2]) + this.turrets[l.grp].yaw; [x, z] = this.turn(l.grp, x, z); if (l.dir < 4) d = [Math.sin(w), 0, Math.cos(w)]; } const L = l.n + .6; return { loc: d, l: [x + d[0] * L, y + d[1] * L, z + d[2] * L], p: this.toWorld(x + d[0] * L, y + d[1] * L, z + d[2] * L), d: this.dirW(d) }; }
  canLaunch(l) { if (l.hang) return IW.hangState(this, l);
    if (!l.n) return 'notube'; if (l.long) return 'long'; if (l.g.k && (l.dir === 4 || l.grp >= 0 && this.turrets[l.grp].F && this.tubeEnd(l).loc[1] > .7)) return 'up'; if (l.left < 1) return 'empty'; if (l.cd > 0) return 'loading'; const D = this.det.types, G = l.g.s.g; if (G === 1 && (l.g.k ? !D[35] : !D[32] && !D[33] && !D[34] && !(l.c.ciws && this.det.dr))) return l.g.k ? 'nosonar' : 'noradar'; if (G === 3 && !this.lasers) return 'nolaser';
    const e = this.tubeEnd(l); const f = e.loc, up = Math.abs(f[1]) > .5, off = l.big ? [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, c]) => up ? [a * .48, 0, c * .48] : [f[2] * a * .48, c * .48, -f[0] * a * .48]) : [[0, 0, 0]]; for (const o of off) for (let i = 0; i < 8; i++) { const j = at(this.grid, Math.round(e.l[0] + o[0] + f[0] * i), Math.round(e.l[1] + o[1] + f[1] * i), Math.round(e.l[2] + o[2] + f[2] * i)); if (j >= 0 && this.b[j].t !== 18) return 'masked'; } if (!l.g.k && e.p[1] < this.world.waveH(e.p[0], e.p[2]) + .2) return 'under'; return 'ready';
  }
  laserSpot() { // where the guidance laser points: the crosshair, or the locked ship
    if (!this.lasers || this.dead) return null; const L = this.lock, p = this.ctrl.laser ? L && L.p >= 1 && !L.s.dead ? [L.s.pos[0], Math.max(1, L.s.pos[1] + 1), L.s.pos[2]] : null : this.ctrl.aim; return p && Math.hypot(p[0] - this.pos[0], p[2] - this.pos[2]) < 4500 ? p : null; }
  tubes(dt) {
    const k = this.ctrl; this.spot = this.lasers ? this.laserSpot() : null; if (!this.launchers.length) return; this.lcd = Math.max(0, (this.lcd || 0) - dt); for (const l of this.launchers) { l.cd = Math.max(0, l.cd - dt); if (l.four && l.up < 4) { l.idle = l.cd ? 0 : (l.idle || 0) + dt; if (l.idle > l.reload) l.up = 4; } l.state = this.dead ? 'dead' : this.canLaunch(l); } if (IW.hangStep) IW.hangStep(this, dt);
    this.intercept(dt); const go = k.launch | (k.ai >> 9 & 1 && this.kai ? this.kai.launch & 3 : 0); if (this.dead || !go && !this.launchers.some(q => q.want) || this.lcd > 0) return; let l = null; for (const q of this.launchers) if (q.state === 'ready' && !guard(q) && (q.want && q.door >= 1 || go >> (q.g.bomb ? 2 : q.g.k) & 1) && (!l || (q.at || 0) < (l.at || 0))) l = q; if (l && !(l.bay && l.door < 1)) this.launch(l);
  }
  launch(l) {
    const e = this.tubeEnd(l), g = l.g, W = this.world, L = this.lock && !this.lock.s.dead ? this.lock : null, v = this.velAt(e.p), sp0 = g.bomb ? 0 : g.k ? 12 : 25, d = e.d.map((c, i) => c * sp0 + v[i] - (l.hang && i === 1 ? 3 : 0)), sp = Math.hypot(...d) || 1, a = L && L.p >= 1 ? L.aim : this.ctrl.aim, tv = L && L.p >= 1 ? L.vel : this.ctrl.aimVel || [0, 0, 0];
    let aim = null; if (a && g.bomb) aim = a.slice(); else if (a) { let t = 0; aim = a.slice(); for (let i = 0; i < 5; i++) { const x = aim[0] - e.p[0], z = aim[2] - e.p[2], D = Math.hypot(x, z) || 1, h = Math.hypot(d[0], d[2]) || 1, w = Math.acos(clamp((x * d[0] + z * d[2]) / (D * h), -1, 1)), q = g.turn / 57.3; /* the time to get up to speed and to come round counts too */ t = D / g.sp + (g.k ? 1.2 : 1) + (w - Math.sin(w)) / q; aim = [a[0] + tv[0] * t, a[1], a[2] + tv[2] * t]; } }
    const m = { id: nextId++, p: e.p.slice(), d: d.map(c => c / sp), sp, g, by: this, t: 0, tgt: g.s.g === 4 ? IW.picked(this) : L ? L.s : null, aim, hp: g.hp, wet: g.k && e.p[1] < W.waveH(e.p[0], e.p[2]) - .3, up: l.hang ? l.dir === 4 : l.dir === 4 && !(l.grp >= 0 && this.turrets[l.grp].F) || e.loc[1] > .7, off: [gauss() * 1.5, gauss()], from: { p: e.p.slice(), v: d.slice(), o: this.toWorld(0, 0, 0), q: this.q.slice() } }; W.missiles.push(m);
    l.left--; l.want = 0; if (l.four) l.up--; l.cd = l.four && l.up > 0 ? .4 : l.reload; if (l.four && l.up <= 0) l.up = 4; l.at = W.time; if (!l.c.ciws) this.fought = W.time; this.lcd = l.bay ? .16 : l.four ? .25 : g.bomb ? .3 : .7; if (l.hang) this.dirty = true; this.fired = (this.fired || 0) + 1; if (!this.isPlayer) this.ai.ms = W.time + 5 + Math.random() * 8; W.events.push({ k: 'launch', ship: this, p: m.p.slice(), d: m.d.slice(), kind: g.bomb ? 2 : g.k, cal: g.cal, v, wet: m.wet ? 1 : 0 }); return m;
  }
  gunner(dt) { // the player gave some of the guns or the missiles to the crew (ctrl.ai: bit 0 to 8 = guns 1 to 9, bit 9 = missiles). They aim and fire like a captain's, and nobody else notices
    const k = this.ctrl, A = this.kai || (this.kai = { throttle: 0, rudder: 0, fire: false, aim: null, aimVel: null, group: 0, launch: 0 }); if (!k.ai || this.dead) { A.fire = false; A.aim = null; A.launch = 0; return; } this.ctrl = A; try { this.think(dt); } finally { this.ctrl = k; } }
  byCrew(g) { const n = this.ctrl.ai && gunNum(g, this.mainCal); return n > 0 && !!(this.ctrl.ai >> (n - 1) & 1); }
  gunnery(dt) {
    if (this.isPlayer) this.gunner(dt); const k = this.ctrl, off = this.dead;
    for (const t of this.turrets) { if (!t.alive || off) continue; if (!t.guns.length) { const l = t.laun[0], a = l && (this.lock && this.lock.p >= 1 ? this.lock.aim : k.aim); if (!a) continue; const q = this.dirL([a[0] - this.pos[0], t.F ? a[1] - this.pos[1] : 0, a[2] - this.pos[2]]); t.want = turnWant(t, l.dir, q); turnTo(t, dt); continue; } const g = t.guns.find(g => g.pd) || t.guns.find(g => !guard(g)) || t.guns[0], m = this.muzzle(g), s = this.solve(g, m.piv); if (s) t.want = turnWant(t, g.dir, this.dirL(s.u)); else if (guard(g) ? this.world.time - (g.pdT || 0) > 8 : !(this.byCrew(g) ? this.kai.aim : k.aim) && !this.aimOf(g)) t.want = 0; turnTo(t, dt); }
    { let last = null; for (const g of this.guns) { const m = g.mt; if (m === last || m.at === this.world.time) continue; last = m; m.at = this.world.time; m.rc = Math.max(0, m.rc - m.rate * dt); if (m.lock && m.rc <= m.max * RCGO) m.lock = false; } }
    for (const g of this.guns) { const lk = this.aimOf(g), hold = this.fc.wait && this.det.power && g.p.comp && !lk && !this.byHand(g), pd = lk && lk.pd, fire = !hold && (pd || this.byCrew(g) && this.kai.fire && !g.short || this.picked(g) && (k.fire || this.fc.trig && lk && !lk.blind && !lk.s.dead && !g.short));
      g.cd = Math.max(-dt, g.cd - dt); if (g.wait > 0) g.wait -= dt; g.kick *= Math.exp(-dt * 1.3); if (g.gas) g.gas *= Math.pow(g.s.clear, dt / g.s.reload); if (g.s.rot) g.spin = clamp(g.spin + (fire && !off && g.left >= 1 && !g.hot ? dt / .8 : -dt / 2), 0, 1); g.anim = Math.max(0, g.anim - dt * 2.5); g.temp += (20 - g.temp) * g.s.coolK * dt; if (g.hot && g.temp < 380) g.hot = false;
      if (g.s.rail && !off && g.p.capac) { const c = Math.min(g.s.E - g.cap, g.s.E / g.s.reload * 1.08 * dt, this.charge); if (c > 0) { g.cap += c; this.charge -= c; this.gunE = (this.gunE || 0) + c; } } const low = g.s.laser ? off || !IW.laserReady(this, g, dt) : g.s.rail && (!g.p.capac || g.cap < g.s.E * .999); if (g.s.laser) g.left = g.max = 1; /* it has no rounds */
      if (off) { g.state = 'dead'; continue; }
      const m = this.muzzle(g), s = this.solve(g, m.piv); let ok = false; g.short = !!s && s.short; if (!s) { g.state = guard(g) ? 'guard' : k.aim || this.aimOf(g) ? 'range' : 'idle'; }
      else { const l = this.dirL(s.u), f = g.f, B = f ? this.bear(g, l) : null, wp = f ? B[1] : Math.asin(clamp(l[1], -1, 1)), cp = f && g.grp < 0 ? clamp(wp, -.62, .62) : clamp(wp, this.air ? -.9 : -.12, .62); let ye; const el = .28 * g.s.aim * dt; g.pitch += clamp(cp - g.pitch, -el, el);
        if (g.grp >= 0) { const t = this.turrets[g.grp]; if (t.mix) { /* another shell needs another lead: each gun can swing a little by itself */ const d = DIRS[g.dir], w = f ? B[0] : wrap(Math.atan2(l[0], l[2]) - Math.atan2(d[0], d[2]) - t.yaw); g.yaw += clamp(clamp(w, -.06, .06) - g.yaw, -.3 * g.s.aim * dt, .3 * g.s.aim * dt); ye = Math.abs(w - g.yaw); } else { g.yaw = 0; ye = Math.abs(f && f.ax ? B[0] : t.err || 0); } } else { const d = DIRS[g.dir], wy = f ? B[0] : wrap(Math.atan2(l[0], l[2]) - Math.atan2(d[0], d[2])), cy = clamp(wy, -.21, .21); g.yaw += clamp(cy - g.yaw, -.3 * g.s.aim * dt, .3 * g.s.aim * dt); ye = Math.abs(wy - g.yaw); }
        ok = pd ? ye < .05 && Math.abs(wp - g.pitch) < .05 /* it sprays */ : this.craft && g.grp < 0 ? ye < .03 && Math.abs(wp - g.pitch) < .03 /* an aircraft points its fixed guns by flying */ : ye < .009 && Math.abs(wp - g.pitch) < .006; g.state = ok ? 'ready' : (g.grp < 0 ? ye > .03 && Math.abs(g.yaw) > .2 : this.turrets[g.grp].shut) || f && Math.abs(wp - cp) > .01 || f && f.ax && B[2] < 0 ? 'arc' : 'turning'; g.tof = s.tof; g.range = s.range; }
      if (g.left < 1) g.state = 'empty'; else if (g.hot) g.state = 'hot'; else if (g.mt.lock) g.state = 'recoil'; else if (hold && ok) g.state = 'wait'; else if (ok && fire && g.s.rot && g.spin < 1) g.state = 'spin'; else if (g.cd > 0 && (ok || g.state === 'turning') && g.s.reload > .4) g.state = 'loading'; /* the countdown stays up while the gun follows the target over the waves */ else if (low && (ok || g.state === 'turning')) g.state = 'power'; else if (g.wait > 0 && ok && fire) g.state = 'masked';
      if (pd) { if (g.state === 'range' || g.state === 'arc') g.pbad = { m: g.pd, t: this.world.time + 1 }; else if (g.state === 'ready' || g.state === 'turning' || g.state === 'loading' || g.state === 'spin') g.state = 'pd'; }
      if (!fire || !ok || low || g.cd > 0 || g.wait > 0 || g.s.rot && g.spin < 1 || g.hot || g.mt.lock || g.left < 1) continue;
      if (this.masked(g, m)) { if (pd) g.pbad = { m: g.pd, t: this.world.time + 1.5 }; g.state = 'masked'; g.wait = .2; /* look again in a moment. Not a reload: that made a loaded gun seem to load again and again */ continue; }
      if (g.s.laser) { g.state = 'beam'; const c = s.u[0] * m.dir[0] + s.u[1] * m.dir[1] + s.u[2] * m.dir[2]; IW.laserBeam(this, g, m, c > .98 ? s.u : m.dir, dt); continue; }
      if (pd) this.world.defHit(g, this); this.shoot(g, m);
    }
  }
  masked(g, m) { for (let i = 1; i < 320; i++) { const x = Math.round(m.lx + m.loc[0] * i * .6), y = Math.round(m.ly + m.loc[1] * i * .6), z = Math.round(m.lz + m.loc[2] * i * .6); if (!inGrid(x, y, z)) return false; const j = at(this.grid, x, y, z); if (j >= 0 && this.b[j].grp !== g.grp && this.b[j].t !== 18) return true; if (j >= 0 && g.grp < 0 && this.b[j].grp < 0 && this.b[j].t !== 18) return true; } return false; }
  wide(g, R) { // where the next shots fall: within this many metres at R metres, and what each cause adds
    const L = this.aimOf(g), f = fixOf(L) * R / 1000, hot = Math.max(0, g.temp - 250) * .012; return { all: (g.s.spread + g.kick + hot) * f, kick: g.kick * f, hot: hot * f, fix: L ? f * 1000 / R : 1 }; }
  shoot(g, m) {
    const s = g.s, L = this.aimOf(g), fix = fixOf(L) /* a good fix tightens the fall of shot, a poor one opens it up */, sp = (s.spread + g.kick + Math.max(0, g.temp - 250) * .012) * 1e-3 * .55 * fix, d = m.dir.slice(); for (let i = 0; i < 3; i++) d[i] += gauss() * sp; const l = 1 / Math.hypot(...d), pv = this.velAt(m.tip), v = d.map((c, i) => c * l * s.v0 + pv[i]);
    { const q = { p: m.tip.slice(), v, g: s, by: this, t: 0, passed: null, fuse: -1, id: nextId++, from: { p: m.tip.slice(), v: v.slice(), o: this.toWorld(0, 0, 0), q: this.q.slice() } }; if (s.f === 3) q.set = s.v || Math.max(.04, (g.tof || 3) - (s.b === 5 ? .15 : s.b === 6 ? .3 : .012)); if (g.pd) q.pd = 1; if (s.b === 5 && s.f === 0) this.world.open(q, .02); else this.world.shells.push(q); }
    if (!g.pd) this.fought = this.world.time; this.impulse(m.piv, m.dir.map(c => -c * s.push)); if (!s.evac) g.gas += (1 - g.gas) * GAS; g.k = (g.k + 1) % g.seq.length; g.s = g.L[g.seq[g.k]].s; g.cd += g.s.reload * (.97 + Math.random() * .06) * (1 + .3 * g.gas); g.left--; if (s.rail) g.cap = 0; g.kick = Math.min(9, g.kick + s.kick); g.mt.rc += s.impulse; if (g.mt.rc >= g.mt.max) g.mt.lock = true; g.temp += s.heat * (1 + .15 * g.gas); if (g.temp > 520) g.hot = true; g.anim = 1; this.fired = (this.fired || 0) + 1;
    this.world.events.push({ k: 'fire', ship: this, p: m.tip, d: m.dir, cal: s.cal, sh: s.sh, v: pv, g, back: g.gas > .3 ? m.piv : null });
  }
  // first block hit by the segment p0->p1 (world). skip: set of block indices already gone through
  raycast(p0, p1, skip) {
    const cx = this.pos[0] - p0[0], cy = this.pos[1] - p0[1], cz = this.pos[2] - p0[2], dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2], L2 = dx * dx + dy * dy + dz * dz; let u = L2 ? clamp((cx * dx + cy * dy + cz * dz) / L2, 0, 1) : 0; const ex = cx - dx * u, ey = cy - dy * u, ez = cz - dz * u; if (ex * ex + ey * ey + ez * ez > this.radius * this.radius) return null;
    const a = this.toLocal(p0), b = this.toLocal(p1); let best = this.dda(a, b, -1, skip, this.box);
    this.turrets.forEach((t, i) => { if (!t.alive) return; const h = this.dda(this.turnP(i, a[0], a[1], a[2], -1), this.turnP(i, b[0], b[1], b[2], -1), i, skip, t.box); if (h && (!best || h.t < best.t)) { const n = h.n, c = Math.cos(t.yaw), s = Math.sin(t.yaw); h.n = t.F ? this.turnD(i, n) : [n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c]; best = h; } });
    if (best) { best.n = this.dirW(best.n); best.p = [p0[0] + dx * best.t, p0[1] + dy * best.t, p0[2] + dz * best.t]; best.ship = this; } return best;
  }
  dda(a, b, grp, skip, box) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; let t0 = 0, t1 = 1, ax = -1;
    for (let i = 0; i < 3; i++) { if (Math.abs(d[i]) < 1e-9) { if (a[i] < box[i] || a[i] > box[i + 3]) return null; continue; } let u = (box[i] - a[i]) / d[i], v = (box[i + 3] - a[i]) / d[i]; if (u > v) { const s = u; u = v; v = s; } if (u > t0) { t0 = u; ax = i; } if (v < t1) t1 = v; if (t0 > t1) return null; }
    const e = t0 + 1e-7, p = [a[0] + d[0] * e, a[1] + d[1] * e, a[2] + d[2] * e], c = p.map(Math.round), st = d.map(Math.sign), del = d.map(v => v ? Math.abs(1 / v) : 1e9), nx = [0, 1, 2].map(i => d[i] ? ((c[i] + st[i] * .5) - a[i]) / d[i] : 1e9); let t = t0;
    for (let k = 0; k < 340 && t <= t1; k++) {
      const j = at(this.grid, c[0], c[1], c[2]);
      if (j >= 0 && (grp === null || this.b[j].grp === grp) && !(skip && skip.has(j))) {
        const bl = this.b[j], n = [0, 0, 0]; if (ax >= 0) n[ax] = -st[ax]; else n[1] = 1;
        if (T[bl.t].shp) { const te = Math.min(nx[0], nx[1], nx[2], t1); let bt = 1e9, bn = null; for (const L of SHP[T[bl.t].shp].V[bl.r || 0].pc) { let u = t, v = te, m = null; for (const q of L) { const f = (a[0] - c[0]) * q[0] + (a[1] - c[1]) * q[1] + (a[2] - c[2]) * q[2] - q[3], g = d[0] * q[0] + d[1] * q[1] + d[2] * q[2]; if (Math.abs(g) < 1e-12) { if (f > 1e-6) { u = 2; v = 0; break; } continue; } const h = -f / g; if (g < 0) { if (h > u + 1e-9) { u = h; m = q; } } else if (h < v) v = h; if (u > v) break; } if (u <= v && u < bt) { bt = u; bn = m; } }
          if (bt < 1e9) { if (!bn) return { i: j, t: bt, n }; const l = 1 / Math.hypot(bn[0], bn[1], bn[2]); return { i: j, t: bt, n: [bn[0] * l, bn[1] * l, bn[2] * l] }; } }
        else if (!T[bl.t].wedge) return { i: j, t, n }; else {
        const w = sidesOf(bl), wn = T[bl.t].len || 1, off = wn > 1 ? (.5 + T[bl.t].part) / wn - .5 : 0, sl = 1 / Math.hypot(1, 1 / wn), A = DIRS[w[0]], B = DIRS[w[1]], S = [A[0] / wn + B[0], A[1] / wn + B[1], A[2] / wn + B[2]], f = q => (a[0] + d[0] * q - c[0]) * S[0] + (a[1] + d[1] * q - c[1]) * S[1] + (a[2] + d[2] * q - c[2]) * S[2] + off, f0 = f(t); if (f0 >= -1e-6) return { i: j, t, n };
        const te = Math.min(nx[0], nx[1], nx[2]), f1 = f(te); if (f1 > 0) return { i: j, t: t + (te - t) * (-f0 / (f1 - f0)), n: S.map(v => -v * sl) }; }
      }
      ax = nx[0] < nx[1] ? (nx[0] < nx[2] ? 0 : 2) : (nx[1] < nx[2] ? 1 : 2); t = nx[ax]; nx[ax] += del[ax]; c[ax] += st[ax];
    }
    return null;
  }
  prey() { // the ship the manoeuvre computer works with: the one you are locked on to, or the nearest that is detected
    if (this.lock && !this.lock.s.dead && this.con.has(this.lock.s.id)) return this.lock.s; let e = null, d = 1e9; for (const c of this.con.values()) if (!c.s.dead && c.dist < d) { d = c.dist; e = c.s; } return e; }
  manoeuvre(dt) { // steer around a detected ship as the fire control settings say (MOVES)
    const k = this.ctrl, e = this.prey(), M = this.mv || (this.mv = { side: 0, t: 0 }), F = MOVES[this.fc.mv], W = this.world; M.s = e; M.t += dt; const head = Math.atan2(this.R[2], this.R[8]);
    const steer = (want, thr) => { const err = wrap(want - head); k.rudder = clamp((-err * 2 + this.w[1] * 6) * (thr < 0 && this.fwd < 0 ? -1 : 1), -1, 1); k.throttle = thr; }; if (this.fc.mv === 7 && !e) return; if (!e) { k.rudder = clamp(this.w[1] * 6, -1, 1); k.throttle = .4; return; } // nobody about: straight on, slowly
    const x = e.pos[0] - this.pos[0], z = e.pos[2] - this.pos[2], d = Math.hypot(x, z) || 1, D = Math.max(this.fc.md * 100, this.radius + e.radius + 40), brg = Math.atan2(x, z), far = clamp((d - D) / (.35 * D), -1, 1); if (this.fc.mv === 7) { if (d < D) steer(brg + Math.PI, 1); return; }
    if (F.n !== 'Close in') for (const s of W.ships) if (s !== this && !s.gone) { const a = s.pos[0] - this.pos[0], b = s.pos[2] - this.pos[2]; if (Math.hypot(a, b) < s.radius + this.radius + 45) return steer(Math.atan2(-a, -b), 1); } // never into another ship
    if (!M.side || Math.abs(far) >= 1) { const a = wrap(head - brg); if (!M.side || Math.abs(a) > .3 && Math.abs(a) < 2.8) M.side = a < 0 ? -1 : 1; } // round it the way the bow already points
    const off = Math.PI / 2 - far * (far > 0 ? 1.3 : .9);
    if (F.n === 'Broadside') steer(brg + off * M.side, Math.abs(far) > .5 ? 1 : .45); else if (F.n === 'Circle') steer(brg + off * M.side, 1); else if (F.n === 'Weave') steer(brg + (off + .6 * Math.sin(M.t * .7)) * M.side, 1);
    else if (F.n === 'Face it') steer(brg, clamp((d - D) / (.12 * D), -.7, 1)); else if (F.n === 'Face away') steer(brg + Math.PI, clamp((D - d) / (.12 * D), -.5, 1)); else if (F.n === 'Run away') steer(brg + Math.PI, 1);
    else { const v = Math.max(5, this.fwd || 0), t = Math.min(40, d / v); steer(Math.atan2(x + e.vel[0] * t, z + e.vel[2] * t), 1); }
  }
  think(dt) { // captain for every ship the player is not steering
    const A = this.ai, W = this.world, k = this.ctrl; A.t -= dt; if (A.t > 0) return; A.t = .2; let e = null, K = null, bd = 1e9; const far = p => Math.hypot(p[0] - this.pos[0], p[2] - this.pos[2]); for (const s of W.ships) if (s.team !== this.team && !s.dead && !s.gone && !s.calm) { const q = this.known(s), d = far(q.pos); if (!K || q.sure > K.sure || q.sure === K.sure && d < bd) { bd = d; e = s; K = q; } } if (this.isPlayer && this.lock) { e = this.lock.s; K = this.known(e); bd = far(K.pos); }
    if (!e) { k.fire = false; k.launch = 0; k.aim = null; k.throttle = .3; k.rudder = 0; return; }
    const head = Math.atan2(this.R[2], this.R[8]), own = K.sure === 2, brg = Math.atan2(K.pos[0] - this.pos[0], K.pos[2] - this.pos[2]), x = bd / (this.pref * (this.press || 1)); if (W.time > (A.flip || 25)) { A.flip = W.time + 30 + Math.random() * 40; if (Math.random() < .5) A.side *= -1; }
    let off = !own ? .1 /* go and look */ : x > 1.6 ? .25 : x > 1.1 ? .8 : x > .7 ? 1.35 : 2.1, want = brg + off * A.side; for (const s of W.ships) if (s !== this && !s.gone) { const d = Math.hypot(s.pos[0] - this.pos[0], s.pos[2] - this.pos[2]), r = s.radius + this.radius + 45; if (d < r) want = Math.atan2(this.pos[0] - s.pos[0], this.pos[2] - s.pos[2]); }
    const err = wrap(want - head); k.rudder = clamp(-err * 2 + this.w[1] * 6, -1, 1); k.throttle = Math.abs(err) > 1.6 ? .6 : 1;
    const c = this.con.get(e.id), s0 = this.skill || W.skill; if (A.id !== e.id) { A.id = e.id; A.q = 0; } // A.q = how well the crew has the range: 0 for the first shots, up to 1
    if (own) { const q = this.last.get(e.id); A.q += .2 * (1 - A.q) / (22 * clamp(s0, .5, 2) * clamp(Math.sqrt(c.err / .006), .6, 2.2)) * (k.fire ? 1 : .5) - .2 * Math.max(0, (q ? q.acc : 0) - .3) * .045; } else A.q -= .2 * .15; A.q = clamp(A.q, 0, 1);
    if (W.time > A.next) { A.next = W.time + 2.5; const sk = s0 * (1 + 2.2 * (1 - A.q)) * (this.fcs ? 1 : 1.6), j = bd * .006 * sk * clamp(Math.sqrt((c ? c.err : .033) / .006), .5, 2.4); A.err = [gauss() * j, gauss() * (1 + j * .12), gauss() * j]; }
    k.aim = [K.pos[0] + A.err[0], Math.max(.5, K.pos[1] + .5) + A.err[1], K.pos[2] + A.err[2]]; k.aimVel = K.vel; k.fire = bd < 3200 && own; k.group = 0; if (this.launchers.length) { const far = Math.min(3200, ...this.launchers.filter(l => l.state === 'ready').map(l => l.g.range * .8)); k.launch = bd < far && bd > 120 && own && W.time > (A.ms || 8) ? 3 : 0; if (!this.isPlayer) k.laser = this.lock ? 1 : 0; }
  }
}

const BURNS = { wood: 3, rubber: 2, cork: 4, cabin: 1.5, alloy: .8, steel: .4, armor: .12, fuel: 1.6, ammo: 1.6, magaz: 1.6, batt: 1.4 }, burnOf = t => { const v = BURNS[T[t].mat || T[t].key]; return v === undefined ? 1 : v; };
const ELEC = new Set([304, 27, 31, 32, 33, 34, 35, 36, 37, 38, 52, 53, 67, 68, 69, 70, 71, 72, 74, 247, 248]); // what an electric pulse knocks out
const fireSize = kg => ({ r: 1 + 1.3 * Math.cbrt(kg), n: Math.ceil(Math.min(30, 1 + 6 * Math.cbrt(kg) * Math.min(1, kg * 4 + .1))), t: Math.min(22, 7 + 4 * Math.cbrt(kg)) }), pulseSize = kg => ({ r: Math.min(60, 2 + 5.5 * Math.cbrt(kg)), t: Math.min(20, 2 + 4 * Math.cbrt(kg)) });
/* ---------- world ---------- */
const CREST = WAVES.reduce((a, w) => a + w.a, 0); // as high as a wave can get, at sea 1
const SEAS = [.25, 1, 1.8, 2.8], MOODS = { .25: [.72, .24, .04, 0], 1: [.3, .48, .18, .04], 1.8: [.1, .32, .42, .16], 2.8: [.04, .16, .4, .4] }; // how often each kind of sea comes, for each setting
const SHELLPOW = 3; // a gun shell's blast next to the same weight of explosive in a bomb, missile or magazine
const SOLIDFAR = 2; // a solid round that bursts throws its thick body about: its blast reaches this much farther
const blastR = (kg, far = 1) => 1.75 * Math.cbrt(kg) * far;
// a splinter sleeve: how many splinters, and they share half of the round's weight
function sleeve(g, m) { g.frag = Math.round(clamp(32 + g.cal * .4, 32, 120)); g.kid = kidOf(m * .5 / g.frag, 1.5, 1.2, {}); }
class World {
  constructor(o = {}) { this.time = 0; this.sea = o.sea === undefined ? 1 : o.sea; this.skill = o.skill || 1; this.ships = []; this.shells = []; this.missiles = []; this.mines = []; this.cables = []; this.charges = []; this.smokes = []; this.cans = []; this.land = o.land || null; /* the ground, from land.js */ this.isles = o.isles || null; /* the campaign's region, from isles.js */ if (o.mood !== undefined) this.mood = o.mood; /* without one the sea stays as it is */ if (this.land) this.sea = 0; this.events = []; this.queue = []; this.tick = 0; this.cams = []; this.rec = null; }
  add(design, o) { const s = new Ship(this, design, o); this.ships.push(s); return s; }
  waveH(x, z) { if (!this.sea) return 0; let h = 0; const t = this.time; for (let i = 0; i < 4; i++) { const w = WAVES[i]; h += w.a * Math.sin(w.kx * x + w.kz * z - w.w * t + w.ph); } return h * this.sea; }
  patch(s) { // the sea under a giant hull, sampled every 3 m where it is asked for, and straight lines in between
    const G = 3, R = Math.ceil(s.radius) + G, n = Math.ceil(2 * R / G) + 2, x0 = s.pos[0] - R, z0 = s.pos[2] - R, A = s.seaP && s.seaP.length === n * n ? s.seaP : s.seaP = new Float32Array(n * n), at = (i, j) => { const k = i + j * n, v = A[k]; return v === v ? v : A[k] = this.waveH(x0 + i * G, z0 + j * G); }; A.fill(NaN);
    return (x, z) => { const u = (x - x0) / G, v = (z - z0) / G, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i > n - 2 || j > n - 2) return this.waveH(x, z); const a = u - i, b = v - j; return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; }; }
  weather(dt) { // the sea changes by itself. mood = the setting: how often it gets rough
    const w = this.wx || (this.wx = { to: this.sea, left: 60 + Math.random() * 60 }), M = MOODS[this.mood] || MOODS[1]; if ((w.left -= dt) <= 0) { let r = Math.random(), i = 0; while (i < 3 && (r -= M[i]) > 0) i++; w.left = 75 + Math.random() * 105; if (SEAS[i] !== w.to) { this.events.push({ k: 'sea', up: SEAS[i] > w.to ? 1 : 0, sea: i }); w.to = SEAS[i]; } }
    this.sea += clamp(w.to - this.sea, -dt * .045, dt * .045); }
  step(dt) {
    this.time += dt; this.tick++; if (this.mood !== undefined && !this.land) this.weather(dt);
    for (const s of this.ships) { if (s.gone) continue; if (!s.dead && !s.isPlayer || s.auto) s.think(dt); if (s.ctrl.nav && s.nav && !s.dead) IW.craft && IW.craft(s) && s.isPlayer ? IW.captain(s, dt) : s.manoeuvre(dt); if (!s.dead && !s.isPlayer && IW.captain) { IW.captain(s, dt); if (!s.fort && (this.isles && (this.tick + s.id) % 6 === 0 || s.shy)) IW.shun(s); } if (this.tick % 15 === s.id % 15 || this.tick === 1) s.scan(.25); s.track(dt); if (this.missiles.length || s.pdOn && this.shells.length ? (this.tick + s.id) % 6 === 0 : s.threats && s.threats.length) s.defend(); if (s.fort) { s.vel[0] = s.vel[1] = s.vel[2] = s.w[0] = s.w[1] = s.w[2] = 0; } else s.forces(dt); if ((this.tick + s.id) % 6 === 0) this.checkup(s, dt * 6); s.gunnery(dt); s.tubes(dt); if (s.devs && s.devs.length) IW.devStep(s, dt); }
    if (this.tick % 3 === 0) this.collide(dt * 3); this.moveShells(dt); this.moveMissiles(dt); if (this.mines.length || this.cables.length) IW.mineStep(this, dt); if (this.charges.length || this.smokes.length || this.cans.length) IW.armStep(this, dt); if (this.cams.length) this.camSend();
    if (this.queue.length) { const now = this.queue.filter(q => q.at <= this.time); if (now.length) { this.queue = this.queue.filter(q => q.at > this.time); for (const q of now) { this.rec = q.rec || null; if (this.rec && q.mag) this.rec.mag = 1; this.src = q.mag ? 'mag' : q.fuel ? 'fuel' : ''; this.explode(q.p, q.tnt, q.by, null, q); } this.rec = null; this.src = ''; } }
    for (const s of this.ships) if (s.late) s.rest(...s.late); else if (s.dirty && this.time - s.lastRebuild > Math.max(.1, s.b.length / 80000)) s.rebuild(); // a giant ship takes longer to go over, so it is done less often
  }
  checkup(s, dt) {
    s.running(dt); s.flood(dt); s.burn(dt); s.unjam(); if (s.dead) return; const br = s.brs.find(b => b.alive); if (br) { const p = s.toWorld(br.x, Math.max(br.y, s.deck), br.z); /* a bridge deep inside the hull is below the waterline from the start: the ship is only sunk when its deck goes under too */ s.wet = p[1] < this.waveH(p[0], p[2]) - .3 ? s.wet + dt : 0; } s.over = s.R[4] < .15 && !this.land && !(IW.craft && IW.craft(s) && s.pos[1] > 12) ? s.over + dt : 0;
    const gun = s.guns.some(g => (g.left > 0 || s.ammo > 50) && (!g.s.laser || g.s.W > 0 && (s.charge > 1e6 || s.pow.batts && s.pow.gens && s.pow.W > 0)) && (!g.s.rail || g.p.capac && (s.charge > 1e6 || g.cap >= g.s.E * .999 || s.pow.batts && s.pow.gens && s.pow.W > 0))) || s.launchers.some(l => l.left > 0) || !!s.devs && s.devs.some(d => d.k !== 'smoke' && (d.k === 'coil' || d.v.left > 0 || d.arm && d.max && s.ammo > 50)) || !!s.rams && s.rams.length > 0 && s.pow.W > 0, eng = s.pow.W > 0 && (s.props.length || s.pow.lines.some(n => n.screws.length)); s.idle = gun || s.meek && (eng || !s.team) || IW.craft && IW.craft(s) || this.land ? 0 : s.idle + dt; if (s.fort) s.wet = s.over = 0; if (s.wet > 6) s.die('sunk'); else if (s.over > 6) s.die('capsized'); else if (s.idle > (eng ? 45 : 15) && this.time > 20 && !s.isPlayer) s.die('out of action');
  }
  collide(dt) {
    const S = this.ships; for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
      let A = S[i], B = S[j]; if (A.gone || B.gone) continue; const d = Math.hypot(A.pos[0] - B.pos[0], A.pos[1] - B.pos[1], A.pos[2] - B.pos[2]); if (d > A.radius + B.radius) continue; if (A.nAlive > B.nAlive) { const t = A; A = B; B = t; }
      let n = 0, px = 0, py = 0, pz = 0; const hits = []; const Q = A.R, V = B.R, m = [], o = [0, 1, 2].map(r => V[r] * (A.pos[0] - B.pos[0]) + V[3 + r] * (A.pos[1] - B.pos[1]) + V[6 + r] * (A.pos[2] - B.pos[2]) + B.com[r]), X = B.box; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m.push(V[r] * Q[c] + V[3 + r] * Q[3 + c] + V[6 + r] * Q[6 + c]); // straight from A's blocks to B's
      for (let a = 0; a < A.b.length; a++) { const b = A.b[a]; if (!b.alive || b.grp >= 0) continue; const x = b.x - A.com[0], y = b.y - A.com[1], z = b.z - A.com[2], lx = m[0] * x + m[1] * y + m[2] * z + o[0]; if (lx < X[0] || lx > X[3]) continue; const lz = m[6] * x + m[7] * y + m[8] * z + o[2]; if (lz < X[2] || lz > X[5]) continue; const h = at(B.grid, Math.round(lx), Math.round(m[3] * x + m[4] * y + m[5] * z + o[1]), Math.round(lz)); if (h >= 0 && B.b[h].grp < 0 /* turrets do not bump into other ships */) { const p = A.toWorld(b.x, b.y, b.z); n++; px += p[0]; py += p[1]; pz += p[2]; if (hits.length < 40) hits.push([a, h]); } } if (!n) continue;
      const p = [px / n, py / n, pz / n], va = A.velAt(p), vb = B.velAt(p); let nx = A.pos[0] - p[0], nz = A.pos[2] - p[2]; const bl = B.dirL([nx, 0, nz]); /* push out along the struck ship's beam when alongside */ const lat = Math.abs(bl[0]) * 2 > Math.abs(bl[2]) ? [Math.sign(bl[0]), 0, 0] : [0, 0, Math.sign(bl[2])], N = B.dirW(lat); nx = N[0]; nz = N[2]; const rel = (va[0] - vb[0]) * nx + (va[2] - vb[2]) * nz, mu = 1 / (1 / A.mass + 1 / B.mass); if (IW.ramHits) { IW.ramHits(this, A, B, mu); IW.ramHits(this, B, A, mu); } const ga = IW.ramGuard ? IW.ramGuard(A) : 1, gb = IW.ramGuard ? IW.ramGuard(B) : 1;
      let J = Math.max(0, -rel) * mu * .5 + mu * Math.min(1.2, n * .03) * .5; A.impulse(p, [nx * J, 0, nz * J]); B.impulse(p, [-nx * J, 0, -nz * J]); const E = .5 * mu * rel * rel / 1e6; if (rel < -1.5) { const q = Math.min(260, E * 60 / hits.length + 8); const ra = A.isPlayer ? this.blow(A, B, null, p) : null, rb = B.isPlayer ? this.blow(B, A, null, p) : null; for (const [a, h] of hits) { this.rec = ra; A.hurt(a, q * Math.random() * 1.4 * (B.ramming || 1) / Math.max(A.ramming || 1, ga), B); this.rec = rb; B.hurt(h, q * Math.random() * 1.4 * (A.ramming || 1) / Math.max(B.ramming || 1, gb), A); } this.rec = null; this.events.push({ k: 'ram', p, e: E }); const r = A.ramming > 1 ? A : B.ramming > 1 ? B : null, v = r === A ? B : A, to = r && r.dirL([p[0] - r.pos[0], 0, p[2] - r.pos[2]]);
        if (r && rel < -3 && to[2] > Math.abs(to[0]) * 2) { /* a charging ram tears a hole with its bow, low in the side */ const c = v.toLocal(p), w = v.toLocal([p[0], this.waveH(p[0], p[2]) - .5, p[2]]), R = 2 + .6 * Math.cbrt(E); r.rammed = this.time; for (let i = 0; i < v.b.length; i++) { const b = v.b[i]; if (!b.alive) continue; const d = Math.hypot(b.x - c[0], (b.y - w[1]) * .8, b.z - c[2]); if (d < R) v.hurt(i, 1100 * (1 - .7 * d / R), r); } } }
    }
  }
  /* ---------- missiles and torpedoes on their way ---------- */
  moveMissiles(dt) { const L = this.missiles; if (!L.length) return; const keep = L.filter(m => !m.gone && this.fly(m, dt)); this.missiles = keep.filter(m => !m.gone); for (const m of L) if (!this.missiles.includes(m)) m.gone = true; }
  guide(m) { // the spot it wants to go to, or null for straight on
    if (m.pd && m.pd.gone) m.pd = null; if (m.pd) { const q = m.pd, r = q.p.map((v, i) => v - m.p[i]), D2 = r[0] * r[0] + r[1] * r[1] + r[2] * r[2], S = Math.max(m.sp, m.g.sp * .8), a = q.sp * q.sp - S * S, b = 2 * q.sp * (r[0] * q.d[0] + r[1] * q.d[1] + r[2] * q.d[2]), k = b * b - 4 * a * D2; let t = Math.sqrt(D2) / (S + q.sp); /* where the two can meet */ if (k > 0 && Math.abs(a) > 1) { const T = [(-b - Math.sqrt(k)) / (2 * a), (-b + Math.sqrt(k)) / (2 * a)].filter(v => v > 0); if (T.length) t = Math.min(...T); } else if (b < 0) t = -D2 / b; t = Math.min(t, 15); return [0, 1, 2].map(i => q.p[i] + q.d[i] * q.sp * t); }
    const g = m.g, by = m.by, G = g.s.g, p = m.p; if (G === 2 && !by.dead && by.ctrl.aim && Math.hypot(p[0] - by.pos[0], p[2] - by.pos[2]) < 5000) m.aim = by.ctrl.aim.slice(); else if (G === 3 && by.spot) m.aim = by.spot.slice();
    if (G === 4) { const s = m.tgt; if (s && !s.gone && !s.dead) { const a = IW.leadOf(p, m.d.map(c => c * m.sp), s); m.aim = a.map((c, i) => c + (m.off[i] || 0) * (i === 1 ? 0 : 1)); } return m.aim; }
    if (G === 1) { const ok = s => !s.dead && !s.gone, see = (s, far, cone) => { const x = s.pos[0] - p[0], z = s.pos[2] - p[2], D = Math.hypot(x, z), h = Math.hypot(m.d[0], m.d[2]) || 1; return D < far && (x * m.d[0] + z * m.d[2]) / (D * h || 1) > cone && !(!g.k && this.smokes.length && IW.smoked(this, { pos: p, radius: 1, top: () => p }, s)); }; let s = m.tgt; const far = g.k ? 900 : 1600;
      if (s && !(ok(s) && (by.lock && by.lock.s === s && !by.dead || m.t < 4 || see(s, far, .3)))) s = m.tgt = null; if (!s && this.time > (m.look || 0)) { m.look = this.time + .3; let b = 1e9; for (const q of this.ships) if (q.team !== by.team && ok(q) && see(q, far, .6)) { const D = Math.hypot(q.pos[0] - p[0], q.pos[2] - p[2]); if (D < b) { b = D; s = q; } } m.tgt = s; }
      if (s) { const D = Math.hypot(s.pos[0] - p[0], s.pos[2] - p[2]), t = Math.min(40, D / Math.max(8, m.sp)); return [s.pos[0] + s.vel[0] * t + m.off[0], Math.max(.8, s.pos[1] + 1 + m.off[1]), s.pos[2] + s.vel[2] * t + (m.off[2] || 0)]; } }
    if (!m.aim) return null; if (!G || G === 1) { if (m.past || (m.aim[0] - p[0]) * m.d[0] + (m.aim[2] - p[2]) * m.d[2] < 0 && Math.hypot(m.aim[0] - p[0], m.aim[2] - p[2]) < 60) { m.past = true; return g.k ? null : m.t < 3 ? null : [p[0] + m.d[0] * 200, p[1] - 30, p[2] + m.d[2] * 200]; } } return m.aim;
  }
  fly(m, dt) { if (m.g.bomb) return IW.fallBomb(this, m, dt); if (m.g.drone) return IW.flyDrone(this, m, dt);
    const g = m.g, p = m.p, burn = m.t < g.time; m.t += dt; if (m.t > g.time + 12) return false; const w = this.waveH(p[0], p[2]), to = m.t > .3 && !m.by.dead ? this.guide(m) : null /* nobody left to guide it: it runs straight on */, x = to ? to[0] - p[0] : m.d[0], z = to ? to[2] - p[2] : m.d[2], D = Math.hypot(x, z) || 1, fall = () => { const v = m.d.map((c, i) => c * m.sp - (i === 1 ? GRAV * dt : 0)); m.sp = Math.hypot(...v) || 1; m.d = v.map(c => c / m.sp); };
    if (g.k) { // a torpedo drops in, goes down to its depth and runs
      if (!m.wet) { fall(); if (p[1] < w - .3) { m.wet = true; m.sp = Math.min(m.sp, 14); this.events.push({ k: 'splash', p: p.slice(), cal: 150 }); } }
      else { m.sp += ((burn ? g.sp : 0) - m.sp) * Math.min(1, dt * (burn ? .8 : .5)); let y = clamp((Math.min(-g.s.dep, w - 1) - p[1]) / 14, -.3, .4); if (!burn) y = -.4; if (p[1] > w - .5) y = Math.min(y, -.15); const h = Math.hypot(m.d[0], m.d[2]) || 1, f = steer([m.d[0] / h, 0, m.d[2] / h], [x / D, 0, z / D], g.turn / 57.3 * dt), a = Math.asin(clamp(m.d[1], -1, 1)), c = a + clamp(Math.asin(y) - a, -dt * .9, dt * .9); /* its depth rudders work apart from its steering */ m.d = [f[0] * Math.cos(c), Math.sin(c), f[2] * Math.cos(c)]; } }
    else if (burn) { m.sp += (g.sp - m.sp) * Math.min(1, dt * .9); if (m.t > (m.up ? 1 : .3)) { const near = to && (D < Math.max(260, m.sp * 1.5) || m.tgt && m.tgt.air && to[1] > 40 /* it climbs straight at an aircraft */); let u = near ? [x, to[1] - p[1], z] : [x / D, m.pd ? clamp((Math.max(6, to[1]) - p[1]) / Math.max(30, D), -.6, .6) : clamp((14 - p[1]) / 90, -.4, .35), z / D]; if (p[1] < w + 4 && !(near && D < 140)) u = [x / D, .25, z / D]; m.d = steer(m.d, u, g.turn / 57.3 * dt * (m.sp < 90 ? 1.8 : 1) * (m.pd ? 2.5 : 1)); } }
    else { fall(); m.sp *= 1 - .1 * dt; }
    const L = m.sp * dt, e = [p[0] + m.d[0] * L, p[1] + m.d[1] * L, p[2] + m.d[2] * L]; let hit = null; if (m.pd && !m.pd.gone) { /* close enough to the one it is after? */ const q = m.pd, r = [0, 1, 2].map(i => (g.k && i === 1 ? 0 : p[i] - q.p[i])), v = [0, 1, 2].map(i => m.d[i] * m.sp - q.d[i] * q.sp), v2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2] || 1, t = clamp(-(r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) / v2, 0, dt); if (Math.hypot(...r.map((c, i) => c + v[i] * t)) < (g.k ? 6 : 7)) { m.p = m.p.map((c, i) => c + m.d[i] * m.sp * t); this.explode(m.p, Math.min(20, g.tnt * .3), m.by, null, { water: g.k }); if (Math.random() < .9 * Math.min(1, q.g.cal / 250) * Math.min(1, 350 / q.sp)) this.shootDown(q, 999, m.by); return false; } } for (const S of this.ships) { if (S.gone || S === m.by && m.t < 4) continue; const h = S.raycast(p, e, null); if (h && (!hit || h.t < hit.t)) hit = h; if (g.k && m.wet && !h && S.team !== m.by.team && Math.hypot(S.pos[0] - e[0], S.pos[1] - e[1], S.pos[2] - e[2]) < S.radius + 2 && S.toLocal(e)[1] < S.box[1] && S.nearAt(e) < 1.7) { m.p = e; this.strike(m, null, S); return false; } /* it also goes off right under a keel */ if (!g.k && !h && S.air && S.team !== m.by.team && Math.hypot(S.pos[0] - e[0], S.pos[1] - e[1], S.pos[2] - e[2]) < S.radius + 3 && S.nearAt(e) < 2.6) { m.p = e; this.strike(m, null, S); return false; } /* and close beside an aircraft */ }
    if (hit) { m.p = hit.p; this.strike(m, hit); return false; } if (this.isles) { const f = this.isles.hit(p, e); if (f <= 1) { m.p = p.map((c, i) => c + (e[i] - c) * f); this.events.push({ k: 'dust', p: m.p.slice(), cal: g.cal }); if (g.tnt > 5) this.explode(m.p, g.tnt * .5, m.by, null, { water: g.k && m.p[1] < 0 }); return false; } } m.p = e; if (!g.k && e[1] < this.waveH(e[0], e[2])) { this.events.push({ k: 'splash', p: e.slice(), cal: g.cal }); if (g.tnt > 5) this.explode(e, g.tnt * .5, m.by, null, { water: true }); return false; } return e[1] > -60;
  }
  strike(m, h, under) { // it got there
    const g = m.g, s = { p: m.p.slice(), v: m.d.map(c => c * m.sp), g, by: m.by, t: m.t, passed: new Set(), fuse: -1, id: m.id, from: m.from, mis: 1 }; m.by.hits = (m.by.hits || 0) + 1; if (h) { this.camHit(s, h); const S = h.ship, cos = Math.max(.05, Math.abs(m.d[0] * h.n[0] + m.d[1] * h.n[1] + m.d[2] * h.n[2])); if (this.rec && this.rec.ship === S) this.rec.r = 'he'; this.events.push({ k: 'hit', p: h.p.slice(), n: h.n, r: 'mis', cal: g.cal, ship: S, by: m.by, t: S.b[h.i].t }); S.hurt(h.i, 90 * g.cal / 350, m.by); if (g.jet) this.jet(s, h, cos, g.jet, 60); this.burst(h.p.map((c, i) => c + h.n[i] * .2), s); } else { this.events.push({ k: 'hit', p: s.p.slice(), n: [0, -1, 0], r: 'mis', cal: g.cal, ship: under, by: m.by, t: 3 }); this.burst(s.p, s); } this.rec = null;
  }
  defHit(g, by) { // a defence gun fires once at its target: when it has had enough, it is destroyed
    const m = g.pd, tor = !m.v && m.g.k, R = Math.hypot(m.p[0] - by.pos[0], m.p[2] - by.pos[2]); if (m.gone || R < (tor ? 40 : 200)) return; if (!m.luck) { m.luck = luck(); m.work = 0; } if (this.time - g.pdAt + .1 /* it looked a moment ago */ < g.pdS * m.luck) return; m.work += g.s.reload / workTime(g.s, m.g.cal, m.v ? 0 : m.g.arm || 0); if (m.work < m.luck) return;
    if (!m.v) { this.shootDown(m, 1e9, by); return; } m.gone = true; this.events.push({ k: 'down', p: m.p.slice(), kind: 2, cal: m.g.cal, by, team: m.by.team }); }
  shootDown(m, d, by) { m.hp -= d; if (m.hp > 0 || m.gone) return false; m.gone = true; this.missiles = this.missiles.filter(q => q !== m); this.events.push({ k: 'down', p: m.p.slice(), kind: m.g.k, by, team: m.by.team, dr: m.g.drone ? 1 : undefined }); if (m.g.tnt) this.explode(m.p, Math.min(25, m.g.tnt * .25), by, null, { water: m.g.k }); return true; }
  moveShells(dt) {
    const out = []; this.late = []; for (const s of this.shells) { if (s.gone) continue; this.rec = (s.root || s).rec || null; if (this.moveShell(s, dt)) out.push(s); else if (this.rec && s.path) s.path.push(this.rec.ship.toLocal(s.p)); } this.rec = null; for (const s of this.late) out.push(s); this.late = null; this.shells = out;
  }
  /* the hit camera's record of what a player's shells did inside a ship. Shells of one salvo share a record; it is sent when their fuzes and fires in the magazines have had time to work */
  camHit(s, h) {
    const S = h.ship, by = s.by, r = s.root || s; if (r.rec === undefined) { r.rec = null; if (by.isPlayer && S.team !== by.team && !S.gone) { const C = this.cams.find(c => c.by === by), big = s.g.cal >= by.mainCal * .75; if (C && C.ship === S && this.time < C.at + .3) r.rec = C; else if (!C && (big || this.time > (by.camT || 0))) { by.camT = this.time + 3; this.cams.push(r.rec = { ship: S, by, at: this.time, cal: Math.round(s.g.cal), r: '', P: [], dmg: new Map(), gone: [], mag: 0 }); } } if (!r.rec && S.isPlayer && !S.gone) r.rec = this.blow(S, by, r, h.p); }
    const C = this.rec = r.rec; if (!C || C.ship !== S) return; if (s === r) C.cal = Math.max(C.cal, Math.round(s.g.cal)); const p = S.toLocal(h.p); if (!s.path && (s === r || C.blow) && C.P.length < 8) { const l = Math.hypot(...s.v) || 1, d = S.dirL(s.v); s.path = [p.map((c, i) => c - d[i] / l * 13)]; C.P.push(s.path); } if (s.path && s.path.length < 24) s.path.push(p);
  }
  /* Every hit on a player's ship: who, with what, from where, and what it broke. When the ship is lost, howLost picks the one that did it. s = the shell or missile, nothing for a ram */
  blow(S, by, s, p) {
    const L = S.blows || (S.blows = []), t = this.time, g = s && (s.whole || s.g), kind = !s ? 'ram' : s.mis || s.sp ? g.k ? 'torpedo' : g.bomb ? 'bomb' : 'missile' : 'shell', cal = g ? Math.round(g.cal) : 0, tag = !s ? '' : kind === 'shell' ? g.rail && typeof g.sh !== 'object' ? 'solid slug' : shellTag(g.sh) : misTag(g.s), old = L.find(c => c.by === by && c.kind === kind && c.cal === cal && c.tag === tag && (kind === 'ram' ? t - c.last < 1 : t - c.at < .3));
    if (old) { old.last = t; old.n++; return old; } if (L.length > 39) { let k = 0; for (let i = 1; i < L.length - 4; i++) if (L[i].gone.length < L[k].gone.length) k = i; L.splice(k, 1); }
    const C = { blow: 1, ship: S, by, at: t, last: t, kind, cal, tag, rail: g && g.rail ? 1 : 0, len: g && g.len || 0, n: 1, r: '', P: [], dmg: new Map(), gone: [], mag: 0, o: S.toWorld(0, 0, 0), q: S.q.slice(), yaw: S.turrets.map(t => Math.round(t.yaw * 1000) / 1000), v: s ? (s.v || s.d.map(c => c * s.sp)).slice() : null, p: p.slice(), from: s && s.from || null }; L.push(C); return C;
  }
  camSend() { this.cams = this.cams.filter(c => { if (this.time < c.at + .75) return true; const q = v => Math.round(v * 10) / 10, D = []; for (const i of [...c.dmg.keys()].slice(0, 300)) { const b = c.ship.b[i]; if (b && b.alive) D.push(i, Math.round(b.hp / T[b.t].hp * 100)); } if (c.P.length && (c.r || c.gone.length || D.length || c.mag) /* a shell that only brushed past is no hit */) this.events.push({ k: 'cam', ship: c.ship, by: c.by, c: { cal: c.cal, r: c.r, mag: c.mag, P: c.P.map(p => p.map(v => v.map(q))), D, B: c.gone.slice(0, 500) } }); return false; }); }
  swat(s, dt) { // does a shell run into a missile in the next dt seconds? A proximity fuze does not have to
    const g = s.g, p = s.p, v = s.v; for (const m of this.missiles) { if (m.by.team === s.by.team || m.wet || m.gone) continue; const r = [p[0] - m.p[0], p[1] - m.p[1], p[2] - m.p[2]]; if (Math.abs(r[0]) > 60 || Math.abs(r[2]) > 60) continue; const w = [0, 1, 2].map(i => v[i] - m.d[i] * m.sp), w2 = w[0] * w[0] + w[1] * w[1] + w[2] * w[2] || 1, t = clamp(-(r[0] * w[0] + r[1] * w[1] + r[2] * w[2]) / w2, 0, dt), D = Math.hypot(r[0] + w[0] * t, r[1] + w[1] * t, r[2] + w[2] * t), prox = g.f === 4 && !g.small; if (D > (g.small ? .3 : .3) + m.g.cal / 2400 + (prox ? g.v : 0)) continue;
      s.p = p.map((c, i) => c + v[i] * t); if (g.load && (g.f === 0 || prox)) this.burst(s.p, s); this.shootDown(m, 9 * Math.pow(g.cal / 20, 1.2) + (g.tnt || 0) * 150, s.by); return true; } return false; }
  moveShell(s, dt) {
    s.t += dt; if (s.t > 60) return false; const v = s.v, g = s.g, sp = Math.hypot(v[0], v[1], v[2]), uw = s.wet; if (g.small && !g.load && sp < (g.m < .3 ? 110 : 60)) return false; /* spent splinters */ const a = Math.min(.9 / dt, g.k * sp * (uw ? 420 : 1)); v[0] -= v[0] * a * dt; v[1] -= v[1] * a * dt + GRAV * dt; v[2] -= v[2] * a * dt; if (g.ra && s.t < 2 && !uw && sp > 1) for (let i = 0; i < 3; i++) v[i] += v[i] / sp * g.ra * dt; if (uw && sp < 60) return false;
    if (this.missiles.length && !uw && !s.pd && this.swat(s, dt)) return false; if (s.set && s.t >= s.set && !uw) return this.air(s);
    let left = dt; for (let it = 0; it < 60 && left > 1e-6; it++) {
      const p = s.p, e = [p[0] + v[0] * left, p[1] + v[1] * left, p[2] + v[2] * left]; let end = 1, dirt = false; const soil = this.land || this.isles; if (soil) { const f = soil.hit(p, e); if (f < 1) { end = f; dirt = true; } }
      if (!s.wet && e[1] < 4 && s.p[1] > -1) { const h = this.waveH(e[0], e[2]); if (e[1] < h) { const f = p[1] > h ? (p[1] - h) / (p[1] - e[1] || 1) : 0; if (f < end) { end = clamp(f, 0, 1); dirt = false; } } }
      let hit = null; const tgt = end < 1 ? [p[0] + (e[0] - p[0]) * end, p[1] + (e[1] - p[1]) * end, p[2] + (e[2] - p[2]) * end] : e;
      for (const S of this.ships) { if (S.gone || (S === s.by && s.t < .5 && !s.bounced)) continue; const h = S.raycast(p, tgt, s.in === S ? s.passed : null); if (h && (!hit || h.t < hit.t)) hit = h; }
      if (g.f === 4 && !s.wet && s.t > .15) { const D = [tgt[0] - p[0], tgt[1] - p[1], tgt[2] - p[2]], L = Math.hypot(...D), to = hit ? hit.t : 1; for (const S of this.ships) { if (S.gone || S === s.by || S.team === s.by.team) continue; const o = S.pos, u = clamp(((o[0] - p[0]) * D[0] + (o[1] - p[1]) * D[1] + (o[2] - p[2]) * D[2]) / (L * L || 1), 0, 1); if (Math.hypot(p[0] + D[0] * u - o[0], p[1] + D[1] * u - o[1], p[2] + D[2] * u - o[2]) > S.radius + g.v) continue;
          const n = Math.ceil(L * to / 1.2); for (let i = 0; i <= n; i++) { const f = to * i / (n || 1), q = [p[0] + D[0] * f, p[1] + D[1] * f, p[2] + D[2] * f]; if (S.nearAt(q) <= g.v) { s.p = q; return this.air(s); } } } }
      const seg = Math.hypot(tgt[0] - p[0], tgt[1] - p[1], tgt[2] - p[2]) * (hit ? hit.t : 1);
      if (s.fuse >= 0) { if (seg >= s.fuse) { const f = s.fuse / Math.max(1e-6, Math.hypot(v[0], v[1], v[2])); const at = [p[0] + v[0] * f, p[1] + v[1] * f, p[2] + v[2] * f]; this.burst(at, s); return s.q ? this.spill(s, at) : false; } s.fuse -= seg; }
      if (hit) { left *= 1 - hit.t * end; if (hit.t * end >= 1) left = 0; s.p = hit.p; if (!this.impact(s, hit)) return false; continue; }
      s.p = tgt; if (dirt) { this.events.push({ k: 'dust', p: tgt.slice(), cal: g.cal }); if (g.load || g.tnt || g.b === 1 || g.b === 3) this.burst(tgt, s); return false; } if (end < 1) { s.wet = true; this.events.push({ k: 'splash', p: tgt.slice(), cal: g.cal }); if (this.missiles.length && !s.pd) for (const m of this.missiles) if (m.g.k && m.wet && m.by.team !== s.by.team && m.p[1] > -5 && Math.hypot(m.p[0] - tgt[0], m.p[2] - tgt[2]) < 2 + g.cal / 60) { this.shootDown(m, 7 * Math.pow(g.cal / 20, 1.2) + (g.tnt || 0) * 60, s.by); break; } if (g.f === 0 && g.load && (g.b === 1 || g.b === 3 || g.st && !g.st[0].ke)) { this.burst(tgt, s, .7, { water: true }); return false; } const l = Math.hypot(...v); if (-v[1] / l < .1 && Math.random() < .35 && !s.skipd) { s.skipd = true; s.wet = false; v[1] = Math.abs(v[1]) * .5 + 3; v[0] *= .55; v[2] *= .55; s.p[1] += .3; return true; } left *= 1 - end; continue; } left = 0;
    }
    return s.p[1] > -40;
  }
  impact(s, h) { // returns true if the shell carries on
    this.camHit(s, h); const S = h.ship, b = S.b[h.i], t = T[b.t], g = s.g, v = s.v, sp = Math.hypot(v[0], v[1], v[2]); if (s.in !== S) { s.in = S; s.passed = new Set(); }
    if (t.thin && Math.random() < .6) { s.passed.add(h.i); return true; }
    const cos = Math.max(.05, Math.abs((v[0] * h.n[0] + v[1] * h.n[1] + v[2] * h.n[2]) / sp)), D = dmgOf(g, sp) / 100, ev = r => { const C = this.rec; if (C && C.ship === S && s.path && (!C.r || r === 'pen')) C.r = r; this.events.push({ k: 'hit', p: h.p.slice(), n: h.n, r, cal: g.cal, ship: S, by: s.by, t: b.t }); }, off = q => [h.p[0] + h.n[0] * q, h.p[1] + h.n[1] * q, h.p[2] + h.n[2] * q];
    { const root = s.root || s; if (!root.hitOnce) { root.hitOnce = true; s.by.hits = (s.by.hits || 0) + 1; } }
    if (g.st) return this.stack(s, h);
    if (g.b === 2) { ev('heat'); this.jet(s, h, cos, g.jet, 90); if (g.tandem) { s.passed = new Set(); const l = sp || 1, q = S.raycast(off(.3), h.p.map((c, i) => c + v[i] / l * 16), s.passed); if (q) this.jet(s, { ...q, ship: S }, cos, g.jet * .75, 45); } this.burst(h.p, s, .6); return false; }
    if (g.b === 3) { ev('hesh'); this.spall(s, h, Math.pow(g.cal / 100, 1.8)); this.burst(off(.2), s, .6); return false; }
    if (g.b === 6) { ev('he'); s.v = h.n.map(c => c * 18); s.p = off(.6); this.open(s, 22, true); return false; }
    if (g.b === 5) { ev('stop'); S.hurt(h.i, 40 * D, s.by); return false; }
    if (g.load && (g.f === 0 || g.b === 1 && g.f > 2)) { ev('he'); S.hurt(h.i, (g.b === 1 ? 25 : 60) * D, s.by); this.burst(off(.2), s); return false; }
    const pen = penOf(g, sp), eff = t.armor * (g.ke && s.hole && s.hole.has(h.i) ? .35 : 1) / Math.max(.2, Math.cos(Math.acos(cos) * (g.cap ? .8 : .92))); // capped shells turn slightly into the plate
    if (cos < (g.cap ? .26 : g.b === 4 ? .3 : .42) && pen < eff * 1.6 && g.cal < t.armor * 3) { const k = 2 * (v[0] * h.n[0] + v[1] * h.n[1] + v[2] * h.n[2]); for (let i = 0; i < 3; i++) { v[i] = (v[i] - k * h.n[i]) * .55 + gauss() * sp * .02; s.p[i] += h.n[i] * .05; } s.bounced = true; S.hurt(h.i, 10 * D, s.by); ev('ricochet'); return true; }
    const J = f => S.impulse(h.p, v.map(c => c * g.m * f));
    if (pen <= eff) { J(1); S.hurt(h.i, 100 * D * .3 * clamp(pen / eff, .2, 1), s.by); ev('stop'); if (g.load) this.burst(off(.3), s); return s.q && s.q.length ? this.stack(s, h) : false; }
    const hit = breakOf(g, pen / eff, sp), keep = Math.sqrt((1 - (eff / pen) * (eff / pen)) * (1 - clamp(b.hp / hit, 0, .95))); /* the armour slows it, and breaking the block uses up its share of the punch */ J(1 - keep); for (let i = 0; i < 3; i++) v[i] *= keep; S.hurt(h.i, hit, s.by);
    if (b.alive) { /* it got into the block but did not break it, so it is stuck in there. Only a jet leaves a hole and carries on */ J(keep); ev('stop'); if (g.load) this.burst(off(-.5), s); return s.q && s.q.length ? this.stack(s, h) : false; }
    s.passed.add(h.i); if (g.rail && g.b === 0 && !b.alive) for (const d of N6) { /* a slug this fast tears a wide hole */ const j = at(S.grid, b.x + d[0], b.y + d[1], b.z + d[2]); if (j >= 0 && S.b[j].grp === b.grp) S.hurt(j, 30 * D, s.by); } ev('pen'); s.pl = (s.pl || 0) + 1;
    const more = g.load || s.q && s.q.length > 0; if (more && s.fuse < 0) { if (g.f === 2) { if (s.pl >= g.v) s.fuse = .6; } else s.fuse = s.q ? this.arm(s) : g.f === 1 && g.v ? g.v : 2.5 + g.cal * .006; } return sp * keep > 60 || more;
  }
  /* A stacked round at a plate: the stages go one after the other. A charge goes off here; a point or dart becomes the shell and flies on, with the rest behind it */
  point(s, a) { s.g = a; s.fuse = -1; s.pl = 0; s.bare = { ...a, load: false, tnt: 0, inc: 0, emp: 0 }; } // bare = the same point once its own filling is spent
  arm(s) { const n = s.g.load ? s.g : s.q[0]; return n ? n.d || 2.5 + s.g.cal * .006 : -1; } // metres until the next thing goes off
  stack(s, h) {
    const S = h.ship, whole = s.whole || (s.whole = s.g); if (!s.q) s.q = whole.st.slice();
    while (s.q.length) {
      if (!S.b[h.i].alive) { /* the stage before blew this block away: is there another one right behind it? */ const l = Math.hypot(...s.v) || 1, q = S.raycast(h.p, h.p.map((c, i) => c + s.v[i] / l * 1.6), s.passed); if (!q) { /* no: fly on through the hole. A point or dart is armed by it, a charge waits for the next plate */ if (s.q[0].ke) { this.point(s, s.q.shift()); s.pl = 1; s.fuse = this.arm(s); } else { s.g = whole; s.fuse = -1; } return true; } h = { ...q, ship: S }; s.p = h.p.slice(); }
      const a = s.q.shift(); if (a.ke) { this.point(s, a); return this.impact(s, h); } s.g = a; const was = new Set(s.passed);
      const p = s.p, v = s.v; if (a.b === 5) { s.p = h.p.map((c, i) => c + h.n[i] * .4); this.open(s, .2); } else this.impact(s, h); if (a.b === 2) { /* what the jet went through is easier for what follows */ s.hole = s.passed; s.passed = was; } s.p = p; s.v = v;
    }
    return false;
  }
  /* what is left of a stacked round goes off at p, inside a ship or in the air. A point or dart among them flies on */
  spill(s, p) {
    if (!s.q) { s.whole = s.g; s.q = s.g.st.slice(); }
    for (let n = 0; s.q.length; n++) {
      if (s.bare && s.q[0].d && (n || s.g.load)) { s.g = s.bare; s.fuse = s.q[0].d; s.p = p.slice(); return true; } // it waits: the point carries the rest on
      const a = s.q.shift(), v = s.v, l = Math.hypot(...v) || 1, S = s.in; s.p = p.slice(); if (a.ke) { this.point(s, a); s.set = 0; return true; } s.g = a;
      if (a.b === 2 && S && !S.gone) { const q = S.raycast(p, p.map((c, i) => c + v[i] / l * 16), s.passed); if (q) { const was = new Set(s.passed); this.jet(s, { ...q, ship: S }, 1, a.jet, 45); s.hole = s.passed; s.passed = was; } }
      if (a.b > 4) { if (a.b === 6) s.v = v.map(c => c * .1); this.open(s, a.b === 5 ? .12 : 14, a.b === 6); s.v = v; } else this.burst(p, s, a.b === 1 ? 1 : .6);
    }
    return false;
  }
  /* Everything a filling can do. size = share of it that works */
  burst(p, s, size = 1, o) {
    const g = s.g, shell = !(s.mis || g.bomb), far = shell && g.b === 0 ? SOLIDFAR : 1; if (g.tnt) this.explode(p, g.tnt * size, s.by, s, shell ? { ...o, pow: SHELLPOW, far } : o); else if (g.b !== 2 && g.load && !g.small) this.events.push({ k: 'pop', p: p.slice(), cal: g.cal }); if (g.inc && !(o && o.water)) this.ignite(p, g.inc * size, s.by, g.tnt ? blastR(g.tnt * size, far) : 0); if (g.emp) this.pulse(p, g.emp * size, s.by); if (g.frag) this.scatter(p, s, g.frag);
  }
  air(s) { if (s.g.st) return this.spill(s, s.p); if (s.q) { this.burst(s.p, s); return this.spill(s, s.p); } if (s.g.b > 4) this.open(s, s.g.b === 5 ? .035 : 14, s.g.b === 6); else this.burst(s.p, s); return false; } // a timer or proximity fuze went off
  open(s, wide, slow) { // let the pellets or bomblets out. wide = angle for pellets, metres a second for bomblets
    const g = s.g, n = Math.min(g.kids, Math.max(3, 1400 - this.shells.length)), sp = Math.hypot(...s.v), out = this.late || this.shells; if (s.t) this.events.push({ k: 'pop', p: s.p.slice(), cal: g.cal });
    for (let i = 0; i < n; i++) { const w = slow ? wide : wide * sp; out.push({ p: s.p.slice(), v: s.v.map(c => c * (slow ? .75 : 1) + gauss() * w), g: g.kid, by: s.by, t: s.t, passed: null, fuse: -1, root: s.root || s, id: nextId++ }); }
  }
  scatter(p, s, n) { const out = this.late || this.shells; n = Math.min(n, Math.max(0, 1400 - this.shells.length)); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, z = Math.random() * 2 - 1, r = Math.sqrt(1 - z * z), q = 420 + Math.random() * 250; out.push({ p: p.slice(), v: [r * Math.cos(a) * q + s.v[0] * .3, z * q + s.v[1] * .3, r * Math.sin(a) * q + s.v[2] * .3], g: s.g.kid, by: s.by, t: s.t || .6, passed: null, fuse: -1, root: s.root || s, id: nextId++ }); } }
  close(p, r) { const out = []; for (const S of this.ships) { if (S.gone || Math.hypot(p[0] - S.pos[0], p[1] - S.pos[1], p[2] - S.pos[2]) > S.radius + r) continue; const L = []; S.b.forEach((b, i) => { if (!b.alive) return; const q = S.blockWorld(i), d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (d <= r) L.push([i, d]); }); if (L.length) out.push([S, L]); } return out; }
  ignite(p, kg, by, wide = 0) { const F = fireSize(kg); F.r = Math.max(F.r, wide + 1.2); // a blast throws the fire past what it blows away
    this.events.push({ k: 'fire2', p: p.slice(), r: F.r }); for (const [S, L] of this.close(p, F.r)) { let n = F.n; L.sort((a, b) => a[1] - b[1] + (Math.random() - .5)); for (const [i] of L) { if (n <= 0) break; if (S.light(i, F.t * (.7 + Math.random() * .6), by)) n--; } } }
  pulse(p, kg, by) { const F = pulseSize(kg); this.events.push({ k: 'emp', p: p.slice(), r: F.r }); for (const [S, L] of this.close(p, F.r)) { const thru = S.b.some(b => b.alive && b.t === 78) && { has: j => S.b[j].t !== 78 }; /* rubber in the way stops it */ S.jam(L.map(q => q[0]).filter(i => ELEC.has(S.b[i].t) && !(thru && S.raycast(p, S.blockWorld(i), thru))), this.time + F.t); } }
  spall(s, h, D) { // a squash head knocks bits off the far side of the plate, whatever its slope
    const S = h.ship, b = S.b[h.i], g = s.g, a = T[b.t].armor; S.hurt(h.i, 70 * D, s.by); if (a > g.spall) return; const n = S.dirL(h.n), k = [0, 1, 2].reduce((m, i) => Math.abs(n[i]) > Math.abs(n[m]) ? i : m, 0), d = [0, 0, 0]; d[k] = -Math.sign(n[k]) || 1; const e = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]], u = [(k + 1) % 3, (k + 2) % 3]; let gap = false;
    for (let q = 1; q <= 5; q++) for (const [x, y] of e) { if ((x || y) && q < 2) continue; const c = [b.x + d[0] * q, b.y + d[1] * q, b.z + d[2] * q]; c[u[0]] += x; c[u[1]] += y; const j = at(S.grid, ...c); if (j < 0 || !S.b[j].alive) { if (q === 1) gap = true; continue; } S.hurt(j, 95 * D * (1 - q / 6) * (x || y ? .5 : 1) * (gap ? .5 : 1), s.by); }
  }
  jet(s, h, cos, pen, air) { const S = h.ship, g = s.g, l = Math.hypot(...s.v), d = s.v.map(c => c / l); let last = h.p, cur = h; const p = h.p; const end = [p[0] + d[0] * 16, p[1] + d[1] * 16, p[2] + d[2] * 16]; while (cur && pen > 0) { const gap = Math.hypot(cur.p[0] - last[0], cur.p[1] - last[1], cur.p[2] - last[2]); pen -= Math.max(0, gap - 1.2) * air; if (pen <= 0) break; const t = T[S.b[cur.i].t], c = Math.max(.25, Math.abs(d[0] * cur.n[0] + d[1] * cur.n[1] + d[2] * cur.n[2])); const f = clamp(pen / (t.armor / c), 0, 1); S.hurt(cur.i, 110 * (g.cal / 100) * f, s.by); pen -= t.armor / c; last = cur.p; s.passed.add(cur.i); cur = S.raycast(h.p, end, s.passed); } }
  explode(p, tnt, by, src, o = {}) {
    if (tnt <= 0) return; const r = blastR(tnt, o.far), D = 105 * Math.pow(tnt, .45) * (o.pow || 1); this.events.push({ k: 'boom', p: p.slice(), tnt, r, mag: o.mag, fuel: o.fuel, water: o.water }); if (this.mines.length) IW.mineBlast(this, p, r);
    for (const S of this.ships) {
      if (S.gone || Math.hypot(p[0] - S.pos[0], p[1] - S.pos[1], p[2] - S.pos[2]) > S.radius + r) continue; const l = S.toLocal(p), todo = [];
      const scan = (q, list) => { for (const i of list) { const b = S.b[i]; if (!b.alive) continue; const x = b.x - q[0], y = b.y - q[1], z = b.z - q[2], d = Math.sqrt(x * x + y * y + z * z); if (d > r + .5) continue; let sh = 0; const n = Math.ceil(d * 1.5); for (let k = 1; k < n; k++) { const f = k / n, j = at(S.grid, Math.round(q[0] + x * f), Math.round(q[1] + y * f), Math.round(q[2] + z * f)); if (j >= 0 && j !== i && S.b[j].grp === b.grp) sh += T[S.b[j].t].armor; } const a = T[b.t].armor; todo.push([i, D * Math.pow(clamp(1 - (d - .6) / r, 0, 1), 1.2) / (1 + sh / 130) * 160 / (110 + a)]); } };
      const list = []; const R = Math.ceil(r), X = Math.round(l[0]), Y = Math.round(l[1]), Z = Math.round(l[2]); for (let z = Z - R; z <= Z + R; z++) for (let y = Y - R; y <= Y + R; y++) for (let x = X - R; x <= X + R; x++) { const j = at(S.grid, x, y, z); if (j >= 0 && S.b[j].grp < 0) list.push(j); } scan(l, list);
      S.turrets.forEach((t, i) => { if (!t.alive) return; if (t.F) { const q = fromRing(t, ...l); if (Math.hypot(q[0], q[2]) > t.reach + r) return; } else if (Math.hypot(l[0] - t.x, l[2] - t.z) > t.reach + r) return; scan(S.turnP(i, l[0], l[1], l[2], -1), t.members); });
      const R0 = this.rec; if (S.isPlayer && by && !(R0 && R0.ship === S) && todo.some(q => q[1] > 1)) { const s = src && (src.root || src); this.rec = s && s.rec && s.rec.ship === S ? s.rec : s && s.g ? this.blow(S, by, s, p) : null; if (s && s.g && !s.rec) s.rec = this.rec; if (this.rec && !this.rec.P.length && src.v) { const l2 = Math.hypot(...src.v) || 1, d = S.dirL(src.v); this.rec.r = 'he'; this.rec.P.push([l.map((c, i) => c - d[i] / l2 * 13), l.slice()]); } } for (const [i, d] of todo) if (d > 1) S.hurt(i, d, by); this.rec = R0; if (todo.length) { const d = [S.pos[0] - p[0], S.pos[1] - p[1], S.pos[2] - p[2]], n = Math.hypot(...d) || 1, J = tnt * 900; S.impulse(p, d.map(c => c / n * J)); }
    }
  }
}

/* ---------- sights ---------- */
function landAt(ship, g) { // where the next round of this gun comes down as the barrel points now
  const W = ship.world, s = g.s, m = ship.muzzle(g), DT = 1 / 60, p = m.tip.slice(), v = ship.velAt(m.tip).map((c, i) => c + m.dir[i] * s.v0), soil = W.land || W.isles, end = s.f === 3 ? s.v || g.tof || 60 : 60, foes = W.ships.filter(S => S !== ship && !S.gone);
  for (let t = 0; t < end; t += DT) {
    const sp = Math.hypot(...v), a = Math.min(.9 / DT, s.k * sp); v[0] -= v[0] * a * DT; v[1] -= v[1] * a * DT + GRAV * DT; v[2] -= v[2] * a * DT; if (s.ra && t < 2 && sp > 1) for (let i = 0; i < 3; i++) v[i] += v[i] / sp * s.ra * DT;
    const e = p.map((c, i) => c + v[i] * DT); let f = 2, ship2 = null; if (soil) f = soil.hit(p, e); if (e[1] < 4) { const h = W.waveH(e[0], e[2]); if (e[1] < h) f = Math.min(f, clamp((p[1] - h) / (p[1] - e[1] || 1), 0, 1)); }
    for (const S of foes) { if (Math.hypot(p[0] - S.pos[0], p[1] - S.pos[1], p[2] - S.pos[2]) > S.radius + sp * DT + 2) continue; const h = S.raycast(p, e, null); if (h && h.t < f) { f = h.t; ship2 = S; } }
    if (f <= 1) return { p: p.map((c, i) => c + (e[i] - c) * f), t: t + DT * f, ship: ship2 }; for (let i = 0; i < 3; i++) p[i] = e[i];
  }
  return { p, t: end, ship: null, air: s.f === 3 };
}
function leadAt(ship, g, S) { // where to aim this gun so its round meets ship S. The gun allows for its own ship's speed itself
  const o = ship.muzzle(g).piv, sv = ship.vel, h = [S.pos[0], Math.max(.8, S.pos[1] + .5), S.pos[2]]; let t = 0, a = h, far = false;
  for (let i = 0; i < 5; i++) { a = h.map((c, j) => c + (j === 1 && !S.craft ? 0 : S.vel[j]) * t); const q = elevFor(g.s, Math.hypot(a[0] - sv[0] * t - o[0], a[2] - sv[2] * t - o[2])); if (!q) { far = true; break; } t = q.t; }
  return { p: far ? h : a, t, far };
}

/* ---------- shell analysis for the workshop ---------- */
function flight(g, R) { // speed, time and angle when the shell gets to R metres
  const e = elevFor(g, R); if (!e) return null; const DT = 1 / 60; let x = 0, vx = g.v0 * Math.cos(e.e), vy = g.v0 * Math.sin(e.e), t = 0; while (x < R && t < 90) { const v = Math.hypot(vx, vy), a = g.k * v - (g.ra && t < 2 ? g.ra / v : 0); vx -= vx * a * DT; vy -= vy * a * DT + GRAV * DT; x += vx * DT; t += DT; } const v = Math.hypot(vx, vy); return { v, t, fall: Math.atan2(-vy, vx) * 57.3, pen: penAt(g, v) };
}
function analyse(p) { // a gun's figures -> what its shell does
  const g = gunStats(p), rows = [100, 500, 1000, 2000, 3000, 5000].map(R => ({ R, ...(flight(g, R) || { none: true }) })), thru = (a, hp) => { const ok = (pen, v) => pen > a && (g.st || breakOf(g, pen / a, v) >= hp); if (g.jet || g.spall || g.st && g.st.some(q => (q.jet || q.spall) > a)) return g.pen > a ? 1e9 : 0; if (!ok(penAt(g, g.v0), g.v0)) return 0; let r = 0; for (let R = 200; R <= 9000; R += 200) { const f = flight(g, R); if (!f || !ok(f.pen, f.v)) break; r = R; } return r; };
  return { g, rows, thru: g.b < 5 && g.b !== 1 || g.st && g.pen > 0 ? [['Hull steel', 100, T.steel.hp], ['Heavy armour', 300, T.armor.hp]].map(([n, a, hp]) => [n, a, thru(a, hp)]) : [], blast: g.tnt ? blastR(g.tnt * (g.b === 2 || g.b === 3 ? .6 : 1), g.b === 0 && !g.st ? SOLIDFAR : 1) : 0, fire: g.inc ? fireSize(g.inc) : null, pulse: g.emp ? pulseSize(g.emp) : null, hit: g.st || g.b > 1 && g.b !== 4 ? 0 : dmgOf(g, g.v0), hit1k: dmgOf(g, g.v1k), size: g.st ? null : [p.cal * BODIES[g.b].w, 4 * p.cal * BODIES[g.b].l * g.spec.len / 100], energy: .5 * g.m * g.v0 * g.v0 / 1e6 };
}
/* What a round does to a block whose armour it beats: its damage, and more the easier it gets in. It only flies on if that breaks the block */
function breakOf(g, over, sp) { return dmgOf(g, sp) * clamp(over, 1, 3); }
const TARGETS = { hull: 'Steel hull', belt: 'Heavy armour belt', gap: 'Two plates with a gap', house: 'Deckhouse and sensors' };
function testShot(p, kind, range, tilt = 0) { // really fire one shell at a piece of ship and see what is left of it
  const W = new World({ sea: 0 }), L = [], put = (x, y, z, t) => L.push({ t: T[t].id, x, y, z, r: 0, c: 0 }), thin = kind === 'house';
  for (let x = -4; x <= 4; x++) for (let y = 0; y <= 8; y++) for (let z = 0; z <= 12; z++) { const edge = Math.abs(x) === 4 || y === 0 || y === 8 || z === 12, m = thin ? 'cabin' : 'steel'; let t = null; if (z === 0) t = kind === 'belt' ? 'armor' : m; else if (kind === 'gap' && z === 3) t = 'armor'; else if (edge) t = m; else if (z === 7) t = thin ? 'cabin' : 'steel'; else if (z === 5 && y > 1 && y < 7 && !(x % 2)) t = y % 2 ? 'gcomp' : 'crank'; else if (z === 10 && y > 1 && y < 6) t = y === 3 ? 'central' : 'cabin'; if (t) put(x, y, z, t); }
  if (thin) for (const x of [-2, 0, 2]) { put(x, 9, 4, 'radar'); put(x, 9, 8, 'look'); }
  const S = new Ship(W, { name: 'target', blocks: L }, { team: 1 }), by = { team: 0, hits: 0, dmgDone: 0, pos: [0, 0, -1e5], radius: 1, gone: true }; W.ships.push(S); S.pos = [S.com[0], 60, S.com[2]]; S.checkup = null;
  const g = gunStats(p), f = flight(g, range), all = S.b.length, res = { S, g, ok: !!f, range, hits: [], all }; if (!f) return res; const c = Math.cos(tilt), s = Math.sin(tilt), to = S.toWorld(0, 4, 0), d = [s, 0, c], back = g.b === 5 || g.b === 6 ? Math.min(range, 60) : 30, sh = { p: to.map((q, i) => q - d[i] * back + (i === 1 && g.b === 6 && g.f > 2 ? 3 : 0)), v: d.map(q => q * f.v), g, by, t: g.b === 5 && g.f === 0 ? f.t : 1, passed: null, fuse: -1, id: 1 };
  if (g.f === 3) { sh.t = 0; sh.set = Math.max(.001, (back - (g.v ? 0 : g.b === 5 ? 30 : g.b === 6 ? 14 : 1)) / f.v); if (g.v && Math.abs(g.v - f.t) > .02) { sh.set = g.v < f.t ? 1e-4 : 0; res.early = g.v < f.t; res.late = !res.early; } } if (res.early) return res; if (g.b === 5 && g.f === 0) { sh.p = to.map((q, i) => q - d[i] * back); W.open(sh, .02 * Math.min(4, range / back)); } else W.shells.push(sh); if (g.ra) sh.t = 2;
  for (let i = 0; i < 240 && (W.shells.length || i < 5 || W.queue.length); i++) { W.time += 1 / 60; W.moveShells(1 / 60); if (W.queue.length) { const q = W.queue; W.queue = []; for (const k of q) W.explode(k.p, k.tnt, k.by, null, k); } for (const e of W.events) if (e.k === 'hit') res.hits.push(e.r); W.events.length = 0; }
  res.lit = S.b.filter(b => b.lit && b.alive).length; for (let i = 0; i < 200 && S.fires && S.fires.length; i++) { W.time += .1; S.burn(.1); } res.gone = S.b.filter(b => !b.alive).length; res.hurt = S.b.filter(b => b.alive && b.hp < T[b.t].hp * .95).length; res.out = S.b.filter(b => b.back && b.alive).length; return res;
}

/* ---------- saving and sharing designs ---------- */
const enc = new TextEncoder(), dec = new TextDecoder();
function putShell(a, sh, hi) { const c = typeof sh === 'object' && sh ? shellSpec(sh) : null; a.push((c ? 15 : sh || 0) | hi << 4); if (c) { const nm = enc.encode(c.name), v = Math.round(c.v * 10); a.push(c.b | c.f << 4 | (c.tr & 1) << 7, v & 255, v >> 8, Math.round(c.fill * 2), Math.round(c.he) | Math.round(c.inc) << 4, Math.round(c.emp), Math.round(c.len), c.x | (c.tr || 0) >> 1 << 6, c.n, nm.length, ...nm); if (c.st) a.push(c.st.length, ...c.st.flatMap(q => [q.k, q.l, q.d * 2])); } }
function getShell(u, i) { const q = u[i++] || 0; if ((q & 15) !== 15) return { sh: clamp(q & 15, 0, 3), i }; const n = u[i + 9] || 0, e = i + 10 + n, sn = (u[i] & 15) === 7 ? Math.min(STMAX, u[e] || 0) : 0, st = sn ? Array.from({ length: sn }, (_, j) => ({ k: u[e + 1 + j * 3], l: u[e + 2 + j * 3], d: u[e + 3 + j * 3] / 2 })) : null; return { sh: shellSpec({ ...(st ? { st } : {}), b: u[i] & 15, f: u[i] >> 4 & 7, tr: u[i] >> 7 | u[i + 7] >> 6 << 1, v: (u[i + 1] + u[i + 2] * 256) / 10, fill: u[i + 3] / 2, he: u[i + 4] & 15, inc: u[i + 4] >> 4, emp: u[i + 5], len: u[i + 6], x: u[i + 7] & 63, n: u[i + 8], name: dec.decode(u.subarray(i + 10, e)) }), i: (u[i] & 15) === 7 ? e + 1 + (u[e] || 0) * 3 : e }; }
const misBytes = m => { const s = misSpec(m), nm = enc.encode(s.name); if (s.k === 2) return [7, s.d / 10, s.len, s.no | s.tl << 4, s.he | s.inc << 4, s.emp | s.cl << 4, s.fu, s.v & 255, s.v >> 8, nm.length, ...nm]; /* 7 = a laser guided torpedo, which does not exist */ return [s.k | s.g << 1 | (s.len ? 8 : 0) | s.dep << 4, s.d / 10, ...MPARTS.map(p => s[p.k]), nm.length, ...nm, ...(s.len ? [s.len] : [])]; };
function pack(d) { const nm = enc.encode((d.name || 'Ship').slice(0, 40)), a = [3, nm.length, ...nm]; if (d.fc && fcId(d.fc) !== fcId()) { const v = Object.values(fcOf(d.fc)); a.push(254, v.length, ...v); }; for (const b of d.blocks) { a.push(b.t > 255 ? 79 : b.t, b.x + OX, b.y, b.z + OZ, (b.r || 0) & 15 | (b.c || 0) << 4); if (b.t > 255) a.push(255, b.t - 256); /* 79 is no block: the real number follows */ if (b.r > 15 || b.r >= T[b.t].rots0) a.push(251, b.r); if (b.fr) a.push(249, b.fr); if (isLau(b.t) || T[b.t].hang) a.push(...misBytes(isLau(b.t) ? misFor(b.t, b.ms) : b.ms || { k: 2 })); if (b.t === 20) { const L = magOf(b), hi = b.nb > 1 && b.nb !== 6 ? b.nb : 0; a.push(Math.round(b.cal / 5), Math.round(b.ch * 100)); if (L.length < 2) putShell(a, L[0].sh, hi); else { a.push(14 | hi << 4, L.length); for (const q of L) { a.push(q.n); putShell(a, q.sh, 0); } } } if (b.num) a.push(253, b.num); if (b.td && tdOf(b.td).join() !== TD0.join()) a.push(252, ...tdOf(b.td).map((v, i) => v / (i < 2 ? 10 : 50))); if (b.opt && OPT0[b.t] && optIs(b)) a.push(250, ...optOf(b)); } let s = ''; const u = new Uint8Array(a); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); }
function unpack(s) {
  const u = Uint8Array.from(atob(s.trim()), c => c.charCodeAt(0)); if (u[0] !== 2 && u[0] !== 3) throw Error('Not a ship code'); const ox = u[0] === 2 ? 15 : OX, oz = u[0] === 2 ? 45 : OZ; /* 2: from when the building area was 31 x 26 x 91 */ const n = u[1], name = dec.decode(u.subarray(2, 2 + n)).slice(0, 40), blocks = [], used = new Set(); let i = 2 + n, fc = null; if (u[i] === 255 || u[i] === 254) { const n = u[i] === 255 ? 6 : u[++i]; fc = {}; Object.keys(FC).slice(0, n).forEach((k, j) => { fc[k] = u[i + 1 + j]; }); fc = fcOf(fc); i += 1 + n; } /* 255: from before there were more than six settings */
  while (i + 5 <= u.length) { const b = { t: u[i], x: u[i + 1] - ox, y: u[i + 2], z: u[i + 3] - oz, r: u[i + 4] & 15, c: u[i + 4] >> 4 }; i += 5; if (b.t === 79 && u[i] === 255) { b.t = 256 + u[i + 1]; i += 2; } let ways = 'rots0'; if (u[i] === 251) { b.r = u[i + 1]; i += 2; ways = 'rots'; } /* a way round from before 1.76 only counts if the block had it then */ if (u[i] === 249) { b.fr = clamp(u[i + 1] || 1, 1, 2); i += 2; } if ((isLau(b.t) || T[b.t] && T[b.t].hang) && (u[i] & 15) === 7) { const l = u[i + 9] || 0; b.ms = misSpec({ k: 2, d: u[i + 1] * 10, len: u[i + 2], no: u[i + 3] & 15, tl: u[i + 3] >> 4, he: u[i + 4] & 15, inc: u[i + 4] >> 4, emp: u[i + 5] & 15, cl: u[i + 5] >> 4, fu: u[i + 6], v: u[i + 7] | u[i + 8] << 8, name: dec.decode(u.subarray(i + 10, i + 10 + l)) }); i += 10 + l; if (isLau(b.t)) b.ms = misFor(b.t, null); } else if (isLau(b.t) || T[b.t] && T[b.t].hang) { const m = { k: u[i] & 1, g: u[i] >> 1 & 3, dep: u[i] >> 4, d: u[i + 1] * 10 }, own = u[i] & 8; MPARTS.forEach((p, j) => { m[p.k] = u[i + 2 + j]; }); i += 2 + MPARTS.length; const l = u[i] || 0; m.name = dec.decode(u.subarray(i + 1, i + 1 + l)); i += 1 + l; if (own) m.len = u[i++]; b.ms = misFor(b.t, m); } if (b.t === 20) { b.cal = clamp((u[i] || 24) * 5, 10, 1000); b.ch = clamp((u[i + 1] || 100) / 100, .3, 1.5); const q = u[i + 2] || 0, nb = q >> 4; if (nb) b.nb = clamp(nb, 2, 8); i += 2; if ((q & 15) === 14) { const L = []; let n = u[i + 1] || 0; i += 2; if (n > MAGL) throw Error('This ship code is damaged'); while (n--) { const r = getShell(u, i + 1); L.push({ n: u[i], sh: r.sh }); i = r.i; } setMag(b, L); } else { const r = getShell(u, i); b.sh = r.sh; i = r.i; } } if (u[i] === 253 && (b.t === 20 || isLau(b.t))) { b.num = clamp(u[i + 1] || 1, 1, 9); i += 2; } if (u[i] === 252 && (b.t === 20 || isLau(b.t))) { b.td = tdOf([u[i + 1] * 10, u[i + 2] * 10, u[i + 3] * 50, u[i + 4] * 50]); i += 5; } if (u[i] === 250 && OPT0[b.t]) { b.opt = optOf({ t: b.t, opt: [u[i + 1], u[i + 2], u[i + 3]] }); i += 4; } if (!T[b.t] || !inGrid(b.x, b.y, b.z)) throw Error('This ship code is damaged'); if (b.r >= T[b.t][ways]) b.r = 0; if (b.c >= PAINTS.length) b.c = 0; const k = cid(b.x, b.y, b.z); if (used.has(k)) continue; used.add(k); blocks.push(b); }
  if (!blocks.length) throw Error('This ship code is empty'); return fc ? { name: name || 'Ship', blocks, fc } : { name: name || 'Ship', blocks };
}
Object.assign(IW, { ORI, RUP, WAYS, UPF, oriOf, facing, topOf, wayOf, yawPart, mirPart, ringF, fromRing, inRing, aboveRing, intoF, outF, spinAbout, onAxis, turnWant, idleWay, VERSION: '1.76', landAt, leadAt, TRACERS, fitters, lifts, pushes, cornerRot, cornerSides, PIPEMW, FUNMW, STEAM, HUB, faceDir, autoShaft, deckIn, keepDeck, turnAbout, gunLimit, mounts, arcOf, swingTo, OPT0, optOf, leaveOf, turnsOnly, NCELL, GX, GRIDY: GY, LONG, LONGW, LENMAX, MOVES, sidesOf, alongOf, pieceCells, pieceOf, wholes, at, slug, radarK, defRange, defChance, workTime, tdOf, wanted, TD0, guard, gunNum, CAPJ, PULSEW, GUIDE, MPARTS, MRECIPES, misSpec, misSize, misParts, misStats, misTag, misId, findLaunchers, lasersOf, IDS: 308, misFor, UV, SHP, SHAPES3, shapeFor, lineOf, massProps, makeGrid, OPTMIN, OPTMAX, BATT, GEN, SCREW, driveOf, findShafts, MB, nbOf, needBlocks, breechShare, plain, hasShop, custom, GRAV, qmat, FC, fcOf, fcId, MAGL, MAGN, magOf, setMag, magId, magTag, BODIES, RSTAGES: STAGES, STNOSE, STLEN, STMAX, stackName, penAt, FUZES, EXTRAS, RECIPES, TARGETS, shellSpec, shellTag, shellId, shellDesc, shellAuto, analyse, testShot, flight, burnOf, ELEC, penFor: penOf, kidOf, turnRate, linksOf, findFlues, FLUE, HOT, PORTS, openOf, fixedPipe, meet, findEngines, STORE, TANK, valueOf, findAir, findTurrets, SENS, detectOf, typeRange, T, SHELLS, PAINTS, DIRS, WEDGES, WAVES, RING, GX, GY, GZ, OX, OZ, RHO, inGrid, cid, wedgeRot, gunStats, elevFor, rangeTable, report, looseBlocks, World, Ship, pack, unpack, clamp, wrap, blockMass });
if (typeof module !== 'undefined') module.exports = IW;
})(typeof globalThis !== 'undefined' ? globalThis : this);
