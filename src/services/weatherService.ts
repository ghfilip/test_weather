import axios, { AxiosError } from 'axios';
import NodeCache from 'node-cache';
import {
  Coordinates,
  NominatimResponse,
  OpenMeteoResponse,
  WeatherData,
  ApiError,
} from '../types';

export class WeatherService {
  private cache: NodeCache;
  private CACHE_TTL: number; // 1 minute in seconds
  private readonly NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
  private readonly OPENMETEO_URL = 'https://api.open-meteo.com/v1/forecast';

  constructor(cacheTTL: number = 60) {
    this.CACHE_TTL = cacheTTL;
    this.cache = new NodeCache({
      stdTTL: this.CACHE_TTL,
      checkperiod: this.CACHE_TTL * 0.2,
      useClones: false,
    });
  }

  async getWeather(city: string): Promise<WeatherData> {
    const cacheKey = this.getCacheKey(city);

    // Check cache first
    const cachedData = this.cache.get<WeatherData>(cacheKey);
    if (cachedData) {
      console.log(`Cache HIT for city: ${city}`);
      return {
        ...cachedData,
        cached: true,
      };
    }

    console.log(`Cache MISS for city: ${city}`);

    try {
      // Fetch coordinates from Nominatim
      const coordinates = await this.getCityCoordinates(city);

      // Fetch weather from Open-Meteo
      const weather = await this.fetchWeatherData(coordinates);

      const weatherData: WeatherData = {
        city,
        temperature: weather.temperature,
        windspeed: weather.windspeed,
        winddirection: weather.winddirection,
        cached: false,
        timestamp: new Date().toISOString(),
      };

      // Store in cache
      this.cache.set(cacheKey, weatherData);

      return weatherData;
    } catch (error) {
      // ApiError instances should be thrown as-is
      if (error instanceof ApiError) {
        throw error;
      }

      // Check if it's an axios error (either real or mocked in tests)
      const isAxiosErr = axios.isAxiosError(error) || (error && typeof error === 'object' && 'isAxiosError' in error);

      // Log detailed error for debugging but don't expose to client
      if (isAxiosErr) {
        const axiosError = error as any;
        console.error('Weather fetch error:', {
          message: axiosError.message,
          code: axiosError.code,
          url: axiosError.config?.url,
        });
        throw new ApiError(502, 'Failed to fetch weather data');
      }

      // Log any other unexpected errors
      console.error('Unexpected error in getWeather:', error);
      throw new ApiError(500, 'Failed to fetch weather data');
    }
  }

  private async getCityCoordinates(city: string): Promise<Coordinates> {
    try {
      const response = await axios.get<NominatimResponse[]>(this.NOMINATIM_URL, {
        params: {
          q: city,
          format: 'json',
          limit: 1,
        },
        headers: {
          'User-Agent': 'WeatherProxyService/1.0',
        },
        timeout: 5000,
      });

      if (!response.data || response.data.length === 0) {
        throw new ApiError(404, `City '${city}' not found`);
      }

      const location = response.data[0];
      return {
        lat: parseFloat(location.lat),
        lon: parseFloat(location.lon),
      };
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }

      // Check if it's an axios error (either real or mocked in tests)
      const isAxiosErr = axios.isAxiosError(error) || (error && typeof error === 'object' && 'isAxiosError' in error);

      if (isAxiosErr) {
        const axiosError = error as any;
        console.error('Coordinates fetch error:', {
          message: axiosError.message,
          code: axiosError.code,
          city,
        });

        if (axiosError.code === 'ECONNABORTED' || axiosError.code === 'ETIMEDOUT') {
          throw new ApiError(504, 'City lookup service timeout');
        }
        throw new ApiError(502, 'Failed to lookup city coordinates');
      }

      // Log unexpected errors
      console.error('Unexpected error in getCityCoordinates:', error);
      throw new ApiError(500, 'Failed to lookup city coordinates');
    }
  }

  private async fetchWeatherData(coordinates: Coordinates): Promise<{
    temperature: number;
    windspeed: number;
    winddirection: number;
  }> {
    try {
      const response = await axios.get<OpenMeteoResponse>(this.OPENMETEO_URL, {
        params: {
          latitude: coordinates.lat,
          longitude: coordinates.lon,
          current_weather: true,
        },
        timeout: 5000,
      });

      if (!response.data || !response.data.current_weather) {
        throw new ApiError(500, 'Invalid weather data received');
      }

      const weather = response.data.current_weather;
      return {
        temperature: weather.temperature,
        windspeed: weather.windspeed,
        winddirection: weather.winddirection,
      };
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }

      // Check if it's an axios error (either real or mocked in tests)
      const isAxiosErr = axios.isAxiosError(error) || (error && typeof error === 'object' && 'isAxiosError' in error);

      if (isAxiosErr) {
        const axiosError = error as any;
        console.error('Weather data fetch error:', {
          message: axiosError.message,
          code: axiosError.code,
          coordinates,
        });

        if (axiosError.code === 'ECONNABORTED' || axiosError.code === 'ETIMEDOUT') {
          throw new ApiError(504, 'Weather service timeout');
        }
        throw new ApiError(502, 'Failed to fetch weather data');
      }

      // Log unexpected errors
      console.error('Unexpected error in fetchWeatherData:', error);
      throw new ApiError(500, 'Failed to fetch weather data');
    }
  }

  private getCacheKey(city: string): string {
    return `weather:${city.toLowerCase().trim()}`;
  }

  // For testing purposes
  clearCache(): void {
    this.cache.flushAll();
  }

  getCacheStats() {
    return this.cache.getStats();
  }
}
