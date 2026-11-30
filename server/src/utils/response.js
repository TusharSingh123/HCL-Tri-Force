export const ok = (res, data, meta, status = 200) => {
  const body = { success: true, data };
  if (meta !== undefined) body.meta = meta;
  return res.status(status).json(body);
};

export const fail = (res, status, code, message, details = {}) =>
  res.status(status).json({
    success: false,
    error: { code, message, details },
  });

export const parsePagination = (query = {}, allowedSortFields = ['createdAt', 'updatedAt', 'lastActivityAt']) => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  let sort = { createdAt: -1 };
  if (typeof query.sort === 'string' && query.sort.includes(':')) {
    const [field, dir] = query.sort.split(':');
    if (allowedSortFields.includes(field)) {
      sort = { [field]: dir === 'asc' ? 1 : -1 };
    }
  }

  return { page, limit, skip, sort };
};

export const paginationMeta = (page, limit, total) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
});

export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
