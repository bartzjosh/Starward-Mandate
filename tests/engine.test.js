import { test } from 'node:test';
import assert from 'assert';
import GameEngine, { Player, Planet } from '../src/engine.js';

test('GameEngine produces resources each tick', () => {
  const engine = new GameEngine();
  const player = new Player('Test');
  const planet = new Planet('Earth');
  player.addPlanet(planet);
  engine.addPlayer(player);

  engine.tick();
  assert.deepStrictEqual(planet.resources, { alloys:1, energy:1, science:1 });
  engine.tick();
  assert.deepStrictEqual(planet.resources, { alloys:2, energy:2, science:2 });
});

test('GameEngine respects storage limit', () => {
  const engine = new GameEngine();
  const player = new Player('Test');
  const planet = new Planet('Earth', { alloys:999, energy:999, science:999 });
  player.addPlanet(planet);
  engine.addPlayer(player);
  engine.tick();
  assert.deepStrictEqual(planet.resources, { alloys:1000, energy:1000, science:1000 });
});

// Milestone 1B tests use the public engine API, never internal queue state.
import {
  CONSTRUCTION_CATALOG,
  CONSTRUCTION_QUEUE_CAPACITY,
} from '../src/engine.js';

const recipe = CONSTRUCTION_CATALOG.scout;
const funded = (n = 1) => Object.fromEntries(
  Object.entries(recipe.cost).map(([resource, cost]) => [resource, cost * n]),
);

function fixture(resources = funded(), name = 'Nova') {
  const engine = new GameEngine();
  const player = new Player('Test');
  const planet = new Planet(name, resources);
  player.addPlanet(planet);
  engine.addPlayer(player);
  return { engine, player, planet };
}

function advance(engine, ticks) {
  for (let i = 0; i < ticks; i++) engine.tick();
}

test('Construction reserves every resource immediately and only once', () => {
  const { engine, player, planet } = fixture();
  const result = engine.queueConstruction(player, planet, 'scout');
  assert.equal(result.ok, true);
  assert.deepStrictEqual(planet.resources, { alloys:0, energy:0, science:0 });
  assert.equal(planet.constructionQueue.length, 1);
  assert.equal(planet.constructionQueue[0].remainingTicks, recipe.buildTicks);
  assert.equal(player.fleets.length, 0);
  advance(engine, recipe.buildTicks);
  // Each tick produces one of each resource. Completion charges nothing more.
  assert.deepStrictEqual(planet.resources,
    { alloys:recipe.buildTicks, energy:recipe.buildTicks, science:recipe.buildTicks });
  assert.equal(planet.constructionQueue.length, 0);
  assert.equal(planet.completedConstruction.scout, 1);
  assert.deepStrictEqual(player.fleets, [
    { id:'fleet-1', type:'scout', originPlanet:'Nova', status:'idle' },
  ]);
  advance(engine, 5);
  assert.equal(player.fleets.length, 1, 'completed orders cannot create duplicate fleets');
});

test('Insufficient resources are atomic for each required resource', () => {
  for (const resource of Object.keys(recipe.cost)) {
    const resources = funded();
    resources[resource]--;
    const { engine, player, planet } = fixture(resources);
    assert.deepStrictEqual(engine.queueConstruction(player, planet),
      { ok:false, reason:'insufficient_resources' });
    assert.deepStrictEqual(planet.resources, resources);
    assert.equal(planet.constructionQueue.length, 0);
    assert.equal(player.fleets.length, 0);
    assert.equal(planet.completedConstruction.scout, 0);
  }
});

test('Missing balances count as zero and cannot create negative resources', () => {
  const { engine, player, planet } = fixture({});
  assert.equal(engine.queueConstruction(player, planet).reason, 'insufficient_resources');
  assert.deepStrictEqual(planet.resources, {});
  assert.equal(planet.constructionQueue.length, 0);
});

test('Invalid construction type cannot charge or enqueue', () => {
  const { engine, player, planet } = fixture();
  for (const invalid of ['unknown', '', 'toString', '__proto__', 'constructor', null, 42, {}]) {
    assert.equal(engine.queueConstruction(player, planet, invalid).reason, 'unknown_construction');
  }
  assert.deepStrictEqual(planet.resources, funded());
  assert.equal(planet.constructionQueue.length, 0);
  assert.equal(engine.queueConstruction(player, planet).order.id, 1,
    'rejected orders must not consume identifiers');
});

