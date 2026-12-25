export declare const DEFAULT_FALLBACK_RANGE: number;

export declare function isPortAvailable(port: number): Promise<boolean>;

export declare function findAvailablePort(
  preferredPort?: number,
  maxFallbackSteps?: number
): Promise<number>;

export interface FormattedStartupError {
  title: string;
  message: string;
  detail: string;
  technicalDetails: string;
}

export declare function formatStartupError(
  err: unknown,
  meta?: {
    appVersion?: string;
    platform?: string;
    arch?: string;
  }
): FormattedStartupError;
