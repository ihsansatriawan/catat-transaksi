import type { Config, TransactionStore } from "./core/types.js";

export type StartupDeps = {
  config: Config;
  store: TransactionStore;
  /** Starts the Channel adapter. Only called after the header row check passes. */
  startBot: () => Promise<void>;
};

/**
 * Reads the sheet's header row and compares it with the configured columns.
 * On mismatch it throws before the Channel adapter starts, so rows can never
 * land in the wrong columns.
 */
export async function start({ config, store, startBot }: StartupDeps): Promise<void> {
  const expected = config.sheet.columns;
  const actual = await store.readHeader();

  if (!hasSameColumns(expected, actual)) {
    throw new Error(
      `Sheet "${config.sheet.name}" header row does not match the configured columns.\n` +
        `Expected: ${expected.join(", ")}\n` +
        `Actual: ${actual.join(", ")}`,
    );
  }

  await startBot();
}

function hasSameColumns(expected: string[], actual: string[]): boolean {
  return (
    expected.length === actual.length &&
    expected.every((column, index) => column === actual[index])
  );
}
