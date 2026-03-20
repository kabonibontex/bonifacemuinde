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

  const configured = window.__API_BASE_URL__ || getStorageItem('API_BASE_URL');
  if (configured) {
    if (isLocal) {
      return [
        'http://localhost:8080/api',
        'http://localhost:8081/api',
        'http://127.0.0.1:8080/api',
        'http://127.0.0.1:8081/api'
      ];
    }
    return [normalizeBaseUrl(configured)];
  }

  if (isLocal) {
    return [
      'http://localhost:8080/api',
      'http://localhost:8081/api',
      'http://127.0.0.1:8080/api',
      'http://127.0.0.1:8081/api'
    ];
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
    const attemptedUrls = [];

    for (const baseUrl of API_BASE_URLS) {
      const url = `${baseUrl}${endpoint}`;
      attemptedUrls.push(url);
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
      const attempts = attemptedUrls.length ? ` Tried: ${attemptedUrls.join(', ')}` : '';
      return Promise.reject(new Error(`Server not found. Start backend locally or set API_BASE_URL.${attempts}`));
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

const profileService = {
  getProfile: async () => {
    return await api.get('/profile');
  },
  updateProfile: async (profileData) => {
    return await api.put('/profile', profileData);
  },
  changePassword: async (passwordData) => {
    return await api.post('/profile/password', passwordData);
  }
};

function applyAvatarToElement(element, avatarBase64, fallbackText) {
  if (!element) {
    return;
  }
  const fallback = String(fallbackText || '').trim();
  if (avatarBase64) {
    element.style.backgroundImage = `url('${avatarBase64}')`;
    element.classList.add('has-image');
    element.textContent = '';
    return;
  }
  element.style.backgroundImage = '';
  element.classList.remove('has-image');
  element.textContent = fallback ? fallback.charAt(0).toUpperCase() : '';
}

function updateStoredUser(patch) {
  try {
    const user = api.getCurrentUser();
    if (!user) {
      return null;
    }
    const updated = { ...user, ...patch };
    localStorage.setItem('user', JSON.stringify(updated));
    return updated;
  } catch (error) {
    return null;
  }
}

function ensureTableEmptyState(table) {
  const tbody = table.tBodies[0];
  if (!tbody || tbody.querySelector('.table-search-empty')) {
    return;
  }

  const emptyRow = document.createElement('tr');
  emptyRow.className = 'table-search-empty';
  emptyRow.style.display = 'none';

  const cell = document.createElement('td');
  const headerRow = table.tHead && table.tHead.rows[0];
  const columnCount = headerRow ? headerRow.cells.length : 1;
  cell.colSpan = columnCount;
  cell.className = 'text-center';
  cell.textContent = 'No matching records';

  emptyRow.appendChild(cell);
  tbody.appendChild(emptyRow);
}

function filterTableRows(table, query) {
  const tbody = table.tBodies[0];
  if (!tbody) {
    return;
  }

  ensureTableEmptyState(table);

  const normalizedQuery = query.trim().toLowerCase();
  let matches = 0;

  Array.from(tbody.rows).forEach((row) => {
    if (row.classList.contains('table-search-empty')) {
      return;
    }
    const rowText = row.textContent ? row.textContent.toLowerCase() : '';
    const isMatch = !normalizedQuery || rowText.includes(normalizedQuery);
    row.style.display = isMatch ? '' : 'none';
    if (isMatch) {
      matches += 1;
    }
  });

  const emptyState = tbody.querySelector('.table-search-empty');
  if (!emptyState) {
    return;
  }

  emptyState.style.display = matches === 0 ? '' : 'none';
}

function ensureTableSearch(table) {
  if (!table || table.dataset.searchReady === 'true') {
    return;
  }

  const wrapper = table.closest('.table-responsive');
  if (!wrapper) {
    return;
  }

  const search = document.createElement('div');
  search.className = 'table-search';

  const label = document.createElement('label');
  label.className = 'table-search-label';

  const input = document.createElement('input');
  input.type = 'search';
  input.className = 'table-search-input';
  input.placeholder = 'Search this list...';
  input.setAttribute('aria-label', `Search ${table.id || 'table'}`);

  label.appendChild(input);
  search.appendChild(label);
  wrapper.insertBefore(search, table);

  table.dataset.searchReady = 'true';

  ensureTableEmptyState(table);

  const runFilter = () => filterTableRows(table, input.value || '');
  input.addEventListener('input', runFilter);

  if (tbody) {
    const observer = new MutationObserver(() => {
      runFilter();
    });
    observer.observe(tbody, { childList: true, subtree: true });
  }

  runFilter();
}

function setupTableSearch(root = document) {
  root.querySelectorAll('.table-responsive table').forEach((table) => {
    ensureTableSearch(table);
  });
}

let tableSearchObserverStarted = false;
function startTableSearchObserver() {
  if (tableSearchObserverStarted || !document.body) {
    return;
  }

  tableSearchObserverStarted = true;
  const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (!(node instanceof Element)) {
          return;
        }
        if (node.matches && node.matches('.table-responsive table')) {
          ensureTableSearch(node);
          return;
        }
        if (node.querySelectorAll) {
          node.querySelectorAll('.table-responsive table').forEach((table) => {
            ensureTableSearch(table);
          });
        }
      });
    });
  });

  observer.observe(document.body, { childList: true, subtree: true });
}

