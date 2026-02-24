package com.portlink.backend.repository;

import com.portlink.backend.model.Truck;
import com.portlink.backend.model.TruckStatus;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;

@Repository
public interface TruckRepository extends MongoRepository<Truck, String> {
    Optional<Truck> findByTruckId(String truckId);
    Optional<Truck> findByPlateNumber(String plateNumber);
    List<Truck> findByStatus(TruckStatus status);
}
