import express, { Request, Response, NextFunction } from 'express';
import { WeatherService } from './services/weatherService';
import { RateLimiter } from './middleware/rateLimiter';
import { ApiError } from './types';

const app = express();
const PORT = process.env.PORT || 3000;

// Initialize services
const weatherService = new WeatherService();
const rateLimiter = new RateLimiter(5, 60000); // 5 requests per minute

// Middleware
app.use(express.json());

// Health check endpoint
app.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
  });
});

// Weather endpoint with rate limiting
app.get(
  '/weather',
  rateLimiter.middleware(),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const city = req.query.city as string;

      if (!city) {
        throw new ApiError(400, 'City query parameter is required');
      }

      if (city.trim().length === 0) {
        throw new ApiError(400, 'City must be a non-empty string');
      }

      if (city.length > 100) {
        throw new ApiError(400, 'City name must not exceed 100 characters');
      }

      const weather = await weatherService.getWeather(city);

      res.json({
        success: true,
        data: weather,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Error handling middleware
app.use((err: Error | ApiError, req: Request, res: Response, _next: NextFunction) => {
  // Log full error details server-side for debugging
  console.error('Error:', {
    name: err.name,
    message: err.message,
    stack: process.env.NODE_ENV !== 'production' ? err.stack : undefined,
    path: req.path,
    method: req.method,
  });

  if (err instanceof ApiError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        message: err.message,
        // Only include details in development mode
        ...(process.env.NODE_ENV !== 'production' && err.details && { details: err.details }),
      },
    });
    return;
  }

  // Handle unexpected errors - don't expose internal details
  res.status(500).json({
    success: false,
    error: {
      message: 'Internal server error',
    },
  });
});

// 404 handler
app.use((_req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    error: {
      message: 'Endpoint not found',
    },
  });
});

// Only start server if not in test mode
let server: ReturnType<typeof app.listen> | undefined;

if (process.env.NODE_ENV !== 'test') {
  server = app.listen(PORT, () => {
    console.log(`Weather API Proxy server running on port ${PORT}`);
    console.log(`Health check: http://localhost:${PORT}/health`);
    console.log(`Weather endpoint: http://localhost:${PORT}/weather?city=London`);
  });

  // Graceful shutdown
  process.on('SIGTERM', () => {
    console.log('SIGTERM signal received: closing HTTP server');
    server?.close(() => {
      console.log('HTTP server closed');
    });
  });
}

export { app, weatherService, rateLimiter, server };