const FORM_BACK_BUTTON_STYLE_ID = 'form-back-button-styles';

function ensureFormBackStyles() {
  if (document.getElementById(FORM_BACK_BUTTON_STYLE_ID)) {
    return;
  }

  const style = document.createElement('style');
  style.id = FORM_BACK_BUTTON_STYLE_ID;
  style.textContent = `
    .has-back-button {
      position: relative;
    }

    .form-back-btn {
      position: absolute;
      top: 12px;
      right: 12px;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      border: 1px solid var(--border-color, #dee2e6);
      background: #fff;
      color: var(--dark-color, #343a40);
      font-size: 18px;
      line-height: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      box-shadow: var(--shadow, 0 2px 10px rgba(0,0,0,0.1));
      transition: transform 0.2s ease, border-color 0.2s ease, color 0.2s ease;
      z-index: 5;
    }

    .form-back-btn:hover {
      border-color: var(--danger-color, #dc3545);
      color: var(--danger-color, #dc3545);
      transform: scale(1.03);
    }

    .form-back-btn:focus {
      outline: none;
      box-shadow: 0 0 0 3px rgba(30, 60, 114, 0.15);
    }

    @media (max-width: 480px) {
      .form-back-btn {
        top: 8px;
        right: 8px;
        width: 28px;
        height: 28px;
        font-size: 16px;
      }
    }
  `;
  document.head.appendChild(style);
}

function handleFormBackClick(form) {
  const modal = form.closest('.modal');
  if (modal) {
    const close = modal.querySelector('.modal-close');
    if (close) {
      close.click();
      return;
    }
    modal.classList.remove('active');
    return;
  }

  if (window.history.length > 1) {
    window.history.back();
    return;
  }

  window.location.href = '/';
}

function ensureFormBackButton(form) {
  if (!form || form.dataset.backButtonReady === 'true') {
    return;
  }

  if (form.dataset.noBackButton === 'true' || form.hasAttribute('data-no-back-button')) {
    return;
  }

  ensureFormBackStyles();
  form.classList.add('has-back-button');

  const existing = form.querySelector('.form-back-btn');
  if (!existing) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'form-back-btn';
    button.setAttribute('aria-label', 'Back');
    button.setAttribute('title', 'Back');
    button.textContent = '×';
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      handleFormBackClick(form);
    });
    form.prepend(button);
  }

  form.dataset.backButtonReady = 'true';
}

function setupFormBackButtons(root = document) {
  root.querySelectorAll('form').forEach((form) => {
    ensureFormBackButton(form);
  });
}

