package com.portlink.backend.controller;
import com.portlink.backend.util.TimeUtil;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import com.portlink.backend.dto.LoginRequest;
import com.portlink.backend.dto.RegisterRequest;
import com.portlink.backend.model.Admin;
import com.portlink.backend.model.Driver;
import com.portlink.backend.model.User;
import com.portlink.backend.model.UserRole;
import com.portlink.backend.repository.AdminRepository;
import com.portlink.backend.repository.DriverRepository;
import com.portlink.backend.repository.UserRepository;
import com.portlink.backend.security.JwtTokenProvider;
import com.portlink.backend.service.PasswordResetService;
import lombok.RequiredArgsConstructor;





@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {
    
    private final AuthenticationManager authenticationManager;
    private final JwtTokenProvider jwtTokenProvider;
    private final UserRepository userRepository;
    private final DriverRepository driverRepository;
    private final AdminRepository adminRepository;
    private final PasswordEncoder passwordEncoder;
    private final PasswordResetService passwordResetService;
    
    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody LoginRequest loginRequest) {
        String username = loginRequest.getUsername() == null ? "" : loginRequest.getUsername().trim();
        String password = loginRequest.getPassword() == null ? "" : loginRequest.getPassword();

        if (username.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of(
                "success", false,
                "message", "Username is required"
            ));
        }

        AuthCandidate candidate = resolveAuthCandidate(username);
        if (candidate == null) {
            return ResponseEntity.status(401).body(Map.of(
                "success", false,
                "message", "User doesn't exist"
            ));
        }

        if (!passwordEncoder.matches(password, candidate.passwordHash)) {
            return ResponseEntity.status(401).body(Map.of(
                "success", false,
                "message", "Incorrect password"
            ));
        }

        if (!candidate.active) {
            return ResponseEntity.status(403).body(Map.of(
                "success", false,
                "message", "Account is deactivated"
            ));
        }

        try {
            authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(
                    username,
                    password
                )
            );
        } catch (Exception ex) {
            return ResponseEntity.status(401).body(Map.of(
                "success", false,
                "message", "Invalid UserName/ Password"
            ));
        }

        Map<String, Object> response;
        try {
            response = buildLoginResponse(username);
        } catch (Exception ex) {
            return ResponseEntity.status(401).body(Map.of(
                "success", false,
                "message", "Invalid UserName/ Password"
            ));
        }
        UserRole actualRole = parseRole(String.valueOf(response.get("role")));
        UserRole selectedRole = parseRole(loginRequest.getRole());
        if (selectedRole != null && actualRole != selectedRole) {
            return ResponseEntity.badRequest().body(Map.of(
                "success", false,
                "message", "Selected role does not match this account"
            ));
        }
        
        return ResponseEntity.ok(Map.of(
            "success", true,
            "data", response
        ));
    }
    
    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody RegisterRequest registerRequest) {
        UserRole requestedRole = registerRequest.getRole() == null ? UserRole.CUSTOMER : registerRequest.getRole();
        if (requestedRole != UserRole.CUSTOMER) {
            return ResponseEntity.badRequest().body(Map.of(
                "success", false,
                "message", "Only CUSTOMER registration is allowed from frontend"
            ));
        }

        if (usernameExistsAnywhere(registerRequest.getUsername())) {
            return ResponseEntity.badRequest().body(Map.of(
                "success", false,
                "message", "Username already exists"
            ));
        }

        String email = normalizeEmail(registerRequest.getEmail());
        if (email != null && emailExistsAnywhere(email)) {
            return ResponseEntity.badRequest().body(Map.of(
                "success", false,
                "message", "Email exists, add a new email."
            ));
        }
        
        User user = new User();
        user.setUserId("USR-" + UUID.randomUUID().toString().substring(0, 8));
        user.setUsername(registerRequest.getUsername());
        user.setPassword(passwordEncoder.encode(registerRequest.getPassword()));
        user.setEmail(email);
        user.setPhoneNumber(registerRequest.getPhoneNumber());
        user.setFullName(registerRequest.getFullName());
        user.setRole(requestedRole);
        user.setActive(true);
        user.setCreatedAt(TimeUtil.now());
        user.setUpdatedAt(TimeUtil.now());
        
        userRepository.save(user);
        
        return ResponseEntity.ok(Map.of(
            "success", true,
            "message", "User registered successfully"
        ));
    }

    private boolean usernameExistsAnywhere(String username) {
        return userRepository.existsByUsername(username)
                || driverRepository.existsByUsername(username)
                || adminRepository.existsByUsername(username);
    }

    private boolean emailExistsAnywhere(String email) {
        return userRepository.existsByEmailIgnoreCase(email)
                || driverRepository.existsByEmailIgnoreCase(email)
                || adminRepository.existsByEmailIgnoreCase(email);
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

    private AuthCandidate resolveAuthCandidate(String username) {
        return userRepository.findByUsername(username)
                .map(user -> new AuthCandidate(user.getPassword(), user.isActive()))
                .or(() -> driverRepository.findByUsername(username)
                        .map(driver -> new AuthCandidate(
                                driver.getPassword(),
                                driver.getActive() == null || driver.getActive()
                        )))
                .or(() -> adminRepository.findByUsername(username).map(admin -> new AuthCandidate(admin.getPassword(), admin.isActive())))
                .orElse(null);
    }

    private static final class AuthCandidate {
        private final String passwordHash;
        private final boolean active;

        private AuthCandidate(String passwordHash, boolean active) {
            this.passwordHash = passwordHash;
            this.active = active;
        }
    }

    private Map<String, Object> buildLoginResponse(String username) {
        User customer = userRepository.findByUsername(username).orElse(null);
        if (customer != null && customer.getRole() == UserRole.CUSTOMER) {
            String token = jwtTokenProvider.generateToken(
                    customer.getUsername(),
                    UserRole.CUSTOMER.toString(),
                    customer.getUserId()
            );
            Map<String, Object> response = new HashMap<>();
            response.put("token", token);
            response.put("userId", customer.getUserId());
            response.put("username", customer.getUsername());
            response.put("role", UserRole.CUSTOMER);
            response.put("fullName", customer.getFullName());
            response.put("email", customer.getEmail());
            response.put("phoneNumber", customer.getPhoneNumber());
            response.put("avatarBase64", customer.getAvatarBase64());
            return response;
        }

        Driver driver = driverRepository.findByUsername(username).orElse(null);
        if (driver != null) {
            String token = jwtTokenProvider.generateToken(
                    driver.getUsername(),
                    UserRole.DRIVER.toString(),
                    driver.getDriverId()
            );
            Map<String, Object> response = new HashMap<>();
            response.put("token", token);
            response.put("userId", driver.getDriverId());
            response.put("username", driver.getUsername());
            response.put("role", UserRole.DRIVER);
            response.put("fullName", driver.getName());
            response.put("email", driver.getEmail());
            response.put("phoneNumber", driver.getPhoneNumber());
            response.put("avatarBase64", driver.getAvatarBase64());
            return response;
        }

        Admin admin = adminRepository.findByUsername(username).orElse(null);
        if (admin != null) {
            String token = jwtTokenProvider.generateToken(
                    admin.getUsername(),
                    UserRole.ADMIN.toString(),
                    admin.getUserId()
            );
            Map<String, Object> response = new HashMap<>();
            response.put("token", token);
            response.put("userId", admin.getUserId());
            response.put("username", admin.getUsername());
            response.put("role", UserRole.ADMIN);
            response.put("fullName", admin.getFullName());
            response.put("email", admin.getEmail());
            response.put("phoneNumber", admin.getPhoneNumber());
            response.put("avatarBase64", admin.getAvatarBase64());
            return response;
        }

        throw new UsernameNotFoundException("User not found");
    }

    private UserRole parseRole(String role) {
        if (role == null || role.isBlank()) {
            return null;
        }
        try {
            return UserRole.valueOf(role.trim().toUpperCase());
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<?> forgotPassword(@RequestBody Map<String, String> request) {
        String email = request.get("email");
        if (email == null || email.trim().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of(
                "success", false,
                "message", "Email is required"
            ));
        }

        boolean sent = passwordResetService.sendPasswordResetEmail(email.trim());
        if (sent) {
            return ResponseEntity.ok(Map.of(
                "success", true,
                "message", "Password reset email sent successfully"
            ));
        } else {
            return ResponseEntity.badRequest().body(Map.of(
                "success", false,
                "message", "Email not found or failed to send email"
            ));
        }
    }

    @PostMapping("/reset-password")
    public ResponseEntity<?> resetPassword(@RequestBody Map<String, String> request) {
        String token = request.get("token");
        String newPassword = request.get("newPassword");

        if (token == null || token.trim().isEmpty() || newPassword == null || newPassword.trim().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of(
                "success", false,
                "message", "Token and new password are required"
            ));
        }

        boolean reset = passwordResetService.resetPassword(token.trim(), newPassword.trim());
        if (reset) {
            return ResponseEntity.ok(Map.of(
                "success", true,
                "message", "Password reset successfully"
            ));
        } else {
            return ResponseEntity.badRequest().body(Map.of(
                "success", false,
                "message", "Invalid or expired token"
            ));
        }
    }
}

