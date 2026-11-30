/**
 * Token bucket: smooths REST calls to `perMinute` for backfill and gap repair.
 * The bucket starts full, refills continuously and never bursts more than one
 * minute worth of calls.
 */
export class RateLimiter {
    private tokens: number;
    private updatedAt: number;

    constructor(private readonly perMinute: number) {
        this.tokens = perMinute;
        this.updatedAt = Date.now();
    }

    async acquire(): Promise<void> {
        for (;;) {
            const now = Date.now();
            const elapsedMinutes = (now - this.updatedAt) / 60_000;
            this.tokens = Math.min(this.perMinute, this.tokens + elapsedMinutes * this.perMinute);
            this.updatedAt = now;

            if (this.tokens >= 1) {
                this.tokens -= 1;
                return;
            }
            const waitMs = Math.ceil(((1 - this.tokens) / this.perMinute) * 60_000);
            await new Promise((resolve) => setTimeout(resolve, Math.max(25, waitMs)));
        }
    }
}