let formBackObserverStarted = false;
function startFormBackObserver() {
  if (formBackObserverStarted || !document.body) {
    return;
  }

  formBackObserverStarted = true;
  const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (!(node instanceof Element)) {
          return;
        }
        if (node.matches && node.matches('form')) {
          ensureFormBackButton(node);
          return;
        }
        if (node.querySelectorAll) {
          node.querySelectorAll('form').forEach((form) => {
            ensureFormBackButton(form);
          });
        }
      });
    });
  });

  observer.observe(document.body, { childList: true, subtree: true });
}

const PASSWORD_TOGGLE_STYLE_ID = 'password-toggle-styles';

function ensurePasswordToggleStyles() {
  if (document.getElementById(PASSWORD_TOGGLE_STYLE_ID)) {
    return;
  }

  const style = document.createElement('style');
  style.id = PASSWORD_TOGGLE_STYLE_ID;
  style.textContent = `
    .password-field {
      position: relative;
      display: flex;
      align-items: center;
    }

    .password-field > input {
      padding-right: 44px;
    }

    .password-toggle-btn {
      position: absolute;
      right: 10px;
      top: 50%;
      transform: translateY(-50%);
      width: 32px;
      height: 32px;
      border: 0;
      background: transparent;
      color: var(--primary-color, #1e3c72);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
    }

    .password-toggle-btn svg {
      width: 18px;
      height: 18px;
      display: block;
      stroke: currentColor;
    }

    .password-toggle-btn:hover {
      color: var(--secondary-color, #2a5298);
    }
  `;
  document.head.appendChild(style);
}

function createEyeIcon() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7Z');

  const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  circle.setAttribute('cx', '12');
  circle.setAttribute('cy', '12');
  circle.setAttribute('r', '3');

  svg.appendChild(path);
  svg.appendChild(circle);
  return svg;
}

function ensurePasswordToggle(input) {
  if (!input || input.dataset.passwordToggleReady === 'true') {
    return;
  }

  if (input.dataset.noPasswordToggle === 'true' || input.hasAttribute('data-no-password-toggle')) {
    return;
  }

  ensurePasswordToggleStyles();

  const wrapper = document.createElement('div');
  wrapper.className = 'password-field';

  const parent = input.parentNode;
  if (!parent) {
    return;
  }

  parent.insertBefore(wrapper, input);
  wrapper.appendChild(input);

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'password-toggle-btn';
  button.setAttribute('aria-label', 'Show password');
  button.setAttribute('title', 'Show password');
  button.appendChild(createEyeIcon());

  button.addEventListener('click', () => {
    const isHidden = input.type === 'password';
    input.type = isHidden ? 'text' : 'password';
    button.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
    button.setAttribute('title', isHidden ? 'Hide password' : 'Show password');
  });

  wrapper.appendChild(button);
  input.dataset.passwordToggleReady = 'true';
}

function setupPasswordToggles(root = document) {
  root.querySelectorAll('input[type="password"]').forEach((input) => {
    ensurePasswordToggle(input);
  });
}

let passwordToggleObserverStarted = false;
function startPasswordToggleObserver() {
  if (passwordToggleObserverStarted || !document.body) {
    return;
  }

  passwordToggleObserverStarted = true;
  const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (!(node instanceof Element)) {
          return;
        }
        if (node.matches && node.matches('input[type="password"]')) {
          ensurePasswordToggle(node);
          return;
        }
        if (node.querySelectorAll) {
          node.querySelectorAll('input[type="password"]').forEach((input) => {
            ensurePasswordToggle(input);
          });
        }
      });
    });
  });

  observer.observe(document.body, { childList: true, subtree: true });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    setupTableSearch();
    startTableSearchObserver();
    setupFormBackButtons();
    startFormBackObserver();
    setupPasswordToggles();
    startPasswordToggleObserver();
  });
} else {
  setupTableSearch();
  startTableSearchObserver();
  setupFormBackButtons();
  startFormBackObserver();
  setupPasswordToggles();
  startPasswordToggleObserver();
}




