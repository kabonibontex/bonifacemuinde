package com.portlink.backend.config;

import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.model.Admin;
import com.portlink.backend.model.Driver;
import com.portlink.backend.model.DriverStatus;
import com.portlink.backend.model.User;
import com.portlink.backend.model.UserRole;
import com.portlink.backend.repository.AdminRepository;
import com.portlink.backend.repository.DriverRepository;
import com.portlink.backend.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

@Component
@RequiredArgsConstructor
public class RoleCollectionMigrationRunner implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(RoleCollectionMigrationRunner.class);

    private final UserRepository userRepository;
    private final AdminRepository adminRepository;
    private final DriverRepository driverRepository;
    private final PasswordEncoder passwordEncoder;

    @Override
    public void run(ApplicationArguments args) {
        try {
            backfillDriverPasswords();
            List<User> users = userRepository.findAll();
            for (User user : users) {
                try {
                    if (user.getRole() == UserRole.ADMIN) {
                        migrateAdmin(user);
                    } else if (user.getRole() == UserRole.DRIVER) {
                        migrateDriver(user);
                    }
                } catch (Exception ex) {
                    log.warn("Skipping user migration for username={}: {}", user.getUsername(), ex.getMessage());
                }
            }
        } catch (Exception ex) {
            log.warn("Skipping role collection migration at startup: {}", ex.getMessage());
        }
    }

    private void migrateAdmin(User user) {
        if (!adminRepository.existsByUsername(user.getUsername())) {
            Admin admin = new Admin();
            admin.setUserId(normalizeId(user.getUserId(), "ADM-"));
            admin.setUsername(user.getUsername());
            admin.setPassword(user.getPassword());
            admin.setEmail(user.getEmail());
            admin.setPhoneNumber(user.getPhoneNumber());
            admin.setFullName(user.getFullName());
            admin.setActive(user.isActive());
            admin.setCreatedAt(user.getCreatedAt() == null ? TimeUtil.now() : user.getCreatedAt());
            admin.setUpdatedAt(TimeUtil.now());
            adminRepository.save(admin);
        }
        userRepository.delete(user);
    }

    private void migrateDriver(User user) {
        Driver driver = driverRepository.findByUsername(user.getUsername()).orElse(null);
        if (driver == null) {
            driver = new Driver();
            driver.setDriverId(normalizeId(user.getUserId(), "DRV-"));
            driver.setUsername(user.getUsername());
            driver.setName(user.getFullName());
            driver.setPhoneNumber(user.getPhoneNumber());
            driver.setEmail(user.getEmail());
            driver.setStatus(DriverStatus.AVAILABLE);
            driver.setCreatedAt(user.getCreatedAt() == null ? TimeUtil.now() : user.getCreatedAt());
        }
        driver.setPassword(user.getPassword());
        if (driver.getLicenseNumber() == null || driver.getLicenseNumber().isBlank()) {
            driver.setLicenseNumber("DRIVER-PASSWORD-ONLY");
        }
        driverRepository.save(driver);
        userRepository.delete(user);
    }

    private void backfillDriverPasswords() {
        List<Driver> drivers = driverRepository.findAll();
        for (Driver driver : drivers) {
            if (driver.getPassword() == null || driver.getPassword().isBlank()) {
                if (driver.getLicenseNumber() != null
                        && !driver.getLicenseNumber().isBlank()
                        && !"DRIVER-PASSWORD-ONLY".equals(driver.getLicenseNumber())) {
                    driver.setPassword(passwordEncoder.encode(driver.getLicenseNumber()));
                    driverRepository.save(driver);
                }
            }
        }
    }

    private String normalizeId(String existingId, String prefix) {
        if (existingId == null || existingId.isBlank()) {
            return prefix + UUID.randomUUID().toString().substring(0, 8);
        }
        if (existingId.startsWith(prefix)) {
            return existingId;
        }
        int dash = existingId.indexOf('-');
        if (dash >= 0 && dash + 1 < existingId.length()) {
            return prefix + existingId.substring(dash + 1);
        }
        return prefix + existingId;
    }
}

