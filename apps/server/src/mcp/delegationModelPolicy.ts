import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const tiers: Readonly<Record<string, RegExp>> = {
  opus: /^claude-opus(?:-([0-9]+(?:[.-][0-9]+)*))?$/,
  sonnet: /^claude-sonnet(?:-([0-9]+(?:[.-][0-9]+)*))?$/,
  haiku: /^claude-haiku(?:-([0-9]+(?:[.-][0-9]+)*))?$/,
  fable: /^claude-fable(?:-([0-9]+(?:[.-][0-9]+)*))?$/,
  astra: /^gpt-([0-9]+(?:[.-][0-9]+)*)-astra$/,
  sol: /^gpt-([0-9]+(?:[.-][0-9]+)*)-sol$/,
  neon: /^gemini-([0-9]+(?:[.-][0-9]+)*)-neon$/,
  gpt: /^gpt-([0-9]+(?:[.-][0-9]+)*)(?:-|$)/,
  gemini: /^gemini-([0-9]+(?:[.-][0-9]+)*)(?:-|$)/,
  grok: /^grok-([0-9]+(?:[.-][0-9]+)*)(?:-|$)/,
};

export async function readDelegationModelSheet() {
  const config = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  try {
    return await readFile(join(config, "t3-pstack", "models.md"), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export function delegationEntry(sheet: string, role: string, index: number) {
  const prefix = `${role}:`;
  const lines = sheet
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((line) => line.startsWith(prefix));
  if (lines.length !== 1)
    throw new Error(`Expected exactly one "${role}" entry in the model sheet.`);
  const entry = lines[0]?.slice(prefix.length).split(/[|,]/)[index]?.trim();
  if (!entry) throw new Error(`No entry ${index} for model role "${role}".`);
  if (entry === "auto" || entry === "inherit-parent") return undefined;
  const [target, ...tokens] = entry.split(/\s+/);
  const slash = target?.indexOf("/") ?? -1;
  if (!target || slash < 1 || slash === target.length - 1)
    throw new Error("Invalid model sheet target.");
  const options = tokens.map((token) => {
    const match = /^([\w-]+)=([\w.-]+)$/.exec(token);
    if (!match?.[1] || match[2] === undefined) throw new Error("Invalid model sheet option.");
    const value = match[2] === "true" ? true : match[2] === "false" ? false : match[2];
    return { id: match[1], value };
  });
  return { provider: target.slice(0, slash), model: target.slice(slash + 1), options };
}

export function selectDelegationModel(requested: string, models: readonly string[]) {
  const route = requested.slice(0, requested.lastIndexOf("/") + 1);
  const tail = requested.slice(route.length);
  const alias = tail.replace(/^claude-/, "");
  if (!Object.hasOwn(tiers, alias)) return requested;
  const pattern = tiers[alias];
  if (!pattern) return requested;
  let best: { model: string; version: number[] } | undefined;
  for (const model of models) {
    const modelRoute = model.slice(0, model.lastIndexOf("/") + 1);
    if (route && modelRoute !== route) continue;
    const match = pattern.exec(model.slice(modelRoute.length));
    if (!match) continue;
    const version = match[1]?.split(/[.-]/).map(Number) ?? [];
    const previous = best?.version ?? [];
    const difference =
      Array.from(
        { length: Math.max(version.length, previous.length) },
        (_, i) => (version[i] ?? 0) - (previous[i] ?? 0),
      ).find((part) => part !== 0) ?? 0;
    const currentIsUnprefixed = modelRoute === "";
    const bestIsUnprefixed = best !== undefined && !best.model.includes("/");
    if (
      !best ||
      (currentIsUnprefixed && !bestIsUnprefixed) ||
      (currentIsUnprefixed === bestIsUnprefixed && difference > 0)
    ) {
      best = { model, version };
    }
  }
  if (!best)
    throw new Error(
      `No catalog model matches "${requested}". Refresh the provider or select a configured fallback.`,
    );
  return best.model;
}

export function validateDelegationModelChoice(input: {
  readonly hasSheet: boolean;
  readonly modelRole?: string | undefined;
  readonly modelOverrideReason?: string | undefined;
  readonly explicitModel: boolean;
  readonly remote: boolean;
}) {
  if (input.modelRole) {
    if (!input.hasSheet) throw new Error("No t3-pstack model sheet is installed.");
    if (input.explicitModel || input.modelOverrideReason) {
      throw new Error(
        "Pass modelRole without an explicit model or override. The server resolves the role.",
      );
    }
    if (input.remote) {
      throw new Error(
        "Remote model roles are unavailable. Use an explicitly authorized model override for remote dispatch.",
      );
    }
  } else if (input.hasSheet && input.explicitModel && !input.modelOverrideReason) {
    throw new Error(
      "Use modelRole for sheet-driven dispatch. An intentional exact override requires modelOverrideReason.",
    );
  }
}
