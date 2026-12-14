"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertProductionSecurityConfig = assertProductionSecurityConfig;
const secure_compare_1 = require("./secure-compare");
const DEFAULT_WORKER_SECRET = 'plentywise-dev-worker-secret';
const DEFAULT_SECRET_STORE_KEY = 'plentywise-dev-only-key';
/**
 * Fail closed outside local/dev when known-insecure defaults are still configured.
 * Call once at process start (API + worker).
 */
function assertProductionSecurityConfig() {
    if ((0, secure_compare_1.isDevRuntime)()) {
        return;
    }
    const failures = [];
    if ((process.env.ALLOW_DEV_DEFAULTS ?? '').toLowerCase() === 'true') {
        failures.push('ALLOW_DEV_DEFAULTS must not be true outside development');
    }
    if ((process.env.ALLOW_DEV_SECRET_STORE ?? '').toLowerCase() === 'true') {
        failures.push('ALLOW_DEV_SECRET_STORE must not be true outside development');
    }
    const storeKey = (process.env.SECRET_STORE_KEY ?? '').trim();
    if (!storeKey || storeKey === DEFAULT_SECRET_STORE_KEY) {
        failures.push('SECRET_STORE_KEY must be a non-default value outside development');
    }
    const workerSecret = (process.env.WORKER_SHARED_SECRET ?? '').trim();
    if (!workerSecret || workerSecret === DEFAULT_WORKER_SECRET) {
        failures.push('WORKER_SHARED_SECRET must be a non-default value outside development');
    }
    if (!(process.env.REDIS_HOST ?? '').trim()) {
        failures.push('REDIS_HOST is required outside development (auth rate limits)');
    }
    const paystackSecret = (process.env.PAYSTACK_SECRET_KEY ?? '').trim();
    if (!paystackSecret) {
        failures.push('PAYSTACK_SECRET_KEY is required outside development');
    }
    const controlPassword = (process.env.CONTROL_DB_PASSWORD ?? '').trim();
    if (!controlPassword || controlPassword === 'plentywise_dev_password') {
        failures.push('CONTROL_DB_PASSWORD must be a non-default value outside development');
    }
    if (failures.length) {
        throw new Error(`Security boot refused:\n- ${failures.join('\n- ')}`);
    }
}
//# sourceMappingURL=security-boot.js.map