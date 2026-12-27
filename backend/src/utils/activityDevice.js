// Device labels describe the browser that sent an activity event, not an
// authenticated session or a verified physical device.
function activityDevice(userAgent, clientHint, deviceHint) {
  const ua = typeof userAgent === 'string' ? userAgent : '';
  if (!ua || /bot|spider|crawler|curl|undici|node\.js/i.test(ua)) return 'unknown';
  if (/ipad|tablet/i.test(ua)) return 'tablet';
  if (/iphone|ipod|windows phone|mobile/i.test(ua)) return 'mobile';
  if (/android/i.test(ua)) return 'tablet';
  if (clientHint === '?1' || deviceHint === 'mobile') return 'mobile';
  // A desktop-style user agent on a touch device may be a phone requesting
  // a desktop site or a touchscreen laptop. It cannot be identified safely.
  if (deviceHint === 'touch') return 'unknown';
  if (/windows|macintosh|x11|linux/i.test(ua)) return 'desktop';
  return 'unknown';
}

module.exports = { activityDevice };
