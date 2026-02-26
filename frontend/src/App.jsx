import { Navigate, Route, Routes } from 'react-router-dom';
import LegacyPage from './components/LegacyPage.jsx';

const PAGES = {
  home: {
    fragmentPath: '/home-content.html',
    scriptPaths: ['/js/api.js', '/js/home.js'],
    stylePaths: ['/css/home.css'],
  },
  login: {
    fragmentPath: '/fragments/login.html',
    scriptPaths: ['/js/api.js', '/js/auth.js'],
    stylePaths: ['/css/login.css'],
  },
  admin: {
    fragmentPath: '/fragments/admin.html',
    scriptPaths: ['/js/api.js', '/js/admin.js'],
    stylePaths: ['/css/style.css', '/css/admin.css'],
  },
  customer: {
    fragmentPath: '/fragments/customer.html',
    scriptPaths: ['/js/api.js', '/js/customer.js'],
    stylePaths: ['/css/style.css', '/css/customer.css'],
    externalScriptPaths: ['https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'],
    externalStylePaths: ['https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'],
  },
  driver: {
    fragmentPath: '/fragments/driver.html',
    scriptPaths: ['/js/api.js', '/js/driver.js'],
    stylePaths: ['/css/style.css', '/css/driver.css'],
    externalScriptPaths: ['https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'],
    externalStylePaths: ['https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'],
  },
};

function mapLegacyLinks(html) {
  return html.replace(
    /\b(href|action)=["'](index|login|admin|customer|driver)\.html(\?[^"']*)?["']/gi,
    (_, attr, name, query = '') => {
      const route = name === 'index' ? '/' : `/${name}`;
      return `${attr}="${route}${query}"`;
    }
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LegacyPage {...PAGES.home} transformHtml={mapLegacyLinks} />} />
      <Route path="/login" element={<LegacyPage {...PAGES.login} />} />
      <Route path="/admin" element={<LegacyPage {...PAGES.admin} />} />
      <Route path="/customer" element={<Navigate to="/customer/dashboard" replace />} />
      <Route path="/customer/dashboard" element={<LegacyPage {...PAGES.customer} />} />
      <Route path="/customer/book-shipment" element={<LegacyPage {...PAGES.customer} />} />
      <Route path="/customer/make-payment" element={<LegacyPage {...PAGES.customer} />} />
      <Route path="/customer/track-shipment" element={<LegacyPage {...PAGES.customer} />} />
      <Route path="/customer/shipment-history" element={<LegacyPage {...PAGES.customer} />} />
      <Route path="/driver" element={<LegacyPage {...PAGES.driver} />} />
      <Route path="/index.html" element={<Navigate to="/" replace />} />
      <Route path="/login.html" element={<Navigate to="/login" replace />} />
      <Route path="/admin.html" element={<Navigate to="/admin" replace />} />
      <Route path="/customer.html" element={<Navigate to="/customer/dashboard" replace />} />
      <Route path="/driver.html" element={<Navigate to="/driver" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
