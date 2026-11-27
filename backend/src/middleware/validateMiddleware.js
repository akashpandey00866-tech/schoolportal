function validateBody(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return res.status(400).json({
        success: false,
        message: firstIssue ? `${firstIssue.path.join('.') || 'body'}: ${firstIssue.message}` : 'Validation failed.',
        errorCode: 'VALIDATION_ERROR',
      });
    }
    req.body = parsed.data;
    return next();
  };
}

module.exports = { validateBody };
