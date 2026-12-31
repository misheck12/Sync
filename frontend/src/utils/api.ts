import axios from 'axios';

const AUTH_ERROR_MESSAGES = new Set(['Access token required', 'Invalid or expired token']);

const DEFAULT_TENANT_SLUG = 'lyangend';

export const isDomainRoutedPortal = () => {
  const host = window.location.hostname.toLowerCase();
  const sharedHosts = ((import.meta.env.VITE_TENANT_DOMAIN_SHARED_HOSTS || '') as string)
    .split(',').map(value => value.trim().toLowerCase());
  return import.meta.env.VITE_TENANT_DOMAIN_ROUTING_ENABLED === 'true'
    && host !== 'localhost' && host !== '127.0.0.1' && !sharedHosts.includes(host);
};

const api = axios.create({
  baseURL: '/api/v1',
  headers: {
    'Content-Type': 'application/json',
  },
});

const getTenantSlug = () => {
  const host = window.location.hostname.toLowerCase();
  if (host.endsWith('.syncsos.com')) {
    const subdomain = host.split('.')[0];
    if (subdomain && !['www', 'api', 'ops'].includes(subdomain)) return subdomain;
  }

  const storedSlug = localStorage.getItem('tenantSlug');
  if (storedSlug && storedSlug.trim()) return storedSlug.trim();

  const subdomain = host.includes('.') ? host.split('.')[0] : '';
  if (subdomain && !['www', 'localhost', '127'].includes(subdomain)) {
    return subdomain;
  }

  return DEFAULT_TENANT_SLUG;
};

// Add a request interceptor to add the auth token to every request
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    const isPlatformRoute = typeof config.url === 'string' && config.url.startsWith('/platform');
    const tenantSlug = isPlatformRoute || isDomainRoutedPortal() ? '' : getTenantSlug();
    if (tenantSlug) {
      config.headers['X-Tenant-Slug'] = tenantSlug;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const message = error.response?.data?.error || error.response?.data?.message;

    if (status === 401 || (status === 403 && AUTH_ERROR_MESSAGES.has(message))) {
      window.dispatchEvent(new CustomEvent('app:auth-invalid', {
        detail: { status, message },
      }));
    }

    return Promise.reject(error);
  }
);

export default api;
