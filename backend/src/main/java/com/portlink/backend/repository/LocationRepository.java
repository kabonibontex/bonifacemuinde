package com.portlink.backend.repository;

import com.portlink.backend.model.Location;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public interface LocationRepository extends MongoRepository<Location, String> {
    List<Location> findByShipmentId(String shipmentId);
    Location findFirstByShipmentIdOrderByTimestampDesc(String shipmentId);
    List<Location> findByShipmentIdOrderByTimestampAsc(String shipmentId);
}
