export interface Coordinates {
  lat: number;
  lon: number;
}

export interface NominatimResponse {
  lat: string;
  lon: string;
  display_name: string;
}

export interface OpenMeteoResponse {
  current_weather: {
    temperature: number;
    windspeed: number;
    winddirection: number;
    time: string;
    weathercode: number;
  };
}

export interface WeatherData {
  city: string;
  temperature: number;
  windspeed: number;
  winddirection: number;
  cached: boolean;
  timestamp: string;
}

export interface RateLimitInfo {
  count: number;
  resetTime: number;
}

export class ApiError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public details?: any
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
