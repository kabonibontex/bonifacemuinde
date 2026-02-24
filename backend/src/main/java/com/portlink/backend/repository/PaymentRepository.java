package com.portlink.backend.repository;

import com.portlink.backend.model.Payment;
import com.portlink.backend.model.PaymentStatus;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Repository
public interface PaymentRepository extends MongoRepository<Payment, String> {
    List<Payment> findByCustomerId(String customerId);
    List<Payment> findByDriverId(String driverId);
    List<Payment> findByStatus(PaymentStatus status);
    Payment findByShipmentId(String shipmentId);
    List<Payment> findByShipmentIdOrderByPaymentDateDesc(String shipmentId);
    List<Payment> findByStatusAndPaymentDateGreaterThanEqual(PaymentStatus status, LocalDateTime paymentDate);
    Optional<Payment> findByCheckoutRequestId(String checkoutRequestId);
    void deleteByShipmentId(String shipmentId);
}
