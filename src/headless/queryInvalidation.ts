import type { Query } from "@tanstack/react-query";

/** React Query key prefix for institute/tenant bootstrap (see TenantContext). */
export const APITO_TENANT_QUERY_KEY = "tenant";

type InvalidateClient = {
  invalidateQueries: (filters?: {
    predicate?: (query: Query) => boolean;
    queryKey?: unknown[];
  }) => Promise<void>;
};

export function isApitoTenantQuery(query: Query): boolean {
  return query.queryKey[0] === APITO_TENANT_QUERY_KEY;
}

/** Invalidate list/form queries but keep tenant bootstrap cached. */
export function invalidateApitoDataQueries(queryClient: InvalidateClient): Promise<void> {
  return queryClient.invalidateQueries({
    predicate: (query) => !isApitoTenantQuery(query),
  });
}

function toSnakeResource(resource: string): string {
  return resource
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[\s-]+/g, "_")
    .toLowerCase();
}

function toCamelResource(snake: string): string {
  return snake.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}

function toPascalResource(snake: string): string {
  const camel = toCamelResource(snake);
  return camel ? camel[0].toUpperCase() + camel.slice(1) : "";
}

export function queryMatchesMutatedResource(query: Query, resource?: string): boolean {
  const raw = resource?.trim();
  if (!raw) {
    return !isApitoTenantQuery(query);
  }
  const snake = toSnakeResource(raw);
  if (isApitoTenantQuery(query)) {
    return snake === "tenant";
  }
  const camel = toCamelResource(snake);
  const pascal = toPascalResource(snake);
  const getPrefix = pascal ? `Get${pascal}` : "";

  for (const part of query.queryKey) {
    if (typeof part !== "string") continue;
    if (part === snake || part === camel || part === raw) {
      return true;
    }
    if (
      getPrefix &&
      (part === getPrefix ||
        part === `${getPrefix}List` ||
        part === `${getPrefix}Count` ||
        part === `${getPrefix}ListCount`)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * After a CRUD mutation: refresh queries for the mutated resource; only
 * refresh tenant bootstrap when the mutated resource is `tenant`.
 */
export function invalidateApitoQueriesAfterMutation(
  queryClient: InvalidateClient,
  resource?: string,
): Promise<void> {
  return queryClient.invalidateQueries({
    predicate: (query) => queryMatchesMutatedResource(query, resource),
  });
}
