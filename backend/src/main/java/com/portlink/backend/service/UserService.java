package com.portlink.backend.service;

import java.util.List;

import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

import com.portlink.backend.model.Admin;
import com.portlink.backend.model.Driver;
import com.portlink.backend.model.UserRole;
import com.portlink.backend.repository.UserRepository;
import com.portlink.backend.repository.AdminRepository;
import com.portlink.backend.repository.DriverRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class UserService implements UserDetailsService {

	private final UserRepository userRepository;
	private final DriverRepository driverRepository;
	private final AdminRepository adminRepository;

	@Override
	public UserDetails loadUserByUsername(String username) throws UsernameNotFoundException {
		var user = userRepository.findByUsername(username).orElse(null);
		if (user != null && user.getRole() == UserRole.CUSTOMER) {
			List<SimpleGrantedAuthority> authorities = List.of(
				new SimpleGrantedAuthority("ROLE_CUSTOMER")
			);

			return new org.springframework.security.core.userdetails.User(
				user.getUsername(),
				user.getPassword(),
				user.isActive(),
				true,
				true,
				true,
				authorities
			);
		}

		Driver driver = driverRepository.findByUsername(username).orElse(null);
		if (driver != null) {
			List<SimpleGrantedAuthority> authorities = List.of(
				new SimpleGrantedAuthority("ROLE_DRIVER")
			);

			if (driver.getPassword() == null || driver.getPassword().isBlank()) {
				throw new UsernameNotFoundException("Driver credentials not configured for username: " + username);
			}

			boolean active = driver.getActive() == null || driver.getActive();
			return new org.springframework.security.core.userdetails.User(
				driver.getUsername(),
				driver.getPassword(),
				active,
				true,
				true,
				true,
				authorities
			);
		}

		Admin admin = adminRepository.findByUsername(username).orElse(null);
		if (admin != null) {
			List<SimpleGrantedAuthority> authorities = List.of(
				new SimpleGrantedAuthority("ROLE_ADMIN")
			);

			return new org.springframework.security.core.userdetails.User(
				admin.getUsername(),
				admin.getPassword(),
				admin.isActive(),
				true,
				true,
				true,
				authorities
			);
		}

		throw new UsernameNotFoundException("User not found: " + username);
	}
}
