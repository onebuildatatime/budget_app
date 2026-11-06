import { appLocale, systemLocale } from '../i18n';

export { appLocale };

const region = systemLocale.split('-').pop()?.toUpperCase() ?? '';

// Regions where calendars conventionally start on Sunday.
const SUNDAY_FIRST = new Set(['US', 'CA', 'MX', 'BR', 'JP', 'KR', 'TW', 'HK', 'IL', 'PH', 'IN', 'SA', 'ZA']);
export const weekStartsOnSunday = SUNDAY_FIRST.has(region);

/** The decimal separator for the current app locale ("." or ","). */
export const decimalSeparator = () => {
  try {
    return (1.5).toLocaleString(appLocale()).replace(/\d/g, '') || '.';
  } catch {
    return '.';
  }
};
