// src/engine.js
// All construction rules are deterministic game data, independent of UI and
// wall-clock time. The initial scout values are intentionally small for the
// first playable prototype; a later economy milestone can rebalance them.
export const CONSTRUCTION_CATALOG = Object.freeze({
  scout: Object.freeze({
    cost: Object.freeze({ alloys: 6, energy: 4, science: 2 }),
    buildTicks: 3,
  }),
});
export const CONSTRUCTION_QUEUE_CAPACITY = 4; // Includes the active order.

// Internal construction state belongs to each planet. Keeping it out of the
// public resource object prevents a UI from accidentally editing queue timing
// or adding completed units. A later persistence layer can use explicit
// snapshot/hydration APIs rather than serializing these internal objects.
const constructionState = new WeakMap();

function isResourceAmount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function resourceEntries(amounts) {
  if (!amounts || typeof amounts !== 'object' || Array.isArray(amounts)) {
    throw new TypeError('Resource amounts must be an object');
  }
  const entries = Object.entries(amounts);
  for (const [key, value] of entries) {
    if (!key || ['__proto__', 'constructor', 'prototype'].includes(key) ||
        !isResourceAmount(value)) {
      throw new RangeError('Resources must be nonnegative safe integers');
    }
  }
  return entries;
}

function balanceFor(planet, resource) {
  // An omitted resource has a balance of zero. Never use inherited properties
  // as resources, and never coerce strings, Infinity or NaN to currency.
  return Object.hasOwn(planet.resources, resource) ? planet.resources[resource] : 0;
}

export class Planet {
  constructor(name, resources = {}) {
    resourceEntries(resources);
    this.name = name;
    this.resources = { ...resources }; // { alloys:0, energy:0, science:0 }
    this.storageLimit = 1000;
    constructionState.set(this, { owner: null, queue: [], completed: { scout: 0 } });
  }

  get constructionQueue() {
    // The UI can inspect progress, but editing a returned snapshot must not
    // alter an actual order or bypass payment and construction rules.
    return constructionState.get(this).queue.map(order => ({ ...order }));
  }

  get completedConstruction() {
    return { ...constructionState.get(this).completed };
  }

  produce(amounts) {
    // Validate the complete production request before writing any balance.
    // Resources are integer units; consumption will use explicit transactions
    // rather than negative production when the economy is expanded.
    if (!isResourceAmount(this.storageLimit)) {
      throw new RangeError('Storage limit must be a nonnegative safe integer');
    }
    const updates = resourceEntries(amounts).map(([k, v]) => {
      const current = balanceFor(this, k);
      if (!isResourceAmount(current)) {
        throw new RangeError('Invalid existing resource balance');
      }
      return [k, Math.min(current + v, this.storageLimit)];
    });
    for (const [k, value] of updates) this.resources[k] = value;
  }
}

export class Player {
  constructor(name) {
    this.name = name;
    this.planets = [];
    this.fleets = [];
  }

  addPlanet(planet) {
    // Each planet may belong to only one player, and duplicate registration
    // must not multiply production or advance its queue twice per tick.
    const state = constructionState.get(planet);
    if (!state || state.owner !== null || this.planets.includes(planet)) return false;
    state.owner = this;
    this.planets.push(planet);
    return true;
  }
}

export class GameEngine {
  #nextConstructionId = 1;

  constructor(tickIntervals = [10,30,60,300]) {
    this.players = [];
    this.tickInterval = tickIntervals[0]; // seconds
    this.tickCount = 0;
  }

  addPlayer(player) {
    if (!(player instanceof Player) || this.players.includes(player)) return false;
    this.players.push(player);
    return true;
  }

  setTickInterval(seconds) {
    this.tickInterval = seconds;
  }

  queueConstruction(player, planet, type = 'scout') {
    // Accept only registered players, their own planets, and catalogued
    // construction types. Return a machine-readable failure reason for the
    // future UI/AI so neither has to guess whether payment occurred.
    if (!(player instanceof Player) || !this.players.includes(player)) {
      return { ok: false, reason: 'invalid_player' };
    }
    const state = constructionState.get(planet);
    if (!state || state.owner !== player || !player.planets.includes(planet)) {
      return { ok: false, reason: 'invalid_planet' };
    }
    if (typeof type !== 'string' || !Object.hasOwn(CONSTRUCTION_CATALOG, type)) {
      return { ok: false, reason: 'unknown_construction' };
    }
    if (state.queue.length >= CONSTRUCTION_QUEUE_CAPACITY) {
      return { ok: false, reason: 'queue_full' };
    }

    const recipe = CONSTRUCTION_CATALOG[type];
    // Validate EVERY required balance before deducting ANY resource. Missing
    // resources count as zero; a failed request changes nothing, including IDs.
    const balances = Object.entries(recipe.cost).map(([resource, cost]) =>
      [resource, cost, balanceFor(planet, resource)]);
    if (balances.some(([, , balance]) => !isResourceAmount(balance))) {
      return { ok: false, reason: 'invalid_balance' };
    }
    if (balances.some(([, cost, balance]) => balance < cost)) {
      return { ok: false, reason: 'insufficient_resources' };
    }
    if (!Number.isSafeInteger(this.#nextConstructionId)) {
      return { ok: false, reason: 'construction_id_exhausted' };
    }

    for (const [resource, cost, balance] of balances) {
      planet.resources[resource] = balance - cost;
    }
    const order = {
      id: this.#nextConstructionId++,
      type,
      totalTicks: recipe.buildTicks,
      remainingTicks: recipe.buildTicks,
    };
    state.queue.push(order);
    return { ok: true, order: { ...order } };
  }

  tick() {
    // Every registered planet produces resources and advances its own queue
    // once per tick. Only the head works: later orders wait until the next tick
    // after completion. Different planets build concurrently.
    const processed = new Set();
    for (const player of this.players) {
      for (const planet of player.planets) {
        const state = constructionState.get(planet);
        if (!state || state.owner !== player || processed.has(planet)) continue;
        processed.add(planet);
        planet.produce({ alloys:1, energy:1, science:1 });

        const order = state.queue[0];
        if (!order) continue;
        order.remainingTicks -= 1;
        if (order.remainingTicks === 0) {
          state.queue.shift();
          state.completed[order.type] = (state.completed[order.type] ?? 0) + 1;

          // Payment happened at admission, so completion must never deduct
          // again. This idle scout is ready for the future exploration API.
          // The order identifier makes fleet creation stable and unique within
          // the engine, without timestamps, random numbers or global counters.
          player.fleets.push({
            id: `fleet-${order.id}`,
            type: order.type,
            originPlanet: planet.name,
            status: 'idle',
          });
        }
      }
    }
    this.tickCount++;
  }
}

export default GameEngine;
