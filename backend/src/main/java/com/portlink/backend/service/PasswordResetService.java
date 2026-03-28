package com.portlink.backend.service;

import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.model.Admin;
import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.model.Driver;
import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.model.User;
import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.repository.AdminRepository;
import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.repository.DriverRepository;
import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.repository.UserRepository;
import com.portlink.backend.util.TimeUtil;
import lombok.RequiredArgsConstructor;
import com.portlink.backend.util.TimeUtil;
import lombok.extern.slf4j.Slf4j;
import com.portlink.backend.util.TimeUtil;
import org.springframework.beans.factory.annotation.Value;
import com.portlink.backend.util.TimeUtil;
import org.springframework.mail.SimpleMailMessage;
import com.portlink.backend.util.TimeUtil;
import org.springframework.mail.javamail.JavaMailSender;
import com.portlink.backend.util.TimeUtil;
import org.springframework.security.crypto.password.PasswordEncoder;
import com.portlink.backend.util.TimeUtil;
import org.springframework.stereotype.Service;

import com.portlink.backend.util.TimeUtil;
import java.time.LocalDateTime;
import com.portlink.backend.util.TimeUtil;
import java.util.Optional;
import com.portlink.backend.util.TimeUtil;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class PasswordResetService {

    private final JavaMailSender mailSender;
    private final UserRepository userRepository;
    private final DriverRepository driverRepository;
    private final AdminRepository adminRepository;
    private final PasswordEncoder passwordEncoder;

    @Value("${spring.mail.username:}")
    private String senderEmail;

    @Value("${app.frontend.url:http://localhost:3000}")
    private String frontendUrl;

    public boolean sendPasswordResetEmail(String email) {
        // Find user by email across all user types
        Optional<User> userOpt = userRepository.findByEmail(email);
        Optional<Driver> driverOpt = driverRepository.findByEmail(email);
        Optional<Admin> adminOpt = adminRepository.findByEmail(email);

        String username = null;
        String resetToken = UUID.randomUUID().toString();

        if (userOpt.isPresent()) {
            User user = userOpt.get();
            user.setResetToken(resetToken);
            user.setResetTokenExpiry(TimeUtil.now().plusHours(1)); // 1 hour expiry
            userRepository.save(user);
            username = user.getUsername();
        } else if (driverOpt.isPresent()) {
            Driver driver = driverOpt.get();
            driver.setResetToken(resetToken);
            driver.setResetTokenExpiry(TimeUtil.now().plusHours(1));
            driverRepository.save(driver);
            username = driver.getUsername();
        } else if (adminOpt.isPresent()) {
            Admin admin = adminOpt.get();
            admin.setResetToken(resetToken);
            admin.setResetTokenExpiry(TimeUtil.now().plusHours(1));
            adminRepository.save(admin);
            username = admin.getUsername();
        } else {
            return false; // Email not found
        }

        // Send email
        String subject = "Password Reset Request - PortLink";
        String resetLink = frontendUrl + "/reset-password.html?token=" + resetToken;
        String body = "Hello " + username + ",\n\n" +
                "You have requested to reset your password for your PortLink account.\n\n" +
                "Click the following link to reset your password:\n" +
                resetLink + "\n\n" +
                "This link will expire in 1 hour.\n\n" +
                "If you did not request this, please ignore this email.\n\n" +
                "Best regards,\nPortLink Team";

        SimpleMailMessage message = new SimpleMailMessage();
        if (senderEmail != null && !senderEmail.isBlank()) {
            message.setFrom(senderEmail);
        } else {
            log.warn("Password reset email sender is not configured (spring.mail.username is blank).");
        }
        message.setTo(email);
        message.setSubject(subject);
        message.setText(body);

        try {
            mailSender.send(message);
            return true;
        } catch (Exception e) {
            log.error("Failed to send password reset email to {}", email, e);
            return false;
        }
    }

    public boolean resetPassword(String token, String newPassword) {
        // Find user by reset token across all user types
        Optional<User> userOpt = userRepository.findByResetToken(token);
        Optional<Driver> driverOpt = driverRepository.findByResetToken(token);
        Optional<Admin> adminOpt = adminRepository.findByResetToken(token);

        if (userOpt.isPresent()) {
            User user = userOpt.get();
            if (isTokenValid(user.getResetTokenExpiry())) {
                user.setPassword(passwordEncoder.encode(newPassword));
                user.setResetToken(null);
                user.setResetTokenExpiry(null);
                userRepository.save(user);
                return true;
            }
        } else if (driverOpt.isPresent()) {
            Driver driver = driverOpt.get();
            if (isTokenValid(driver.getResetTokenExpiry())) {
                driver.setPassword(passwordEncoder.encode(newPassword));
                driver.setResetToken(null);
                driver.setResetTokenExpiry(null);
                driverRepository.save(driver);
                return true;
            }
        } else if (adminOpt.isPresent()) {
            Admin admin = adminOpt.get();
            if (isTokenValid(admin.getResetTokenExpiry())) {
                admin.setPassword(passwordEncoder.encode(newPassword));
                admin.setResetToken(null);
                admin.setResetTokenExpiry(null);
                adminRepository.save(admin);
                return true;
            }
        }

        return false;
    }

    private boolean isTokenValid(LocalDateTime expiry) {
        return expiry != null && expiry.isAfter(TimeUtil.now());
    }
}


