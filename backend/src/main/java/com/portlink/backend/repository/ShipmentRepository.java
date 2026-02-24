package com.portlink.backend.repository;

import com.portlink.backend.model.Shipment;
import com.portlink.backend.model.ShipmentStatus;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;
import java.time.LocalDateTime;
import java.util.List;

@Repository
public interface ShipmentRepository extends MongoRepository<Shipment, String> {
    List<Shipment> findByCustomerId(String customerId);
    List<Shipment> findByDriverId(String driverId);
    List<Shipment> findByTruckId(String truckId);
    List<Shipment> findByStatus(ShipmentStatus status);
    Shipment findByShipmentId(String shipmentId);
    List<Shipment> findByPaymentConfirmed(boolean confirmed);
    List<Shipment> findByCreatedAtGreaterThanEqual(LocalDateTime from);
}
