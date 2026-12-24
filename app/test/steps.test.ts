import assert from "node:assert/strict";
import { test } from "node:test";
import { STEPS, after } from "../src/lib/steps.ts";

const HERE = Object.fromEntries(STEPS.map((step, i) => [`${step.phone} ${step.until}`, i]));

test("goes through the story one step at a time", () => {
  assert.equal(Object.keys(HERE).length, STEPS.length, "no two steps end with the same thing");
  assert.equal(
    STEPS.reduce((at, { phone, until }) => after(at, phone, until), 0),
    STEPS.length,
  );
});

test("counts what people did ahead of time, and nothing twice", () => {
  const paid = after(0, "new", "paid-with-google");
  assert.equal(paid, HERE["new paid-with-google"] + 1);
  assert.equal(after(paid, "old", "opened"), paid);
  assert.equal(after(paid, "new", "alarm"), paid);
});

test("lets the new phone ask again when somebody said no too early", () => {
  const waiting = HERE["new came-in"];
  assert.equal(after(waiting, "old", "said-no"), waiting);
  assert.equal(after(waiting, "new", "refused"), HERE["new asked"]);
  // At the end it is the thief who hears no, and that is how the story should go.
  const last = HERE["new said-no"];
  assert.equal(after(last, "old", "refused"), last);
  assert.equal(after(last, "new", "said-no"), STEPS.length);
});
