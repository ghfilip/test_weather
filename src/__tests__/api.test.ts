import request from 'supertest';
import { app, weatherService, rateLimiter } from '../index';

// Mock axios for integration tests
jest.mock('axios');
import axios from 'axios';
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('Weather API Integration Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    weatherService.clearCache();
    rateLimiter.reset();
  });

  describe('GET /weather', () => {
    const mockCoordinatesResponse = {
      data: [{
        lat: '51.5074',
        lon: '-0.1278',
      }]
    };

    const mockWeatherResponse = {
      data: {
        current_weather: {
          temperature: 15.5,
          windspeed: 10.2,
          winddirection: 180,
          time: '2024-01-01T12:00:00',
          weathercode: 0
        }
      }
    };

    it('should return 400 without USER_ID header', async () => {
      const response = await request(app)
        .get('/weather?city=London');

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error.message).toContain('USER_ID');
    });

    it('should return 400 without city parameter', async () => {
      const response = await request(app)
        .get('/weather')
        .set('USER_ID', 'user-123');

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error.message).toContain('City');
    });

    it('should return weather data successfully', async () => {
      mockedAxios.get
        .mockResolvedValueOnce(mockCoordinatesResponse)
        .mockResolvedValueOnce(mockWeatherResponse);

      const response = await request(app)
        .get('/weather?city=London')
        .set('USER_ID', 'user-123');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toMatchObject({
        city: 'London',
        temperature: 15.5,
        windspeed: 10.2,
        winddirection: 180,
      });
      expect(response.headers['x-ratelimit-limit']).toBe('5');
      expect(response.headers['x-ratelimit-remaining']).toBe('4');
    });

    it('should return cached data on second request', async () => {
      mockedAxios.get
        .mockResolvedValueOnce(mockCoordinatesResponse)
        .mockResolvedValueOnce(mockWeatherResponse);

      // First request
      const response1 = await request(app)
        .get('/weather?city=London')
        .set('USER_ID', 'user-123');

      expect(response1.status).toBe(200);
      expect(response1.body.data.cached).toBe(false);

      // Second request
      const response2 = await request(app)
        .get('/weather?city=London')
        .set('USER_ID', 'user-123');

      expect(response2.status).toBe(200);
      expect(response2.body.data.cached).toBe(true);
      expect(mockedAxios.get).toHaveBeenCalledTimes(2); // Should not call API again
    });

    it('should enforce rate limit after 5 requests', async () => {
      mockedAxios.get
        .mockResolvedValueOnce(mockCoordinatesResponse)
        .mockResolvedValueOnce(mockWeatherResponse);

      // Make 5 requests
      for (let i = 0; i < 5; i++) {
        const response = await request(app)
          .get('/weather?city=London')
          .set('USER_ID', 'user-123');

        expect(response.status).toBe(200);
      }

      // 6th request should be rate limited
      const response = await request(app)
        .get('/weather?city=London')
        .set('USER_ID', 'user-123');

      expect(response.status).toBe(429);
      expect(response.body.success).toBe(false);
      expect(response.body.error.message).toContain('Rate limit exceeded');
      expect(response.headers['retry-after']).toBeDefined();
    });

    it('should track rate limits per user independently', async () => {
      mockedAxios.get
        .mockResolvedValueOnce(mockCoordinatesResponse)
        .mockResolvedValueOnce(mockWeatherResponse)
        .mockResolvedValueOnce(mockCoordinatesResponse)
        .mockResolvedValueOnce(mockWeatherResponse);

      // User 1 makes 5 requests
      for (let i = 0; i < 5; i++) {
        await request(app)
          .get('/weather?city=London')
          .set('USER_ID', 'user-1');
      }

      // User 2 should still be able to make requests
      const response = await request(app)
        .get('/weather?city=London')
        .set('USER_ID', 'user-2');

      expect(response.status).toBe(200);
      expect(response.headers['x-ratelimit-remaining']).toBe('4');
    });

    it('should return 404 for invalid city', async () => {
      mockedAxios.get.mockReset();
      mockedAxios.get.mockResolvedValueOnce({ data: [] });

      const response = await request(app)
        .get('/weather?city=NonExistentCityXYZ999')
        .set('USER_ID', 'user-123');

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    it('should handle external API failures', async () => {
      mockedAxios.get.mockReset();
      mockedAxios.get.mockRejectedValueOnce({
        isAxiosError: true,
        message: 'Network Error',
        code: 'ECONNABORTED'
      });

      const response = await request(app)
        .get('/weather?city=TestCity999')
        .set('USER_ID', 'user-123');

      expect(response.status).toBe(504);
      expect(response.body.success).toBe(false);
    });
  });

  describe('GET /health', () => {
    it('should return health status', async () => {
      const response = await request(app).get('/health');

      expect(response.status).toBe(200);
      expect(response.body.status).toBe('ok');
      expect(response.body.timestamp).toBeDefined();
    });
  });

  describe('404 handling', () => {
    it('should return 404 for unknown routes', async () => {
      const response = await request(app).get('/unknown');

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
      expect(response.body.error.message).toContain('not found');
    });
  });
});
