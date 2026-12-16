// Only explicit project diagnostics cross the host boundary.
export class ProjectError extends Error {
  constructor(message, code = 'PROJECT', details) {
    super(message)
    this.code = code
    if (details !== undefined) this.details = details
  }
}
