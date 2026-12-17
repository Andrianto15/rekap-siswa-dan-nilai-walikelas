import nextConfig, { buildSecurityHeaders } from '../next.config';

describe('next.config.ts security headers', () => {
  it('defines all required HTTP security headers for /(.*)', async () => {
    expect(typeof nextConfig.headers).toBe('function');
    const rules = await nextConfig.headers!();
    expect(rules).toHaveLength(1);
    expect(rules[0].source).toBe('/(.*)');

    const headers = buildSecurityHeaders();
    const map = new Map(headers.map((h) => [h.key, h.value]));

    expect(map.get('X-Frame-Options')).toBe('DENY');
    expect(map.get('X-Content-Type-Options')).toBe('nosniff');
    expect(map.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(map.get('Permissions-Policy')).toContain('camera=(self)');
    expect(map.get('Strict-Transport-Security')).toContain('max-age=63072000');

    const csp = map.get('Content-Security-Policy') || '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain('https://*.supabase.co');
  });
});
