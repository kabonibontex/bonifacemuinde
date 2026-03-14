let authPageInitialized = false;

// Check URL parameter for register tab
function initializeAuthPage() {
    if (authPageInitialized) {
        return;
    }
    authPageInitialized = true;

    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('register') === 'true') {
        switchTab('register');
    }
    
    // Check if already logged in
    if (api.isAuthenticated()) {
        const user = api.getCurrentUser();
        if (user) {
            redirectToDashboard(user.role);
        }
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeAuthPage);
} else {
    initializeAuthPage();
}

// Switch between login and register tabs
function switchTab(tab) {
    const tabs = document.querySelectorAll('.tab-btn');
    const forms = document.querySelectorAll('.auth-form');
    
    tabs.forEach(t => {
        if (t.textContent.toLowerCase().includes(tab)) {
            t.classList.add('active');
        } else {
            t.classList.remove('active');
        }
    });
    
    forms.forEach(f => {
        if (tab === 'login' && f.id === 'loginForm') {
            f.classList.add('active');
        } else if (tab === 'register' && f.id === 'registerForm') {
            f.classList.add('active');
        } else {
            f.classList.remove('active');
        }
    });
}

// Handle login
async function handleLogin(event) {
    event.preventDefault();
    
    const username = document.getElementById('loginUsername').value;
    const password = document.getElementById('loginPassword').value;
    const selectedRole = document.getElementById('loginRole').value;
    
    // Show loading
    const submitBtn = event.target.querySelector('button[type="submit"]');
    const originalText = submitBtn.innerHTML;
    submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Logging in...';
    submitBtn.disabled = true;
    
    try {
        const response = await api.login(username, password, selectedRole);
        if (response.success && response.data) {
            const actualRole = response.data.role ? String(response.data.role).toUpperCase() : '';
            if (actualRole !== selectedRole) {
                showToast('Selected role does not match this account', 'error');
                return;
            }

            localStorage.setItem('token', response.data.token);
            localStorage.setItem('user', JSON.stringify(response.data));
            showToast('Login successful! Redirecting...', 'success');
            
            // Use the role from the backend response
            const role = response.data.role;
            
            // Redirect based on role from backend
            setTimeout(() => {
                redirectToDashboard(role);
            }, 1500);
        } else {
            showToast(response.message || 'Login failed. Please try again.', 'error');
        }
    } catch (error) {
        showToast(error.message || 'Login failed. Please try again.', 'error');
    } finally {
        submitBtn.innerHTML = originalText;
        submitBtn.disabled = false;
    }
}

// Handle register
async function handleRegister(event) {
    event.preventDefault();
    
    // Validate passwords match
    const password = document.getElementById('regPassword').value;
    const confirmPassword = document.getElementById('regConfirmPassword').value;
    
    if (password !== confirmPassword) {
        showToast('Passwords do not match!', 'error');
        return;
    }
    
    const userData = {
        fullName: document.getElementById('regFullName').value,
        username: document.getElementById('regUsername').value,
        email: document.getElementById('regEmail').value,
        phoneNumber: document.getElementById('regPhone').value,
        password: password,
        role: 'CUSTOMER'
    };
    
    // Show loading
    const submitBtn = event.target.querySelector('button[type="submit"]');
    const originalText = submitBtn.innerHTML;
    submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Registering...';
    submitBtn.disabled = true;
    
    try {
        const response = await api.register(userData);
        if (!response?.success) {
            showToast(response?.message || 'Registration failed. Please try again.', 'error');
            return;
        }

        const loginResponse = await api.login(userData.username, userData.password);
        if (loginResponse?.success && loginResponse?.data) {
            localStorage.setItem('token', loginResponse.data.token);
            localStorage.setItem('user', JSON.stringify(loginResponse.data));
            showToast('Registration successful! Redirecting...', 'success');
            setTimeout(() => {
                redirectToDashboard(loginResponse.data.role);
            }, 1200);
            return;
        }

        showToast(response.message || 'Registration successful! Please login.', 'success');

        // Fallback to login tab if auto-login fails
        setTimeout(() => {
            switchTab('login');
            event.target.reset();
        }, 2000);
    } catch (error) {
        showToast(error?.message || 'Registration failed. Please try again.', 'error');
    } finally {
        submitBtn.innerHTML = originalText;
        submitBtn.disabled = false;
    }
}

// Redirect to appropriate dashboard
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

// Show toast notification
function showToast(message, type = 'info') {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.className = `toast ${type}`;
    toast.classList.add('show');
    
    setTimeout(() => {
        toast.classList.remove('show');
        if (!window.__portlinkInterfaceRefreshScheduled) {
            window.__portlinkInterfaceRefreshScheduled = true;
            setTimeout(() => window.location.reload(), 500);
        }
    }, 3000);
}

// Password strength checker
document.getElementById('regPassword')?.addEventListener('input', function() {
    const password = this.value;
    const strengthBar = document.querySelector('.strength-bar');
    
    if (!strengthBar) {
        // Create strength bar if it doesn't exist
        const parent = this.parentElement;
        const div = document.createElement('div');
        div.className = 'password-strength';
        div.innerHTML = '<div class="strength-bar"></div>';
        parent.appendChild(div);
    }
    
    const bar = document.querySelector('.strength-bar');
    if (!bar) return;
    
    // Check password strength
    let strength = 0;
    if (password.length >= 8) strength++;
    if (password.match(/[a-z]/)) strength++;
    if (password.match(/[A-Z]/)) strength++;
    if (password.match(/[0-9]/)) strength++;
    if (password.match(/[^a-zA-Z0-9]/)) strength++;
    
    bar.className = 'strength-bar';
    if (strength <= 2) {
        bar.classList.add('weak');
    } else if (strength <= 4) {
        bar.classList.add('medium');
    } else {
        bar.classList.add('strong');
    }
});

// Forgot Password functionality
document.addEventListener('DOMContentLoaded', function() {
    const forgotPasswordLink = document.querySelector('.forgot-password');
    if (forgotPasswordLink) {
        forgotPasswordLink.addEventListener('click', function(e) {
            e.preventDefault();
            openForgotPasswordModal();
        });
    }
});

function openForgotPasswordModal() {
    const modal = document.getElementById('forgotPasswordModal');
    if (modal) {
        modal.style.display = 'block';
    }
}

function closeForgotPasswordModal() {
    const modal = document.getElementById('forgotPasswordModal');
    if (modal) {
        modal.style.display = 'none';
        document.getElementById('forgotPasswordForm').reset();
    }
}

// Close modal when clicking outside
window.onclick = function(event) {
    const modal = document.getElementById('forgotPasswordModal');
    if (event.target === modal) {
        closeForgotPasswordModal();
    }
}

async function handleForgotPassword(event) {
    event.preventDefault();
    
    const email = document.getElementById('forgotEmail').value;
    
    // Show loading
    const submitBtn = event.target.querySelector('button[type="submit"]');
    const originalText = submitBtn.innerHTML;
    submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending...';
    submitBtn.disabled = true;
    
    try {
        const data = await api.post('/auth/forgot-password', { email: email });
        
        if (data.success) {
            showToast('Password reset email sent successfully!', 'success');
            closeForgotPasswordModal();
        } else {
            showToast(data.message || 'Failed to send reset email', 'error');
        }
    } catch (error) {
        showToast(error?.message || 'Network error. Please try again.', 'error');
    } finally {
        submitBtn.innerHTML = originalText;
        submitBtn.disabled = false;
    }
}

