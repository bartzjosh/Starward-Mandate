<p align="center">
  <img src="docs/logo.png" alt="Starward Mandate logo" width="100" />
</p>

<h1 align="center">Starward Mandate</h1>
<p align="center"><strong>Your galaxy. Your strategy. An original space-strategy game in development.</strong></p>
<p align="center">
  <a href="https://github.com/bartzjosh/Starward-Mandate/releases"><img alt="Releases" src="https://img.shields.io/github/v/release/bartzjosh/Starward-Mandate?include_prereleases&amp;label=release"></a>
  <img alt="Alpha engine" src="https://img.shields.io/badge/status-engine%20alpha-E8AE59">
  <img alt="Node.js 22 recommended" src="https://img.shields.io/badge/Node.js-22%2B-339933">
  <img alt="Dependency free" src="https://img.shields.io/badge/engine-vanilla%20JavaScript-F7DF1E">
  <img alt="16 local tests passed in milestone 1B" src="https://img.shields.io/badge/milestone%201B-16%20local%20tests-43B9A9">
</p>

## What is Starward Mandate?

Starward Mandate is an original space strategy game in development, with a vision of exploration, economic decisions, diplomacy and competing civilizations. Its simulation is designed to remain deterministic and independent of a graphical interface or optional computer-player models.

**Current status:** the public alpha contains the locally tested Milestone 1B engine. It is not a finished playable game, synchronized server export or live account system. The interface concepts show the intended direction, not implemented multiplayer features.

## Highlights

| Feature | Current scope |
| --- | --- |
| Simulation ticks | Implemented — deterministic resource production and configurable tick interval |
| Economy | Implemented — alloys, energy and science, with per-planet storage limits |
| Construction | Implemented — reserved costs, ownership checks, capacity, FIFO progression and scout completion |
| Fleet foundation | Implemented — completed scout records in the owner's idle fleet list |
| Engine verification | Implemented — 16 local tests, including invalid orders and deterministic accelerated simulation |
| Galaxy command | Planned — map, colonies, fleet movement, research and guided onboarding |
| Rivals and trade | Planned — adjustable computer competitors, diplomacy, markets and optional asynchronous local AI |
| Online gameplay | Planned — server authority, HTTPS, account protection, moderation, status and administrative tools |

## Screenshots — design concepts

These are actual browser captures of the original **interactive offline design previews**. Fictional values illustrate the intended user experience. They are not screenshots of a running production game, connected AI competitors, or real accounts.

| Galaxy command | Round configuration |
| --- | --- |
| [![Galaxy command](docs/screenshots/galaxy-command.jpg)](docs/screenshots/galaxy-command.jpg) | [![Round configuration](docs/screenshots/round-setup.jpg)](docs/screenshots/round-setup.jpg) |
| Proposed map, colony orders, construction and exchange interface. | Proposed competitor roster, difficulty and strategy settings. |

| Simulation lab | Account creation |
| --- | --- |
| [![Simulation lab](docs/screenshots/simulation-lab.jpg)](docs/screenshots/simulation-lab.jpg) | [![Account creation](docs/screenshots/signup.jpg)](docs/screenshots/signup.jpg) |
| Simplified standalone demonstration of reproducible test rounds, not engine balance evidence. | Proposed HTTPS-first onboarding; no real account is created. |

Browse the [original screenshot files](docs/screenshots/) and [offline design previews](#documentation).

## Quick start — engine development

Requires Node.js 22 or later (recommended) with the built-in test runner. No package installation, database, model or external service is required.

```bash
git clone https://github.com/bartzjosh/Starward-Mandate.git
cd Starward-Mandate
node --check src/engine.js
npm test
```

To explore the interface concepts, open `docs/command-center.html`, `docs/design-preview.html`, or `docs/simulation-lab.html` locally in your browser. There is no playable server to start in this version.

## Architecture

```mermaid
flowchart LR
    A["Game Engine"] --> T["Deterministic ticks"]
    T --> R["Resources and storage caps"]
    T --> Q["Per-planet FIFO construction"]
    Q --> F["Completed scout / idle fleet"]
    R --> E["Engine test suite"]
    F --> E
    A -. future .-> UI["Browser command interface"]
    A -. future .-> AI["Optional computer competitors"]
```

The current engine is dependency-free. GUI, multiplayer persistence and optional AI are planned layers; normal game ticks should not depend on model inference.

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


## Documentation

| Guide | Description |
| --- | --- |
| [Changelog](CHANGELOG.md) | Milestone changes and test notes |
| [Roadmap](ROADMAP.md) | Planned features and release priorities |
| [Command center](docs/command-center.html) | Offline galaxy command concept |
| [Round setup and account concepts](docs/design-preview.html) | Offline interactive design exploration |
| [Simulation lab](docs/simulation-lab.html) | Standalone seeded mathematical demo, not a live game or LLM run |
| [Engine source](src/engine.js) | Annotated deterministic simulation and construction API |
| [Engine tests](tests/engine.test.js) | Automated local verification |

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


## Releases

- [v0.1.0-alpha.1 — Milestone 1B engine snapshot](https://github.com/bartzjosh/Starward-Mandate/releases/tag/v0.1.0-alpha.1)
- [Full changelog](CHANGELOG.md) and [development roadmap](ROADMAP.md)

## Feedback and security

Share feedback and reproducible engine issues via [GitHub Issues](https://github.com/bartzjosh/Starward-Mandate/issues). Keep private logs, accounts, credentials and deployment details out of reports. Security and load testing are planned for the future server implementation.

A license has not yet been specified; public visibility is not a grant of reuse rights.
