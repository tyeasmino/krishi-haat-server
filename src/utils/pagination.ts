export interface PaginationInput {
  page?: unknown;
  limit?: unknown;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasPrev: boolean;
  hasNext: boolean;
}

const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 100;

export function parsePagination(query: PaginationInput) {
  const page = Math.max(1, Number.parseInt(String(query.page ?? "1"), 10) || 1);
  const requested = Number.parseInt(String(query.limit ?? String(DEFAULT_LIMIT)), 10);
  const limit = Math.min(MAX_LIMIT, Math.max(1, requested || DEFAULT_LIMIT));
  return { page, limit, skip: (page - 1) * limit };
}

export function buildPagination(
  page: number,
  limit: number,
  total: number,
): Pagination {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    page: Math.min(page, totalPages),
    limit,
    total,
    totalPages,
    hasPrev: page > 1,
    hasNext: page < totalPages,
  };
}
