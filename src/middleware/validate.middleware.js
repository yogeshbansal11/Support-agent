import { AppError } from '../utils/app-error.js';

function check(schema, input) {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const problems = result.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`);
  throw new AppError(400, 'invalid_input', problems.join('; '));
}

/** Checks req.body before the controller runs. Bad input gets a 400. */
export const validateBody = (schema) => (req, res, next) => {
  req.body = check(schema, req.body ?? {});
  next();
};

/** Checks the values in the URL, like :id. */
export const validateParams = (schema) => (req, res, next) => {
  check(schema, req.params);
  next();
};
