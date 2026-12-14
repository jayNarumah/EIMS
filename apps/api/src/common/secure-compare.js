"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.secureEquals = secureEquals;
exports.isDevRuntime = isDevRuntime;
const node_crypto_1 = require("node:crypto");
/** Constant-time string compare for shared secrets (length mismatch → false). */
function secureEquals(provided, expected) {
    if (!provided || !expected) {
        return false;
    }
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    if (a.length !== b.length) {
        return false;
    }
    return (0, node_crypto_1.timingSafeEqual)(a, b);
}
/** True only for local/test Node environments — never because of ALLOW_DEV_* flags. */
function isDevRuntime() {
    const nodeEnv = process.env.NODE_ENV ?? 'development';
    return nodeEnv === 'development' || nodeEnv === 'test';
}
//# sourceMappingURL=secure-compare.js.map