import { Request, Response, NextFunction } from 'express';
import { RateLimitInfo, ApiError } from '../types';

/**
 * Token Bucket Rate Limiter
 *
 * Each user has a bucket with a maximum capacity of tokens.
 * Each request consumes one token.
 * Tokens are refilled at a constant rate.
 */
export class RateLimiter {
  private buckets: Map<string, RateLimitInfo>;
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(maxRequests: number = 5, windowMs: number = 60000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.buckets = new Map();

    // Clean up expired entries every minute
    setInterval(() => this.cleanup(), 60000);
  }

  middleware = () => {
    return (req: Request, res: Response, next: NextFunction): void => {
      const userId = req.headers['user_id'] as string;

      if (!userId) {
        next(new ApiError(400, 'USER_ID header is required'));
        return;
      }

      if (!this.checkLimit(userId)) {
        const resetTime = this.getResetTime(userId);
        const retryAfter = Math.ceil((resetTime - Date.now()) / 1000);

        res.set({
          'X-RateLimit-Limit': this.maxRequests.toString(),
          'X-RateLimit-Remaining': '0',
          'X-RateLimit-Reset': resetTime.toString(),
          'Retry-After': retryAfter.toString(),
        });

        next(new ApiError(429, 'Rate limit exceeded. Too many requests.'));
        return;
      }

      // Add rate limit headers
      const remaining = this.getRemainingRequests(userId);
      const resetTime = this.getResetTime(userId);

      res.set({
        'X-RateLimit-Limit': this.maxRequests.toString(),
        'X-RateLimit-Remaining': remaining.toString(),
        'X-RateLimit-Reset': resetTime.toString(),
      });

      next();
    };
  };

  private checkLimit(userId: string): boolean {
    const now = Date.now();
    let userLimit = this.buckets.get(userId);

    if (!userLimit) {
      // First request from this user
      userLimit = {
        count: 1,
        resetTime: now + this.windowMs,
      };
      this.buckets.set(userId, userLimit);
      return true;
    }

    // Check if window has expired
    if (now >= userLimit.resetTime) {
      // Reset the window
      userLimit.count = 1;
      userLimit.resetTime = now + this.windowMs;
      this.buckets.set(userId, userLimit);
      return true;
    }

    // Check if under limit
    if (userLimit.count < this.maxRequests) {
      userLimit.count++;
      this.buckets.set(userId, userLimit);
      return true;
    }

    // Over limit
    return false;
  }

  private getRemainingRequests(userId: string): number {
    const userLimit = this.buckets.get(userId);
    if (!userLimit) {
      return this.maxRequests;
    }

    const now = Date.now();
    if (now >= userLimit.resetTime) {
      return this.maxRequests;
    }

    return Math.max(0, this.maxRequests - userLimit.count);
  }

  private getResetTime(userId: string): number {
    const userLimit = this.buckets.get(userId);
    if (!userLimit) {
      return Date.now() + this.windowMs;
    }
    return userLimit.resetTime;
  }

  private cleanup(): void {
    const now = Date.now();
    const toDelete: string[] = [];

    for (const [userId, info] of this.buckets.entries()) {
      // Delete entries that have expired
      if (now >= info.resetTime) {
        toDelete.push(userId);
      }
    }

    toDelete.forEach(userId => this.buckets.delete(userId));

    if (toDelete.length > 0 && process.env.NODE_ENV !== 'test') {
      console.log(`Cleaned up ${toDelete.length} expired rate limit entries`);
    }
  }

  // For testing
  reset(): void {
    this.buckets.clear();
  }

  getStats() {
    return {
      totalUsers: this.buckets.size,
      maxRequests: this.maxRequests,
      windowMs: this.windowMs,
    };
  }
}
