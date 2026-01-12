import { WeatherService } from '../services/weatherService';
import { ApiError } from '../types';

// Mock axios
jest.mock('axios');
import axios from 'axios';
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('WeatherService', () => {
  let service: WeatherService;

  beforeEach(() => {
    service = new WeatherService(60);
    jest.clearAllMocks();
  });

  afterEach(() => {
    service.clearCache();
  });

  describe('getWeather', () => {
    it('should fetch and cache weather data successfully', async () => {
      const mockCoordinatesResponse = {
        data: [{
          lat: '51.5074',
          lon: '-0.1278',
          display_name: 'London, UK'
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

      mockedAxios.get
        .mockResolvedValueOnce(mockCoordinatesResponse)
        .mockResolvedValueOnce(mockWeatherResponse);

      const result = await service.getWeather('London');

      expect(result).toMatchObject({
        city: 'London',
        temperature: 15.5,
        windspeed: 10.2,
        winddirection: 180,
        cached: false
      });
      expect(result.timestamp).toBeDefined();
    });

    it('should return cached data on second request', async () => {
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

      mockedAxios.get
        .mockResolvedValueOnce(mockCoordinatesResponse)
        .mockResolvedValueOnce(mockWeatherResponse);

      // First request
      const result1 = await service.getWeather('London');
      expect(result1.cached).toBe(false);

      // Second request should be cached
      const result2 = await service.getWeather('London');
      expect(result2.cached).toBe(true);
      expect(mockedAxios.get).toHaveBeenCalledTimes(2); // Should not call API again
    });

    it('should throw ApiError when city is not found', async () => {
      mockedAxios.get
        .mockResolvedValueOnce({ data: [] })
        .mockResolvedValueOnce({ data: [] });

      await expect(service.getWeather('InvalidCity123456'))
        .rejects
        .toThrow(ApiError);

      try {
        await service.getWeather('InvalidCity123456');
      } catch (error) {
        expect(error).toBeInstanceOf(ApiError);
        expect((error as ApiError).statusCode).toBe(404);
      }
    });

    it('should handle network errors gracefully', async () => {
      mockedAxios.get.mockRejectedValueOnce({
        isAxiosError: true,
        message: 'Network Error',
        code: 'ECONNABORTED'
      });

      await expect(service.getWeather('London'))
        .rejects
        .toThrow(ApiError);
    });

    it('should handle timeout errors', async () => {
      mockedAxios.get.mockRejectedValueOnce({
        isAxiosError: true,
        message: 'Timeout',
        code: 'ETIMEDOUT'
      });

      await expect(service.getWeather('London'))
        .rejects
        .toThrow('City lookup service timeout');
    });

    it('should normalize city names for caching', async () => {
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

      mockedAxios.get
        .mockResolvedValueOnce(mockCoordinatesResponse)
        .mockResolvedValueOnce(mockWeatherResponse);

      await service.getWeather('London');

      // Different case and whitespace should hit cache
      const result = await service.getWeather('  LONDON  ');
      expect(result.cached).toBe(true);
    });
  });

  describe('cache management', () => {
    it('should clear cache when requested', async () => {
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

      mockedAxios.get
        .mockResolvedValueOnce(mockCoordinatesResponse)
        .mockResolvedValueOnce(mockWeatherResponse)
        .mockResolvedValueOnce(mockCoordinatesResponse)
        .mockResolvedValueOnce(mockWeatherResponse);

      await service.getWeather('London');
      service.clearCache();

      const result = await service.getWeather('London');
      expect(result.cached).toBe(false);
    });

    it('should provide cache statistics', () => {
      const stats = service.getCacheStats();
      expect(stats).toHaveProperty('hits');
      expect(stats).toHaveProperty('misses');
    });
  });
});
