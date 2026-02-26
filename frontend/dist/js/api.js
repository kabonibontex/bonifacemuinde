const LAST_WORKING_API_BASE_URL_KEY = 'LAST_WORKING_API_BASE_URL';

function normalizeBaseUrl(url) {
  return String(url || '').trim().replace(/\/$/, '');
}

function getStorageItem(key) {
  try {
    return localStorage.getItem(key);
  } catch (_) {
    return null;
  }
}

function setStorageItem(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (_) {
    // Ignore storage write failures (private mode, disabled storage).
  }
}

function getApiBaseUrls() {
  const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

  // Force local-only backend when frontend runs on localhost.
  if (isLocal) {
    return ['http://localhost:8080/api', 'http://localhost:8081/api'].map(normalizeBaseUrl);
  }

  const configured = window.__API_BASE_URL__ || getStorageItem('API_BASE_URL');
  if (configured) {
    return [normalizeBaseUrl(configured)];
  }

  const defaults = [];
  const lastWorking = getStorageItem(LAST_WORKING_API_BASE_URL_KEY);

  if (lastWorking) {
    defaults.push(lastWorking);
  }

  defaults.push(`${window.location.origin}/api`);
  defaults.push('https://portlink-backend-qfmb.onrender.com/api');

  return [...new Set(defaults.map(normalizeBaseUrl).filter(Boolean))];
}

const API_BASE_URLS = getApiBaseUrls();
function isBackendUnreachable(error) {
  const message = (error && error.message ? error.message : String(error || '')).toLowerCase();
  return message.includes('failed to fetch') || message.includes('networkerror') || message.includes('load failed') || message.includes('fetch');
}

function isRetriableStatus(status) {
  return [404, 408, 429, 500, 502, 503, 504].includes(status);
}

// Create simple HTTP client using fetch
const api = {
  async request(method, endpoint, data = null) {
    const token = localStorage.getItem('token');
    const headers = {
      'Content-Type': 'application/json',
    };
    
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    
    let lastNetworkError = null;

    for (const baseUrl of API_BASE_URLS) {
      const url = `${baseUrl}${endpoint}`;
      try {
        const config = {
          method,
          headers,
        };

        if (data) {
          config.body = JSON.stringify(data);
        }

        const response = await fetch(url, config);
        const contentType = response.headers.get('content-type') || '';
        const responseData = contentType.includes('application/json')
          ? await response.json()
          : null;

        if (response.status === 401) {
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          window.location.href = '/login';
          return Promise.reject('Unauthorized');
        }

        if (!response.ok) {
          const hasMoreCandidates = API_BASE_URLS.indexOf(baseUrl) < API_BASE_URLS.length - 1;
          if (isRetriableStatus(response.status) && hasMoreCandidates) {
            continue;
          }
          const message = responseData?.message || `Request failed (${response.status})`;
          return Promise.reject(new Error(message));
        }

        setStorageItem(LAST_WORKING_API_BASE_URL_KEY, baseUrl);
        return responseData;
      } catch (error) {
        if (isBackendUnreachable(error)) {
          lastNetworkError = error;
          continue;
        }
        const message = error && error.message ? error.message : String(error || 'Request failed');
        return Promise.reject(new Error(message));
      }
    }

    if (lastNetworkError) {
      return Promise.reject(new Error('Server not found. Start backend locally or set API_BASE_URL.'));
    }

    return Promise.reject(new Error('Request failed'));
  },

  get(endpoint) {
    return this.request('GET', endpoint);
  },

  post(endpoint, data) {
    return this.request('POST', endpoint, data);
  },

  put(endpoint, data) {
    return this.request('PUT', endpoint, data);
  },

  delete(endpoint, data = null) {
    return this.request('DELETE', endpoint, data);
  },

  getCurrentUser() {
    const user = localStorage.getItem('user');
    return user ? JSON.parse(user) : null;
  },

  isAuthenticated() {
    return !!localStorage.getItem('token');
  },

  logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '/login';
  },

  login(username, password, role = null) {
    return this.post('/auth/login', { username, password, role });
  },

  register(userData) {
    return this.post('/auth/register', userData);
  }
};

// Auth service
const authService = {
  login: async (username, password, role = null) => {
    const response = await api.post('/auth/login', { username, password, role });
    if (response.success && response.data) {
      localStorage.setItem('token', response.data.token);
      localStorage.setItem('user', JSON.stringify(response.data));
    }
    return response;
  },

  register: async (userData) => {
    return await api.post('/auth/register', userData);
  },

  logout: () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '/login';
  },

  getCurrentUser: () => {
    const user = localStorage.getItem('user');
    return user ? JSON.parse(user) : null;
  },

  isAuthenticated: () => {
    return !!localStorage.getItem('token');
  }
};

// Shipment service
const shipmentService = {
  create: async (shipmentData) => {
    return await api.post('/customer/shipments', shipmentData);
  },

  getCustomerShipments: async () => {
    return await api.get('/customer/shipments');
  },

  getDriverShipments: async (driverId) => {
    return await api.get(`/driver/shipments?driverId=${driverId}`);
  },

  getShipment: async (shipmentId) => {
    return await api.get(`/shipments/${shipmentId}`);
  },

  updateStatus: async (shipmentId, status, driverId) => {
    return await api.put(`/driver/shipments/${shipmentId}/status?status=${status}&driverId=${driverId}`);
  },

  checkout: async (shipmentId, driverId) => {
    return await api.post(`/driver/shipments/${shipmentId}/checkout?driverId=${driverId}`);
  }
};

// Payment service
const paymentService = {
  initiate: async (paymentData) => {
    return await api.post('/payments/initiate', paymentData);
  },

  getByShipment: async (shipmentId) => {
    return await api.get(`/payments/shipment/${shipmentId}`);
  },

  getDriverPayments: async (driverId) => {
    return await api.get(`/driver/payments?driverId=${driverId}`);
  }
};

// Admin service
const adminService = {
  addDriver: async (driverData) => {
    return await api.post('/admin/drivers', driverData);
  },

  addTruck: async (truckData) => {
    return await api.post('/admin/trucks', truckData);
  },

  assignDriver: async (assignmentData) => {
    return await api.post('/admin/shipments/assign', assignmentData);
  },

  getDrivers: async () => {
    return await api.get('/admin/drivers');
  },

  getTrucks: async () => {
    return await api.get('/admin/trucks');
  },

  generateUnlockCode: async (shipmentId) => {
    return await api.post(`/admin/shipments/${shipmentId}/generate-code`);
  },

  confirmPayment: async (shipmentId) => {
    return await api.post(`/admin/shipments/${shipmentId}/confirm-payment`);
  }
};

// Tracking service
const trackingService = {
  updateLocation: async (shipmentId, locationData) => {
    return await api.post(`/tracking/shipments/${shipmentId}/location`, locationData);
  },

  getLocation: async (shipmentId) => {
    return await api.get(`/tracking/shipments/${shipmentId}/location`);
  }
};




