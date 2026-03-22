package com.portlink.backend.repository;

import com.portlink.backend.model.Driver;
import com.portlink.backend.model.DriverStatus;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;

@Repository
public interface DriverRepository extends MongoRepository<Driver, String> {
    Optional<Driver> findByDriverId(String driverId);
    Optional<Driver> findByUsername(String username);
    Optional<Driver> findByEmail(String email);
    Optional<Driver> findByEmailIgnoreCase(String email);
    boolean existsByEmailIgnoreCase(String email);
    Optional<Driver> findByPhoneNumber(String phoneNumber);
    Optional<Driver> findByResetToken(String resetToken);
    boolean existsByUsername(String username);
    List<Driver> findByStatus(DriverStatus status);
}
