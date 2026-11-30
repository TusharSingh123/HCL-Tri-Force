import { errors } from '../utils/errors.js';

export function validate(schema, target = 'body') {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req[target]);
    if (!parsed.success) {
      return next(errors.validation(parsed.error.flatten()));
    }
    req[target] = parsed.data;
    return next();
  };
}
