package com.portlink.backend.repository;

import com.portlink.backend.model.EmailNotificationStatus;
import com.portlink.backend.model.FailedEmailNotification;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface FailedEmailNotificationRepository extends MongoRepository<FailedEmailNotification, String> {
    List<FailedEmailNotification> findAllByOrderByCreatedAtDesc();
    List<FailedEmailNotification> findByStatusOrderByCreatedAtDesc(EmailNotificationStatus status);
    Optional<FailedEmailNotification> findByNotificationId(String notificationId);
    Optional<FailedEmailNotification> findByDedupeKey(String dedupeKey);
}
