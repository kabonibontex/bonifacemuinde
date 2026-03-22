package com.portlink.backend.config;

import com.portlink.backend.model.Admin;
import com.portlink.backend.model.Driver;
import com.portlink.backend.model.User;
import com.portlink.backend.repository.AdminRepository;
import com.portlink.backend.repository.DriverRepository;
import com.portlink.backend.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Component
@RequiredArgsConstructor
public class EmailUniquenessChecker implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(EmailUniquenessChecker.class);

    private final UserRepository userRepository;
    private final DriverRepository driverRepository;
    private final AdminRepository adminRepository;

    @Override
    public void run(ApplicationArguments args) {
        Map<String, List<String>> registry = new HashMap<>();

        for (User user : userRepository.findAll()) {
            recordEmail(registry, normalize(user.getEmail()), "USER", user.getUserId(), user.getUsername());
        }

        for (Driver driver : driverRepository.findAll()) {
            recordEmail(registry, normalize(driver.getEmail()), "DRIVER", driver.getDriverId(), driver.getUsername());
        }

        for (Admin admin : adminRepository.findAll()) {
            recordEmail(registry, normalize(admin.getEmail()), "ADMIN", admin.getUserId(), admin.getUsername());
        }

        List<String> duplicates = new ArrayList<>();
        registry.forEach((email, owners) -> {
            if (owners.size() > 1) {
                duplicates.add(email + " -> " + String.join(", ", owners));
            }
        });

        if (duplicates.isEmpty()) {
            log.info("Email uniqueness check: no duplicates found.");
        } else {
            log.warn("Email uniqueness check: found {} duplicate email(s).", duplicates.size());
            duplicates.forEach(item -> log.warn("Duplicate email: {}", item));
        }
    }

    private void recordEmail(Map<String, List<String>> registry, String email, String type, String id, String username) {
        if (email == null || email.isBlank()) {
            return;
        }
        String key = email.toLowerCase();
        String label = String.format("%s[%s/%s]", type, safe(id), safe(username));
        registry.computeIfAbsent(key, __ -> new ArrayList<>()).add(label);
    }

    private String normalize(String raw) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.trim();
        return trimmed.isBlank() ? null : trimmed.toLowerCase();
    }

    private String safe(String value) {
        return value == null ? "-" : value;
    }
}
