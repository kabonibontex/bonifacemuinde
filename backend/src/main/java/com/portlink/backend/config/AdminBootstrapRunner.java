package com.portlink.backend.config;

import com.portlink.backend.util.TimeUtil;
import java.time.LocalDateTime;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import com.portlink.backend.model.Admin;
import com.portlink.backend.model.User;
import com.portlink.backend.model.UserRole;
import com.portlink.backend.repository.DriverRepository;
import com.portlink.backend.repository.AdminRepository;
import com.portlink.backend.repository.UserRepository;

import lombok.RequiredArgsConstructor;

@Component
@RequiredArgsConstructor
public class AdminBootstrapRunner implements ApplicationRunner {

    private final AdminRepository adminRepository;
    private final UserRepository userRepository;
    private final DriverRepository driverRepository;
    private final PasswordEncoder passwordEncoder;

    @Value("${admin.bootstrap.enabled:false}")
    private boolean enabled;

    @Value("${admin.bootstrap.username:}")
    private String username;

    @Value("${admin.bootstrap.password:}")
    private String password;

    @Value("${admin.bootstrap.full-name:System Administrator}")
    private String fullName;

    @Value("${admin.bootstrap.email:}")
    private String email;

    @Value("${admin.bootstrap.phone-number:}")
    private String phoneNumber;

    @Override
    public void run(ApplicationArguments args) {
        if (!enabled) {
            return;
        }

        if (isBlank(username) || isBlank(password) || isBlank(email) || isBlank(phoneNumber)) {
            System.out.println("⚠ Admin bootstrap skipped: set admin.bootstrap.username/password/email/phone-number");
            return;
        }

        if (adminRepository.existsByUsername(username)) {
            System.out.println("ℹ Admin bootstrap skipped: username already exists (" + username + ")");
            return;
        }

        User legacyUser = userRepository.findByUsername(username).orElse(null);
        if (legacyUser != null && legacyUser.getRole() == UserRole.ADMIN) {
            Admin migrated = new Admin();
            migrated.setUserId(legacyUser.getUserId() == null || legacyUser.getUserId().isBlank()
                    ? "ADM-" + UUID.randomUUID().toString().substring(0, 8)
                    : legacyUser.getUserId().replace("USR-", "ADM-"));
            migrated.setUsername(legacyUser.getUsername());
            migrated.setPassword(legacyUser.getPassword());
            migrated.setEmail(legacyUser.getEmail());
            migrated.setPhoneNumber(legacyUser.getPhoneNumber());
            migrated.setFullName(legacyUser.getFullName());
            migrated.setActive(legacyUser.isActive());
            migrated.setCreatedAt(legacyUser.getCreatedAt() == null ? TimeUtil.now() : legacyUser.getCreatedAt());
            migrated.setUpdatedAt(TimeUtil.now());
            adminRepository.save(migrated);
            userRepository.delete(legacyUser);
            System.out.println("✅ Migrated legacy admin user to admins collection: " + username);
            return;
        }

        if ((legacyUser != null && legacyUser.getRole() != UserRole.ADMIN) || driverRepository.existsByUsername(username)) {
            System.out.println("ℹ Admin bootstrap skipped: username already exists (" + username + ")");
            return;
        }

        Admin admin = new Admin();
        admin.setUserId("ADM-" + UUID.randomUUID().toString().substring(0, 8));
        admin.setUsername(username);
        admin.setPassword(passwordEncoder.encode(password));
        admin.setEmail(email);
        admin.setPhoneNumber(phoneNumber);
        admin.setFullName(fullName);
        admin.setActive(true);
        admin.setCreatedAt(TimeUtil.now());
        admin.setUpdatedAt(TimeUtil.now());

        adminRepository.save(admin);
        System.out.println("✅ Backend admin account created for username: " + username);
    }

    private boolean isBlank(String value) {
        return value == null || value.trim().isEmpty();
    }
}

