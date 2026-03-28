package com.portlink.backend.controller;

import com.portlink.backend.util.TimeUtil;
import java.time.LocalDateTime;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.portlink.backend.dto.ApiResponse;
import com.portlink.backend.dto.PasswordChangeRequest;
import com.portlink.backend.dto.ProfileUpdateRequest;
import com.portlink.backend.model.Admin;
import com.portlink.backend.model.Driver;
import com.portlink.backend.model.User;
import com.portlink.backend.model.UserRole;
import com.portlink.backend.repository.AdminRepository;
import com.portlink.backend.repository.DriverRepository;
import com.portlink.backend.repository.UserRepository;

import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/profile")
@RequiredArgsConstructor
public class ProfileController {
    private final UserRepository userRepository;
    private final DriverRepository driverRepository;
    private final AdminRepository adminRepository;
    private final PasswordEncoder passwordEncoder;

    @GetMapping
    public ResponseEntity<?> getProfile(Authentication authentication) {
        AuthContext context = resolveContext(authentication);
        if (context == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ApiResponse.error("Unauthorized"));
        }

        return ResponseEntity.ok(ApiResponse.success("Profile loaded", context.toResponse()));
    }

    @PutMapping
    public ResponseEntity<?> updateProfile(@RequestBody ProfileUpdateRequest request, Authentication authentication) {
        AuthContext context = resolveContext(authentication);
        if (context == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ApiResponse.error("Unauthorized"));
        }

        if (request == null) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Profile data is required"));
        }

        if (context.role != UserRole.ADMIN) {
            request.setFullName(null);
        }
        String emailError = context.validateEmailUpdate(request.getEmail());
        if (emailError != null) {
            return ResponseEntity.badRequest().body(ApiResponse.error(emailError));
        }
        context.updateFrom(request);
        context.persist();
        return ResponseEntity.ok(ApiResponse.success("Profile updated", context.toResponse()));
    }

    @PostMapping("/password")
    public ResponseEntity<?> changePassword(@RequestBody PasswordChangeRequest request, Authentication authentication) {
        AuthContext context = resolveContext(authentication);
        if (context == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ApiResponse.error("Unauthorized"));
        }

        String currentPassword = request == null ? null : request.getCurrentPassword();
        String newPassword = request == null ? null : request.getNewPassword();
        if (currentPassword == null || currentPassword.isBlank() || newPassword == null || newPassword.isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Current and new password are required"));
        }

        if (!context.matchesPassword(currentPassword)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(ApiResponse.error("Current password is incorrect"));
        }

        context.setPassword(passwordEncoder.encode(newPassword.trim()));
        context.persist();
        return ResponseEntity.ok(ApiResponse.success("Password updated", Map.of("status", "ok")));
    }

    private AuthContext resolveContext(Authentication authentication) {
        if (authentication == null) {
            return null;
        }

        Object credentials = authentication.getCredentials();
        String userId = credentials == null ? null : String.valueOf(credentials);
        if (userId == null || userId.isBlank()) {
            return null;
        }

        UserRole role = getRole(authentication);
        if (role == null) {
            return null;
        }

        if (role == UserRole.CUSTOMER) {
            User user = userRepository.findByUserId(userId).orElse(null);
            if (user == null) {
                return null;
            }
            return AuthContext.forUser(user, userRepository, driverRepository, adminRepository, passwordEncoder);
        }

        if (role == UserRole.DRIVER) {
            Driver driver = driverRepository.findByDriverId(userId).orElse(null);
            if (driver == null) {
                return null;
            }
            return AuthContext.forDriver(driver, userRepository, driverRepository, adminRepository, passwordEncoder);
        }

        if (role == UserRole.ADMIN) {
            Admin admin = adminRepository.findByUserId(userId).orElse(null);
            if (admin == null) {
                return null;
            }
            return AuthContext.forAdmin(admin, userRepository, driverRepository, adminRepository, passwordEncoder);
        }

        return null;
    }

    private UserRole getRole(Authentication authentication) {
        if (authentication == null || authentication.getAuthorities() == null) {
            return null;
        }
        for (GrantedAuthority authority : authentication.getAuthorities()) {
            if (authority == null) {
                continue;
            }
            String value = authority.getAuthority();
            if ("ROLE_ADMIN".equalsIgnoreCase(value)) {
                return UserRole.ADMIN;
            }
            if ("ROLE_DRIVER".equalsIgnoreCase(value)) {
                return UserRole.DRIVER;
            }
            if ("ROLE_CUSTOMER".equalsIgnoreCase(value)) {
                return UserRole.CUSTOMER;
            }
        }
        return null;
    }

    private static class AuthContext {
        private final UserRole role;
        private final UserRepository userRepository;
        private final DriverRepository driverRepository;
        private final AdminRepository adminRepository;
        private final PasswordEncoder passwordEncoder;
        private User user;
        private Driver driver;
        private Admin admin;

        private AuthContext(UserRole role,
                            UserRepository userRepository,
                            DriverRepository driverRepository,
                            AdminRepository adminRepository,
                            PasswordEncoder passwordEncoder) {
            this.role = role;
            this.userRepository = userRepository;
            this.driverRepository = driverRepository;
            this.adminRepository = adminRepository;
            this.passwordEncoder = passwordEncoder;
        }

        static AuthContext forUser(User user,
                                   UserRepository userRepository,
                                   DriverRepository driverRepository,
                                   AdminRepository adminRepository,
                                   PasswordEncoder passwordEncoder) {
            AuthContext context = new AuthContext(UserRole.CUSTOMER, userRepository, driverRepository, adminRepository, passwordEncoder);
            context.user = user;
            return context;
        }

        static AuthContext forDriver(Driver driver,
                                     UserRepository userRepository,
                                     DriverRepository driverRepository,
                                     AdminRepository adminRepository,
                                     PasswordEncoder passwordEncoder) {
            AuthContext context = new AuthContext(UserRole.DRIVER, userRepository, driverRepository, adminRepository, passwordEncoder);
            context.driver = driver;
            return context;
        }

        static AuthContext forAdmin(Admin admin,
                                    UserRepository userRepository,
                                    DriverRepository driverRepository,
                                    AdminRepository adminRepository,
                                    PasswordEncoder passwordEncoder) {
            AuthContext context = new AuthContext(UserRole.ADMIN, userRepository, driverRepository, adminRepository, passwordEncoder);
            context.admin = admin;
            return context;
        }

        Map<String, Object> toResponse() {
            Map<String, Object> response = new java.util.HashMap<>();
            response.put("role", role);
            if (role == UserRole.CUSTOMER) {
                response.put("userId", user.getUserId());
                response.put("username", user.getUsername());
                response.put("fullName", user.getFullName());
                response.put("email", user.getEmail());
                response.put("phoneNumber", user.getPhoneNumber());
                response.put("avatarBase64", user.getAvatarBase64());
                return response;
            }
            if (role == UserRole.DRIVER) {
                response.put("userId", driver.getDriverId());
                response.put("username", driver.getUsername());
                response.put("fullName", driver.getName());
                response.put("email", driver.getEmail());
                response.put("phoneNumber", driver.getPhoneNumber());
                response.put("licenseNumber", driver.getLicenseNumber());
                response.put("avatarBase64", driver.getAvatarBase64());
                return response;
            }
            response.put("userId", admin.getUserId());
            response.put("username", admin.getUsername());
            response.put("fullName", admin.getFullName());
            response.put("email", admin.getEmail());
            response.put("phoneNumber", admin.getPhoneNumber());
            response.put("avatarBase64", admin.getAvatarBase64());
            return response;
        }

        void updateFrom(ProfileUpdateRequest request) {
            if (role == UserRole.CUSTOMER) {
                if (request.getFullName() != null) user.setFullName(request.getFullName().trim());
                if (request.getEmail() != null) user.setEmail(normalizeEmail(request.getEmail()));
                if (request.getPhoneNumber() != null) user.setPhoneNumber(request.getPhoneNumber().trim());
                if (request.getAvatarBase64() != null) user.setAvatarBase64(request.getAvatarBase64().trim());
                user.setUpdatedAt(TimeUtil.now());
                return;
            }
            if (role == UserRole.DRIVER) {
                if (request.getFullName() != null) driver.setName(request.getFullName().trim());
                if (request.getEmail() != null) driver.setEmail(normalizeEmail(request.getEmail()));
                if (request.getPhoneNumber() != null) driver.setPhoneNumber(request.getPhoneNumber().trim());
                if (request.getAvatarBase64() != null) driver.setAvatarBase64(request.getAvatarBase64().trim());
                return;
            }
            if (request.getFullName() != null) admin.setFullName(request.getFullName().trim());
            if (request.getEmail() != null) admin.setEmail(normalizeEmail(request.getEmail()));
            if (request.getPhoneNumber() != null) admin.setPhoneNumber(request.getPhoneNumber().trim());
            if (request.getAvatarBase64() != null) admin.setAvatarBase64(request.getAvatarBase64().trim());
            admin.setUpdatedAt(TimeUtil.now());
        }

        String validateEmailUpdate(String rawEmail) {
            if (rawEmail == null) {
                return null;
            }
            String email = normalizeEmail(rawEmail);
            if (email == null) {
                return null;
            }

            User existingUser = userRepository.findByEmailIgnoreCase(email).orElse(null);
            Driver existingDriver = driverRepository.findByEmailIgnoreCase(email).orElse(null);
            Admin existingAdmin = adminRepository.findByEmailIgnoreCase(email).orElse(null);

            if (role == UserRole.CUSTOMER) {
                boolean conflictUser = existingUser != null && !user.getId().equals(existingUser.getId());
                if (conflictUser || existingDriver != null || existingAdmin != null) {
                    return "Email exists, add a new email.";
                }
                return null;
            }

            if (role == UserRole.DRIVER) {
                boolean conflictDriver = existingDriver != null && !driver.getId().equals(existingDriver.getId());
                if (conflictDriver || existingUser != null || existingAdmin != null) {
                    return "Email exists, add a new email.";
                }
                return null;
            }

            boolean conflictAdmin = existingAdmin != null && !admin.getId().equals(existingAdmin.getId());
            if (conflictAdmin || existingUser != null || existingDriver != null) {
                return "Email exists, add a new email.";
            }
            return null;
        }

        private String normalizeEmail(String raw) {
            if (raw == null) {
                return null;
            }
            String trimmed = raw.trim();
            if (trimmed.isBlank()) {
                return null;
            }
            return trimmed.toLowerCase();
        }

        boolean matchesPassword(String currentPassword) {
            String raw = currentPassword == null ? "" : currentPassword.trim();
            if (role == UserRole.CUSTOMER) {
                return passwordEncoder.matches(raw, user.getPassword());
            }
            if (role == UserRole.DRIVER) {
                return passwordEncoder.matches(raw, driver.getPassword());
            }
            return passwordEncoder.matches(raw, admin.getPassword());
        }

        void setPassword(String encodedPassword) {
            if (role == UserRole.CUSTOMER) {
                user.setPassword(encodedPassword);
                user.setUpdatedAt(TimeUtil.now());
                return;
            }
            if (role == UserRole.DRIVER) {
                driver.setPassword(encodedPassword);
                return;
            }
            admin.setPassword(encodedPassword);
            admin.setUpdatedAt(TimeUtil.now());
        }

        void persist() {
            if (role == UserRole.CUSTOMER) {
                userRepository.save(user);
                return;
            }
            if (role == UserRole.DRIVER) {
                driverRepository.save(driver);
                return;
            }
            adminRepository.save(admin);
        }
    }
}

