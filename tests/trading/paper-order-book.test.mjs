import test from "node:test";
import assert from "node:assert/strict";
import { PaperOrderBook } from "../../src/lib/trading/paper-order-book.mjs";

const order = (overrides = {}) => ({
  userId: "alice",
  side: "sell",
  priceTicks: "10000",
  quantityLots: "10",
  clientOrderId: "client-1",
  idempotencyKey: "idem-1",
  ...overrides,
});

test("matches crossing orders at maker price and calculates 1% fee exactly", () => {
  const book = new PaperOrderBook("LYM-USD");
  const maker = book.submitLimitOrder(order());
  assert.equal(maker.order.status, "accepted");
  const result = book.submitLimitOrder(order({
    userId: "bob", side: "buy", priceTicks: "11000",
    clientOrderId: "client-2", idempotencyKey: "idem-2",
  }));
  assert.equal(result.order.status, "filled");
  assert.equal(result.fills.length, 1);
  assert.equal(result.fills[0].priceTicks, "10000");
  assert.equal(result.fills[0].quantityLots, "10");
  assert.equal(result.fills[0].quoteNotional, "100000");
  assert.equal(result.fills[0].venueFeeAmount, "1000");
  assert.equal(result.fills[0].executionMode, "paper");
});

test("uses price priority before time priority", () => {
  const book = new PaperOrderBook("LYM-USD");
  book.submitLimitOrder(order({ priceTicks: "102", quantityLots: "2", idempotencyKey: "a", clientOrderId: "a" }));
  book.submitLimitOrder(order({ priceTicks: "100", quantityLots: "2", idempotencyKey: "b", clientOrderId: "b" }));
  const result = book.submitLimitOrder(order({
    userId: "buyer", side: "buy", priceTicks: "110", quantityLots: "2",
    idempotencyKey: "c", clientOrderId: "c",
  }));
  assert.equal(result.fills[0].priceTicks, "100");
});

test("uses FIFO at the same price", () => {
  const book = new PaperOrderBook("LYM-USD");
  book.submitLimitOrder(order({ userId: "seller-1", quantityLots: "2", idempotencyKey: "a", clientOrderId: "a" }));
  book.submitLimitOrder(order({ userId: "seller-2", quantityLots: "2", idempotencyKey: "b", clientOrderId: "b" }));
  const result = book.submitLimitOrder(order({
    userId: "buyer", side: "buy", quantityLots: "2", idempotencyKey: "c", clientOrderId: "c",
  }));
  assert.equal(result.fills[0].makerUserId, "seller-1");
});

test("prevents self-trading and does not mutate the resting order", () => {
  const book = new PaperOrderBook("LYM-USD");
  book.submitLimitOrder(order());
  const result = book.submitLimitOrder(order({
    userId: "alice", side: "buy", priceTicks: "10000",
    clientOrderId: "client-2", idempotencyKey: "idem-2",
  }));
  assert.equal(result.order.status, "rejected");
  assert.equal(result.reason, "SELF_TRADE_PREVENTED");
  assert.equal(book.getSnapshot().fills.length, 0);
});

test("is idempotent for repeated client request keys", () => {
  const book = new PaperOrderBook("LYM-USD");
  const first = book.submitLimitOrder(order());
  const second = book.submitLimitOrder(order());
  assert.deepEqual(second, first);
  assert.equal(book.getSnapshot().orders.length, 1);
});

test("partially fills and preserves remaining quantity", () => {
  const book = new PaperOrderBook("LYM-USD");
  book.submitLimitOrder(order({ quantityLots: "3" }));
  const result = book.submitLimitOrder(order({
    userId: "buyer", side: "buy", quantityLots: "5", priceTicks: "10000",
    idempotencyKey: "buy", clientOrderId: "buy",
  }));
  assert.equal(result.order.status, "partially_filled");
  assert.equal(result.order.remainingLots, "2");
});

test("FOK rejects without partial mutation when depth is insufficient", () => {
  const book = new PaperOrderBook("LYM-USD");
  book.submitLimitOrder(order({ quantityLots: "3" }));
  const result = book.submitLimitOrder(order({
    userId: "buyer", side: "buy", quantityLots: "4", priceTicks: "10000",
    timeInForce: "FOK", idempotencyKey: "fok", clientOrderId: "fok",
  }));
  assert.equal(result.order.status, "rejected");
  assert.equal(book.getSnapshot().fills.length, 0);
  assert.equal(book.getSnapshot().orders[0].remainingLots, "3");
});

test("IOC cancels unfilled remainder", () => {
  const book = new PaperOrderBook("LYM-USD");
  book.submitLimitOrder(order({ quantityLots: "2" }));
  const result = book.submitLimitOrder(order({
    userId: "buyer", side: "buy", quantityLots: "5", priceTicks: "10000",
    timeInForce: "IOC", idempotencyKey: "ioc", clientOrderId: "ioc",
  }));
  assert.equal(result.order.status, "partially_filled");
  assert.equal(result.order.remainingLots, "3");
});

test("rejects invalid decimal and zero inputs", () => {
  const book = new PaperOrderBook("LYM-USD");
  assert.throws(() => book.submitLimitOrder(order({ priceTicks: "1.25" })), /positive integer/);
  assert.throws(() => book.submitLimitOrder(order({ quantityLots: "0" })), /positive integer/);
});

test("snapshot explicitly remains paper-only", () => {
  const book = new PaperOrderBook("LYM-USD");
  assert.equal(book.getSnapshot().executionMode, "paper");
  assert.equal(book.getSnapshot().liveExecutionPossible, false);
});
