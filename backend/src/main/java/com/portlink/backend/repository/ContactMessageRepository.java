package com.portlink.backend.repository;

import com.portlink.backend.model.ContactMessage;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface ContactMessageRepository extends MongoRepository<ContactMessage, String> {
    List<ContactMessage> findAllByOrderByCreatedAtDesc();
    ContactMessage findByMessageId(String messageId);
    ContactMessage findByExternalMessageId(String externalMessageId);
}
