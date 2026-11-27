/**
 * Formats a number to an integer string if the fractional part is zero,
 * otherwise preserves decimal digits up to maxDecimals without trailing zeroes.
 *
 * e.g.
 * 50 -> "50"
 * 50.0 -> "50"
 * 50.5 -> "50.5"
 * 50.25 -> "50.25"
 */
export const formatNumberOrInteger = (val, maxDecimals = 2) => {
  if (val === undefined || val === null || val === '') return '';
  const num = parseFloat(val);
  if (isNaN(num)) return '';
  const rounded = parseFloat(num.toFixed(maxDecimals));
  return rounded % 1 === 0 ? String(Math.round(rounded)) : String(rounded);
};

/**
 * Formats currency (INR locale) displaying decimals ONLY if the number after . is not 0.
 *
 * e.g.
 * 50 -> "50"
 * 50.0 -> "50"
 * 50.5 -> "50.5"
 * 1250 -> "1,250"
 * 1250.75 -> "1,250.75"
 */
export const formatCurrency = (val, maxDecimals = 2) => {
  if (val === undefined || val === null || val === '') return '';
  const num = parseFloat(val);
  if (isNaN(num)) return '';
  if (num === 0) return '0';

  const rounded = parseFloat(num.toFixed(maxDecimals));
  const hasDecimals = rounded % 1 !== 0;

  return rounded.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: hasDecimals ? maxDecimals : 0
  });
};