test('Construction rejects unregistered players and other players’ planets', () => {
  const { engine, player, planet } = fixture();
  const outsider = new Player('Outsider');
  const outsiderPlanet = new Planet('Other colony', funded());
  outsider.addPlanet(outsiderPlanet);
  assert.equal(engine.queueConstruction(outsider, outsiderPlanet).reason, 'invalid_player');
  engine.addPlayer(outsider);
  assert.equal(engine.queueConstruction(player, outsiderPlanet).reason, 'invalid_planet');
  assert.equal(engine.queueConstruction(outsider, planet).reason, 'invalid_planet');
  assert.equal(engine.queueConstruction(player, null).reason, 'invalid_planet');
  assert.deepStrictEqual(planet.resources, funded());
  assert.deepStrictEqual(outsiderPlanet.resources, funded());
});

test('Capacity includes the active order; a full queue charges nothing', () => {
  const { engine, player, planet } = fixture(funded(CONSTRUCTION_QUEUE_CAPACITY + 2));
  for (let i = 0; i < CONSTRUCTION_QUEUE_CAPACITY; i++) {
    assert.equal(engine.queueConstruction(player, planet).ok, true);
  }
  const before = { ...planet.resources };
  assert.equal(engine.queueConstruction(player, planet).reason, 'queue_full');
  assert.deepStrictEqual(planet.resources, before);
  assert.equal(planet.constructionQueue.length, CONSTRUCTION_QUEUE_CAPACITY);
  advance(engine, recipe.buildTicks);
  assert.equal(planet.constructionQueue.length, CONSTRUCTION_QUEUE_CAPACITY - 1);
  assert.equal(engine.queueConstruction(player, planet).ok, true);
  assert.equal(planet.constructionQueue.length, CONSTRUCTION_QUEUE_CAPACITY);
});

test('FIFO completion advances one order per planet per game tick', () => {
  const { engine, player, planet } = fixture(funded(2));
  engine.queueConstruction(player, planet);
  engine.queueConstruction(player, planet);
  advance(engine, recipe.buildTicks - 1);
  assert.equal(planet.constructionQueue[0].remainingTicks, 1);
  assert.equal(planet.constructionQueue[1].remainingTicks, recipe.buildTicks);
  assert.equal(player.fleets.length, 0);
  engine.tick();
  assert.equal(player.fleets.length, 1);
  assert.equal(planet.constructionQueue[0].remainingTicks, recipe.buildTicks);
  advance(engine, recipe.buildTicks - 1);
  assert.equal(player.fleets.length, 1);
  engine.tick();
  assert.deepStrictEqual(player.fleets.map(fleet => fleet.id), ['fleet-1', 'fleet-2']);
  assert.equal(planet.completedConstruction.scout, 2);
  assert.equal(engine.tickCount, recipe.buildTicks * 2);
});

test('Each planet builds concurrently and completed scouts go to its owner', () => {
  const { engine, player, planet } = fixture();
  const otherPlayer = new Player('Other');
  const otherPlanet = new Planet('Pavo', funded());
  const secondPlanet = new Planet('Lyra', funded());
  player.addPlanet(secondPlanet);
  otherPlayer.addPlanet(otherPlanet);
  engine.addPlayer(otherPlayer);
  engine.queueConstruction(player, planet);
  engine.queueConstruction(player, secondPlanet);
  engine.queueConstruction(otherPlayer, otherPlanet);
  advance(engine, recipe.buildTicks);
  assert.deepStrictEqual(player.fleets.map(f => f.originPlanet), ['Nova', 'Lyra']);
  assert.deepStrictEqual(otherPlayer.fleets.map(f => f.originPlanet), ['Pavo']);
  assert.equal(new Set([...player.fleets, ...otherPlayer.fleets].map(f => f.id)).size, 3);
});

test('Duplicate registration cannot multiply production or construction speed', () => {
  const { engine, player, planet } = fixture();
  const other = new Player('Other');
  assert.equal(player.addPlanet(planet), false);
  assert.equal(other.addPlanet(planet), false);
  assert.equal(engine.addPlayer(player), false);
  engine.queueConstruction(player, planet);
  engine.tick();
  assert.equal(planet.resources.alloys, 1);
  assert.equal(planet.constructionQueue[0].remainingTicks, recipe.buildTicks - 1);
});

test('Construction queue and completion snapshots cannot mutate internal state', () => {
  const { engine, player, planet } = fixture();
  const result = engine.queueConstruction(player, planet);
  result.order.remainingTicks = 0;
  const snapshot = planet.constructionQueue;
  snapshot[0].remainingTicks = 0;
  snapshot.pop();
  planet.completedConstruction.scout = 99;
  assert.equal(planet.constructionQueue.length, 1);
  assert.equal(planet.constructionQueue[0].remainingTicks, recipe.buildTicks);
  assert.equal(planet.completedConstruction.scout, 0);
  assert.ok(Object.isFrozen(recipe.cost));
});

