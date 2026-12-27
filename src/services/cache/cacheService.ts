
/**
 * Centralized cache service for consistent data caching across the application
 */
import { CACHE_EXPIRATION, isStorageAvailable } from './cacheConfig';
import {
  getFromMemoryCache,
  setInMemoryCache,
  removeFromMemoryCache,
  clearMemoryCacheByPattern,
} from './memoryCache';
import {
  getFromBrowserStorage,
  setInBrowserStorage,
  removeFromBrowserStorage,
  clearBrowserStorageByPattern,
} from './browserStorage';
import { CacheOptions, CacheKeyOptions } from './types/cacheTypes';
import { debugWarn } from "@/utils/debugLogger";

// Re-export constants
export { CACHE_EXPIRATION };

/**
 * Generate a standardized cache key
 */
export const generateCacheKey = ({
  entity,
  id,
  subType,
  version = 'v1'
}: CacheKeyOptions): string => {
  const parts = [entity];

  if (subType) {
    parts.push(subType);
  }

  parts.push(id, version);

  return parts.join('_');
};

/**
 * Get an item from cache with TTL support
 */
export const getCachedItem = <T>(
  key: string,
  defaultValue: T = null as unknown as T,
  options: CacheOptions = {}
): T => {
  const { storage = 'session', ttl = CACHE_EXPIRATION.MEDIUM } = options;

  try {
    // For memory storage
    if (storage === 'memory' || !isStorageAvailable()) {
      return getFromMemoryCache<T>(key, defaultValue, ttl);
    }

    // For browser storage
    return getFromBrowserStorage<T>(key, defaultValue, storage, ttl);
  } catch (error) {
    debugWarn(`Error retrieving cached item for key ${key}:`, error);
    return defaultValue;
  }
};

/**
 * Set an item in cache with TTL
 */
export const setCachedItem = <T>(
  key: string,
  data: T,
  options: CacheOptions = {}
): void => {
  const { storage = 'session' } = options;

  try {
    // For memory storage
    if (storage === 'memory' || !isStorageAvailable()) {
      setInMemoryCache(key, data);
      return;
    }

    // For browser storage
    setInBrowserStorage(key, data, storage);
  } catch (error) {
    debugWarn(`Error setting cached item for key ${key}:`, error);
    // Fall back to memory cache
    setInMemoryCache(key, data);
  }
};

/**
 * Remove an item from cache
 */
export const removeCachedItem = (
  key: string,
  options: CacheOptions = {}
): void => {
  const { storage = 'session' } = options;

  try {
    // For memory storage
    if (storage === 'memory' || !isStorageAvailable()) {
      removeFromMemoryCache(key);
      return;
    }

    // For browser storage
    removeFromBrowserStorage(key, storage);
  } catch (error) {
    debugWarn(`Error removing cached item for key ${key}:`, error);
  }
};

/**
 * Clear all cache items matching a pattern
 */
export const clearCacheByPattern = (
  pattern: string,
  options: CacheOptions = {}
): void => {
  const { storage = 'session' } = options;

  try {
    // For memory storage
    if (storage === 'memory' || !isStorageAvailable()) {
      clearMemoryCacheByPattern(pattern);
      return;
    }

    // For browser storage
    clearBrowserStorageByPattern(pattern, storage);
  } catch (error) {
    debugWarn(`Error clearing cache by pattern ${pattern}:`, error);
  }
};

