package com.portlink.backend.repository;

import com.portlink.backend.model.UnlockCode;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;
import java.util.Optional;

@Repository
public interface UnlockCodeRepository extends MongoRepository<UnlockCode, String> {
    Optional<UnlockCode> findByShipmentId(String shipmentId);
    Optional<UnlockCode> findByCode(String code);
    void deleteByShipmentId(String shipmentId);
}
