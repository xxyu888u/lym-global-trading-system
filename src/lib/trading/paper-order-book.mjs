/**
 * Deterministic in-memory continuous limit order book.
 *
 * PAPER ONLY: no database, wallet, custody, payment rail, or live venue access.
 * All price/quantity values are positive integer strings in caller-defined
 * fixed-point units. Fee is computed once per fill at 100 bps; the caller must
 * separately configure the fee payer before any real-money settlement exists.
 */

/** @typedef {"buy"|"sell"} Side */
/** @typedef {"GTC"|"IOC"|"FOK"} TimeInForce */

const RATE_BPS = 100n;
const BPS_DENOMINATOR = 10_000n;

function positiveIntegerString(value, field) {
  if (typeof value !== "string" || !/^[1-9][0-9]*$/.test(value)) {
    throw new TypeError(field + " must be a positive integer string");
  }
  return BigInt(value);
}

function clone(value) {
  return structuredClone(value);
}

export class PaperOrderBook {
  #orders = new Map();
  #idempotency = new Map();
  #sequence = 0;
  #fills = [];
  #instrument;

  constructor(instrument) {
    if (typeof instrument !== "string" || instrument.length < 1 || instrument.length > 80) {
      throw new TypeError("instrument is required");
    }
    this.#instrument = instrument;
  }

  submitLimitOrder(input) {
    if (!input || typeof input !== "object") throw new TypeError("order is required");
    const { userId, side, idempotencyKey, clientOrderId } = input;
    if (typeof userId !== "string" || !userId.trim()) throw new TypeError("userId is required");
    if (side !== "buy" && side !== "sell") throw new TypeError("side must be buy or sell");
    if (typeof idempotencyKey !== "string" || !idempotencyKey.trim()) throw new TypeError("idempotencyKey is required");
    if (typeof clientOrderId !== "string" || !clientOrderId.trim()) throw new TypeError("clientOrderId is required");

    const prior = this.#idempotency.get(idempotencyKey);
    if (prior) return clone(prior);

    const price = positiveIntegerString(input.priceTicks, "priceTicks");
    const quantity = positiveIntegerString(input.quantityLots, "quantityLots");
    const tif = input.timeInForce ?? "GTC";
    if (!["GTC", "IOC", "FOK"].includes(tif)) throw new TypeError("unsupported timeInForce");

    const order = {
      id: "paper-" + (this.#sequence + 1),
      instrument: this.#instrument,
      userId: userId.trim(),
      side,
      priceTicks: price.toString(),
      remainingLots: quantity.toString(),
      originalLots: quantity.toString(),
      clientOrderId,
      idempotencyKey,
      sequence: ++this.#sequence,
      status: "accepted",
    };

    const candidates = this.#crossingOrders(order);
    const selfTrade = candidates.find((maker) => maker.userId === order.userId);
    if (selfTrade) {
      const result = { order: { ...order, status: "rejected", remainingLots: quantity.toString() }, fills: [], reason: "SELF_TRADE_PREVENTED" };
      this.#idempotency.set(idempotencyKey, result);
      return clone(result);
    }

    const available = candidates.reduce((sum, maker) => sum + BigInt(maker.remainingLots), 0n);
    if (tif === "FOK" && available < quantity) {
      const result = { order: { ...order, status: "rejected" }, fills: [], reason: "FOK_NOT_FULLY_FILLABLE" };
      this.#idempotency.set(idempotencyKey, result);
      return clone(result);
    }

    const fills = [];
    let remaining = quantity;
    for (const maker of candidates) {
      if (remaining === 0n) break;
      const makerRemaining = BigInt(maker.remainingLots);
      const fillLots = remaining < makerRemaining ? remaining : makerRemaining;
      const notional = fillLots * BigInt(maker.priceTicks);
      const fee = (notional * RATE_BPS + BPS_DENOMINATOR - 1n) / BPS_DENOMINATOR;
      const fill = {
        fillId: "paper-fill-" + (this.#fills.length + 1),
        instrument: this.#instrument,
        makerOrderId: maker.id,
        takerOrderId: order.id,
        makerUserId: maker.userId,
        takerUserId: order.userId,
        takerSide: order.side,
        priceTicks: maker.priceTicks,
        quantityLots: fillLots.toString(),
        quoteNotional: notional.toString(),
        feeRateBps: RATE_BPS.toString(),
        venueFeeAmount: fee.toString(),
        executionMode: "paper",
      };
      fills.push(fill);
      this.#fills.push(fill);
      maker.remainingLots = (makerRemaining - fillLots).toString();
      if (maker.remainingLots === "0") maker.status = "filled";
      else maker.status = "partially_filled";
      remaining -= fillLots;
    }

    order.remainingLots = remaining.toString();
    if (remaining === 0n) order.status = "filled";
    else if (tif === "IOC" || tif === "FOK") order.status = "canceled";
    else if (remaining < quantity) order.status = "partially_filled";
    if (tif === "GTC" && (order.status === "accepted" || order.status === "partially_filled")) {
      this.#orders.set(order.id, order);
    }
    const result = { order, fills, reason: null };
    this.#idempotency.set(idempotencyKey, result);
    return clone(result);
  }

  #crossingOrders(incoming) {
    return [...this.#orders.values()]
      .filter((maker) => maker.status === "accepted" || maker.status === "partially_filled")
      .filter((maker) => maker.side !== incoming.side)
      .filter((maker) => incoming.side === "buy"
        ? BigInt(maker.priceTicks) <= BigInt(incoming.priceTicks)
        : BigInt(maker.priceTicks) >= BigInt(incoming.priceTicks))
      .sort((a, b) => {
        const ap = BigInt(a.priceTicks), bp = BigInt(b.priceTicks);
        if (ap !== bp) {
          if (incoming.side === "buy") return ap < bp ? -1 : 1;
          return ap > bp ? -1 : 1;
        }
        return a.sequence - b.sequence;
      });
  }

  getSnapshot() {
    const orders = [...this.#orders.values()].map(clone);
    return {
      executionMode: "paper",
      liveExecutionPossible: false,
      instrument: this.#instrument,
      orders,
      fills: this.#fills.map(clone),
    };
  }
}