test('Construction rejects invalid numerical balances without partial payment', () => {
  for (const invalid of [NaN, Infinity, -1, 1.5, '8', null]) {
    const { engine, player, planet } = fixture();
    // Simulate an invalid externally edited/save-loaded balance.
    planet.resources.science = invalid;
    assert.equal(engine.queueConstruction(player, planet).reason, 'invalid_balance');
    assert.equal(planet.resources.alloys, recipe.cost.alloys);
    assert.equal(planet.resources.energy, recipe.cost.energy);
    assert.equal(planet.constructionQueue.length, 0);
  }
});

test('Negative or non-integer production is rejected atomically', () => {
  assert.throws(() => new Planet('Bad', { alloys:-1 }), RangeError);
  const planet = new Planet('Valid', { alloys:10, energy:10 });
  assert.throws(() => planet.produce({ alloys:1, energy:-1 }), RangeError);
  assert.throws(() => planet.produce({ alloys:0.5 }), RangeError);
  assert.deepStrictEqual(planet.resources, { alloys:10, energy:10 });
});

test('Storage caps and tick interval changes remain independent of the queue', () => {
  const { engine, player, planet } = fixture({ alloys:1000, energy:1000, science:1000 });
  engine.queueConstruction(player, planet);
  engine.setTickInterval(300);
  engine.tick();
  engine.setTickInterval(10);
  advance(engine, recipe.buildTicks - 1);
  assert.equal(player.fleets.length, 1);
  assert.equal(engine.tickCount, recipe.buildTicks);
  advance(engine, 20);
  assert.deepStrictEqual(planet.resources, { alloys:1000, energy:1000, science:1000 });
});

// Seeded accelerated simulations exercise orders, resource conservation,
// queue limits, completion accounting, and repeated determinism. Each run is
// an independent in-memory engine: there are no sleeps, external calls or AI.
function simulate(seed, ticks = 400) {
  let rng = seed >>> 0;
  function next() {
    rng = (Math.imul(1664525, rng) + 1013904223) >>> 0;
    return rng;
  }

  const engine = new GameEngine();
  const records = [];
  for (let i = 0; i < 2; i++) {
    const player = new Player('P' + i);
    engine.addPlayer(player);
    for (let j = 0; j < 2; j++) {
      const initial = { alloys:80, energy:80, science:80 };
      const planet = new Planet(`P${i}-${j}`, initial);
      player.addPlanet(planet);
      records.push({ player, planet, expected:initial, accepted:0, completed:0 });
    }
  }

  for (let tick = 0; tick < ticks; tick++) {
    for (const record of records) {
      const { player, planet } = record;
      const attempts = next() % 4;
      for (let i = 0; i < attempts; i++) {
        const type = next() % 11 === 0 ? 'invalid' : 'scout';
        const before = { ...planet.resources };
        const result = engine.queueConstruction(player, planet, type);
        if (result.ok) {
          record.accepted++;
          for (const [resource, cost] of Object.entries(recipe.cost)) {
            record.expected[resource] -= cost;
          }
        } else {
          assert.deepStrictEqual(planet.resources, before);
        }
      }
    }
    engine.tick();
    for (const record of records) {
      const { planet, player } = record;
      for (const resource of Object.keys(record.expected)) {
        record.expected[resource] = Math.min(record.expected[resource] + 1, planet.storageLimit);
        assert.ok(planet.resources[resource] >= 0);
      }
      assert.deepStrictEqual(planet.resources, record.expected);
      const queue = planet.constructionQueue;
      assert.ok(queue.length <= CONSTRUCTION_QUEUE_CAPACITY);
      assert.ok(queue.every(order => order.remainingTicks > 0 && order.remainingTicks <= recipe.buildTicks));
      const completed = planet.completedConstruction.scout;
      assert.ok(completed - record.completed >= 0 && completed - record.completed <= 1);
      record.completed = completed;
      assert.equal(record.accepted, completed + queue.length);
      assert.equal(player.fleets.filter(fleet => fleet.originPlanet === planet.name).length, completed);
    }
  }
  const fleets = engine.players.flatMap(player => player.fleets);
  assert.equal(new Set(fleets.map(fleet => fleet.id)).size, fleets.length);
  return {
    ticks: engine.tickCount,
    planets: records.map(({ planet }) => ({
      resources:planet.resources,
      queue:planet.constructionQueue,
      completed:planet.completedConstruction,
    })),
    fleets,
  };
}

test('Seeded accelerated construction simulations preserve invariants and replay exactly', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const first = simulate(seed);
    assert.ok(first.fleets.length > 0);
    assert.deepStrictEqual(simulate(seed), first);
  }
});
