let homePageInitialized = false;

function initHomePage() {
    if (homePageInitialized) {
        return;
    }
    homePageInitialized = true;

    if (typeof api !== 'undefined' && api.isAuthenticated()) {
        updateNavForLoggedInUser();
    }

    fetchStatistics();
    setupMobileMenu();
    setupSmoothScroll();

    const contactForm = document.getElementById('contactForm');
    if (contactForm) {
        contactForm.addEventListener('submit', async function (e) {
            e.preventDefault();
            const payload = {
                name: document.getElementById('contactName')?.value?.trim() || '',
                email: document.getElementById('contactEmail')?.value?.trim() || '',
                message: document.getElementById('contactMessage')?.value?.trim() || ''
            };

            if (!payload.name || !payload.email || !payload.message) {
                showToast('Please fill in all fields.', 'error');
                return;
            }

            try {
                await api.post('/public/contact', payload);
                showToast('Message sent successfully! We\'ll get back to you soon.', 'success');
                this.reset();
            } catch (error) {
                showToast(error.message || 'Failed to send message. Please try again.', 'error');
            }
        });
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHomePage);
} else {
    initHomePage();
}

function updateNavForLoggedInUser() {
    const user = api.getCurrentUser();
    const navButtons = document.querySelector('.nav-buttons');

    if (user && navButtons) {
        navButtons.innerHTML = `
            <span class="welcome-text">Welcome, ${user.fullName}</span>
            <a href="#" onclick="redirectToDashboard('${user.role}')" class="btn btn-primary">Dashboard</a>
            <button onclick="handleLogout()" class="btn btn-outline">Logout</button>
        `;
    }
}

async function handleLogout() {
    api.logout();
    window.location.href = '/';
}

function redirectToDashboard(role) {
    switch(role) {
        case 'ADMIN':
            window.location.href = '/admin.html';
            break;
        case 'DRIVER':
            window.location.href = '/driver.html';
            break;
        case 'CUSTOMER':
            window.location.href = '/customer.html?section=dashboard';
            break;
        default:
            window.location.href = '/';
    }
}

async function fetchStatistics() {
    try {
        const response = await api.get('/public/statistics');

        if (response.success && response.data) {
            const stats = response.data;
            document.getElementById('shipmentsCount').textContent = stats.totalShipments.toLocaleString();
            document.getElementById('driversCount').textContent = stats.activeDrivers;
            document.getElementById('trucksCount').textContent = stats.activeTrucks;
            document.getElementById('deliveryRate').textContent = stats.onTimeDelivery + '%';
        }
    } catch (error) {
        console.error('Error fetching statistics:', error);
        animateNumbers();
    }
}

function animateNumbers() {
    animateValue('shipmentsCount', 0, 1234, 2000);
    animateValue('driversCount', 0, 56, 2000);
    animateValue('trucksCount', 0, 48, 2000);
    animateValue('deliveryRate', 0, 94, 2000, '%');
}

function animateValue(id, start, end, duration, suffix = '') {
    const obj = document.getElementById(id);
    if (!obj) return;

    const range = end - start;
    const increment = range / (duration / 16);
    let current = start;

    const timer = setInterval(() => {
        current += increment;
        if (current >= end) {
            current = end;
            clearInterval(timer);
        }
        obj.textContent = Math.round(current).toLocaleString() + suffix;
    }, 16);
}

function setupMobileMenu() {
    const menuToggle = document.querySelector('.menu-toggle');
    const navMenu = document.querySelector('.nav-menu');

    if (menuToggle && navMenu) {
        menuToggle.addEventListener('click', () => {
            navMenu.classList.toggle('active');
            menuToggle.classList.toggle('active');
        });
    }
}

function setupSmoothScroll() {
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
        anchor.addEventListener('click', function(e) {
            e.preventDefault();
            const target = document.querySelector(this.getAttribute('href'));
            if (target) {
                target.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start'
                });
            }
        });
    });
}

function showToast(message, type) {
    const toast = document.getElementById('toast');
    if (!toast) {
        const toastDiv = document.createElement('div');
        toastDiv.id = 'toast';
        toastDiv.className = 'toast';
        document.body.appendChild(toastDiv);
    }

    const toastEl = document.getElementById('toast');
    toastEl.textContent = message;
    toastEl.className = `toast ${type}`;
    toastEl.classList.add('show');

    setTimeout(() => {
        toastEl.classList.remove('show');
        if (!window.__portlinkInterfaceRefreshScheduled) {
            window.__portlinkInterfaceRefreshScheduled = true;
            setTimeout(() => window.location.reload(), 500);
        }
    }, 3000);
}

