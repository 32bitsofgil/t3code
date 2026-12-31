import assert from "node:assert/strict";
import { test } from "vitest";

import {
  delegationEntry,
  selectDelegationModel,
  validateDelegationModelChoice,
} from "./delegationModelPolicy.ts";

test("sheet aliases resolve to the newest version within their tier and exact pins survive", () => {
  const models = ["claude-sonnet-7-0", "claude-opus-5-5", "claude-opus-5-6", "claude-opus-5-10"];
  const entry = delegationEntry(
    "feature, refactoring: claudeAgent/opus effort=high | codex/sol reasoningEffort=high",
    "feature, refactoring",
    0,
  );
  assert.equal(entry?.provider, "claudeAgent");
  assert.deepEqual(entry?.options, [{ id: "effort", value: "high" }]);
  assert.equal(selectDelegationModel(entry?.model ?? "", models), "claude-opus-5-10");
  assert.equal(selectDelegationModel("claude-opus-5-5", models), "claude-opus-5-5");
  assert.equal(selectDelegationModel("sol", ["gpt-6.3-astra", "gpt-6.2-sol"]), "gpt-6.2-sol");
});

test("a configured role rejects an explicit stale model and direct pins need an override", () => {
  const choice = { hasSheet: true, explicitModel: true, remote: false };
  assert.throws(
    () => validateDelegationModelChoice({ ...choice, modelRole: "feature, refactoring" }),
    /without an explicit model/,
  );
  assert.throws(() => validateDelegationModelChoice(choice), /requires modelOverrideReason/);
  assert.doesNotThrow(() =>
    validateDelegationModelChoice({
      ...choice,
      modelOverrideReason: "User requested an exact pin",
    }),
  );
  assert.doesNotThrow(() => validateDelegationModelChoice({ ...choice, hasSheet: false }));
});
