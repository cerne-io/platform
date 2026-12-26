/**
 * Returns the base URL to use for public form links
 * Defaults to current domain
 */
export const getPublicFormBaseUrl = (customDomain?: string | null): string => {
  if (customDomain) {
    // Ensure protocol is present
    if (customDomain.startsWith('http://') || customDomain.startsWith('https://')) {
      return customDomain;
    }
    return `https://${customDomain}`;
  }
  return window.location.origin;
};
