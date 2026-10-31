/**
 * Default relation selection map for SDK-only fallback mode.
 * Application-specific relation selections belong in each project's `apito-type.yml`
 * and are resolved by the standalone `apito types` CLI.
 */
export const boundedRelationSelections: Readonly<
  Record<string, Readonly<Record<string, string>>>
> = {};
