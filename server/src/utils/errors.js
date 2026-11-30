export class AppError extends Error {
  constructor(status, code, message, details = {}) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const errors = {
  validation: (details, message = 'Validation failed') => new AppError(400, 'VALIDATION_ERROR', message, details),
  unauthenticated: (message = 'Authentication required') => new AppError(401, 'UNAUTHENTICATED', message),
  forbidden: (message = 'You do not have permission to perform this action') => new AppError(403, 'FORBIDDEN', message),
  notFound: (message = 'Resource not found') => new AppError(404, 'NOT_FOUND', message),
  noPublishedWorkflow: () => new AppError(409, 'NO_PUBLISHED_WORKFLOW', 'No published onboarding workflow is available'),
  invalidTransition: (message = 'Stage transition not allowed', details = {}) => new AppError(409, 'INVALID_TRANSITION', message, details),
  policyNotReady: (message = 'Policy is not in a valid state for this operation') => new AppError(409, 'POLICY_NOT_READY', message),
  workflowIncomplete: (problems) => new AppError(409, 'WORKFLOW_INCOMPLETE', 'Workflow cannot be published until all problems are fixed', { problems }),
  fileTooLarge: (maxMb) => new AppError(413, 'FILE_TOO_LARGE', `File exceeds maximum size of ${maxMb} MB`),
  unsupportedFileType: (message = 'Unsupported file type') => new AppError(415, 'UNSUPPORTED_FILE_TYPE', message),
  rateLimited: () => new AppError(429, 'RATE_LIMITED', 'Too many requests, please try again later'),
  ragUnavailable: (message = 'AI service is currently unavailable') => new AppError(502, 'RAG_UNAVAILABLE', message),
};
