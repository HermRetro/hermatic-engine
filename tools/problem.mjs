// Only explicit project diagnostics cross the host boundary.
export class ProjectError extends Error {
  constructor(message, code = 'PROJECT') {
    super(message)
    this.code = code
  }
}
