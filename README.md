# Starward Mandate — Milestone 1B

Original, deterministic vanilla-JavaScript space strategy engine. This initial public development snapshot contains the locally tested
Milestone 1B engine. It is not a synchronized export of a running server
or a finished playable game.

## Implemented
- Players and owned planets; each tick produces one alloy, energy and science
  up to the planet's storage limit (1,000 by default).
- Configurable tick interval, separate from simulation logic.
- Deterministic per-planet construction queues with single active order, FIFO
  progression, immediate resource reservation, capacity checks, and completed
  scouts in the owning player's idle fleet list.
- An engine API suitable for a later browser UI and computer players. It does
  not use time, randomness, external services or dependencies.

## Scout construction rules (initial prototype balance)

| Construction | Alloys | Energy | Science | Build ticks |
| --- | ---: | ---: | ---: | ---: |
| Scout | 6 | 4 | 2 | 3 |

Each planet holds at most four orders, including the active one. Queuing a
scout deducts its complete cost immediately, only when every balance is valid
and sufficient and the planet belongs to a registered player. Rejected orders
change no resource, queue or order identifier. Every tick produces resources
and advances the head of each planet's queue once; the next order begins on the
following tick, not the completion tick. Other planets advance in parallel.

Construction uses game ticks rather than wall-clock seconds, so changing the
tick interval does not alter an existing order's required number of ticks.

## Using the construction API

```js
import GameEngine, { Player, Planet } from './src/engine.js';

const engine = new GameEngine();
const player = new Player('Explorer');
const colony = new Planet('Nova', { alloys: 12, energy: 8, science: 4 });
player.addPlanet(colony);
engine.addPlayer(player);

const result = engine.queueConstruction(player, colony, 'scout');
// { ok: true, order: { id: 1, type: 'scout', totalTicks: 3, remainingTicks: 3 } }
// Or { ok: false, reason: 'insufficient_resources' } (and no partial payment).

for (let i = 0; i < 3; i++) engine.tick();
console.log(colony.constructionQueue);       // []
console.log(colony.completedConstruction);   // { scout: 1 }
console.log(player.fleets[0]);
// { id: 'fleet-1', type: 'scout', originPlanet: 'Nova', status: 'idle' }
```

Use `queueConstruction` for all builds; do not manipulate ownership, resource
balances or fleet collections directly from UI controls. The queue getter
returns snapshots, so accidental UI edits cannot skip payment or fast-forward
construction. `CONSTRUCTION_CATALOG` and `CONSTRUCTION_QUEUE_CAPACITY` are
exported read-only prototype rules. Failure reasons are stable machine-readable
strings: `invalid_player`, `invalid_planet`, `unknown_construction`,
`queue_full`, `invalid_balance`, `insufficient_resources`, and
`construction_id_exhausted`. Production accepts nonnegative safe integer
resource quantities; consumption is an explicit construction transaction.

## Running tests

Requires Node.js with the built-in test runner (Node 22 or later recommended).
No package installation or external services required.

```bash
node --check src/engine.js
npm test
```

The original production and storage-limit tests are retained verbatim. The
additional tests cover reservations, insufficient and invalid resources,
ownership, capacity, FIFO, simultaneous construction, duplicate registration,
safe snapshots, tick interval changes and seeded accelerated simulations.

## Changelog

- **Milestone 1B:** Added scout admission, reservations, per-planet FIFO
  construction, deterministic fleet creation, and extensive queue tests.
  Existing resource-production behavior and the package/test runner are retained.
- **Milestone 1:** Initial player, planet, production and tick engine.

## Design previews

Open the following offline HTML files locally in a browser. They are original interactive design concepts with demonstration data, not live game screens or a production account system.

- [Command center](docs/command-center.html)
- [Account and game interface concepts](docs/design-preview.html)
- [Simulation lab concept](docs/simulation-lab.html)

## Future work

- Seeded galaxy, scout travel, discovery and colonization.
- Stable system/planet identifiers and persistence/hydration (including queues
  and the engine's next order identifier). Current origin planet names are
  display metadata; they are not yet globally unique map coordinates.
- Browser command interface and localStorage save/reset.
- Expanded economy, construction catalog, cancellation and balancing.
- Multiplayer authority, authentication and online security in later phases.

The values in this milestone are provisional design choices, not final balance.
This is the local engine foundation, not the complete playable game.

See [CHANGELOG.md](CHANGELOG.md) and [ROADMAP.md](ROADMAP.md) for public development notes.
