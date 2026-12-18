// 業務のエラー。API の層はこの status をそのまま HTTP の状態コードにする。

class ServiceError extends Error {
  constructor(message, status) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
  }
}

class ValidationError extends ServiceError {
  constructor(message) {
    super(message, 400);
  }
}

class NotFoundError extends ServiceError {
  constructor(message) {
    super(message, 404);
  }
}

class ConflictError extends ServiceError {
  constructor(message) {
    super(message, 409);
  }
}

module.exports = { ServiceError, ValidationError, NotFoundError, ConflictError };
